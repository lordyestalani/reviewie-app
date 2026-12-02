import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { redesignFixture } from './redesign-fixture.ts';

test('starts with ready questions after quota denial and expands the pool only on request', async ({ page }) => {
  let denied = true;
  const { calls } = await mockWorker(page, { fallback(cards) {
    if (denied) return { status: 503, body: { error: 'allowance_insufficient' } };
    const index = cards.findIndex(card => card.concept === 'Drift tray');
    return { body: { choices: [{ index, choice: { stem: 'What is a drift tray for?', correctId: 'hold', options: [
      { id: 'hold', label: 'Holding loose samples during sorting' },
      { id: 'identify', label: 'Identifying the packing station' },
      { id: 'limit', label: 'Limiting the number of borrowed trays' },
    ] } }], proposedChoices: 1 } };
  } });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(redesignFixture());
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('2');
  await page.getByLabel('To page').fill('3');
  await page.getByRole('button', { name: 'Prepare on this device' }).click();
  await expect(page.getByText('Local preparation complete.')).toBeVisible();
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await expect(page.getByRole('button', { name: 'Generate more questions' })).toHaveCount(0);
  await page.getByLabel('Number of questions').fill('5');
  await expect(page.getByText('3 questions ready now.', { exact: true })).toBeVisible();
  expect(calls.fallback).toHaveLength(0);
  await page.getByRole('button', { name: 'Generate more questions' }).click();
  await expect(page.getByText(/remaining demo AI allowance was too small/u)).toBeVisible();
  expect(calls.fallback).toHaveLength(1);
  expect(calls.fallback[0]).toHaveLength(2);
  await page.getByRole('radio', { name: 'Mock exam' }).check();
  await page.getByRole('button', { name: 'Start with 3' }).click();
  for (let i = 0; i < 3; i++) {
    const heading = await page.getByRole('heading', { name: /Tray capacity listed for/u }).textContent();
    const key = heading?.includes('Green') ? '2 trays' : heading?.includes('Orange') ? '4 trays' : '6 trays';
    await page.getByRole('radio', { name: key }).check();
    if (i < 2) await page.getByRole('button', { name: 'Next question' }).click();
  }
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm submission' }).click();
  await expect(page.getByRole('heading', { name: '3 / 3 correct' })).toBeVisible();
  await expect(page.getByText('Quiz progress saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '3 / 3 correct' })).toBeVisible();
  expect(calls.fallback).toHaveLength(1);
  await page.getByRole('button', { name: 'Return to study' }).click();
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await page.getByLabel('Number of questions').fill('5');
  denied = false;
  await page.getByRole('button', { name: 'Generate more questions' }).click();
  await expect(page.getByText('4 quiz questions available from 5 study cards.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start with 4' })).toBeVisible();
  expect(calls.fallback).toHaveLength(2);
  expect(calls.generate).toHaveLength(0);
  expect(calls.feedback).toHaveLength(0);
});
