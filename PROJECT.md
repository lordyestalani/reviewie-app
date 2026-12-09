# Reviewie project reference

This is the source of truth for v1. The design is approved. The [milestones](IMPLEMENTATION.md) define acceptance checks and the [contributor instructions](AGENTS.md) define how each task reaches main.

## Purpose and objectives

Reviewie is a planned nonprofit study tool for learners who already have a readable PDF and want to explain its ideas in their own words. Its first preset, **Simplify and repeat**, combines concise definitions with repeated practice. Success means a learner can explain the concept, check the source, and revisit what they missed.

- Preserve the meaning of the source, including conditions and exceptions, when shortening explanations.
- Ask questions about relationships visible only in diagrams as well as ideas stated in prose or bullets.
- Accept accurate paraphrases and give specific feedback on missing ideas.
- Make the experience reproducible on an ordinary laptop using the learner's own Cloudflare account for inference.

## Agreed first-version workflow

1. **Start.** Choose **Try a sample** or **Upload a PDF**. The bundled butterfly sample opens immediately with prepared cards and an original diagram. Uploads support official handouts with selectable text and figures, including pages that consist of a diagram within an otherwise readable PDF. Handwritten notes and wholly scanned documents are outside the first version.
2. **Choose pages and prepare.** Show the PDF page count and let the learner choose the whole document or an inclusive range. **Prepare on this device** saves exact-source glossary and table cards as each page is read and can make choices from comparable values in one column. Learners can review and quiz with AI disconnected. Show the local outcome for every selected page and explain that local preparation covers supported lookups. **Enrich with AI** adds verified material to that reviewer using the selected page text, source structure, and a bounded summary of saved objectives. **Generate reviewer** offers the existing AI upload. Send each page with a rendered image in its own request. Batch up to four consecutive text-only pages. If only pages 10 and 12 need images in a selection of pages 8–12, the requests cover 8–9, 10, 11, and 12 in that order. Keep physical page numbers in citations. Explain that AI receives extracted text and may receive a full image of a selected page when it contains graphics. Explain which answer and card fields typed feedback sends. Show the current request and make completed cards available as each result is saved. Distinguish failed requests and pages that still need to be submitted. Let the learner retry unfinished pages explicitly. Skip questions whose answers depend on unclear arrows or unreadable labels.
3. **Understand.** Each card has a short explanation, a recall question, expected ideas, supporting evidence, and a link to its original page. A diagram question keeps the relevant figure visible. **Explain more simply** can add an independently verified restatement to an unchanged local definition. The original wording and rubric stay visible and available for practice. Disclose the fields sent before starting the request.
4. **Recall.** Hide the explanation and invite a typed answer. Compare its meaning with the cited evidence. Feedback identifies what the learner got right and a specific correction when needed. If the learner disagrees with a partial or missed rating, they can open the cited page and choose **Mark as understood**. Use their decision to remove the card from this round's retry queue and save that choice with their progress.
5. **Repeat and resume.** On any card, learners can choose self-review, even when AI feedback is available. Reveal the expected ideas and choose **Missed it**, **Almost**, or **Got it**. These count as missed, partial, or understood in the same repetition schedule as AI feedback. Self-review uses no model call. Learners can switch back to typed AI feedback on the next card. Reintroduce difficult ideas after intervening cards when available. Offer a retry at the end of the round. Store the review material, source, and progress on the device so the learner can resume.
6. **Start another round.** Default to **Quick review** for a new round in a saved reviewer. Use local practice history to select up to ten cards, reserving six slots for difficult cards, three for unseen cards, and one for familiar cards when available. Give unused slots to the remaining difficult, unseen, then familiar cards, in that order. Prioritize the least recently practiced within each group and randomize ties once when a round starts. Keep **Practice all** available. Scheduling requires no AI call. Resume an unfinished round with its saved order.
7. **Rename or delete a saved reviewer.** Rename from the library or study view and keep the source, cards, edits, and study history. Before deletion, show the reviewer name and explain that confirming removes the reviewer and its data from this browser. Cancel keeps the reviewer available. Export and import are deferred beyond v1.
8. **Create or resume a quiz.** Choose smart practice or a mock exam and a fixed number of available questions. Label the keyed option **Correct** and a wrong selection **Incorrect** after checking a practice answer or submitting an exam. Start result review at the first missed or unanswered question and group those items together for quick access to the learner’s answer, explanation, and source. Browsing results preserves the score. Resume the saved quiz or return to the ordinary review queue. Use the source view to add a local choice variant to a saved card.

### Coverage of the selected pages

The approved [quiz extension](docs/plans/feature.md) adds smart practice and mock exams from a single saved reviewer. A study card may carry one validated single-answer choice variant. The choice belongs to the current card revision. Editing the card invalidates that variant while keeping the ordinary review material usable. Uploaded visual cards stay in ordinary review until Reviewie can provide an answer-safe quiz figure and equivalent description. The bundled butterfly quiz has a prepared figure for its visual item. Quiz delivery and acceptance are tracked separately from Milestone 4.

Aim for a recall question for every distinct concept the selected text or a readable diagram teaches. Merge repeated explanations when the same answer would satisfy both prompts. If a figure or later paragraph adds an independently testable relationship, condition, or exception, cover that idea too. Keep a citation to the page that supports each expected answer. After generation, keep a physical-page summary of cards added, already covered material, pages with no viable proposal, and failures. Report when a legacy reviewer has no page outcome recorded. Quick review selects a shorter practice round from this saved material.

Use layout-aware extraction for consistently aligned text rows and columns. Keep table headings and each row’s label and value together, including tables with long labels and restrictions. Read ordinary two-column prose in column order. Process dense pages in overlapping sections while retaining their physical page numbers. Commit each section’s result with its cards before starting the next. An explicit retry skips completed sections and can verify saved drafts when their source and processing versions match. Carry a bounded summary of original verified concepts between batches and across reloads.

On enrichment of a selection of two to forty pages, the browser can omit matching small filled corner squares on readable pages. It checks graphic identity, position, nearby text, and other drawings before omitting an image. Meaningful figures, diagram-only pages and uncertain graphics use full-page renders. The original PDF remains available at every citation.

### Accuracy and card corrections

Before adding a card to practice, require supporting evidence from its cited page. Local templates preserve the exact definition or cell value and show the column heading separately from the row quote. An independent model call checks AI-proposed questions, explanations, and expected ideas against the cited text or page image. For a diagram question, the figure must show the relationship the expected answer describes. Skip a proposed question when its answer depends on guessing. The same verification pass judges an AI-proposed choice separately from its ordinary card. Keep a valid ordinary card when its choice is rejected. The hosted Worker reserves from the same shared daily allowance for generation, verification, and follow-up calls. The source view provides zoom and selectable page text when the PDF includes it, so learners can check the evidence.

Structured text enrichment shows the exact cited wording as the explanation. It keeps a time relationship as timing when its source does not establish a cause. Questions and expected ideas still go through independent verification.

The direct **Generate reviewer** route asks the model to attempt a fair choice for each eligible text concept. **Enrich with AI** adds recall material to a locally prepared reviewer. It defers AI choices until the learner requests more in quiz setup. A learner can start with the ready questions when the pool falls short of the desired length. Both AI choice paths verify the parent card’s learning objective. The learner should be able to use the expected answer to choose the key. Rewording and scenarios that apply the same rule are valid. A nearby fact needs its own study card even when the same quote supports it. The source and question must rule out every distractor, including equivalent quantities and overlapping timing conditions.

From the source view, learners can edit a card's question, explanation, or expected answer, or exclude the card from practice. Save edits and exclusions on the device without an AI call. Use the corrected content for future practice and feedback. An excluded card stays out of the current queue, Quick review, and Practice all.

When direct quiz-enabled generation finishes with an empty pool, try at most one automatic follow-up per saved reviewer using up to three unchanged, included and verified text cards. Local-first reviewers use explicit quiz expansion and never run that automatic follow-up. From quiz setup, the learner can generate more from up to three included text cards per request. If available, use a bounded exact excerpt around the saved quote for the explicit request. After an automatic attempt completes, allow one completed manual retry of that revision when the normalized excerpt contains additional source text. Skip inference when the excerpt is unchanged. Verify choices against their own excerpts. A failed or interrupted request leaves the cards available to retry. After a completed manual attempt, offer other eligible cards and later revisions. Disclose what text each action sends before it starts.

## Operating modes and hosting

The v1 web app uses Svelte for the study interface, TypeScript for the browser and Worker code, and Vite for local development and builds. Both modes use the same interface and review scheduling rules.

Reviewie is intended to be free to use and released under an open-source license. The owner has a hard $0 operating budget for the entire hosted demo, including compute, storage, hosting, and AI inference. Use free plans with hard limits. When an allowance is exhausted, pause the affected operation until it resets. The local setup guide must also provide a $0 path using the operator's own free allowance.

| Decision | Local app | Unlisted hosted demo |
| --- | --- | --- |
| Features | Full sample, uploads, diagrams, feedback, and repetition | Same study flow, with shared usage limits |
| AI usage | The operator's own Cloudflare account and quota | The owner's account and a server-enforced shared daily allowance |
| Audience and access | Experimenters follow the README to run the full web app from source, open it in their browser, and connect their own Cloudflare account for AI. | The owner shares the link on request with interested people, including technical recruiters, fellow developers, and students. Limited distribution helps reduce traffic and conserve the shared AI allowance. Anyone with a forwarded link can open it. Keep the URL out of public navigation and documentation, and request exclusion from search indexing. |
| When allowance runs out | Explain provider availability and keep saved cards usable | Pause new AI work and keep the sample and saved cards usable. Local installations remain independent. |

Use free, open-source development tools, language tooling, and libraries. Choose an openly licensed vision model that runs within the free allowance and evaluate it on a real handout. Cloudflare's managed free tier is acceptable for hosting and inference in both workflows. Local operators can run the app on their laptop while their own Cloudflare account handles the model. Keep AI credentials server-side and store learner material on the device. No learner account is required in the proposed first version.

## Approved architecture

Page selections use the PDF's physical page order starting at 1, including covers. Use that same numbering when opening a citation. A printed page label may differ. Before generation, show which pages will leave the device. Store the PDF and progress in the current browser profile. Reject a save or delete from a tab with an older copy and offer to load the last saved version. Clearing the site's data removes that local copy.

The browser uses PDF.js to read pages and IndexedDB to store reviewers and progress on the device. Store each original PDF separately from its reviewer progress and load it on demand for generation or citation display. Reviewie's original code is released under the [MIT License](LICENSE). The TypeScript Worker handles generation and feedback. Before hosting the demo, implement a single server-side counter shared by all visitors. Measure the cost and accuracy of selected pages before choosing a document limit.

With the Analytics Engine binding configured, the hosted Worker records one diagnostic point per scoped API invocation. Its fields are a fixed operation label, HTTP status, elapsed time, rounded request size when available, and flags for provider failure and quota blocking. Keep automatic invocation logs, traces, Issues, and Logpush disabled so request URLs stay out of this telemetry. [Hosted diagnostics](docs/evaluation/milestone-3.md#hosted-diagnostics)

## Initial inference limits

The local app and hosted demo use Gemma 4 26B A4B and accept up to four selected pages per generation request. The demo budgets 6,000 Neurons per UTC day across all visitors, including active reservations. After a successful call with known usage, the ledger releases unused reservation headroom. Unknown usage and timeouts keep their full holds. When reported usage exceeds a reservation, the ledger records the adjustment and pauses new AI work for that day. The owner’s Workers Free account enforces its own spending ceiling. Local operators use their own account and allowance. [Worker evaluation](docs/evaluation/milestone-1.md) · [Hosted deployment and checks](docs/evaluation/milestone-3.md)

## Evaluation and future directions

Local model and user-configured API integration are future contributor recommendations. Workers AI remains the supported inference provider. See the [README recommendations](README.md#future-research-and-iterations) for the evaluation evidence.

Start with English handouts, generated cards, and English answers in the learner's own words. If first testers commonly answer in Filipino or Taglish, include those paraphrases in model evaluation and report their results separately.

Version one uses the browser for both local and hosted use. Revisit desktop packaging if people who want to run their own instance find the source setup difficult.

Evaluate with the original butterfly sample and one representative official handout. Check a correct paraphrase, a partial answer, a plausible wrong answer, a diagram-only fact, and an ambiguous figure. Record page citations, feedback errors, response time, and usage per PDF and per answer.

The longer-term idea is five switchable study presets. Big-picture overviews, example-first explanations, visual review, and applied practice are candidates alongside repetition. Future research can compare which activity learners choose for a given topic, which helps them explain it later, and how often diagram or feedback errors require correction. Record findings before deciding which preset to build next.

The [original design](docs/superpowers/specs/2026-11-25-reviewie-design.md) and [early implementation draft](docs/superpowers/plans/2026-11-25-reviewie.md) retain the reasoning behind earlier proposals. The root references govern current decisions and milestone order.
