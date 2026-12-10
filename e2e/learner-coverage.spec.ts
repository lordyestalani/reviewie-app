import { expect, test } from '@playwright/test';
import { makeReviewer } from '../web/study.ts';
import { fixtureCard, fixturePdf, mockWorker } from './fixtures.ts';
import { seedLearnerReviewers } from './learner-fixtures.ts';

test('shows mixed physical outcomes after reload and retries only unfinished pages', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  const reviewer = makeReviewer('Mixed outcomes', { kind: 'pdf', pageCount: 40 }, [8, 9, 10, 11, 12, 13], [fixtureCard(8)]);
  reviewer.pageStates = {
    8: { status: 'complete', outcome: { added: 2, duplicates: 0 } },
    9: { status: 'complete', outcome: { added: 0, duplicates: 1 } },
    10: { status: 'complete', outcome: { added: 0, duplicates: 0 } },
    11: { status: 'failed', reason: 'Simulated failure.' },
    12: { status: 'pending' },
    13: { status: 'complete' },
  };
  reviewer.localPages = { 8: { count: 1 } };
  reviewer.enrichmentStarted = true;
  await seedLearnerReviewers(page, [reviewer], fixturePdf().buffer);
  await page.reload();
  await page.getByRole('button', { name: /^Mixed outcomes/ }).click();
  await page.reload();
  await page.getByText('Selected page outcomes', { exact: true }).click();
  const outcomes = page.getByRole('list', { name: 'Selected page outcomes' });
  for (const text of [/Page 8.*2 cards added.*1 active saved card/, /Page 9.*Already covered/,
    /Page 10.*No viable proposal/, /Page 11.*Failed/, /Page 12.*Not submitted/, /Page 13.*Page outcome was not recorded/]) {
    await expect(outcomes.getByText(text)).toBeVisible();
  }
  await expect(outcomes).toContainText('Enrichment');
  await outcomes.getByRole('button', { name: 'View physical page 12' }).click();
  await expect(page.getByAltText('Physical page 12 of the source PDF')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Retry failed pages' }).click();
  await expect.poll(() => calls.generate.flat().map(source => source.page)).toEqual([11, 12]);
});
