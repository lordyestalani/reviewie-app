import { expect, test } from '@playwright/test';
import corpus from '../evaluation/corpus.json' with { type: 'json' };
import { authoredPdf, type SourceDocument } from '../evaluation/source.ts';
import { normalizeQuote, type Card } from '../src/contracts.ts';
import { generation, mockWorker } from './fixtures.ts';

test('keeps wrapped columns readable in an uploaded PDF and opens the cited page', async ({ page }) => {
  const computing = (corpus.documents as SourceDocument[]).find(document => document.id === 'computing')!;
  const quote = 'Cache: A small store of recently used data.';
  const card: Card = { page: 1, concept: 'Cache', question: 'What is a cache?',
    explanation: 'A small store of recently used data.', expectedIdeas: ['A small store of recently used data.'],
    evidence: { kind: 'text', quote } };
  const { calls } = await mockWorker(page, { generate: pages => generation(pages, [],
    pages.some(source => normalizeQuote(source.text).includes(quote)) ? [card] : []) });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles({
    name: 'Wrapped columns.pdf', mimeType: 'application/pdf', buffer: authoredPdf(computing.pages),
  });
  await page.getByRole('button', { name: 'Generate reviewer', exact: true }).click({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Practice all', exact: true }).click({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: card.question })).toBeVisible();
  expect(calls.generate).toHaveLength(1);
  expect(normalizeQuote(calls.generate[0][0].text)).toContain(quote);
  await page.getByRole('button', { name: 'Open source', exact: true }).click();
  await expect(page.getByAltText('Physical page 1 of the source PDF')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('complementary').locator('blockquote')).toHaveText(quote);
});
