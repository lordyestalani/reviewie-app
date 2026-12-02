import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixtureCard, fixturePdf, fixtureText, generation, mockWorker } from './fixtures.ts';
import { sampleCards } from '../web/sample.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const options = (page: Page) => page.getByRole('group', { name: 'Answer choices' });
const documentBounds = (target: Locator) => target.evaluate(element => {
  const box = element.getBoundingClientRect();
  return { top: Math.round(box.top + scrollY), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) };
});

async function setup(page: Page, length: number, exam = false) {
  await button(page, 'Create quiz').click();
  if (exam) await page.getByRole('radio', { name: 'Mock exam' }).check();
  await page.getByLabel('Number of questions').fill(String(length));
  await button(page, 'Start quiz').click();
}

async function tabTo(page: Page, locator: Locator) {
  for (let step = 0; step < 24; step++) {
    if (await locator.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(locator).toBeFocused();
}

for (const { width, zoom } of [{ width: 1280, zoom: 1 }, { width: 360, zoom: 1 }, { width: 640, zoom: 2 }]) {
  test(`keeps the quiz aligned at ${width}px and ${zoom * 100}% scale`, async ({ page }) => {
    const stems = [
      'Which number?',
      'Which specimen number appears in the original archive inventory?',
      'A learner is checking an inventory entry and must match it against the original source before recording a specimen number. '.repeat(3)
        + 'Which specimen number should the learner record?',
    ];
    const longOption = 'Use the specimen number printed beside the inventory entry in the original archive record.';
    await mockWorker(page, { generate(pages) {
      return generation(pages, [], pages.map(({ page: number }) => ({
        ...fixtureCard(number), choice: { stem: stems[number - 1], correctId: 'a', options: [
          { id: 'a', label: number === 3 ? longOption : 'Specimen A' },
          { id: 'b', label: 'Specimen B' }, { id: 'c', label: 'Specimen C' },
          ...(number === 2 ? [{ id: 'd', label: 'Specimen D' }] : []),
        ] },
      })));
    } });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => { Math.random = () => 0.999; });
    await page.goto('/');
    if (zoom === 2) await page.locator('html').evaluate(root => { root.style.zoom = '2'; });
    await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf());
    await page.getByRole('radio', { name: 'Page range' }).check();
    await page.getByLabel('From page').fill('1');
    await page.getByLabel('To page').fill('3');
    await button(page, 'Generate reviewer').click();
    await setup(page, 3, true);
    const stem = page.getByTestId('quiz-stem');
    const submit = button(page, 'Submit exam');
    const positions = async () => ({
      card: await documentBounds(page.locator('.study-card')),
      stem: await documentBounds(stem),
      choices: await documentBounds(options(page)),
      action: await documentBounds(submit),
    });
    await expect(stem).toHaveText(stems[0]);
    const short = await positions();
    await button(page, 'Next question').click();
    await expect(stem).toHaveText(stems[1]);
    const typical = await positions();
    expect(typical.card).toMatchObject({ top: short.card.top, left: short.card.left, width: short.card.width });
    expect(typical.stem).toMatchObject({ top: short.stem.top, left: short.stem.left });
    expect(typical.choices.top).toBe(short.choices.top);
    expect(typical.action).toMatchObject({ top: short.action.top, left: short.action.left });
    await button(page, 'Next question').click();
    await expect(stem).toHaveText(stems[2]);
    const exceptional = await positions();
    expect(exceptional.card.top).toBe(short.card.top);
    expect(exceptional.action.top).toBeGreaterThan(short.action.top);
    for (const option of await options(page).getByRole('radio').all()) {
      await option.scrollIntoViewIfNeeded();
      await expect(option).toBeInViewport();
    }
    await options(page).getByRole('radio', { name: longOption, exact: true }).check();
    await expect(options(page).getByText(longOption, { exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => ({
      viewport: innerWidth, content: document.documentElement.scrollWidth,
      overflowing: [...document.querySelectorAll('header *, main *')].filter(node => node.getBoundingClientRect().right > innerWidth)
        .map(node => node.className).slice(0, 8),
    }));
    expect(overflow.content, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport);
    await submit.click();
    await expect(page.getByRole('dialog', { name: 'Submit exam' }).getByRole('button', { name: 'Confirm submission' })).toBeInViewport();
  });
}

test('ordinary review keeps the question in place when opening its source', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  const question = page.locator('#question-title');
  const before = await question.boundingBox();
  await button(page, 'Open source').click();
  await expect(heading(page, 'Source page 1')).toBeVisible();
  const after = await question.boundingBox();
  expect(after).toEqual(before);
});

test('quiz practice finishes three offline items by keyboard, then retries the miss', async ({ page }) => {
  const { calls } = await mockWorker(page, { available: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { Math.random = () => 0.999; });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await button(page, 'Self-review').click();
  await button(page, 'Got it').click();
  const ordinary = 'What does the caterpillar do during the larva stage?';
  await expect(heading(page, ordinary)).toBeVisible();
  await setup(page, 3);
  await tabTo(page, button(page, 'Check answer'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Choose an answer before checking.');
  const missed = await page.getByTestId('quiz-stem').innerText();
  for (let index = 0; index < 3; index++) {
    const stem = await page.getByTestId('quiz-stem').innerText();
    const choice = sampleCards.find(card => card.choice?.stem === stem)!.choice!;
    const label = choice.options.find(option => index === 0 ? option.id !== choice.correctId : option.id === choice.correctId)!.label;
    const target = options(page).getByRole('radio', { name: label, exact: true });
    await tabTo(page, options(page).getByRole('radio').first());
    for (let press = 0; press < 3 && !(await target.evaluate(element => element === document.activeElement)); press++) {
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Space');
    await expect(target).toBeChecked();
    await tabTo(page, button(page, 'Check answer'));
    const beforeCheck = await documentBounds(page.getByTestId('quiz-stem'));
    await page.keyboard.press('Enter');
    const graded = options(page).locator('.quiz-option');
    await expect(graded.filter({ hasText: choice.options.find(option => option.id === choice.correctId)!.label })
      .getByText('Correct', { exact: true })).toBeVisible();
    await expect(graded.getByText('Incorrect', { exact: true })).toHaveCount(index === 0 ? 1 : 0);
    if (index === 0) await expect(graded.filter({ hasText: label }).getByText('Incorrect', { exact: true })).toBeVisible();
    expect(await documentBounds(page.getByTestId('quiz-stem'))).toEqual(beforeCheck);
    await tabTo(page, button(page, index === 2 ? 'Finish practice' : 'Next question'));
    await page.keyboard.press('Enter');
  }
  await expect(heading(page, '2 / 3 correct')).toBeVisible();
  await button(page, 'Retry missed').click();
  await expect(heading(page, '2 / 3 correct')).toBeVisible();
  await button(page, 'Start retry').click();
  await expect(page.getByTestId('quiz-stem')).toHaveText(missed);
  await expect(page.getByText('Question 1 of 1')).toBeVisible();
  await button(page, 'Return to study').click();
  await expect(heading(page, ordinary)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Round progress' })).toHaveAttribute('value', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(calls.generate).toHaveLength(0);
  expect(calls.feedback).toHaveLength(0);
});

test('quiz exam resumes, changes a selection, hides evidence and scores blanks after confirmation', async ({ page, context }) => {
  await mockWorker(page, { available: false });
  await context.addInitScript(() => { Math.random = () => 0.999; });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await setup(page, 3, true);
  await options(page).getByRole('radio', { name: 'Chrysalis', exact: true }).check();
  const order = await options(page).locator('label').allTextContents();
  await button(page, 'Next question').click();
  await expect(page.getByText('Quiz progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await button(page, 'Previous question').click();
  await expect(options(page).getByRole('radio', { name: 'Chrysalis', exact: true })).toBeChecked();
  expect(await options(page).locator('label').allTextContents()).toEqual(order);
  await button(page, 'Create another quiz').click();
  await button(page, 'Start quiz').click();
  const replace = page.getByRole('dialog', { name: 'Replace unfinished quiz?' });
  await replace.getByRole('button', { name: 'Cancel', exact: true }).click();
  await button(page, 'Resume quiz').click();
  await expect(options(page).getByRole('radio', { name: 'Chrysalis', exact: true })).toBeChecked();
  await options(page).getByRole('radio', { name: 'Adult butterfly', exact: true }).check();
  expect(await options(page).ariaSnapshot()).not.toMatch(/correct|incorrect/i);
  await button(page, 'Next question').click();
  await options(page).getByRole('radio', { name: 'Feeds and grows', exact: true }).check();
  await button(page, 'Next question').click();
  await expect(page.getByRole('img', { name: /unlabeled circle/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /adult butterfly/i })).toHaveCount(0);
  await expect(button(page, 'Open source')).toHaveCount(0);
  await expect(page.getByText('The arrow from the chrysalis points to the adult butterfly.')).toHaveCount(0);
  expect(await page.locator('.study-card').ariaSnapshot()).not.toMatch(/correct answer|incorrect|source evidence/i);
  await button(page, 'Submit exam').click();
  const dialog = page.getByRole('dialog', { name: 'Submit exam' });
  await expect(dialog.getByText(/1 unanswered question/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm submission' }).click();
  await expect(heading(page, '1 / 3 correct')).toBeVisible();
  const review = page.getByRole('group', { name: 'Missed and unanswered questions' });
  await expect(review.getByRole('button', { name: 'Question 1: Incorrect' })).toHaveAttribute('aria-pressed', 'true');
  await expect(options(page).locator('.quiz-option').filter({ hasText: 'Adult butterfly' }).getByText('Incorrect', { exact: true })).toBeVisible();
  await expect(options(page).locator('.quiz-option').filter({ hasText: 'Caterpillar' }).getByText('Correct', { exact: true })).toBeVisible();
  await expect(page.getByText('Your answer: Adult butterfly', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Question 3: Unanswered' }).click();
  await expect(page.getByTestId('quiz-stem')).toBeFocused();
  await expect(page.getByText('Your answer: Unanswered', { exact: true })).toBeVisible();
  await expect(options(page).getByText('Incorrect', { exact: true })).toHaveCount(0);
  const beforeSource = await documentBounds(page.getByTestId('quiz-stem'));
  await button(page, 'Open source').click();
  await expect(heading(page, 'Source page 1')).toBeVisible();
  await expect(page.getByText('The arrow from the chrysalis points to the adult butterfly.')).toBeVisible();
  expect(await documentBounds(page.getByTestId('quiz-stem'))).toEqual(beforeSource);
  await expect(heading(page, '1 / 3 correct')).toBeVisible();
  await expect(page.getByText('Quiz progress saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(heading(page, '1 / 3 correct')).toBeVisible();
});

test('acknowledges the latest quiz write and distinguishes reload while pending and failed saves', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.addInitScript(() => { Math.random = () => 0.999; });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await setup(page, 3, true);
  const saved = page.getByText('Quiz progress saved.', { exact: true });
  const pending = page.getByText('Saving to this device…', { exact: true });
  await expect(saved).toBeVisible();
  const delay = () => page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => {
      const request = open(...args);
      const setter = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!.set!;
      Object.defineProperty(request, 'onsuccess', {
        set(handler: (event: Event) => void) {
          setter.call(request, (event: Event) => setTimeout(() => handler.call(request, event), 500));
        },
      });
      return request;
    };
  });
  const order = await options(page).locator('label').allTextContents();
  await delay();
  await options(page).getByRole('radio', { name: 'Chrysalis', exact: true }).check();
  await options(page).getByRole('radio', { name: 'Caterpillar', exact: true }).check();
  await button(page, 'Next question').click();
  await button(page, 'Previous question').click();
  await button(page, 'Next question').click();
  await expect(pending).toBeVisible();
  await expect(saved).toHaveCount(0);
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await button(page, 'Previous question').click();
  await expect(options(page).getByRole('radio', { name: 'Caterpillar', exact: true })).toBeChecked();
  expect(await options(page).locator('label').allTextContents()).toEqual(order);
  await expect(saved).toBeVisible();
  await delay();
  await button(page, 'Next question').click();
  await expect(pending).toBeVisible();
  await page.reload();
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Fixture', 'QuotaExceededError'); };
  });
  await button(page, 'Submit exam').click();
  await button(page, 'Confirm submission').click();
  await expect(page.getByRole('alert')).toContainText('only available in this open session');
  await expect(saved).toHaveCount(0);
  await page.reload();
  await expect(button(page, 'Submit exam')).toBeVisible();
  await button(page, 'Submit exam').click();
  await button(page, 'Confirm submission').click();
  await expect(heading(page, '1 / 3 correct')).toBeVisible();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(heading(page, '1 / 3 correct')).toBeVisible();
});

test('quiz stale-tab edits cannot replace newer saved choices', async ({ page, context }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await setup(page, 1, true);
  await expect(page.getByText('Saving to this device…')).toBeHidden();
  const stale = await context.newPage();
  await mockWorker(stale, { available: false });
  await stale.goto('/');
  await expect(options(stale)).toBeVisible();
  await options(page).getByRole('radio').first().check();
  await expect(page.getByText('Saving to this device…')).toBeHidden();
  await options(stale).getByRole('radio').last().check();
  await expect(stale.getByRole('alert')).toContainText('changed in another tab');
  await button(stale, 'Load saved version').click();
  await expect(options(stale).getByRole('radio').first()).toBeChecked();
  await expect(options(stale).getByRole('radio').last()).not.toBeChecked();
});

test('quiz on a legacy PDF requires local choices and opens the saved citation', async ({ page }) => {
  const { calls } = await mockWorker(page);
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Legacy quiz.pdf'));
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await button(page, 'Generate reviewer').click();
  await heading(page, 'Legacy quiz').waitFor();
  await button(page, 'Create quiz').click();
  await expect(page.getByText('0 quiz questions available from 1 study card.')).toBeVisible();
  await button(page, 'Return to study').click();
  await button(page, 'Practice all').click();
  await button(page, 'Open source').click();
  await button(page, 'Edit choices').click();
  await page.getByLabel('Quiz question').fill('What does physical page 8 identify?');
  await page.getByLabel('Option 1', { exact: true }).fill('Invented idea 8');
  await page.getByLabel('Option 2', { exact: true }).fill('Invented idea 9');
  await page.getByLabel('Option 3', { exact: true }).fill('Invented idea 10');
  await page.getByRole('radio', { name: 'Option 1 is correct' }).check();
  await button(page, 'Save choices').click();
  await setup(page, 1);
  await options(page).getByRole('radio', { name: 'Invented idea 8' }).check();
  await button(page, 'Check answer').click();
  await expect(page.getByText('Choices authored on this device')).toBeVisible();
  await expect(page.getByRole('blockquote')).toHaveCount(0);
  await button(page, 'Open source').click();
  await expect(heading(page, 'Source page 8')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Physical page 8 of the source PDF' })).toBeVisible();
  await expect(page.getByRole('blockquote')).toHaveCount(0);
  expect(calls.generate).toHaveLength(1);
  expect(calls.feedback).toHaveLength(0);
});

test('quiz upgrades a version-two sample and fences the older writer', async ({ page }) => {
  await mockWorker(page, { available: false });
  const cards = sampleCards.map(({ choice: _choice, ...card }, index) => ({ ...card, id: `legacy-${index}`, revision: 0, excluded: false }));
  await page.addInitScript(async cards => {
    if (sessionStorage.getItem('legacy-seeded')) return;
    const open = indexedDB.open('reviewie', 2);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('reviewers', { keyPath: 'id' });
      store.put({ id: 'legacy-sample', title: 'My saved butterflies', source: { kind: 'sample' }, selection: [], pageStates: {},
        cards, round: { queue: cards.slice(1).map(card => card.id), completed: 1, total: 5, retry: [] },
        history: [{ cardId: cards[0].id, rating: 'understood', at: 1 }], updatedAt: 1, storageRevision: 4 });
    };
    await new Promise<void>((resolve, reject) => {
      open.onsuccess = () => { open.result.close(); resolve(); };
      open.onerror = () => reject(open.error);
    });
    sessionStorage.setItem('legacy-seeded', 'true');
  }, cards);
  await page.goto('/');
  await button(page, 'Try a sample').click();
  await expect(heading(page, 'My saved butterflies')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Round progress' })).toHaveAttribute('value', '1');
  await button(page, 'Create quiz').click();
  await expect(page.getByText('5 quiz questions available from 5 study cards.')).toBeVisible();
  const olderWriter = await page.evaluate(() => new Promise<string>((resolve) => {
    const request = indexedDB.open('reviewie', 2);
    request.onsuccess = () => { request.result.close(); resolve('opened'); };
    request.onerror = () => resolve(request.error!.name);
  }));
  expect(olderWriter).toBe('VersionError');
});

test('quiz uses verified upload variants without extra calls or sending choices in typed feedback', async ({ page }) => {
  const card = { ...fixtureCard(8), choice: {
    stem: 'Which specimen number appears on page 8?', correctId: 'id-108',
    options: ['108', '208', '308'].map(label => ({ id: `id-${label}`, label })),
  } };
  const { calls } = await mockWorker(page, { generate(pages) {
    const result = generation(pages, [], [card]);
    return { body: { ...result.body, quizGeneration: true } };
  } });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Verified upload.pdf'));
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await button(page, 'Generate reviewer').click();
  await button(page, 'Practice all').click();
  await button(page, 'Recall').click();
  await page.getByLabel('Answer', { exact: true }).fill('108');
  await button(page, 'Get feedback').click();
  await button(page, 'Next card').waitFor();
  expect(calls.feedback[0].card).toEqual(fixtureCard(8));
  await setup(page, 1, true);
  await options(page).getByRole('radio', { name: '108', exact: true }).check();
  await button(page, 'Submit exam').click();
  await button(page, 'Confirm submission').click();
  await expect(heading(page, '1 / 1 correct')).toBeVisible();
  expect(calls.generate).toHaveLength(1);
  expect(calls.fallback).toHaveLength(0);
  expect(calls.feedback).toHaveLength(1);
});

test('quiz reveal supports its own stem with the source quote', async ({ page }) => {
  const card = { ...fixtureCard(9), explanation: 'The specimen number is 109.', choice: {
    stem: 'What is the archive code?', correctId: 'id-b',
    options: ['A-9', 'B-9', 'C-9'].map((label, index) => ({ id: ['id-a', 'id-b', 'id-c'][index], label })),
  } };
  await mockWorker(page, { generate: pages => generation(pages, [], [card]) });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf());
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('9');
  await page.getByLabel('To page').fill('9');
  await button(page, 'Generate reviewer').click();
  await setup(page, 1);
  await options(page).getByRole('radio', { name: 'B-9', exact: true }).check();
  await button(page, 'Check answer').click();
  await expect(page.getByText('Correct answer: B-9')).toBeVisible();
  await expect(page.getByText('The archive code is B-9.', { exact: false })).toBeVisible();
  await expect(page.getByText(card.explanation, { exact: true })).toHaveCount(0);
});

test('keeps qualified recall and reveals a fair converted choice with its physical citation', async ({ page }) => {
  const quote = 'A slot lets air escape while the vent is open.';
  const parent = { ...fixtureCard(8), question: 'In what vent state does the source describe air escaping?',
    explanation: quote, expectedIdeas: ['While the vent is open'], evidence: { kind: 'text' as const, quote } };
  const choice = { stem: parent.question, correctId: 'open', options: [
    { id: 'open', label: 'While the vent is open' },
    { id: 'shut', label: 'While the vent is shut' },
    { id: 'none', label: 'The passage names no vent state' },
  ] };
  const { calls } = await mockWorker(page, {
    generate: inputs => generation(inputs, [], [parent]),
    fallback: () => ({ body: { proposedChoices: 1, choices: [{ index: 0, choice }] } }),
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Vent rules.pdf', false, 0, () => quote));
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('8');
  await button(page, 'Generate reviewer').click();
  await button(page, 'Start review').click();
  await expect(page.locator('.explanation')).toHaveText(quote);
  await button(page, 'Create quiz').click();
  await expect(page.getByText('0 quiz questions available from 1 study card.')).toBeVisible();
  await button(page, 'Generate more questions').click();
  await expect(page.getByText('1 quiz question available from 1 study card.')).toBeVisible();
  await button(page, 'Start quiz').click();
  await options(page).getByRole('radio', { name: 'While the vent is open', exact: true }).check();
  await button(page, 'Check answer').click();
  await expect(page.locator('.quiz-feedback blockquote')).toHaveText(quote);
  await button(page, 'Open source').click();
  await expect(page.getByRole('img', { name: 'Physical page 8 of the source PDF' })).toBeVisible();
  expect(calls.generate).toHaveLength(1);
  expect(calls.fallback).toHaveLength(1);
  expect(calls.fallback[0][0].evidence).toEqual(parent.evidence);
});

test('uploaded visual cards stay in ordinary review and out of both quiz modes', async ({ page }) => {
  const card = { ...fixtureCard(10), choice: {
    stem: 'Which way does the arrow point?', correctId: 'a',
    options: [{ id: 'a', label: 'Right' }, { id: 'b', label: 'Left' }, { id: 'c', label: 'Both ways' }],
  } };
  await mockWorker(page, { generate: pages => generation(pages, [], [card]) });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf());
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('10');
  await page.getByLabel('To page').fill('10');
  await button(page, 'Generate reviewer').click();
  await button(page, 'Create quiz').click();
  await expect(page.getByText('0 quiz questions available from 1 study card.')).toBeVisible();
  await expect(button(page, 'Start quiz')).toHaveCount(0);
  await button(page, 'Return to study').click();
  await button(page, 'Start review').click();
  await expect(page.getByRole('img', { name: 'Physical page 10 of the source PDF' })).toBeVisible();
  await button(page, 'Open source').click();
  await expect(button(page, 'Edit choices')).toHaveCount(0);
});

for (const [scenario, proposedChoices, recovered] of [
  ['missing proposals', 0, false], ['rejected proposals', 1, false], ['recovered choices', 0, true],
] as const) {
  test(`quiz fallback handles ${scenario} with one bounded follow-up`, async ({ page }) => {
    const choice = { stem: 'Which specimen number appears on page 8?', correctId: 'a', options: [
      { id: 'a', label: '108' }, { id: 'b', label: '208' }, { id: 'c', label: '308' },
    ] };
    const { calls } = await mockWorker(page, {
      generate(pages) {
        const result = generation(pages);
        return { body: { ...result.body, quizGeneration: true,
          pages: result.body.pages.map(report => ({ ...report, proposedChoices, acceptedChoices: 0 })) } };
      },
      fallback(cards) { return { body: { proposedChoices: Number(recovered),
        choices: recovered ? [{ index: cards.findIndex(card => card.page === 8), choice }] : [] } }; },
    });
    await page.goto('/');
    await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Fallback test.pdf'));
    await page.getByRole('radio', { name: 'Page range' }).check();
    await page.getByLabel('From page').fill('8');
    await page.getByLabel('To page').fill('12');
    await button(page, 'Generate reviewer').click();
    await button(page, 'Create quiz').click();
    await expect(page.getByRole('region', { name: 'PDF generation status' })).toBeHidden();
    if (recovered) {
      await expect(page.getByLabel('Number of questions')).toHaveValue('1');
      await button(page, 'Start quiz').click();
      await options(page).getByRole('radio', { name: '108', exact: true }).check();
      await button(page, 'Check answer').click();
      await expect(page.getByText('Correct', { exact: true })).toBeVisible();
    } else {
      const message = proposedChoices ? 'AI proposed quiz questions, but none passed the source check.'
        : 'AI did not propose any quiz questions for the completed pages.';
      await expect(page.getByText(message)).toBeVisible();
      await page.reload();
      await button(page, 'Create quiz').click();
      await expect(page.getByText(message)).toBeVisible();
    }
    expect(calls.generate.map(group => group.map(input => input.page))).toEqual([[8, 9], [10], [11, 12]]);
    expect(calls.fallback).toHaveLength(1);
    expect(calls.fallback[0].map(card => card.page)).toEqual([9, 8, 11]);
    expect(calls.feedback).toHaveLength(0);
  });
}

test('adds questions to a nonempty pool and retries an interrupted conversion after reload', async ({ page }) => {
  const makeChoice = (page: number) => ({
    stem: `What is the specimen number on page ${page}?`, correctId: 'a',
    options: [100 + page, 200 + page, 300 + page].map((label, index) => ({ id: ['a', 'b', 'c'][index], label: String(label) })),
  });
  let attempt = 0;
  const { calls } = await mockWorker(page, {
    generate(pages) {
      const result = generation(pages);
      return { body: { ...result.body, quizGeneration: true,
        cards: result.body.cards.map(card => card.page === 8 ? { ...card, choice: makeChoice(8) } : card) } };
    },
    fallback() {
      if (++attempt === 1) return { status: 503, body: { error: 'allowance_insufficient' } };
      return { body: { proposedChoices: 1, choices: [{ index: 0, choice: makeChoice(9) }] } };
    },
  });
  await page.goto('/');
  await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf());
  await page.getByRole('radio', { name: 'Page range' }).check();
  await page.getByLabel('From page').fill('8');
  await page.getByLabel('To page').fill('12');
  await button(page, 'Generate reviewer').click();
  await button(page, 'Create quiz').click();
  await expect(page.getByText(/1 quiz question available/)).toBeVisible();
  await button(page, 'Generate more questions').click();
  await expect(page.getByText(/allowance was too small for the follow-up/)).toBeVisible();
  await page.reload();
  await button(page, 'Create quiz').click();
  await button(page, 'Generate more questions').click();
  await expect(page.getByText(/2 quiz questions available/)).toBeVisible();
  expect(calls.fallback.map(cards => cards.map(card => card.page))).toEqual([[9, 11, 12], [9, 11, 12]]);
});

for (const outcome of ['verified', 'rejected', 'unchanged', 'quota retry'] as const) {
  test(`a manual retry after automatic conversion uses wider evidence only once (${outcome})`, async ({ page, context }) => {
    const original = 'The standard rule requires logging shipping permits.';
    const exception = 'Emergency shipping permits are exempt.';
    const parent = { ...fixtureCard(8), question: 'What is the standard rule for shipping permits?', explanation: original,
      expectedIdeas: ['Log shipping permits'], evidence: { kind: 'text' as const, quote: original } };
    const choice = { stem: 'What should a clerk do with a standard shipping permit?', correctId: 'a', options: [
      { id: 'a', label: 'Log it' }, { id: 'b', label: 'Treat it as an emergency exemption' }, { id: 'c', label: 'Discard it' },
    ] };
    let manualAttempts = 0;
    const recovered = outcome === 'verified' || outcome === 'quota retry';
    const { calls } = await mockWorker(page, {
      generate(pages) {
        const result = generation(pages, [], [parent]);
        return { body: { ...result.body, quizGeneration: true } };
      },
      fallback(cards) {
        const evidence = cards[0].evidence;
        const widened = evidence.kind === 'text' && evidence.quote.includes(exception);
        if (widened && ++manualAttempts === 1 && outcome === 'quota retry') {
          return { status: 503, body: { error: 'allowance_insufficient' } };
        }
        return { body: { proposedChoices: Number(widened), choices: widened && recovered ? [{ index: 0, choice }] : [] } };
      },
    });
    await page.goto('/');
    await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Permit rules.pdf', false, 0, index => index === 8
      ? outcome === 'unchanged' ? original.replace('requires logging', 'requires   logging') : `${original}\n${exception}`
      : fixtureText(index)));
    await page.getByRole('radio', { name: 'Page range' }).check();
    await page.getByLabel('From page').fill('8');
    await page.getByLabel('To page').fill('8');
    await button(page, 'Generate reviewer').click();
    await button(page, 'Create quiz').click();
    const more = button(page, 'Generate more questions');
    await expect(more).toBeEnabled();
    await expect(page.getByText('Saving to this device…')).toHaveCount(0);
    expect(calls.fallback[0][0].evidence).toEqual(parent.evidence);
    const stale = outcome === 'verified' ? await context.newPage() : undefined;
    const staleWorker = stale && await mockWorker(stale);
    if (stale) {
      await stale.goto('/');
      await button(stale, 'Create quiz').click();
      await expect(button(stale, 'Generate more questions')).toBeEnabled();
    }
    await more.click();
    if (outcome === 'quota retry') {
      await expect(page.getByText(/allowance was too small for the follow-up/)).toBeVisible();
      await expect(page.getByText('Saving to this device…')).toHaveCount(0);
      await page.reload();
      if (!(await heading(page, 'Create quiz').isVisible())) await button(page, 'Create quiz').click();
      await more.click();
    }
    await expect(more).toHaveCount(0);
    await expect(page.getByText('Saving to this device…')).toHaveCount(0);
    if (stale) {
      await button(stale, 'Generate more questions').click();
      await expect(stale.getByText(/changed in another tab/i)).toBeVisible();
      expect(staleWorker?.calls.fallback).toHaveLength(0);
      await stale.close();
    }
    const expectedCalls = outcome === 'unchanged' ? 1 : outcome === 'quota retry' ? 3 : 2;
    expect(calls.fallback).toHaveLength(expectedCalls);
    for (const [candidate] of calls.fallback.slice(1)) expect(candidate.evidence).toEqual({ kind: 'text', quote: `${original} ${exception}` });
    await page.reload();
    if (!(await heading(page, 'Create quiz').isVisible())) await button(page, 'Create quiz').click();
    await expect(more).toHaveCount(0);
    if (recovered) {
      await expect(page.getByText('1 quiz question available from 1 study card.')).toBeVisible();
      await button(page, 'Start quiz').click();
      await options(page).getByRole('radio', { name: 'Log it', exact: true }).check();
      await button(page, 'Check answer').click();
      await expect(page.getByRole('blockquote')).toHaveText(`${original} ${exception}`);
    }
    expect(calls.generate).toHaveLength(1);
    expect(calls.fallback).toHaveLength(expectedCalls);
  });
}
