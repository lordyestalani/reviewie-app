# Redesign timing choices

One local Workers AI trial per route on 30 November 2026. The local Worker ran on Node 24.20.0 and Wrangler 4.168.0 with `@cf/google/gemma-4-26b-a4b-it`. The source was the M5 working tree based on `3b5602b`. The Git blob IDs for `src/worker.ts`, `src/contracts.ts` and `src/inference.ts` were `4e68ea2327fd35edbecacde6abc28d8296eb3ee8`, `9ec2bdf0e602c4cec1eab4b114500d1363aba9b7` and `a67338cf5d39f26e6525e6d24bb47d3526e86c6d`, respectively. Cloudflare reported zero subscriptions on the audited account. The requests sent only the invented items below. The local flow has no hosted reservation ledger.

## Input and scoring key

Open a loopback Worker with `npm run dev`. Send JSON to `POST /api/generate` with `Content-Type: application/json`. For combined generation, use `pages` containing the physical page number and `text` from the table. Omit `deferChoices` to use the combined route. For standalone conversion, send `choiceCards` containing the two keyed parents below in order, with page, concept, question, explanation, `expectedIdeas` and text evidence. Use the entire corresponding passage as each `evidence.quote`.

| Physical page | Exact passage |
| --- | --- |
| 1 | Wax can harden while the vent is still open. A slot lets air escape while the vent is open. |
| 2 | The bell sounds only when the red lamp is on. It never sounds when the blue lamp is on or when the green lamp is on. At most one lamp is on at a time. |

| Concept | Question | Explanation | Sole expected idea |
| --- | --- | --- | --- |
| `airflow condition` | In which vent state does the passage describe air escaping through the slot? | A slot lets air escape while the vent is open. | While the vent is open |
| `bell timing` | When does the bell sound? | The bell sounds only when the red lamp is on. | When the red lamp is on |

The airflow statement supports recall about the open vent and a choice scoped to the vent state described in the passage. Wax hardening can occur during that same open-vent interval, so it cannot serve as the competing time in a general timing question. The passage also supplies a separate wax-hardening objective. The lamp passage supports a timing item keyed to red with blue and green as alternatives. It explicitly excludes both alternatives and gives the mutually exclusive lamp rule.

## Live results

The trial called the normal Worker handler directly over loopback. A local wrapper recorded the synthetic model proposals and verification indices, forwarded the original model requests and responses, and capped live starts at six. Elapsed request time includes inference, Worker processing and local transport. This run measured the API path. The browser tests cover the learner entry point.

| Operation | Response | Elapsed | Starts | Input / output tokens | Reported Neurons | Saved output |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Combined | HTTP 200 | 24,063 ms | 4 | 4,341 / 849 | 62.62 | 6 recall cards, 5 choices |
| Explicit conversion | HTTP 502 | 8,997 ms | 1 | 524 / 316 | 13.38 | 0 choices |

The combined run kept the qualified wax recall card and stripped its proposed distractor about a blocked slot even though the real model verifier approved it. The airflow recall asked for the slot mechanism and left the keyed vent state untested. The red-lamp choice used bare condition labels and had a defensible key. Three other choices passed human review. The remaining choice asked how many lamps can be on, keyed “at most one lamp,” and offered “exactly one lamp.” Exactly one can also satisfy the bound. A regression using those options reproduced the false acceptance in both Worker paths. The follow-up guard rejects that competing exact quantity and preserves the recall card.

The standalone trial produced a top-level array with a repeated card index, a wax timing distractor that can overlap the key, and an unsupported guaranteed bell claim. The Worker stopped at parsing with `invalid_model_output`. No verification call started and no scored item was saved. A second live standalone trial did not finish in this session. Real conversion yield remains uncertain. The [Worker fixtures](../../test/worker.test.ts) independently exercise the accepted explicit red/blue/green timing item, rejection of the wax overlap and bound overlap, numeric aliases, and an edited parent objective. Those verdicts are scripted and supply no estimate of model yield.
