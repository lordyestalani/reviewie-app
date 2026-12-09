import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readBackup } from '../web/backup.ts';
import { fixturePdf, mockWorker } from './fixtures.ts';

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
