# Implementation milestones

The owner accepted project Milestone 4 on 2 December 2026 based on the [clean-clone rehearsal](docs/evaluation/milestone-4.md). An independent walkthrough remains available as a future reproducibility check. See the [unlisted demo results](docs/evaluation/milestone-3.md) and [project reference](PROJECT.md).

The [quiz feature plan](docs/plans/feature.md) defines the five slices and their acceptance checks. See the [quiz evaluation](docs/evaluation/quiz.md) for verified results and remaining checks.

The [local-first redesign](docs/plans/redesign.md) tracks uploads that can start on the device, followed by AI enrichment, retries, selective vision, and quiz demand. Its M1–M6 numbering is independent of the project milestones below.

The [third-audit remediation](docs/audits/third-audit.md#remediation) records the quiz eligibility checks. Exercise the automatic-to-manual retry with a wider cited excerpt, an unchanged excerpt, an allowance failure, a reload, and a stale tab. Keep each conversion request within the three-card limit. In both generation paths, simulate verification of a rephrased parent objective and rejection of an adjacent fact supported by the same quote. Check real model judgment separately from deterministic prompt and routing tests.

The local app and scoped demo support quizzes, automatic choice generation, and explicit expansion of a saved quiz pool. Each follow-up request is bounded to three text cards. The demo holds a reservation for each inference call. The [quiz evaluation](docs/evaluation/quiz.md) records the live test results and the broader coverage comparison still pending.

The approved [portable backup format](docs/plans/portable-backups.md) describes local export and restore, including source-free archives. Verify round trips and rejected inputs before enabling restore.

The [accuracy corpus](docs/evaluation/accuracy-corpus.md) extends evaluation beyond the original acceptance fixtures. Keep published holdout material out of tuning and retain separate results for simulated and live inference.

The [release record](docs/releases.md) links transfer history, processing and storage versions, and build and deployment evidence. The [engineering checks](docs/evaluation/engineering-checks.md) describe the current verification commands.

## Architecture

| Component | Responsibility |
| --- | --- |
| Browser | Svelte and TypeScript present the reviewer. Vite runs and builds it. PDF.js extracts text and renders the selected pages, including vector drawings. IndexedDB stores source material, cards, corrections, and progress. |
| Cloudflare Worker | Generate cards and evaluate answers. Keep credentials server-side. The local Worker uses the operator's account. The hosted Worker uses the demo owner's free allowance. |
| Workers AI | Evaluate an openly licensed vision model on text and diagrams before selecting it. Record its model ID, upstream license, free-tier eligibility, observed usage, and latency. |
| Demo quota | Keep one server-side counter for all visitors. If using a Durable Object on Workers Free, choose its SQLite storage backend. Keep learner content out of the counter. Recheck eligibility at deployment. [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |

## Delivery order

| Milestone | Deliverable | Done when |
| --- | --- | --- |
| 0. Design | Product scope, stack, license, and budget | Approved. Reviewie uses the [MIT License](LICENSE) and has a hard $0 operating budget. |
| 1. Local Worker | Card generation and typed feedback | The local API passes fixture tests. An authorized live evaluation checks an actual handout, records accuracy and usage, and informs the initial document limits. |
| 2. Local web app | Sample and upload flows, review, correction, and resume | Both entry points complete a round. Reload, partial upload failure, and unavailable AI preserve usable work. |
| 3. Unlisted deployment | Hosted app with a shared, enforced free allowance | The shared link reaches both entry points. Concurrent visitors respect the cap, the URL stays out of public navigation, and pages request exclusion from indexing. |
| 4. Reproducibility | README walkthrough and evaluation notes | Accepted on the owner’s rehearsal. A volunteer can add evidence from a fresh account and checkout. |

## 1. Verify the Worker

Start with deterministic fixtures to verify API behavior. Evaluate the model separately with a handout authorized for processing in Cloudflare. Compare its output with a list of expected concepts prepared before generation.

The Worker can be tested before the browser app exists. For each authorized test page, prepare the extracted text, a rendered image when the figure matters, and its original page number. Exercise the same generation and feedback inputs that the browser will send. Use a simulated provider for repeatable API tests and the operator's Workers Free account for actual inference. The AI binding supports remote connections during local development. [Cloudflare binding support](https://developers.cloudflare.com/workers/local-development/bindings-per-env/)

| Case | Expected result |
| --- | --- |
| Repeated definition, new exception | One question covers the repeated idea. The distinct exception is also covered. Each answer cites an in-range page. |
| Clear arrow, ambiguous arrow | The clear relationship produces a correctly directed question. The ambiguous relationship produces none. A reversed arrow counts as an error even with the right page citation. |
| Paraphrase, partial answer, plausible wrong answer | The paraphrase receives credit. Feedback identifies the missing or mistaken idea in the other answers. |
| Missing evidence or malformed model output | Only usable, source-supported cards enter practice. Preserve the source page number when another page fails. |
| Matching quote, unsupported claim | Reject a card if its question, explanation, or rubric goes beyond the citation or drops an essential qualification. Verify general diagram relationships as well as arrows. |

Record omitted concepts, redundant questions, unsupported answers, and incorrect ratings. Measure generation per PDF separately from feedback per answer. Use those measurements to choose the model and document limits.

Use an English handout and English answers for the baseline. If testers use Filipino or Taglish, pair those answers with English paraphrases that express the same ideas and check whether ratings agree.

Test results should identify the model, handout and selected pages, expected concepts, and each discrepancy. A matching source quote establishes where text came from. A human comparison with the page establishes whether the answer kept its meaning and whether the arrow points the way the model claims. Report skipped pages and figures separately from successful coverage.

## 2. Verify the local study session

- **Start and resume.** From a clean checkout, open the butterfly sample before configuring AI. Connect the operator's free account, generate a reviewer, restart the server, and resume at the same local URL.
- **Delete a reviewer.** Save two reviewers. Cancel deletion of the first and verify it can resume. Then confirm deletion and reload. Its source, cards, edits, queue, and history should be gone, and the second reviewer should still open. A late generation or feedback response must not recreate deleted data.
- **Save failure.** Simulate a full browser store. Tell the learner which work was saved, preserve previously committed progress, and keep usable in-memory cards available for the open session. IndexedDB data belongs to an origin and browser storage can be evicted. [Browser storage and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- **Two open tabs.** Rename a reviewer from one tab, then rate a card or attempt deletion from a second tab with an older copy. Preserve the newer saved version and explain how to load it before resuming.
- **Select pages.** For pages 8–12 of a 40-page PDF, send only those five pages in two requests of four and one. Keep their original page numbers in citations. Explain the full-page image transfer and handle locked, unreadable, scan-only, and invalid-range inputs. Preserve completed pages and retry failed ones without duplicates.
- **Inspect a source.** Open a diagram-only citation from a large mixed PDF, zoom and pan with the keyboard, and read selectable page text on a text page. Opening a saved citation should go directly to the selected page.
- **Rate an answer.** Try all three self-ratings with AI available and unavailable. They update the queue locally. Switch to typed feedback on the next card. A pending or repeated submission should advance the queue only once.
- **Correct a mistake.** Override a partial or missed rating with **Mark as understood** and reload. Edit a reversed relationship and check that future feedback uses the corrected answer. Exclude a card and confirm it stays out of the resumed round, Quick review, and Practice all.
- **Retry after a correction.** Retry a partially processed document after editing one card and excluding another. Preserve those choices and their source links when merging results. If a learner edits a card while feedback is pending, apply feedback only to the revision that was submitted.
- **Repeat.** Given nine difficult, ten unseen and one familiar card, include six difficult, three unseen and one familiar in Quick review. Reach all ten unseen cards across completed rounds and fill unused slots from the remaining groups. Practice all includes all eligible cards. Preserve retry behavior and the order of an unfinished round on reload.

## 3–4. Verify the demo and handoff

Check the free-plan limits for each hosted resource. The demo must stop affected operations before they can incur charges. Race two requests against the last available allowance. At exhaustion, existing cards and the prepared sample still support local review, and a separately configured local Worker can continue to use its own account.

Check that hosted health reports a paused allowance without spending inference. Compare reserved and reported Neurons for a full four-page vision request. An overage should count once against the original quota day and pause further inference.

Run the owner deployment on Workers Free. Keep a conservative allowance for each bounded input and output, including diagram images. Reserve it atomically before inference. If the counter is unavailable or the provider reports quota exhaustion, pause AI. If the provider times out after accepting a request, keep its reservation against the original quota day. Test duplicate submissions, the daily rollover at 00:00 UTC, and a provider limit reached before Reviewie's own counter. The account's free plan enforces the spending ceiling. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

Check actual hosted routes. Opening the manually shared URL should load the reviewer. Opening the public root or an unrelated path should not load it through a single-page-app fallback. A request to an unscoped AI route should never reach the model. Check the indexing directive on the served demo page. Cloudflare can serve a matching static asset before invoking the Worker. [Static asset routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)

Pin the tested runtime and dependencies. Document the setup, example configuration, account permissions, launch command, connection check, and quota behavior after testing them. Use placeholders in examples and keep credentials, private handouts, and the unlisted URL out of Git.

When verifying a release build, compare the scoped entry JavaScript and CSS SHA-256 hashes from clean Windows and Linux checkouts of the same revision with the pinned Node runtime and lockfile. The Linux checks print both hashes. Keep the SVG build inputs in LF so checkout conversion does not change asset inlining.

Cloudflare documents which bindings can connect remotely during local development and how browser assets are served alongside a Worker. [Local bindings](https://developers.cloudflare.com/workers/local-development/bindings-per-env/) · [Static assets](https://developers.cloudflare.com/workers/static-assets/)
