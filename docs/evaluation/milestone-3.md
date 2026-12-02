# Milestone 3 unlisted demo

The unlisted demo is deployed on Workers Free. Commit `8f72a4d` is the offline implementation checkpoint. The app can still run locally with the operator’s own Worker and allowance.

## Verified offline

- The Worker handles requests before Static Assets. It serves only the secret path with its trailing slash, the scoped API routes, and scoped compiled assets. Tests reject the public root, unscoped API, direct bundle paths, and unknown paths. The served page asks crawlers to exclude it and suppresses the referring URL.
- A single SQLite Durable Object reserves up to 6,000 Neurons per UTC day across visitors. Each inference is reserved before dispatch. The estimate uses twice the UTF-8 text size, a 2,048-token framing margin, 4,096 more per image, and the call’s completion token cap. Rates round up from Cloudflare’s published 9,091 input and 27,273 output Neurons per million tokens. Provider usage can vary. Workers Free enforces the independent 10,000-Neuron daily account limit. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Gemma 4 vision token budgets](https://gemma.ai/get-started/capabilities/vision/#variable-resolution-and-token-budgets)
- The native Workerd SQLite check raced two reservations against the last 50 units. One succeeded and one was denied. Unit fixtures also cover provider exhaustion, duplicate submission across UTC rollover, counter failure, and a timed-out inference retaining its reservation against the original day. The ledger stores only opaque request IDs, UTC dates, reserved totals, and pause flags.
- The nested production bundle opened and served the sample and a synthetic PDF reviewer with simulated inference. The browser fixtures check that allowance failures leave local practice usable.
- All 33 unit tests, nine browser scenarios, and the TypeScript and Svelte checks passed. The production bundle and Wrangler dry run passed. The dry run found 215 asset files and the expected AI, SQLite Durable Object, and Assets bindings.

## Deployment

Keep the demo on Workers Free. Verify the account has no active paid Workers subscription, and check that the intended Worker name already exists for an update. Workers Free allows 100,000 Worker requests per day, 100,000 Durable Object requests per day, and 20,000 static files per version. SQLite storage uses the plan’s included daily limits. `run_worker_first` keeps the path gate active even when the account reaches the Worker request limit. The configuration disables previews and automatic request telemetry. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Static assets limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

Build with `npm run build:demo`. Configure the account using Wrangler authorization with Workers deployment permissions. Generate a random hexadecimal path of at least 32 characters and place it in a private JSON file with the key `DEMO_PATH`. Deploy with the command below. Keep the secret file and resulting shared URL out of Git and public navigation. Use the same Worker name and migration history for updates so the quota stays intact. [Wrangler secret deployment](https://developers.cloudflare.com/workers/configuration/secrets/#upload-secrets-alongside-code)

```sh
npx --no-install wrangler deploy --config wrangler.demo.json --secrets-file <private-secret-file>
```

## Hosted diagnostics

Cloudflare rejected the binding with error `10089` because Analytics Engine needs activation on this account. The dashboard redirected to sign-in. The deployable configuration omits the optional binding until the owner enables it. In the Cloudflare dashboard, select the existing account, open **Workers & Pages → Analytics Engine**, and select **Enable Analytics Engine** while staying on Workers Free. Then add the following setting to `wrangler.demo.json` and redeploy the existing Worker. [Analytics Engine setup](https://developers.cloudflare.com/analytics/analytics-engine/get-started/) · [Cloudflare activation error](https://github.com/cloudflare/workers-sdk/issues/5940)

```json
"analytics_engine_datasets": [{ "binding": "DIAGNOSTICS", "dataset": "reviewie_demo_diagnostics" }]
```

With the binding enabled, the Worker emits one point per scoped API invocation. `index1` is the fixed value `api`, `blob1` is `health`, `generate`, or `feedback`, and `double1` through `double5` are HTTP status, elapsed milliseconds, request size rounded up in KiB (`-1` when absent, capped at 8,192), provider failure, and quota blocking. A quota block can reflect exhaustion, a pause, or an unavailable ledger. A `200` can include a provider failure on one page. The app sends no URL, headers, identifiers, raw errors, or learner content to the dataset. The Free allowance includes 100,000 writes and 10,000 read queries per day. [Analytics Engine pricing](https://developers.cloudflare.com/analytics/analytics-engine/pricing/)

In Workers & Pages, open the demo Worker and keep Workers Logs, invocation logs, traces, Issues, and Logpush off. Cloudflare’s automatic request events can include the URL, and query-string redaction leaves the path intact. The checked-in Wrangler settings carry these choices across deployments. For dataset inspection, create an account-restricted custom API token under **My Profile → API Tokens → Create Token → Create Custom Token** with **Account → Account Analytics → Read**. Query the account’s Analytics Engine SQL endpoint with that token stored locally. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) · [Workers traces](https://developers.cloudflare.com/workers/observability/traces/) · [Analytics Engine SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/)

A dashboard prompt to copy an `observability` block manages Workers Logs, traces, and Issues. The Analytics Engine setup uses the separate `analytics_engine_datasets` binding shown above.

```sql
SELECT timestamp, index1, blob1, double1, double2, double3, double4, double5
FROM reviewie_demo_diagnostics
WHERE timestamp >= NOW() - INTERVAL '1' HOUR
ORDER BY timestamp DESC LIMIT 10
```

## Live acceptance

On 27 November 2026 in Manila, the scoped entry and compiled bundle returned `200`. The public root, direct index and bundle, unrelated paths, and the unscoped generation endpoint returned `404`. The served page returned `X-Robots-Tag: noindex, nofollow, noarchive` and `Referrer-Policy: no-referrer`.

Edge opened the butterfly sample and applied a self-rating. The upload flow sent the approved extracted text from synthetic physical page 8 in one generation request. It returned one card citing that page and no failed pages. The Worker reported one model call, 354 input tokens, 132 output tokens, and 6.82 Neurons. Edge rendered page 8 from the browser’s PDF and completed the uploaded reviewer with self-review. A replay with the same request ID returned `409`. The private URL and secret are kept outside Git.

## Audit follow-up

On 27 November 2026 the owner account check found no subscription and confirmed that Gemma 4 was listed. The updated deployment passed the private entry, indexing headers, and unscoped route checks. Edge sent four synthetic PDF pages with rendered images in one request. Generation and verification made eight calls, reporting 82.98 Neurons against 1,345 reserved. The typed feedback call reported 3.26 Neurons against 64 reserved. A separate local Workerd check confirmed that above-reservation usage is applied once to its original UTC day and that the shared pause is visible in scoped health. [Audit remediation and live results](../audits/first-audit.md#remediation)

## Remaining gaps

- If persisting a provider pause fails twice, the handling isolate stops asking for inference until the UTC day changes. A different isolate might try again after the counter becomes reachable. The account’s Workers Free ceiling still applies.
- An unlisted link can be forwarded. Search exclusion headers ask crawlers not to index it.
- The limit race and simulated provider exhaustion were tested locally, where the last reservation can be set deliberately. The live follow-up measured one four-page vision batch. Sustained traffic remains unmeasured.

## 29 November 2026 release

The existing demo was redeployed from `43ade381cfd14a58abc01430116ed4179f7be48f`, including the wider-evidence retry and parent-objective fixes. Cloudflare confirmed the updated Worker served 100% of traffic. The account check found no paid subscription. The existing Worker name, secret path, quota namespace, AI binding and Assets binding were retained.

The clean release installed with `npm ci` from the committed lockfile on Node 24.20.0. TypeScript and Svelte checks, all 73 Node tests, all 37 pinned Chromium tests, both builds, and the Wrangler dry run passed. Browser coverage included widened evidence, unchanged evidence, quota recovery and the Vite restart. The final deployment configuration differed only by removal of the optional Analytics Engine binding and documentation. The application and lockfile matched the tested revision, the final configuration passed its own dry run, and the demo assets were rebuilt immediately before deployment.

The private entry served `index-CgydZRqE.js` with the same SHA-256 as the fresh build, `ee8ee5893f251675da91232061bbc8cb28f6a699cc92c2f015ee260b57ee82bd`. Scoped health returned `200` and ready. The entry sent no-index and no-referrer headers. The public root, unscoped API, direct unscoped index and bundle, and an unknown scoped route returned `404`.

A fresh Chromium context uploaded an invented four-page PDF using the normal reviewer flow. It sent one generation POST for physical pages 1–4 with no image data. The response was `200` after 88.8 seconds, with three study cards and three verified choices on each page and zero failed pages. The browser matched a returned card to its question, opened its citation, and rendered physical page 1. The shared ledger reserved 1,270 Neurons across eight calls. Workers AI reported 144.24 Neurons. No follow-up inference was needed.

The live settings API reported Logpush disabled, zero tail consumers, and no active observability configuration or Analytics Engine binding. The harmless scoped health probe reached the release. The Analytics Engine SQL endpoint returned `403` with the current credential, and the unified Analytics SQL endpoint returned `200` with zero rows. Local tests captured the allowed diagnostic fields, but live collection is pending account activation. The dashboard instructions above preserve the unlisted path. Milestone 4 remains open for an independent operator.

The activation retry passed the demo build and Wrangler dry run, and the account still had no paid subscription. Cloudflare returned `10089` again before publishing a new version. The live settings had invocation logs, traces, and Issues enabled individually. The script settings API restored the checked-in privacy settings without changing the active version. A fresh read confirmed automatic observability and Logpush were off. Scoped health returned `200`, and the public root and unscoped health returned `404`. Whether the dashboard settings had previously resulted in stored events was not checked.

## PDF upload isolation

A hosted Cool Frog Facts reproduction sent pages 1–4 with images in a single 2.78 MB request. It received HTTP `200` after about 98 seconds, with nine cards across pages 1–2 and `invalid_model_output` on pages 3–4. A separate page 5 request returned five cards. The learner's earlier “local Worker could not be reached” message does not establish a browser timeout, and the older API response does not identify which model step failed on pages 3–4.

The browser now sends image pages individually and groups up to four consecutive text-only pages. Requests run in physical order with the verified concepts from earlier requests. Each response is saved before the next request starts, and the progress panel shows the current preparation or AI request. A valid per-page result can report malformed card generation or source verification separately. The browser keeps saved verification candidates and never resends page requests automatically. If the browser stops mid-run, the saved reviewer distinguishes a potentially submitted request from a page still waiting to be sent.

Deployed `b1f06bea68c543914bef75241c066a7f2d95d7f4` from a clean, verified `origin/main` checkout. Cloudflare confirmed the updated Worker served 100% of traffic. The free plan, secret route, AI and quota bindings, and telemetry settings were preserved. The served `index-JR3H7OWr.js` matched the freshly built SHA-256 `92b14a4ed9fbf6fdf1865a50699342211fd62184278640791fbb838fa638a340`. Scoped health returned `200`. The public root, unscoped API and direct bundle returned `404`.

A fresh hosted Chromium context selected physical pages 1–5 from an invented PDF with graphics on pages 3 and 5.

| POST pages | Pages with images | HTTP | Time | Verified study cards / quiz choices |
| --- | --- | --- | --- | --- |
| 1–2 | None | 200 | 39.4 s | One of each on each page |
| 3 | 3 | 200 | 1.6 s | 0 / 0 |
| 4 | None | 200 | 7.2 s | 1 / 1 |
| 5 | 5 | 200 | 2.8 s | 0 / 0 |

The browser rendered the cited physical page 1 for a returned card. The Worker reported zero failed pages, including the two image requests that returned no cards. There was no follow-up POST. Eight model calls reported 82.51 Neurons against 1,378 reserved.

The lockfile install, type and Svelte checks, 73 unit tests, 44 Chromium tests, both builds, and Wrangler dry run passed. The deterministic tests cover malformed generation and verification, a four-image upload with partial failure, retry after reload with saved proposals, and progress already visible while another request is pending. This synthetic run leaves quiz and card yield on the original handout unverified. Cool Frog Facts was not sent again. The earlier learner browser failure remains undiagnosed. Milestone 4 remains open for an independent operator.

## Quiz results and layout release

Deployed `34502dfc9203af1e738be738c5f70113dd57cb15` from a clean checkout of the fetched `origin/main` tip. Cloudflare confirmed the updated Worker served 100% of traffic. The existing private route, bindings, and Durable Object quota namespace were preserved. Automatic observability and Logpush remained off, and the account had no paid subscription.

The Node 24.20.0 lockfile install, TypeScript and Svelte checks, 73 unit tests, and 48 pinned Chromium tests passed. The regular build ran before the scoped demo build. The Wrangler dry run passed before uploading the Worker and those demo assets together.

The live private entry referenced the same JavaScript and CSS as the clean demo build. The downloaded files matched the local SHA-256 hashes.

| Asset | SHA-256 |
| --- | --- |
| `index-C8xuaoZg.js` | `09a01f05a20ababda2e867cbfec47ffe04f090e2546c32a3549519c6d4aa5802` |
| `index-BT8eUPSR.css` | `b071e53b5c444e3bfc3af3d0a5e8d71c63634c45d82cc1fa918237b6777c94da` |

Scoped health returned `200` and ready. The public root, unscoped health, and unscoped generation POST returned `404`. The private entry retained its no-index and no-referrer headers.

Fresh desktop and mobile Chromium contexts opened the bundled butterfly sample. Practice showed a visible red **Incorrect** label and border on the wrong choice, and a green **Correct** label and border on the key. Mock exam grading and source evidence stayed hidden before confirmed submission, including in the accessibility tree. After one wrong answer and one blank, the score stayed at `0 / 2` while the learner switched between the incorrect and unanswered results and opened source page 1.

At 1280 px the consecutive questions wrapped to one and three lines. At 360 px they wrapped to two and three lines. The card position and width, stem alignment, and Submit button position matched across the two questions at each width. Both browser sessions issued zero POSTs and used no PDFs or AI calls. Milestone 4 remains open for an independent tester.

## 30 November 2026 fourth-audit release

Deployed main revision `08ac3c6` to the existing unlisted Worker. The preflight confirmed the Worker already existed and the target account reported zero subscriptions. Both served entry assets matched the fresh scoped build and the hashes in the [fourth audit](../audits/fourth-audit.md).

Scoped health returned HTTP 200 and reported ready. The public root and unscoped API checks returned 404. Fresh Chromium sessions at 1280 px and 360 px completed the butterfly practice and exam checks, including grading labels, hidden pre-submit answers, missed-item navigation, physical page 1 citation, and stable card and Submit positions. The browser sample issued zero POSTs. Live PDF inference was outside this release smoke test.

One known limitation remains in generated quizzes. A timing question about mutually exclusive signal lamps can lose its verified choice when option labels begin with “When the.” The deterministic filter can treat different subjects as overlapping conditions even when the citation explicitly rules out both distractors.
