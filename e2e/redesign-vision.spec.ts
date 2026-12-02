import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import worker from '../src/worker.ts';
import type { Card, Page } from '../src/contracts.ts';
import { visionRoutingFixture } from './redesign-fixture.ts';

test('sends only confident repeated ornaments as text and retains full figures', async ({ page }) => {
  const requests: { pages: number[]; images: number[]; bytes: number; startMs: number }[] = [];
  let started = 0;
  let providerStarts = 0;
  const renders = new Map<number, string>();
  await page.route('**/api/**', async route => {
    const request = route.request();
    const payload = request.postDataJSON() as { pages: Page[] } | null;
    for (const input of payload?.pages ?? []) {
      if (!input.image) continue;
      const first = renders.get(input.page);
      if (first) expect(input.image).toBe(first);
      else renders.set(input.page, input.image);
    }
    if (payload) requests.push({ pages: payload.pages.map(input => input.page),
      images: payload.pages.filter(input => input.image).map(input => input.page),
      bytes: request.postDataBuffer()!.length, startMs: Math.round(performance.now() - started) });
    const response = await worker.fetch(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }), {
      AI: { async run(_model, { messages }) {
        providerStarts++;
        const raw = messages[1].content;
        const input = JSON.parse(typeof raw === 'string' ? raw : raw.find(part => part.type === 'text')!.text);
        const source = payload?.pages.find(item => item.page === input.page);
        let output: unknown;
        if (input.candidates) output = { confirmed: [0] };
        else if (source) {
          const quote = source.text;
          const blockId = source.evidenceBlocks?.[0].id;
          const card: Card = { page: source.page, concept: `Activity ${source.page}`, question: `What is shown on sheet ${source.page}?`,
            explanation: quote || 'The arrow points to the right box.', expectedIdeas: [quote || 'Right box'],
            evidence: quote ? { kind: 'text', quote, ...(blockId ? { blockId } : {}) } : { kind: 'arrow', from: 'Left box', to: 'Right box' } };
          output = { cards: [card] };
        }
        return { choices: [{ message: { content: JSON.stringify(output) } }] };
      } },
    });
    await route.fulfill({ status: response.status, json: await response.json() });
  });
  await page.goto('/');
  const upload = page.getByLabel('Upload a PDF', { exact: true });
  await upload.setInputFiles(visionRoutingFixture());
  await expect(page.getByRole('button', { name: 'Generate reviewer' })).toBeVisible();
  started = performance.now();
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await expect(page.getByText('8 cards · 8 selected pages')).toBeVisible();
  const original = requests.splice(0);
  const originalStarts = providerStarts;
  expect(original.flatMap(request => request.images)).toEqual([1, 2, 4, 5, 6, 7, 8]);
  await page.getByRole('button', { name: 'Reviewie', exact: true }).click();
  await upload.setInputFiles(visionRoutingFixture());
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  started = performance.now();
  await page.getByRole('button', { name: 'Enrich with AI' }).click();
  await expect(page.getByText('Enrichment complete.')).toBeVisible();
  await expect(page.getByText('8 cards · 8 selected pages')).toBeVisible();
  expect(requests.map(request => request.pages)).toEqual([[1, 2, 3], [4], [5], [6], [7], [8]]);
  expect(requests.flatMap(request => request.images)).toEqual([4, 5, 6, 7, 8]);
  expect(originalStarts).toBe(16);
  expect(providerStarts - originalStarts).toBe(16);
  const bytes = (entries: typeof requests) => entries.reduce((total, entry) => total + entry.bytes, 0);
  expect(bytes(requests)).toBeLessThan(bytes(original));
  const detectionMs = await page.evaluate(async bytes => {
    const modulePath = '/web/pdf.ts';
    const { openPdf } = await import(modulePath) as typeof import('../web/pdf.ts');
    const pdf = await openPdf(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), false);
    try {
      const start = performance.now();
      await pdf.repeatedOrnaments([1, 2, 3, 4, 5, 6, 7, 8], new AbortController().signal);
      return Math.round(performance.now() - start);
    } finally {
      await pdf.close();
    }
  }, [...visionRoutingFixture().buffer]);
  console.log(JSON.stringify({ original, candidate: requests, originalBytes: bytes(original), candidateBytes: bytes(requests), originalStarts,
    candidateStarts: providerStarts - originalStarts, detectionMs }));
});

test('compares an arrow-bounds crop with the full captioned page', async ({ page }, testInfo) => {
  await page.goto('/');
  const renders = await page.evaluate(async bytes => {
    const modulePath = '/web/pdf.ts';
    const { openPdf } = await import(modulePath) as typeof import('../web/pdf.ts');
    const pdf = await openPdf(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), false);
    try {
      const source = await pdf.readPage(6);
      const image = await createImageBitmap(await (await fetch(source.image!)).blob());
      const canvas = document.createElement('canvas');
      const x = Math.round(image.width * 80 / 612);
      const y = Math.round(image.height * (792 - 480) / 792);
      canvas.width = Math.round(image.width * 175 / 612);
      canvas.height = Math.round(image.height * 170 / 792);
      canvas.getContext('2d')!.drawImage(image, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      image.close();
      return [source.image!, canvas.toDataURL('image/png')];
    } finally {
      await pdf.close();
    }
  }, [...visionRoutingFixture(true).buffer]);
  const [full, crop] = renders.map(render => Buffer.from(render.split(',')[1], 'base64'));
  await writeFile(testInfo.outputPath('annotated-full.png'), full);
  await writeFile(testInfo.outputPath('arrow-crop.png'), crop);
  expect(crop.length).toBeLessThan(full.length);
  console.log(`Crop experiment full ${full.length} bytes, crop ${crop.length} bytes`);
});
