import { boundedText, choiceDetailKeys, compactPriorIdeas, limits, readCard, readChoice, readFeedback, record, supportsCard, type Card, type ChoiceDetails, type Page } from '../src/contracts.ts';
import type { ChoiceCounts, InferenceMetrics, PageResult } from './study.ts';

export type Feedback = NonNullable<ReturnType<typeof readFeedback>>;
export type PageUpdate = PageResult;
export type AiStatus = 'ready' | 'paused' | 'unavailable';
type AiConnection = { status: AiStatus; sharedAllowance: boolean };
export class FeedbackUnavailableError extends Error {}
class NoResponseError extends Error {}

function apiUrl(path: 'health' | 'generate' | 'feedback') {
  return new URL(`${import.meta.env.BASE_URL}api/${path}`, location.href);
}

export async function checkAiConnection(signal?: AbortSignal, requestFailed = false): Promise<AiConnection> {
  const unavailable = { status: 'unavailable', sharedAllowance: false } as const;
  try {
    const response = await fetch(apiUrl('health'), { signal });
    if (!response.ok) return unavailable;
    const body = record(await response.json());
    if (body?.aiConfigured !== true) return unavailable;
    if (body.aiStatus === undefined) return { status: requestFailed ? 'unavailable' : 'ready', sharedAllowance: false };
    if (body.aiStatus === 'ready' || body.aiStatus === 'paused') return { status: body.aiStatus, sharedAllowance: true };
    return unavailable;
  } catch {
    return unavailable;
  }
}

async function post(path: 'generate' | 'feedback', input: unknown, signal: AbortSignal) {
  const payload = JSON.stringify(input);
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Reviewie-Request-Id': crypto.randomUUID() },
    body: payload, signal,
  }).catch(() => {
    signal.throwIfAborted();
    throw new NoResponseError('The browser received no response from the Worker. The request may still have reached it. Check your connection before retrying.');
  });
  const body = record(await response.json().catch(() => null));
  return { response, body };
}

function reason(value: unknown, stage?: unknown) {
  switch (value) {
    case 'provider_unavailable': return 'Workers AI is unavailable. Check the AI status before retrying, or review saved cards.';
    case 'provider_timeout': return 'Workers AI did not return a result in time. The request may have used allowance. Retry only if you still need this page.';
    case 'allowance_insufficient': return 'The remaining demo AI allowance is too small for this operation. Try again after the daily reset.';
    case 'provider_error': return 'Workers AI could not process this request.';
    case 'invalid_model_output':
      if (stage === 'generation') return 'Workers AI returned unreadable or invalid card generation output. Retry this page.';
      if (stage === 'verification') return 'Workers AI returned unreadable or invalid source verification output. Retry this page.';
      return 'Workers AI returned incomplete or unreadable results.';
    case 'partial_model_output': return 'AI ran out of space for this page. Verified cards were kept. Retry to finish the page.';
    case 'all_cards_rejected': return 'None of the proposed cards passed the source check. You can retry this page.';
    case 'invalid_pages': return 'The Worker could not accept this page data.';
    case 'invalid_request_id': return 'The Worker could not accept the request ID.';
    case 'invalid_json': return 'The Worker could not read the submitted request.';
    case 'request_too_large': return 'The submitted page data exceeded the Worker request size limit.';
    case 'duplicate_request': return 'This request was already received. Try again from the reviewer if you still need a result.';
    default: return 'The Worker could not complete this request.';
  }
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function choiceDetails(value: unknown, duplicate?: unknown) {
  const raw = record(value);
  const details: ChoiceDetails = {};
  for (const key of choiceDetailKeys) {
    const total = count(key === 'duplicate' ? duplicate : raw?.[key]);
    if (total) details[key] = total;
  }
  if (raw || count(duplicate)) return details;
}

function inferenceMetrics(response: Response, body: Record<string, unknown> | undefined, start: number): InferenceMetrics {
  const usage = record(body?.usage);
  const reserved = response.headers.get('X-Reviewie-Reserved-Neurons');
  const neurons = usage?.neurons;
  return {
    elapsedMs: Math.round(performance.now() - start),
    calls: count(usage?.calls),
    providerStarts: count(usage?.providerStarts),
    inputTokens: count(usage?.inputTokens),
    outputTokens: count(usage?.outputTokens),
    neurons: typeof neurons === 'number' && Number.isFinite(neurons) && neurons >= 0 ? neurons : undefined,
    reservedNeurons: reserved === null ? undefined : count(Number(reserved)),
    truncatedCalls: usage ? count(usage.truncatedCalls) ?? 0 : undefined,
  };
}

export async function generateCards(pages: Page[], signal: AbortSignal, priorCards: Card[] = [], deferChoices = false): Promise<{ cards: Card[]; pages: PageUpdate[]; unavailable: boolean; interrupted?: boolean; quizGeneration?: boolean; metrics: InferenceMetrics }> {
  const start = performance.now();
  let reply;
  try {
    reply = await post('generate', { pages, ...(priorCards.length ? { priorIdeas: compactPriorIdeas(priorCards) } : {}),
      ...(deferChoices ? { deferChoices: true } : {}) }, signal);
  } catch (error) {
    if (!(error instanceof NoResponseError)) throw error;
    return { cards: [], unavailable: true, interrupted: true, metrics: { elapsedMs: Math.round(performance.now() - start) },
      pages: pages.map(({ page }) => ({ page, status: 'failed', reason: error.message })) };
  }
  const { response, body } = reply;
  const failures = new Map<number, { reason: string; stage?: unknown }>();
  if (Array.isArray(body?.failedPages)) {
    for (const item of body.failedPages) {
      const failure = record(item);
      if (typeof failure?.page === 'number' && typeof failure.reason === 'string') {
        failures.set(failure.page, { reason: failure.reason, stage: failure.stage });
      }
    }
  }
  const reported = new Map((Array.isArray(body?.pages) ? body.pages : []).map(value => {
    const result = record(value);
    const proposed = count(result?.proposedChoices);
    const accepted = count(result?.acceptedChoices);
    const choices: ChoiceCounts | undefined = body?.quizGeneration === true && proposed !== undefined && accepted !== undefined
      ? { proposed, accepted, details: choiceDetails(result?.choiceDetails, result?.duplicateChoices) } : undefined;
    const duplicates = count(result?.duplicateCards);
    const outcome = count(result?.acceptedCards) !== undefined && duplicates !== undefined ? { added: 0, duplicates } : undefined;
    return [result?.page, { choices, outcome }] as const;
  }).filter(([page]) => typeof page === 'number'));
  const cards = Array.isArray(body?.cards) ? body.cards.flatMap(value => {
    const card = readCard(value);
    const source = card && pages.find(page => page.page === card.page);
    return card && source && (reported.has(card.page) || failures.has(card.page)) && supportsCard(source, card) ? [card] : [];
  }) : [];
  const drafts = new Map<number, Card[]>();
  if (Array.isArray(body?.retryCandidates)) {
    for (const item of body.retryCandidates) {
      const entry = record(item);
      const source = pages.find(page => page.page === entry?.page);
      if (!source || !Array.isArray(entry?.cards) || !entry.cards.length || entry.cards.length > limits.retryCandidates) continue;
      const candidates = entry.cards.map(readCard);
      if (candidates.every((card): card is Card => Boolean(card && supportsCard(source, card)))) drafts.set(source.page, candidates);
    }
  }
  const failureCodes = pages.map(({ page }) => failures.get(page)?.reason ?? body?.error);
  const http = response.ok ? '' : ` (HTTP ${response.status})`;
  const responseError = response.ok ? 'The Worker returned an unreadable or unexpected response.'
    : `The Worker returned HTTP ${response.status}.` + (typeof body?.error === 'string' ? ` ${reason(body.error)}` : '');
  let interrupted = false;
  const updates = pages.map(({ page }): PageUpdate => {
    const failure = failures.get(page);
    if (failure) {
      return { page, status: 'failed', reason: reason(failure.reason, failure.stage) + http, ...reported.get(page),
        retryCandidates: failure.reason === 'all_cards_rejected' ? [] : drafts.get(page) };
    }
    if (response.ok && Array.isArray(body?.cards) && Array.isArray(body.failedPages) && reported.has(page)) {
      return { page, status: 'complete', ...reported.get(page) };
    }
    interrupted = body?.error !== 'allowance_insufficient';
    return { page, status: 'failed', reason: responseError };
  });
  return {
    cards,
    metrics: inferenceMetrics(response, body, start),
    quizGeneration: body?.quizGeneration === true,
    interrupted,
    unavailable: failureCodes.includes('provider_unavailable')
      || (response.status === 503 && !failureCodes.includes('allowance_insufficient')),
    pages: updates,
  };
}

export async function generateFallbackChoices(cards: Card[], signal: AbortSignal) {
  const start = performance.now();
  try {
    const { response, body } = await post('generate', { choiceCards: cards.map(card => readCard({ ...card, choice: undefined })) }, signal);
    const choices = (response.ok && Array.isArray(body?.choices) ? body.choices : []).flatMap(value => {
      const entry = record(value);
      const index = count(entry?.index);
      const choice = readChoice(entry?.choice);
      return index !== undefined && index < cards.length && choice ? [{ index, choice }] : [];
    });
    const failed = !response.ok || !Array.isArray(body?.choices);
    const failureReason = !failed ? undefined : body?.error === 'allowance_insufficient'
      ? 'The remaining demo AI allowance was too small for the follow-up.' : reason(body?.error);
    return { choices, proposed: count(body?.proposedChoices) ?? 0, details: choiceDetails(body?.choiceDetails), failed, failureReason,
      metrics: inferenceMetrics(response, body, start) };
  } catch (error) {
    signal.throwIfAborted();
    return { choices: [], proposed: 0, failed: true, failureReason: 'The Worker could not be reached. Try generating questions again.',
      metrics: { elapsedMs: Math.round(performance.now() - start) } };
  }
}

export async function getFeedback(card: Card, answer: string, corrected: boolean, signal: AbortSignal) {
  const rubric = readCard({ ...card, choice: undefined });
  if (!rubric) throw new Error('This card could not be sent for feedback. You can self-review.');
  const { response, body } = await post('feedback', { card: rubric, answer, corrected }, signal);
  const feedback = response.ok && readFeedback(body?.feedback);
  if (feedback) return feedback;
  if (response.status === 503 && body?.error !== 'allowance_insufficient') throw new FeedbackUnavailableError(reason(body?.error ?? 'provider_unavailable'));
  throw new Error(reason(body?.error));
}

export async function simplifyExplanation(card: Card, signal: AbortSignal) {
  const rewriteCard = readCard({ ...card, choice: undefined });
  if (!rewriteCard) throw new Error('This card could not be sent for simplification.');
  const { response, body } = await post('generate', { rewriteCard }, signal);
  if (response.ok && boundedText(body?.explanation, 1_500)) return body.explanation;
  if (response.ok && body?.rejected === true) return undefined;
  throw new Error(reason(body?.error));
}
