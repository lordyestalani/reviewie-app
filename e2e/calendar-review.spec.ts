import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { seedLearnerReviewers } from './learner-fixtures.ts';
import { sampleCards } from '../web/sample.ts';
import { makeReviewer, startRound } from '../web/study.ts';

test.use({ timezoneId: 'Asia/Manila' });

test('an understood card returns the next local day and the saved due round survives a clock change', async ({ page }) => {
  await mockWorker(page, { available: false });
  const before = new Date('2026-06-01T23:59:00+08:00');
  await page.clock.setFixedTime(before);
  await page.goto('/');
  const reviewer = startRound(makeReviewer('Calendar practice', { kind: 'sample' }, [], sampleCards.slice(0, 1)), 'all');
  await seedLearnerReviewers(page, [reviewer]);
  await page.reload();
  await page.getByRole('button', { name: /^Calendar practice/ }).click();
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  const due = page.getByRole('button', { name: 'Review due cards' });
  await expect(due).toBeDisabled();
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-06-02T00:01:00+08:00'));
  await page.reload();
  await expect(page.getByText('1 due · 0 unseen')).toBeVisible();
  await due.click();
  await expect(page.locator('#question-title')).toHaveText(sampleCards[0].question);
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(before);
  await page.reload();
  await expect(page.locator('#question-title')).toHaveText(sampleCards[0].question);
});
