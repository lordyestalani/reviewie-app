import { boundedText, type Card, cardContentKey, cardEvidenceKey, type Choice, type ChoiceDetails, conceptKey, limits, normalizeQuote, type Page, type PriorIdea, pageSections, readCard, readChoice, readFeedback, readPriorIdeas, record, resolveBlockEvidence, scalarQuantity, selectedPages, supportsCard } from './contracts.ts';
import { type AiBinding, choiceFallbackInput, evidenceCheckInput, feedbackInput, generateInput, infer, model, ProviderNotStartedError, providerUnavailable, simplifyInput, usageTotal } from './inference.ts';

export type Env = { AI?: AiBinding; QUIZ_GENERATION?: string };

export class InsufficientAllowanceError extends ProviderNotStartedError {}
export class ProviderTimeoutError extends Error {}

function inferenceFailure(error: unknown) {
  if (error instanceof InsufficientAllowanceError) return 'allowance_insufficient';
  if (error instanceof ProviderTimeoutError) return 'provider_timeout';
  return providerUnavailable(error) ? 'provider_unavailable' : 'provider_error';
}

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readBody(request: Request) {
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limits.body) throw new RangeError();
      body += decoder.decode(chunk.value, { stream: true });
    }
    return record(JSON.parse(body + decoder.decode()));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function confirmedIndices(value: unknown, count: number, unique = false): Set<number> | undefined {
  if (Array.isArray(value) && value.every(index => Number.isSafeInteger(index) && index >= 0 && index < count)) {
    const indices = new Set<number>(value);
    if (!unique || indices.size === value.length) return indices;
  }
}

function addsExclusiveTiming(card: Card) {
  if (card.evidence.kind !== 'text') return false;
  const quote = normalizeQuote(card.evidence.quote).toLowerCase();
  // Leave wording that may express a restriction to the semantic verifier.
  if (/\b(?:only|exclusively|always|never|not|unless|except|otherwise|must|requires?|required)\b/u.test(quote)) return false;
  return [card.question, card.explanation, ...card.expectedIdeas].some(claim => {
    const conditions = normalizeQuote(claim).toLowerCase().matchAll(/\b(?:only|exclusively|specifically) ((?:while|when|if) [^.!?;,:]+)/gu);
    return [...conditions].some(([, condition]) => quote.includes(condition.trim()));
  });
}

function mixesTimingConditions(choice: Choice, card: Card, sourceText?: string) {
  const timingStem = /^(?:when |(?:in|under) (?:which|what) (?:condition|state))/iu.test(choice.stem);
  const condition = (value: string) => value.trim().replace(/^(?:(?:while|when|if) )?(?:(?:the|an?) )?/u, '');
  const timing = (label: string) => {
    const text = normalizeQuote(label).toLowerCase().replace(/[.!?]+$/u, '');
    if (/^(?:while|when|if) /u.test(text) || (timingStem && /\b(?:is|are)\b/u.test(text))) return condition(text);
  };
  const key = choice.options.find(option => option.id === choice.correctId);
  const keyCondition = key && timing(key.label);
  if (!keyCondition) return false;
  const subject = keyCondition.match(/^(.+?) (?:is|are) \S/u)?.[1];
  if (!subject) return false;
  const mixed = choice.options.flatMap(option => {
    const other = option.id === choice.correctId ? undefined : timing(option.label);
    return other && !other.startsWith(`${subject} `) ? [other] : [];
  });
  if (!mixed.length) return false;
  if (card.evidence.kind !== 'text') return true;
  const quote = normalizeQuote(card.evidence.quote).toLowerCase();
  const clauses = normalizeQuote(sourceText ?? quote).toLowerCase().split(/[.!?;,]+/u).map(clause => clause.trim()).filter(Boolean);
  const keyClause = clauses.findIndex(clause => quote.includes(clause)
    && condition(clause.match(/\b(?:only|exclusively) (?:when|while|if) (.+)$/u)?.[1] ?? '') === keyCondition);
  if (keyClause < 0) return true;
  const event = clauses[keyClause].split(/ (?:only|exclusively) (?:when|while|if) /u)[0];
  const verb = event.split(' ').at(-1);
  const negative = new Set(clauses.slice(keyClause + 1).flatMap((clause, distance) => {
    const match = clause.match(/^(.+?) (?:never|does not|do not|cannot) (.+?) (?:when|while|if) (.+)$/u);
    if (!match) return [];
    const [, actor, action, scope] = match;
    if (`${actor} ${action}` !== event && !(distance === 0 && /^(?:it|they)$/u.test(actor) && action === verb)) return [];
    return scope.split(/\s+or\s+/u).map(condition);
  }));
  return mixed.some(other => !negative.has(other));
}

function overlapsKeyedBound(choice: Choice) {
  const numberWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  function parse(label: string) {
    const match = normalizeQuote(label).toLowerCase().replace(/[.!?]+$/u, '').match(
      /^(?:(at most|at least|up to|no more than|no fewer than|exactly) )?(\d+(?:\.\d+)?|[a-z]+)(?: ([\p{L}%]+))?$/u);
    if (!match) return;
    const [, bound, amount, unit = ''] = match;
    const word = numberWords.indexOf(amount);
    const quantity = scalarQuantity(`${word >= 0 ? word : amount} ${unit}`);
    if (quantity) return { bound, value: quantity.value,
      unit: quantity.unit.length > 3 ? quantity.unit.replace(/s$/u, '') : quantity.unit };
  }
  const key = choice.options.find(option => option.id === choice.correctId);
  const bound = key && parse(key.label);
  if (!bound?.bound || bound.bound === 'exactly') return false;
  const isUpper = (qualifier: string) => ['at most', 'up to', 'no more than'].includes(qualifier);
  const upper = isUpper(bound.bound);
  const asksForLimit = /\b(?:maximum|minimum|maximal|minimal|upper limit|lower limit)\b/iu.test(choice.stem);
  return choice.options.some(option => {
    if (option.id === choice.correctId) return false;
    const other = parse(option.label);
    if (!other || (other.unit && bound.unit && other.unit !== bound.unit)) return false;
    if (other.bound && other.bound !== 'exactly') {
      if (isUpper(other.bound) !== upper) return false;
      if (asksForLimit) return other.value === bound.value;
      return upper ? other.value >= bound.value : other.value <= bound.value;
    }
    if (asksForLimit) return other.value === bound.value;
    return upper ? other.value <= bound.value : other.value >= bound.value;
  });
}

function requireArrowDirection(card: Card) {
  const { evidence, expectedIdeas } = card;
  if (evidence.kind !== 'arrow' || expectedIdeas.length !== 2 || !/\b(?:direction|relationship|arrow)\b/iu.test(card.question)) return card;
  const endpoints = expectedIdeas.map(conceptKey);
  if (endpoints.includes(conceptKey(evidence.from)) && endpoints.includes(conceptKey(evidence.to))) {
    return { ...card, expectedIdeas: [`From ${evidence.from} to ${evidence.to}.`] };
  }
  return card;
}

function preserveStructuredRecallScope(card: Card) {
  if (card.evidence.kind !== 'text' || !card.evidence.blockId) return card;
  const quote = card.evidence.quote;
  const temporal = normalizeQuote(quote).match(/^([^.!?]+?) (when|while) ([^.!?]+)[.!?]?$/iu);
  const causalQuestion = /^(?:what causes|what makes|why does|why do|why is|why are)\b/iu;
  const causalSource = /\b(?:because|due to|as a result|causes?|results? in|leads? to)\b/iu;
  if (temporal && causalQuestion.test(card.question) && !causalSource.test(quote)) {
    const [, event, conjunction, condition] = temporal;
    return { ...card, question: `${event}. When does this happen?`, explanation: quote, choice: undefined,
      expectedIdeas: [`${conjunction[0].toUpperCase()}${conjunction.slice(1)} ${condition}.`] };
  }
  const timingSource = /\b(?:when|while|once|until|before|after|during|if|unless|as)\b/iu;
  const trailingPremise = card.question.match(/^((?:where|what|which|how)\b[^?]+?) (?:once|as soon as) ([^?]+)\?$/iu);
  const repairQuestion = trailingPremise && !timingSource.test(quote);
  const stem = ` ${conceptKey(card.question)} `;
  const ideas = card.expectedIdeas.filter(idea => !stem.includes(` ${conceptKey(idea)} `));
  return { ...card, explanation: quote, ...(repairQuestion ? { question: `${trailingPremise[1]}?`, choice: undefined } : {}),
    expectedIdeas: ideas.length ? ideas : card.expectedIdeas };
}

async function generate(ai: AiBinding, pages: Page[], choices: boolean, earlier: PriorIdea[]) {
  const cards: Card[] = [];
  const knownContent = new Map<string, number>();
  const knownEvidence = new Map<string, number>();
  const usage = usageTotal();
  const failures = new Map<number, { reason: string; stage?: 'generation' | 'verification' }>();
  const retryCandidates: { page: number; cards: Card[] }[] = [];
  type Result = { page: number; acceptedCards: number; rejectedCards: number; duplicateCards: number; proposedChoices: number; acceptedChoices: number; duplicateChoices: number; choiceDetails: ChoiceDetails };
  const pageResults: Result[] = [];
  const resultsByPage = new Map<number, (typeof pageResults)[number]>();
  let paused = false;

  for (const source of pages) {
    const details = { malformed: 0, visual: 0, parentRejected: 0, sourceRejected: 0, invalidVerification: 0, skipped: 0 };
    const result = { page: source.page, acceptedCards: 0, rejectedCards: 0, duplicateCards: 0, proposedChoices: 0, acceptedChoices: 0, duplicateChoices: 0,
      choiceDetails: details };
    pageResults.push(result);
    resultsByPage.set(source.page, result);
    const sections = pageSections(source);
    const fail = (reason: string, stage?: 'generation' | 'verification') => {
      if (!failures.has(source.page) || reason === 'provider_unavailable' || reason === 'allowance_insufficient') {
        failures.set(source.page, { reason, ...(stage ? { stage } : {}) });
      }
    };
    for (const page of sections) {
      if (paused) {
        fail('provider_unavailable');
        break;
      }
      let output;
      const truncatedBefore = usage.truncatedCalls ?? 0;
      try {
        output = page.retryCandidates ? { cards: page.retryCandidates }
          : await infer(ai, generateInput(page, cards, choices, earlier), usage, true);
      } catch (error) {
        const reason = inferenceFailure(error);
        paused = reason === 'provider_unavailable';
        fail(reason);
        if (reason === 'allowance_insufficient') break;
        continue;
      }
      if (!Array.isArray(output?.cards)) {
        fail('invalid_model_output', 'generation');
        continue;
      }
      const truncated = (usage.truncatedCalls ?? 0) > truncatedBefore;
      const rejectedBefore = result.rejectedCards;
      const candidates: Card[] = [];
      for (const candidate of output.cards) {
        const raw = record(candidate);
        const proposed = choices && raw?.choice != null;
        if (proposed) result.proposedChoices++;
        const parsed = readCard(candidate);
        const grounded = parsed && resolveBlockEvidence(page, requireArrowDirection(parsed));
        const card = grounded && (page.evidenceBlocks ? preserveStructuredRecallScope(grounded) : grounded);
        if (!card || !supportsCard(page, card)) {
          result.rejectedCards++;
          if (proposed) details.parentRejected++;
          continue;
        }
        if (proposed && card.evidence.kind !== 'text') details.visual++;
        else if (proposed && !card.choice) details.malformed++;
        else if (choices && card.evidence.kind === 'text' && (raw?.choiceSkip === 'insufficient_evidence' || raw?.choiceSkip === 'ambiguous')) details.skipped++;
        if (!choices || card.evidence.kind !== 'text') delete card.choice;
        candidates.push(card);
      }
      if (!candidates.length) {
        if (result.rejectedCards > rejectedBefore || truncated) fail('invalid_model_output', 'generation');
        continue;
      }
      const saveRetry = () => {
        if (sections.length === 1 && !truncated && candidates.length <= limits.retryCandidates) retryCandidates.push({ page: page.page, cards: candidates });
      };

      let verification;
      try {
        verification = await infer(ai, evidenceCheckInput(page, candidates, choices), usage);
      } catch (error) {
        const reason = inferenceFailure(error);
        paused = reason === 'provider_unavailable';
        fail(reason);
        result.rejectedCards += candidates.length;
        saveRetry();
        if (reason === 'allowance_insufficient') break;
        continue;
      }
      const confirmed = confirmedIndices(verification?.confirmed, candidates.length);
      if (confirmed) {
        for (const index of confirmed) if (addsExclusiveTiming(candidates[index])) confirmed.delete(index);
      }
      if (!confirmed?.size) {
        details[confirmed ? 'parentRejected' : 'invalidVerification'] += candidates.filter(card => card.choice).length;
        if (confirmed) fail('all_cards_rejected');
        else fail('invalid_model_output', 'verification');
        result.rejectedCards += candidates.length;
        if (!confirmed) saveRetry();
        continue;
      }
      if (truncated) fail('partial_model_output');

      const confirmedChoices = choices ? confirmedIndices(verification?.confirmedChoices, candidates.length, true) : undefined;
      for (const [index, card] of candidates.entries()) {
        if (!confirmed.has(index)) {
          result.rejectedCards++;
          if (card.choice) details.parentRejected++;
          continue;
        }
        const content = cardContentKey(card);
        const citation = cardEvidenceKey(card);
        if (card.choice && (!confirmedChoices?.has(index) || mixesTimingConditions(card.choice, card, page.text) || overlapsKeyedBound(card.choice))) {
          details[confirmedChoices ? 'sourceRejected' : 'invalidVerification']++;
          delete card.choice;
        }
        const existing = knownContent.get(content) ?? knownEvidence.get(citation);
        if (existing === undefined) {
          cards.push(card);
        } else if (card.choice && !cards[existing].choice) {
          const previous = resultsByPage.get(cards[existing].page)!;
          previous.acceptedCards--;
          previous.duplicateCards++;
          cards[existing] = card;
        } else {
          result.duplicateCards++;
          if (card.choice) result.duplicateChoices++;
          continue;
        }
        const position = existing ?? cards.length - 1;
        knownContent.set(content, position);
        knownEvidence.set(citation, position);
        if (card.choice) result.acceptedChoices++;
        result.acceptedCards++;
      }
    }
  }
  const failedPages = [...failures].map(([page, failure]) => ({ page, ...failure }));
  const unavailable = paused || failedPages.some(page => page.reason === 'allowance_insufficient');
  const status = cards.length || failedPages.length < pages.length ? 200 : unavailable ? 503 : 502;
  const results = pageResults.map(result => ({ ...result,
    rejectedChoices: result.proposedChoices - result.acceptedChoices - result.duplicateChoices,
  }));
  return json({ model, cards, failedPages, retryCandidates, pages: results, quizGeneration: choices, usage }, status);
}

async function generateFallback(ai: AiBinding, cards: Card[]) {
  const usage = usageTotal();
  let proposedChoices = 0;
  const choiceDetails: ChoiceDetails = {};
  try {
    const output = await infer(ai, choiceFallbackInput(cards), usage);
    if (!Array.isArray(output?.choices)) return json({ error: 'invalid_model_output', usage }, 502);
    proposedChoices = output.choices.length;
    const indices = new Set<number>();
    const proposals = output.choices.flatMap(raw => {
      const proposal = record(raw);
      const index = proposal?.index;
      const choice = readChoice(proposal?.choice);
      if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= cards.length || indices.has(index) || !choice) return [];
      indices.add(index);
      return [{ index, choice }];
    });
    choiceDetails.malformed = proposedChoices - proposals.length;
    if (!proposals.length) return json({ choices: [], proposedChoices, choiceDetails, usage });
    const verification = await infer(ai, choiceFallbackInput(cards, proposals), usage);
    const confirmed = confirmedIndices(verification?.confirmedChoices, cards.length, true);
    if (!confirmed) {
      choiceDetails.invalidVerification = proposals.length;
      return json({ error: 'invalid_model_output', proposedChoices, choiceDetails, usage }, 502);
    }
    const choices = proposals.filter(({ index, choice }) => confirmed.has(index) && !mixesTimingConditions(choice, cards[index]) && !overlapsKeyedBound(choice));
    choiceDetails.sourceRejected = proposals.length - choices.length;
    return json({ choices, proposedChoices, choiceDetails, usage });
  } catch (error) {
    const reason = inferenceFailure(error);
    return json({ error: reason, proposedChoices, choiceDetails, usage }, reason === 'provider_error' ? 502 : 503);
  }
}

async function evaluate(ai: AiBinding, card: Card, answer: string, corrected: boolean) {
  const usage = usageTotal();
  try {
    const feedback = readFeedback(await infer(ai, feedbackInput(card, answer, corrected), usage));
    if (feedback) return json({ model, feedback, usage });
    return json({ model, error: 'invalid_model_output', usage }, 502);
  } catch (error) {
    const reason = inferenceFailure(error);
    return json({ model, error: reason, usage }, reason === 'provider_error' ? 502 : 503);
  }
}

async function simplify(ai: AiBinding, card: Card) {
  const usage = usageTotal();
  try {
    const output = await infer(ai, simplifyInput(card), usage);
    if (!boundedText(output?.explanation, 1_500)) return json({ error: 'invalid_model_output', usage }, 502);
    const explanation = output.explanation.trim();
    const verification = await infer(ai, simplifyInput(card, explanation), usage);
    const confirmed = confirmedIndices(verification?.confirmed, 1, true);
    if (!confirmed) return json({ error: 'invalid_model_output', usage }, 502);
    const accepted = confirmed.has(0) && !addsExclusiveTiming({ ...card, explanation });
    return json({ ...(accepted ? { explanation } : {}), rejected: !accepted, usage });
  } catch (error) {
    const reason = inferenceFailure(error);
    return json({ error: reason, usage }, reason === 'provider_error' ? 502 : 503);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/api/health') {
      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
      return json({ ok: true, aiConfigured: Boolean(env.AI), model });
    }
    if (path !== '/api/generate' && path !== '/api/feedback') return json({ error: 'not_found' }, 404);
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const contentType = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') return json({ error: 'unsupported_media_type' }, 415);
    let body;
    try {
      body = await readBody(request);
    } catch (error) {
      if (error instanceof RangeError) return json({ error: 'request_too_large' }, 413);
      return json({ error: 'invalid_json' }, 400);
    }
    if (path === '/api/generate') {
      if (body?.rewriteCard !== undefined) {
        const card = readCard(body.rewriteCard);
        if (body.pages !== undefined || body.choiceCards !== undefined || card?.evidence.kind !== 'text') return json({ error: 'invalid_rewrite_card' }, 400);
        if (!env.AI) return json({ error: 'provider_unavailable' }, 503);
        return simplify(env.AI, card);
      }
      if (body?.choiceCards !== undefined) {
        const raw = body.choiceCards;
        if (body.pages !== undefined || !Array.isArray(raw) || !raw.length || raw.length > limits.choiceFallbackCards) return json({ error: 'invalid_choice_cards' }, 400);
        const cards = raw.map(readCard);
        if (!cards.every((card): card is Card => card?.evidence.kind === 'text' && !card.choice)) return json({ error: 'invalid_choice_cards' }, 400);
        if (!env.AI || env.QUIZ_GENERATION !== 'true') return json({ error: 'provider_unavailable' }, 503);
        return generateFallback(env.AI, cards);
      }
      const pages = selectedPages(body?.pages);
      if (!pages) return json({ error: 'invalid_pages' }, 400);
      const earlier = readPriorIdeas(body?.priorIdeas ?? []);
      if (!earlier) return json({ error: 'invalid_prior_ideas' }, 400);
      if (body?.deferChoices !== undefined && typeof body.deferChoices !== 'boolean') return json({ error: 'invalid_quiz_policy' }, 400);
      if (!env.AI) return json({ error: 'provider_unavailable' }, 503);
      return generate(env.AI, pages, env.QUIZ_GENERATION === 'true' && body?.deferChoices !== true, earlier);
    }
    const card = readCard(body?.card);
    const answer = body?.answer;
    if (!card || !boundedText(answer, limits.answer)) return json({ error: 'invalid_feedback_input' }, 400);
    if (!env.AI) return json({ error: 'provider_unavailable' }, 503);
    return evaluate(env.AI, card, answer.trim(), body?.corrected === true);
  },
};
