import { compactPriorIdeas, limits, readCard, record, type Card, type Page } from '../src/contracts.ts';
import { model } from '../src/inference.ts';
import { planSections } from '../web/checkpoints.ts';
import { makeLocalCards } from '../web/local-cards.ts';
import { submissionBlocks, type PageEvidence } from '../web/pdf.ts';
import { makeReviewer, mergeLocalPage, mergePageResults } from '../web/study.ts';

export type TrialPage = PageEvidence & { image?: string; rawText?: string };
export type Mode = 'local' | 'enrichment' | 'direct' | 'direct-quiz';
export type TrialResponse = { status: number; body: unknown; observed?: { proposed: number; verified: number; estimatedNeurons?: number } };
export type Transport = (body: { pages: Page[]; deferChoices: boolean; priorIdeas: ReturnType<typeof compactPriorIdeas> }) => Promise<TrialResponse>;
type Options = {
  id: string; pages: TrialPage[]; mode: Mode; trial: number; digest: string; revision: string;
  versions?: { prompts: string; processing: string };
  transport: Transport; retryPage?: number; seedCards?: Card[]; maxRequests?: number;
  now?: () => number; save?: (cards: Card[]) => Promise<void>;
};
const usageFields = ['calls', 'providerStarts', 'inputTokens', 'outputTokens', 'neurons', 'truncatedCalls'] as const;
const failureReasons = new Set(['provider_unavailable', 'provider_timeout', 'allowance_insufficient',
  'invalid_model_output', 'partial_model_output', 'all_cards_rejected', 'provider_error', 'source_rejected']);

function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function nullableSum(values: (number | null)[]) {
  return values.some(value => value === null) ? null : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

async function groups(pages: TrialPage[], mode: Mode): Promise<Page[][]> {
  const result: Page[][] = [];
  let pending: Page[] = [];
  for (const source of pages) {
    const structured = mode === 'enrichment';
    const { page, image } = source;
    const text = structured ? source.text : source.rawText ?? source.text;
    const evidenceBlocks = structured ? submissionBlocks(source) : undefined;
    const sections = await planSections({ page, text, image, ...(evidenceBlocks ? { evidenceBlocks } : {}) });
    if (pending.length && (image || sections.length !== 1 || pending.at(-1)!.page + 1 !== page)) {
      result.push(pending);
      pending = [];
    }
    if (image || sections.length !== 1) {
      result.push(...sections.map(part => [part.input]));
    } else {
      pending.push(sections[0].input);
      if (pending.length === limits.pages) {
        result.push(pending);
        pending = [];
      }
    }
  }
  if (pending.length) result.push(pending);
  return result;
}

export async function runTrial(options: Options) {
  const { id, mode, trial, revision, digest, transport, retryPage, seedCards, versions } = options;
  const now = options.now ?? (() => performance.now());
  const start = now();
  let firstUsableSaveMs: number | null = null;
  const selected = options.pages.filter(page => retryPage === undefined || retryPage === page.page);
  if (!selected.length) throw new Error('No selected trial pages');
  const selection = options.pages.map(page => page.page);
  let reviewer = makeReviewer(id, { kind: 'pdf', pageCount: Math.max(...selection) }, selection, seedCards);
  const save = async () => {
    await options.save?.(reviewer.cards);
    if (reviewer.cards.length && firstUsableSaveMs === null) firstUsableSaveMs = Math.round(now() - start);
  };
  let localCards = 0;
  if (retryPage === undefined && (mode === 'local' || mode === 'enrichment')) {
    reviewer = { ...reviewer, localPages: {} };
    for (const page of selected) {
      const before = reviewer.cards.length;
      reviewer = mergeLocalPage(reviewer, page.page, makeLocalCards(page));
      localCards += reviewer.cards.length - before;
      await save();
    }
  }

  const requests: { pages: number[]; status: number; elapsedMs: number }[] = [];
  const failures: { page: number; reason: string; stage?: string }[] = [];
  const counts = { rejected: 0, workerDuplicates: 0, workerAccepted: 0, mergedDuplicates: 0 };
  const observed = { proposed: [] as (number | null)[], verified: [] as (number | null)[], estimate: [] as (number | null)[] };
  const usage = Object.fromEntries(usageFields.map(field => [field, [] as (number | null)[]])) as Record<(typeof usageFields)[number], (number | null)[]>;
  for (const batch of mode === 'local' ? [] : await groups(selected, mode)) {
    if (options.maxRequests !== undefined && requests.length >= options.maxRequests) break;
    const requestStart = now();
    const { status, body: raw, observed: trace } = await transport({
      pages: batch, deferChoices: mode !== 'direct-quiz', priorIdeas: compactPriorIdeas(reviewer.cards),
    });
    const body = record(raw);
    const allowed = new Set(batch.map(page => page.page));
    const cards = (Array.isArray(body?.cards) ? body.cards.map(readCard) : []).filter((card): card is Card => !!card && allowed.has(card.page));
    const batchFailures = new Map<number, (typeof failures)[number]>();
    const rawFailures = Array.isArray(body?.failedPages) ? body.failedPages : [];
    for (const entry of rawFailures) {
      const failure = record(entry);
      if (!failure || typeof failure.page !== 'number' || !allowed.has(failure.page)) continue;
      const reason = typeof failure.reason === 'string' && failureReasons.has(failure.reason) ? failure.reason : 'other';
      const stage = failure.stage === 'generation' || failure.stage === 'verification' ? failure.stage : undefined;
      batchFailures.set(failure.page, { page: failure.page, reason, ...(stage ? { stage } : {}) });
    }
    if ((!body || !Array.isArray(body.cards) || status >= 400) && !batchFailures.size) {
      const reason = status === 0 ? 'no_response' : status >= 400 ? 'http_error' : 'invalid_response';
      for (const page of allowed) batchFailures.set(page, { page, reason });
    }
    failures.push(...batchFailures.values());
    const pageResults = Array.isArray(body?.pages) ? body.pages.map(record) : [];
    for (const page of pageResults) {
      if (typeof page?.page !== 'number' || !allowed.has(page.page)) continue;
      counts.rejected += number(page.rejectedCards) ?? 0;
      counts.workerDuplicates += number(page.duplicateCards) ?? 0;
      counts.workerAccepted += number(page.acceptedCards) ?? 0;
    }
    const before = reviewer.cards.length;
    reviewer = mergePageResults(reviewer, batch.map(({ page }) =>
      ({ page, status: batchFailures.has(page) ? 'failed' : 'complete' })), cards, 'ai');
    counts.mergedDuplicates += cards.length - (reviewer.cards.length - before);
    await save();
    observed.proposed.push(trace?.proposed ?? null);
    observed.verified.push(trace?.verified ?? null);
    observed.estimate.push(trace?.estimatedNeurons ?? null);
    const reported = record(body?.usage);
    for (const field of usageFields) usage[field].push(number(reported?.[field]));
    requests.push({ pages: [...allowed], status, elapsedMs: Math.round(now() - requestStart) });
    if (status === 0 || failures.some(failure => ['provider_timeout', 'provider_unavailable', 'allowance_insufficient'].includes(failure.reason))) {
      break;
    }
  }
  const totals = Object.fromEntries(usageFields.map(field => [field, nullableSum(usage[field])])) as Record<(typeof usageFields)[number], number | null>;
  const { neurons, ...otherTotals } = totals;
  return {
    cards: reviewer.cards,
    summary: {
      schemaVersion: 1, id, revision, digest, trial, mode, run: retryPage === undefined ? 'cold' : 'retry', model, versions,
      firstUsableSaveMs, completionMs: Math.round(now() - start), requests: requests.length, requestGroups: requests,
      failures,
      unsubmittedPages: mode === 'local' ? [] : selected.map(page => page.page).filter(page => !requests.some(request => request.pages.includes(page))),
      counts: { pages: selected.length, textPages: selected.filter(page => page.text).length, imagePages: selected.filter(page => page.image).length,
        blocks: selected.reduce((sum, page) => sum + page.blocks.length, 0), localCards,
        proposed: nullableSum(observed.proposed), verified: nullableSum(observed.verified), ...counts,
        retained: reviewer.cards.length, retainedChoices: reviewer.cards.filter(card => card.choice).length },
      usage: { ...otherTotals, reportedNeurons: neurons, estimatedNeurons: nullableSum(observed.estimate) },
    },
  };
}
