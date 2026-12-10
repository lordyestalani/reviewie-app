import type { Page } from '@playwright/test';
import type { Reviewer } from '../web/study.ts';

export async function seedLearnerReviewers(page: Page, reviewers: Reviewer[], source?: Buffer) {
  await page.evaluate(async ({ reviewers, source }) => {
    const path = '/web/storage.ts';
    const { putReviewer } = await import(path) as typeof import('../web/storage.ts');
    for (const reviewer of reviewers) {
      if (source && reviewer.source.kind === 'pdf') reviewer.source.file = new Blob([new Uint8Array(source)], { type: 'application/pdf' });
      await putReviewer(reviewer, undefined);
    }
  }, { reviewers, source: source && [...source] });
}
