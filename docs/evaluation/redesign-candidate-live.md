# Redesign candidate live comparison

The original candidate was `fc7bfcf3861d44239b41d4ab204f7f9d16d6948f`. The citation and direction revision was `6978c21b7ca7a6b5a986ad89d8e5d44e381e90c4`. The prose-scope revision was `2f9ff7f39f74b2055ce1400303fa764190c34716`. The fixture was the same 3,834-byte [synthetic PDF](../../e2e/redesign-fixture.ts) used in the [starting comparison](redesign-baseline.md), with SHA-256 `1fe660b0eba7ed0018c3c386dbfe8c922e0522599820019f0b2ab4bbe76592d5` and physical pages 2–6 selected. The [prewritten key](../../e2e/redesign-answer-key.ts) supplies 16 objectives. The starting visual review confirmed the glossary, long table row labels with units, visible qualifications, two prose columns, repeated square ornaments and the diagram-only arrow.

Fresh Edge 158.0.4370.45 contexts on Windows used Node 24.20.0, PDF.js 6.5.438, Playwright 1.65.1, Vite 8.4.0 and Wrangler 4.168.0. The local Worker used `@cf/google/gemma-4-26b-a4b-it`. Cloudflare reported zero subscriptions on the audited Workers Free account. Each context selected **Prepare on this device** followed by **Enrich with AI**. Vite forwarded requests to the loopback Worker. A local observer forwarded the real provider calls and recorded synthetic proposals, verifier indices and per-call elapsed time. The local route has no hosted reservation ledger.

Timings run from each click to the recorded IndexedDB commit or the observation after the completion message. The first local commit contains usable lookup cards. The first enrichment commit adds an AI card to the saved local reviewer. POST timings include Worker execution and transport. The provider measurements cover the AI binding round trip. Browser measurements also include PDF processing and saving.

## Original candidate results

| Trial | Open to selection | Local first commit | Local five cards committed | Local final commit | Local completion observed | Local POSTs / starts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,574 ms | 68 ms | 85 ms | 127 ms | 203 ms | 0 / 0 |
| 2 | 1,092 ms | 38 ms | 50 ms | 81 ms | 159 ms | 0 / 0 |

| Trial | First and final added-card commit | Enrichment outcome observed | POSTs / starts | Input / output tokens | Reported Neurons | Saved recall / choices |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 49,278 ms | 49,486 ms | 2 / 6 | 4,220 / 1,339 | 74.88 | 6 / 3 |
| 2 | 69,145 ms | 69,557 ms | 2 / 6 | 4,222 / 1,204 | 71.22 | 6 / 3 |

Both runs sent pages 2–5 in one 2,078-byte text-only request and page 6 in a 70,245-byte image request. Trial 1 POSTs took 37,438 and 10,862 ms, including 47,920 ms across six AI binding round trips. Trial 2 POSTs took 24,373 and 44,042 ms, including 68,280 ms across the six round trips. Both POSTs returned HTTP 200 in each run. The text response reported generation failures on pages 4 and 5. There was no quiz conversion or retry. Reported Neurons per saved recall card were 12.48 and 11.87. The same figures per fully assessed objective were 14.98 and 14.24.

| Physical pages | Human score and earliest observed loss |
| --- | --- |
| 2–3 | Local preparation saved all five keyed lookups. The glossary definitions were exact. Each table card quoted its full row separately from the column header and paired the correct label with 2, 4 or 6 trays. The three single-answer choices used same-column values and preserved the unit. The enrichment proposals were empty for these pages, which already had coverage. |
| 4 | All four keyed quotes reached the model. Trial 1 proposed all four topics. Trial 2 combined the airflow fact into the vent-opening answer and asked no question about its timing. The Worker discarded all four trial 1 and all three trial 2 proposals before semantic verification because their text evidence omitted the supplied `p4-0` block ID. |
| 5 | All six keyed quotes reached the model. Each trial proposed pressure during pumping, the valve threshold, the drain and low temperature while air leaves. It combined recording both readings with log timing in a fifth card. Trial 1 also added “must” to the descriptive log sentence. The Worker rejected all five proposals each time before semantic verification because the text evidence omitted the supplied `p5-0` block ID. |
| 6 | The model proposed the correct arrow and the verifier confirmed it in both runs. The saved explanation and citation identify the direction from Return desk to Sorting shelf. The `expectedIdeas` contain just the two place names, which the question already supplies. The rubric does not require the learner to state the direction, so the human score gives partial coverage. |

Five of 16 objectives were fully assessed and the figure was partially assessed in both runs. All three saved choices passed source and fairness review. The starting pipeline fully assessed 11 and 12 objectives and yielded 6 and 5 fair choices. Both candidate runs halved browser POSTs and used four fewer provider starts than the starting runs. The lower spend came with dropped prose coverage. The four text generation calls consumed 56.53 and 52.86 reported Neurons and added zero cards.

## Revised candidate results

The revised Worker can recover a missing block ID when exactly one supplied source span matches the quotation and keeps that span's original text. It also makes the direction explicit in the expected ideas when an arrow question supplies both endpoint names. Each revised trial repeated the original learner steps on the same physical pages.

| Trial | Open to selection | Local first commit | Local five cards committed | Local final commit | Local completion observed | Local POSTs / starts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 964 ms | 30 ms | 38 ms | 50 ms | 76 ms | 0 / 0 |
| 2 | 1,366 ms | 40 ms | 54 ms | 76 ms | 95 ms | 0 / 0 |

| Trial | First added-card commit | Final commit | Enrichment outcome observed | POSTs / starts | Input / output tokens | Reported Neurons | Saved recall / choices |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 37,247 ms | 44,710 ms | 45,087 ms | 2 / 8 | 6,157 / 1,430 | 94.97 | 15 / 3 |
| 2 | 46,647 ms | 53,950 ms | 54,001 ms | 2 / 8 | 6,149 / 1,420 | 94.63 | 15 / 3 |

Each trial sent one 2,078-byte text request for pages 2–5 and one 71,196-byte image request for page 6. These took 36,554 and 7,387 ms in trial 1 and 46,176 and 7,239 ms in trial 2. Totals across the eight AI binding round trips were 43,839 and 53,349 ms. All five pages completed in both trials, with no failed pages, truncations, retries or automatic conversion. Pages 2 and 3 returned no new proposals. The Worker sent all four page-4 and five page-5 proposals to verification with correct block IDs, and the verifier confirmed all nine in each run. The proposals already supplied their IDs, so the live trials show the corrected prompt path. The deterministic tests exercise recovery when a proposal omits its ID. The page-6 proposal passed verification in both trials and its saved expected answer explicitly said the transition goes from the Return desk to the Sorting shelf.

| Physical pages | Human score and earliest observed loss |
| --- | --- |
| 2–3 | Both trials retained the five exact-source local cards and all three fair capacity choices. |
| 4 | Each trial saved the four keyed recall prompts with exact quotes, including the airflow condition and the wax overlap. The latch question asks for the cause shared by the latch release and vent opening. The vent closure card retains the cooled-tray condition. |
| 5 | Both trials preserved the valve condition and tested the pump relationship. The pressure card describes the pump as the cause where the source says pressure rises when it pushes water. The drain question added “once the valve opens” to both runs and trial 1 repeated that condition in the explanation. The drain quote says only “Water flows out into the drain.” Both temperature questions supply the air-escape condition, then require it again in the rubric alongside the temperature response. The recording and log facts share a card in both trials. Trial 1 changes the descriptive “is checked” into “must be checked”. Trial 2's stem attributes the log action to the technician, while the source leaves the actor unstated. These issues originate in generation and passed semantic verification, with exact citations. |
| 6 | Both trials fully assessed the correct Return desk to Sorting shelf arrow and preserved the physical page. |

Across 15 saved cards, both trials represented the 16 keyed facts. Twelve cards passed human review for scoring in each run, excluding the three page-5 cards with the drain stipulation, the extra rubric requirement, and the combined log and readings issue. Reported Neurons per saved card were 6.33 and 6.31. Per card passing the human review they were 7.91 and 7.89. Both runs saved three fair choices, supplied by the local table. The revised trials halved the browser POST count, reduced full-page renders from three to one, and used eight provider starts versus ten at the starting revision. The samples measure one invented PDF, and the model accepted unsupported material despite correct physical citations.

## Prose-scope revision results

This revision splits geometry-detected two-column prose into full sentence spans. Its generation prompt calls for independent objectives. Before verification, the Worker can remove an unsupported trailing timing premise, replace an unsupported obligation with the original source wording, and drop rubric ideas already supplied in the question. The same browser observer and real binding recorded the replay. Cloudflare again reported zero subscriptions.

| Trial | Open to selection | Local first commit | Local five cards committed | Local final commit | Local completion observed | Local POSTs / starts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3,144 ms | 56 ms | 97 ms | 137 ms | 216 ms | 0 / 0 |
| 2 | 1,188 ms | 33 ms | 45 ms | 65 ms | 80 ms | 0 / 0 |

| Trial | First added-card commit | Final commit | Enrichment outcome observed | POSTs / starts | Input / output tokens | Reported Neurons | Saved recall / choices |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 45,450 ms | 50,550 ms | 51,021 ms | 2 / 8 | 6,424 / 1,476 | 96.33 | 16 / 3 |
| 2 | 39,987 ms | 45,564 ms | 45,776 ms | 2 / 8 | 6,461 / 1,513 | 100.00 | 16 / 3 |

The 2,262-byte text request for pages 2–5 took 44,792 and 39,612 ms. The page-6 request with the sole image took 5,015 and 5,489 ms, measuring 71,126 and 71,143 bytes. Total AI binding round-trip time across eight starts was 49,725 and 45,021 ms. All responses returned HTTP 200, with no page failures, truncations, follow-ups or retries. Both runs saved the five exact-source local cards and all three fair table choices. The model submitted no additional proposals for pages 2 and 3. It proposed and the verifier accepted four page-4 cards, six page-5 cards and one figure card in each run.

| Check | Earliest observed result |
| --- | --- |
| Drain | Both proposals asked where water flows out and keyed the drain. The unsupported valve-opening condition was absent at generation. Both exact drain quotes and answers were saved. |
| Temperature and air leaving | Both proposals asked what happens to the temperature as air leaves and expected only that it stays low. The already-supplied condition was absent from the rubric at generation. The exact quote preserved both halves of the relationship. |
| Readings and log | The model separately proposed recording both readings and checking the log before closing, using two distinct sentence blocks. Trial 2's log proposal said “must be checked”. The Worker restored “The log is checked before closing.” before verification, and the corrected explanation was saved. Both readings explanations added “is responsible for” to the descriptive sentence about what a technician records. The verifier accepted that duty wording. |
| Pressure and valve | Both pressure explanations added a causal claim to the source's “when” wording. Trial 2's pressure stem and answer preserved the temporal relationship. Trial 2's valve explanation also said the valve was “designed to” open at the limit, while the source states the behavior. Verification confirmed these proposals with correct text quotes. |
| Figure | Both proposals asked for the transition from the Return desk. The expected answer named the Sorting shelf in the correct direction, and verification confirmed the physical page-6 arrow. |

All 16 keyed topics were assessed in separate cards. The two replays restored the baseline objectives and covered the three page-5 facts both starting trials omitted. Under a strict read of each explanation, 14 and 13 cards passed human review. That excludes the added causal and duty claims in both runs and the added design claim in trial 2. The corresponding Neuron figures were 6.02 and 6.25 per saved card, or 6.88 and 7.69 per card passing that review. All 11 AI cards in each trial used the expected physical page. Each text proposal supplied a matching block ID, so this result exercises the revised prompt and sentence extraction. Trial 2 separately exercises obligation repair before semantic verification. Compared with the starting runs on the same fixture, these replays halved browser POSTs, reduced provider starts from ten to eight, and sent one full-page render instead of three. The starting model reported 191.96–198.79 Neurons per run.

## Exact-explanation revision

One closing replay used the runtime at `6a526b899bf6b547a3df864186f67cafdefdc2ff` on the same fixture, browser and fresh local context. The revision uses the verbatim evidence for structured text explanations before sending cards to verification. It also reframes a causal question as a timing question when the sole evidence is a simple temporal statement. Cloudflare again reported zero subscriptions.

| Phase | Start to first committed card | Final commit | Completion observed | POSTs / provider starts | Input / output tokens | Reported Neurons |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local preparation | 33 ms | 59 ms | 73 ms | 0 / 0 | 0 / 0 | 0 |
| Explicit enrichment | 32,844 ms | 38,423 ms | 38,724 ms | 2 / 8 | 6,411 / 1,470 | 98.37 |

The selection screen opened in 1,192 ms. Local preparation committed all five lookup cards by 44 ms. The enrichment requests were 2,262 bytes for text-only pages 2–5 and 71,137 bytes for page 6 with the sole image. Requests took 32,493 and 5,504 ms. Total AI binding round-trip time was 37,916 ms. Both POSTs returned HTTP 200. All pages completed without retries, truncation or quiz conversion. The model returned no new candidates for already covered pages 2 and 3, then proposed and the verifier accepted four vent cards, six distinct two-column cards and the figure card.

The model again proposed “What causes the pressure to rise?” The Worker sent “The pressure rises. When does this happen?” to the verifier, with the pumping condition as the sole expected idea. The saved explanation exactly matched the physical page-5 quote. All ten enriched text cards used their exact quotes as explanations. The valve, readings and log cards kept the threshold and descriptive wording without adding a design purpose, assigned duty or obligation. The drain question asked where the water flows, and the temperature question expected only the stated temperature outcome. The page-6 card asked for the relationship between the two labels and required the correct direction from Return desk to Sorting shelf.

All 16 keyed recall cards and all three same-column choices passed source review in this sample. The final run used 6.15 reported Neurons per usable recall card. The two starting runs used 191.96–198.79 Neurons with four browser POSTs and ten provider starts each. This closing replay measured one synthetic document and one execution of the revision.
