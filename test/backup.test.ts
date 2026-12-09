import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackup, maxBackupBytes, readBackup } from '../web/backup.ts';
import { sampleCards } from '../web/sample.ts';
import { editCard, excludeCard, makeReviewer, rateCard, saveRecallDraft, startRound } from '../web/study.ts';
import { selectOption, startQuiz } from '../web/quiz.ts';

test('round-trips version one with and without an attachment', async () => {
  const source = new Blob(['%PDF-1.7\nfixture'], { type: 'application/pdf' });
  const original = startRound(makeReviewer('Backup fixture', { kind: 'pdf', pageCount: 1 }, [1], sampleCards.slice(0, 2)), 'all');
  const draft = saveRecallDraft(original, '  Complete typed recall.\n  ');
  const started = startQuiz(rateCard(draft, draft.cards[0].id, 0, 'partial', 42), 'exam', 2);
  const item = started.quiz!.items[0];
  const reviewer = selectOption(started, started.quiz!.id, item.cardId, item.options[1].id);
  const standalone = await readBackup(await createBackup({ ...reviewer, storageRevision: 18 }));
  assert.deepEqual(standalone.reviewer, JSON.parse(JSON.stringify(reviewer)));
  assert.equal(standalone.pdf, undefined);
  const attached = await readBackup(await createBackup(reviewer, source));
  assert.deepEqual(attached.reviewer, standalone.reviewer);
  assert.equal(await attached.pdf?.text(), await source.text());
});

test('rejects corrupted, unsupported, oversized and invalid-reference archives', async () => {
  const reviewer = makeReviewer('Backup sample', { kind: 'sample' }, [], sampleCards);
  const envelope = JSON.parse(await (await createBackup(reviewer)).text());
  const archive = (edits: object) => new Blob([JSON.stringify({ ...envelope, ...edits })]);
  await assert.rejects(readBackup(archive({ payload: envelope.payload + ' ' })), /integrity/);
  await assert.rejects(readBackup(archive({ version: 2 })), /version/);
  await assert.rejects(readBackup(new Blob(['{'])), /JSON/);
  const invalid = await createBackup({ ...reviewer, history: [{ cardId: 'missing', at: 1, rating: 'missed' }] });
  await assert.rejects(readBackup(invalid), /reviewer data/);
  await assert.rejects(readBackup({ size: maxBackupBytes + 1 } as Blob), /48 MiB/);
  const unsafe = JSON.parse(JSON.stringify(reviewer).replace('"title":', '"__proto__":{},"title":'));
  await assert.rejects(readBackup(await createBackup(unsafe)), /reviewer data/);
});

test('preserves corrected and excluded cards, quiz signals, and processing checkpoints', async () => {
  const original = makeReviewer('Review and quiz state', { kind: 'pdf', pageCount: 1 }, [1], sampleCards.slice(0, 3));
  const edited = editCard(original, original.cards[0].id, {
    question: 'What hatches from the egg?',
    explanation: 'A caterpillar hatches from the egg.',
    expectedIdeas: ['caterpillar'],
  });
  const reviewer = excludeCard(edited, original.cards[2].id);
  const id = reviewer.cards[1].id;
  const complete = { status: 'complete' as const, choices: { proposed: 2, accepted: 1 } };
  const archive = {
    ...reviewer,
    history: [{ cardId: id, at: 42, rating: 'partial' as const, recallRevision: 0, answer: '  my exact answer  ' }],
    pageStates: { 1: { ...complete, outcome: { added: 2, duplicates: 1 } } },
    sectionCheckpoints: { 1: { ['a'.repeat(64)]: { ...complete, duplicates: 1 } } },
    localPages: { 1: { count: 1 } },
    enrichmentStarted: true,
    generationMetrics: { elapsedMs: 60, neurons: 3.1 },
    quizSignals: { [id]: { revision: 0, at: 55, correct: false } },
    quizFallback: { state: 'complete' as const, attempted: { [id]: { revision: 0, stage: 'manual' as const } } },
  };
  assert.deepEqual((await readBackup(await createBackup(archive))).reviewer, JSON.parse(JSON.stringify(archive)));
});
