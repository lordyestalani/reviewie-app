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

test('supports sample study by touch at a narrow width and keeps the primary action legible', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 760 }, hasTouch: true });
  try {
    await mockWorker(page, { available: false });
    await page.goto('/');
    await page.getByRole('button', { name: /Try a sample/ }).tap();
    const recall = page.getByRole('button', { name: 'Recall', exact: true });
    await expect(recall).toBeVisible();
    const contrast = await recall.evaluate(element => {
      function luminance(rgb: string) {
        const channels = rgb.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
        if (channels.length !== 3) throw new Error('Expected an opaque RGB color');
        const linear = channels.map(channel => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      }
      const style = getComputedStyle(element);
      const [dark, light] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
      return (light + 0.05) / (dark + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await recall.tap();
    await expect(page.getByRole('textbox', { name: 'Answer' })).toBeVisible();
    await page.getByRole('button', { name: 'Self-review', exact: true }).tap();
    await page.getByRole('button', { name: 'Got it', exact: true }).tap();
    await expect(page.getByText('Review progress saved.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await page.close();
  }
});
