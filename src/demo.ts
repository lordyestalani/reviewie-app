import { record } from './contracts.ts';
import { routeDemo } from './demo-routes.ts';
import { feedbackInput, model, ProviderNotStartedError, providerUnavailable, type AiBinding } from './inference.ts';
import { dailyNeuronLimit, type QuotaNamespace } from './quota.ts';
import worker, { InsufficientAllowanceError, ProviderTimeoutError, type Env } from './worker.ts';

export { DemoQuota } from './quota.ts';

type Diagnostics = { writeDataPoint(point: { indexes: string[]; blobs: string[]; doubles: number[] }): void };
type ApiOutcome = { providerFailed: boolean; quotaBlocked: boolean };
export type DemoEnv = Env & Parameters<typeof routeDemo>[1] & { QUOTA?: QuotaNamespace; DIAGNOSTICS?: Diagnostics };

const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const utcDate = /^\d{4}-\d{2}-\d{2}$/u;
const providerTimeout = 60_000;
let unpersistedPauseDay = '';

type AiStatus = 'ready' | 'paused' | 'unavailable';

export function reservationCost(input: Parameters<AiBinding['run']>[1]) {
  let inputTokens = 2_048;
  for (const message of input.messages) {
    if (typeof message.content === 'string') inputTokens += 2 * encoder.encode(message.content).byteLength;
    else for (const part of message.content) {
      inputTokens += part.type === 'text' ? 2 * encoder.encode(part.text).byteLength : 4_096;
    }
  }
  // Round the model's published 9091/27273 Neurons per million tokens upward.
  return Math.ceil(inputTokens * 0.0092 + input.max_completion_tokens * 0.0274);
}

// Feedback with the shortest accepted fields sets a lower bound for a reservation.
const minimumReservation = reservationCost(feedbackInput({
  page: 1, concept: 'a', question: 'a', explanation: 'a', expectedIdeas: ['a'],
  evidence: { kind: 'text', quote: 'a' },
}, 'a'));

function tokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function providerUsage(outcome: unknown) {
  const usage = record(record(outcome)?.usage);
  const neurons = usage?.neurons;
  const reported = typeof neurons === 'number' && Number.isFinite(neurons) && neurons >= 0 ? neurons : undefined;
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;
  const fromTokens = tokenCount(input) && tokenCount(output) ? input * 0.009091 + output * 0.027273 : undefined;
  if (reported !== undefined || fromTokens !== undefined) return Math.ceil(Math.max(reported ?? 0, fromTokens ?? 0));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function allowanceStatus(quota?: QuotaNamespace): Promise<AiStatus> {
  if (!quota) return 'unavailable';
  if (unpersistedPauseDay === today()) return 'paused';
  try {
    const response = await quota.getByName('shared').fetch(new Request('https://quota.internal/status'));
    if (!response.ok) return 'unavailable';
    const status = record(await response.json());
    if (!tokenCount(status?.remaining) || typeof status.paused !== 'boolean') return 'unavailable';
    return status.paused || status.remaining < minimumReservation ? 'paused' : 'ready';
  } catch {
    return 'unavailable';
  }
}

function stopped() {
  return Object.assign(new ProviderNotStartedError('The demo AI allowance is unavailable.'), { status: 429 });
}

async function inferWithTimeout(ai: AiBinding, ...args: Parameters<AiBinding['run']>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.run(...args),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ProviderTimeoutError('Workers AI timed out.')), providerTimeout);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function providerExhausted(error: unknown) {
  const code = String(record(error)?.code ?? '');
  const message = String(record(error)?.message ?? error);
  if (code === '3040' || /\b3040\b|out of capacity/iu.test(message)) return false;
  return code === '3036' || /\b3036\b/u.test(message) || providerUnavailable(error);
}

async function api(request: Request, env: DemoEnv, outcome: ApiOutcome) {
  if (request.method === 'GET' && new URL(request.url).pathname === '/api/health') {
    const aiConfigured = Boolean(env.AI && env.QUOTA);
    const aiStatus = await allowanceStatus(env.AI ? env.QUOTA : undefined);
    return Response.json({ ok: true, aiConfigured, aiStatus, model });
  }
  if (request.method !== 'POST') return worker.fetch(request, { AI: env.AI && env.QUOTA ? env.AI : undefined });

  const requestId = request.headers.get('X-Reviewie-Request-Id');
  if (!requestId || !uuid.test(requestId)) return Response.json({ error: 'invalid_request_id' }, { status: 400 });
  const ai = env.AI;
  const quota = env.QUOTA;
  if (!ai || !quota) {
    outcome.quotaBlocked = !quota;
    return worker.fetch(request, {});
  }

  let ordinal = 0;
  let reserved = 0;
  let duplicate = false;
  let blocked = false;
  const metered: AiBinding = {
    async run(name, input) {
      if (blocked || unpersistedPauseDay === today()) {
        outcome.quotaBlocked = true;
        throw stopped();
      }
      if (name !== model) throw stopped();
      const id = `${requestId}:${ordinal++}`;
      const amount = reservationCost(input);
      let stub: ReturnType<QuotaNamespace['getByName']>;
      let decision;
      try {
        stub = quota.getByName('shared');
        const response = await stub.fetch(new Request('https://quota.internal/reserve', {
          method: 'POST', body: JSON.stringify({ id, amount }),
        }));
        if (response.ok) decision = record(await response.json());
      } catch {
        outcome.quotaBlocked = true;
        throw stopped();
      }
      if (decision?.result === 'duplicate') duplicate = true;
      if (decision?.result === 'exhausted' && await allowanceStatus(quota) === 'ready') {
        outcome.quotaBlocked = true;
        throw new InsufficientAllowanceError('The remaining demo allowance cannot cover this call.');
      }
      if (decision?.result !== 'allowed' || typeof decision.day !== 'string' || !utcDate.test(decision.day)) {
        if (!duplicate) outcome.quotaBlocked = true;
        throw stopped();
      }
      reserved += amount;
      const day = decision.day;
      const pause = async (extra = 0) => {
        blocked = true;
        if (day > unpersistedPauseDay) unpersistedPauseDay = day;
        const route = extra > 0 ? 'overage' : 'pause';
        const details = extra > 0 ? { id, extra } : { day };
        // Durable Object stubs may stay broken after a connection error. Get a fresh stub for a retry.
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await quota.getByName('shared').fetch(new Request(`https://quota.internal/${route}`, {
              method: 'POST', body: JSON.stringify(details),
            }));
            if (response.ok) {
              if (unpersistedPauseDay === day) unpersistedPauseDay = '';
              break;
            }
          } catch { /* Keep the isolate paused if both persistence attempts fail. */ }
        }
      };
      try {
        const outcome = await inferWithTimeout(ai, name, input);
        const used = providerUsage(outcome);
        if (used !== undefined) {
          if (used > amount) await pause(Math.min(used - amount, dailyNeuronLimit));
          else {
            try {
              await stub.fetch(new Request('https://quota.internal/settle', {
                method: 'POST', body: JSON.stringify({ id, used }),
              }));
            } catch { /* Keep the original hold if settlement cannot be recorded. */ }
          }
        }
        return outcome;
      } catch (error) {
        outcome.providerFailed = true;
        if (providerExhausted(error)) await pause();
        throw error;
      }
    },
  };

  const processed = await worker.fetch(request, { AI: metered, QUIZ_GENERATION: env.QUIZ_GENERATION });
  const response = duplicate ? Response.json({ error: 'duplicate_request' }, { status: 409 }) : processed;
  if (reserved > 0) response.headers.set('X-Reviewie-Reserved-Neurons', String(reserved));
  return response;
}

async function observedApi(request: Request, env: DemoEnv) {
  const started = Date.now();
  const outcome = { providerFailed: false, quotaBlocked: false };
  let status = 500;
  try {
    const response = await api(request, env, outcome);
    status = response.status;
    return response;
  } finally {
    // routeDemo passes only recognized API paths. Store a fixed label and numeric fields.
    const path = new URL(request.url).pathname;
    const operation = path === '/api/health' ? 'health' : path === '/api/generate' ? 'generate' : 'feedback';
    const length = request.headers.get('Content-Length');
    const sizeKiB = length !== null && /^\d{1,10}$/u.test(length) ? Math.min(8192, Math.ceil(Number(length) / 1024)) : -1;
    try {
      env.DIAGNOSTICS?.writeDataPoint({ indexes: ['api'], blobs: [operation],
        doubles: [status, Math.max(0, Date.now() - started), sizeKiB, Number(outcome.providerFailed), Number(outcome.quotaBlocked)] });
    } catch { /* Diagnostics must not affect the API response. */ }
  }
}

export default {
  fetch(request: Request, env: DemoEnv) {
    return routeDemo(request, env, scoped => observedApi(scoped, env));
  },
};
