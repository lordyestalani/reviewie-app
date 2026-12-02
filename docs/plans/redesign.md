# Local-first reviewer generation

## How to use this plan

Start with [AGENTS.md](../../AGENTS.md), [PROJECT.md](../../PROJECT.md), and [IMPLEMENTATION.md](../../IMPLEMENTATION.md). This plan starts from main revision `9228275`. M1–M6 below are redesign milestones. The owner accepted the original reproducibility milestone on the clean-clone rehearsal. A request for “redesign M1” authorizes that slice. Finish its checks and handoff before starting another milestone. Deployment is a separate release decision.

**Goal.** Let someone study from a readable handout as soon as useful material is ready, including when AI is disconnected. Preserve the source structure on-device, construct exact-source cards locally, and spend Workers AI quota where interpretation adds value. Keep Svelte, TypeScript, Vite, PDF.js, IndexedDB and the current Worker. This design requires no new hosted service, model training, vector database, OCR or desktop package.

| ID | Learner-visible deliverable | Depends on | Status |
| --- | --- | --- | --- |
| M1 | Offline glossary and table review with eligible multiple-choice items | Current release | Verified |
| M2 | Verified AI enrichment of a reviewer already usable offline | M1 | Verified |
| M3 | Explicit retry resumes only unfinished sections | M2 | Verified |
| M4 | Decorative graphics consume fewer vision calls | M1–M3 | Verified |
| M5 | Quiz enrichment follows learner demand and preserves fair timing choices | M1–M4 | Verified |
| M6 | Measured comparison and rollout decision | M1–M5 | Verified on the acceptance fixture |

**Every completed task goes to main.** Before editing, check branch, working tree and remote. Preserve unrelated changes. Verify through the normal entry point, stage only task changes, inspect the staged diff, commit with a short lowercase imperative subject, a blank line and detailed body explaining what changed, why, and how it was checked. Push each completed task separately to origin/main and verify the remote SHA, including tasks smaller than a milestone. Follow AGENTS.md for concurrent remote work and push failures. Never force-push. Update the governing root references when adopting a scope or behavior change.

At milestone completion, update its status here and append the date, implementation commits, acceptance results, unresolved cases, and next milestone. Report the final documentation SHA in chat. A new agent should be able to pick up from the repo alone.

## Baseline and invariants

- [PDF handling](../../web/pdf.ts) reconstructs some tables and columns from geometry, flattens text, and detects graphics from drawing operations. Preserve the range reader, physical page numbering, original source viewer, selected-page boundary and exact citations.
- [Browser generation](../../web/App.svelte) isolates image pages, groups up to four consecutive text pages, and saves each result. The [Worker](../../src/worker.ts) generally generates then independently verifies candidates for each section. A four-page POST can still entail eight provider starts. Keep requests, attempts, provider starts, reported Neurons, and reservations distinct.
- Keep legacy reviewers usable, learner edits and exclusions authoritative, quiz snapshots immutable, exam scoring local, and writes revision-checked. Keep the hosted $0 cap and operation-specific allowance checks. Preserve disclosure when selected text or full-page images can leave the device. Use invented fixtures for routine testing and ask before sending a user's handout for live evaluation.
- Establish fixture inputs and human answer keys in M1, before adapting the pipeline to them. Capture baseline measurements from the starting revision. Historical fixtures showed tens of milliseconds for local page preparation and 41.49 seconds/five provider starts for one different mixed inference run. These are context, not a predicted speedup. [Fourth audit](../audits/fourth-audit.md)

## M1 — First useful reviewer with AI disconnected

**Exit condition.** From the normal upload UI, choose pages in a readable PDF, prepare local cards, open the right citation, complete a review and an eligible quiz, then reload and resume. The entire local workflow issues zero generation, conversion or typed-feedback POSTs. A health probe is permissible. Deliver this vertical slice in three independently testable tasks.

1. **Preserve source blocks.** Extend web/pdf.ts to return page-local evidence blocks alongside the existing canonical text. Carry physical page, block identity, kind, source text/spans, heading context, and row/column identity where trustworthy. Use the installed PDF.js structure tree and marked-content IDs for tagged files when they map to visible text in sensible order. Use existing geometry for absent, incomplete or inconsistent tags. Keep uncertain paragraphs, headings and bullets available for future enrichment. Do not infer a standalone fact from an arbitrary bullet. Test tagged and untagged input, inconsistent tags, a long-cell table and similar-looking two-column prose. Compare extracted evidence with what is visible on the page.
2. **Make exact-source cards and choices.** Implement pure browser templates in a small module such as web/local-cards.ts. For explicit glossary pairs ask “What does X mean in this handout?” and show the original definition. For unambiguous tables use a named column, unique row label, exact value, units and qualifications. Carry the header separately if it lies outside the row quote; never construct a supposedly contiguous quote from distant cells. Skip unresolved merged cells, duplicate keys, ambiguous footnotes and incomplete definitions. Construct multiple choice only for a single-valued lookup with at least three comparable distinct values from the same column and one defensible key. Normalize known equivalent values/units or decline when equivalence is uncertain. Test “1 hour” and “60 minutes,” aliases, ranges and a valid recall card with no safe variant. Use [card contracts](../../src/contracts.ts), [study state](../../web/study.ts) and [quiz eligibility](../../web/quiz.ts). Record local-template provenance separately from manual and AI authorship.
3. **Connect upload, review and resume.** Offer local preparation after page selection even with the Worker unavailable. Keep the existing AI upload action accessible in M1. Persist via the existing [storage path](../../web/storage.ts), allow study after the first committed local result, and distinguish “local preparation complete” from “all concepts covered.” A zero-card page explains why. Loading an old reviewer must not guess provenance or regenerate material. Keep the empty-pool AI follow-up out of the local-only route. Update the user-facing docs and include a browser test that counts outbound POSTs.

**Acceptance evidence:** use a synthetic glossary and a table with at least three eligible rows in a selected range. Check exact answers, choice fairness, header context, physical citations, exclusions, a saved quiz after reload, an ambiguous table, and an existing reviewer. Record baseline and local time to first committed card. No mock model should supply cards in the offline test.

## M2 — Enrich remaining material while local cards stay usable

**Entry:** M1 accepted. Primary files are [web/api.ts](../../web/api.ts), [src/contracts.ts](../../src/contracts.ts), [src/inference.ts](../../src/inference.ts), src/worker.ts and the study merge.

1. Send bounded evidence blocks with stable page-local IDs and enough heading context. Have the model reference a block and an exact subspan where needed. Resolve against the material actually submitted; attach original text, reject unknown or cross-page references, and preserve the existing exact-quote check. A valid ID does not establish that a paraphrase is faithful. Keep independent semantic verification for generated claims and choices. Support existing callers and saved data.
2. Add explicit enrichment of uncovered material and an optional **Explain more simply** action for difficult definitions. Show what is sent. Preserve the original wording and verify units, conditions and exceptions in rewrites. Count coverage at the objective level: a single correct table lookup does not exhaust all teachable facts on that page.
3. Merge local and AI cards without duplicating objectives, overwriting edits, or reviving exclusions. Keep new concepts and preserve local review during enrichment, partial failure or quota denial.

**Acceptance:** obtain a local lookup first, then a genuinely new verified concept from the same handout. Inspect request contents. Exercise repeated text on two pages, a fake ID, a true ID with a false claim, a rejected rewrite, a paused allowance, repeated enrichment and reload. Verify the cited text and page at reveal.

## M3 — Checkpoint sections and avoid paying twice on retry

Start in the section splitter in src/contracts.ts, the generation loop, Worker verification retries and the IndexedDB revision fence. Within one reviewer, fingerprint each section using physical page, section boundaries and content, relevant image/evidence identity, and applicable extractor, template, prompt and verification versions. Store compact results without replicating source PDFs or page images. Seed retry context from relevant saved cards and original fingerprints within existing payload caps.

Commit section completion and merged cards together before acknowledging the section. Reuse valid proposals for verification-only retries when bounded and safe. Preserve the distinction between uncertain in-flight and committed work; an explicit retry may still be needed. Invalidate affected checkpoints on source or version change. Maintain overlap deduplication, page outcomes, exclusions, quota enforcement and legacy retry behavior. Keep caching local to the reviewer.

**Acceptance:** force verification failure in section two after section one is committed. Reload and explicitly retry. Count provider starts: zero for section one, verification only for reusable section-two proposals. Check changed evidence/version, conflicts in two tabs, failed writes, overlap, no inflated counters, retained edits and correct citations. Document old-record behavior.

## M4 — Use vision selectively

Build on requiresPageImage in web/pdf.ts and the isolated-image scheduler. Start by recognizing confidently repeated small margin ornaments or logos on selected pages containing readable text. Use position and graphic identity together. Preserve the full original page for source viewing. Keep meaningful figures, diagram-only pages and uncertain cases on the existing vision route. A repeated diagram can still be teaching material.

**Acceptance:** inspect payloads for a repeated logo, text-only prose, repeated informative diagram, logo next to a unique figure, diagram-only page, and ambiguous vector arrow. Compare browser detection cost, bytes, provider starts and retained human-keyed concepts. Confirm physical ordering and full-page disclosure. Evaluate cropping separately only once routing passes. Include caption, legend, labels and arrowheads in that experiment. Keep full-page behavior if a crop loses necessary evidence.

## M5 — Build more quiz questions when the learner needs them

Use [quiz setup](../../web/QuizPanel.svelte), the existing bounded choice conversion, and src/worker.ts. Start immediately when the saved pool meets demand. If the learner wants 15 and 8 fair items exist, show the 8 ready to use and offer an explicit attempt to generate more. Confidence, availability and quota can limit the result. Keep exact relationships local. Use verified AI for application scenarios and plausible misconceptions. Compare on-demand enrichment with combined upload generation before changing the default policy. Record the decision and reconcile the existing automatic empty-pool trigger with that policy.

Fix the timing-choice filter using two scored examples. Wax hardening can overlap an open vent, so keep the qualified recall card and reject the ambiguous choice. A passage explicitly restricting a bell to the red lamp and excluding the mutually exclusive blue and green lamps supports the lamp question, including options starting with “When the.” Test both initial and follow-up paths. Base the decision on evidence and scope; avoid hardcoding example vocabulary.

**Acceptance:** test a genuinely ambiguous distractor, the fair lamp item, a changed parent objective, duplicate values/units, an edited card and an insufficient pool. Demonstrate local practice and random exam scoring without inference, bounded retries only on user action in the demand-driven route, no pool inflation, durable results, and availability of the existing questions after quota denial. Score real model output separately from fixture verdicts.

## M6 — Evaluate the complete pipeline and choose rollout defaults

Compare the starting release and candidate on identical selected pages with prewritten answer keys. Include a glossary, qualified prose, long-cell table, two-column prose, repeated logo, and a fact available only from a figure. Verify fixture text is actually visible and extractable before scoring. Pin inputs, revisions, runtime and model. Repeat variable AI trials where affordable and record sample counts. Keep simulated, local live and hosted results distinguishable.

| Measure | Required evidence |
| --- | --- |
| Learner wait | Time to first committed usable card and full completion. Separate extraction, inference and saving where measurable. |
| Coverage and fairness | Count expected concepts, omissions, unsupported claims, accepted recall cards, fair choices and ambiguous keys. Inspect rejected items as well as accepted ones. |
| Source accuracy | Original physical page, verbatim text, header and row relationships, units, conditions, visible arrow direction and legible labels. |
| Compute | Actual requests, provider starts, tokens, reported and reserved Neurons per usable card, and totals. Report zero yield directly. |
| Rework | Provider work repeated after interruption, document or processing-version change, and explicit retry. |

**Decision and exit:** demonstrate zero-inference local study, accurate evidence on supported structures, reduced provider work on targeted inputs, retained diagram-only coverage and no known ambiguous scored answers in the acceptance set. Identify the first stage that lost each missed concept. Narrow or defer a route that saves compute by silently dropping teachable content. Record uncertainty and the rollback to the previous route alongside the selected defaults. Run types, unit tests, browser tests, both builds and the scoped Worker dry run. Recheck the limits of the unlisted demo and local-account flow. A later production release must independently verify the served assets, private routes and actual learner experience.

## Handoff log

Append one entry when a milestone completes. Include the milestone ID, date, implementation commits, observed results, blockers or untested cases, and next entry point. Until then the status table above is authoritative.

### 2026-11-30 — Starting comparison captured

Pinned the [synthetic PDF, human key and baseline results](../evaluation/redesign-baseline.md) before generation code changes. Starting main was `75b69b0122c744c3d08651e914fd6be70e15fc47`. The normal upload was measured once with a disconnected Worker and once with an in-process Worker and simulated provider. The disconnected starting flow sent one POST and produced zero cards. The simulation saved 16 keyed cards and three choices from four POSTs and ten simulated starts. A live trial and visual scoring remain separate checks. Next entry point is M1 source blocks in `web/pdf.ts`.

### M1 · 2026-11-30

Implementation reached `origin/main` in `54c6ad0` (source blocks), `d2324c5` (exact templates), `95ab917` (offline upload and resume), and `2cb77a8` (qualification and ambiguity regressions). The [browser acceptance](../../e2e/redesign-offline.spec.ts) selected physical pages 2–6 of the pinned PDF with all API calls aborted. IndexedDB committed two glossary and three table cards, with three eligible choices. In the final run the first card commit was 37 ms after clicking **Prepare on this device**, and the last page commit was 78 ms. Two earlier runs observed 29 and 33 ms to first commit and 61 and 67 ms to the last commit. The pinned PDF and engine match the baseline. Local timing is a loopback browser observation with three samples.

Opened and visually inspected the original glossary and table on pages 2 and 3, including the column headings and all three exact cell values. The browser checked the separate heading and exact row quote, excluded a glossary card, finished self-review, reloaded an active quiz, graded the selected exact key, then reloaded its saved 1/1 result. It observed **zero POSTs** throughout. No simulated model supplied any local material. A real duplicate-key table produced no cards or choices. Real tagged and misordered-tag PDFs exercised structure mapping and geometry fallback. Opening a pre-existing sample preserved its unknown provenance. The existing PDF browser tests also passed, including selected range reads, citations, long rows, and two-column prose. Those AI upload compatibility tests used simulated inference. Six browser checks and 15 focused unit checks passed, with zero type diagnostics. The earlier full M1 unit run passed 83 tests before the four additional review regressions.

M1 recognizes explicit glossary pairs and conservative aligned or tagged tables. Difficult geometry, semantic relationships, alternate course-specific terminology, and ambiguous footnotes may require AI coverage. Same-page conflicting stems are skipped. Wider layout and cross-page ambiguity sampling remain open for evaluation. No production deployment was performed. Start M2 in `src/contracts.ts` and `src/worker.ts` with bounded submitted block references, then connect explicit enrichment and verified simplification through `web/App.svelte`.

### M2 · 2026-11-30

Implementation commits `6c540e8` and `0008f0e` reached `origin/main`. The normal [enrichment browser test](../../e2e/redesign-enrichment.spec.ts) prepared the real fixture locally, excluded a glossary card, kept reviewing while the explicit request was denied for allowance, and retried the unfinished pages. The retry included selected-page spans and prior objectives. It kept the exclusion when the provider proposed the same glossary objective and saved the distinct closure restriction. After reload the new card opened its verbatim evidence on physical page 4. A proposed simpler definition with an unsupported claim failed verification and left the original available. The Worker checks rejected unknown IDs, a different page's ID, a quote outside its referenced span, and a false claim using a valid ID. A qualified rewrite passed separately in the Worker test.

The browser used simulated provider decisions and an injected allowance denial. It exercised the real Worker validation and merge, while the offline browser tests supplied their own local material. Four browser checks, 89 unit tests and clean type checks passed. Semantic equivalence beyond exact evidence and normalized expected ideas depends on the model applying prior learning objectives. Live structured-output coverage, including missed or misattributed spans, belongs to M6. Start M3 at `pageSections` and the browser `submitBatch` loop. A completed section and its cards must share the same IndexedDB commit.

### M3 · 2026-11-30

Implementation `a1a8e00` reached `origin/main`. The [browser test](../../e2e/redesign-checkpoints.spec.ts) submitted a real two-section PDF, saved section one, and received a simulated verification failure in section two. After an edit and reload, explicit retry caused zero starts for section one and one verification start for section two. The initial four simulated starts became five across both attempts. The edit and both physical citations survived. A stale tab started zero provider calls. Injected failures before POST and while committing a result preserved the prior IndexedDB record and prevented additional sections from being sent. A reload showed the uncertain in-flight status and made continuation explicit. Existing page-outcome and stale-tab browser tests also passed. There were four browser checks, 92 unit tests and zero type diagnostics.

Unit checks changed the source and processing version, retained overlap counts across pending writes, and confirmed the original rubric supplies retry context. Older records keep saved cards and may use verifiable legacy drafts for an unchanged single-section page. They gain fingerprints the next time a page is submitted. When no result was committed, the learner may have to explicitly repeat an uncertain in-flight section, including provider work whose response was lost. Start M4 at `requiresPageImage` and the page scheduler. The live baseline obtained separately from the starting revision is in [redesign-baseline.md](../evaluation/redesign-baseline.md).

### M4 · 2026-11-30

Implementation `81c2fb1` reached `origin/main`. Two Edge runs compared the eight-page [routing fixture](../../e2e/redesign-vision.spec.ts) through the original upload and explicit enrichment. The two repeated margin marks went from vision to text and batched with adjacent text-only page 3. The repeated central diagram, ornament plus unique arrow, diagram-only page, and ambiguous marginal arrow all used byte-identical full renders. Physical ordering and eight human-keyed fixture cards, including the figure-only direction, survived the simulated verification. Full-image disclosure remains on the upload and enrichment actions.

Per run, browser POSTs fell from 8 to 6, image-bearing pages from 7 to 5, and request bytes from 490,779 to 352,410 (28.2% fewer). There were 16 simulated provider starts in each route, with a change in modality for two pages. Local classification in two fresh PDF opens took 35 and 40 ms. First POST was observed at 110–152 ms on the direct route and 438–583 ms after explicit enrichment, which reopened the saved PDF. That extra wait was measured after local preparation had already completed. The separate crop was 6,469 bytes versus 73,685 full. Visual inspection found the arrowhead survived but its two endpoint labels, caption and legend were lost, so full-page vision stays in use. The routing, crop and enrichment browser checks passed, as did 93 unit tests and type checks.

The omission rule is limited to repeated isolated filled corner squares, with an exact position, shape and fill match, on readable pages in selections of two to forty. Raster logos, rotations, nearby text and uncertain marks stay on the original image route. M6 will score real model output on the pinned corpus. Start M5 in `web/QuizPanel.svelte` and the existing bounded choice conversion and timing guard.

### M5 · 2026-11-30

Implementation commits `3c47458`, `5a92fb8` and `fc7bfcf` reached `origin/main`. The [demand browser check](../../e2e/redesign-quiz-demand.spec.ts) requested five questions with three eligible. It opened a shuffled three-item exam after a simulated allowance denial, scored 3/3 locally, reloaded the saved result and added only one item after an explicit second request. No generation or feedback POSTs were needed. Local smart practice with zero POSTs and the existing stale-tab choice fence also passed. The 97 unit tests include the wax overlap, a fair explicit red/blue/green timing item, equivalent durations and a changed parent objective. Both Worker paths preserve recall when the variant fails. Type checks reported no diagnostics.

In the [small live timing trial](../evaluation/redesign-timing.md), combined generation made four starts, used 62.62 Neurons and saved five choices. One had a partially true bound distractor. Its exact options reproduced the defect, and the added bound guard rejected it in both deterministic paths without removing recall. An explicit live conversion stopped on malformed output after one start and 13.38 Neurons, with zero saved choices. The tests compare those observations separately from the scripted verdicts. Standalone model yield and broader semantic distractor checking remain uncertain. Keep the local-first route's AI choices demand-driven and preserve direct combined generation for comparison and rollback. Start M6 with the pinned [baseline](../evaluation/redesign-baseline.md) and replay physical pages 2–6 with the candidate, then verify CI and record the rollout limits.

### M6 · 2026-11-30

The [starting trials](../evaluation/redesign-baseline.md) and [candidate trials](../evaluation/redesign-candidate-live.md) use the same PDF, physical pages 2–6 and 16 human-keyed objectives. They used Node 24.20.0, Edge 158.0.4370.45 and `@cf/google/gemma-4-26b-a4b-it` on Workers Free. The closing runtime was `6a526b899bf6b547a3df864186f67cafdefdc2ff`. The source comparison covered the rendered glossary, named table columns and units, qualified prose, ordinary columns, repeat marks and the arrow-only relationship. The closing sample retained all 16 keyed facts and three fair same-column choices.

| Live measure | Starting release, two trials | Closing candidate, one trial |
| --- | ---: | ---: |
| First usable card after the first generation or preparation action | 30.796–39.537 s | 33 ms |
| Full AI run, measured from its explicit action | 89.294–111.444 s | 38.724 s |
| Browser POSTs / provider starts | 4 / 10 | 0 / 0 for preparation, 2 / 8 for enrichment |
| Full-page images / total POST bytes | 3 / 277,814–277,972 | 1 / 73,399 |
| Input / output tokens | 11,643–11,678 / 3,146–3,408 | 6,411 / 1,470 |
| Reported Neurons total / per reviewed usable recall card | 191.96–198.79 / 17.45–19.88 | 98.37 / 6.15 |
| Full keyed objectives / recall cards passing source review | 11–12 / 10–11 | 16 / 16 |
| Fair choices / saved choices | 6 / 10 and 5 / 10 | 3 / 3 |

The disconnected starting flow attempted one POST and delivered no cards. The final offline flow committed all five lookup cards by 44 ms, saved final outcomes by 59 ms and showed completion at 73 ms. In the browser acceptance it also opened actual page images, completed self-review and resumed and scored a quiz with zero POSTs. Earlier candidate replays located prose loss at citation parsing when the provider omitted all block IDs. Commit `6978c21` recovered only unique exact matches and made the arrow direction explicit. The next replays found source-scope and rubric errors that passed semantic verification. Commits `2f9ff7f` and `6a526b8` narrowed the extraction and recall behavior. The closing check observed the pressure question being corrected before verification and all ten enriched text explanations matching their quotes verbatim. The timing and transformed-graphic review fixes reached `main` in `fa6cae2` and `f785643`.

The synthetic retry comparison used the starting Worker on the same dense section text and the candidate in the learner browser. The starting retry repeated four simulated provider starts. The candidate replayed only the failed verification, one start, for four initial and five total. Source or processing-version changes invalidate the relevant fingerprint, and lost responses can still leave uncertain in-flight work. A separate in-process replay used the scoped Worker, a simulated ledger and fixed model output for the pinned pages. It reserved 1,736 Neurons over ten starts at the beginning and 1,323 over eight starts with the candidate, or 108.50 and 82.69 gross reserved per usable card in that simulation. Fixed reported usage was 6.25 and 5, with 10 and 8 settled in the ledger after rounding. Live local runs had no hosted reservations.

Recommended rollout defaults are local preparation first, explicit AI enrichment, exact cited wording for structured text explanations, full renders for figures and uncertain graphics, and quiz conversion only when the learner requests more. Keep the direct AI upload available as a rollback route. The closing data are one English synthetic document and one execution of the exact-explanation runtime. Wider layouts, semantic question quality on new subjects, and standalone quiz conversion yield need broader assessment. The live timing trial's malformed conversion remains a measured zero-yield outcome.

TypeScript and Svelte reported no diagnostics. All 104 unit tests and 62 Windows browser tests passed, with the separately exercised starting baseline replay opt-in. The browser suite includes scripted inference and the scoped demo test. The final browser synchronization fixes are `3baedf7` and `7746425`. Both Windows builds and the scoped Worker dry run passed with 215 assets read by Wrangler. The simulated shared ledger and built demo browser checks exercised allowance denial and local scoring. The existing deployed demo returned 404 at its public root, 200 at the scoped app and health routes, and `noindex, nofollow, noarchive`. The probe made no inference calls. The candidate retains its 6,000-Neuron shared UTC-day limit and the tested Workers Free account has a 10,000-Neuron daily allowance. Its quota uses SQLite-backed Durable Objects. Cloudflare's current Free limits cover the scoped package. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

No production deployment was performed. The next release step is a separate review of the actual served assets, scoped routes and learner flow. For the current status of the original reproducibility milestone, see [IMPLEMENTATION.md](../../IMPLEMENTATION.md).
