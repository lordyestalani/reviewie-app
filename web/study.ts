import { cardContentKey, cardEvidenceKey, limits, readCard, readChoice, type Card, type ChoiceDetails, type Evidence } from '../src/contracts.ts';
import { dueRound } from './calendar-review.ts';
import type { Quiz, QuizSignal } from './quiz.ts';

export type Rating = 'missed' | 'partial' | 'understood';
export type ReviewMode = 'quick' | 'all' | 'retry' | 'due';
export type Source = { kind: 'sample' } | { kind: 'pdf'; file?: Blob; pageCount: number; attachmentOmitted?: true };
export type ChoiceCounts = { proposed: number; accepted: number; details?: ChoiceDetails };
export type InferenceMetrics = {
  elapsedMs: number; calls?: number; providerStarts?: number; inputTokens?: number; outputTokens?: number;
  neurons?: number; reservedNeurons?: number; truncatedCalls?: number;
};
type PageOutcome = { added: number; duplicates: number };
export type PageState = { status: 'pending' | 'complete' | 'failed'; reason?: string; choices?: ChoiceCounts;
  retryCandidates?: Card[]; outcome?: PageOutcome };
export type PageResult = PageState & { page: number };
export type SectionCheckpoint = Pick<PageState, 'status' | 'reason' | 'retryCandidates' | 'choices'> & { duplicates?: number };
export const questionFlags = {
  incorrect: 'Incorrect', ambiguous: 'Ambiguous', easy: 'Too easy',
  incomplete: 'Incomplete', duplicate: 'Duplicate', wording: 'Poorly worded',
} as const;
export type QuestionFlag = keyof typeof questionFlags;

export type StudyCard = Card & {
  id: string;
  revision: number;
  recallRevision?: number;
  excluded: boolean;
  generationFingerprint?: string;
  choiceRevision?: number;
  choiceAuthored?: boolean;
  choiceSource?: Pick<Card, 'page' | 'evidence'>;
  provenance?: 'local-template' | 'ai' | 'learner';
  simplifiedExplanation?: string;
  flag?: QuestionFlag;
};
export type Attempt = {
  cardId: string; rating: Rating; at: number; recallRevision?: number; answer?: string;
  method?: 'self' | 'ai' | 'override'; correction?: string;
};
type ChoiceAttempt = { revision: number; stage: 'automatic' | 'manual' | 'no-context' };
export type Round = { queue: string[]; retry: string[]; total: number; completed: number };
export type Reviewer = {
  id: string;
  title: string;
  source: Source;
  selection: number[];
  pageStates: Record<number, PageState>;
  cards: StudyCard[];
  history: Attempt[];
  keepTypedAnswers?: false;
  recallDraft?: { cardId: string; recallRevision: number; answer: string };
  round: Round | null;
  parkedPractice?: { round: Round | null; recallDraft?: Reviewer['recallDraft']; cardIds: string[] };
  quiz?: Quiz;
  quizSignals?: Record<string, QuizSignal>;
  generationMetrics?: InferenceMetrics;
  localPages?: Record<number, { count: number; failed?: boolean }>;
  enrichmentStarted?: boolean;
  sectionCheckpoints?: Record<number, Record<string, SectionCheckpoint>>;
  quizFallback?: { state: 'started' | 'complete' | 'failed'; choices?: ChoiceCounts; failureReason?: string;
    autoUsed?: boolean; manual?: boolean; attempted?: Record<string, ChoiceAttempt | number>; metrics?: InferenceMetrics };
  updatedAt: number;
};

export type CardEdits = Pick<Card, 'question' | 'explanation' | 'expectedIdeas'>;

const quickLimit = 10;

function toStudyCard(card: Card, generationFingerprint = cardContentKey(card), provenance?: StudyCard['provenance']): StudyCard {
  const { choice: candidate, ...base } = card;
  const choice = readChoice(candidate);
  return {
    ...base, id: crypto.randomUUID(), revision: 0, excluded: false, generationFingerprint,
    ...(provenance ? { provenance } : {}),
    ...(choice ? { choice, choiceRevision: 0 } : {}),
  };
}

export function currentChoice(card: StudyCard) {
  if (card.choiceRevision === card.revision) return readChoice(card.choice);
}

export function recallRevision(card: StudyCard) {
  return card.recallRevision ?? card.revision;
}

function matchesRecallRevision(card: StudyCard, attempt: Attempt) {
  // Legacy attempts are unambiguous only while the original recall rubric is current.
  return (attempt.recallRevision ?? 0) === recallRevision(card);
}

export function baseCardEdited(card: StudyCard) {
  return card.revision > 0 && card.generationFingerprint !== cardContentKey(card);
}

export function choiceAttempts(reviewer: Reviewer): Record<string, ChoiceAttempt> {
  const fallback = reviewer.quizFallback;
  // The old record stores only revisions. A manual summary may contain already-completed manual attempts.
  const legacyStage = fallback?.manual ? 'manual' : 'automatic';
  return Object.fromEntries(Object.entries(fallback?.attempted ?? {}).map(([id, value]) =>
    [id, typeof value === 'number' ? { revision: value, stage: legacyStage } : value]));
}

export function cardsForChoiceGeneration(reviewer: Reviewer, manual: boolean) {
  type TextCard = StudyCard & { evidence: Extract<Evidence, { kind: 'text' }> };
  const attempted = choiceAttempts(reviewer);
  const contextSize = (card: TextCard) => Math.ceil(card.evidence.quote.length / 32);
  const candidates = reviewer.cards.filter((card): card is TextCard => !card.excluded && card.provenance !== 'learner' && !currentChoice(card)
    && card.evidence.kind === 'text' && (manual || card.revision === 0)
    && (attempted[card.id]?.revision !== card.revision || (manual && attempted[card.id]?.stage === 'automatic'))
    && (reviewer.pageStates[card.page]?.status === 'complete'
      || (manual && card.provenance === 'local-template'
        && reviewer.localPages?.[card.page] !== undefined && !reviewer.localPages[card.page].failed)))
    .sort((left, right) => contextSize(right) - contextSize(left));
  return manual ? candidates : candidates.slice(0, limits.choiceFallbackCards);
}

export function editChoice(reviewer: Reviewer, cardId: string, revision: number, variant: unknown): Reviewer {
  const card = reviewer.cards.find(candidate => candidate.id === cardId);
  const choice = readChoice(variant);
  if (!choice || !card || card.evidence.kind !== 'text' || card.excluded || card.revision !== revision) return reviewer;
  const nextRevision = revision + 1;
  return {
    ...reviewer, updatedAt: Date.now(),
    cards: reviewer.cards.map(candidate => candidate.id === cardId
      ? { ...candidate, choice, revision: nextRevision, recallRevision: recallRevision(candidate),
        choiceRevision: nextRevision, choiceAuthored: true, choiceSource: undefined,
        generationFingerprint: candidate.generationFingerprint ?? cardContentKey(candidate) }
      : candidate),
  };
}

export function makeReviewer(title: string, source: Source, selection: number[], cards: Card[] = []): Reviewer {
  const pages = [...new Set(selection)].sort((left, right) => left - right);
  const status = source.kind === 'sample' ? 'complete' : 'pending';
  return {
    id: crypto.randomUUID(), title, source, selection: pages,
    pageStates: Object.fromEntries(pages.map(page => [page, { status }])),
    cards: cards.map(card => toStudyCard(card)), history: [], round: null, updatedAt: Date.now(),
  };
}

export function addLearnerCard(reviewer: Reviewer, card: Card): Reviewer {
  const valid = readCard({ ...card, choice: undefined });
  if (!valid || !(reviewer.source.kind === 'sample' ? valid.page === 1 : reviewer.selection.includes(valid.page))) return reviewer;
  const evidence = cardEvidenceKey(valid);
  if (reviewer.cards.some(saved => saved.page === valid.page && cardEvidenceKey(saved) === evidence)) return reviewer;
  return { ...reviewer, cards: [...reviewer.cards, toStudyCard(valid, undefined, 'learner')], updatedAt: Date.now() };
}

export function renameReviewer(reviewer: Reviewer, title: string): Reviewer {
  if (!title || title === reviewer.title) return reviewer;
  return { ...reviewer, title, updatedAt: Date.now() };
}

export function addInferenceMetrics(previous: InferenceMetrics | undefined, next: InferenceMetrics): InferenceMetrics {
  if (!previous) return next;
  const totals: InferenceMetrics = { elapsedMs: previous.elapsedMs + next.elapsedMs };
  for (const key of ['calls', 'providerStarts', 'inputTokens', 'outputTokens', 'neurons', 'reservedNeurons', 'truncatedCalls'] as const) {
    const left = previous[key];
    const right = next[key];
    if (left !== undefined && right !== undefined) totals[key] = left + right;
  }
  return totals;
}

function originalClaims(card: StudyCard): { ideas: string[]; explanation: string | null } | undefined {
  if (!card.revision || !card.generationFingerprint) return { ideas: card.expectedIdeas, explanation: card.explanation };
  try {
    // Older fingerprints store the original rubric without the explanation.
    const fingerprint = JSON.parse(card.generationFingerprint);
    const ideas = Array.isArray(fingerprint) ? fingerprint[1] : undefined;
    if (Array.isArray(ideas) && ideas.every(idea => typeof idea === 'string')) {
      return { ideas, explanation: typeof fingerprint[3] === 'string' ? fingerprint[3] : null };
    }
  } catch { /* The content key can still be used if an old fingerprint is unreadable. */ }
}

export function generationContext(cards: StudyCard[]): Card[] {
  return cards.filter(card => card.provenance !== 'learner').slice(-limits.priorIdeas).flatMap(card => {
    const claims = originalClaims(card);
    return claims ? [{ ...card, expectedIdeas: claims.ideas }] : [];
  });
}

function textObjectiveKey(card: Card, ideas = card.expectedIdeas) {
  if (card.evidence.kind === 'text') return `${card.page}:${cardEvidenceKey(card, ideas, null)}`;
}

export function mergePageResults(reviewer: Reviewer, pages: PageResult[], cards: Card[], provenance?: StudyCard['provenance']): Reviewer {
  const selected = new Set(reviewer.selection);
  const processed = new Set<number>();
  const pageStates = { ...reviewer.pageStates };
  for (const { page, status, reason, choices, retryCandidates, outcome } of pages) {
    if (!selected.has(page)) continue;
    processed.add(page);
    const previous = pageStates[page];
    const drafts = retryCandidates ?? previous?.retryCandidates;
    const tally = outcome ? { added: previous?.outcome?.added ?? 0, duplicates: outcome.duplicates }
      : previous?.outcome && { ...previous.outcome };
    pageStates[page] = { status, ...(reason ? { reason } : {}), ...(choices ? { choices } : {}),
      ...(status !== 'complete' && drafts?.length ? { retryCandidates: drafts } : {}), ...(tally ? { outcome: tally } : {}) };
  }

  const knownContent = new Map<string, number>();
  const knownEvidence = new Map<string, number>();
  const legacyEvidence = new Map<string, number>();
  const localObjectives = new Map<string, number>();
  const learnerEvidence = new Map<string, number>();
  for (const [index, card] of reviewer.cards.entries()) {
    if (card.provenance === 'learner') {
      learnerEvidence.set(card.page + ':' + cardEvidenceKey(card), index);
      const original = originalClaims(card);
      if (original) learnerEvidence.set(card.page + ':' + cardEvidenceKey(card, original.ideas, original.explanation), index);
      continue;
    }
    knownContent.set((card.revision && card.generationFingerprint) || cardContentKey(card), index);
    const claims = originalClaims(card);
    if (!claims) continue;
    const seen = claims.explanation === null ? legacyEvidence : knownEvidence;
    seen.set(cardEvidenceKey(card, claims.ideas, claims.explanation), index);
    const objective = card.provenance === 'local-template' && textObjectiveKey(card, claims.ideas);
    if (objective) localObjectives.set(objective, index);
  }
  const merged = [...reviewer.cards];
  for (const card of cards) {
    if (!processed.has(card.page)) continue;
    const fingerprint = cardContentKey(card);
    const evidence = cardEvidenceKey(card);
    const objective = provenance === 'ai' && textObjectiveKey(card);
    const existing = learnerEvidence.get(card.page + ':' + evidence) ?? knownContent.get(fingerprint) ?? knownEvidence.get(evidence)
      ?? (objective ? localObjectives.get(objective) : undefined)
      ?? (legacyEvidence.size ? legacyEvidence.get(cardEvidenceKey(card, card.expectedIdeas, null)) : undefined);
    const tally = pageStates[card.page].outcome;
    if (tally) {
      if (existing === undefined) tally.added++;
      else tally.duplicates++;
    }
    if (existing === undefined) {
      merged.push(toStudyCard(card, fingerprint, provenance));
    } else {
      const saved = merged[existing];
      const choice = readChoice(card.choice);
      if (!choice || saved.provenance === 'learner') continue;
      if (saved.choice || saved.revision !== 0 || saved.excluded) {
        const state = pageStates[card.page];
        const counts = state?.choices;
        if (counts) pageStates[card.page] = { ...state, choices: {
          ...counts, details: { ...counts.details, notSaved: (counts.details?.notSaved ?? 0) + 1 },
        } };
        continue;
      }
      const revision = saved.revision + 1;
      merged[existing] = { ...saved, choice, revision, choiceRevision: revision, recallRevision: recallRevision(saved),
        choiceSource: { page: card.page, evidence: card.evidence } };
    }
    const position = existing ?? merged.length - 1;
    knownContent.set(fingerprint, position);
    knownEvidence.set(evidence, position);
  }

  return { ...reviewer, cards: merged, pageStates, updatedAt: Date.now() };
}

export function saveSimplification(reviewer: Reviewer, id: string, revision: number, explanation: string): Reviewer {
  const card = reviewer.cards.find(candidate => candidate.id === id);
  if (!card || card.excluded || recallRevision(card) !== revision || baseCardEdited(card)) return reviewer;
  return { ...reviewer, updatedAt: Date.now(), cards: reviewer.cards.map(candidate => candidate === card
    ? { ...candidate, simplifiedExplanation: explanation } : candidate) };
}

export function mergeLocalPage(reviewer: Reviewer, page: number, cards: Card[], failed = false): Reviewer {
  if (!reviewer.localPages || !reviewer.selection.includes(page)) return reviewer;
  const merged = mergePageResults(reviewer, [{ page, status: 'complete' }], cards, 'local-template');
  return { ...merged, pageStates: reviewer.pageStates,
    localPages: { ...reviewer.localPages, [page]: { count: merged.cards.length - reviewer.cards.length, ...(failed ? { failed } : {}) } } };
}

export function latestRecallAttempts(cards: StudyCard[], history: Attempt[]) {
  const byId = new Map(cards.map(card => [card.id, card]));
  const latest = new Map<string, Attempt>();
  for (const attempt of history) {
    const card = byId.get(attempt.cardId);
    if (card && matchesRecallRevision(card, attempt) && attempt.at >= (latest.get(card.id)?.at ?? -Infinity)) {
      latest.set(card.id, attempt);
    }
  }
  return latest;
}

export function currentRecallResults(cards: StudyCard[], history: Attempt[]) {
  const byId = new Map(cards.map(card => [card.id, card]));
  const results = new Map<string, Attempt[]>();
  for (const attempt of history) {
    const card = byId.get(attempt.cardId);
    if (!card || !matchesRecallRevision(card, attempt)) continue;
    const attempts = results.get(card.id);
    if (attempts) attempts.push(attempt);
    else results.set(card.id, [attempt]);
  }
  for (const attempts of results.values()) attempts.sort((left, right) => left.at - right.at);
  return results;
}

function quickOrder(eligible: StudyCard[], history: Attempt[], random: () => number) {
  const lastAttempts = latestRecallAttempts(eligible, history);
  const ordered = eligible.map(card => ({ id: card.id, attempt: lastAttempts.get(card.id), tie: random() }));
  ordered.sort((left, right) => (left.attempt?.at ?? 0) - (right.attempt?.at ?? 0) || left.tie - right.tie);

  const difficult = ordered.filter(({ attempt }) => attempt && attempt.rating !== 'understood');
  const unseen = ordered.filter(({ attempt }) => !attempt);
  const familiar = ordered.filter(({ attempt }) => attempt?.rating === 'understood');

  const groups = [difficult, unseen, familiar];
  const counts = groups.map((group, index) => Math.min(group.length, [6, 3, 1][index]));
  let remaining = quickLimit - counts.reduce((total, count) => total + count, 0);
  for (const [index, group] of groups.entries()) {
    const extra = Math.min(remaining, group.length - counts[index]);
    counts[index] += extra;
    remaining -= extra;
  }
  return groups.flatMap((group, index) => group.slice(0, counts[index]).map(({ id }) => id));
}

export function reviewDue(reviewer: Reviewer, now = Date.now()) {
  const scope = reviewer.parkedPractice && new Set(reviewer.parkedPractice.cardIds);
  const scoped = scope ? { ...reviewer, cards: reviewer.cards.filter(card => scope.has(card.id)) } : reviewer;
  return dueRound(scoped, matchesRecallRevision, now);
}

export function startRound(reviewer: Reviewer, mode: ReviewMode = 'quick', random = Math.random, now = Date.now()): Reviewer {
  if (reviewer.round?.queue.length) return reviewer;
  if (mode === 'due') {
    const { queue } = reviewDue(reviewer, now);
    return queue.length ? { ...reviewer, updatedAt: now, round: { queue, retry: [], total: queue.length, completed: 0 } } : reviewer;
  }
  const scope = reviewer.parkedPractice && new Set(reviewer.parkedPractice.cardIds);
  const eligible = reviewer.cards.filter(card => !card.excluded && (!scope || scope.has(card.id)));
  const eligibleIds = new Set(eligible.map(card => card.id));
  const queue = mode === 'quick'
    ? quickOrder(eligible, reviewer.history, random)
    : mode === 'all'
      ? [...eligibleIds]
      : reviewer.round?.retry.filter(id => eligibleIds.has(id)) ?? [];
  return { ...reviewer, updatedAt: now, round: { queue, retry: [], total: queue.length, completed: 0 } };
}

export function startScopedPractice(reviewer: Reviewer, cardIds: string[]): Reviewer {
  if (reviewer.parkedPractice) return reviewer;
  const selected = new Set(cardIds);
  const queue = reviewer.cards.filter(card => selected.has(card.id) && !card.excluded).map(card => card.id);
  if (!queue.length) return reviewer;
  return {
    ...reviewer, updatedAt: Date.now(), recallDraft: undefined,
    parkedPractice: { round: reviewer.round, recallDraft: reviewer.recallDraft, cardIds: queue },
    round: { queue, retry: [], total: queue.length, completed: 0 },
  };
}

export function returnToRegularPractice(reviewer: Reviewer): Reviewer {
  if (!reviewer.parkedPractice) return reviewer;
  const { round, recallDraft } = reviewer.parkedPractice;
  return { ...reviewer, updatedAt: Date.now(), round, recallDraft, parkedPractice: undefined };
}

export function currentCard(reviewer: Reviewer): StudyCard | undefined {
  const next = reviewer.round?.queue[0];
  return reviewer.cards.find(card => card.id === next && !card.excluded);
}

export function currentRecallDraft(reviewer: Reviewer) {
  const card = currentCard(reviewer);
  const draft = reviewer.recallDraft;
  return card && draft?.cardId === card.id && draft.recallRevision === recallRevision(card) ? draft.answer : '';
}

export function withoutTypedAnswers(reviewer: Reviewer): Reviewer {
  return {
    ...reviewer, recallDraft: undefined,
    history: reviewer.history.map(({ answer: _answer, correction: _correction, ...attempt }) => attempt),
    ...(reviewer.parkedPractice ? { parkedPractice: { ...reviewer.parkedPractice, recallDraft: undefined } } : {}),
  };
}

export function setAnswerRetention(reviewer: Reviewer, keep: boolean): Reviewer {
  if ((reviewer.keepTypedAnswers !== false) === keep) return reviewer;
  return { ...(keep ? reviewer : withoutTypedAnswers(reviewer)), keepTypedAnswers: keep ? undefined : false, updatedAt: Date.now() };
}

export function saveRecallDraft(reviewer: Reviewer, answer: string): Reviewer {
  if (reviewer.keepTypedAnswers === false) return reviewer;
  const card = currentCard(reviewer);
  if (!card || answer.length > limits.answer || currentRecallDraft(reviewer) === answer) return reviewer;
  return { ...reviewer, updatedAt: Date.now(),
    recallDraft: answer ? { cardId: card.id, recallRevision: recallRevision(card), answer } : undefined };
}

export function rateCard(reviewer: Reviewer, cardId: string, submittedRevision: number, rating: Rating, at = Date.now(),
  answer = currentRecallDraft(reviewer), assessment?: Pick<Attempt, 'method' | 'correction'>): Reviewer {
  const { round } = reviewer;
  const card = currentCard(reviewer);
  if (!round || card?.id !== cardId || recallRevision(card) !== submittedRevision) return reviewer;

  const queue = round.queue.slice(1);
  const needsRetry = rating !== 'understood';
  const alreadyRepeated = round.retry.includes(cardId);
  const repeatNow = needsRetry && !alreadyRepeated && queue.length > 0;
  if (repeatNow) queue.push(cardId);
  const retry = needsRetry
    ? [...new Set([...round.retry, cardId])]
    : round.retry.filter(id => id !== cardId);

  return {
    ...reviewer,
    recallDraft: undefined,
    history: [...reviewer.history, { cardId, rating, at, recallRevision: submittedRevision,
      ...(assessment?.method ? { method: assessment.method } : {}),
      ...(reviewer.keepTypedAnswers !== false && answer ? { answer: answer.slice(0, limits.answer) } : {}),
      ...(reviewer.keepTypedAnswers !== false && assessment?.correction ? { correction: assessment.correction.slice(0, 1_000) } : {}) }],
    round: {
      queue, retry, total: round.total + Number(repeatNow), completed: round.completed + 1,
    },
    updatedAt: at,
  };
}

export function editCard(reviewer: Reviewer, cardId: string, edits: CardEdits): Reviewer {
  const card = reviewer.cards.find(candidate => candidate.id === cardId);
  if (!card) return reviewer;
  const updated = readCard({ ...card, ...edits, choice: undefined });
  if (!updated) return reviewer;
  if (updated.question === card.question && updated.explanation === card.explanation
    && updated.expectedIdeas.length === card.expectedIdeas.length
    && updated.expectedIdeas.every((idea, index) => idea === card.expectedIdeas[index])) return reviewer;

  return {
    ...reviewer, round: discardOldRepeats(reviewer.round, cardId), updatedAt: Date.now(),
    parkedPractice: updateParkedPractice(reviewer, cardId, discardOldRepeats),
    recallDraft: reviewer.recallDraft?.cardId === cardId ? undefined : reviewer.recallDraft,
    cards: reviewer.cards.map(candidate => candidate.id === cardId
      ? { ...candidate, ...updated, revision: candidate.revision + 1, recallRevision: undefined,
        choice: undefined, choiceRevision: undefined, choiceAuthored: undefined, choiceSource: undefined,
        simplifiedExplanation: undefined,
        generationFingerprint: candidate.generationFingerprint ?? cardContentKey(candidate) }
      : candidate),
  };
}

function discardOldRepeats(round: Round | null, cardId: string): Round | null {
  if (!round?.retry.includes(cardId)) return round;
  const first = round.queue.indexOf(cardId);
  const queue = round.queue.filter((id, index) => id !== cardId || index === first);
  return { ...round, queue, retry: round.retry.filter(id => id !== cardId), total: round.completed + queue.length };
}

function updateParkedPractice(reviewer: Reviewer, cardId: string, update: (round: Round | null, cardId: string) => Round | null) {
  const parked = reviewer.parkedPractice;
  if (!parked) return;
  return { ...parked, round: update(parked.round, cardId),
    recallDraft: parked.recallDraft?.cardId === cardId ? undefined : parked.recallDraft };
}

function removeFromRound(round: Round | null, cardId: string): Round | null {
  if (!round) return null;
  const queue = round.queue.filter(id => id !== cardId);
  const retry = round.retry.filter(id => id !== cardId);
  return { ...round, queue, retry, total: round.completed + queue.length };
}

export function excludeCard(reviewer: Reviewer, cardId: string): Reviewer {
  if (!reviewer.cards.some(card => card.id === cardId && !card.excluded)) return reviewer;
  return {
    ...reviewer, updatedAt: Date.now(), round: removeFromRound(reviewer.round, cardId),
    recallDraft: reviewer.recallDraft?.cardId === cardId ? undefined : reviewer.recallDraft,
    parkedPractice: updateParkedPractice(reviewer, cardId, removeFromRound),
    cards: reviewer.cards.map(card => card.id === cardId ? { ...card, excluded: true } : card),
  };
}

export function setQuestionFlag(reviewer: Reviewer, id: string, flag?: QuestionFlag): Reviewer {
  const card = reviewer.cards.find(item => item.id === id);
  if (!card || card.flag === flag) return reviewer;
  return { ...reviewer, updatedAt: Date.now(),
    cards: reviewer.cards.map(item => item.id === id ? { ...item, flag } : item) };
}

export function restoreCard(reviewer: Reviewer, cardId: string): Reviewer {
  if (!reviewer.cards.some(card => card.id === cardId && card.excluded)) return reviewer;
  return {
    ...reviewer, updatedAt: Date.now(),
    cards: reviewer.cards.map(card => card.id === cardId ? { ...card, excluded: false } : card),
  };
}

export function markUnderstood(reviewer: Reviewer, cardId: string, at = Date.now()): Reviewer {
  const card = reviewer.cards.find(candidate => candidate.id === cardId && !candidate.excluded);
  if (!card) return reviewer;
  const last = reviewer.history.findLast(attempt => attempt.cardId === cardId && matchesRecallRevision(card, attempt));
  if (!last || last.rating === 'understood') return reviewer;
  return {
    ...reviewer, updatedAt: at, round: removeFromRound(reviewer.round, cardId),
    history: [...reviewer.history, { cardId, rating: 'understood', at, recallRevision: recallRevision(card), method: 'override' }],
  };
}
