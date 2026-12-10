import { availableParallelism, cpus, platform, release, totalmem } from 'node:os';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const smoke = process.argv.includes('--smoke');
const seed = 1729;
const loads = [
  { cards: 50, reviewers: 1, attempts: 0 }, { cards: 300, reviewers: 1, attempts: 0 },
  { cards: 1000, reviewers: 1, attempts: 0 }, { cards: 50, reviewers: 50, attempts: 10_000 },
];
const profiles = [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, slowdown: 1 },
  { name: 'constrained', viewport: { width: 390, height: 844 }, slowdown: 4 },
];
const startupRepeats = smoke ? 1 : 5;
const writeRepeats = smoke ? 3 : 25;

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => Math.round(sorted[Math.ceil(p * sorted.length) - 1] * 10) / 10;
  return { median: percentile(.5), p95: percentile(.95), max: percentile(1) };
}

async function measure(url, browser, profile, load) {
  const context = await browser.newContext({ viewport: profile.viewport, hasTouch: profile.slowdown > 1 });
  try {
    await context.route('**/api/**', route => route.fulfill({ json: { aiConfigured: false } }));
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.slowdown });
    await page.goto(url);
    await page.getByRole('heading', { name: 'Your reviewers' }).waitFor();
    const seedData = await page.evaluate(async ({ load, seed }) => {
      const { makeReviewer, startRound } = await import('/web/study.ts');
      const { putReviewer } = await import('/web/storage.ts');
      let id = '';
      let bytes = 0;
      let state = seed;
      const random = () => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return state / 2 ** 32;
      };
      for (let index = load.reviewers - 1; index >= 0; index--) {
        const cards = Array.from({ length: load.cards }, (_, row) => ({
          page: 1, concept: 'Concept ' + row, question: 'What is benchmark item ' + row + '?',
          explanation: 'Benchmark item ' + row + ' belongs to the seeded storage workload.',
          expectedIdeas: ['Benchmark item ' + row], evidence: { kind: 'text', quote: 'Benchmark item ' + row },
        }));
        const item = makeReviewer('Benchmark ' + index, { kind: 'sample' }, [], cards);
        const history = index === 0 ? Array.from({ length: load.attempts }, (_, row) => ({
          cardId: item.cards[row % load.cards].id, recallRevision: 0,
          rating: ['missed', 'partial', 'understood'][Math.floor(random() * 3)],
          at: row + 1, answer: 'The recorded benchmark answer for attempt ' + row + '.',
        })) : [];
        const reviewer = startRound({ ...item, history }, 'all', random);
        if (index === 0) id = reviewer.id;
        await putReviewer(reviewer, undefined);
        bytes += new TextEncoder().encode(JSON.stringify(reviewer)).byteLength;
      }
      return { id, bytes };
    }, { load, seed });
    const startup = [];
    const resume = [];
    const entry = page.getByRole('button', { name: /^Benchmark 0\b/ });
    for (let repeat = 0; repeat < startupRepeats; repeat++) {
      await page.evaluate(() => localStorage.removeItem('reviewie-active'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await entry.waitFor();
      startup.push(await page.evaluate(() => performance.now()));
      await page.evaluate(() => { window.benchmarkResume = performance.now(); });
      await entry.click();
      await page.locator('#question-title').waitFor();
      resume.push(await page.evaluate(() => performance.now() - window.benchmarkResume));
    }
    const result = await page.evaluate(async ({ id, repeats }) => {
      const { putReviewer, readReviewer, listReviewers } = await import('/web/storage.ts');
      const saved = await readReviewer(id);
      let version = saved.storageRevision;
      const writes = [];
      for (let index = 0; index < repeats; index++) {
        const start = performance.now();
        version = await putReviewer({ ...saved, updatedAt: saved.updatedAt + index + 1 }, version);
        writes.push(performance.now() - start);
      }
      const record = await readReviewer(id);
      return {
        writes, revision: record.storageRevision, cards: record.cards.length, attempts: record.history.length,
        reviewers: (await listReviewers()).length, originBytes: (await navigator.storage.estimate()).usage ?? null,
        heapBytes: performance.memory?.usedJSHeapSize ?? null,
      };
    }, { id: seedData.id, repeats: writeRepeats });
    if (result.cards !== load.cards || result.attempts !== load.attempts || result.reviewers !== load.reviewers
      || result.revision !== writeRepeats + 1) throw new Error('Persisted workload did not match the benchmark seed');
    return { profile: profile.name, load, startupMs: summarize(startup), resumeMs: summarize(resume), writeMs: summarize(result.writes),
      serializedBytes: seedData.bytes, originBytes: result.originBytes, heapBytes: result.heapBytes };
  } finally {
    await context.close();
  }
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('The benchmark needs a loopback server');
  browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const results = [];
  for (const profile of smoke ? profiles.slice(0, 1) : profiles) {
    for (const load of smoke ? loads.slice(0, 1) : loads) {
      results.push(await measure('http://127.0.0.1:' + address.port, browser, profile, load));
    }
  }
  console.log(JSON.stringify({
    host: { system: platform(), release: release(), cpu: cpus()[0]?.model ?? null, threads: availableParallelism(), ramBytes: totalmem() },
    chromium: browser.version(), seed, startupRepeats, writeRepeats, results,
  }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
