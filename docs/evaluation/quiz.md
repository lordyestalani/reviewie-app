# Quiz acceptance

## 1. Pool and variants

`npm test` passed all 45 tests and `npm run check` passed. The new tests load a pre-quiz reviewer shape, parse three-option items, reject duplicate IDs and normalized labels, reject orphan keys, retain the base card when a variant fails validation, and invalidate a variant on revision change or base edit. A retried page preserves the existing edited card.

Checked the five bundled variants against the sample text and diagram. The egg hatches into a caterpillar, the larva feeds and grows, the chrysalis arrow points to the adult, a butterfly’s pupa is called a chrysalis, and the adult female starts a new cycle by laying eggs. Each item offers one supported answer. The diagram treatment and browser workflow are covered in Slice 3.

## 2. Local quiz engine

`npm test` passed all 50 tests and `npm run check` passed. The engine enforces zero, one, and full-pool limits, filters by revision and selection, and draws distinct cards at a fixed length. A controlled eight-item practice draw selected six difficult, one unseen, and one familiar card. All six equal-probability shuffle branches produced distinct three-item exam orders with identical results under opposite study histories.

The engine freezes item and option order, grades exam blanks as misses without signals, checks practice at most once, and submits an exam at most once. Retry skips revised or excluded cards, includes exam blanks, and leaves the earlier result and the ordinary round untouched.

## 3. Playable local workflow

The Edge browser checks exercised the five-question offline pool, a three-question practice with one miss and a separate one-question retry, and a three-question exam with two correct answers and one blank. The narrow practice view supported Tab, arrow keys, Space and Enter. Reload preserved the exam cursor, selection and option order. The exam exposed a neutral butterfly stimulus, then revealed the explanation and full page 1 citation after confirmation. Cancelling a replacement kept the prior selection, and returning to ordinary study kept its round and progress.

A stale tab could not overwrite a newer quiz choice and recovered with **Load saved version**. The IndexedDB version 3 upgrade retained a saved sample’s title and ordinary progress, added choices to its unchanged bundled cards, and fenced out a version 2 writer. A legacy PDF with no quiz questions accepted a locally authored variant and opened physical page 8. The only generation request in that scenario created the fixture reviewer. Quiz play sent no generation or feedback requests.

## 4. Generated variety

All 53 Node tests, the TypeScript and Svelte check, and all six quiz browser scenarios passed. The simulated comparison retained the same five base concepts and used five calls with either prompt. The quiz prompt retained two variants. The verifier rejected a two-correct-option item and an unsupported distractor, kept the qualified seven-day rule, and accepted only the correctly directed arrow. An unclear arrow and a reversed arrow remained out of both pools. An intentionally truncated response was counted. Malformed choice confirmations left the base card usable.

For the same simple one-card fixture, the demo reservation estimator budgeted 244 Neurons for the baseline generation and evidence calls and 280 with choices. The completion caps stayed at 4,096 and 1,024 tokens respectively. A separate demo-wrapper test reserved once per attempted call, kept the first page and its choice when the second page exhausted the allowance, and blocked further inference. The browser used a verified upload variant without additional generation or feedback. Its ordinary typed-feedback payload omitted the choice stem, options and key.

At this stage, local Wrangler enabled quiz generation and the demo still used the earlier recall prompt. Workers Free was confirmed on the existing account. The proposed broader comparison uses NASA’s Moon Phases physical pages 2–5, with renders only for pages 4–5, pending purpose-specific authorization. Once approved, reuse the prepared request if available or recreate it from the [Milestone 1 evaluation](milestone-1.md). Run the same body through local Wrangler with `--env live --var QUIZ_GENERATION:false` and `--env live --var QUIZ_GENERATION:true`, and record coverage against the handout, accepted variants, truncation, elapsed time, and reported and estimated Neurons. Keep request and response captures in an ignored evaluation directory.

## 5. Delivery rehearsal

The Windows checkout passed `npm test` (53 tests), `npm run check` (zero errors and warnings), `npm run test:browser` (22 tests in Edge), `npm run build`, `npm run build:demo`, and the demo Worker dry run. Relative documentation links resolved.

The scoped demo test exercises the compiled assets and the demo Worker on loopback with simulated AI and quota bindings. With AI paused, the bundled sample exposed five quiz questions, and a one-question practice finished with no inference. The separate keyboard walkthrough finished a three-question practice at 2/3 and retried exactly the one miss.

The demo rehearsal uploaded a synthetic PDF and generated five study cards from physical pages 6–9. Four variants passed simulated verification. The rejected archive-code variant left its ordinary study card available. With AI paused again, the mock exam showed four distinct questions and preserved option order, cursor, and three selections across reload. It scored 2/4 after submission. All four citations opened their original pages, and each supported the correct specimen number. Reopening results kept the score and the original three quiz signals, with no recall attempts or extra AI calls. The scoped entry sent the expected no-index header and the unscoped root returned 404.

At the time of this rehearsal, the broader handout comparison and production rollout were pending. The rehearsal sent no PDF content to Cloudflare. Milestone 4 remains open pending an independent operator.

## Follow-up on missing choices

On 28 November 2026, the owner retried physical page 3 of *Cool Frog Facts* locally. The current prompt returned seven study cards and proposed no choices in two Workers AI calls. Workers AI reported 61.45 Neurons. A separate offline Wrangler check confirmed the live environment passes the quiz flag as the string `true` and the Worker includes the choice instructions.

The owner approved one follow-up with the extracted text and rendered image from page 3 only. An experimental generation prompt explicitly asked the model to consider a choice for each straightforward identity, comparison, quantity, or condition. It provided a complete invented output example with a nested `choice` and retained the source-checking requirements. The first inference call returned `provider_error` after about 67 seconds, yielding HTTP 502 from the local Worker. The run reached neither card parsing nor independent verification. The provider reported no token or Neuron usage. The account check found no paid subscription, and the request was made on Workers Free.

The follow-up could not establish whether the prompt increases the number of supported choices. The following branch experiment used revised instructions.

## Quiz branch experiment

The local `quiz` branch puts mock quizzes and exams in the first instruction of the quiz-enabled prompt. It asks the model to attempt a choice for each card, gives examples of useful facts and alternatives, and shows a complete JSON card with a nested choice. The existing verifier still validates the regular card and the choice separately.

All 53 offline tests and the TypeScript and Svelte checks passed. The Worker fixture checks the prompt priority, the example answer key, and the recall-only prompt. No Workers AI calls were made for this branch experiment. To continue, compare accepted study cards and choice counts against the seven-card, zero-choice baseline from page 3 of *Cool Frog Facts* after obtaining approval for a fresh live request.

### Live check of the branch prompt

One approved Workers Free request sent the same page 3 text and render from *Cool Frog Facts* through generation and verification. The response took 21.8 seconds across two calls and reported 58.35 Neurons. It returned six study cards and accepted all three proposed choices, compared with seven study cards and zero choices in the earlier run. All three keys match the page. It identifies the Cuban frog as the smallest, the Goliath frog as the largest, and the Paradoxical Frog as the source of the largest tadpole. The trial omitted several measurements stated on the page, including the tadpole length range, so broader ordinary-card coverage is still unverified.

Replaying that exact response in a fresh local Edge context produced a three-question pool. The mock exam scored 3/3 and opened the original page 3 citation. The replay made zero additional Workers AI calls. This is one successful comparison on one page.

### Synthetic check and empty-pool follow-up

Two invented text pages exercised numerical facts, a qualified rule, classification, and an exception. Workers AI returned three ordinary cards and two verified choices for the tank-handbook page, and four ordinary cards and two verified choices for the library guide. All four keys matched the source. The heating question retained the open-vent condition and the 30-degree limit. The shelf choice tested recordings, leaving the atlas and journal assignments out of that question. Four model calls used 75.06 Neurons on Workers Free.

A separate live fallback request used one invented transport card and its quote. The model returned one verified choice and correctly keyed the shut vent. The two calls used 6.71 Neurons. Neither live check sent any PDF data. Tests also covered missing proposals, rejected proposals, recovery after the follow-up, the three-card bound, a nonempty pool that skips the follow-up, and shared quota rejecting the verification call. The browser displays the reason for an empty pool in quiz setup.

## Hosted rollout

The owner approved enabling the same quiz features on the existing unlisted Workers Free demo. That release enabled quiz generation, including the empty-pool follow-up under the shared 6,000-Neuron daily reservation limit. The demo browser rehearsal reads the deployed configuration from `wrangler.demo.json`. All 55 Node tests, the TypeScript and Svelte check, the scoped browser rehearsal, the demo build, and the Wrangler dry run passed.

On the deployed demo, the unscoped root returned 404 and the scoped health endpoint supplied the no-index header. In a fresh Edge context, the bundled sample had five quiz questions and preserved a 1/1 practice score after reload without any inference. One live invented-text request yielded three study cards and three verified choices. All three keys matched the invented source. The shared ledger reserved 318 Neurons, and Workers AI reported 34.53 Neurons across two calls. No PDF data was sent. The deployed fallback was exercised through the configured local quota rehearsal. The broader real-handout comparison remains pending.
