import { expect, test } from '@playwright/test';
import worker from '../src/worker.ts';
import type { Page } from '../src/contracts.ts';
import { redesignAnswerKey } from './redesign-answer-key.ts';
import { redesignFixture } from './redesign-fixture.ts';

test('keeps local study through a quota denial and adds a new cited concept on explicit enrichment', async ({ page }) => {
  let deny = true;
  const posts: { pages?: Page[]; priorIdeas?: { concept: string }[]; rewriteCard?: unknown }[] = [];
  const preserved = redesignAnswerKey.find(card => card.concept === 'station seal')!;
  const fresh = redesignAnswerKey.find(card => card.concept === 'closure restriction')!;
  await page.route('**/api/**', async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { aiConfigured: true } });
    const body = request.postDataJSON() as (typeof posts)[number];
    posts.push(body);
    if (deny) return route.fulfill({ status: 503, json: { error: 'allowance_insufficient' } });
    const response = await worker.fetch(new Request(request.url(), { method: 'POST', headers: request.headers(), body: request.postData() }), {
      AI: { async run(_model, { messages }) {
        const raw = messages[1].content;
        const input = JSON.parse(typeof raw === 'string' ? raw : raw.find(part => part.type === 'text')!.text);
        let output: unknown;
        if (body.rewriteCard) output = input.explanation ? { confirmed: [] } : { explanation: 'It identifies the person who sorted the samples.' };
        else if (input.candidates) output = { confirmed: input.candidates.map(({ index }: { index: number }) => index) };
        else {
          const card = input.page === preserved.page ? preserved : input.page === fresh.page ? fresh : undefined;
          const quote = card?.evidence.kind === 'text' ? card.evidence.quote : '';
          const block = card && input.evidenceBlocks.find((item: { text: string }) => item.text.includes(quote));
          output = { cards: card ? [{ ...card, evidence: { kind: 'text', quote, blockId: block.id } }] : [] };
        }
        return { choices: [{ message: { content: JSON.stringify(output) } }] };
      } },
    });
    await route.fulfill({ status: response.status, json: await response.json() });
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(redesignFixture());
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('2');
  await page.getByLabel('To page').fill('4');
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  await page.getByRole('button', { name: 'Practice all' }).click();
  await expect(page.getByText('A tray that holds loose samples during sorting.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Open source' }).click();
  await page.getByRole('button', { name: 'Edit card' }).click();
  await page.getByRole('button', { name: 'Exclude card' }).click();
  await page.getByRole('button', { name: 'Enrich with AI' }).click();
  await expect(page.getByRole('button', { name: 'Retry failed pages' })).toBeVisible();
  await expect(page.getByText('2 trays', { exact: true })).toBeVisible();
  deny = false;
  await page.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect(page.getByText('Enrichment complete.', { exact: true })).toBeVisible();
  expect(posts.flatMap(post => post.pages ?? []).some(input => input.page === 4 && input.evidenceBlocks?.length)).toBe(true);
  expect(posts.flatMap(post => post.priorIdeas ?? []).some(card => card.concept === 'Station seal')).toBe(true);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Self-review' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
  await expect(page.getByText('Saving to this device…')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Explain more simply' }).click();
  await expect(page.getByText('The simpler version did not pass the source check.')).toBeVisible();
  await expect(page.getByText('A tray that holds loose samples during sorting.', { exact: true })).toBeVisible();
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Self-review' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
  }
  await expect(page.getByRole('heading', { name: fresh.question })).toBeVisible();
  await page.getByRole('button', { name: 'Open source' }).click();
  await expect(page.getByRole('img', { name: 'Physical page 4 of the source PDF' })).toBeVisible();
  await expect(page.getByRole('complementary').locator('blockquote')).toHaveText(fresh.explanation);
});
