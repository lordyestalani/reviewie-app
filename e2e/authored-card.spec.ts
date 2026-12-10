import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Card } from '../src/contracts.ts';
import { readBackup } from '../web/backup.ts';
import { generation, mockWorker } from './fixtures.ts';
import { redesignFixture } from './redesign-fixture.ts';

test('saves, studies, edits and backs up a question against its selected physical page', async ({ page }) => {
  const original: Card = {
    page: 4, question: 'What opens the vent?', concept: 'My vent rule',
    expectedIdeas: ['Heat releases the latch.'], explanation: 'The latch opens when heated.',
    evidence: { kind: 'text', quote: 'Heat releases the latch and opens the vent.' },
  };
  let deny = true;
  const { calls } = await mockWorker(page, { generate: pages => deny
    ? { status: 503, body: { error: 'allowance_insufficient' } }
    : generation(pages, [], pages.some(input => input.page === original.page) ? [original] : []) });
  const outgoing: string[] = [];
  page.on('request', request => { if (request.url().endsWith('/api/generate')) outgoing.push(request.postData() ?? ''); });

  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(redesignFixture());
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('4');
  await page.getByLabel('To page').fill('5');
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  await page.getByRole('button', { name: 'Add question from source' }).click();
  const form = page.getByRole('dialog', { name: 'Add question from source' });
  await form.getByLabel('Physical page').selectOption('5');
  await form.getByLabel('Topic').fill(original.concept);
  await form.getByLabel('Question', { exact: true }).fill(original.question);
  await form.getByLabel('Explanation').fill(original.explanation);
  await form.getByLabel('Expected ideas').fill(original.expectedIdeas[0]);
  await form.getByLabel('Source quote').fill('Heat releases the latch and opens the vent.');
  await form.getByRole('button', { name: 'Save question' }).click();
  await expect(form.getByRole('alert')).toContainText('not found on the selected physical page');
  await form.getByLabel('Physical page').selectOption('4');
  await form.getByRole('button', { name: 'Save question' }).click();
  await expect(form).toBeHidden();
  expect(calls.generate).toHaveLength(0);

  await page.getByRole('button', { name: 'Practice all' }).click();
  await expect(page.getByRole('heading', { name: original.question })).toBeVisible();
  await expect(page.getByRole('region', { name: original.question }).getByText('Learner-authored', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open source', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Physical page 4 of the source PDF' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit card' }).click();
  await page.getByLabel('Question', { exact: true }).fill('What mechanism opens the vent?');
  await page.getByLabel('Explanation', { exact: true }).fill('Heat releases the vent latch.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();

  await page.getByRole('button', { name: 'Enrich with AI' }).click();
  await expect(page.getByRole('button', { name: 'Retry failed pages' })).toBeVisible({ timeout: 15_000 });
  deny = false;
  await page.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect(page.getByText('Enrichment complete.')).toBeVisible();
  expect(calls.generate.length).toBeGreaterThanOrEqual(2);
  expect(outgoing.every(body => !body.includes(original.concept) && !body.includes(original.expectedIdeas[0]))).toBe(true);

  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByText('Browse cards', { exact: true }).click();
  const row = page.getByRole('region', { name: 'Card browser' }).getByRole('listitem');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('What mechanism opens the vent?');
  await expect(row).toContainText('Learner-authored');
  await row.getByRole('button').click();
  await expect(page.getByRole('dialog', { name: 'Reviewer source' }).getByRole('img', { name: 'Physical page 4 of the source PDF' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Export backup' }).click();
  await page.getByLabel('Include the original PDF').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const bytes = await readFile((await (await download).path())!);
  const backup = await readBackup(new Blob([new Uint8Array(bytes)]));
  expect(backup.reviewer.cards).toHaveLength(1);
  expect(backup.reviewer.cards[0]).toMatchObject({ page: 4, revision: 1, provenance: 'learner', question: 'What mechanism opens the vent?' });
  expect(backup.pdf).toBeTruthy();
});
