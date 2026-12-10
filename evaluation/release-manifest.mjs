import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { processingVersions } from '../web/checkpoints.ts';
import { reviewerDatabaseVersion } from '../web/storage.ts';

const root = new URL('../', import.meta.url);
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const checksum = async name => createHash('sha256').update(await readFile(new URL(name, root))).digest('hex');
const entry = await readFile(new URL('dist/index.html', root), 'utf8');
const assets = [...entry.matchAll(/(?:src|href)="\.\/(assets\/index-[\w-]+\.(?:js|css))"/gu)]
  .map(([, name]) => name);
if (assets.length !== 2 || !assets.some(asset => asset.endsWith('.js')) || !assets.some(asset => asset.endsWith('.css'))) {
  throw new Error('Build the scoped demo before recording provenance');
}

console.log(JSON.stringify({
  revision: git(['rev-parse', 'HEAD']),
  dirty: Boolean(git(['status', '--porcelain'])),
  node: process.versions.node,
  lockfileSha256: await checksum('package-lock.json'),
  demoConfigSha256: await checksum('wrangler.demo.json'),
  databaseVersion: reviewerDatabaseVersion,
  processingVersions,
  assets: Object.fromEntries(await Promise.all(assets.map(async name => [name, await checksum('dist/' + name)]))),
}, null, 2));
