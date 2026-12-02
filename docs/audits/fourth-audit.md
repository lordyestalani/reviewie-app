# Reviewie fourth full audit

29 November 2026 · Asia/Manila

**Release verdict.** Keep the unlisted demo available for the sample and saved review. Address exam save acknowledgment, table extraction, and missing page outcomes before broadening PDF-upload distribution. The authored sample, local grading, physical citations, image isolation, and revision-checked storage worked in the exercised flows.

**Highest-impact findings.** A reload can lose an exam selection and cursor after the screen shows the next question. A readable two-column table can lose its row relationships before inference. A reviewer can hide selected pages that contributed no cards. A live verified quiz choice admitted a potentially correct distractor.

**Most important uncertainty.** The hosted mixed upload produced persisted study material from its text page. The shared allowance rejected both image requests before provider inference. Current hosted vision quality and latency remain open. Keep Milestone 4 open for a human operator connecting their own Workers Free account. [Milestone acceptance](../../IMPLEMENTATION.md) · [Rehearsal record](../evaluation/milestone-4.md)

## Identity

| Item | Verified evidence |
| --- | --- |
| Audited main | GitHub `refs/heads/main` and a direct authenticated clean clone both reported `d6a412c99f03955890a1cd5f10b180eef2fc5e36`. The working checkout was clean at the start. |
| Production code | `34502dfc9203af1e738be738c5f70113dd57cb15`. The audited tip adds 19 lines in one evaluation document without changing application code, configuration or dependencies. [Release note](../evaluation/milestone-3.md#quiz-results-and-layout-release) |
| Active version | Read-only Cloudflare queries confirmed the active version served 100% of traffic, with the unchanged quota namespace. The account subscription endpoint returned zero subscriptions. |
| Environment | Windows NT 10.0.26200 x64, Git 2.48.1.windows.1, Node 24.20.0, npm 11.19.0, Wrangler 4.168.0, Playwright 1.65.1 with Chromium 159.0.8154.6, and Edge 158.0.4370.45 for independent probes. |
| Scope | The [project reference](../../PROJECT.md), [milestones](../../IMPLEMENTATION.md), and [approved quiz feature](../plans/feature.md) govern acceptance. The early design and plan are historical. Only the report changes tracked files. |

## Material findings

### 1. High · Immediate reload can lose exam progress

**Confirmed with a delayed storage probe.** Start a three-question exam and let its initial save finish. Delay IndexedDB open callbacks by 500 ms, select an answer, choose **Next question**, and reload when question two appears. The browser returned to question one with the selection cleared. The control run waited until the save indicator cleared and resumed at question two. The screen advances optimistically and the normal saving text is visually hidden during quizzes. A learner can reasonably believe that a selection visible before navigation was saved. The unmodified Linux CI test failed expecting question two after immediate reload. It passed on Windows in the full suite and six focused repetitions. The controlled probe establishes the failure mode. The CI failure's exact cause remains unconfirmed. [Save and queue](../../web/App.svelte#L114) · [Visually hidden status](../../web/App.svelte#L740) · [CI assertion](../../e2e/quiz.spec.ts#L160)

**Fix and acceptance.** Show visible pending and committed states. Acknowledge durable navigation after the transaction finishes, with existing conflict and save-failure recovery. Delay writes in a browser test. Reload after the acknowledgment and require the committed answer and cursor. Test the pending state and failed-write recovery separately.

### 2. High · Long table cells can lose their row pairing

**Confirmed at extraction.** Read a synthetic 1,060-byte PDF with two aligned columns, a header and three equipment rows, and cells at least 28 characters long. The expected text pairs each label with its restriction. The browser extracted the entire left column followed by the right, with no page image. The locker label and its two-tile limit arrived in separate blocks. The prose heuristic classified the geometry by length and alignment. A contiguous quote spanning one expected pair would also include unrelated cells. That undermines the grounding contract before the model is called. No inference was used in this probe. [Layout heuristic](../../web/pdf.ts#L33) · [Image detection](../../web/pdf.ts#L104) · [Exact quote instruction](../../src/inference.ts#L16) · [Existing tests](../../test/pdf.test.ts#L37)

**Fix and acceptance.** Preserve row structure in ambiguous aligned blocks with table characteristics. Test a long-cell table alongside actual two-column prose. Assert all table pairings at the request boundary and verify that a citation preserves the relevant row and heading without another row's value. Use image fallback only when needed under the existing full-page disclosure.

### 3. Medium · Completed uploads can hide an unrepresented page

**Confirmed in the browser.** Select pages 8–11 with images on 9 and 10. Return valid HTTP 200 with zero candidates for page 9 and one card per other page. The reviewer showed three cards and four selected pages. The generation panel disappeared. Reload left no explanation for page 9. The previous hosted release observed two image pages with this same valid zero-card response shape. All-rejected pages now have a separate retryable failure. A completed page that duplicated earlier material and one that supplied no viable proposal still look alike to a learner. [Worker page result](../../src/worker.ts#L97) · [Browser response mapping](../../web/api.ts#L126) · [Generation UI](../../web/App.svelte#L743) · [Prior hosted result](../evaluation/milestone-3.md#pdf-upload-isolation)

**Fix and acceptance.** Save compact page outcomes and show them after completion. Keep separate explanations for cards saved, already covered, no viable proposal, and failed. Use a fixture with an empty figure, a duplicate-only page and rejected verification. Reload and assert that each is distinguishable and successful groups stay out of retry.

### 4. Medium · A live verified item overstated its source and admitted a plausible second answer

**Confirmed in one local live result.** Generate from the wrapped conceptual fixture below. The source says air escapes while the vent is open. The retained explanation added exclusivity. The retained stem asked when air escapes, with “when the wax is hardening” among the distractors. The passage does not rule out wax hardening while the vent is still open. The selected key is best supported, but the stem and evidence do not establish the approved single-answer standard. All three variants tested their parent objectives. This is one observation of a quality defect with unknown prevalence. [Verification prompts](../../src/inference.ts#L41) · [Choice acceptance](../../src/worker.ts#L139) · [Quiz contract](../plans/feature.md#what-qualifies-as-a-question)

**Fix and acceptance.** Add the scope and overlapping distractor example to the scored verifier evaluation before tuning. Require a qualified recall card and rejection of the ambiguous variant. Include a revised fair version and verify the learner-facing explanation and physical-page citation.

### 5. Medium · Hosted ready status has a narrower meaning than upload readiness

**Measured on the hosted path.** Scoped health said ready. The text request succeeded and the two isolated images returned `503 allowance_insufficient`. The text card stayed usable. Health checks a cheapest-feedback lower bound and the reservation gate determines whether each operation fits. The denied images also reported `usage.calls: 1` each even though no reservation was made and the provider invocation sits after that gate. A reader of the API can mistake wrapper attempts for provider starts. The learner sees the rejection message only after submitting. [Health lower bound](../../src/demo.ts#L33) · [Reservation](../../src/demo.ts#L118) · [Attempt counter](../../src/inference.ts#L145)

**Fix and acceptance.** Explain that a ready connection can complete part of a selection. Keep smaller operations usable. Report provider starts separately from attempts if surfacing call counts. With a locally simulated balance sufficient for text, assert that denied images report zero provider starts, can be retried explicitly, and leave the earlier card available.

### 6. Low · Windows checkout conversion can change the release JavaScript hash

**Confirmed.** With `core.autocrlf=true`, the fresh build had the same CSS and JavaScript SHA-256 `c1b63a0710e2cf8d4231523191090f1cacfbe68303d76e4611404c11c3a5595b`. CRLF pushed the cycle SVG over Vite's inlining threshold and changed the question SVG's inline bytes. Restoring exact Git blob bytes recovered both production hashes. The Windows bundle's sample worked. This primarily affects build reproducibility. [Git attributes](../../.gitattributes) · [Asset import](../../web/sample.ts#L5)

**Fix and acceptance.** Pin LF for the SVG build inputs and compare entry hashes from fresh Windows and Linux builds of the same revision.

## End-to-end trace

| Workflow | Entry, boundaries, persistence and visible outcome | Test evidence and unresolved seam |
| --- | --- | --- |
| PDF intake and citation | Select a local file. PDF.js checks for selectable text somewhere in the document and exposes the physical page count. The browser validates the inclusive range before sending anything and persists the Blob with the new reviewer. Files above 1 MiB use range reads. Selectable text and vector/image operators determine whether inference gets a full-page render. Inference uses a 1,600-pixel long edge. On demand, the citation panel loads the original separately and renders the cited physical page at up to 3,200 pixels. [App intake](../../web/App.svelte#L219) · [PDF adapter](../../web/pdf.ts#L173) · [Source panel](../../web/SourcePanel.svelte) | Browser tests cover locked, scan-only and damaged inputs, invalid ranges and a mixed file over 6 MiB. A separate fixture extracted 72,449 characters and failed locally at the 64,000-character input limit. Dense sectioning and aligned basic layouts have unit tests. The long table in Finding 2 passed intake and lost pairings only at extraction. |
| Grouping and progress | Walk the selected pages in physical order. Send up to four consecutive text pages per POST and isolate every image or gap. Save a pre-request marker, merge the response, then await the save before submitting the next group. Text sections overlap under the same page number. A bounded summary of verified prior ideas crosses groups within the run. [Generation loop](../../web/App.svelte#L293) · [Limits and sectioning](../../src/contracts.ts) | Mixed input and in-flight reload are verified. Recoverable typed page errors allow later pages to run. Transport and non-JSON HTTP errors stop submission. Dense partially successful pages may regenerate previous sections because verification-only retries preserve proposals only for bounded single-section work. |
| Generation and correction | Validate body and page contracts. Gemma proposes candidates. The Worker checks source matches and verifies claims and choices in a second call. The browser validates accepted card source fields again and merges by content/evidence, keeping edits and exclusions and attaching a later duplicate's verified choice to its own citation. Corrections and exclusions are local. [Worker](../../src/worker.ts) · [Prompts and parser](../../src/inference.ts) · [Browser merge](../../web/study.ts#L142) | Fixtures cover malformed output, truncated generation, unsupported rubrics, visual claims, and duplicate choices. The test provider determines its own judgments. Findings 2 and 4 establish distinct extraction and verification seams. |
| Quiz pool and wider evidence | Filter included current-revision variants against selected pages. Keep uploaded visual cards in ordinary review. The butterfly quiz uses a neutral question figure. An empty pool may trigger one automatic conversion from up to three verified text cards. A manual request can use a unique quote plus nearby exact text, including one completed wider retry after an automatic attempt. Storage claims and a browser lock fence competing requests. Recheck revision when merging. **Edit choices** validates shape locally. [Pool](../../web/quiz.ts#L33) · [Conversion](../../web/App.svelte#L380) · [Excerpt builder](../../web/pdf.ts#L85) · [Choice editor](../../web/ChoiceEditor.svelte) | Browser tests cover wider evidence accepted and rejected, unchanged evidence with zero inference, quota and reload recovery, stale tabs, excluded figures and edited versions. Local live generation checked parent alignment. Real model judgment on genuinely wider evidence remains unmeasured in this audit. |
| Ordinary study | Understand, Recall and Self-review share a local repetition queue. Typed feedback sends the question, current rubric, evidence and answer. Guard by active reviewer, request and recall revision. A base edit cancels old feedback. Choice-only edits keep it valid. Override, retry, Quick review and Practice all update saved history locally. [App](../../web/App.svelte#L476) · [Study engine](../../web/study.ts#L197) · [Feedback prompt](../../src/inference.ts#L61) | Tested rename/delete, late results, corrections, exclusions, all self-ratings, restart and failure recovery. Current live inference checked generation. Specific feedback ratings for correct paraphrase, partial and wrong answers are historical live evidence. [Milestone 1](../evaluation/milestone-1.md#typed-feedback) |
| Quiz and grading | Validate whole-number length against pool count. Smart practice draws by past difficulty and familiarity. Exam samples without replacement. Start freezes items, option order and keys. Quiz answers never rate ordinary recall. Exam blanks count only on confirmed submission, results preserve the score while browsing citations, and retry starts another quiz using eligible missed snapshots. [Quiz engine](../../web/quiz.ts) · [Quiz panel](../../web/QuizPanel.svelte) | Unit tests cover zero, one, maximum and above maximum plus all six equally likely three-item draw permutations. Browser coverage includes fixed scoring, retry, keyboard use, and hidden exam evidence. Immediate reload during asynchronous writes remains a durability gap. |
| IndexedDB and routing | IndexedDB v4 moves inline PDFs into a source store and adds variants to eligible legacy sample cards. Writes and deletes compare revision in one transaction. Vite proxies local calls to Wrangler. The hosted Worker forwards only scoped API paths and serves scoped app/PDF resources with privacy headers. [Storage](../../web/storage.ts) · [Vite](../../vite.config.ts) · [Scoped route](../../src/demo-routes.ts) | Browser fixtures cover migrations, conflicts, failed writes and restart. Built demo tests exercise production routing with simulated asset, quota and AI bindings. HTTPS probes verify actual scope and headers independently. |
| Daily allowance and diagnostics | The SQLite Durable Object atomically reserves against 6,000 Neurons per UTC day. Successful known usage settles unused headroom. Unknown usage and timed-out calls retain holds. Overage adjusts and pauses the original day. Optional telemetry writes operation, status, elapsed time, rounded request size and failure flags. [Demo Worker](../../src/demo.ts) · [Quota ledger](../../src/quota.ts) | Node SQLite and binding fakes test concurrency, rollover, duplicates, timeouts and overage. The hosted deployment had no Analytics Engine binding, automatic logs, traces, Issues, Logpush or tail consumers. Browser status was the only observed per-request failure evidence. Aggregate telemetry could separate status, provider failure and allowance blocks. It cannot identify an individual learner, page or card. |

### Recovery probes

Each direct local probe used a synthetic four-page selection and simulated API faults. Page 8 saved first unless noted.

| Event | Initial POST pages | State after reload and explicit retry |
| --- | --- | --- |
| No response on image page 9 | 8, 9 | One saved card. Outcome unknown for 9. Pages 10–11 never sent. Retry posted 9, 10, 11. |
| Non-JSON HTTP 502 on 9 | 8, 9 | One saved card and visible HTTP code. Retry posted 9, 10, 11. |
| Per-page invalid verification on 9 | 8, 9, 10, 11 | Three saved cards. Retry posted only 9. The checked-in fixture independently verifies reuse of saved proposals. |
| Valid empty output on 9 | 8, 9, 10, 11 | Three saved cards. No page 9 explanation or retry. |
| IndexedDB failure after response for 8 | 8 | One in-memory card and no further submissions. Reload restored zero cards and the saved pre-request marker. |
| Per-page invalid generation on image 9 | 8, 9, 10, 11 | Three cards persisted. Page 9 identified the generation stage and its HTTP 502. Retry posted only image page 9. |
| Reload while page 9 is pending | Checked-in browser fixture | Possible submission on 9 remained distinguishable from never-sent pages. No automatic resend. |
| Insufficient shared allowance | Hosted only, 8, 9, 10 | One persisted card. Pages 9 and 10 remained retryable. No production retry was sent. |

## Reproduction and verification

| Check | Clean checkout or loopback | Hosted |
| --- | --- | --- |
| Setup and lockfile | Anonymous Git access requested credentials. An existing Git Credential Manager sign-in enabled the direct clone. `npm ci` used a fresh cache and installed 129 packages. It warned about deprecated transitive `node-domexception` and pending install-script approval for esbuild and workerd. Default policy sufficed. The README's Node command created the 12,561-byte example PDF. Lockfile format 3 has 222 entries including the root, with manifest-matching dependencies, dev dependencies and engines. | The live UI needs no package install. |
| Type and unit | `npm run check` reported zero Svelte errors or warnings. `npm test` passed 73/73. | Exact-SHA CI passed both. |
| Full browser | Port 4173 had no listener before the run. Playwright launched Vite from the clean authenticated checkout and passed 48/48 pinned Chromium tests in 4.6 minutes. The exam-resume test passed six additional repetitions. The checked-in config can reuse a listening server in other runs. | A GitHub Actions run for the same revision passed setup, types, units, both builds, dry run and Chromium install. Browser tests were 47/48. `e2e/quiz.spec.ts:170` failed to find “Question 2 of 3” after reload. |
| Both builds and dry run | `npm run build` and `npm run build:demo` passed. Wrangler's first dry run exited zero with an AppData log permission error. The retry used a writable log path, read 216 assets, reported AI, Assets and Durable Object bindings, and exited zero. The scoped build uses a relative base. | No deploy executed. Active release identity and artifact hashes were verified separately. |
| Offline and live local Worker | Vite started on 5173. Offline Wrangler first hit a sandbox AppData registry denial. It started on 8787 with a writable configuration directory. Both direct and proxied health showed 200 and disabled AI. The sample restored one self-rated attempt after reload. The live Worker then connected through the existing owner login and selected account. Proxied health showed configured AI and the actual synthetic upload saved and reopened. | Fresh Edge desktop at 1280 px and mobile emulation at 360 px used zero POSTs. The sample retained exam option order after reload, hid verdict and evidence before submission, and returned 0/5 for blank answers. |
| Scope and privacy | The built scoped demo used the production router in an HTTP harness and passed a four-page quiz under a simulated allowance pause. | Private entry, scoped assets and scoped health returned 200. The no-slash entry returned 308. Public root, unrelated path, unscoped health/generation and direct bundle returned 404. Entry headers were `X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store`. |
| Layout and accessibility | Browser tests covered Tab, arrows, Space, Enter, grading labels in words, stable layout, citation focus and source zoom. A separate native Chromium 200% probe measured a 320 CSS-pixel viewport in a 640 px window, with no horizontal overflow. Short and typical wrapped stems held their positions. A longer option and confirmation stayed reachable and the score was 1/3. | Fresh desktop and mobile contexts checked pre-submit visibility and accessible names. Physical screen readers, Firefox, Safari and device browsers remain unverified. |
| Advisories | Full and production-only npm audit returned zero known vulnerabilities. No advisory required an exposure disposition. Svelte and PDF.js ship in browser assets. Playwright and Wrangler are tooling. | No production configuration or billing changes. |

### Release artifact verification

| Served asset | SHA-256 from HTTPS and a fresh build of the deployed tracked blobs |
| --- | --- |
| `index-C8xuaoZg.js` | `09a01f05a20ababda2e867cbfec47ffe04f090e2546c32a3549519c6d4aa5802` |
| `index-BT8eUPSR.css` | `b071e53b5c444e3bfc3af3d0a5e8d71c63634c45d82cc1fa918237b6777c94da` |

The first release-revision build lacked PDF.js assets after overlapping install attempts in the temporary clone. Reinstalling its lockfile from the verified cache fixed setup. The CRLF checkout, checkout-index and ordinary archive still produced the Windows JS hash. A rebuild from the exact Git blob bytes matched both production files.

## Performance and quality

### Hosted learner upload

One fresh Edge desktop context uploaded an invented 12,639-byte PDF with 40 physical pages and selected only pages 8–10. Page 8 contained conceptual text, page 9 combined invented facts and graphics, and page 10 contained a diagram only. The first POST started 499 ms after the click, including extraction, preparation and the initial save. A usable review control appeared after **8.39 s** and generation finished after **9.20 s**. Request times include browser networking and response parsing. UI polling affects the first-usable and completion times. Extraction and writes were timed together before submit, with no separate provider stage timings.

| Physical pages | Images | JSON bytes | HTTP | Request time | Cards / choices | Usage |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 8 | 0 | 88 | 200 | 7.47 s | 1 / 1 | 2 provider calls, 1,588 input tokens, 272 output tokens, 21.85 reported Neurons, 293 reserved |
| 9 | 1 | 80,191 | 503 | 0.60 s | 0 / 0 | Allowance denied before provider inference |
| 10 | 1 | 57,688 | 503 | 0.39 s | 0 / 0 | Allowance denied before provider inference |

The prewritten key covered latch heating and vent opening, cooling and closure, and the airflow condition. It also covered the invented locker code, per-visit tile limit and opening time, plus the left-to-right arrow. The page 8 fixture put its long paragraph on a line extending outside the page bounds. Independent local extraction of this layout returned 56 characters and the later two objectives never reached the model. That fixture design error limits the hosted quality comparison. The returned card and choice matched the obtainable first sentence. The learner opened physical page 8 and reloaded to the same reviewer and one-question pool. Pages 9–10 were quota-blocked, so their absence establishes neither model rejection nor a visual-extraction quality result. Historical multi-image measurements describe earlier runs. [Hosted evaluation](../evaluation/milestone-3.md#pdf-upload-isolation)

### Local live conceptual check

One fresh Edge context uploaded a single selected page to the documented Vite proxy and local Wrangler remote binding. The fixture wrapped the three conceptual key facts on separate visible lines. The 175-byte POST started 157 ms after the click. First usable material and final completion arrived together in **17.55 s**. The response reported two calls, 1,927 input tokens, 792 output tokens, and 39.12 Neurons.

| Expected concept written before the run | What reached the learner |
| --- | --- |
| The lamp warms the wax latch and the vent opens. | One card and matching single-answer variant. The explanation described the opening mechanism. |
| Cooling hardens the wax and the vent closes. | One card and matching variant. The expected answer correctly focused on closure and the stem supplied the cooling and hardening condition. |
| Air escapes through the slot while the vent is open. | A card and variant survived verification. The explanation added “only,” and the wax-hardening distractor could overlap the keyed condition. See Finding 4. |

The physical page 8 citation reopened and the reviewer persisted. All three concepts survived extraction, generation, verification and merge. All three variants entered the pool. Two satisfy the single-answer rule on manual review. The local and hosted trials used different extracted inputs and quota paths. Treat each duration as one observation.

### Local PDF preparation

Using a separate 12,583-byte, 40-page mixed fixture, one fresh Edge context timed three sequential opens without AI or saves. Open and readability check took 1,598 ms on first import and 695 and 705 ms on reopen. Preparing text-only page 8 took 28, 18 and 17 ms. Extracting and rendering graphic page 9 took 81, 39 and 46 ms. Rendering the diagram-only page 10, including its text and operator checks, took 45, 30 and 29 ms. These timings distinguish open, text preparation, and image preparation. They include PDF.js worker startup where applicable.

### Populated library and citation timings

Seeded one fresh Edge context with 25 synthetic reviewer snapshots containing 60 cards each. The active reviewer had a 6,304,027-byte source. Timings are three sequential loopback samples during other audit activity, rounded to milliseconds. Library startup was measured on reload in the same context. Source timings include the first open and two reopens. The save and quiz timings include browser interaction and the saving indicator clearing.

| Interaction | Observations |
| --- | --- |
| Library reload to selectable reviewer | 653 ms, 514 ms, 526 ms |
| Open citation to rendered image | 2,126 ms, 1,440 ms, 1,553 ms |
| Self-rating through saving indicator completion | 90 ms, 91 ms, 96 ms |
| Select and check a quiz answer through saved state | 272 ms, 149 ms, 176 ms |

Citation opening was the largest local interaction cost in this set. Closing the source releases the open PDF.js document, so reopening repeats initialization. Library startup deserializes all reviewer snapshots. Normal saves keep the PDF Blob outside the write. Transaction-only timings, multiple large PDFs, cold process repeats and real cross-page navigation timings remain unmeasured. [Storage](../../web/storage.ts#L88) · [Citation lifecycle](../../web/SourcePanel.svelte#L24)

## Test quality and earlier findings

- The Node Worker tests verify parsing, prompt contracts and what happens after a simulated model decision. Fixture authors supply the generation and verification verdicts, so the tests can pass even when a real model accepts a qualifier change or a plausible distractor. Add a human-scored fixed corpus before tuning. The demo wrapper tests simulate binding responses, and the quota tests exercise SQL through a local adapter. Their concurrency result applies to the tested ledger contract. [Worker tests](../../test/worker.test.ts) · [Demo tests](../../test/demo.test.ts) · [Quota tests](../../test/quota.test.ts)
- The browser helper intercepts inference and aborts outside-origin requests. It can return correct cards for an extraction it never checks closely, and several UI assertions assume an immediate write can survive reload. The built demo uses the actual Worker router with fake assets, quota and AI bindings. Pair those tests with request-evidence assertions and a delayed-commit browser check. [Browser helper](../../e2e/fixtures.ts) · [Built demo test](../../e2e/quiz-demo.spec.ts)
- **First audit.** Second-pass verification, revision guards, more specific deduplication, full-page disclosure, ranged PDF access, zoom and CI are present. Current tests checked those boundaries. Semantic quality, quota readiness for larger operations, and the CI resume failure qualify the fixes. [First audit remediation](first-audit.md#remediation)
- **Second audit.** Uploaded figures stay out of quizzes without a safe stimulus. Later duplicate cards can supply a verified variant with its own citation. Choice-only edits preserve pending recall feedback. All-rejected pages can be retried. Valid empty output still needs a learner-visible page result, and health can be ready while a larger operation is denied. The README now discloses full-page images and describes feedback status separately from page results. [Second audit](second-audit.md) · [Current README](../../README.md#run-the-local-app)
- **Third audit.** Conversion can grow a nonempty pool, use wider evidence once after an automatic attempt, and skip unchanged evidence before inference. Both prompts require the parent objective. Dense sections, bounded prior ideas and separate source storage are implemented. The current image-isolating loop submits groups serially, so the earlier report's overlap between extraction and inference describes historical behavior. Broader concept retention, comparative fairness and live wider-evidence benefit remain open. [Third audit remediation](third-audit.md#remediation) · [Current grouping](../../web/App.svelte#L293)

## Coverage ledger

The audited revision contains **68 tracked files**. Counts below are disjoint.

| Count | Files | Evidence and exceptions |
| ---: | --- | --- |
| 15 | `AGENTS.md`, `README.md`, `PROJECT.md`, `IMPLEMENTATION.md`, `feature.md`, three earlier audits, five `docs/evaluation/*.md`, and two Markdown files under `docs/superpowers/` | Checked governing requirements, setup, historical decisions and earlier observations against current traces. |
| 6 | `src/{contracts,demo-routes,demo,inference,quota,worker}.ts` | Inspected Worker contracts, routing, metering, prompts, response handling and telemetry. Executed Worker, route and quota tests. |
| 12 | `web/{App,ChoiceEditor,QuizPanel,SourcePanel}.svelte`, `web/{api,main,pdf,quiz,sample,storage,study}.ts`, `web/style.css` | Inspected learner handlers, data flow, storage and display. Exercised local, built and hosted entry points. |
| 13 | Eight `test/*.test.ts`, four `e2e/*.spec.ts`, and `e2e/fixtures.ts` | Read the test code, including helpers, mocks and assertions, and executed every tracked test. Checked where fixtures replace the model, network, quota and browser storage boundaries. |
| 8 | Five PNGs under `docs/screenshots/`, both `web/*.svg`, and `e2e/locked-fixture.pdf` | Visually inspected the PNGs against README references. The page-selection image predates the follow-up disclosure. Exam figure masks the answer, and the complete diagram agrees with the five authored items. The 828-byte encrypted fixture was recognized and rejected as locked. Its encrypted page interior was inaccessible through normal opening. |
| 14 | `.gitattributes`, `.gitignore`, `.node-version`, `.github/workflows/checks.yml`, `LICENSE`, `index.html`, `package{,-lock}.json`, `playwright.config.ts`, `tsconfig{,.web}.json`, `vite.config.ts`, `wrangler{,.demo}.json` | Read build and release settings, dotfiles, license and CI. Validated the generated lockfile using npm and manifest consistency. |

## Priorities

| When | Change | Benefit, effort and regression risk |
| --- | --- | --- |
| Fix now | Show committed quiz progress and make CI test both the pending and durable states. | High impact on progress trust, moderate effort and moderate risk in the shared save path. |
| Fix now | Preserve long-cell table row pairings and show durable page outcomes. | High impact on handout coverage, moderate effort. Extraction changes can regress prose columns, so run both fixtures. Page reporting can ship independently. |
| Measure next | Repeat a small pre-keyed conceptual, fact-rich and vision evaluation when the hosted allowance permits. Include the ambiguity in Finding 4 and score recall and quiz quality separately. | High information value, low-to-moderate effort and low product risk. Current hosted results establish text recovery only. |
| Measure next | Separate source-open rendering, parsing and storage timings. Verify aggregate failure and latency telemetry if the existing privacy-preserving binding becomes available. | Moderate information value and effort. Keep learner-specific diagnostics in the browser and preserve the existing telemetry fields and privacy settings. |
| Defer | Normalize SVG line endings in a small delivery task. Revisit document caching, more presets and additional quiz formats after upload and citation measurements. | SVG normalization is low effort and low risk. Caching introduces memory and stale-document risks. New study formats add scope while basic PDF coverage is still uncertain. |

Keep local scoring, authored sample and figures, immutable quiz snapshots, operation-level quota gating, and revision-checked device storage. Keep Milestone 4 open. This audit used an existing owner account and cannot supply the independent authorization walkthrough.

## Remediation

30 November 2026 · Asia/Manila

Implementation was verified on `cb504ce8cc2d4f5e6af269c379b653d7ff5a4c8b`. The unlisted demo still serves `34502dfc9203af1e738be738c5f70113dd57cb15` at 100% traffic. A read-only settings check confirmed the same quota namespace and disabled automatic observability. Milestone 4 remains open. [Milestone acceptance](../../IMPLEMENTATION.md)

| Finding | Fix commit | Check and result | Remaining uncertainty |
| --- | --- | --- | --- |
| 1. Exam save acknowledgment | `8317d61` | The quiz shows a visible pending status until its latest IndexedDB write commits. With 500 ms callbacks, rapid answer changes, Next and Previous, reload after acknowledgment preserved the selection, position and option order. Reload while pending restored the last commit. A failed final write displayed recovery and did not claim a saved score. The built demo and stale-tab tests passed. [Quiz tests](../../e2e/quiz.spec.ts) · [Scoped demo test](../../e2e/quiz-demo.spec.ts) | The original Linux failure's exact timing was unavailable. Recovery remains bounded by browser storage availability. |
| 2. Long table rows | `8a39f61` | The same-geometry equipment table and prose fixture reproduced the failure at the actual generation POST. The fixed text preserves the heading and three row pairs, while the prose retains column order. Each resulting citation kept its own row evidence and opened physical page 8. [PDF browser test](../../e2e/pdf-source.spec.ts) | The extractor uses alignment and text cues. Tables and prose with other shapes still need broader layout sampling. |
| 3. Per-page outcomes | `d606fa7` | The Worker result and browser merge now preserve added and duplicate counts. After reload at 360 px, keyboard disclosure showed a productive page, empty graphic, cross-request duplicate and a distinct verification failure. Retry sent only the failed physical page. Partial results were counted once and older reviewers reported that details were unavailable. [State tests](../../test/study.test.ts) · [Study browser tests](../../e2e/study.spec.ts) | When the model suppresses a concept without returning a matchable candidate, the app reports that no viable proposal was saved. |
| 4. Quiz fairness | `3e4c9ff`, `11fee2e` | Scored fixtures check both prompts and apply explicit timing checks even when a verifier confirms every proposal. The live replay retained the fair choice, rejected the added exclusive condition and kept qualified recall after stripping the overlapping variant. The browser fixture checked the qualified explanation and converted choice at the physical citation. [Worker tests](../../test/worker.test.ts) · [Quiz browser tests](../../e2e/quiz.spec.ts) | Wording checks cover explicit patterns. General semantic fairness and recall coverage still depend on the model. Live standalone conversion returned a malformed proposal, so a usable converted choice was confirmed with simulation only. |
| 5. Allowance and invocation counts | `2d91b27` | The upload explains operation-specific readiness. A budgeted wrapper test saved a text page, denied an image with one attempt and zero provider starts, and counted a provider failure after dispatch. A browser test kept the text card after reload, made the retry available and sent no automatic repeat. Legacy `calls` remains available and missing `providerStarts` stays unknown. [Wrapper test](../../test/demo.test.ts) · [Study browser test](../../e2e/study.spec.ts) · [API definition](../../README.md#local-api) | The active demo serves the earlier response contract. The new provider-start count measures entry into the provider binding. |
| 6. Reproducible scoped assets | `cb504ce` | Git pins LF for the two SVG build inputs. Both entry hashes matched across fresh Windows and Ubuntu checkouts. Windows used `core.autocrlf=true` and both SVGs still checked out in LF. [Attributes](../../.gitattributes) · [Workflow](../../.github/workflows/checks.yml) | Verification covers the pinned runtime and scoped build recorded below. |

### Live quality recheck

The synthetic PDF placed the conceptual and factual facts on separate lines, and the browser checked the extracted content before calling the local Wrangler Worker. Selected page 8 carried the three wax-latch concepts, page 9 carried an item code, per-visit limit and opening time, and page 10 carried a left-to-right arrow. All three were checked against the prewritten key. Only invented test material was sent to the owner's existing free allowance.

| Local run | Conceptual page | Factual page | Visual page |
| --- | --- | --- | --- |
| Before the prompt change | Two recall cards and two choices. One choice had an overlapping distractor. The lamp-opening concept was absent. | Two fair choices. The opening time was absent. | Reached inference and returned zero candidates. |
| Prompt-only iteration | Two trials each encountered invalid generation on one text page. On the retry, the model still accepted the overlapping distractor. | One trial recovered all three choices. | Both trials returned zero candidates. |
| Final prompts before timing checks | All three concepts and variants survived, including an unresolved off-subject airflow distractor. | Three fair choices. | One directional card for the two boxes, with zero visual quiz choices. |
| Final prompts and timing checks | Two saved recall cards and two variants. One proposal was rejected and the airflow concept was absent. The cooling recall rubric also expected the wax-hardening condition already supplied by its stem. | Three fair choices with their own cited facts. | The image reached inference and returned zero candidates. |

The final guarded upload took 41.49 seconds in Edge. It made four provider starts for the text group and one for the isolated image, reporting 78.22 Neurons in total. The learner opened physical page 8. The separate fixed-candidate replay eliminated both known-bad cases while keeping the qualified recall and fair rewrite. That controls which candidates reach verification. The end-to-end runs varied in generation and show neither a stable coverage gain nor a guarantee of quiz fairness. Current hosted inference was outside this implementation verification. Source caching and new study formats remain deferred.

### Final code verification

The clean Windows NT 10.0.26200 checkout used Node 24.20.0, npm 11.19.0, the pinned lockfile from the npm cache, Playwright Chromium 159.0.8154.6 and Wrangler 4.168.0. TypeScript and Svelte reported zero errors and warnings, all 78 unit tests passed, both builds succeeded, and the Wrangler dry run read 215 assets. The Playwright port was free before launch. Its checkout-local server ran all 53 browser tests successfully in 3.2 minutes.

A later GitHub Actions run verified the same code SHA on Ubuntu 26.04 using the pinned Node version and lockfile. Every step passed, including all 53 browser tests and the Linux exam-resume scenario that failed during the original audit. [Checks workflow](../../.github/workflows/checks.yml) · [Quiz browser tests](../../e2e/quiz.spec.ts)

| Scoped entry asset | Windows and Ubuntu SHA-256 |
| --- | --- |
| `index-DmUmbD-V.js` | `299a82eb6d8bd5f3823f94ac45de670d6a37c496565ca6f4a17764dade46080b` |
| `index-DphaP-h-.css` | `17b2238ebd130713c675cc32b046255bb61cb4d4a62d8ea3ba7e38af31895bfc` |
