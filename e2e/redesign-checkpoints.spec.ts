import { expect, test } from '@playwright/test';
import worker from '../src/worker.ts';
import { denseCheckpointFixture } from './redesign-fixture.ts';
import { generation, mockWorker } from './fixtures.ts';

test('reload retries only verification for an unfinished section and fences a stale tab', async ({ page }) => {
  test.setTimeout(75_000);
  const starts: string[] = [];
  let failVerification = true;
  await page.context().route('**/api/**', async route => {
      const request = route.request();
      const response = await worker.fetch(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }), {
        AI: { async run(_model, { messages }) {
          const raw = messages[1].content;
          const input = JSON.parse(typeof raw === 'string' ? raw : raw.find(part => part.type === 'text')!.text);
          const last = (input.pageText ?? input.text).includes('The last marker is Silver.');
          const answer = last ? 'The last marker is Silver.' : 'The first marker is Indigo.';
          const question = last ? 'What is the last marker?' : 'What is the first marker?';
          starts.push(`${last ? 'last' : 'first'} ${input.candidates ? 'verify' : 'propose'}`);
          const output = input.candidates ? last && failVerification ? {} : { confirmed: [0] }
            : { cards: [{ page: 1, question, explanation: answer, concept: answer, expectedIdeas: [answer], evidence: { kind: 'text', quote: answer } }] };
          return { choices: [{ message: { content: JSON.stringify(output) } }] };
        } },
      });
      await route.fulfill({ status: response.status, json: await response.json() });
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(denseCheckpointFixture());
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await expect(page.getByRole('button', { name: 'Retry failed pages' })).toBeVisible();
  expect(starts).toEqual(['first propose', 'first verify', 'last propose', 'last verify']);
  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Open source' }).click();
  await page.getByRole('button', { name: 'Edit card' }).click();
  await page.getByLabel('Explanation').fill('My reminder for the first marker is Indigo.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saving to this device…')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('My reminder for the first marker is Indigo.')).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'reviewers') throw new DOMException('Synthetic write failure.', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await page.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect(page.getByText(/Earlier progress was saved/u)).toBeVisible();
  expect(starts).toHaveLength(4);
  await page.reload();
  const stale = await page.context().newPage();
  await stale.goto('/');
  await expect(stale.getByRole('button', { name: 'Retry failed pages' })).toBeVisible();
  failVerification = false;
  await page.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect(page.getByRole('button', { name: 'Retry failed pages' })).toHaveCount(0);
  await expect(page.getByText('2 cards · 1 selected pages')).toBeVisible();
  expect(starts).toEqual(['first propose', 'first verify', 'last propose', 'last verify', 'last verify']);
  await stale.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect(stale.getByText(/This reviewer changed in another tab/u)).toBeVisible();
  expect(starts).toHaveLength(5);
  await stale.close();
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('heading', { name: 'What is the last marker?' })).toBeVisible();
  await page.getByRole('button', { name: 'Open source' }).click();
  await expect(page.getByRole('img', { name: 'Physical page 1 of the source PDF' })).toBeVisible();
  await expect(page.getByRole('complementary').locator('blockquote')).toHaveText('The last marker is Silver.');
});

test('does not send a later section if the previous result fails to commit', async ({ page }) => {
  const { calls } = await mockWorker(page, { generate(inputs) {
    const quote = 'The first marker is Indigo.';
    return generation(inputs, [], [{ page: 1, question: 'What is the first marker?', explanation: quote,
      concept: quote, expectedIdeas: [quote], evidence: { kind: 'text', quote } }]);
  } });
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'reviewers' && value.cards.length) throw new DOMException('Synthetic write failure.', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(denseCheckpointFixture());
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await expect(page.getByText(/Earlier progress was saved/u)).toBeVisible();
  expect(calls.generate).toHaveLength(1);
  expect(calls.generate[0][0].text).not.toContain('The last marker is Silver.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No cards to review yet' })).toBeVisible();
  await expect(page.getByText(/This request may have been sent/u)).toBeVisible();
  expect(calls.generate).toHaveLength(1);
});
