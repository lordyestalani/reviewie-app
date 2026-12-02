import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { build } from 'vite';
import type { Card } from '../src/contracts.ts';
import demo, { type DemoEnv } from '../src/demo.ts';
import type { Reviewer } from '../web/study.ts';
import { fixtureCard, fixturePdf } from './fixtures.ts';

const scope = '0123456789abcdef0123456789abcdef';
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

function candidate(page: number): Card {
  const key = String(page + 100);
  return { ...fixtureCard(page), choice: {
    stem: `Which specimen number is shown on physical page ${page}?`, correctId: 'a',
    options: [key, String(page + 200), String(page + 300)].map((label, index) => ({ id: ['a', 'b', 'c'][index], label })),
  } };
}

async function serveDemo(assets: string) {
  const config = JSON.parse(await readFile(new URL('../wrangler.demo.json', import.meta.url), 'utf8')) as {
    vars?: Pick<DemoEnv, 'QUIZ_GENERATION'>;
  };
  let paused = true;
  let modelCalls = 0;
  const posts: string[] = [];
  const minted: number[] = [];
  const env: DemoEnv = {
    DEMO_PATH: scope, QUIZ_GENERATION: config.vars?.QUIZ_GENERATION,
    ASSETS: { async fetch(request) {
      const path = new URL(request.url).pathname.slice(1);
      const body = await readFile(join(assets, path)).catch(() => undefined);
      return body ? new Response(new Uint8Array(body), { headers: { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' } })
        : new Response(null, { status: 404 });
    } },
    QUOTA: { getByName() { return { async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/status') return Response.json({ remaining: paused ? 0 : 6000, paused });
      if (path === '/reserve' && !paused) return Response.json({ result: 'allowed', day: new Date().toISOString().slice(0, 10) });
      return Response.json({ result: 'paused' });
    } }; } },
    AI: { async run(_model, input) {
      if (paused) throw new Error('The fixture allowance is paused.');
      modelCalls++;
      const content = input.messages[1].content;
      if (typeof content !== 'string') throw new Error('Expected the four text-only fixture pages.');
      const data = JSON.parse(content) as { page?: number; candidates?: unknown[] };
      if (data.page) {
        const page = data.page;
        minted.push(page);
        const cards = [candidate(page)];
        if (page === 9) cards.push({ ...candidate(page), concept: 'archive code', question: 'What is the archive code?',
          explanation: 'The archive code is B-9.', expectedIdeas: ['B-9'], evidence: { kind: 'text', quote: 'The archive code is B-9.' },
          choice: { stem: 'Which code is the archive code?', correctId: 'a',
            options: [{ id: 'a', label: 'B-9' }, { id: 'b', label: 'B−9' }, { id: 'c', label: 'B-8' }] } });
        return { response: { cards } };
      }
      return { response: { confirmed: data.candidates?.map((_, index) => index) ?? [], confirmedChoices: [0] } };
    } },
  };

  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Uint8Array[] = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const method = incoming.method ?? 'GET';
      const url = new URL(incoming.url ?? '/', `http://${incoming.headers.host}`);
      if (method === 'POST') posts.push(url.pathname);
      const request = new Request(url, { method, headers: new Headers(incoming.headers as Record<string, string>),
        ...(chunks.length ? { body: new Uint8Array(Buffer.concat(chunks)) } : {}) });
      const response = await demo.fetch(request, env);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing demo fixture address.');
  return {
    origin: `http://127.0.0.1:${address.port}`, posts, minted,
    calls: () => modelCalls, pause: (value: boolean) => { paused = value; },
    close: () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }),
  };
}

test('built scoped demo grades a four-page uploaded exam during a paused allowance', async ({ page }, info) => {
  const assets = info.outputPath('demo-dist');
  await build({ base: './', logLevel: 'error', build: { outDir: assets } });
  const demoServer = await serveDemo(assets);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const choices = page.getByRole('group', { name: 'Answer choices' });
  const score = heading('2 / 4 correct');
  try {
    await page.context().route('**/*', route => new URL(route.request().url()).origin === demoServer.origin ? route.continue() : route.abort());
    await page.addInitScript(() => { Math.random = () => 0.999; });
    expect((await page.request.get(`${demoServer.origin}/`)).status()).toBe(404);
    const entry = await page.goto(`${demoServer.origin}/${scope}/`);
    expect(entry?.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    await expect(button('Refresh AI connection')).toHaveText('AI allowance paused');
    await button('Try a sample').click();
    await button('Create quiz').click();
    await expect(page.getByText('5 quiz questions available from 5 study cards.')).toBeVisible();
    await page.getByLabel('Number of questions').fill('1');
    await button('Start quiz').click();
    await choices.getByRole('radio', { name: 'Caterpillar', exact: true }).check();
    await button('Check answer').click();
    await button('Finish practice').click();
    await expect(heading('1 / 1 correct')).toBeVisible();
    expect(demoServer.posts).toEqual([]);

    demoServer.pause(false);
    await button('Reviewers').click();
    await button('Refresh AI connection').click();
    await expect(button('Refresh AI connection')).toHaveText('AI connected');
    await page.getByLabel('Upload a PDF', { exact: true }).setInputFiles(fixturePdf('Scoped quiz.pdf'));
    await page.getByRole('radio', { name: 'Page range' }).check();
    await page.getByLabel('From page').fill('6');
    await page.getByLabel('To page').fill('9');
    await button('Generate reviewer').click();
    await expect(page.getByText('5 cards · 4 selected pages')).toBeVisible();
    expect(demoServer.minted).toEqual([6, 7, 8, 9]);
    expect(demoServer.calls()).toBe(8);
    demoServer.pause(true);
    await button('Refresh AI connection').click();
    await expect(button('Refresh AI connection')).toHaveText('AI allowance paused');
    await button('Create quiz').click();
    await expect(page.getByText('4 quiz questions available from 5 study cards.')).toBeVisible();
    await page.getByRole('radio', { name: 'Mock exam' }).check();
    await page.getByLabel('Number of questions').fill('4');
    await button('Start quiz').click();
    const seen = new Set<string>();
    for (const [position, answer] of ['106', '107', '208', null].entries()) {
      await expect(page.getByText(`Question ${position + 1} of 4`)).toBeVisible();
      seen.add(await page.getByTestId('quiz-stem').innerText());
      if (answer) await choices.getByRole('radio', { name: answer, exact: true }).check();
      if (position < 3) await button('Next question').click();
    }
    expect(seen.size).toBe(4);
    const optionsBefore = await choices.locator('label').allTextContents();
    await expect(page.getByText('Quiz progress saved.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Question 4 of 4')).toBeVisible();
    expect(await choices.locator('label').allTextContents()).toEqual(optionsBefore);
    await expect(page.getByText('3 of 4 answered')).toBeVisible();
    await button('Submit exam').click();
    await button('Confirm submission').click();
    await expect(score).toBeVisible();
    for (const [index, verdict] of ['Correct', 'Correct', 'Incorrect', 'Unanswered'].entries()) {
      await button(`Question ${index + 1}: ${verdict}`).click();
      await button('Open source').click();
      await expect(heading(`Source page ${index + 6}`)).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Source evidence' }).getByRole('blockquote'))
        .toContainText(`the specimen number is ${106 + index}.`);
      await expect(page.getByRole('img', { name: `Physical page ${index + 6} of the source PDF` })).toBeVisible();
      await button('Close source').click();
    }
    await button('Return to study').click();
    await button('View quiz results').click();
    await expect(score).toBeVisible();
    await expect(button('Submit exam')).toHaveCount(0);
    const saved = await page.evaluate(() => new Promise<Reviewer>((resolve, reject) => {
      const db = indexedDB.open('reviewie');
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const get = db.result.transaction('reviewers').objectStore('reviewers').getAll();
        get.onsuccess = () => { db.result.close(); resolve(get.result.find(reviewer => reviewer.title === 'Scoped quiz')); };
        get.onerror = () => { db.result.close(); reject(get.error); };
      };
    }));
    expect(saved.quiz?.status).toBe('finished');
    expect(Object.values(saved.quizSignals ?? {}).map(signal => signal.correct)).toEqual([true, true, false]);
    expect(saved.history).toEqual([]);
    await button('Return to study').click();
    await button('Practice all').click();
    for (let card = 0; card < 4; card++) {
      await button('Self-review').click();
      await button('Got it').click();
    }
    await expect(heading('What is the archive code?')).toBeVisible();
    expect(demoServer.posts).toEqual([`/${scope}/api/generate`]);
    expect(demoServer.calls()).toBe(8);
  } finally {
    await demoServer.close();
  }
});
