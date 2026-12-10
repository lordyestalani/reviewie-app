# Release build and recovery

## Rehearse the build

Use the same clean Git revision on Windows and Linux with the pinned Node version. Run `npm ci`, `npm run check`, `npm run build` and then `npm run build:demo`. Record the scoped assets with `node evaluation/release-manifest.mjs` and compare the entry JavaScript and CSS hashes. Run `npx --no-install wrangler deploy --config wrangler.demo.json --dry-run` and the built scoped browser check in `e2e/quiz-demo.spec.ts`. Use synthetic material with the simulated provider.

The routing tests check the scoped entry, assets, noindex and no-referrer, and reject the public root and unscoped API. Use the candidate’s JavaScript, CSS and Worker together. Keep the private path and account settings outside Git.

## Recover a release

1. The account owner records the active version and known-good Git revision privately before an authorized release. Keep the same Worker, bound quota ledger and private route. Check the Git manifest, migration history and processing versions.
2. Before switching versions, export a backup with the original PDF if possible. Verify the candidate and rollback target can read the saved database and backup format. Rollback changes the Worker and assets. It leaves connected data and browser IndexedDB in place. A target with an incompatible schema requires a forward fix or a separate restore rehearsal.
3. For a real incident, the owner may select a compatible previous version under Workers & Pages → Worker → Deployments → Rollback, or use `wrangler rollback <VERSION_ID> --config wrangler.demo.json`. A version must remain available and its bindings must still be compatible. If rollback is unavailable, rebuild the known-good Git revision and prepare it for a separately approved deployment. [Cloudflare rollback limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
4. Reload at the original origin after rollout. Verify the served entry hashes and scoped health. Confirm root and unscoped requests still return 404. Open a restored or existing reviewer and follow a citation before declaring recovery. Do not clear browser storage to resolve a stale asset without offering an export first.

The rehearsal uses the checked-in configuration with a synthetic scope. It does not deploy, change the hosted account, or report a currently active Worker version.

## Rehearsal evidence

Fresh Windows and Linux lockfile installs of `9fb76d6129cafe41a05205d1d20e52ccf0cda7ec` built matching scoped entry files.

| Asset | SHA-256 |
| --- | --- |
| `assets/index-J_bEAtmj.js` | `272a970572ca8b49851626a411dbc2044aa3f6ed5d0865a2d0a294d83ebdf395` |
| `assets/index-Bp2Co4i1.css` | `a12605bf45ca1ac9c8f86199e363e3a36151dbd705004849f7cca769d4c4b8ac` |

The Windows checkout used CRLF for the lockfile and Wrangler configuration. Their hashes matched the Linux manifest after normalizing those two text inputs to LF. The compiled asset hashes matched byte for byte. Both Wrangler dry runs passed. The scoped Chromium demo and four backup browser cases passed.

In a separate offline rehearsal, a Chromium profile saved a typed draft on the candidate and reopened the previous frontend from `14cca78` at the same origin with the draft intact. It then rated the card on the previous build. Reopening the candidate resumed the advanced queue and opened the citation. Both builds use the same database version, backup format and processing versions. The hosted rollback was not exercised. [Linux verification](https://github.com/lordyestalani/reviewie-app/actions/runs/48514230809)
