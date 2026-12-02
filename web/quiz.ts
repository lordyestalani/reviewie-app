import type { Card, Choice } from '../src/contracts.ts';
import { baseCardEdited, currentChoice, type Reviewer, type StudyCard } from './study.ts';

export type QuizMode = 'practice' | 'exam';
export type QuizItem = Choice & Pick<Card, 'page' | 'explanation' | 'evidence'> & {
  cardId: string;
  revision: number;
  authored: boolean;
  editedEvidence: boolean;
  figure?: 'butterfly-cycle';
};
type QuizAnswer = { optionId: string; checked?: true };
export type Quiz = {
  id: string;
  mode: QuizMode;
  status: 'active' | 'finished';
  items: QuizItem[];
  answers: Record<string, QuizAnswer>;
  cursor: number;
};
export type QuizSignal = { revision: number; correct: boolean; at: number };
type Eligible = { card: StudyCard; choice: Choice };
type Draw = { random?: () => number; replaceId?: string; retryId?: string };

function quizFigure(reviewer: Reviewer, card: StudyCard) {
  if (reviewer.source.kind === 'sample' && card.evidence.kind === 'arrow' && !card.choiceAuthored) return 'butterfly-cycle' as const;
}

export function quizMissingStimulus(quiz?: Quiz) {
  return quiz?.status === 'active' && quiz.items.some(item => item.evidence.kind !== 'text' && !item.figure);
}

export function quizPool(reviewer: Reviewer): Eligible[] {
  const pages = new Set(reviewer.selection);
  return reviewer.cards.flatMap(card => {
    const choice = currentChoice(card);
    const source = card.choiceSource ?? card;
    return choice && !card.excluded && (reviewer.source.kind === 'sample' || (pages.has(card.page) && pages.has(source.page)))
      && (source.evidence.kind === 'text' || quizFigure(reviewer, card)) ? [{ card, choice }] : [];
  });
}

export function emptyQuizReason(reviewer: Reviewer) {
  const outcomes = Object.values(reviewer.pageStates).flatMap(page => page.choices ? [page.choices] : []);
  const fallback = reviewer.quizFallback;
  if (fallback?.choices) outcomes.push(fallback.choices);
  const has = (key: keyof NonNullable<(typeof outcomes)[number]['details']>) =>
    outcomes.some(result => (result.details?.[key] ?? 0) > 0);
  const reasons = [
    has('notSaved') && 'Verified questions matched cards already saved in this reviewer.',
    !has('notSaved') && outcomes.some(result => result.accepted > 0) && 'Previously verified choices are no longer eligible.',
    has('invalidVerification') && 'AI returned an unreadable check for some quiz questions.',
    has('malformed') && 'Some generated quiz questions had invalid options or an invalid answer key.',
    (has('sourceRejected') || has('parentRejected')) && 'Some quiz questions did not pass the source check.',
    has('visual') && 'Questions that depend on an uploaded figure are available in ordinary review.',
    has('duplicate') && 'Some verified questions repeated a saved concept.',
    has('skipped') && 'AI skipped concepts where it could not make a fair choice question.',
  ].filter(Boolean);
  if (!reasons.length && outcomes.length) reasons.push(outcomes.some(result => result.proposed > 0)
    ? 'AI proposed quiz questions, but none passed the source check.'
    : 'AI did not propose any quiz questions for the completed pages.');
  if (fallback && fallback.state !== 'complete') {
    reasons.push('The follow-up for quiz questions did not finish.');
    if (fallback.failureReason) reasons.push(fallback.failureReason);
  }
  return reasons.join(' ');
}

function shuffle<T>(values: T[], random: () => number): T[] {
  const shuffled = [...values];
  for (let end = shuffled.length - 1; end > 0; end--) {
    const index = Math.floor(random() * (end + 1));
    [shuffled[end], shuffled[index]] = [shuffled[index], shuffled[end]];
  }
  return shuffled;
}

function practiceDraw(reviewer: Reviewer, pool: Eligible[], count: number, random: () => number) {
  const latest = new Map<string, { at: number; correct: boolean }>();
  for (const { cardId, at, rating } of reviewer.history) {
    if (at >= (latest.get(cardId)?.at ?? -Infinity)) latest.set(cardId, { at, correct: rating === 'understood' });
  }
  const groups: Record<'difficult' | 'unseen' | 'familiar', { entry: Eligible; at: number }[]> = {
    difficult: [], unseen: [], familiar: [],
  };
  for (const entry of shuffle(pool, random)) {
    const recall = latest.get(entry.card.id);
    const quiz = reviewer.quizSignals?.[entry.card.id];
    const signal = quiz?.revision === entry.card.revision && (!recall || quiz.at > recall.at) ? quiz : recall;
    const group = !signal ? 'unseen' : signal.correct ? 'familiar' : 'difficult';
    groups[group].push({ entry, at: signal?.at ?? 0 });
  }
  const difficult = groups.difficult.sort((a, b) => a.at - b.at);
  const unseen = groups.unseen;
  const familiar = groups.familiar.sort((a, b) => a.at - b.at);
  const selected = difficult.splice(0, Math.ceil(count / 2));
  if (selected.length < count) selected.push(...unseen.splice(0, 1));
  if (selected.length < count) selected.push(...familiar.splice(0, 1));
  selected.push(...[...difficult, ...unseen, ...familiar].slice(0, count - selected.length));
  return shuffle(selected.map(({ entry }) => entry), random);
}

export function retryableItems(reviewer: Reviewer): Eligible[] {
  const quiz = reviewer.quiz;
  if (quiz?.status !== 'finished') return [];
  const misses = new Map(quiz.items.filter(item => quiz.answers[item.cardId]?.optionId !== item.correctId)
    .map(item => [item.cardId, item.revision]));
  return quizPool(reviewer).filter(({ card }) => misses.get(card.id) === card.revision);
}

export function startQuiz(reviewer: Reviewer, mode: QuizMode, count: number, draw: Draw = {}): Reviewer {
  const { random = Math.random, replaceId, retryId } = draw;
  if (reviewer.quiz?.status === 'active' && reviewer.quiz.id !== replaceId) return reviewer;
  if (replaceId && reviewer.quiz?.id !== replaceId) return reviewer;
  if (retryId && (mode !== 'practice' || reviewer.quiz?.id !== retryId || reviewer.quiz.status !== 'finished')) return reviewer;
  const pool = retryId ? retryableItems(reviewer) : quizPool(reviewer);
  if (!Number.isSafeInteger(count) || count < 1 || count > pool.length) return reviewer;
  const entries = mode === 'exam' ? shuffle(pool, random).slice(0, count) : practiceDraw(reviewer, pool, count, random);
  const items: QuizItem[] = entries.map(({ card, choice }) => ({
    ...choice, options: shuffle(choice.options, random), cardId: card.id, revision: card.revision,
    page: card.choiceSource?.page ?? card.page, explanation: card.explanation,
    evidence: card.choiceSource?.evidence ?? card.evidence, authored: Boolean(card.choiceAuthored),
    editedEvidence: baseCardEdited(card),
    figure: quizFigure(reviewer, card),
  }));
  return updateQuiz(reviewer, { id: crypto.randomUUID(), mode, items, status: 'active', cursor: 0, answers: {} });
}

function activeQuiz(reviewer: Reviewer, quizId: string, cardId: string) {
  const quiz = reviewer.quiz;
  if (quiz?.id === quizId && quiz.status === 'active' && quiz.items[quiz.cursor]?.cardId === cardId && !quizMissingStimulus(quiz)) return quiz;
}

function updateQuiz(reviewer: Reviewer, quiz: Quiz, at = Date.now()): Reviewer {
  return { ...reviewer, quiz, updatedAt: at };
}

export function selectOption(reviewer: Reviewer, quizId: string, cardId: string, optionId: string | null): Reviewer {
  const quiz = activeQuiz(reviewer, quizId, cardId);
  if (!quiz || quiz.answers[cardId]?.checked || (optionId !== null && !quiz.items[quiz.cursor].options.some(option => option.id === optionId))) return reviewer;
  if ((quiz.answers[cardId]?.optionId ?? null) === optionId) return reviewer;
  const answers = { ...quiz.answers };
  if (optionId === null) delete answers[cardId];
  else answers[cardId] = { optionId };
  return updateQuiz(reviewer, { ...quiz, answers });
}

export function currentQuizItem(reviewer: Reviewer, item: QuizItem) {
  const card = reviewer.cards.find(candidate => candidate.id === item.cardId);
  return !!card && !card.excluded && card.revision === item.revision && !!currentChoice(card);
}

function recordSignals(reviewer: Reviewer, quiz: Quiz, items: QuizItem[], at: number): Reviewer {
  const signals = { ...reviewer.quizSignals };
  for (const item of items) {
    const answer = quiz.answers[item.cardId];
    if (answer && currentQuizItem(reviewer, item) && at >= (signals[item.cardId]?.at ?? -Infinity)) {
      signals[item.cardId] = { revision: item.revision, correct: answer.optionId === item.correctId, at };
    }
  }
  return { ...updateQuiz(reviewer, quiz, at), quizSignals: signals };
}

export function checkPractice(reviewer: Reviewer, quizId: string, cardId: string, at = Date.now()): Reviewer {
  const quiz = activeQuiz(reviewer, quizId, cardId);
  const answer = quiz?.answers[cardId];
  if (!quiz || quiz.mode !== 'practice' || !answer || answer.checked) return reviewer;
  const checked = { ...quiz, answers: { ...quiz.answers, [cardId]: { ...answer, checked: true as const } } };
  return recordSignals(reviewer, checked, [quiz.items[quiz.cursor]], at);
}

export function moveQuiz(reviewer: Reviewer, quizId: string, cardId: string, direction: -1 | 1): Reviewer {
  const quiz = activeQuiz(reviewer, quizId, cardId);
  if (!quiz || (quiz.mode === 'practice' && (direction !== 1 || !quiz.answers[cardId]?.checked))) return reviewer;
  const cursor = quiz.cursor + direction;
  if (cursor === quiz.items.length && quiz.mode === 'practice') return updateQuiz(reviewer, { ...quiz, status: 'finished' });
  if (cursor < 0 || cursor >= quiz.items.length) return reviewer;
  return updateQuiz(reviewer, { ...quiz, cursor });
}

export function submitExam(reviewer: Reviewer, quizId: string, cardId: string, at = Date.now()): Reviewer {
  const quiz = activeQuiz(reviewer, quizId, cardId);
  if (!quiz || quiz.mode !== 'exam') return reviewer;
  return recordSignals(reviewer, { ...quiz, status: 'finished' }, quiz.items, at);
}

export function quizScore(quiz: Quiz) {
  return {
    correct: quiz.items.filter(item => quiz.answers[item.cardId]?.optionId === item.correctId).length,
    total: quiz.items.length,
  };
}
