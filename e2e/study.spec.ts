import { sampleCards } from '../web/sample.ts';
import { editCard, editChoice, makeReviewer } from '../web/study.ts';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  deferred, fixtureCard, fixturePdf, fixtureText, generation, mockWorker, partialFeedback, sampleTitle,
} from './fixtures.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const complete = (page: Page) => page.getByRole('heading', { name: 'Round complete', exact: true });
const title = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const upload = (page: Page) => page.getByLabel('Upload a PDF', { exact: true });

async function setRange(page: Page, from: number, to: number) {
  await page.getByLabel('Page range', { exact: true }).check();
  await page.getByLabel('From page', { exact: true }).fill(String(from));
  await page.getByLabel('To page', { exact: true }).fill(String(to));
}

async function createReviewer(page: Page, name: string, from = 8, to = 9, graphicPages: number[] = []) {
  await upload(page).setInputFiles(fixturePdf(`${name}.pdf`, false, 0, fixtureText, graphicPages));
  await expect(page.getByText(/^40 pages in the PDF\./i)).toBeVisible({ timeout: 15_000 });
  await setRange(page, from, to);
  await button(page, 'Generate reviewer').click();
  await expect(title(page, name)).toBeVisible();
}

test('batches consecutive text and sends each image in physical page order', async ({ page }) => {
  const { calls } = await mockWorker(page);
  const prior: unknown[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/generate') {
      prior.push(request.postDataJSON().priorIdeas);
    }
  });
  await page.goto('/');
  await createReviewer(page, 'Mixed pages', 1, 5, [3, 5]);
  await button(page, 'Practice all').waitFor();
  await expect(page.getByRole('region', { name: 'PDF generation status' })).toBeHidden();
  expect(calls.generate.map(group => group.map(input => [input.page, Boolean(input.image)]))).toEqual([
    [[1, false], [2, false]], [[3, true]], [[4, false]], [[5, true]],
  ]);
  expect(prior[1]).toEqual(expect.arrayContaining([expect.objectContaining({ concept: 'fixture page 2' })]));
  expect(prior[3]).toEqual(expect.arrayContaining([expect.objectContaining({ concept: 'fixture page 4' })]));
});

test('still submits four consecutive text pages together', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await createReviewer(page, 'Text pages', 1, 4);
  await button(page, 'Practice all').waitFor();
  expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[1, 2, 3, 4]]);
});

test('saves individual image results before the next response and retries only the unfinished page', async ({ page }) => {
  let failedOnce = false;
  const releaseFourth = deferred<void>();
  const base = fixtureCard(2);
  const { calls } = await mockWorker(page, { async generate(pages) {
    if (pages[0].page === 2 && !failedOnce) {
      failedOnce = true;
      const { body } = generation(pages, [2], []);
      return { status: 502, body: { ...body, failedPages: [{ page: 2, reason: 'invalid_model_output', stage: 'verification' }],
        retryCandidates: [{ page: 2, cards: [base] }] } };
    }
    if (pages[0].page === 4) await releaseFourth.promise;
    return generation(pages);
  } });
  await page.goto('/');
  await createReviewer(page, 'Four image pages', 1, 4, [1, 2, 3, 4]);
  try {
    await expect.poll(() => calls.generate.map(group => group.map(input => input.page))).toEqual([[1], [2], [3], [4]]);
    await expect.poll(async () => (await persisted(page))[0]?.cards.map(card => card.page)).toEqual([1, 3]);
    await expect(page.getByText(/Page 2 · .*source verification/i)).toBeVisible();
    await expect(page.getByRole('region', { name: 'PDF generation status' }).getByRole('status'))
      .toContainText('2 of 4 pages complete · Waiting for AI on page 4');
    await expect(button(page, 'Practice all')).toBeEnabled();
  } finally { releaseFourth.resolve(); }
  await button(page, 'Retry failed pages').waitFor();
  await page.reload();
  await expect(page.getByText(/Page 2 · .*source verification/i)).toBeVisible();
  expect((await persisted(page))[0].cards.map(card => card.page)).toEqual([1, 3, 4]);
  await button(page, 'Retry failed pages').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards.length).toBe(4);
  expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[1], [2], [3], [4], [2]]);
  expect(calls.generate[4][0].retryCandidates).toEqual([base]);
  expect(calls.generate[4][0].image).toBeTruthy();
  await button(page, 'Practice all').click();
  await button(page, 'Open source').click();
  await expect(title(page, 'Source page 1')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Physical page 1 of the source PDF' })).toBeVisible();
});

test('reload distinguishes a request in flight from a page that was never sent', async ({ page }) => {
  const holdSecond = deferred<void>();
  let secondStarted = false;
  const { calls } = await mockWorker(page, { async generate(pages) {
    if (pages[0].page === 2 && !secondStarted) {
      secondStarted = true;
      await holdSecond.promise;
    }
    return generation(pages);
  } });
  await page.goto('/');
  await createReviewer(page, 'Interrupted image pages', 1, 3, [1, 2, 3]);
  try {
    await expect.poll(() => calls.generate.length).toBe(2);
    await page.reload();
    await expect(page.getByText(/Page 2 · .*may have been sent/i)).toBeVisible();
    await expect(page.getByText(/Page 3 · .*not been submitted/i)).toBeVisible();
    expect((await persisted(page))[0].cards.map(card => card.page)).toEqual([1]);
    expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[1], [2]]);
  } finally { holdSecond.resolve(); }
  await button(page, 'Continue generation').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards.length).toBe(3);
  expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[1], [2], [2], [3]]);
});

for (const { kind, message } of [
  { kind: 'transport', message: /browser received no response/i },
  { kind: 'http', message: /HTTP 504/i },
  { kind: 'unreadable', message: /unreadable or unexpected response/i },
]) {
  test(`explains a ${kind} failure and identifies pages never submitted`, async ({ page }) => {
    await mockWorker(page);
    const groups: number[][] = [];
    await page.route('**/api/generate', async route => {
      const inputs = route.request().postDataJSON().pages;
      groups.push(inputs.map(({ page }: { page: number }) => page));
      if (kind === 'transport') await route.abort('failed');
      else if (kind === 'http') await route.fulfill({ status: 504, contentType: 'text/html', body: '<p>Cloud gateway</p>' });
      else await route.fulfill({ json: { message: 'unexpected' } });
    });
    await page.goto('/');
    await createReviewer(page, kind, 1, 2, [1, 2]);
    const notice = page.getByRole('region', { name: 'PDF generation status' });
    await expect(notice.getByText(/^Page 1 ·/)).toContainText(message);
    await expect(notice.getByText(/^Page 2 ·/)).toContainText(/not submitted/i);
    expect(groups).toEqual([[1]]);
  });
}

async function enterRecall(page: Page) {
  const recall = button(page, 'Recall');
  if (await recall.isVisible()) await recall.click();
}

async function rateSelf(page: Page, rating: 'Missed it' | 'Almost' | 'Got it') {
  await enterRecall(page);
  const selfReview = button(page, 'Self-review');
  if (await selfReview.isVisible()) await selfReview.click();
  await button(page, rating).click();
}

async function finishRound(page: Page) {
  for (let i = 0; i < 25; i++) {
    if (await complete(page).isVisible()) return;
    await rateSelf(page, 'Got it');
  }
  await expect(complete(page)).toBeVisible();
}

async function openSaved(page: Page, name: string) {
  const reviewer = page.getByRole('button', { name: new RegExp(`^(?:Open |Resume )?${name}(?: \\d+ cards?|$)`, 'i') });
  await reviewer.click();
  await expect(title(page, name)).toBeVisible();
}

interface SavedCard {
  id: string;
  page: number;
  question: string;
  explanation: string;
  expectedIdeas: string[];
  excluded: boolean;
}

interface SavedReviewer {
  id: string;
  title: string;
  cards: SavedCard[];
  history: Array<{ cardId: string; rating: string; recallRevision?: number; answer?: string }>;
  round: { queue: string[]; retry: string[]; completed: number } | null;
  quiz?: { items: { cardId: string }[] };
  source: { kind: string; file?: Blob };
}

async function persisted(page: Page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    const saved = [] as (Omit<SavedReviewer, 'source'> & { source: { kind: string; fileBytes: number } })[];
    for (const { name } of databases) {
      if (!name) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        if (!db.objectStoreNames.contains('reviewers')) continue;
        const records = await new Promise<SavedReviewer[]>((resolve, reject) => {
          const request = db.transaction('reviewers', 'readonly').objectStore('reviewers').getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const sources = new Map<string, number>();
        if (db.objectStoreNames.contains('reviewerSources')) {
          await new Promise<void>((resolve, reject) => {
            const request = db.transaction('reviewerSources', 'readonly').objectStore('reviewerSources').openCursor();
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) { resolve(); return; }
              sources.set(String(cursor.key), cursor.value.size);
              cursor.continue();
            };
            request.onerror = () => reject(request.error);
          });
        }
        saved.push(...records.map(row => ({
          ...row, source: { kind: row.source.kind, fileBytes: sources.get(row.id) ?? row.source.file?.size ?? 0 },
        })));
      } finally {
        db.close();
      }
    }
    return saved;
  });
}

test('starts without AI, uses all self-ratings, resumes the saved order, and completes a sample round', async ({ page }) => {
  const { calls } = await mockWorker(page, { available: false });
  await page.goto('/');
  await expect(page.getByText('AI unavailable', { exact: false })).toBeVisible();
  await button(page, 'Try a sample').click();
  await expect(title(page, sampleTitle)).toBeVisible();
  await rateSelf(page, 'Missed it');
  await rateSelf(page, 'Almost');
  await rateSelf(page, 'Got it');
  await expect.poll(async () => (await persisted(page))[0]?.history.map(attempt => attempt.rating))
    .toEqual(['missed', 'partial', 'understood']);
  const state = (await persisted(page))[0];
  expect(state.round?.queue.length).toBeGreaterThan(0);
  await page.reload();
  if (!(await title(page, sampleTitle).isVisible())) await openSaved(page, sampleTitle);
  expect((await persisted(page))[0].round?.queue).toEqual(state.round?.queue);
  const next = state.cards.find(card => card.id === state.round?.queue[0]);
  await expect(title(page, next!.question)).toBeVisible();
  let remaining = state.round!.queue.length;
  while (remaining > 1) {
    await rateSelf(page, 'Got it');
    remaining--;
    await expect.poll(async () => (await persisted(page))[0]?.round?.queue.length).toBe(remaining);
  }
  await rateSelf(page, 'Missed it');
  await expect(complete(page)).toBeVisible();
  await button(page, 'Retry missed cards').click();
  await expect.poll(async () => (await persisted(page))[0]?.round?.completed).toBe(0);
  const retryQueue = (await persisted(page))[0].round!.queue;
  expect(retryQueue.length).toBeGreaterThan(0);
  await page.reload();
  await expect(title(page, sampleTitle)).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual(retryQueue);
  await finishRound(page);
  expect(calls.feedback).toHaveLength(0);
  expect(calls.generate).toHaveLength(0);
});

test('sends exactly pages 8–12 and retries a failed page without overwriting corrected or excluded cards', async ({ page }) => {
  const allowInitialResponse = deferred<void>();
  let initialFailure = true;
  const { calls } = await mockWorker(page, { async generate(pages) {
    if (initialFailure && pages.some(page => page.page === 9)) {
      initialFailure = false;
      await allowInitialResponse.promise;
      return generation(pages, [9], pages.map(page => fixtureCard(page.page)));
    }
    if (pages.length === 1 && pages[0].page === 9) {
      return generation(pages, [], [
        fixtureCard(9),
        {
          ...fixtureCard(9), concept: 'archive code', question: 'What is the archive code?',
          explanation: 'The archive code is B-9.', expectedIdeas: ['B-9'],
          evidence: { kind: 'text', quote: 'The archive code is B-9.' },
        },
      ]);
    }
    return generation(pages);
  } });
  await page.goto('/');
  await expect(page.getByText('AI connected', { exact: false })).toBeVisible();
  await createReviewer(page, 'Synthetic handout', 8, 12);
  const progress = page.getByRole('region', { name: 'PDF generation status' });
  await expect(progress.getByRole('status')).toContainText('0 of 5 pages complete');
  allowInitialResponse.resolve();
  const retry = button(page, 'Retry failed pages');
  await expect(retry).toBeVisible();
  await expect(progress.getByText(/^Page 9 ·/)).toBeVisible();
  await expect.poll(() => calls.generate.flat().map(page => page.page)).toEqual([8, 9, 10, 11, 12]);
  expect(calls.generate.every(batch => batch.length <= 4)).toBe(true);
  expect(calls.generate.flat().find(page => page.page === 10)).toMatchObject({
    page: 10, text: '', image: expect.stringMatching(/^data:image\/(?:png|jpeg);base64,/),
  });
  expect(calls.generate.flat().filter(page => page.page !== 10))
    .toEqual([8, 9, 11, 12].map(page => ({ page, text: fixtureText(page) })));
  await expect.poll(async () => (await persisted(page))[0]?.cards.map(card => card.page)).toEqual([8, 9, 10, 11, 12]);
  await button(page, 'Practice all').click();
  await expect(title(page, fixtureCard(8).question)).toBeVisible();
  await rateSelf(page, 'Got it');
  await expect(title(page, fixtureCard(9).question)).toBeVisible();
  await button(page, 'Open source').click();
  await expect(title(page, 'Source page 9')).toBeVisible();
  await button(page, 'Edit card').click();
  await page.getByLabel('Question', { exact: true }).fill('Corrected question for physical page 9');
  await page.getByLabel('Explanation', { exact: true }).fill('Corrected explanation for physical page 9');
  await page.getByLabel('Expected ideas', { exact: false }).fill('Corrected specimen answer');
  await button(page, 'Save changes').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards.find(card => card.page === 9)?.question)
    .toBe('Corrected question for physical page 9');
  await button(page, 'Edit card').click();
  await button(page, 'Exclude card').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards.find(card => card.page === 9)?.excluded).toBe(true);
  await retry.click();
  await expect.poll(() => calls.generate.flat().map(page => page.page)).toEqual([8, 9, 10, 11, 12, 9]);
  await expect.poll(async () => (await persisted(page))[0]?.cards.length).toBe(6);
  const saved = (await persisted(page))[0];
  expect(saved.source.fileBytes).toBeGreaterThan(0);
  expect(saved.cards.find(card => card.question === 'Corrected question for physical page 9')).toMatchObject({
    page: 9, explanation: 'Corrected explanation for physical page 9', expectedIdeas: ['Corrected specimen answer'], excluded: true,
  });
  const excluded = saved.cards.find(card => card.excluded)!;
  expect(saved.round?.queue).not.toContain(excluded.id);
  await page.reload();
  if (!(await title(page, 'Synthetic handout').isVisible())) await openSaved(page, 'Synthetic handout');
  await expect(title(page, fixtureCard(10).question)).toBeVisible();
  await button(page, 'Open source').click();
  await expect(title(page, 'Source page 10')).toBeVisible();
  await expect(page.getByRole('img', { name: /page 10|diagram/i }).first()).toBeVisible();
  await finishRound(page);
  await button(page, 'Start review').click();
  await expect.poll(async () => (await persisted(page))[0].round?.queue.length).toBeGreaterThan(0);
  const quickQueue = (await persisted(page))[0].round!.queue;
  expect(quickQueue).not.toContain(excluded.id);
  await page.reload();
  await expect(title(page, 'Synthetic handout')).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual(quickQueue);
  await finishRound(page);
  await button(page, 'Practice all').click();
  await expect.poll(async () => (await persisted(page))[0].round?.queue.length).toBe(5);
  const allQueue = (await persisted(page))[0].round!.queue;
  expect(allQueue).not.toContain(excluded.id);
  await page.reload();
  await expect(title(page, 'Synthetic handout')).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual(allQueue);
});

test('explains when every candidate failed the source check and retries that page in place', async ({ page }) => {
  let rejected = true;
  const { calls } = await mockWorker(page, { generate(pages) {
    if (!rejected) return generation(pages);
    rejected = false;
    const result = generation(pages, [8]);
    return { status: 502, body: { ...result.body, failedPages: [{ page: 8, reason: 'all_cards_rejected' }] } };
  } });
  await page.goto('/');
  await createReviewer(page, 'Retry source check', 8, 8);
  await expect(page.getByText(/Page 8 · None of the proposed cards passed the source check/)).toBeVisible();
  await button(page, 'Retry failed pages').click();
  await button(page, 'Start review').click();
  await expect(title(page, fixtureCard(8).question)).toBeVisible();
  expect(calls.generate.map(pages => pages.map(item => item.page))).toEqual([[8], [8]]);
});

test('resumes the verification of saved page proposals after reload', async ({ page }) => {
  const base = fixtureCard(8);
  const { calls } = await mockWorker(page, { generate(pages) {
    if (pages[0].retryCandidates) return generation(pages);
    const result = generation(pages, [8]);
    return { body: { ...result.body, retryCandidates: [{ page: 8, cards: [base] }] } };
  } });
  await page.goto('/');
  await createReviewer(page, 'Verification retry', 8, 9);
  await expect(button(page, 'Retry failed pages')).toBeVisible();
  await page.reload();
  await button(page, 'Retry failed pages').click();
  await expect.poll(() => calls.generate.length).toBe(2);
  await expect(button(page, 'Retry failed pages')).toHaveCount(0);
  expect(calls.generate[1]).toMatchObject([{ page: 8, retryCandidates: [base] }]);
  await expect.poll(async () => (await persisted(page))[0]?.cards.map(card => card.page).sort()).toEqual([8, 9]);
});

test('preserves selected page outcomes across reload and retries only the failed physical page', async ({ page }) => {
  const productive = fixtureCard(8);
  const repeated = { ...productive, page: 10 };
  const recovery = fixtureCard(11);
  let firstFailure = true;
  const { calls } = await mockWorker(page, { generate(inputs) {
    if (inputs.some(item => item.page === 11) && firstFailure) {
      firstFailure = false;
      const { body } = generation(inputs, [11], inputs.some(item => item.page === 10) ? [repeated] : []);
      return { body: { ...body, failedPages: [{ page: 11, reason: 'invalid_model_output', stage: 'verification' }] } };
    }
    return generation(inputs, [], inputs.flatMap(({ page }) => page === 8 ? [productive] : page === 10 ? [repeated] : page === 11 ? [recovery] : []));
  } });
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/');
  await upload(page).setInputFiles(fixturePdf('Page outcomes.pdf', false, 0, n => n === 10 ? fixtureText(8) : fixtureText(n), [9],
    { 10: [['On physical page 8, the specimen number is 108.', '']] }));
  await setRange(page, 8, 11);
  await button(page, 'Generate reviewer').click();
  await expect(button(page, 'Retry failed pages')).toBeVisible();
  await page.reload();
  const outcomes = page.getByText('Selected page outcomes', { exact: true });
  await outcomes.press('Space');
  const status = page.getByRole('list', { name: 'Selected page outcomes' });
  await expect(status.getByText(/Page 8.*1 card added/)).toBeVisible();
  await expect(status.getByText(/Page 9.*No viable proposal/)).toBeVisible();
  await expect(status.getByText(/Page 10.*Already covered/)).toBeVisible();
  await expect(status.getByText(/Page 11.*Failed/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'PDF generation status' }).getByText(/Page 11.*source verification/)).toBeVisible();
  await expect(page.getByText('1 card · 4 selected pages')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await button(page, 'Retry failed pages').click();
  await expect(page.getByText('2 cards · 4 selected pages')).toBeVisible();
  await expect(page.getByRole('region', { name: 'PDF generation status' })).toHaveCount(0);
  await page.reload();
  await outcomes.press('Space');
  await expect(status.getByText(/Page 11.*1 card added/)).toBeVisible();
  await expect(status.getByText(/Page 10.*Already covered/)).toBeVisible();
  await expect(page.getByText('2 cards · 4 selected pages')).toBeVisible();
  expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[8], [9], [10, 11], [11]]);
});

test('preserves committed work when local storage fills and leaves the in-memory session usable', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await rateSelf(page, 'Got it');
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
  const saved = (await persisted(page))[0];
  const savedCurrent = saved.cards.find(card => card.id === saved.round?.queue[0])!;
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Acceptance fixture storage quota reached', 'QuotaExceededError');
    };
  });
  await rateSelf(page, 'Got it');
  await expect(page.getByRole('alert')).toContainText('Earlier progress was saved.');
  await expect(page.getByRole('alert')).toContainText('only available in this open session');
  await expect(title(page, savedCurrent.question)).toHaveCount(0);
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
  await page.reload();
  if (!(await title(page, sampleTitle).isVisible())) await openSaved(page, sampleTitle);
  await expect(title(page, savedCurrent.question)).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual(saved.round?.queue);
});

test('keeps the newest saved reviewer when another tab still has an older copy', async ({ page, context }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await expect.poll(async () => (await persisted(page))[0]?.title).toBe(sampleTitle);

  const other = await context.newPage();
  await mockWorker(other, { available: false });
  await other.goto('/');
  await expect(title(other, sampleTitle)).toBeVisible();

  await button(page, `Rename ${sampleTitle}`).click();
  await page.getByLabel('Reviewer name').fill('Saved in the first tab');
  await button(page, 'Save name').click();
  await expect.poll(async () => (await persisted(page))[0]?.title).toBe('Saved in the first tab');

  await rateSelf(other, 'Got it');
  await expect(other.getByRole('alert')).toContainText('changed in another tab');
  const saved = (await persisted(page))[0];
  expect(saved.title).toBe('Saved in the first tab');
  expect(saved.history).toEqual([]);

  await button(other, `Delete ${sampleTitle}`).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Delete reviewer', exact: true }).click();
  await expect(other.getByRole('dialog').getByRole('alert')).toContainText('changed in another tab');
  expect((await persisted(page))[0].title).toBe(saved.title);
  await other.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

  await button(other, 'Load saved version').click();
  await expect(title(other, 'Saved in the first tab')).toBeVisible();
  await rateSelf(other, 'Got it');
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
  expect((await persisted(page))[0].title).toBe(saved.title);
});

test('keeps existing reviewers and blocks pre-upgrade tabs from writing through the old database version', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.route('**/old-storage-fixture', route => route.fulfill({ contentType: 'text/html', body: '<title>Storage fixture</title>' }));
  await page.goto('/old-storage-fixture');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('reviewie', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('reviewers', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('reviewers', 'readwrite');
      transaction.objectStore('reviewers').put({
        id: 'legacy', title: 'Saved before the upgrade', source: { kind: 'sample' },
        selection: [], pageStates: {}, cards: [], history: [], round: null, updatedAt: 1,
      });
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  }));
  await page.goto('/');
  await button(page, 'Rename Saved before the upgrade').click();
  await page.getByLabel('Reviewer name').fill('Saved after the upgrade');
  await button(page, 'Save name').click();
  await expect.poll(async () => (await persisted(page))[0]?.title).toBe('Saved after the upgrade');
  const legacyAccess = await page.evaluate(() => new Promise<string>(resolve => {
    const open = indexedDB.open('reviewie', 1);
    open.onsuccess = () => { open.result.close(); resolve('opened'); };
    open.onerror = () => resolve(open.error?.name ?? 'unknown error');
  }));
  expect(legacyAccess).toBe('VersionError');
});

test('migrates an inline PDF to an independent source record and still opens its citation', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.route('**/legacy-pdf-storage', route => route.fulfill({ contentType: 'text/html', body: '<title>Legacy PDF</title>' }));
  await page.goto('/legacy-pdf-storage');
  await page.evaluate(({ bytes, card }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('reviewie', 3);
    request.onupgradeneeded = () => request.result.createObjectStore('reviewers', { keyPath: 'id' }).put({
      id: 'legacy-pdf', title: 'Legacy source', source: { kind: 'pdf', file: new Blob([Uint8Array.from(bytes)]), pageCount: 40 },
      selection: [8], pageStates: { 8: { status: 'complete' } },
      cards: [{ ...card, id: 'page-8', revision: 0, excluded: false }],
      history: [], round: null, updatedAt: 1, storageRevision: 4,
    });
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  }), { bytes: [...fixturePdf().buffer], card: fixtureCard(8) });
  await page.goto('/');
  await openSaved(page, 'Legacy source');
  await page.getByText('Selected page outcomes', { exact: true }).press('Enter');
  await expect(page.getByRole('list', { name: 'Selected page outcomes' })).toContainText('Page outcome was not recorded.');
  await button(page, 'Start review').click();
  await button(page, 'Open source').click();
  await expect(page.getByRole('img', { name: 'Physical page 8 of the source PDF' })).toBeVisible();
  await page.reload();
  const storage = await page.evaluate(() => new Promise<{ inline: boolean; bytes: number }>((resolve, reject) => {
    const request = indexedDB.open('reviewie');
    request.onsuccess = () => {
      const db = request.result;
      const names = ['reviewers', ...(db.objectStoreNames.contains('reviewerSources') ? ['reviewerSources'] : [])];
      const transaction = db.transaction(names, 'readonly');
      const row = transaction.objectStore('reviewers').get('legacy-pdf');
      const source = names.length > 1 ? transaction.objectStore('reviewerSources').get('legacy-pdf') : undefined;
      transaction.oncomplete = () => { db.close(); resolve({ inline: !!row.result?.source.file, bytes: source?.result?.size ?? 0 }); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
    request.onerror = () => reject(request.error);
  }));
  expect(storage).toEqual({ inline: false, bytes: fixturePdf().buffer.length });
});

test('validates upload errors and impossible ranges before reaching generation', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await upload(page).setInputFiles({
    name: 'unreadable.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Not a PDF'),
  });
  await expect(page.getByRole('alert')).toContainText(/unreadable|could not be read|could not open/i);
  await upload(page).setInputFiles(fileURLToPath(new URL('./locked-fixture.pdf', import.meta.url)));
  await expect(page.getByRole('alert')).toContainText(/password|locked/i);
  await upload(page).setInputFiles(fixturePdf('scan-only.pdf', true));
  await expect(page.getByRole('alert')).toContainText(/selectable text|scan-only|scanned/i);
  await upload(page).setInputFiles(fixturePdf());
  await setRange(page, 12, 8);
  await button(page, 'Generate reviewer').click();
  await expect(page.getByRole('alert')).toContainText(/range|last page/i);
  expect(calls.generate).toHaveLength(0);
});

test('resumes an uploaded reviewer at the same local address after restarting Vite', async ({ page }) => {
  const makeServer = (port: number) => createServer({
    cacheDir: '.local/restart-vite-cache',
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  });

  await mockWorker(page);
  let server = await makeServer(0);
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Vite did not expose a TCP address.');
    const origin = `http://127.0.0.1:${address.port}`;
    await page.goto(origin);
    await createReviewer(page, 'Restart handout');
    await button(page, 'Practice all').click();
    await rateSelf(page, 'Got it');
    await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
    const before = (await persisted(page))[0];
    await server.close();
    server = await makeServer(address.port);
    await server.listen();
    await page.reload();
    expect(new URL(page.url()).origin).toBe(origin);
    if (!(await title(page, 'Restart handout').isVisible())) await openSaved(page, 'Restart handout');
    await expect(title(page, fixtureCard(9).question)).toBeVisible();
    const after = (await persisted(page))[0];
    expect(after.round?.queue).toEqual(before.round?.queue);
    expect(after.source.fileBytes).toBeGreaterThan(0);
    await finishRound(page);
  } finally {
    await server.close();
  }
});

test('changes to an edited card cancel stale feedback, and an override survives reload', async ({ page }) => {
  const delay = deferred<void>();
  const { calls } = await mockWorker(page, { async feedback() {
    await delay.promise;
    return { body: { feedback: partialFeedback } };
  } });
  await page.goto('/');
  await createReviewer(page, 'Feedback handout', 8, 12);
  await button(page, 'Practice all').click();
  await rateSelf(page, 'Missed it');
  await rateSelf(page, 'Almost');
  await rateSelf(page, 'Got it');
  await expect.poll(async () => (await persisted(page))[0]?.history.map(attempt => attempt.rating))
    .toEqual(['missed', 'partial', 'understood']);
  expect(calls.feedback).toHaveLength(0);
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('My preliminary answer');
  const submit = button(page, 'Get feedback');
  await submit.click();
  await expect.poll(() => calls.feedback.length).toBe(1);
  await expect(submit).toBeDisabled();
  await page.getByLabel('Answer', { exact: true }).press('Enter');
  if (await button(page, 'Open source').isVisible()) await button(page, 'Open source').click();
  await button(page, 'Edit card').click();
  await page.getByLabel('Question', { exact: true }).fill('Revised study question');
  await page.getByLabel('Expected ideas', { exact: false }).fill('Revised expected answer');
  await button(page, 'Save changes').click();
  delay.resolve();
  await expect(title(page, 'Revised study question')).toBeVisible();
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toHaveCount(0);
  expect(calls.feedback).toHaveLength(1);
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(3);
  const completedBeforeFeedback = (await persisted(page))[0].round!.completed;
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('An answer for the edited question');
  await submit.click();
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toBeVisible();
  expect(calls.feedback[1].card).toMatchObject({
    question: 'Revised study question', expectedIdeas: ['Revised expected answer'],
  });
  expect(calls.feedback[1].corrected).toBe(true);
  for (const field of ['id', 'revision', 'generationFingerprint', 'excluded']) {
    expect(calls.feedback[1].card).not.toHaveProperty(field);
  }
  await expect.poll(async () => (await persisted(page))[0]?.round?.completed).toBe(completedBeforeFeedback + 1);
  if (await button(page, 'Open source').isVisible()) await button(page, 'Open source').click();
  await button(page, 'Mark as understood').click();
  await expect.poll(async () => {
    const row = (await persisted(page))[0];
    const edited = row?.cards.find(card => card.question === 'Revised study question');
    return row?.history.filter(attempt => attempt.cardId === edited?.id).at(-1)?.rating;
  }).toBe('understood');
  await page.reload();
  const saved = (await persisted(page))[0];
  const edited = saved.cards.find(card => card.question === 'Revised study question')!;
  expect(saved.history.filter(attempt => attempt.cardId === edited.id).at(-1))
    .toMatchObject({ rating: 'understood', recallRevision: 1 });
  await page.reload();
  await expect(title(page, saved.title)).toBeVisible();
  expect((await persisted(page))[0].history).toEqual(saved.history);
  expect(saved.round?.retry).not.toContain(edited.id);
  expect(calls.feedback).toHaveLength(2);
});

test('a choice-only save allows pending recall feedback to complete exactly once', async ({ page }) => {
  const delay = deferred<void>();
  const { calls } = await mockWorker(page, { async feedback() {
    await delay.promise;
    return { body: { feedback: partialFeedback } };
  } });
  await page.goto('/');
  await createReviewer(page, 'Choice edit handout', 8, 8);
  await button(page, 'Start review').click();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('My recall answer');
  await button(page, 'Get feedback').click();
  await expect.poll(() => calls.feedback.length).toBe(1);
  await button(page, 'Open source').click();
  await button(page, 'Edit choices').click();
  await page.getByLabel('Quiz question').fill('Which specimen number appears?');
  for (const [index, label] of ['108', '208', '308'].entries()) {
    await page.getByLabel(`Option ${index + 1}`, { exact: true }).fill(label);
  }
  await page.getByRole('radio', { name: 'Option 1 is correct' }).check();
  await button(page, 'Save choices').click();
  delay.resolve();
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toBeVisible();
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
  expect(calls.feedback).toHaveLength(1);
});

test('renames a saved PDF from the study view and library while keeping progress', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await createReviewer(page, 'Original title');
  await button(page, 'Practice all').click();
  await rateSelf(page, 'Got it');
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(1);
  const question = fixtureCard(9).question;
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('An unfinished answer');
  await expect.poll(async () => (await persisted(page))[0]?.recallDraft?.answer).toBe('An unfinished answer');
  const [original] = await persisted(page);

  await button(page, 'Rename Original title').click();
  const dialog = page.getByRole('dialog', { name: 'Rename reviewer' });
  const name = dialog.getByLabel('Reviewer name');
  await expect(name).toHaveValue('Original title');
  await name.fill('   ');
  await button(page, 'Save name').click();
  await expect(dialog.getByRole('alert')).toHaveText('Enter a reviewer name.');
  await button(page, 'Cancel').click();
  await expect(title(page, 'Original title')).toBeVisible();
  await button(page, 'Rename Original title').click();
  await name.fill('  Study notes  ');
  await name.press('Enter');
  await expect(title(page, 'Study notes')).toBeVisible();
  await expect(title(page, question)).toBeVisible();
  await expect(page.getByLabel('Answer', { exact: true })).toHaveValue('An unfinished answer');
  await expect.poll(async () => (await persisted(page))[0]?.title).toBe('Study notes');

  await button(page, 'Reviewers').click();
  await button(page, 'Rename Study notes').click();
  await name.fill('Exam review');
  await button(page, 'Save name').click();
  await expect.poll(async () => (await persisted(page))[0]?.title).toBe('Exam review');
  await page.reload();
  await openSaved(page, 'Exam review');
  await expect(title(page, question)).toBeVisible();
  await button(page, 'Open source').click();
  await expect(title(page, 'Source page 9')).toBeVisible();
  const saved = await persisted(page);
  expect(saved).toEqual([{ ...original, title: 'Exam review', storageRevision: expect.any(Number), updatedAt: expect.any(Number) }]);
  expect(calls.generate).toHaveLength(1);
  expect(calls.feedback).toHaveLength(0);
});

test('cancel keeps saved work, deletion is durable, and late generation cannot resurrect a reviewer', async ({ page }) => {
  const delay = deferred<void>();
  let delayNext = false;
  const { calls } = await mockWorker(page, { async generate(pages) {
    if (delayNext) await delay.promise;
    return generation(pages);
  } });
  await page.goto('/');
  await createReviewer(page, 'Saved source');
  await button(page, 'Practice all').click();
  await rateSelf(page, 'Got it');
  await expect.poll(async () => (await persisted(page)).find(row => row.title === 'Saved source')?.history.length).toBe(1);
  await button(page, 'Reviewers').click();
  await button(page, 'Try a sample').click();
  await button(page, 'Reviewers').click();
  await button(page, 'Delete Saved source').click();
  let dialog = page.getByRole('dialog', { name: 'Delete reviewer' });
  await expect(dialog.getByText(/Saved source/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await openSaved(page, 'Saved source');
  await expect(title(page, fixtureCard(9).question)).toBeVisible();
  await button(page, 'Reviewers').click();
  await button(page, 'Delete Saved source').click();
  await dialog.getByRole('button', { name: 'Delete reviewer', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await persisted(page)).map(row => row.title)).toEqual([sampleTitle]);
  delayNext = true;
  await createReviewer(page, 'Pending source');
  await expect.poll(() => calls.generate.length).toBe(2);
  await button(page, 'Reviewers').click();
  await button(page, 'Delete Pending source').click();
  dialog = page.getByRole('dialog', { name: 'Delete reviewer' });
  await dialog.getByRole('button', { name: 'Delete reviewer', exact: true }).click();
  delay.resolve();
  await expect.poll(async () => (await persisted(page)).map(row => row.title)).toEqual([sampleTitle]);
  await page.reload();
  await expect(button(page, 'Delete Pending source')).toHaveCount(0);
  await expect(button(page, 'Delete Saved source')).toHaveCount(0);
  await openSaved(page, sampleTitle);
  await expect(title(page, sampleTitle)).toBeVisible();
});

test('keeps uploaded cards and allows self-review when typed feedback runs out of allowance', async ({ page }) => {
  const { calls, setAvailable } = await mockWorker(page);
  await page.goto('/');
  await createReviewer(page, 'Provider handout');
  await button(page, 'Practice all').click();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('The specimen number is 108');
  setAvailable(false);
  await button(page, 'Get feedback').click();
  await expect(page.getByText(/free allowance|AI is unavailable/i).first()).toBeVisible();
  await expect.poll(() => calls.feedback.length).toBe(1);
  await rateSelf(page, 'Got it');
  await finishRound(page);
  await expect.poll(async () => (await persisted(page))[0]?.history.length).toBe(2);
  expect((await persisted(page))[0].cards).toHaveLength(2);
  expect(calls.feedback).toHaveLength(1);
});

test('explains an operation-specific allowance limit while smaller work remains available', async ({ page }) => {
  const message = 'The remaining demo AI allowance is too small for this operation.';
  let rejectGeneration = true;
  let rejectFeedback = true;
  await mockWorker(page, {
    generate(pages) {
      if (!rejectGeneration) return generation(pages);
      rejectGeneration = false;
      return { status: 503, body: { failedPages: [{ page: 8, reason: 'allowance_insufficient' }] } };
    },
    feedback() {
      if (!rejectFeedback) return { body: { feedback: partialFeedback } };
      rejectFeedback = false;
      return { status: 503, body: { error: 'allowance_insufficient' } };
    },
  });
  await page.goto('/');
  await createReviewer(page, 'Limited allowance', 8, 8);
  await expect(page.getByText(new RegExp(`Page 8 · ${message}`))).toBeVisible();
  await expect(page.locator('#ai-connection-status')).toHaveText('AI connected');
  await button(page, 'Retry failed pages').click();
  await button(page, 'Start review').click();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('My longer answer');
  await button(page, 'Get feedback').click();
  await expect(page.getByRole('alert')).toContainText(message);
  await expect(button(page, 'Get feedback')).toBeEnabled();
  await page.getByLabel('Answer', { exact: true }).fill('108');
  await button(page, 'Get feedback').click();
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toBeVisible();
});

test('explains shared allowance readiness and preserves the saved text page when the next image is denied', async ({ page }) => {
  const { calls } = await mockWorker(page, { generate(inputs) {
    if (!inputs[0].image) {
      const { body } = generation(inputs);
      return { body: { ...body, usage: { ...body.usage, calls: 2, providerStarts: 2 } } };
    }
    const { body } = generation(inputs, [9], []);
    return { status: 503, body: { ...body, failedPages: [{ page: 9, reason: 'allowance_insufficient' }],
      usage: { calls: 1, providerStarts: 0 } } };
  } });
  await page.route('**/api/health', route => route.fulfill({ json: { aiConfigured: true, aiStatus: 'ready' } }));
  await page.goto('/');
  await upload(page).setInputFiles(fixturePdf('Mixed allowance.pdf', false, 0, fixtureText, [9]));
  await setRange(page, 8, 9);
  await expect(page.getByText(/smaller requests may fit.*larger ones/i)).toBeVisible();
  await button(page, 'Generate reviewer').click();
  await expect(button(page, 'Retry failed pages')).toBeVisible();
  await page.reload();
  const generationStatus = page.getByRole('region', { name: 'PDF generation status' });
  await expect(generationStatus.getByText(/Page 9.*allowance is too small/i)).toBeVisible();
  await expect(button(page, 'Retry failed pages')).toBeEnabled();
  await button(page, 'Start review').click();
  await expect(title(page, fixtureCard(8).question)).toBeVisible();
  expect(calls.generate.map(group => group.map(input => [input.page, Boolean(input.image)]))).toEqual([[[8, false]], [[9, true]]]);
  expect((await persisted(page))[0]).toMatchObject({ generationMetrics: { calls: 3, providerStarts: 2 } });
});

test('shows the hosted allowance pause and restores AI controls when health becomes ready', async ({ page }) => {
  const { calls } = await mockWorker(page, {
    feedback: () => ({ status: 503, body: { error: 'allowance_insufficient' } }),
  });
  let aiStatus = 'paused';
  await page.route('**/api/health', route => route.fulfill({ json: { aiConfigured: true, aiStatus } }));
  await page.goto('/');
  await expect(button(page, 'Refresh AI connection')).toHaveText('AI allowance paused');
  await upload(page).setInputFiles(fixturePdf('Paused allowance.pdf'));
  await expect(button(page, 'Generate reviewer')).toBeDisabled();
  expect(calls.generate).toHaveLength(0);

  aiStatus = 'ready';
  await button(page, 'Refresh AI connection').click();
  await expect(button(page, 'Refresh AI connection')).toHaveText('AI connected');
  await setRange(page, 8, 8);
  await button(page, 'Generate reviewer').click();
  await expect.poll(() => calls.generate.length).toBe(1);
  await button(page, 'Practice all').click();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('The specimen number is 108.');
  await button(page, 'Get feedback').click();
  await expect(page.getByRole('alert')).toContainText('remaining demo AI allowance');
  await expect(page.getByRole('alert')).toContainText('daily reset');
  await expect(button(page, 'Refresh AI connection')).toHaveText('AI connected');
  await expect(button(page, 'Get feedback')).toBeEnabled();
});

test('a delayed feedback response cannot recreate the deleted reviewer', async ({ page }) => {
  const delay = deferred<void>();
  const returned = deferred<void>();
  const { calls } = await mockWorker(page, { async feedback() {
    await delay.promise;
    returned.resolve();
    return { body: { feedback: partialFeedback } };
  } });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('My answer');
  await button(page, 'Get feedback').click();
  await expect.poll(() => calls.feedback.length).toBe(1);
  await button(page, 'Reviewers').click();
  await button(page, `Delete ${sampleTitle}`).click();
  await page.getByRole('dialog', { name: 'Delete reviewer' })
    .getByRole('button', { name: 'Delete reviewer', exact: true }).click();
  delay.resolve();
  await returned.promise;
  await expect.poll(async () => (await persisted(page)).length).toBe(0);
  await page.reload();
  await expect(button(page, `Delete ${sampleTitle}`)).toHaveCount(0);
});


test('saved corrected recall ratings stay fresh in quick review and smart practice after reload', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.addInitScript(() => { Math.random = () => 0.999; });
  const original = makeReviewer('Saved corrected cards', { kind: 'sample' }, [], sampleCards);
  const [missed, familiar, difficult, stayedFamiliar, later] = original.cards;
  original.history = original.cards.map(({ id: cardId }, i) => ({ cardId, at: i + 1, recallRevision: 0,
    rating: i === 0 || i === 2 ? 'missed' : 'understood' }));
  let seed = original;
  for (const card of [missed, familiar]) {
    seed = editCard(seed, card.id, { ...card, question: 'Revised: ' + card.question });
    seed = editChoice(seed, card.id, card.revision + 1, card.choice);
  }
  await page.goto('/');
  await expect(button(page, 'Try a sample')).toBeVisible();
  await page.evaluate(async record => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('reviewie');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('reviewers', 'readwrite');
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
        transaction.objectStore('reviewers').put({ ...record, storageRevision: 1 });
      };
    });
  }, seed);
  await page.reload();
  await openSaved(page, seed.title);
  await button(page, 'Start review').click();
  const recallOrder = [difficult.id, missed.id, familiar.id, stayedFamiliar.id, later.id];
  await expect.poll(async () => (await persisted(page))[0]?.round?.queue).toEqual(recallOrder);
  await page.reload();
  await expect(title(page, difficult.question)).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual(recallOrder);
  await button(page, 'Create quiz').click();
  await page.getByLabel('Number of questions').fill('4');
  await button(page, 'Start quiz').click();
  const quizOrder = [difficult.id, missed.id, stayedFamiliar.id, familiar.id];
  await expect.poll(async () => (await persisted(page))[0]?.quiz?.items.map(item => item.cardId)).toEqual(quizOrder);
  await page.reload();
  await expect(page.getByTestId('quiz-stem')).toHaveText(difficult.choice!.stem);
  expect((await persisted(page))[0].quiz?.items.map(item => item.cardId)).toEqual(quizOrder);
});


test('undoes and restores the last excluded card without letting a stale tab overwrite it', async ({ page, context }) => {
  await mockWorker(page);
  await page.goto('/');
  await createReviewer(page, 'Restore handout', 8, 8);
  await button(page, 'Practice all').click();
  await rateSelf(page, 'Got it');
  await expect(complete(page)).toBeVisible();
  await button(page, 'Practice all').click();
  await button(page, 'Open source').click();
  await button(page, 'Edit card').click();
  await page.getByLabel('Question', { exact: true }).fill('Corrected saved question');
  await button(page, 'Save changes').click();
  await expect(title(page, 'Corrected saved question')).toBeVisible();

  async function excludeCurrent() {
    const open = button(page, 'Open source');
    if (await open.isVisible()) await open.click();
    await button(page, 'Edit card').click();
    await button(page, 'Exclude card').click();
    await expect(page.getByText('Excluded cards (1)', { exact: true })).toBeVisible();
  }
  await excludeCurrent();
  await button(page, 'Undo exclusion').click();
  await expect(button(page, 'Practice all')).toBeVisible();
  expect((await persisted(page))[0].round?.queue).toEqual([]);
  await button(page, 'Practice all').click();
  await excludeCurrent();
  await expect.poll(async () => (await persisted(page))[0]?.cards[0]?.excluded).toBe(true);
  await page.reload();
  await expect(title(page, 'Restore handout')).toBeVisible();
  await page.getByText('Excluded cards (1)', { exact: true }).click();

  const stale = await context.newPage();
  await mockWorker(stale);
  await stale.goto('/');
  await expect(title(stale, 'Restore handout')).toBeVisible();
  await stale.getByText('Excluded cards (1)', { exact: true }).click();

  await button(page, 'Restore Corrected saved question').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards[0]?.excluded).toBe(false);
  await button(stale, 'Restore Corrected saved question').click();
  await expect(button(stale, 'Load saved version')).toBeVisible();
  await button(stale, 'Load saved version').click();
  await expect(stale.getByText('Excluded cards (1)', { exact: true })).toHaveCount(0);
  const saved = (await persisted(page))[0];
  expect(saved.history.map(attempt => attempt.rating)).toEqual(['understood']);
  expect(saved.round?.queue).toEqual([]);
  await button(page, 'Practice all').click();
  await expect(title(page, 'Corrected saved question')).toBeVisible();
  await button(page, 'Open source').click();
  await expect(title(page, 'Source page 8')).toBeVisible();
});


test('recall only acknowledges the latest save and resumes the recorded rating and position', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  const saved = page.getByText('Review progress saved.', { exact: true });
  const pending = page.getByText('Saving to this device…', { exact: true });
  await expect(saved).toBeVisible();
  await enterRecall(page);
  await button(page, 'Self-review').click();
  await page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => {
      const request = open(...args);
      const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!.set!;
      Object.defineProperty(request, 'onsuccess', {
        set(handler: (event: Event) => void) {
          success.call(request, (event: Event) => setTimeout(() => handler.call(request, event), 500));
        },
      });
      return request;
    };
  });
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    buttons.find(button => button.textContent?.trim() === 'Almost')!.click();
    buttons.find(button => button.textContent?.trim() === 'Reviewers')!.click();
  });
  await expect(page.getByText(/Saving to this device/, { exact: false })).toBeVisible();
  await openSaved(page, sampleTitle);
  await expect(pending).toBeVisible();
  await expect(saved).toHaveCount(0);
  await expect(saved).toBeVisible();
  const record = (await persisted(page))[0];
  expect(record.history.map(attempt => attempt.rating)).toEqual(['partial']);
  const next = record.cards.find(card => card.id === record.round?.queue[0])!;
  await page.reload();
  await expect(title(page, next.question)).toBeVisible();
  expect((await persisted(page))[0].history).toEqual(record.history);
  expect((await persisted(page))[0].round).toEqual(record.round);
});


test('restores exact typed recall and saves the rated answer with the advanced cursor', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await button(page, 'Try a sample').click();
  const saved = page.getByText('Review progress saved.', { exact: true });
  await expect(saved).toBeVisible();
  await enterRecall(page);
  const typed = '  The caterpillar.\nOn the next line.  ';
  const field = page.getByLabel('Answer', { exact: true });
  await field.fill(typed);
  await expect(saved).toBeVisible();
  const before = (await persisted(page))[0].round;
  await page.reload();
  await enterRecall(page);
  await expect(field).toHaveValue(typed);
  expect((await persisted(page))[0].round).toEqual(before);
  await button(page, 'Get feedback').click();
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toBeVisible();
  await expect(saved).toBeVisible();
  const record = (await persisted(page))[0];
  expect(record.history[0]).toMatchObject({ rating: 'partial', answer: typed });
  expect(calls.feedback[0].answer).toBe(typed.trim());
  expect(record.round?.completed).toBe(1);
  await page.reload();
  const next = record.cards.find(card => card.id === record.round?.queue[0])!;
  await expect(title(page, next.question)).toBeVisible();
  expect((await persisted(page))[0].history).toEqual(record.history);
});


test('stops an in-flight image request and explicitly resumes only unfinished pages', async ({ page }) => {
  const hold = deferred<void>();
  let waiting = true;
  const { calls } = await mockWorker(page, { async generate(pages) {
    if (waiting && pages[0].page === 2) {
      waiting = false;
      await hold.promise;
    }
    return generation(pages);
  } });
  await page.goto('/');
  await createReviewer(page, 'Stopped preparation', 1, 3, [1, 2, 3]);
  try {
    await expect.poll(() => calls.generate.length).toBe(2);
    await button(page, 'Stop preparation').click();
    await expect(page.getByText(/Preparation stopped\. Saved pages/)).toBeVisible();
    await expect(button(page, 'Continue generation')).toBeVisible();
    expect((await persisted(page))[0]?.cards.map(card => card.page)).toEqual([1]);
    expect(calls.generate).toHaveLength(2);
  } finally { hold.resolve(); }
  await page.reload();
  await expect(page.getByText(/Page 2 · .*may have been sent/i)).toBeVisible();
  await expect(page.getByText(/Page 3 · .*not been submitted/i)).toBeVisible();
  await button(page, 'Continue generation').click();
  await expect.poll(async () => (await persisted(page))[0]?.cards.length).toBe(3);
  expect(calls.generate.map(group => group.map(item => item.page))).toEqual([[1], [2], [2], [3]]);
});

test('switching reviewers and returning keeps a pending answer from advancing the saved round', async ({ page }) => {
  const delay = deferred<void>();
  const { calls } = await mockWorker(page, { async feedback() {
    await delay.promise;
    return { body: { feedback: partialFeedback } };
  } });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  const original = await page.locator('#question-title').textContent();
  await enterRecall(page);
  await page.getByLabel('Answer', { exact: true }).fill('An unfinished answer');
  await button(page, 'Get feedback').click();
  await expect.poll(() => calls.feedback.length).toBe(1);
  await button(page, 'Reviewers').click();
  await createReviewer(page, 'Another reviewer', 8, 8);
  delay.resolve();
  await button(page, 'Reviewers').click();
  await openSaved(page, sampleTitle);
  await expect(page.locator('#question-title')).toHaveText(original!);
  await expect(page.getByText(partialFeedback.correction, { exact: true })).toHaveCount(0);
  await enterRecall(page);
  await expect(page.getByLabel('Answer', { exact: true })).toHaveValue('An unfinished answer');
  expect((await persisted(page)).find(item => item.title === sampleTitle)?.history).toEqual([]);
});
