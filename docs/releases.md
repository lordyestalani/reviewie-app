# Reviewie release record

The public Git history starts at the [transfer snapshot](https://github.com/lordyestalani/reviewie-app/commit/a5de3d8527a027711030fd151c058233bb212910). Earlier evaluation hashes belong to the original development repository. The public checkout contains the observed results in its reports. The earlier commit objects are unavailable here, so the transfer snapshot provides a reproducible starting point without asserting a one-to-one historical mapping.

| Recorded milestone | Evidence |
| --- | --- |
| Hosted quiz results and steadier layout, original revision 34502df | [Deployment verification](evaluation/milestone-3.md#quiz-results-and-layout-release) |
| Hosted audit remediation, original revision 08ac3c6 | [Deployment verification](evaluation/milestone-3.md#30-november-2026-fourth-audit-release) |
| Storage, scheduling, and recovery, public tip fd5daae | [Revision](https://github.com/lordyestalani/reviewie-app/commit/fd5daae) and [backup format](plans/portable-backups.md) |
| Accuracy benchmark and deterministic fixes, public tip 281ffab | [Revision](https://github.com/lordyestalani/reviewie-app/commit/281ffab) and [findings](evaluation/accuracy-findings.md) |
| Browser refactor and storage benchmark | [View extraction revision](https://github.com/lordyestalani/reviewie-app/commit/6d29428) and [performance results](evaluation/storage-performance.md) |

## Record a build

Use a clean checkout and the pinned lockfile. Build the regular site before the scoped demo. The scoped build becomes the contents of dist.

~~~sh
npm ci
npm run build
npm run build:demo
node evaluation/release-manifest.mjs
npx --no-install wrangler deploy --config wrangler.demo.json --dry-run
~~~

The manifest identifies the Git SHA, working-tree state, Node version, lockfile and checked-in demo configuration hashes, entry JavaScript and CSS hashes, and browser storage and processing versions. CI records this metadata beside a fresh scoped build. The manifest contains filenames and hashes, with no private route or credential values.

The database version governs IndexedDB migrations. The extraction, template, generation and verification versions are part of each saved section key. Increment the affected processing version when changed rules would make an earlier section or candidate unsafe to reuse. Retry under the new key and preserve already saved cards, including learner corrections. The browser refactor preserves both the database version and the current section keys.

Keep the build manifest with sanitized [deployment evidence](evaluation/milestone-3.md) when an authorized deployment occurs. Record the Worker version and verified asset hashes there. A verified local build or dry run is a release candidate.
