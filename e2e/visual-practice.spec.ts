import { expect, test } from '@playwright/test';
import { fixtureCard, fixturePdf, generation, mockWorker } from './fixtures.ts';
import { seedLearnerReviewers } from './learner-fixtures.ts';
import { sampleCards } from '../web/sample.ts';
import { makeReviewer, startRound } from '../web/study.ts';

test('offers an equivalent masked sample figure until the learner opens the full source', async ({ page }) => {
  await mockWorker(page, { available: false });
  const reviewer = startRound(makeReviewer('Visual practice', { kind: 'sample' }, [], [sampleCards[2]]), 'all');
  await page.goto('/');
  await seedLearnerReviewers(page, [reviewer]);
  await page.reload();
  await page.getByRole('button', { name: /^Visual practice/ }).click();
  await page.getByRole('button', { name: 'Recall', exact: true }).press('Enter');
  const diagram = page.getByRole('img', { name: /unlabeled circle/ });
  await expect(diagram).toBeVisible();
  await expect(diagram).not.toHaveAccessibleName(/adult butterfly/i);
  await expect(page.getByText(sampleCards[2].expectedIdeas[0], { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open source', exact: true }).press('Enter');
  await expect(page.getByRole('img', { name: /adult butterfly/i })).toBeVisible();
});

test('offers answer-revealing self-review explicitly for a visual uploaded question', async ({ page }) => {
  const card = { ...fixtureCard(8), expectedIdeas: ['Heat opens the vent.'],
    evidence: { kind: 'diagram' as const, description: 'Diagram of a vent.' } };
  await mockWorker(page, { generate: pages => generation(pages, [], [card]) });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Visual fixture.pdf', false, 0, undefined, [8]));
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Recall', exact: true }).press('Enter');
  await expect(page.getByText(/Choose Self-review to study the expected ideas/)).toBeVisible();
  await expect(page.getByText(card.expectedIdeas[0], { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Self-review', exact: true }).press('Enter');
  await expect(page.getByText(card.expectedIdeas[0], { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create quiz', exact: true }).click();
  await expect(page.getByText(/0 quiz questions available/)).toBeVisible();
});
