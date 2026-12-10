import { expect, test } from '@playwright/test';
import { fixtureCard, fixturePdf, fixtureText, generation, mockWorker } from './fixtures.ts';

test('reads selected and cited pages in a large mixed PDF without reading the entire file', async ({ page }) => {
  const handout = fixturePdf('Long mixed handout.pdf', false, 6 * 1024 * 1024);
  await mockWorker(page);
  await page.addInitScript(() => {
    const original = Blob.prototype.arrayBuffer;
    const sizes: number[] = [];
    Object.defineProperty(window, 'auditPdfReadSizes', { value: sizes });
    Blob.prototype.arrayBuffer = function () {
      sizes.push(this.size);
      return original.call(this);
    };
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(handout);
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('10');
  await page.getByLabel('To page').fill('10');
  await expect(page.getByRole('button', { name: 'Generate reviewer' })).toHaveAccessibleDescription(/full image of a selected page, including other visible content/i);
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await page.getByRole('button', { name: 'Start review' }).click();
  await expect(page.getByRole('img', { name: 'Physical page 10 of the source PDF' })).toBeVisible();
  const sizes = await page.evaluate(() => Reflect.get(window, 'auditPdfReadSizes') as number[]);
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThan(handout.buffer.byteLength);
});

test('opens selectable text and zooms a cited PDF page from the keyboard', async ({ page }) => {
  await mockWorker(page);
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf());
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await page.getByRole('button', { name: 'Start review' }).click();
  await page.getByRole('button', { name: 'Open source' }).click();
  const viewer = page.getByRole('region', { name: 'Scrollable source page' });
  const image = viewer.getByRole('img', { name: 'Physical page 8 of the source PDF' });
  await expect(image).toBeVisible();
  await page.getByText('Page text', { exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Source evidence' })
    .locator('.source-text')).toHaveText(fixtureText(8));
  const originalWidth = (await image.boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in' }).press('Enter');
  await expect.poll(async () => (await image.boundingBox())?.width).toBeGreaterThan(originalWidth);
  await viewer.focus();
  await viewer.press('ArrowRight');
  await expect.poll(() => viewer.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
});

test('sends long table rows and two-column prose in their respective reading order', async ({ page }) => {
  const table = [
    ['Equipment label and location', 'Open day equipment usage restriction'],
    ['Green locker beside entry stair', 'Borrow up to two tiles per visit.'],
    ['Orange cabinet in rear hallway', 'Available only after twelve noon.'],
    ['Blue cart next to reception desk', 'Close the latch before moving it.'],
  ] as const;
  const prose = [
    ['The pressure rises when the pump', 'Temperature stays low as the air'],
    ['pushes water into the chamber.', 'leaves the chamber through a slot.'],
    ['The valve opens at its set limit.', 'A technician records both readings.'],
    ['Water flows out into the drain.', 'The log is checked before closing.'],
  ] as const;
  const rowText = table.map(row => row.join(' '));
  const cards = table.slice(1).map(([label, restriction], index) => ({
    ...fixtureCard(8), concept: label, question: `What is the restriction for the ${label.toLowerCase()}?`,
    explanation: restriction, expectedIdeas: [restriction], evidence: { kind: 'text' as const, quote: rowText[index + 1] },
  }));
  const { calls } = await mockWorker(page, { generate(inputs) {
    expect(inputs.map(({ page, text, image }) => [page, text, Boolean(image)])).toEqual([
      [8, rowText.join('\n'), false],
      [9, [0, 1].flatMap(column => prose.map(row => row[column])).join('\n'), false],
    ]);
    return generation(inputs, [], cards);
  } });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(
    fixturePdf('Table and prose.pdf', false, 0, fixtureText, [], { 8: table, 9: prose }));
  await page.getByLabel('Page range').check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('9');
  await page.getByRole('button', { name: 'Generate reviewer' }).click();
  await page.getByRole('button', { name: 'Practice all' }).click();
  for (const [index, card] of cards.entries()) {
    await expect(page.getByRole('heading', { name: card.question })).toBeVisible();
    await page.getByRole('button', { name: 'Open source' }).click();
    const panel = page.getByRole('complementary', { name: 'Source evidence' });
    await expect(panel.getByRole('img', { name: 'Physical page 8 of the source PDF' })).toBeVisible();
    await expect(panel.getByRole('blockquote')).toHaveText(rowText[index + 1]);
    await page.getByRole('button', { name: 'Self-review' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
  }
  expect(calls.generate).toHaveLength(1);
});
