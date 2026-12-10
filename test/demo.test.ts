import assert from 'node:assert/strict';
import test from 'node:test';
import demo, { reservationCost, type DemoEnv } from '../src/demo.ts';
import { evidenceCheckInput, feedbackInput, generateInput } from '../src/inference.ts';
import { dailyNeuronLimit } from '../src/quota.ts';

const path = '0123456789abcdef0123456789abcdef';
const day = '2026-11-27';
const text = 'A library loan lasts two weeks.';
const fixturePage = { page: 8, text };
const pageBody = { pages: [fixturePage] };

function setup(provider: NonNullable<DemoEnv['AI']>['run'] = async () => ({ response: '{"cards":[]}' })) {
  const reservations = new Map<string, number>();
  const pauses: string[] = [];
  const overages = new Map<string, number>();
  let allowance = dailyNeuronLimit;
  let unavailable = false;
  let pauseFailures = 0;
  let calls = 0;
  const env: DemoEnv = {
    DEMO_PATH: path,
    AI: { async run(...args) { calls++; return provider(...args); } },
    QUOTA: { getByName(name) {
      assert.equal(name, 'shared');
      return { async fetch(request) {
        if (unavailable) throw new Error('counter disconnected');
        const route = new URL(request.url).pathname;
        if (route === '/status') return Response.json({ remaining: allowance, paused: pauses.includes(day) });
        const payload = await request.json() as { id: string; amount: number; day: string; extra: number; used: number };
        if (route === '/overage') {
          overages.set(payload.id, payload.extra);
          pauses.push(day);
          return new Response(null);
        }
        if (route === '/pause') {
          if (pauseFailures > 0) {
            pauseFailures--;
            return new Response(null, { status: 503 });
          }
          pauses.push(payload.day);
          return Response.json({ ok: true });
        }
        if (route === '/settle') {
          const held = reservations.get(payload.id);
          assert.ok(held !== undefined);
          allowance += held - payload.used;
          return new Response(null);
        }
        if (reservations.has(payload.id)) return Response.json({ result: 'duplicate', day });
        if (pauses.includes(day)) return Response.json({ result: 'paused', day });
        if (payload.amount > allowance) return Response.json({ result: 'exhausted', day });
        reservations.set(payload.id, payload.amount);
        allowance -= payload.amount;
        return Response.json({ result: 'allowed', day });
      } };
    } },
  };
  return {
    env, reservations, pauses, overages, calls: () => calls,
    setAllowance(value: number) { allowance = value; },
    disconnect() { unavailable = true; },
    failPauseOnce() { pauseFailures++; },
    health: () => demo.fetch(new Request(`https://reviewie.test/${path}/api/health`), env),
    post: (body: unknown, id = crypto.randomUUID(), route = `/${path}/api/generate`) => demo.fetch(new Request(`https://reviewie.test${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Reviewie-Request-Id': id }, body: JSON.stringify(body),
    }), env),
  };
}

test('scoped status distinguishes a configured binding, a depleted allowance, and a disconnected ledger', async () => {
  const worker = setup();
  const ready = await worker.health();
  assert.equal(ready.status, 200);
  assert.equal(ready.headers.get('Cache-Control'), 'no-store');
  assert.equal(ready.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.deepEqual(await ready.json(), {
    ok: true, aiConfigured: true, aiStatus: 'ready', model: '@cf/google/gemma-4-26b-a4b-it',
  });
  worker.setAllowance(1);
  const depleted = await (await worker.health()).json();
  assert.equal(depleted.aiConfigured, true);
  assert.equal(depleted.aiStatus, 'paused');
  worker.disconnect();
  const unreachable = await (await worker.health()).json();
  assert.equal(unreachable.aiConfigured, true);
  assert.equal(unreachable.aiStatus, 'unavailable');
  delete worker.env.AI;
  const unconfigured = await (await worker.health()).json();
  assert.equal(unconfigured.aiConfigured, false);
  assert.equal(unconfigured.aiStatus, 'unavailable');
  assert.equal(worker.calls(), 0);
  assert.equal(worker.reservations.size, 0);
});

test('reserves more for additional text and vision, using bounded completion tokens', () => {
  const textOnly = reservationCost(generateInput(fixturePage, []));
  const longer = reservationCost(generateInput({ ...fixturePage, text: 'abcd'.repeat(800) }, []));
  const vision = reservationCost(generateInput({ ...fixturePage, image: 'data:image/png;base64,AAAA' }, []));
  assert.ok(textOnly >= 113);
  assert.ok(longer > textOnly);
  assert.ok(vision > textOnly);
});

test('records only fixed scoped diagnostics and separates provider failures from quota denials', async () => {
  const points: unknown[] = [];
  const worker = setup(async () => { throw new Error('private model failure data'); });
  worker.env.DIAGNOSTICS = { writeDataPoint: point => points.push(point) };
  await worker.health();
  const request = new Request(`https://reviewie.test/${path}/api/generate?private-query=secret`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': '1200', 'X-Reviewie-Request-Id': crypto.randomUUID() },
    body: JSON.stringify(pageBody),
  });
  assert.equal((await demo.fetch(request, worker.env)).status, 502);
  worker.setAllowance(0);
  assert.equal((await worker.post(pageBody)).status, 503);
  assert.equal((await worker.post(pageBody, undefined, '/api/generate')).status, 404);
  assert.deepEqual(points, [
    { indexes: ['api'], blobs: ['health'], doubles: [200, expectDuration(points, 0), -1, 0, 0] },
    { indexes: ['api'], blobs: ['generate'], doubles: [502, expectDuration(points, 1), 2, 1, 0] },
    { indexes: ['api'], blobs: ['generate'], doubles: [503, expectDuration(points, 2), -1, 0, 1] },
  ]);
  worker.env.DIAGNOSTICS = { writeDataPoint() { throw new Error('sink unavailable'); } };
  assert.equal((await worker.health()).status, 200);
});

function expectDuration(points: unknown[], index: number) {
  const duration = (points[index] as { doubles: number[] } | undefined)?.doubles[1];
  assert.ok(typeof duration === 'number' && Number.isFinite(duration) && duration >= 0);
  return duration;
}

test('distinguishes an operation that cannot fit from a paused shared allowance', async () => {
  const card = { page: 8, concept: 'loan period', question: 'How long is a loan?', explanation: text,
    expectedIdeas: ['Two weeks'], evidence: { kind: 'text' as const, quote: text } };
  const worker = setup(async () => ({ response: { rating: 'understood', gotRight: 'Two weeks.', correction: '' } }));
  worker.setAllowance(reservationCost(feedbackInput(card, 'Two weeks.')));
  assert.equal((await (await worker.health()).json()).aiStatus, 'ready');
  const generate = await worker.post(pageBody);
  assert.equal(generate.status, 503);
  assert.deepEqual((await generate.json()).failedPages, [{ page: 8, reason: 'allowance_insufficient' }]);
  const feedback = (answer: string) => worker.post({ card, answer }, undefined, `/${path}/api/feedback`);
  const long = await feedback('Two weeks. '.repeat(100));
  assert.equal(long.status, 503);
  assert.equal((await long.json()).error, 'allowance_insufficient');
  assert.equal(worker.calls(), 0);
  assert.equal((await (await worker.health()).json()).aiStatus, 'ready');
  assert.equal((await feedback('Two weeks.')).status, 200);
  assert.equal((await (await worker.health()).json()).aiStatus, 'paused');
  assert.deepEqual((await (await worker.post(pageBody)).json()).failedPages, [{ page: 8, reason: 'provider_unavailable' }]);
});

test('counts an admitted text request, a blocked image, and a provider call that fails after starting', async () => {
  const card = { page: 8, concept: 'loan period', question: 'How long is a loan?', explanation: text,
    expectedIdeas: ['Two weeks'], evidence: { kind: 'text' as const, quote: text } };
  const worker = setup(async () => {
    if (worker.calls() === 1) return { response: { cards: [card] } };
    if (worker.calls() === 2) return { response: { confirmed: [0] } };
    throw new Error('provider failed after dispatch');
  });
  worker.setAllowance(reservationCost(generateInput(fixturePage, []))
    + reservationCost(evidenceCheckInput(fixturePage, [card])) + 100);
  assert.equal((await (await worker.health()).json()).aiStatus, 'ready');
  const admitted = await worker.post(pageBody);
  assert.equal(admitted.status, 200);
  const saved = await admitted.json();
  assert.deepEqual(saved.cards, [card]);
  assert.equal(saved.usage.calls, 2);
  assert.equal(saved.usage.providerStarts, 2);
  const denied = await worker.post({ pages: [{ page: 9, text: '', image: 'data:image/png;base64,AAAA' }] });
  assert.equal(denied.status, 503);
  assert.equal(denied.headers.get('X-Reviewie-Reserved-Neurons'), null);
  const blocked = await denied.json();
  assert.deepEqual(blocked.failedPages, [{ page: 9, reason: 'allowance_insufficient' }]);
  assert.equal(blocked.usage.calls, 1);
  assert.equal(blocked.usage.providerStarts, 0);
  const failed = await worker.post({ card, answer: 'Two weeks.' }, undefined, `/${path}/api/feedback`);
  assert.equal(failed.status, 502);
  const failure = await failed.json();
  assert.equal(failure.error, 'provider_error');
  assert.equal(failure.usage.calls, 1);
  assert.equal(failure.usage.providerStarts, 1);
  assert.equal(worker.calls(), 3);
});

test('permits only one visitor at the last reservation and never invokes unscoped or invalid work', async () => {
  const worker = setup();
  worker.setAllowance(reservationCost(generateInput(fixturePage, [])));
  assert.equal((await worker.post(pageBody, undefined, '/api/generate')).status, 404);
  assert.equal((await worker.post({ pages: [] })).status, 400);
  assert.equal((await worker.post(pageBody, 'learner data' as `${string}-${string}-${string}-${string}-${string}`)).status, 400);
  const responses = await Promise.all([worker.post(pageBody), worker.post(pageBody)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 503]);
  assert.equal(responses.find(response => response.status === 503)?.headers.get('X-Reviewie-Reserved-Neurons'), null);
  assert.equal(worker.calls(), 1);
  assert.equal(worker.reservations.size, 1);
});

test('uses one reservation per call and rejects a repeated hosted submission', async () => {
  const worker = setup();
  const body = { pages: [fixturePage, { ...fixturePage, page: 9 }] };
  const id = crypto.randomUUID();
  const results = await Promise.all([worker.post(body, id), worker.post(body, id)]);
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409]);
  assert.equal(worker.reservations.size, 2);
  assert.equal(worker.calls(), 2);
  assert.deepEqual([...worker.reservations.keys()], [`${id}:0`, `${id}:1`]);
});

test('meters quiz prompts per call and preserves finished choices after the allowance pauses', async () => {
  const choice = { stem: 'What is the loan period?', options: [
    { id: 'a', label: 'Two weeks' }, { id: 'b', label: 'Two days' }, { id: 'c', label: 'Two months' },
  ], correctId: 'a' };
  const card = { page: 8, concept: 'loan duration', question: 'How long is the loan?', explanation: text,
    expectedIdeas: ['Two weeks'], evidence: { kind: 'text', quote: text }, choice };
  const mock = setup(async (name, input) => {
    assert.equal(name, '@cf/google/gemma-4-26b-a4b-it');
    if (mock.calls() === 1) return { response: { cards: [card] }, usage: { neurons: 5 } };
    if (mock.calls() === 2) {
      assert.match(input.messages[0].content, /confirmedChoices/);
      return { response: { confirmed: [0], confirmedChoices: [0] }, usage: { neurons: 3 } };
    }
    throw Object.assign(new Error('provider quota exhausted'), { status: 429 });
  });
  mock.env.QUIZ_GENERATION = 'true';
  const response = await mock.post({ pages: [fixturePage, { page: 9, text: 'Other material.' }] });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.cards, [card]);
  assert.deepEqual(data.failedPages, [{ page: 9, reason: 'provider_unavailable' }]);
  assert.equal(mock.reservations.size, 3);
  assert.equal(Number(response.headers.get('X-Reviewie-Reserved-Neurons')), [...mock.reservations.values()].reduce((a, b) => a + b));
  assert.ok([...mock.reservations.values()][0] > reservationCost(generateInput(fixturePage, [])));
  assert.equal((await (await mock.health()).json()).aiStatus, 'paused');
  assert.equal((await mock.post(pageBody)).status, 503);
  assert.equal(mock.calls(), 3);
});

test('choice fallback stops if the shared allowance cannot reserve verification', async () => {
  const card = { page: 8, concept: 'loan duration', question: 'How long is a loan?', explanation: text,
    expectedIdeas: ['Two weeks'], evidence: { kind: 'text', quote: text } };
  const choice = { stem: 'How long is a loan?', correctId: 'a', options: [
    { id: 'a', label: 'Two weeks' }, { id: 'b', label: 'Two days' }, { id: 'c', label: 'Two months' },
  ] };
  const mock = setup(async () => {
    mock.setAllowance(0);
    return { response: { choices: [{ index: 0, choice }] } };
  });
  mock.env.QUIZ_GENERATION = 'true';
  const response = await mock.post({ choiceCards: [card] });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).choices, undefined);
  assert.equal(mock.calls(), 1);
  assert.equal(mock.reservations.size, 1);
});

test('fails closed when the ledger is unavailable and pauses on a provider quota error', async () => {
  const worker = setup(async () => { throw Object.assign(new Error('quota exhausted'), { status: 429 }); });
  worker.failPauseOnce();
  assert.equal((await worker.post(pageBody)).status, 503);
  assert.deepEqual(worker.pauses, [day]);
  assert.equal((await (await worker.health()).json()).aiStatus, 'paused');
  assert.equal((await worker.post(pageBody)).status, 503);
  assert.equal(worker.calls(), 1);
  assert.equal(worker.reservations.size, 1);
  const failedLedger = setup();
  failedLedger.disconnect();
  assert.equal((await failedLedger.post(pageBody)).status, 503);
  assert.equal(failedLedger.calls(), 0);
});

test('keeps the reservation on timeout and stops after a provider reports usage above the estimate', async () => {
  const timedOut = setup(async () => { throw new Error('provider timed out after accepting the call'); });
  const id = crypto.randomUUID();
  assert.equal((await timedOut.post(pageBody, id)).status, 502);
  assert.deepEqual([...timedOut.reservations.keys()], [`${id}:0`]);
  assert.equal((await timedOut.post(pageBody, id)).status, 409);
  const exceeded = setup(async () => ({ response: '{"cards":[]}', usage: { neurons: 5999 } }));
  const exceededId = crypto.randomUUID();
  const response = await exceeded.post(pageBody, exceededId);
  const reserved = reservationCost(generateInput(fixturePage, []));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Reviewie-Reserved-Neurons'), String(reserved));
  assert.equal(exceeded.overages.get(`${exceededId}:0`), 5999 - reserved);
  assert.deepEqual(exceeded.pauses, [day]);
  assert.equal((await (await exceeded.health()).json()).aiStatus, 'paused');
  assert.equal((await exceeded.post(pageBody)).status, 503);
  assert.equal(exceeded.calls(), 1);
});

test('checks provider token counts when the usage object omits Neurons', async () => {
  const worker = setup(async () => ({
    response: '{"cards":[]}', usage: { prompt_tokens: 20_000, completion_tokens: 2_000 },
  }));
  const id = crypto.randomUUID();
  assert.equal((await worker.post(pageBody, id)).status, 200);
  assert.equal(worker.overages.get(`${id}:0`), 237 - reservationCost(generateInput(fixturePage, [])));
  assert.deepEqual(worker.pauses, [day]);
});

test('returns known unused allowance before the next visitor reserves it', async () => {
  const reserved = reservationCost(generateInput(fixturePage, []));
  const worker = setup(async () => ({ response: { cards: [] }, usage: { neurons: 2.7 } }));
  worker.setAllowance(reserved + 3);
  assert.equal((await worker.post(pageBody)).status, 200);
  assert.equal((await worker.post(pageBody)).status, 200);
  assert.equal(worker.calls(), 2);
});

test('reserves before all eight calls for a four-page vision batch', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRe8AAAAASUVORK5CYII=';
  const pages = [8, 9, 10, 11].map(page => ({ page, text: `Figure on physical page ${page}.`, image }));
  const billed = [68, 54, 68, 54, 68, 54, 68, 54];
  const id = crypto.randomUUID();
  let dispatched = 0;
  const worker = setup(async (_model, input) => {
    const ordinal = dispatched++;
    const page = pages[Math.floor(ordinal / 2)].page;
    assert.ok((worker.reservations.get(`${id}:${ordinal}`) ?? 0) >= billed[ordinal]);
    const userMessage = input.messages[1].content;
    assert.ok(Array.isArray(userMessage) && userMessage.some(part => part.type === 'image_url'));
    const usage = { neurons: billed[ordinal] };
    const verify = input.messages[0].content.startsWith('Verify proposed study cards against their cited evidence.');
    assert.equal(verify, ordinal % 2 === 1);
    if (verify) return { response: { confirmed: [0] }, usage };
    const card = {
      page, concept: `shelf-${page}`, question: `Where is collection ${page} stored?`,
      explanation: `Collection ${page} is on shelf ${page}.`, expectedIdeas: [`Shelf ${page}.`],
      evidence: { kind: 'diagram', description: `Collection ${page} appears on shelf ${page}.` },
    };
    return { response: { cards: [card] }, usage };
  });
  const response = await worker.post({ pages }, id);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.cards.map(card => card.page), [8, 9, 10, 11]);
  assert.deepEqual(payload.failedPages, []);
  assert.equal(payload.usage.neurons, billed.reduce((total, value) => total + value, 0));
  assert.equal(worker.calls(), 8);
  assert.equal(worker.reservations.size, 8);
  assert.equal(worker.overages.size, 0);
  assert.deepEqual(worker.pauses, []);
  const reserved = [...worker.reservations.values()].reduce((total, value) => total + value, 0);
  assert.equal(response.headers.get('X-Reviewie-Reserved-Neurons'), String(reserved));
  assert.ok(payload.usage.neurons <= reserved && reserved <= dailyNeuronLimit);
});

test('keeps the full reservation when a successful provider result reports no usage', async () => {
  const reserved = reservationCost(generateInput(fixturePage, []));
  const worker = setup(async () => ({ response: { cards: [] } }));
  worker.setAllowance(reserved);
  const id = crypto.randomUUID();
  const response = await worker.post(pageBody, id);
  assert.equal(response.status, 200);
  assert.equal(worker.reservations.get(id + ':0'), reserved);
  assert.equal(worker.overages.size, 0);
  assert.equal((await worker.post(pageBody)).status, 503);
  assert.equal(worker.calls(), 1);
});
