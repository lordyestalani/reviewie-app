import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readCard, type Card } from '../src/contracts.ts';
import { runTrial, type Mode, type Transport } from './runner.ts';
import { fixtureProvider } from './simulate.ts';
import { loadSource, sha256, type SourceDocument } from './source.ts';

const root = new URL('../', import.meta.url);
const local = new URL('../.local/phase2/', import.meta.url);
const corpus = JSON.parse(await readFile(new URL('corpus.json', import.meta.url), 'utf8')) as { documents: SourceDocument[] };
const { values } = parseArgs({ options: {
  document: { type: 'string' }, mode: { type: 'string', default: 'local' },
  trial: { type: 'string', default: '1' }, 'retry-page': { type: 'string' },
  'live-port': { type: 'string' }, 'max-posts': { type: 'string' }, holdout: { type: 'boolean' },
} });
const document = corpus.documents.find(doc => doc.id === values.document);
const mode = values.mode as Mode;
const trial = Number(values.trial);
const retryPage = values['retry-page'] === undefined ? undefined : Number(values['retry-page']);
if (!document || !['local', 'enrichment', 'direct', 'direct-quiz'].includes(mode)
  || !Number.isSafeInteger(trial) || trial < 1
  || (retryPage !== undefined && (!Number.isSafeInteger(retryPage) || retryPage < 1))) {
  throw new Error('Select a corpus document, valid mode, and positive trial and retry numbers');
}
if (document.split === 'holdout' && !values.holdout) throw new Error('The holdout is reserved for final evaluation');
const port = Number(values['live-port']);
const maxPosts = Number(values['max-posts']);
const live = values['live-port'] !== undefined;
if (live && (!Number.isSafeInteger(port) || port < 1024 || port > 65535
  || !Number.isSafeInteger(maxPosts) || maxPosts < 1 || maxPosts > 10)) {
  throw new Error('A live trial requires an explicit loopback Worker port and a post limit from 1 to 10');
}
const transport: Transport = live ? async input => {
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/api/generate', {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: AbortSignal.timeout(180_000),
    });
    return { status: response.status, body: await response.json().catch(() => undefined) };
  } catch { return { status: 0, body: undefined }; }
} : fixtureProvider;

const prefix = [document.id, mode, live ? 'live' : 'simulated', trial, retryPage ? 'retry-' + retryPage : 'cold'].join('-');
await mkdir(local, { recursive: true });
const capture = new URL(prefix + '.cards.jsonl', local);
if (existsSync(capture)) throw new Error('Choose an unused trial number to preserve prior captures');
let seedCards: Card[] | undefined;
if (retryPage !== undefined) {
  const cold = new URL(prefix.replace(/-retry-\d+$/u, '-cold') + '.cards.jsonl', local);
  const last = (await readFile(cold, 'utf8')).trim().split('\n').at(-1);
  const saved: unknown = JSON.parse(last || '[]');
  if (!Array.isArray(saved)) throw new Error('The cold capture is invalid');
  seedCards = saved.map(readCard).filter((card): card is Card => !!card);
}
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const dirty = !!execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim();
const fingerprint = async (paths: string[]) => sha256(Buffer.concat(await Promise.all(paths.map(path => readFile(new URL(path, root))))));
const versions = {
  prompts: await fingerprint(['src/inference.ts']),
  processing: await fingerprint(['src/worker.ts','src/contracts.ts','web/checkpoints.ts','web/pdf.ts','web/local-cards.ts','web/study.ts']),
};
const extractionStart = performance.now();
// Only the clear diagram is included in the approved live material.
const { pages, digest } = await loadSource(document, local, !live);
const extractionMs = Math.round(performance.now() - extractionStart);
const { summary } = await runTrial({ id: document.id, pages, mode, trial, digest, revision, retryPage, seedCards, versions, transport, maxRequests: live ? maxPosts : undefined,
  save: async cards => appendFile(capture, JSON.stringify(cards) + '\n', 'utf8') });
const result = { ...summary, simulated: !live, dirty, extractionMs,
  firstUsableSaveMs: summary.firstUsableSaveMs === null ? null : summary.firstUsableSaveMs + extractionMs,
  completionMs: summary.completionMs + extractionMs };
await writeFile(new URL(prefix + '.summary.json', local), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(result));
