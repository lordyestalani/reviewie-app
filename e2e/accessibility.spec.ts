import { expect, test } from '@playwright/test';
import { mockWorker, sampleTitle } from './fixtures.ts';

test('keyboard users can enter study and cancel a named delete dialog without losing focus', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  const sample = page.getByRole('button', { name: /Try a sample/ });
  await sample.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: sampleTitle })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Review progress saved.' })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Delete ' + sampleTitle });
  await remove.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Delete reviewer' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(page.getByRole('heading', { name: sampleTitle })).toBeVisible();
});
