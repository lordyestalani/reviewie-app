import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { DemoQuota, dailyNeuronLimit } from '../src/quota.ts';

function objectFixture(database: DatabaseSync) {
  return new DemoQuota({ storage: {
    sql: { exec: <T extends Record<string, string | number>>(query: string, ...values: (string | number)[]) => {
      const rows = database.prepare(query).all(...values) as T[];
      return { toArray: () => rows };
    } },
    transactionSync<T>(run: () => T) {
      database.exec('BEGIN IMMEDIATE');
      try {
        const value = run();
        database.exec('COMMIT');
        return value;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  } });
}

function post(quota: DemoQuota, path: string, body: unknown) {
  return quota.fetch(new Request(`https://quota.internal${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
}

async function reserve(quota: DemoQuota, id: string, amount: number) {
  const response = await post(quota, '/reserve', { id, amount });
  assert.equal(response.status, 200);
  return response.json();
}

async function status(quota: DemoQuota) {
  const response = await quota.fetch(new Request('https://quota.internal/status'));
  assert.equal(response.status, 200);
  return response.json();
}

test('reads remaining allowance without reserving it and starts fresh at UTC midnight', async t => {
  let time = Date.parse('2026-11-26T23:59:59Z');
  t.mock.method(Date, 'now', () => time);
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  assert.deepEqual(await status(quota), { remaining: dailyNeuronLimit, paused: false });
  assert.equal((await reserve(quota, 'only-call', dailyNeuronLimit)).result, 'allowed');
  assert.deepEqual(await status(quota), { remaining: 0, paused: false });
  assert.deepEqual(await status(quota), { remaining: 0, paused: false });
  time += 1000;
  assert.deepEqual(await status(quota), { remaining: dailyNeuronLimit, paused: false });
});

test('charges an overage once to the reservation day and pauses only that day', async t => {
  let time = Date.parse('2026-11-26T23:59:59Z');
  t.mock.method(Date, 'now', () => time);
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  assert.equal((await reserve(quota, 'original-call', 100)).result, 'allowed');
  time += 1000;
  assert.equal((await reserve(quota, 'today', 120)).result, 'allowed');
  for (const counter of [quota, objectFixture(database)]) {
    assert.equal((await post(counter, '/overage', { id: 'original-call', extra: 35 })).status, 200);
  }
  assert.equal((await post(quota, '/overage', { id: 'missing-call', extra: 35 })).status, 404);
  assert.deepEqual(await status(quota), { remaining: dailyNeuronLimit - 120, paused: false });
  assert.deepEqual({ ...database.prepare('SELECT reserved, paused FROM quota_days WHERE day = ?').get('2026-11-26') },
    { reserved: 135, paused: 1 });
});

test('concurrent visitors cannot both take the last shared reservation', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-11-26T10:00:00Z'));
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  assert.deepEqual(await reserve(quota, 'first', dailyNeuronLimit - 50), { result: 'allowed', day: '2026-11-26' });
  const last = await Promise.all([reserve(quota, 'visitor-a', 50), reserve(quota, 'visitor-b', 50)]);
  assert.deepEqual(last.map(item => item.result).sort(), ['allowed', 'exhausted']);
  assert.deepEqual(await reserve(objectFixture(database), 'visitor-c', 1), { result: 'exhausted', day: '2026-11-26' });
});

test('releases unused headroom once and applies the charge to the original UTC day', async t => {
  let time = Date.parse('2026-11-26T23:59:59Z');
  t.mock.method(Date, 'now', () => time);
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  await reserve(quota, 'completed', 180);
  assert.equal((await post(quota, '/settle', { id: 'completed', used: 23 })).status, 200);
  assert.deepEqual(await status(quota), { remaining: dailyNeuronLimit - 23, paused: false });
  await reserve(quota, 'late', 240);
  time += 1000;
  await reserve(quota, 'today', 90);
  for (const instance of [quota, objectFixture(database)]) {
    assert.equal((await post(instance, '/settle', { id: 'late', used: 30 })).status, 200);
  }
  assert.deepEqual(await status(quota), { remaining: dailyNeuronLimit - 90, paused: false });
  assert.equal(database.prepare('SELECT reserved FROM quota_days WHERE day = ?').get('2026-11-26')?.reserved, 53);
});

test('deduplicates submissions without releasing an accepted reservation at UTC rollover', async t => {
  let time = Date.parse('2026-11-26T23:59:59.999Z');
  t.mock.method(Date, 'now', () => time);
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  const duplicate = await Promise.all([reserve(quota, 'same:0', dailyNeuronLimit), reserve(quota, 'same:0', dailyNeuronLimit)]);
  assert.deepEqual(duplicate.map(item => item.result).sort(), ['allowed', 'duplicate']);
  time += 1;
  assert.deepEqual(await reserve(quota, 'same:0', dailyNeuronLimit), { result: 'duplicate', day: '2026-11-27' });
  assert.deepEqual(await reserve(quota, 'new', dailyNeuronLimit), { result: 'allowed', day: '2026-11-27' });
  time += 24 * 60 * 60 * 1000;
  assert.equal((await reserve(quota, 'same:0', dailyNeuronLimit)).result, 'allowed');
});

test('provider exhaustion pauses only the original quota day', async t => {
  let time = Date.parse('2026-11-26T23:59:59Z');
  t.mock.method(Date, 'now', () => time);
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  assert.equal((await reserve(quota, 'provider-call', 100)).result, 'allowed');
  assert.equal((await post(quota, '/pause', { day: '2026-11-26' })).status, 200);
  assert.equal((await reserve(quota, 'paused', 100)).result, 'paused');
  time += 1000;
  assert.deepEqual(await reserve(quota, 'next-day', dailyNeuronLimit - 1), { result: 'allowed', day: '2026-11-27' });
  assert.equal((await post(quota, '/pause', { day: '2026-11-26' })).status, 200);
  assert.equal((await reserve(quota, 'final-unit', 1)).result, 'allowed');
  assert.equal((await reserve(quota, 'over-the-limit', 1)).result, 'exhausted');
});

test('rejects malformed or invalid internal quota requests without spending anything', async () => {
  using database = new DatabaseSync(':memory:');
  const quota = objectFixture(database);
  assert.equal((await post(quota, '/reserve', { id: 'bad id', amount: 1 })).status, 400);
  assert.equal((await post(quota, '/reserve', { id: 'valid', amount: 0.1 })).status, 400);
  assert.equal((await post(quota, '/reserve', { id: 'valid', amount: 0 })).status, 400);
  assert.equal((await post(quota, '/pause', { day: '2026-02-31' })).status, 400);
  assert.equal((await post(quota, '/unknown', {})).status, 404);
  assert.equal((await quota.fetch(new Request('https://quota.internal/reserve'))).status, 405);
  assert.equal((await reserve(quota, 'good', dailyNeuronLimit + 1)).result, 'exhausted');
  assert.equal((await reserve(quota, 'good', dailyNeuronLimit)).result, 'allowed');
});
