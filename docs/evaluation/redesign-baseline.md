# Redesign baseline

The starting generation code was recorded at `75b69b0122c744c3d08651e914fd6be70e15fc47`. The redesign plan refers to release revision `9228275`. The only difference between those revisions is the plan document.

The [synthetic PDF generator](../../e2e/redesign-fixture.ts) produces a 3,834-byte PDF with SHA-256 `1fe660b0eba7ed0018c3c386dbfe8c922e0522599820019f0b2ab4bbe76592d5`. Select physical pages 2–6. Page 1 is a cover. Page 7 is outside the range. The [prewritten answer key](../../e2e/redesign-answer-key.ts) has two glossary definitions, three table lookups, four qualified prose objectives, six two-column prose objectives and a figure-only arrow. Only the three named capacity lookups carry prepared choices. The repeated small square ornaments on pages 4 and 5 teach no objective. Page 6 labels both endpoints in the boxes, while the arrow direction is conveyed by its visible head on the right.

## Starting browser measurements

One fresh Edge 158.0.4370.45 run per mode on Windows, Node 24.20.0, with locked PDF.js 6.5.438, Vite 8.4.0 and Playwright 1.65.1. The [replay](../../e2e/redesign-baseline.spec.ts) follows upload and page selection in the normal UI. It substitutes only the Worker binding for the simulated mode and uses a real Worker handler without a binding for the disconnected mode. It records the first IndexedDB write transaction that completes with cards. Completion is the first measured read after the final UI settles. Times are wall-clock samples and include browser automation overhead. The model configured in the Worker is `@cf/google/gemma-4-26b-a4b-it`.

| Mode | Open to selection | Click to first committed card | Last commit | Completion observed | Browser POSTs | Provider starts | Recall / choices |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Simulated inference | 2,011 ms | 177 ms | 365 ms | 400 ms | 4 | 10 simulated | 16 / 3 |
| Worker disconnected | 2,046 ms | No usable card | 162 ms | 209 ms | 1 | 0 | 0 / 0 |

The simulated browser posted pages 2–3, 4, 5 and 6 in order. The request bodies were 396, 97,542, 109,560 and 71,131 bytes. Pages 4–6 included full-page renders. All 15 keyed text excerpts matched the extracted request text after whitespace normalization, and the figure page supplied an image. The simulated Worker reported 117 ms of browser request time, 300 input tokens, 120 output tokens and 6.25 Neurons (0.39 per card). The binding supplies fixed usage and human-keyed candidates and verdicts, so these are routing and accounting observations. They cannot estimate model accuracy, service latency or actual Neuron usage. No demo reservations were involved. The disconnected browser attempted only the 396-byte request for pages 2–3 and stopped with the remaining pages unsubmitted.

Replay with `REVIEWIE_MEASURE_BASELINE=1` and `npm run test:browser -- e2e/redesign-baseline.spec.ts` on the starting generation code. Set `REVIEWIE_BASELINE_OFFLINE=1` for the disconnected mode. Use the pinned browser or record the executable version when setting `REVIEWIE_CHROMIUM_EXECUTABLE`.

## Starting browser with real Workers AI

Two live trials on 30 November 2026 used the same fixture bytes and physical selection from `a7ac819` in an isolated copy of the starting revision. A fresh Edge 158.0.4370.45 context in each trial took the normal **Upload a PDF → Page range → Generate reviewer** path on Windows. The runs used Node 24.20.0, PDF.js 6.5.438, Vite 8.4.0, Playwright 1.65.1 and Wrangler 4.168.0. Vite forwarded the browser requests to the loopback Worker with `wrangler dev --env live`. The existing account reported zero subscriptions in the Cloudflare preflight. Only the invented pages and the app's resulting request context were sent to `@cf/google/gemma-4-26b-a4b-it` through its Workers Free binding. Reserved Neurons are unavailable because the hosted ledger is absent from this local flow.

The browser observer timed the click, each POST through response headers, the first IndexedDB transaction to commit cards, and the first read after the completed UI appeared. A POST's time includes routing, Worker processing, inference and response transport. Counts and token usage come from the Worker responses. Checks compare saved material with the [human key](../../e2e/redesign-answer-key.ts). An objective counts as covered when a saved prompt can elicit the keyed fact from its cited physical page. A fair choice has one defensible key supported by that page and tests the parent card's objective. The local response exposes counts and categories for discarded proposals but generally omits their content.

| Trial | Open to selection | First card commit | Final commit | Completion observed | POSTs / provider starts | Input / output tokens | Reported Neurons |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,020 ms | 39,537 ms | 89,164 ms | 89,294 ms | 4 / 10 | 11,643 / 3,408 | 198.79 |
| 2 | 2,851 ms | 30,796 ms | 111,256 ms | 111,444 ms | 4 / 10 | 11,678 / 3,146 | 191.96 |

Both trials received four HTTP 200 responses. Pages 2–3 were sent together as text. Pages 4, 5 and 6 were sent separately with images and context from earlier accepted cards. In trial 1 the four requests took 39,362, 24,415, 11,525 and 13,031 ms, with bodies of 396, 97,469, 109,351 and 70,598 bytes. In trial 2 they took 30,346, 50,272, 22,698 and 7,227 ms, with bodies of 396, 97,469, 109,430 and 70,677 bytes. Both trials completed generation without retries, follow-up requests, failed pages or reported truncations. The trials did not exercise interruption or rework.

| Trial | Saved recall / choices | Full keyed objectives | Fair choices | Usable recall after source review | Neurons per saved / usable recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 12 / 10 | 11 of 16 | 6 of 10 | 10 | 16.57 / 19.88 |
| 2 | 13 / 10 | 12 of 16 | 5 of 10 | 11 | 14.77 / 17.45 |

Both trials partially tested the latch objective. The expected answer included the latch release, while the question asked what opened the vent. Both omitted pressure rising during pumping, where the water drains and the technician recording both readings. Trial 1 also omitted wax hardening while the vent is still open. All 15 keyed text excerpts were in the POST bodies, so the losses occurred after extraction. The Worker counted one rejected recall proposal each on pages 4 and 5 in trial 1 and one on page 5 in trial 2. Assigning a specific omission to generation or rejection would require the discarded proposal text. The local page renders showed the glossary, the tray capacity header and rows, the qualifications on page 4 and both prose columns on page 5. Page 6 visibly pointed from the Return desk to the Sorting shelf, which both trials correctly saved. The page 3 choices correctly associated all three row labels with their capacities, preserved the units and used the same-column alternatives. The saved text quotes matched the corresponding physical page after normalizing whitespace.

Usable recall counts exclude the partially prompted latch card in each trial and one additional card per trial. Trial 1's log-check explanation added a mandatory “must” to the source's descriptive wording. Trial 2's temperature question asked how the temperature stays low, implying a mechanism where the source describes events that coincide. Both cards still elicited their keyed facts.

In both runs, the review flagged the station seal's sorting-label alternative, the vent-closing alternative about wax hardening, a valve-opening alternative about rising pressure, and alternatives for the log-check timing. The cited excerpts cannot rule out overlap with those options. Trial 2's temperature choice also inherited the causal reading from its recall stem. Both runs recorded one source-rejected choice on page 4, one choice whose parent was rejected on page 5, and one choice dropped for visual evidence on page 6. The two runs provide a comparison point on this fixture. They leave the service latency, coverage and quiz fairness on other handouts unmeasured.
