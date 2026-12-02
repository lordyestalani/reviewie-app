# Second Reviewie audit

28 November 2026 · Audited `a07fdc4` on `main` after hosted quiz generation was enabled.

The full deterministic suite passed. Targeted fixtures confirmed that an uploaded diagram question can be graded without showing its figure, a verified choice can disappear during deduplication, and a choice-only edit can silently discard a valid recall response. Milestone 4 remains open pending a second operator’s walkthrough. [Project reference](../../PROJECT.md) · [Milestone acceptance checks](../../IMPLEMENTATION.md) · [Quiz requirements](../plans/feature.md)

## Findings

### High · An uploaded diagram question can ask about a figure the learner cannot see

The Worker asks the model to reject visual items whose stems need an unseen image. A model confirmation is enough for a choice to enter the pool. The quiz snapshots a pre-answer figure only for the built-in butterfly item. Uploaded visual cards can therefore enter either quiz mode without a figure or an equivalent description. In a fixture, the Worker accepted a choice asking which way an arrow points. Both modes drew the question without a stimulus. Edge confirmed that the uploaded PDF figure opened only after exam submission. This reproduces the application behavior when the verifier makes that judgment, using simulated inference.

Require quiz items that depend on a figure to carry a usable pre-answer stimulus with an equivalent neutral description. Omit the variant when no fair stimulus can be shown, and retain its ordinary review card. Add an uploaded figure case to both quiz modes. [Quiz evidence requirements](../plans/feature.md) · [Verification prompt](../../src/inference.ts) · [Quiz snapshots](../../web/quiz.ts) · [Quiz display](../../web/QuizPanel.svelte)

### Medium · Deduplication can discard the only verified choice

With the same supported scoring fact on two pages, the first candidate had no choice and the second had a choice confirmed by the fixture verifier. In a single request, the Worker retained the first card and reported the discarded choice as rejected. Across separate batches, the browser retained the first card and saved a page report with one accepted choice, yet the pool had zero items. Quiz setup attributed the empty pool to choices that were no longer eligible, although the learner had made no changes. The empty-pool follow-up may recover a choice, subject to its candidate and quota limits.

When equivalent cards merge, retain a verified choice with the page and evidence that support it, while preserving learner edits, exclusions, and existing quiz snapshots. Distinguish a verification rejection from a duplicate discarded during merging. Cover the same-request and cross-batch cases. [Worker merge](../../src/worker.ts) · [Saved reviewer merge](../../web/study.ts) · [Quiz setup reasons](../../web/quiz.ts)

### Medium · Saving quiz choices can discard pending typed recall feedback

In Edge, a learner submitted a typed answer, opened the source, and saved a change to the choice stem while the response was pending. The simulated Worker returned a valid understood rating. The app removed the loading indicator, displayed no result or error, and recorded zero attempts. Choice editing increments the revision used by the recall response guard even when the question, rubric, and evidence are unchanged.

Apply the recall guard to changes that affect the submitted rubric or tell the learner when a pending answer was canceled. Preserve invalidation for old quiz snapshots and signals. Add a delayed-feedback browser test for a choice-only save alongside the existing ordinary-card edit test. [Choice revision and recall guard](../../web/study.ts) · [Feedback submission and choice editor](../../web/App.svelte) · [Existing browser coverage](../../e2e/study.spec.ts)

### Medium · A page can finish with every candidate rejected and no way to retry it

A synthetic readable page produced one ordinary card proposal. The verifier returned an empty confirmation list. The Worker returned HTTP 200 with zero cards, one rejected card, and no failed pages. The browser consumes that page report as complete and offers generation retry only for pending or failed pages. A learner can end up with a saved reviewer with zero cards and no in-place recovery action. A page with genuinely no teachable content can produce the same visible outcome.

Give learners a page-level explanation when all proposals were rejected. Offer a deliberate retry for that outcome and preserve the behavior for pages that contributed no cards because the material was already covered. [Generation and verification](../../src/worker.ts) · [Page status mapping](../../web/api.ts) · [Generation retry controls](../../web/App.svelte)

### Low · Quota status can be ready when the selected operation cannot fit

Hosted health compares remaining allowance with the minimum possible feedback reservation. A longer answer or a generation call may need more than the remaining amount even when health reports ready. The ledger correctly denies the reservation and the next health refresh can still report ready. The prior fix for a globally paused ledger remains in place.

Show that the remaining allowance could not fit the requested operation separately from a lost connection or a globally paused allowance. Test a remaining balance between the minimum feedback cost and the cost of an upload. [Health and reservation estimates](../../src/demo.ts) · [Quota ledger](../../src/quota.ts) · [Browser status handling](../../web/api.ts)

### Low · The README understates the image sent during upload setup

The README walkthrough still says the app sends relevant figures. Once PDF.js detects graphics, the image sent for inference can include the whole physical page and surrounding content. The in-app upload and retry notices already make this explicit. Match that wording in the walkthrough. The README’s feedback API paragraph also describes 502 and 503 in terms of pages succeeding, which applies to generation. [Local walkthrough and API reference](../../README.md) · [Upload disclosures](../../web/App.svelte) · [PDF rendering](../../web/pdf.ts)

## Verification

| Area | Result |
| --- | --- |
| Runtime and clean setup | Windows, Node 24.20.0, npm 11.19.0, and Microsoft Edge. In an isolated export of the audited revision, `npm ci` succeeded and all 55 Node tests passed. npm flagged a deprecated transitive dependency and two install scripts awaiting allow-list coverage. Installation and tests succeeded with the existing policy. |
| Types and deterministic tests | `npm run check` reported zero TypeScript and Svelte errors or warnings. `npm test` passed all 55 tests, including card and choice validation, quiz selection and grading, hosted routes, and quota concurrency and rollover. [Test scripts](../../package.json) · [CI workflow](../../.github/workflows/checks.yml) |
| Browser acceptance | All 25 Playwright scenarios passed in Edge with simulated inference. Coverage included sample review, selected-page uploads, source zoom and selectable text, corrections, storage-full recovery, restart and resume, stale tabs, quiz migration and grading, bounded empty-pool recovery, and the built scoped demo with paused AI. The uploaded diagram and choice-edit probes used synthetic material in a separate local Edge session. [Study tests](../../e2e/study.spec.ts) · [PDF tests](../../e2e/pdf-source.spec.ts) · [Quiz tests](../../e2e/quiz.spec.ts) · [Scoped demo test](../../e2e/quiz-demo.spec.ts) |
| Deployment packaging | `npm run build` and `npm run build:demo` succeeded. The Wrangler demo dry run read 215 assets and reported the SQLite Durable Object, AI, and Assets bindings and the enabled quiz flag. Route tests confirmed scoped entry and API forwarding, rejection of unscoped routes, and indexing controls. The suite exercised quota behavior using local fixtures and simulation. [Demo configuration](../../wrangler.demo.json) · [Route tests](../../test/demo-routes.test.ts) · [Quota tests](../../test/quota.test.ts) |
| Dependencies and data | `npm audit --json` reported zero known vulnerabilities for the pinned tree. A tracked-text scan found no matches for the checked private-key, GitHub token, AWS key ID, or scoped Workers URL patterns. The browser stores source PDFs and progress in IndexedDB. The quota ledger stores request IDs, dates and usage state. Typed feedback omits choice data. [Dependency lockfile](../../package-lock.json) · [Storage](../../web/storage.ts) · [Quota ledger](../../src/quota.ts) · [Browser API](../../web/api.ts) |
| Free-tier assumptions | Cloudflare’s published limits still support the design on Workers Free. Workers AI has a daily 10,000-Neuron free allocation, and the free plan supports SQLite Durable Objects. Reviewie reserves an estimated 6,000 Neurons per UTC day and reconciles known overages after inference. The account plan remains the spending backstop. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Gemma model documentation](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) |
| Documentation | Checked 158 relative links and Markdown heading targets across the project references, evaluations, historical material, and this audit. All resolved. |

## Milestone and release evidence

| Area | Assessment |
| --- | --- |
| First-audit follow-up | The second evidence pass, revision-checked saves, more specific deduplication, full-page in-app disclosure, range-based source access, quota-aware health, and CI are present. Current fixtures exercise their core behavior. The findings above identify remaining edge cases in choices, recall and recovery. [First audit and remediation](first-audit.md) |
| Milestones 0–2 | The approved scope, MIT license, model evaluation, and local study flow have supporting evidence. Current simulations cover the main sample and upload paths. Existing live evaluations record valid diagram relationships the verifier omitted and quiz-enabled generation that missed some measurements. [Project reference](../../PROJECT.md) · [Model evaluation](../evaluation/milestone-1.md) · [Study acceptance](../evaluation/milestone-2.md) |
| Milestone 3 and quiz rollout | Existing records cover the unlisted deployment, four-page vision metering before quiz rollout, and a hosted quiz-enabled invented-text generation. The current scoped demo and quota rehearsal pass locally. Live hosted inference, account billing, and production routes were outside this audit. No PDF or answer content was sent to Cloudflare during these checks. [Hosted evaluation](../evaluation/milestone-3.md) · [Quiz evaluation](../evaluation/quiz.md) |
| Milestone 4 | **Open.** The owner’s rehearsal is recorded. An independent operator still needs to follow the README from a clean checkout, connect their own Workers Free account, and study a handout. [Independent walkthrough record](../evaluation/milestone-4.md) |
| Remaining quiz and accessibility evidence | The approved broader handout comparison for ordinary concept coverage, verified choices, truncation, latency, and Neurons remains pending. Browser verification covered Edge, including keyboard interaction. Firefox, Safari, and screen-reader behavior remain unverified in this audit. [Quiz acceptance checks](../plans/feature.md) · [Quiz evaluation](../evaluation/quiz.md) |
