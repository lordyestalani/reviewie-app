import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleCards } from '../web/sample.ts';
import { editCard, editChoice, excludeCard, makeReviewer, restoreCard, startRound } from '../web/study.ts';
import {
  checkPractice, emptyQuizReason, moveQuiz, quizPool, quizScore, retryableItems, selectOption, startQuiz, submitExam,
} from '../web/quiz.ts';

const build = (size = 5) => makeReviewer('Sample', { kind: 'sample' }, [1],
  Array.from({ length: size }, (_, index) => sampleCards[index % sampleCards.length]));
const keepOrder = () => 0.999;

test('the empty pool distinguishes malformed options from an unreadable verification', () => {
  const reviewer = build(0);
  reviewer.pageStates[1] = { status: 'complete', choices: { proposed: 2, accepted: 0,
    details: { malformed: 1, invalidVerification: 1 } } };
  const message = emptyQuizReason(reviewer);
  assert.match(message, /unreadable check/);
  assert.match(message, /invalid options/);
  assert.doesNotMatch(message, /source check/);
});

test('legacy active quizzes cannot grade a visual item without a stimulus', () => {
  const sample = startQuiz(build(), 'exam', 5, { random: keepOrder });
  const quiz = sample.quiz!;
  const legacy = { ...sample, quiz: { ...quiz, items: quiz.items.map(item => ({ ...item, figure: undefined })) } };
  assert.equal(submitExam(legacy, quiz.id, quiz.items[0].cardId), legacy);
  assert.equal(startQuiz(legacy, 'exam', 5, { replaceId: quiz.id }).quiz?.items.length, 5);
});

test('caps the pool at valid included revisions on selected pages and rejects invalid lengths', () => {
  const empty = build(0);
  assert.equal(startQuiz(empty, 'practice', 1), empty);
  const all = build();
  const excluded = excludeCard(all, all.cards[0].id);
  const revised = editCard(excluded, all.cards[1].id, { ...all.cards[1], question: 'Revised' });
  const selected = { ...revised, source: { kind: 'pdf' as const, file: new Blob(), pageCount: 2 },
    cards: revised.cards.map((card, i) => i === 2 ? { ...card, page: 2 } : card) };
  assert.equal(quizPool(selected).length, 2);
  for (const length of [0, -1, 1.5, 3, NaN]) assert.equal(startQuiz(selected, 'exam', length), selected);
  assert.equal(startQuiz(selected, 'exam', 1).quiz?.items.length, 1);
  assert.equal(new Set(startQuiz(selected, 'exam', 2).quiz?.items.map(item => item.cardId)).size, 2);
});

test('practice prioritizes difficulty while reserving unseen and familiar slots', () => {
  const reviewer = build(12);
  const ids = reviewer.cards.map(card => card.id);
  reviewer.history = ids.slice(0, 7).map((cardId, at) => ({ cardId, at, rating: 'partial' }));
  reviewer.history.push({ cardId: ids[9], at: 0, rating: 'understood' }, { cardId: ids[10], at: 2, rating: 'understood' });
  reviewer.quizSignals = {
    [ids[0]]: { revision: 0, correct: true, at: 0 }, // recall wins the tie
    [ids[10]]: { revision: 0, correct: false, at: 1 }, // older signal loses
    [ids[11]]: { revision: 0, correct: true, at: 3 },
  };
  const practice = startQuiz(reviewer, 'practice', 8, { random: keepOrder });
  assert.deepEqual(new Set(practice.quiz?.items.map(item => item.cardId)), new Set([...ids.slice(0, 6), ids[7], ids[9]]));
  assert.equal(startQuiz(reviewer, 'practice', 1, { random: keepOrder }).quiz?.items[0].cardId, ids[0]);
});

test('exam ignores history and three-item Fisher–Yates branches are equally likely', () => {
  const reviewer = build(3);
  const history = (rating: 'understood' | 'missed') => reviewer.cards.map(({ id: cardId }, at) => ({ cardId, at, rating }));
  const frequencies = new Map<string, number>();
  for (const first of [1 / 6, 1 / 2, 5 / 6]) {
    for (const second of [1 / 4, 3 / 4]) {
      const draw = (rating: 'understood' | 'missed') => {
        const draws = [first, second];
        return startQuiz({ ...reviewer, history: history(rating) }, 'exam', 3, { random: () => draws.shift() ?? 0 }).quiz!.items;
      };
      const items = draw('missed');
      assert.deepEqual(items, draw('understood'));
      const order = items.map(item => item.cardId).join(',');
      frequencies.set(order, (frequencies.get(order) ?? 0) + 1);
    }
  }
  assert.deepEqual([...frequencies.values()], [1, 1, 1, 1, 1, 1]);
});

test('practice checks once, keeps a fixed length and leaves the ordinary round intact', () => {
  const ordinary = startRound(build(), 'all');
  const started = startQuiz(ordinary, 'practice', 1, { random: keepOrder });
  const { id, items: [item] } = started.quiz!;
  assert.equal(startQuiz(started, 'exam', 2), started);
  assert.equal(checkPractice(started, id, item.cardId), started);
  assert.equal(moveQuiz(started, id, item.cardId, 1), started);
  const wrong = item.options.find(option => option.id !== item.correctId)!.id;
  const selected = selectOption(started, id, item.cardId, wrong);
  const checked = checkPractice(selected, id, item.cardId, 10);
  assert.equal(checked.quizSignals?.[item.cardId].correct, false);
  assert.equal(selectOption(checked, id, item.cardId, item.correctId), checked);
  assert.equal(checkPractice(checked, id, item.cardId, 11), checked);
  const done = moveQuiz(checked, id, item.cardId, 1);
  assert.deepEqual(quizScore(done.quiz!), { correct: 0, total: 1 });
  assert.deepEqual(done.round, ordinary.round);
  assert.deepEqual(done.history, ordinary.history);
});

test('exam grades blanks only at submission, freezes the score, and retries eligible misses', () => {
  const started = startQuiz(build(3), 'exam', 3, { random: keepOrder });
  const { id, items: [first, second, third] } = started.quiz!;
  assert.equal(selectOption(started, id, second.cardId, second.correctId), started);
  assert.equal(selectOption(started, id, first.cardId, 'orphan'), started);
  const selected = selectOption(started, id, first.cardId, first.correctId);
  const moved = moveQuiz(selected, id, first.cardId, 1);
  const answered = selectOption(moved, id, second.cardId, second.options.find(option => option.id !== second.correctId)!.id);
  const changed = editCard(answered, second.cardId, { ...answered.cards[1], explanation: 'New explanation' });
  assert.equal(changed.quizSignals, undefined);
  const submitted = submitExam(changed, id, second.cardId, 20);
  assert.deepEqual(quizScore(submitted.quiz!), { correct: 1, total: 3 });
  assert.deepEqual(Object.keys(submitted.quizSignals ?? {}), [first.cardId]);
  assert.equal(submitExam(submitted, id, second.cardId, 30), submitted);
  assert.equal(selectOption(submitted, id, second.cardId, second.correctId), submitted);
  assert.deepEqual(retryableItems(submitted).map(item => item.card.id), [third.cardId]);
  assert.equal(retryableItems(excludeCard(submitted, third.cardId)).length, 0);
  const retry = startQuiz(submitted, 'practice', 1, { retryId: id, random: keepOrder });
  assert.deepEqual(retry.quiz?.items.map(item => item.cardId), [third.cardId]);
  assert.deepEqual(quizScore(submitted.quiz!), { correct: 1, total: 3 });
  assert.equal(selectOption(retry, id, third.cardId, third.correctId), retry);
});

test('smart practice ignores obsolete recall ratings and retains choice-only familiarity', () => {
  const reviewer = build();
  const [missed, familiar, difficult, stayedFamiliar, later] = reviewer.cards;
  reviewer.history = reviewer.cards.map(({ id: cardId }, i) => ({ cardId, at: i + 1, recallRevision: 0,
    rating: i === 0 || i === 2 ? 'missed' : 'understood' }));
  let changed = reviewer;
  for (const card of [missed, familiar]) {
    changed = editCard(changed, card.id, { ...card, question: 'Revised: ' + card.question });
    changed = editChoice(changed, card.id, card.revision + 1, card.choice);
  }
  changed = editChoice(changed, stayedFamiliar.id, stayedFamiliar.revision,
    { ...stayedFamiliar.choice!, stem: 'Choice-only change' });
  const quiz = startQuiz(changed, 'practice', 4, { random: keepOrder }).quiz!;
  assert.deepEqual(quiz.items.map(item => item.cardId), [difficult.id, missed.id, stayedFamiliar.id, familiar.id]);
  assert.ok(!quiz.items.some(item => item.cardId === later.id));
});

test('restoring an excluded card preserves its material and affects only future draws', () => {
  const reviewer = startRound(build(2), 'all');
  const [card, other] = reviewer.cards;
  reviewer.history = [{ cardId: card.id, at: 1, rating: 'missed', recallRevision: 0 }];
  const excluded = excludeCard(reviewer, card.id);
  assert.deepEqual(quizPool(excluded).map(({ card }) => card.id), [other.id]);
  const restored = restoreCard(excluded, card.id);
  assert.deepEqual(restored.cards[0], card);
  assert.deepEqual(restored.history, reviewer.history);
  assert.equal(restored.round, excluded.round);
  assert.deepEqual(restored.round?.queue, [other.id]);
  assert.equal(restoreCard(restored, card.id), restored);
  assert.deepEqual(quizPool(restored).map(({ card }) => card.id), [card.id, other.id]);
});
