import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueDay } from '../web/calendar-review.ts';
import { editCard, editChoice, excludeCard, makeReviewer, reviewDue, startRound, type Attempt, type Rating } from '../web/study.ts';
import { sampleCards } from '../web/sample.ts';

const date = (day: number, hour = 12, minute = 0) => +new Date(2026, 5, day, hour, minute);
const calendarDay = (day: number) => Date.UTC(2026, 5, day) / 86_400_000;
const attempt = (at: number, rating: Rating): Attempt => ({ cardId: 'card', rating, at });

test('grows and caps successful intervals, resets after a lapse, and uses the last rating each day', () => {
  const history: Attempt[] = [];
  for (const [start, end] of [[1, 2], [2, 4], [4, 8], [8, 16], [16, 32], [32, 62], [62, 92]]) {
    history.push(attempt(date(start), 'understood'));
    assert.equal(dueDay(history, date(start)), calendarDay(end));
  }
  history.push(attempt(date(63, 10), 'partial'), attempt(date(63), 'missed'), attempt(date(64), 'missed'));
  assert.equal(dueDay(history, date(63)), calendarDay(64));
  assert.equal(dueDay(history, date(64)), calendarDay(65));
  history.push(attempt(date(64), 'understood'));
  assert.equal(dueDay(history, date(64)), calendarDay(66));
  history.push(attempt(date(64), 'understood'));
  assert.equal(dueDay(history, date(64)), calendarDay(66));
});

test('uses local midnight, handles a future timestamp after clock correction, and preserves a saved queue', () => {
  let reviewer = makeReviewer('Dates', { kind: 'sample' }, [], sampleCards.slice(0, 1));
  reviewer.history.push({ cardId: reviewer.cards[0].id, rating: 'understood', at: date(1, 23, 59) });
  assert.equal(reviewDue(reviewer, date(1, 23, 59)).due, 0);
  assert.equal(reviewDue(reviewer, date(2, 0)).due, 1);
  assert.equal(reviewDue(reviewer, date(1, 20)).unseen, 1);
  const saved = structuredClone(startRound(reviewer, 'due', Math.random, date(2, 0)));
  assert.deepEqual(startRound(saved, 'due', Math.random, date(1, 23, 59)).round, saved.round);
});

test('keeps choice-only history, starts edited rubrics anew, and reserves slots during an overdue backlog', () => {
  const original = sampleCards[0];
  let reviewer = makeReviewer('Backlog', { kind: 'sample' }, [], Array.from({ length: 16 }, (_, i) => ({
    ...original, concept: 'Card ' + i, question: 'Question ' + i + '?',
  })));
  const ids = reviewer.cards.map(({ id }) => id);
  reviewer.history = ids.slice(0, 12).map((cardId, index) => ({ cardId, at: date(16 - index), rating: 'understood' }));
  reviewer = editChoice(reviewer, ids[0], 0, original.choice);
  reviewer = editCard(reviewer, ids[1], { ...original, question: 'Edited recall?' });
  reviewer = excludeCard(reviewer, ids[2]);
  const due = reviewDue(reviewer, date(18));
  assert.equal(due.due, 10);
  assert.equal(due.unseen, 5);
  assert.deepEqual(due.queue, [...ids.slice(5, 12).reverse(), ids[1], ids[12], ids[13]]);
  assert.equal(reviewDue(reviewer, date(16)).due, 9);
  assert.deepEqual(startRound(reviewer, 'all').round?.queue, ids.filter(id => id !== ids[2]));
});
