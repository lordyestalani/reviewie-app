# Privacy and resilience checks

## What leaves the device

| Action | Data sent to the Worker |
| --- | --- |
| Prepare on this device, self-rate, flag a card, export and restore | No study content. A separate health request checks AI availability. |
| Generate or enrich | Selected physical page or section text, layout evidence blocks where available, and a bounded set of earlier verified objectives for deduplication. Pages with figures may include the entire rendered page. A retry may include saved candidate cards for the same source section. |
| Generate more quiz questions | Up to three eligible text cards. A manually requested conversion can include a bounded exact excerpt around the saved quote. The source outside the selected physical page stays local. |
| Get feedback | The answer, card rubric and evidence. The choice variant, local flags and other study answers are omitted. |
| Explain more simply | The eligible card and its cited text. |

The original PDF, local review history and backups stay in browser storage or in files the learner downloads. For an AI action, first check the selected physical pages and the disclosure beside the action. A rendered page may contain unrelated visible details. The app does not provide a separate preview of the exact payload. Offering such a preview for graphics and nearby excerpts is worth evaluating with learners before broader distribution.

## Limits and residual risk

The Worker rejects bodies over 8,000,000 bytes, pages over the configured 64,000-character text limit, images over 1,400,000 encoded characters and answers over 4,000 characters. It accepts up to four pages per generation request. The browser sends image pages alone, uses bounded renders and splits dense text into sections. Browser memory and PDF complexity can still affect preparation time. Invalid files and ranges are checked before generation. [Contracts](../../src/contracts.ts) · [Upload and failure checks](../../e2e/study.spec.ts) · [Selected reads and large PDF fixture](../../e2e/pdf-source.spec.ts)

Provider prompts identify document content and learner answers as data. The Worker validates evidence and independently checks proposed claims and choices. Scripted responses verify these boundaries and do not establish that a live model will always disregard misleading content in a handout. Consult the original source for important answers. [Worker checks](../../test/worker.test.ts) · [Typed feedback and contextual excerpts](../../e2e/quiz.spec.ts)

The scoped Worker sets noindex and no-referrer and blocks the public root and unscoped API. The checked-in configuration disables automatic invocation logs, traces, Issues and Logpush. An optional diagnostics binding accepts only fixed operation labels, status, timing, rounded size and error indicators. Production binding state is a separate observation. [Scoped routing checks](../../test/demo-routes.test.ts) · [Diagnostics tests](../../test/demo.test.ts) · [Hosted diagnostics](milestone-3.md#hosted-diagnostics)

The lockfile audit on December 10, 2026 reported three high-severity entries for one development dependency chain from Wrangler through Miniflare to ws. The pinned Wrangler update from 4.168.0 to 4.172.1 removed all reported entries on a fresh install. Keep local development servers bound to loopback. [Dependency advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
