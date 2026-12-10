import { normalizeQuote, pageSectionSpans, supportsCard, type Card, type Page } from '../src/contracts.ts';
import { mergePageResults, type ChoiceCounts, type PageResult, type Reviewer, type SectionCheckpoint } from './study.ts';

export const processingVersions = Object.freeze({ extraction: 4, templates: 1, generation: 5, verification: 8 });
const processingVersion = JSON.stringify(processingVersions);
export type PlannedSection = { key: string; input: Page };

export async function planSections(page: Page, version = processingVersion): Promise<PlannedSection[]> {
  return Promise.all(pageSectionSpans(page).map(async ({ input, start, end }) => {
    const material = new TextEncoder().encode(JSON.stringify([version, start, end, input]));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', material));
    const key = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    const text = normalizeQuote(input.text);
    const evidenceBlocks = input.evidenceBlocks?.map(({ heading, ...block }) =>
      heading && text.includes(normalizeQuote(heading)) ? { ...block, heading } : block);
    return { key, input: { ...input, ...(evidenceBlocks ? { evidenceBlocks } : {}) } };
  }));
}

export function sectionInput(reviewer: Reviewer, section: PlannedSection, legacy = false): Page | undefined {
  const { input, key } = section;
  const page = reviewer.sectionCheckpoints?.[input.page];
  const checkpoint = page?.[key];
  if (checkpoint?.status === 'complete') return;
  const drafts = checkpoint?.retryCandidates ?? (legacy && !page ? reviewer.pageStates[input.page]?.retryCandidates : undefined);
  return drafts?.length && drafts.every(card => supportsCard(input, card)) ? { ...input, retryCandidates: drafts } : input;
}

function addChoices(previous?: ChoiceCounts, current?: ChoiceCounts): ChoiceCounts | undefined {
  if (!previous || !current) return current ?? previous;
  const details = { ...previous.details };
  for (const [key, count] of Object.entries(current.details ?? {})) {
    const name = key as keyof typeof details;
    if (count) details[name] = (details[name] ?? 0) + count;
  }
  return { proposed: previous.proposed + current.proposed, accepted: previous.accepted + current.accepted, details };
}

export function saveSection(reviewer: Reviewer, plan: PlannedSection[], section: PlannedSection, result: PageResult, cards: Card[]): Reviewer {
  const { page } = section.input;
  if (!reviewer.selection.includes(page) || result.page !== page) return reviewer;
  const previous = reviewer.sectionCheckpoints?.[page];
  const old = previous?.[section.key];
  if (old?.status === 'complete') return reviewer;
  const checkpoints: Record<string, SectionCheckpoint> = Object.fromEntries(plan.flatMap(({ key }) =>
    previous?.[key] ? [[key, previous[key]]] : []));
  const retryCandidates = result.retryCandidates ?? old?.retryCandidates;
  checkpoints[section.key] = { status: result.status, reason: result.reason,
    choices: result.choices ?? old?.choices, duplicates: result.outcome?.duplicates ?? old?.duplicates,
    ...(result.status !== 'complete' && retryCandidates?.length ? { retryCandidates } : {}) };
  const failure = Object.values(checkpoints).find(checkpoint => checkpoint.status === 'failed');
  const status = plan.every(({ key }) => checkpoints[key]?.status === 'complete') ? 'complete' : failure ? 'failed' : 'pending';
  const summaries = Object.values(checkpoints);
  const outcome = summaries.some(checkpoint => checkpoint.duplicates !== undefined)
    ? { added: 0, duplicates: summaries.reduce((total, checkpoint) => total + (checkpoint.duplicates ?? 0), 0) } : undefined;
  const choices = summaries.reduce<ChoiceCounts | undefined>((total, checkpoint) => addChoices(total, checkpoint.choices), undefined);
  const next = mergePageResults(reviewer, [{ page, status, reason: failure?.reason ?? (status === 'pending' ? result.reason : undefined),
    choices, outcome, retryCandidates: [] }], cards, 'ai');
  const checkpoint = checkpoints[section.key];
  const merged = next.pageStates[page];
  if (outcome && merged.outcome) checkpoint.duplicates = (checkpoint.duplicates ?? 0) + merged.outcome.duplicates - outcome.duplicates;
  const unsaved = (merged.choices?.details?.notSaved ?? 0) - (choices?.details?.notSaved ?? 0);
  if (unsaved > 0 && checkpoint.choices) checkpoint.choices = { ...checkpoint.choices,
    details: { ...checkpoint.choices.details, notSaved: (checkpoint.choices.details?.notSaved ?? 0) + unsaved } };
  return { ...next, sectionCheckpoints: { ...reviewer.sectionCheckpoints, [page]: checkpoints } };
}
