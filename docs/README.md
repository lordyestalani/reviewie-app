# Reviewie documentation

Start with the [app README](../README.md), the [project reference](../PROJECT.md), and the [implementation milestones](../IMPLEMENTATION.md).

| Folder | Contents |
| --- | --- |
| [plans/](plans/) | [Quiz feature](plans/feature.md), [local-first redesign](plans/redesign.md), and [calendar review policy](plans/calendar-review.md). |
| [audits/](audits/) | [First](audits/first-audit.md), [second](audits/second-audit.md), [third](audits/third-audit.md), and [fourth](audits/fourth-audit.md) audit reports. |
| [evaluation/](evaluation/) | Milestone results, [deployment notes](evaluation/milestone-3.md), quiz checks, and comparisons. The [Ollama evaluations](evaluation/ollama/) cover the initial trial and simplification follow-up. |
| [screenshots/](screenshots/) | Images used in the app walkthrough. |
| [superpowers/](superpowers/) | Historical design and implementation drafts. |

The app code lives in [web/](../web/) and the Worker in [src/](../src/). Unit tests live in [test/](../test/) and browser tests in [e2e/](../e2e/). Run setup, test, and build commands from the repository root.

The [controlled release decision](evaluation/controlled-release.md) records the current release scope and links to the browser matrix, privacy review, allowance, rehearsal, and pilot protocol.

The reports include observations from earlier development and deployments. Historical revision labels identify those runs. The reports contain the results, and the linked fixtures and checks can be run from this repository.
