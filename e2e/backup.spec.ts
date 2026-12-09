import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createBackup, maxBackupBytes, readBackup } from '../web/backup.ts';
import { fixtureCard, fixturePdf, mockWorker } from './fixtures.ts';

import { selectOption, startQuiz } from '../web/quiz.ts';
import { sampleCards } from '../web/sample.ts';
import { makeReviewer, mergePageResults, saveRecallDraft, startRound } from '../web/study.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('downloads only committed local backups, with or without an original PDF', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Backup handout.pdf'));
  await expect(page.getByText(/40 pages in the PDF/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await button(page, 'Generate reviewer').click();
  await button(page, 'Practice all').click();
  await button(page, 'Recall').click();
  await page.getByLabel('Answer', { exact: true }).fill('Saved local draft');
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  const network: string[] = [];
  page.on('request', request => { if (request.url().startsWith('http')) network.push(request.method()); });
  for (const attach of [false, true]) {
    await button(page, 'Export backup').click();
    const dialog = page.getByRole('dialog', { name: 'Export backup' });
    await expect(dialog.getByText(/unencrypted/)).toBeVisible();
    const checkbox = dialog.getByRole('checkbox', { name: 'Include the original PDF' });
    await expect(checkbox).not.toBeChecked();
    if (attach) await checkbox.check();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Download backup' }).click();
    const file = await (await download).path();
    const bytes = await readFile(file);
    const backup = await readBackup(new Blob([new Uint8Array(bytes)]));
    expect(backup.reviewer.title).toBe('Backup handout');
    expect(backup.reviewer.recallDraft?.answer).toBe('Saved local draft');
    expect(backup.reviewer.round?.queue).toEqual([backup.reviewer.cards[0].id]);
    expect(Boolean(backup.pdf)).toBe(attach);
    if (attach) expect(await backup.pdf!.slice(0, 5).text()).toBe('%PDF-');
  }
  expect(network).toEqual([]);

  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('Fixture', 'QuotaExceededError'); }; });
  await page.getByLabel('Answer', { exact: true }).fill('Unsaved change');
  await expect(button(page, 'Retry saving')).toBeVisible();
  await expect(button(page, 'Export backup')).toBeDisabled();
});

async function backupFile(backup: Blob) {
  return { name: 'reviewie-backup.json', mimeType: 'application/json', buffer: Buffer.from(await backup.arrayBuffer()) };
}

async function restore(page: Page, file: Awaited<ReturnType<typeof backupFile>>) {
  await button(page, 'Restore backup').click();
  await page.getByLabel('Backup file').setInputFiles(file);
  await button(page, 'Restore as new reviewer').click();
}

async function pdfReviewer() {
  const cards = [{ ...fixtureCard(8), choice: sampleCards[0].choice }];
  const created = makeReviewer('Portable handout', { kind: 'pdf', pageCount: 40 }, [8, 9], cards);
  const completed = mergePageResults(created, [{ page: 8, status: 'complete' }], []);
  const draft = saveRecallDraft(startRound(completed, 'all'), '  Saved answer 108  ');
  const exam = startQuiz(draft, 'exam', 1);
  const item = exam.quiz!.items[0];
  return selectOption(exam, exam.quiz!.id, item.cardId, item.options[0].id);
}

test('restores a separate reviewer with recall, exam, PDF and unfinished pages in a fresh profile', async ({ page }) => {
  const { calls } = await mockWorker(page);
  const original = await pdfReviewer();
  const pdf = new Blob([new Uint8Array(fixturePdf().buffer)], { type: 'application/pdf' });
  const archive = await backupFile(await createBackup(original, pdf));
  await page.goto('/');
  await restore(page, archive);
  await expect(page.getByRole('heading', { name: 'Portable handout (restored)' })).toBeVisible({ timeout: 15_000 });
  expect(calls.generate).toEqual([]);
  expect(calls.fallback).toEqual([]);
  await button(page, 'Export backup').click();
  const download = page.waitForEvent('download');
  await button(page, 'Download backup').click();
  const cached = await readBackup(new Blob([new Uint8Array(await readFile(await (await download).path()))]));
  expect(cached.reviewer.id).not.toBe(original.id);
  expect({ ...cached.reviewer, id: original.id, title: original.title }).toEqual(JSON.parse(JSON.stringify(original)));

  await page.reload();
  await button(page, 'Resume quiz').click();
  await expect(page.getByText('1 of 1 answered')).toBeVisible();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
  await button(page, 'Return to study').click();
  await button(page, 'Recall').click();
  await expect(page.getByLabel('Answer', { exact: true })).toHaveValue('  Saved answer 108  ');
  await button(page, 'Open source').click();
  await expect(page.getByAltText('Physical page 8 of the source PDF')).toBeVisible({ timeout: 15_000 });
  await button(page, 'Continue generation').click();
  await expect.poll(() => calls.generate.map(group => group.map(section => section.page))).toEqual([[9]]);
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();

  await button(page, 'Reviewers').click();
  await restore(page, archive);
  await expect(page.getByRole('heading', { name: 'Portable handout (restored)' })).toBeVisible({ timeout: 15_000 });
  await button(page, 'Delete Portable handout (restored)').click();
  await button(page, 'Delete reviewer').click();
  await expect(page.getByRole('button', { name: /^Portable handout \(restored\)/ })).toHaveCount(1);
  await page.getByRole('button', { name: /^Portable handout \(restored\)/ }).click();
  await button(page, 'Open source').click();
  await expect(page.getByAltText('Physical page 8 of the source PDF')).toBeVisible({ timeout: 15_000 });
});

test('restores source-free study and keeps existing records intact after invalid or quota-failed imports', async ({ page }) => {
  const { calls } = await mockWorker(page);
  const original = await pdfReviewer();
  const saved = await createBackup(original);
  const envelope = JSON.parse(await saved.text());
  await page.goto('/');
  await restore(page, await backupFile(saved));
  await expect(page.getByText(/You can study saved cards and read their text citations/)).toBeVisible();
  await expect(button(page, 'Continue generation')).toBeDisabled();
  await button(page, 'Open source').click();
  await expect(page.getByRole('complementary', { name: 'Source evidence' }).getByText('This backup did not include the original PDF.')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Source evidence' }).getByText('On physical page 8, the specimen number is 108.')).toBeVisible();
  await button(page, 'Reviewers').click();

  const counts = () => page.evaluate(() => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open('reviewie');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const stores = ['reviewers', 'reviewerSources'];
      const transaction = db.transaction(stores);
      const requests = stores.map(name => transaction.objectStore(name).count());
      transaction.oncomplete = () => { db.close(); resolve(requests.map(request => request.result)); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
  }));
  const invalidSource = new Blob([new Uint8Array(fixturePdf('Mismatched.pdf', true).buffer)]);
  const malicious = JSON.parse(JSON.stringify(original).replace('"title":', '"__proto__":{},"title":'));
  const badFiles: [Blob, RegExp][] = [
    [new Blob(['{']), /JSON/],
    [new Blob([JSON.stringify({ ...envelope, payload: envelope.payload + ' ' })]), /integrity/],
    [new Blob([JSON.stringify({ ...envelope, version: 2 })]), /version/],
    [await createBackup(malicious), /invalid reviewer/],
    [new Blob([new Uint8Array(maxBackupBytes + 1)]), /48 MiB/],
    [await createBackup(original, invalidSource), /page count/],
  ];
  for (const [file, reason] of badFiles) {
    await restore(page, await backupFile(file));
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(reason, { timeout: 15_000 });
    await button(page, 'Cancel').click();
    expect(await counts()).toEqual([1, 0]);
  }

  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'reviewers') throw new DOMException('Fixture', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  const pdf = new Blob([new Uint8Array(fixturePdf().buffer)]);
  await restore(page, await backupFile(await createBackup(original, pdf)));
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Existing reviewers were kept.', { timeout: 15_000 });
  expect(await counts()).toEqual([1, 0]);
  expect(calls.generate).toEqual([]);
  expect(calls.fallback).toEqual([]);
});

test('explains storage scope and distinguishes deleting a reviewer from deleting a backup', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockWorker(page, { available: false });
  await page.goto('/');
  await expect(page.getByText(/saved in this browser profile at this site address/)).toBeVisible();
  await expect(page.getByText(/Anyone using this profile can open them. Clearing site data/)).toBeVisible();
  await page.getByRole('button', { name: /Try a sample/ }).click();
  await button(page, 'Export backup').click();
  const download = page.waitForEvent('download');
  await button(page, 'Download backup').click();
  const bytes = await readFile(await (await download).path());
  await button(page, 'Delete The butterfly life cycle').click();
  await expect(page.getByText('Downloaded backup files stay wherever you saved them.')).toBeVisible();
  await button(page, 'Delete reviewer').click();
  await expect(page.getByText('Reviewers you create will appear here.')).toBeVisible();
  await restore(page, { name: 'reviewie-backup.json', mimeType: 'application/json', buffer: bytes });
  await expect(page.getByRole('heading', { name: 'The butterfly life cycle (restored)' })).toBeVisible();
});
