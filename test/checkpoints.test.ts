import assert from 'node:assert/strict';
import test from 'node:test';
import { planSections, sectionInput, saveSection } from '../web/checkpoints.ts';
import { editCard, generationContext, makeReviewer } from '../web/study.ts';
import type { Card } from '../src/contracts.ts';

const page = { page: 8, text: `First source marker.\n${'An overlapping section line.\n'.repeat(460)}Final source marker.` };
const card: Card = { page: 8, concept: 'final marker', question: 'What is the final marker?', explanation: 'Final source marker.',
  expectedIdeas: ['Final source marker.'], evidence: { kind: 'text', quote: 'Final source marker.' } };

test('only reuses drafts and completions for the same section evidence and processing version', async () => {
  const plan = await planSections(page);
  assert.equal(plan.length, 2);
  const reviewer = makeReviewer('Dense source', { kind: 'pdf', pageCount: 8 }, [8]);
  const first = saveSection(reviewer, plan, plan[0], { page: 8, status: 'complete' }, []);
  const failed = saveSection(first, plan, plan[1], { page: 8, status: 'failed', reason: 'Verification failed', retryCandidates: [card] }, []);
  assert.equal(failed.pageStates[8].status, 'failed');
  assert.equal(sectionInput(failed, plan[0]), undefined);
  assert.deepEqual(sectionInput(failed, plan[1])?.retryCandidates, [card]);
  const changed = await planSections({ ...page, text: page.text.replace('Final source marker.', 'Revised marker.') });
  assert.equal(changed[0].key, plan[0].key);
  assert.notEqual(changed[1].key, plan[1].key);
  assert.equal(sectionInput(failed, changed[1])?.retryCandidates, undefined);
  const updated = await planSections(page, 'different-processing-version');
  assert.notEqual(updated[0].key, plan[0].key);
  assert.ok(sectionInput(failed, updated[0]));
  const finished = saveSection(failed, plan, plan[1], { page: 8, status: 'complete', outcome: { added: 0, duplicates: 0 } }, [card]);
  assert.equal(finished.pageStates[8].status, 'complete');
  assert.equal(finished.pageStates[8].outcome?.added, 1);
  assert.equal(finished.cards[0].explanation, card.explanation);
  assert.equal(saveSection(finished, plan, plan[1], { page: 8, status: 'complete' }, [card]), finished);
});

test('retains overlap counts through later pending writes', async () => {
  const repeated = { ...page, text: `Final source marker.\n${page.text.repeat(2)}` };
  const plan = await planSections(repeated);
  assert.equal(plan.length, 3);
  const reviewer = makeReviewer('Overlapping source', { kind: 'pdf', pageCount: 8 }, [8]);
  const done = { page: 8, status: 'complete', outcome: { added: 0, duplicates: 0 } } as const;
  const first = saveSection(reviewer, plan, plan[0], done, [card]);
  const second = saveSection(first, plan, plan[1], done, [card]);
  assert.deepEqual(second.pageStates[8].outcome, { added: 1, duplicates: 1 });
  const pending = saveSection(second, plan, plan[2], { page: 8, status: 'pending' }, []);
  assert.deepEqual(pending.pageStates[8].outcome, { added: 1, duplicates: 1 });
});

test('builds retry context from original ideas after a learner edits a card', () => {
  const reviewer = makeReviewer('Edited source', { kind: 'pdf', pageCount: 8 }, [8], [card]);
  const edited = editCard(reviewer, reviewer.cards[0].id, { question: 'My new question?', explanation: 'My note.', expectedIdeas: ['My wording.'] });
  assert.deepEqual(generationContext(edited.cards)[0].expectedIdeas, card.expectedIdeas);
});
