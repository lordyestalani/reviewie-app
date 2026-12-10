import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { mockWorker } from './fixtures.ts';
import { seedLearnerReviewers } from './learner-fixtures.ts';
import { sampleCards } from '../web/sample.ts';
import { makeReviewer, startRound } from '../web/study.ts';

test('reconciles recall, opens the correction source, and removes saved and new typed answers', async ({ page }) => {
  const prior = 'Previous learner answer xyz';
  const typed = 'Unsaved learner answer xyz';
  const correction = 'The answer should mention a caterpillar.';
  const { calls } = await mockWorker(page, { feedback: () => ({
    body: { feedback: { rating: 'partial', gotRight: 'You named the egg.', correction } },
  }) });
  const reviewer = startRound(makeReviewer('Notebook fixture', { kind: 'sample' }, [], sampleCards.slice(0, 1)), 'all');
  const saved = () => page.evaluate(async id => {
    const path = '/web/storage.ts';
    const { readReviewer } = await import(path) as typeof import('../web/storage.ts');
    return readReviewer(id);
  }, reviewer.id);
  await page.goto('/');
  await seedLearnerReviewers(page, [reviewer]);
  await page.reload();
  await page.getByRole('button', { name: /^Notebook fixture/ }).click();
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill(prior);
  await page.getByRole('button', { name: 'Get feedback' }).click();
  await expect(page.getByRole('region', { name: sampleCards[0].question }).getByText(correction, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open source', exact: true }).click();
  await page.getByRole('button', { name: 'Mark as understood' }).click();
  await page.getByRole('button', { name: 'Next card' }).click();

  await page.getByText('Study progress and mistakes', { exact: true }).click();
  const notebook = page.getByRole('region', { name: 'Study progress and mistakes' });
  await expect(notebook).toContainText('1 understood · 0 need practice · 0 unseen');
  await notebook.getByText(sampleCards[0].question, { exact: true }).click();
  await expect(notebook).toContainText('Almost · AI judgment');
  await expect(notebook).toContainText('Got it · Learner override');
  await expect(notebook.getByText(correction, { exact: true })).toBeVisible();
  await notebook.getByRole('button', { name: 'Open source page 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Reviewer source' })).toContainText('Source page 1');
  await page.keyboard.press('Escape');
  await expect.poll(async () => JSON.stringify(await saved())).toContain(prior);

  const keep = notebook.getByLabel('Save typed answers on this device');
  await expect(keep).toHaveAccessibleDescription(/already made stay on disk/);
  await keep.uncheck();
  await expect.poll(async () => (await saved())?.keepTypedAnswers).toBe(false);
  expect(JSON.stringify(await saved())).not.toContain(prior);
  expect(JSON.stringify(await saved())).not.toContain(correction);

  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill(typed);
  expect(calls.feedback).toHaveLength(1);
  expect(JSON.stringify(await saved())).not.toContain(typed);
  await page.getByRole('button', { name: 'Self-review' }).click();
  await page.getByRole('button', { name: 'Missed it' }).click();
  await expect(notebook).toContainText('0 understood · 1 need practice · 0 unseen');
  await expect(notebook).toContainText('Missed it · Self-rating');
  await expect.poll(async () => (await saved())?.history.length).toBe(3);
  expect(JSON.stringify(await saved())).not.toContain(typed);
  await page.getByRole('button', { name: 'Practice all' }).click();
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await page.getByLabel('Answer', { exact: true }).fill(typed);
  await page.getByRole('button', { name: 'Get feedback' }).click();
  await expect.poll(async () => (await saved())?.history.length).toBe(4);
  expect(calls.feedback).toHaveLength(2);
  expect(JSON.stringify(await saved())).not.toContain(typed);
  expect(JSON.stringify(await saved())).not.toContain(correction);
  await page.getByRole('button', { name: 'Next card' }).click();
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const bytes = await readFile((await (await download).path())!, 'utf8');
  for (const secret of [prior, typed, correction]) expect(bytes).not.toContain(secret);

  await page.reload();
  await page.getByText('Study progress and mistakes', { exact: true }).click();
  await expect(keep).not.toBeChecked();
  await expect(notebook).toContainText('0 understood · 1 need practice · 0 unseen');
});

test('lists submitted quiz misses and blanks separately without changing their score', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  await page.getByRole('button', { name: /Try a sample/ }).click();
  await page.getByRole('button', { name: 'Create quiz', exact: true }).click();
  await page.getByRole('radio', { name: 'Mock exam' }).check();
  await page.getByLabel('Number of questions').fill('2');
  await page.getByRole('button', { name: 'Start quiz' }).click();
  const stem = await page.getByTestId('quiz-stem').textContent();
  const item = sampleCards.find(card => card.choice?.stem === stem)?.choice;
  const wrong = item?.options.find(option => option.id !== item.correctId);
  await page.getByRole('radio', { name: wrong!.label }).check();
  await page.getByRole('button', { name: 'Submit exam' }).click();
  await page.getByRole('button', { name: 'Confirm submission' }).click();
  await page.getByRole('button', { name: 'Return to study' }).click();

  await page.getByText('Study progress and mistakes', { exact: true }).click();
  const notebook = page.getByRole('region', { name: 'Study progress and mistakes' });
  await expect(notebook).toContainText('0 correct · 1 incorrect');
  await expect(notebook).toContainText('1 unanswered on current questions');
  await notebook.getByText(/^Incorrect ·/).click();
  await expect(notebook.getByText('Your choice · ' + wrong!.label)).toBeVisible();
  await notebook.getByText(/^Unanswered ·/).click();
  await expect(notebook.getByText(/^Correct option ·/)).toHaveCount(2);
  await page.getByRole('button', { name: 'View quiz results' }).click();
  await expect(page.getByRole('heading', { name: '0 / 2 correct' })).toBeVisible();
});
