# Shared allowance rehearsal

Reviewie reserves up to 6,000 Neurons per UTC day across all demo visitors. The current Workers Free pricing publishes 10,000 Neurons per day and lists the deployed Gemma model as Free-eligible. An account can consume the remaining allocation through other Workers. The hosted configuration uses a SQLite-backed Durable Object, which is supported on Workers Free. Check the account plan and actual usage before an authorized release. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Model availability](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Repeat the offline checks

- Run the ledger and routing cases with `node --test test/quota.test.ts test/demo.test.ts test/demo-routes.test.ts`.
- Run `npx --no-install playwright test e2e/quiz-demo.spec.ts` to exercise the scoped build with simulated bindings. The browser can open the sample and grade an uploaded-PDF exam when the allowance reports paused.
- The ledger cases race the last reservation, deduplicate repeated IDs, reconcile known usage once, retain holds on timeouts and insufficient usage data, record an overage against the originating day, fail closed when the counter is unavailable, and start a clean budget at 00:00 UTC. The simulation also checks provider-side exhaustion and a text operation that fits when an image operation does not.

## Access and fairness

The limit protects shared capacity. A visitor who submits enough large requests can still use most of it. Keep distribution limited to the existing unlisted audience. For a wider hosted release, choose a fair allocation and define a privacy-preserving visitor identity before collecting any identifier or adding a per-visitor limit. Local installations use the operator’s own allowance. This rehearsal makes no inference requests against the hosted account.
