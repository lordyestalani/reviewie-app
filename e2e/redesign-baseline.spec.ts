import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import worker from '../src/worker.ts';
import { normalizeQuote, type Page } from '../src/contracts.ts';
import type { Reviewer } from '../web/study.ts';
import { redesignAnswerKey } from './redesign-answer-key.ts';
import { redesignFixture, redesignRange } from './redesign-fixture.ts';

test('measures the starting upload pipeline with an invented handout', async ({ page }) => {
  test.skip(process.env.REVIEWIE_MEASURE_BASELINE !== '1', 'Run on the recorded starting generation pipeline.');
  const fixture = redesignFixture();
  const offline = process.env.REVIEWIE_BASELINE_OFFLINE === '1';
  const requests: { pages: number[]; images: number[]; bytes: number; ms: number }[] = [];
  let starts = 0;
  await page.route('**/api/**', async route => {
    const request = route.request();
    const body = request.postData();
    const received = performance.now();
    const response = await worker.fetch(new Request(request.url(), { method: request.method(), headers: request.headers(), body }), {
      QUIZ_GENERATION: 'true',
      AI: offline ? undefined : { async run(_model, { messages }) {
        starts++;
        const payload = JSON.parse(typeof messages[1].content === 'string' ? messages[1].content
          : messages[1].content.find(part => part.type === 'text')!.text);
        const output = payload.candidates
          ? { confirmed: payload.candidates.map(({ index }: { index: number }) => index),
            confirmedChoices: payload.candidates.filter(({ choice }: { choice?: unknown }) => choice)
              .map(({ index }: { index: number }) => index) }
          : { cards: redesignAnswerKey.filter(card => card.page === payload.page) };
        return { choices: [{ message: { content: JSON.stringify(output) } }],
          usage: { prompt_tokens: 30, completion_tokens: 12, neurons: 0.625 } };
      } },
    });
    if (body) {
      const { pages } = JSON.parse(body) as { pages: Page[] };
      requests.push({ pages: pages.map(input => input.page), images: pages.filter(input => input.image).map(input => input.page),
        bytes: Buffer.byteLength(body), ms: Math.round(performance.now() - received) });
      for (const input of pages) {
        for (const card of redesignAnswerKey.filter(card => card.page === input.page)) {
          if (card.evidence.kind === 'text') expect(normalizeQuote(input.text)).toContain(normalizeQuote(card.evidence.quote));
          else expect(input.image).toMatch(/^data:image\//u);
        }
      }
    }
    await route.fulfill({ status: response.status, json: await response.json() });
  });
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    const measurements: { ms: number; cards: number }[] = [];
    Object.defineProperty(window, 'reviewieBaselineSaves', { value: measurements });
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'reviewers') {
        this.transaction.addEventListener('complete', () => measurements.push({ ms: performance.now(), cards: value.cards.length }));
      }
      return original.call(this, value, key);
    };
  });
  await page.goto('/');
  const open = performance.now();
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixture);
  await page.getByLabel('Page range').check();
  const openMs = Math.round(performance.now() - open);
  await page.getByLabel('From page').fill(String(redesignRange[0]));
  await page.getByLabel('To page').fill(String(redesignRange.at(-1)));
  const button = page.getByRole('button', { name: 'Generate reviewer' });
  await button.evaluate(element => element.addEventListener('click', () => {
    Object.defineProperty(window, 'reviewieBaselineStart', { value: performance.now() });
  }, { once: true }));
  await button.click();
  if (offline) await expect(page.getByRole('button', { name: 'Retry failed pages' })).toBeVisible();
  else await expect(page.getByText('Selected page outcomes', { exact: true })).toBeVisible();
  const result = await page.evaluate(async () => {
    const modulePath = '/web/storage.ts';
    const storage = await import(modulePath) as { listReviewers(): Promise<Reviewer[]> };
    const [reviewer] = await storage.listReviewers();
    const start = Reflect.get(window, 'reviewieBaselineStart');
    const saves = Reflect.get(window, 'reviewieBaselineSaves') as { ms: number; cards: number }[];
    const first = saves.find(save => save.cards > 0);
    return { firstCommitMs: first ? Math.round(first.ms - start) : null,
      lastCommitMs: Math.round(saves.at(-1)!.ms - start), completionMs: Math.round(performance.now() - start),
      cards: reviewer.cards.map(({ concept }) => concept), choices: reviewer.cards.filter(card => card.choice).length,
      usage: reviewer.generationMetrics };
  });
  expect(result.cards).toHaveLength(offline ? 0 : redesignAnswerKey.length);
  expect(result.choices).toBe(offline ? 0 : 3);
  console.log(JSON.stringify({ offline, openMs, fixtureBytes: fixture.buffer.length, sha256: createHash('sha256')
    .update(fixture.buffer).digest('hex'), requests, starts, ...result }));
});
