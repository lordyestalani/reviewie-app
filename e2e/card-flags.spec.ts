import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { sampleCards } from '../web/sample.ts';

test('filters and removes a flagged question across reload without sending its flag', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Try a sample/ }).click();
  const question = sampleCards[0].question;
  const open = () => page.getByText('Browse cards', { exact: true }).click();
  const browser = page.getByRole('region', { name: 'Card browser' });
  const flag = browser.getByLabel('Flag for ' + question, { exact: true });
  await open();
  for (const label of ['Incorrect', 'Ambiguous', 'Too easy', 'Incomplete', 'Duplicate', 'Poorly worded']) {
    await expect(flag.getByRole('option', { name: label, exact: true })).toHaveCount(1);
  }
  await flag.selectOption('ambiguous');
  await browser.getByLabel('Flag filter', { exact: true }).selectOption('ambiguous');
  await expect(browser.getByRole('status')).toHaveText('1 matching card');
  expect(calls.generate).toHaveLength(0);
  expect(calls.fallback).toHaveLength(0);
  expect(calls.feedback).toHaveLength(0);
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await open();
  await browser.getByLabel('Flag filter', { exact: true }).selectOption('any');
  await expect(flag).toHaveValue('ambiguous');

  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill('A caterpillar');
  await page.getByRole('button', { name: 'Get feedback' }).click();
  await expect.poll(() => calls.feedback.length).toBe(1);
  expect(calls.feedback[0].card?.question).toBe(question);
  expect(calls.feedback[0].card).not.toHaveProperty('flag');

  await flag.selectOption('');
  await expect(browser.getByRole('status')).toHaveText('No cards match these filters.');
  expect(calls.feedback).toHaveLength(1);
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await open();
  await expect(flag).toHaveValue('');
});
