import { record } from './contracts.ts';

export const dailyNeuronLimit = 6_000;
const dayMilliseconds = 24 * 60 * 60 * 1_000;

export type QuotaNamespace = {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
};

export type QuotaDecision = 'allowed' | 'duplicate' | 'exhausted' | 'paused';

type DailyUsage = { reserved: number; paused: number };
type SqlValue = string | number;
type QuotaStorage = {
  sql: {
    exec<T extends Record<string, SqlValue>>(query: string, ...values: SqlValue[]): { toArray(): T[] };
  };
  transactionSync<T>(run: () => T): T;
};

function utcDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && utcDay(time) === value;
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9._:-]{1,96}$/i.test(value);
}

// The binding uses only the Durable Object fetch handler, so no RPC base class is needed.
export class DemoQuota {
  readonly #storage: QuotaStorage;
  #prunedDay = '';

  constructor(state: { storage: QuotaStorage }) {
    this.#storage = state.storage;
    const { sql } = this.#storage;
    sql.exec(`CREATE TABLE IF NOT EXISTS quota_days (
      day TEXT PRIMARY KEY NOT NULL,
      reserved INTEGER NOT NULL,
      paused INTEGER NOT NULL DEFAULT 0
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS quota_reservations (
      id TEXT PRIMARY KEY NOT NULL,
      day TEXT NOT NULL,
      amount INTEGER
    )`);
    if (!sql.exec<{ name: string }>('PRAGMA table_info(quota_reservations)').toArray().some(column => column.name === 'amount')) {
      sql.exec('ALTER TABLE quota_reservations ADD COLUMN amount INTEGER');
    }
    sql.exec('CREATE INDEX IF NOT EXISTS quota_reservations_day ON quota_reservations (day)');
    sql.exec(`CREATE TABLE IF NOT EXISTS quota_overages (
      id TEXT PRIMARY KEY NOT NULL,
      day TEXT NOT NULL
    )`);
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/status') {
      if (request.method !== 'GET') return new Response(null, { status: 405 });
      const usage = this.#usage(utcDay(Date.now()));
      return Response.json({
        remaining: Math.max(0, dailyNeuronLimit - (usage?.reserved ?? 0)),
        paused: Boolean(usage?.paused),
      });
    }
    if (pathname !== '/reserve' && pathname !== '/pause' && pathname !== '/overage' && pathname !== '/settle') return new Response(null, { status: 404 });
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    const input = record(await request.json().catch(() => null));
    if (!input) return new Response(null, { status: 400 });
    if (pathname === '/pause') {
      if (!validDay(input.day)) return new Response(null, { status: 400 });
      // A declined provider call can only pause the day on which its allowance was reserved.
      this.#storage.sql.exec('UPDATE quota_days SET paused = 1 WHERE day = ? AND paused = 0', input.day);
      return new Response(null);
    }

    const { id, amount, extra, used } = input;
    if (!validId(id)) return new Response(null, { status: 400 });
    if (pathname === '/settle') {
      if (typeof used !== 'number' || !Number.isSafeInteger(used) || used < 0 || used > dailyNeuronLimit) {
        return new Response(null, { status: 400 });
      }
      return new Response(null, { status: this.#settle(id, used) ? 200 : 404 });
    }
    if (pathname === '/overage') {
      if (typeof extra !== 'number' || !Number.isSafeInteger(extra) || extra < 1 || extra > dailyNeuronLimit) {
        return new Response(null, { status: 400 });
      }
      return new Response(null, { status: this.#chargeOverage(id, extra) ? 200 : 404 });
    }
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1) {
      return new Response(null, { status: 400 });
    }

    const now = Date.now();
    const day = utcDay(now);
    return Response.json({ result: this.#reserve(id, amount, day, utcDay(now - dayMilliseconds)), day });
  }

  #usage(day: string) {
    return this.#storage.sql.exec<DailyUsage>(
      'SELECT reserved, paused FROM quota_days WHERE day = ?', day,
    ).toArray()[0];
  }

  #settle(id: string, used: number) {
    const { sql } = this.#storage;
    return this.#storage.transactionSync(() => {
      const reservation = sql.exec<{ day: string; amount: number }>(
        'SELECT day, amount FROM quota_reservations WHERE id = ?', id,
      ).toArray()[0];
      if (!reservation) return false;
      const { amount, day } = reservation;
      // A null amount belongs to a legacy reservation or a call already settled.
      if (typeof amount !== 'number') return true;
      if (used > amount) return false;
      sql.exec('UPDATE quota_reservations SET amount = NULL WHERE id = ?', id);
      if (amount > used) sql.exec('UPDATE quota_days SET reserved = reserved - ? WHERE day = ?', amount - used, day);
      return true;
    });
  }

  #chargeOverage(id: string, extra: number) {
    const { sql } = this.#storage;
    return this.#storage.transactionSync(() => {
      const reservation = sql.exec<{ day: string }>(
        'SELECT day FROM quota_reservations WHERE id = ?', id,
      ).toArray()[0];
      if (!reservation) return false;
      if (sql.exec('SELECT 1 FROM quota_overages WHERE id = ?', id).toArray().length) return true;
      sql.exec('INSERT INTO quota_overages (id, day) VALUES (?, ?)', id, reservation.day);
      sql.exec('UPDATE quota_reservations SET amount = NULL WHERE id = ?', id);
      sql.exec('UPDATE quota_days SET reserved = reserved + ?, paused = 1 WHERE day = ?', extra, reservation.day);
      return true;
    });
  }

  #reserve(id: string, amount: number, day: string, previousDay: string): QuotaDecision {
    const { sql } = this.#storage;
    const pruning = day > this.#prunedDay;
    const result = this.#storage.transactionSync<QuotaDecision>(() => {
      // Keep replay protection through the next UTC day while bounding daily storage.
      if (pruning) {
        sql.exec('DELETE FROM quota_overages WHERE day < ?', previousDay);
        sql.exec('DELETE FROM quota_reservations WHERE day < ?', previousDay);
        sql.exec('DELETE FROM quota_days WHERE day < ?', previousDay);
      }
      if (sql.exec('SELECT 1 FROM quota_reservations WHERE id = ?', id).toArray().length) return 'duplicate';
      const usage = this.#usage(day);
      if (usage?.paused) return 'paused';
      if (amount > dailyNeuronLimit - (usage?.reserved ?? 0)) return 'exhausted';
      sql.exec('INSERT INTO quota_reservations (id, day, amount) VALUES (?, ?, ?)', id, day, amount);
      sql.exec(`INSERT INTO quota_days (day, reserved) VALUES (?, ?)
        ON CONFLICT (day) DO UPDATE SET reserved = quota_days.reserved + excluded.reserved`, day, amount);
      return 'allowed';
    });
    if (pruning) this.#prunedDay = day;
    return result;
  }
}
