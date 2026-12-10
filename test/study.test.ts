import assert from 'node:assert/strict';
import test from 'node:test';
import type { Card } from '../src/contracts.ts';
import {
  addInferenceMetrics, currentCard, editCard, editChoice, excludeCard, makeReviewer, markUnderstood,
  mergePageResults, rateCard, startRound,
} from '../web/study.ts';

const sample = { kind: 'sample' } as const;

test('keeps legacy attempt totals without inventing missing provider starts', () => {
  const denied = { elapsedMs: 10, calls: 1, providerStarts: 0 };
  assert.deepEqual(addInferenceMetrics({ elapsedMs: 100, calls: 2 }, denied), { elapsedMs: 110, calls: 3 });
  assert.deepEqual(addInferenceMetrics({ elapsedMs: 100, calls: 2, providerStarts: 2 }, denied),
    { elapsedMs: 110, calls: 3, providerStarts: 2 });
});

test('a choice-only edit preserves feedback for the same recall revision', () => {
  const original = startRound(makeReviewer('Study', sample, [1], [makeCard(1)]), 'all');
  const card = original.cards[0];
  const withChoice = editChoice(original, card.id, card.revision, {
    stem: 'Which idea?', correctId: 'a', options: [
      { id: 'a', label: 'Idea 1' }, { id: 'b', label: 'Idea 2' }, { id: 'c', label: 'Idea 3' },
    ],
  });
  assert.equal(withChoice.cards[0].revision, card.revision + 1);
  const rated = rateCard(withChoice, card.id, card.revision, 'understood', 1);
  assert.equal(rated.history.length, 1);
  assert.equal(rated.history[0].recallRevision, card.revision);
  assert.equal(rateCard(rated, card.id, card.revision, 'understood', 2), rated);
  const changed = editCard(withChoice, card.id, { ...card, question: 'A different recall question' });
  assert.equal(rateCard(changed, card.id, card.revision, 'understood', 1), changed);
});

function makeCard(number: number, page = 1): Card {
  return {
    page,
    concept: `Concept ${number}`,
    question: `Explain idea ${number}.`,
    explanation: `Explanation of idea ${number}.`,
    expectedIdeas: [`Idea ${number}`],
    evidence: { kind: 'text', quote: `Idea ${number}.` },
  };
}

test('saves cards with physical page numbers and preserves edits and exclusions during a retry', () => {
  const first = mergePageResults(makeReviewer('Handout', { kind: 'pdf', file: new Blob(['PDF']), pageCount: 40 }, [8, 9]), [
    { page: 8, status: 'complete' }, { page: 9, status: 'failed', reason: 'provider_error' },
  ], [makeCard(1, 8), makeCard(2, 9), makeCard(3, 9), makeCard(4, 10)]);
  assert.deepEqual(first.cards.map(card => card.page), [8, 9, 9]);
  assert.equal(first.pageStates[9].reason, 'provider_error');
  const edited = editCard(first, first.cards[1].id, {
    question: 'Corrected question', explanation: 'Corrected explanation', expectedIdeas: ['Corrected answer'],
  });
  const excluded = excludeCard(edited, first.cards[2].id);
  const retried = mergePageResults(excluded, [{ page: 9, status: 'complete' }], [
    { ...makeCard(1, 9), concept: 'CONCEPT 1!' }, makeCard(2, 9), makeCard(3, 9), makeCard(5, 9),
  ]);
  assert.equal(retried.pageStates[9].status, 'complete');
  assert.deepEqual(retried.cards.slice(0, 3), excluded.cards);
  assert.deepEqual(retried.cards.map(card => card.page), [8, 9, 9, 9]);
  assert.equal(retried.cards[1].revision, 1);
  assert.deepEqual(retried.cards[1].expectedIdeas, ['Corrected answer']);
  assert.equal(retried.cards[2].excluded, true);
});

test('keeps distinct answers with the same label across batches and merges repeated supported answers', () => {
  const reviewer = makeReviewer('Handout', sample, [8, 9, 10]);
  const first = makeCard(1, 8);
  const afterFirstBatch = mergePageResults(reviewer, [{ page: 8, status: 'complete' }], [first]);
  const afterSecondBatch = mergePageResults(afterFirstBatch, [
    { page: 9, status: 'complete' }, { page: 10, status: 'complete' },
  ], [
    { ...makeCard(2, 9), concept: first.concept },
    { ...first, page: 10, concept: 'Renamed concept', question: 'A reworded question' },
  ]);
  assert.deepEqual(afterSecondBatch.cards.map(card => card.page), [8, 9]);
});

test('page outcomes count saved cards once across partial retries and include both kinds of duplicates', () => {
  const reviewer = makeReviewer('Outcomes', { kind: 'pdf', pageCount: 12 }, [8, 9, 10]);
  const card = makeCard(1, 8);
  const first = mergePageResults(reviewer, [
    { page: 8, status: 'failed', reason: 'verification', outcome: { added: 0, duplicates: 0 } },
    { page: 9, status: 'complete', outcome: { added: 0, duplicates: 1 } },
    { page: 10, status: 'complete' },
  ], [card, { ...card, page: 9 }]);
  assert.deepEqual(first.pageStates[8].outcome, { added: 1, duplicates: 0 });
  assert.deepEqual(first.pageStates[9].outcome, { added: 0, duplicates: 2 });
  assert.equal(first.pageStates[10].outcome, undefined);
  const pending = mergePageResults(first, [{ page: 8, status: 'pending' }], []);
  assert.deepEqual(pending.pageStates[8].outcome, { added: 1, duplicates: 0 });
  const retried = mergePageResults(pending,
    [{ page: 8, status: 'complete', outcome: { added: 0, duplicates: 0 } }], [card, makeCard(2, 8)]);
  assert.deepEqual(retried.pageStates[8].outcome, { added: 2, duplicates: 1 });
  assert.deepEqual(retried.pageStates[9], first.pageStates[9]);
  assert.equal(retried.cards.length, 2);
});

test('keeps different facts when generic questions have the same short answer', () => {
  const quote = 'The staff room closes at 5 p.m. The library closes at 5 p.m.';
  const closing = (name: string, page: number): Card => ({
    ...makeCard(1, page),
    concept: 'closing time',
    question: 'When does it close?',
    explanation: `The ${name} closes at 5 p.m.`,
    expectedIdeas: ['5 p.m.'],
    evidence: { kind: 'text', quote },
  });
  const reviewer = mergePageResults(makeReviewer('Handout', sample, [8, 9]), [
    { page: 8, status: 'complete' }, { page: 9, status: 'complete' },
  ], [closing('staff room', 8), closing('library', 9)]);
  assert.deepEqual(reviewer.cards.map(card => card.page), [8, 9]);
});

test('keeps distinct arrow transitions with the same name while merging a repeated edge', () => {
  const arrow = (from: string, to: string, page: number): Card => ({
    ...makeCard(1, page), evidence: { kind: 'arrow', from, to },
  });
  const reviewer = mergePageResults(makeReviewer('Diagrams', sample, [8, 9]), [
    { page: 8, status: 'complete' }, { page: 9, status: 'complete' },
  ], [arrow('Egg', 'Caterpillar', 8), arrow('Caterpillar', 'Chrysalis', 8), arrow(' Egg ', 'Caterpillar', 9)]);
  assert.deepEqual(reviewer.cards.map(card => card.page), [8, 8]);
});

test('retains corrected and excluded cards when a retry renames their concepts', () => {
  const study = makeReviewer('Partial handout', sample, [9]);
  const lesson = { ...makeCard(1, 9), expectedIdeas: ['The first idea', 'The second idea'] };
  const arrow: Card = { ...makeCard(2, 9), evidence: { kind: 'arrow', from: 'Egg', to: 'Caterpillar' } };
  const pending = mergePageResults(study, [{ page: 9, status: 'failed' }], [lesson, arrow]);
  const edited = editCard(pending, pending.cards[0].id, {
    question: 'Corrected question', explanation: 'Corrected explanation', expectedIdeas: ['Corrected rubric'],
  });
  const excluded = excludeCard(edited, pending.cards[1].id);
  const updated = mergePageResults(excluded, [{ page: 9, status: 'complete' }], [
    { ...lesson, concept: 'A new name', question: 'A reworded lesson prompt', expectedIdeas: [...lesson.expectedIdeas].reverse() },
    { ...arrow, concept: 'A renamed arrow', evidence: { ...arrow.evidence, kind: 'arrow', from: ' Egg ', to: 'Caterpillar' } },
    { ...arrow, concept: 'A distinct arrow', evidence: { kind: 'arrow', from: 'Caterpillar', to: 'Chrysalis' } },
  ]);
  assert.deepEqual(updated.cards.slice(0, 2), excluded.cards);
  assert.deepEqual(updated.cards.map(card => card.concept), ['Concept 1', 'Concept 2', 'A distinct arrow']);
});

test('infers a missing original fingerprint before editing a card already saved locally', () => {
  const card = makeCard(1);
  const existing = makeReviewer('Saved sample', sample, [1], [card]);
  const [{ generationFingerprint: _fingerprint, ...oldCard }] = existing.cards;
  const legacy = { ...existing, cards: [oldCard] };
  const edited = editCard(legacy, oldCard.id, {
    question: 'A corrected question', explanation: 'A corrected explanation', expectedIdeas: ['A corrected answer'],
  });
  const updated = mergePageResults(edited, [{ page: 1, status: 'complete' }], [{ ...card, concept: 'Renamed' }]);
  assert.deepEqual(updated.cards, edited.cards);
});

test('matches a regenerated card against an edited reviewer saved with an earlier fingerprint', () => {
  const card = makeCard(1);
  const saved = makeReviewer('Saved sample', sample, [1], [card]);
  const [original] = saved.cards;
  const earlierFingerprint = JSON.stringify([card.question, card.expectedIdeas, null]);
  const edited = editCard({ ...saved, cards: [{ ...original, generationFingerprint: earlierFingerprint }] }, original.id, {
    question: 'A corrected prompt', explanation: 'A corrected explanation', expectedIdeas: ['A corrected answer'],
  });
  const updated = mergePageResults(edited, [{ page: 1, status: 'complete' }], [{ ...card, question: 'A reworded prompt' }]);
  assert.deepEqual(updated.cards, edited.cards);
});

test('schedules another attempt after intervening cards and allows a retry when the queue ends', () => {
  const initial = startRound(makeReviewer('Sample', sample, [1], [makeCard(1), makeCard(2), makeCard(3)]), 'all');
  const [first, second, third] = initial.cards;
  const incorrect = rateCard(initial, first.id, first.revision, 'missed', 1);
  assert.deepEqual(incorrect.round, { queue: [second.id, third.id, first.id], retry: [first.id], total: 4, completed: 1 });
  assert.equal(rateCard(incorrect, first.id, first.revision, 'missed', 2), incorrect);
  let reviewing = rateCard(incorrect, second.id, second.revision, 'understood', 3);
  reviewing = rateCard(reviewing, third.id, third.revision, 'understood', 4);
  reviewing = rateCard(reviewing, first.id, first.revision, 'partial', 5);
  assert.equal(currentCard(reviewing), undefined);
  assert.deepEqual(reviewing.round?.retry, [first.id]);
  const retry = startRound(reviewing, 'retry');
  assert.equal(currentCard(retry)?.id, first.id);
  assert.deepEqual(retry.round, { queue: [first.id], retry: [], total: 1, completed: 0 });
});

test('ignores feedback for an older revision and applies an override without another attempt', () => {
  const initial = startRound(makeReviewer('Sample', sample, [1], [makeCard(1), makeCard(2)]), 'all');
  const [first, second] = initial.cards;
  const edited = editCard(initial, first.id, {
    question: 'Corrected question', explanation: 'Corrected explanation', expectedIdeas: ['Corrected idea'],
  });
  assert.equal(rateCard(edited, first.id, first.revision, 'partial', 2), edited);
  const rated = rateCard(edited, first.id, first.revision + 1, 'partial', 3);
  const corrected = markUnderstood(rated, first.id, 4);
  assert.deepEqual(corrected.round, { queue: [second.id], retry: [], total: 2, completed: 1 });
  assert.deepEqual(corrected.history.map(event => event.rating), ['partial', 'understood']);
});

test('quick review prioritizes difficult cards and resumes the same order, and practice all excludes hidden cards', () => {
  const initial = makeReviewer('Twenty cards', sample, [1], Array.from({ length: 20 }, (_, i) => makeCard(i + 1)));
  const history = initial.cards.map((card, index) => ({
    cardId: card.id, at: index + 1,
    rating: index < 3 ? 'missed' as const : index < 5 ? 'partial' as const : 'understood' as const,
  }));
  const saved = excludeCard({ ...initial, history }, initial.cards[19].id);
  const quick = startRound(saved, 'quick', () => 0.5);
  assert.deepEqual(quick.round?.queue.slice(0, 5), initial.cards.slice(0, 5).map(card => card.id));
  assert.equal(quick.round?.queue.length, 10);
  assert.ok(quick.round?.queue.some(id => history.find(event => event.cardId === id)?.rating === 'understood'));
  assert.equal(startRound(quick, 'quick', () => 0), quick);
  const excluded = excludeCard(quick, initial.cards[0].id);
  assert.equal(currentCard(excluded)?.id, initial.cards[1].id);
  assert.ok(!excluded.round?.queue.includes(initial.cards[0].id));
  const all = startRound(saved, 'all');
  assert.deepEqual(all.round?.queue, initial.cards.slice(0, 19).map(card => card.id));
});

test('quick review reserves slots for unseen cards even when difficult cards fill the backlog', () => {
  let reviewer = makeReviewer('Mixed history', sample, [1], Array.from({ length: 20 }, (_, i) => makeCard(i + 1)));
  const difficult = reviewer.cards.slice(0, 9).map(card => card.id);
  const unseen = reviewer.cards.slice(9, 19).map(card => card.id);
  const familiar = reviewer.cards[19].id;
  reviewer.history = [...difficult.map((cardId, i) => ({ cardId, at: i + 1, rating: 'missed' as const })),
    { cardId: familiar, at: 10, rating: 'understood' }];
  const seen = new Set<string>();
  let at = 11;
  for (let round = 0; round < 4; round++) {
    reviewer = startRound(reviewer, 'quick', () => 0.5);
    const queue = reviewer.round!.queue;
    assert.equal(new Set(queue).size, 10);
    if (!round) assert.deepEqual(queue, [...difficult.slice(0, 6), ...unseen.slice(0, 3), familiar]);
    for (const id of queue) if (unseen.includes(id)) seen.add(id);
    while (reviewer.round?.queue.length) {
      const card = currentCard(reviewer)!;
      reviewer = rateCard(reviewer, card.id, card.revision, difficult.includes(card.id) ? 'missed' : 'understood', at++);
    }
  }
  assert.equal(seen.size, 10);
});

test('quick review redistributes unused slots in small and single-category pools', () => {
  for (const count of [0, 2, 12]) {
    for (const rating of [undefined, 'missed', 'understood'] as const) {
      const reviewer = makeReviewer('Available cards', sample, [1], Array.from({ length: count }, (_, i) => makeCard(i + 1)));
      if (count) reviewer.cards[0].excluded = true;
      if (rating) reviewer.history = reviewer.cards.map((card, i) => ({ cardId: card.id, at: i, rating }));
      const queue = startRound(reviewer, 'quick', () => 0.5).round!.queue;
      assert.deepEqual(queue, reviewer.cards.slice(1, 11).map(card => card.id));
    }
  }
});

test('recall overrides keep old attempts and stamp only a current rubric', () => {
  const reviewer = makeReviewer('Legacy history', sample, [1], [makeCard(1), makeCard(2)]);
  const [original, corrected] = reviewer.cards;
  const legacy = { ...reviewer, history: reviewer.cards.map(({ id: cardId }) => ({ cardId, at: 1, rating: 'missed' as const })) };
  const edited = editCard(legacy, corrected.id, { ...corrected, question: 'What does the corrected source say?' });
  assert.equal(markUnderstood(edited, corrected.id, 2), edited);
  const accepted = markUnderstood(edited, original.id, 2);
  assert.deepEqual(accepted.history, [...legacy.history, { cardId: original.id, at: 2, rating: 'understood', recallRevision: 0, method: 'override' }]);
  const round = startRound(accepted, 'all');
  const advanced = rateCard(round, original.id, 0, 'understood', 3);
  const missed = rateCard(advanced, corrected.id, 1, 'missed', 4);
  const final = markUnderstood(missed, corrected.id, 5);
  assert.deepEqual(final.history.slice(-2), [
    { cardId: corrected.id, rating: 'missed', at: 4, recallRevision: 1 },
    { cardId: corrected.id, rating: 'understood', at: 5, recallRevision: 1, method: 'override' },
  ]);
  assert.deepEqual(final.history.slice(0, 2), legacy.history);
});

test('a corrected missed or familiar card is unseen and loses obsolete retry membership', () => {
  const original = makeReviewer('Changed rubrics', sample, [1], Array.from({ length: 5 }, (_, i) => makeCard(i + 1)));
  const [missed, familiar, difficult, firstFamiliar, secondFamiliar] = original.cards;
  original.history = original.cards.map(({ id: cardId }, i) => ({ cardId, at: i + 1, recallRevision: 0,
    rating: i === 0 || i === 2 ? 'missed' : 'understood' }));
  const editing = { ...original, round: { queue: [difficult.id, missed.id, familiar.id, missed.id], retry: [missed.id, difficult.id], completed: 2, total: 6 } };
  const changed = editCard(editCard(editing, missed.id, { ...missed, question: 'Revised missed question' }),
    familiar.id, { ...familiar, question: 'Revised familiar question' });
  assert.deepEqual(changed.round, { queue: [difficult.id, missed.id, familiar.id], retry: [difficult.id], completed: 2, total: 5 });
  assert.deepEqual(changed.history, original.history);
  const fresh = startRound({ ...changed, round: null }, 'quick', () => 0.5);
  assert.deepEqual(fresh.round?.queue, [difficult.id, missed.id, familiar.id, firstFamiliar.id, secondFamiliar.id]);
});
