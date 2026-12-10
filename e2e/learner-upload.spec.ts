import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { redesignFixture, visionRoutingFixture } from './redesign-fixture.ts';

for (const [label, physicalPage, file, cards] of [
  ['glossary', 2, redesignFixture(), true],
  ['prose', 3, visionRoutingFixture(), false],
  ['diagram-only', 7, visionRoutingFixture(), false],
] as const) {
  test('prepares a selected ' + label + ' page offline without submitting source data', async ({ page }) => {
    const { calls } = await mockWorker(page, { available: false });
    await page.goto('/');
    await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(file);
    await page.getByRole('radio', { name: 'Page range' }).check();
    await page.getByLabel('From page').fill(String(physicalPage));
    await page.getByLabel('To page').fill(String(physicalPage));
    await expect(page.getByRole('button', { name: 'Generate reviewer' })).toHaveAccessibleDescription(/full image/);
    await page.getByLabel('To page').press('Enter');
    await expect(page.getByText('Local preparation complete.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enrich with AI' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Enrich with AI' })).toHaveAccessibleDescription(/full-page images/);
    expect(calls.generate).toEqual([]);
    expect(calls.fallback).toEqual([]);
    if (cards) await expect(page.getByRole('button', { name: 'Practice all' })).toBeEnabled();
    else await expect(page.getByText(/Local preparation found no supported questions/)).toBeVisible();
  });
}
