import { expect, test } from '@playwright/test';
import type { Reviewer } from '../web/study.ts';
import { redesignFixture, taggedGlossaryFixture } from './redesign-fixture.ts';

test('uses visible marked content in a tagged PDF and preserves text when tag order is inconsistent', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/');
  for (const inconsistent of [false, true]) {
    const blocks = await page.evaluate(async bytes => {
      const modulePath = '/web/pdf.ts';
      const { openPdf } = await import(modulePath) as typeof import('../web/pdf.ts');
      const pdf = await openPdf(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
      try {
        return (await pdf.readEvidence(1)).blocks;
      } finally {
        await pdf.close();
      }
    }, [...taggedGlossaryFixture(inconsistent).buffer]);
    expect(blocks.map(({ text, origin }) => [text, origin])).toEqual([
      ['Glossary', inconsistent ? 'geometry' : 'structure'],
      ['Gantry: A frame that carries a hoist.', inconsistent ? 'geometry' : 'structure'],
    ]);
  }
});

test('studies a real selected PDF offline with citations, a saved quiz, and zero POSTs', async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  const posts: string[] = [];
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()); });
  await page.route('**/api/**', route => route.abort());
  await page.goto('/');
  await expect(page.getByText('AI unavailable', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await page.getByRole('button', { name: 'Reviewie', exact: true }).click();
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(redesignFixture());
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('2');
  await page.getByLabel('To page').fill('6');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    const commits: { ms: number; count: number }[] = [];
    Object.defineProperty(window, 'localPreparationTiming', { value: { commits, start: performance.now() } });
    document.addEventListener('click', event => {
      if (event.target instanceof HTMLButtonElement && event.target.textContent?.trim() === 'Prepare on this device') {
        Reflect.get(window, 'localPreparationTiming').start = performance.now();
      }
    }, { capture: true });
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'reviewers' && value.source?.kind === 'pdf') {
        this.transaction.addEventListener('complete', () => commits.push({ ms: performance.now(), count: value.cards.length }));
      }
      return put.call(this, value, key);
    };
  });
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  await page.getByText('Local page outcomes', { exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Page 6' })).toContainText('No exact-source cards');
  const timing = await page.evaluate(() => Reflect.get(window, 'localPreparationTiming') as
    { start: number; commits: { ms: number; count: number }[] });
  const first = timing.commits.find(commit => commit.count > 0)!;
  expect(first.count).toBe(2);
  console.log(`Offline first card commit ${Math.round(first.ms - timing.start)} ms, final commit ${Math.round(timing.commits.at(-1)!.ms - timing.start)} ms`);
  await page.getByRole('button', { name: 'Practice all' }).click();
  await expect(page.getByRole('heading', { name: 'What does Drift tray mean in this handout?' })).toBeVisible();
  await page.getByRole('button', { name: 'Open source' }).click();
  const glossary = page.getByRole('img', { name: 'Physical page 2 of the source PDF' });
  await expect(glossary).toBeVisible({ timeout: 15_000 });
  await glossary.screenshot({ path: testInfo.outputPath('glossary.png') });
  await expect(page.getByRole('complementary').locator('blockquote')).toHaveText('Drift tray: A tray that holds loose samples during sorting.');
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('heading', { name: 'What does Station seal mean in this handout?' })).toBeVisible();
  await page.getByRole('button', { name: 'Open source' }).click();
  await expect(glossary).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Edit card' }).click();
  await page.getByRole('button', { name: 'Exclude card' }).click();
  await expect(page.getByRole('heading', { name: /Tray capacity listed for Green locker/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open source' }).click();
  const table = page.getByRole('img', { name: 'Physical page 3 of the source PDF' });
  await expect(table).toBeVisible({ timeout: 15_000 });
  await table.screenshot({ path: testInfo.outputPath('table.png') });
  await expect(page.getByText('Column headings · Storage location and equipment label Tray capacity')).toBeVisible();
  await expect(page.getByRole('complementary').locator('blockquote')).toHaveText('Green locker beside the entry stair 2 trays');
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: 'Self-review' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByLabel('Number of questions').fill('1');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await expect(page.getByText('Quiz progress saved.')).toBeVisible();
  await page.reload();
  const heading = await page.getByRole('heading', { name: /Tray capacity listed for/ }).textContent();
  const key = heading?.includes('Green') ? '2 trays' : heading?.includes('Orange') ? '4 trays' : '6 trays';
  await page.getByRole('radio', { name: key }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Correct', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Finish practice' }).click();
  await expect(page.getByText('Quiz progress saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '1 / 1 correct' })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const modulePath = '/web/storage.ts';
    const storage = await import(modulePath) as { listReviewers(): Promise<Reviewer[]> };
    return storage.listReviewers();
  });
  expect(saved.find(item => item.source.kind === 'sample')?.cards.every(card => !('provenance' in card))).toBe(true);
  expect(saved.find(item => item.source.kind === 'pdf')?.cards.map(card => [card.page, card.excluded, Reflect.get(card, 'provenance')]))
    .toEqual([[2, false, 'local-template'], [2, true, 'local-template'], [3, false, 'local-template'],
      [3, false, 'local-template'], [3, false, 'local-template']]);
  expect(posts).toEqual([]);
});

test('reports an ambiguous table with duplicate keys without creating recall or quiz items', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(redesignFixture(true));
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('3');
  await page.getByLabel('To page').fill('3');
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByRole('heading', { name: 'No cards to review yet' })).toBeVisible();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  await page.getByText('Local page outcomes', { exact: true }).click();
  await expect(page.getByRole('listitem')).toContainText('No exact-source cards');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await expect(page.getByRole('button', { name: 'Start quiz' })).toHaveCount(0);
});
