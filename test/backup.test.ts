import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackup, maxBackupBytes, readBackup } from '../web/backup.ts';
import { sampleCards } from '../web/sample.ts';
import { makeReviewer, rateCard, saveRecallDraft, startRound } from '../web/study.ts';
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
