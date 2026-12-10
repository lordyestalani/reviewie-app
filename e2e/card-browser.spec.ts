import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { seedLearnerReviewers } from './learner-fixtures.ts';
import { redesignFixture } from './redesign-fixture.ts';
import { makeReviewer, editCard, excludeCard, startRound, rateCard } from '../web/study.ts';
import { sampleCards } from '../web/sample.ts';

test('combines card filters and restores the matching row after a physical citation', async ({ page }) => {
  await mockWorker(page, { available: false });
  const source = { kind: 'pdf' as const, pageCount: 8 };
  let reviewer = makeReviewer('Card browser fixture', source, [2, 3], [
    { ...sampleCards[0], page: 2, concept: 'Fixture topic', question: 'Target question?' },
    { ...sampleCards[1], page: 3, concept: 'Other topic' },
  ]);
  const id = reviewer.cards[0].id;
  reviewer.cards[0].provenance = 'local-template';
  reviewer = editCard(reviewer, id, { ...reviewer.cards[0], question: 'Edited target question?' });
  reviewer = startRound(reviewer, 'all');
  reviewer = rateCard(reviewer, id, 1, 'missed');
  reviewer = excludeCard(reviewer, reviewer.cards[1].id);
  await page.goto('/');
  await seedLearnerReviewers(page, [reviewer], redesignFixture().buffer);
  await page.reload();
  await page.getByRole('button', { name: /^Card browser fixture/ }).click();
  await page.getByText('Browse cards', { exact: true }).click();

  const browser = page.getByRole('region', { name: 'Card browser' });
  await browser.getByLabel('Search cards').fill('TARGET');
  await browser.getByLabel('Physical page').selectOption('2');
  await browser.getByLabel('Topic').selectOption('Fixture topic');
  await browser.getByLabel('Evidence type').selectOption(reviewer.cards[0].evidence.kind);
  await browser.getByLabel('Card origin').selectOption('local-template');
  await browser.getByLabel('Edited only').check();
  await browser.getByLabel('Needs practice').check();
  await expect(browser.getByRole('status')).toHaveText('1 matching card');
  const sourceButton = browser.getByRole('button', { name: 'Open source for Edited target question?' });
  await sourceButton.click();
  await expect(page.getByRole('dialog', { name: 'Reviewer source' })).toContainText('Source page 2');
  await page.keyboard.press('Escape');
  await expect(sourceButton).toBeFocused();
  await expect(browser.getByLabel('Search cards')).toHaveValue('TARGET');

  await browser.getByLabel('Availability').selectOption('excluded');
  await expect(browser.getByRole('status')).toHaveText('No cards match these filters.');
  await browser.getByLabel('Search cards').clear();
  await browser.getByLabel('Physical page').selectOption('3');
  await browser.getByLabel('Topic').selectOption('');
  await browser.getByLabel('Evidence type').selectOption('');
  await browser.getByLabel('Card origin').selectOption('');
  await browser.getByLabel('Edited only').uncheck();
  await browser.getByLabel('Needs practice').uncheck();
  await expect(browser.getByRole('status')).toHaveText('1 matching card');
  await expect(browser.getByRole('listitem')).toContainText('Excluded');
});

test('filtered practice survives reload and restores an unrelated regular draft', async ({ page }) => {
  await mockWorker(page, { available: false });
  const reviewer = startRound(makeReviewer('Filtered practice fixture', { kind: 'sample' }, [1], sampleCards.slice(0, 3)), 'all');
  const [regular, scoped, excluded] = reviewer.cards;
  await page.goto('/');
  await seedLearnerReviewers(page, [excludeCard(reviewer, excluded.id)]);
  await page.reload();
  await page.getByRole('button', { name: /^Filtered practice fixture/ }).click();
  await expect(page.locator('#question-title')).toHaveText(regular.question);
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill('Save this regular draft');
  await page.getByText('Browse cards', { exact: true }).click();
  const browser = page.getByRole('region', { name: 'Card browser' });
  await browser.getByLabel('Availability').selectOption('excluded');
  await expect(browser.getByRole('button', { name: 'Practice matching cards' })).toBeDisabled();
  await browser.getByLabel('Availability').selectOption('all');
  await browser.getByLabel('Search cards').fill(scoped.question);
  await browser.getByRole('button', { name: 'Practice matching cards' }).click();
  await expect(page.locator('#question-title')).toHaveText(scoped.question);
  await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('#question-title')).toHaveText(scoped.question);
  await page.getByRole('button', { name: 'Return to regular practice' }).click();
  await expect(page.locator('#question-title')).toHaveText(regular.question);
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await expect(page.getByLabel('Answer', { exact: true })).toHaveValue('Save this regular draft');
});
