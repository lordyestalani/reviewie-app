import assert from 'node:assert/strict';
import test from 'node:test';
import { readCard, readChoice, cardContentKey, supportsCard } from '../src/contracts.ts';
import { sampleCards, sampleSourceText } from '../web/sample.ts';
import { startQuiz } from '../web/quiz.ts';
import { baseCardEdited, cardsForChoiceGeneration, choiceAttempts, currentChoice, editCard, editChoice, makeReviewer, mergePageResults, rateCard, startRound, type StudyCard } from '../web/study.ts';

test('all five butterfly items have distinct options and source-supported keys', () => {
  const expected = ['Caterpillar', 'Feeds and grows', 'Adult butterfly', 'Chrysalis', 'Lays eggs'];
  assert.equal(sampleCards.length, expected.length);
  for (const [index, card] of sampleCards.entries()) {
    const parsed = readCard(card);
    const choice = parsed?.choice;
    assert.ok(parsed && choice);
    assert.equal(choice.options.length, 3);
    assert.equal(choice.options.find(option => option.id === choice.correctId)?.label, expected[index]);
    assert.ok(supportsCard({ page: 1, text: sampleSourceText, image: 'bundled diagram' }, parsed));
  }
  assert.deepEqual(sampleCards[2].evidence, { kind: 'arrow', from: 'Chrysalis', to: 'Adult butterfly' });
});

test('malformed choices do not discard the base card or alter its fingerprint', () => {
  const { choice, ...base } = sampleCards[0];
  assert.ok(choice);
  const [first, second, third] = choice.options;
  for (const invalid of [
    { ...choice, correctId: 'orphan' },
    { ...choice, options: [first, { ...second, id: first.id }, third] },
    { ...choice, options: [first, { ...second, label: ` ${first.label.toUpperCase()} ` }, third] },
    { ...choice, stem: 'x'.repeat(501) },
    { ...choice, options: [first, { ...second, label: 'x'.repeat(201) }, third] },
  ]) {
    assert.equal(readChoice(invalid), undefined);
    assert.deepEqual(readCard({ ...base, choice: invalid }), base);
  }
  assert.equal(cardContentKey(base), cardContentKey(sampleCards[0]));
});

test('legacy cards remain usable and a revision or edit invalidates a choice', () => {
  const { choice: _choice, ...legacyBase } = sampleCards[0];
  const legacy: StudyCard = { ...legacyBase, id: 'legacy-id', revision: 0, excluded: false };
  const reopened = structuredClone({ ...makeReviewer('Legacy', { kind: 'sample' }, []), cards: [legacy] });
  assert.equal(currentChoice(reopened.cards[0]), undefined);
  assert.equal(reopened.cards[0].question, legacyBase.question);

  const reviewer = makeReviewer('Butterflies', { kind: 'sample' }, [1], sampleCards);
  const card = reviewer.cards[0];
  assert.ok(currentChoice(card));
  assert.equal(currentChoice({ ...card, revision: 1 }), undefined);
  const edited = editCard(reviewer, card.id, { ...card, question: 'What emerges from the egg?' });
  assert.equal(edited.cards[0].choice, undefined);
  assert.equal(baseCardEdited(edited.cards[0]), true);
  const authored = editChoice(reviewer, card.id, card.revision, card.choice);
  assert.equal(baseCardEdited(authored.cards[0]), false);
  assert.equal(authored.cards[0].choiceAuthored, true);
  const retried = mergePageResults(edited, [{ page: 1, status: 'complete' }], [sampleCards[0]]);
  assert.deepEqual(retried.cards, edited.cards);
});

test('retains later verified choices with their citation without replacing edited or excluded cards', () => {
  const { choice, ...base } = sampleCards[0];
  const saved = startRound(makeReviewer('Upload', { kind: 'pdf', file: new Blob(), pageCount: 2 }, [1, 2], [base]), 'all');
  const [original] = saved.cards;
  const later = { ...base, page: 2, choice, evidence: { kind: 'text' as const, quote: 'Eggs hatch into caterpillars.' } };
  const completed = [{ page: 2, status: 'complete' as const }];
  const merged = mergePageResults(saved, completed, [later]);
  assert.equal(merged.cards.length, 1);
  assert.equal(merged.cards[0].id, original.id);
  assert.equal(merged.cards[0].page, 1);
  assert.deepEqual(merged.cards[0].evidence, original.evidence);
  assert.deepEqual(currentChoice(merged.cards[0]), choice);
  const quiz = startQuiz(merged, 'practice', 1).quiz!;
  assert.equal(quiz.items[0].page, 2);
  assert.deepEqual(quiz.items[0].evidence, later.evidence);
  assert.equal(rateCard(merged, original.id, original.revision, 'understood').history.length, 1);
  const edited = editCard(saved, original.id, { ...original, question: 'What starts the next stage?' });
  assert.deepEqual(mergePageResults(edited, completed, [later]).cards, edited.cards);
  const excluded = { ...saved, cards: [{ ...original, excluded: true }] };
  assert.deepEqual(mergePageResults(excluded, completed, [later]).cards, excluded.cards);
});

test('loads numeric choice attempts and keeps completed manual attempts scoped to their revision', () => {
  const { choice: _choice, ...base } = sampleCards[0];
  const reviewer = mergePageResults(makeReviewer('Legacy', { kind: 'pdf', pageCount: 1 }, [1]),
    [{ page: 1, status: 'complete' }], [base]);
  const [card] = reviewer.cards;
  const { id, revision } = card;
  const legacy = { state: 'complete' as const, attempted: { [id]: revision } };
  const automatic = { ...reviewer, quizFallback: legacy };
  assert.deepEqual(choiceAttempts(automatic), { [id]: { revision, stage: 'automatic' } });
  assert.deepEqual(cardsForChoiceGeneration(automatic, false), []);
  assert.deepEqual(cardsForChoiceGeneration(automatic, true), [card]);
  const manual = { ...reviewer, quizFallback: { ...legacy, manual: true } };
  assert.deepEqual(cardsForChoiceGeneration(manual, true), []);
  const edited = editCard(manual, id, { ...card, question: 'What emerges from a butterfly egg?' });
  assert.equal(cardsForChoiceGeneration(edited, true)[0].revision, revision + 1);
});
