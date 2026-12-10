# Browser and accessibility rehearsal

Playwright 1.65.1 ran the real app over loopback HTTP on Windows 11 with synthetic PDFs and simulated inference. The targeted matrix ran upload, retry after reload, cited PDF text and keyboard zoom, typed answer retention, quiz results, and keyboard entry and delete confirmation.

| Browser | Observed result | Candidate scope |
| --- | --- | --- |
| Chromium 159.0.8154.6 | All six matrix cases and the ten-case Windows browser smoke passed. Separate keyboard focus return, 360 px emulated touch and primary-button contrast, and 200% quiz layout checks passed. | Desktop test baseline. Mobile behavior observed on emulation. |
| Firefox 159.0 | Four cases passed in the initial matrix. The PDF viewport and notebook cases passed in an isolated repeat after a hidden image and a test-level timeout in the initial run. | Exploratory coverage. Wider Firefox support needs stable regression results. |
| WebKit 27.2 on Windows | Four cases passed. Saving a PDF Blob in IndexedDB failed in the seeded coverage fixture. A normal upload reported the save failure and stopped before submitting the page. | Keep saved-PDF workflows outside the supported scope for this environment. Safari on Apple hardware remains unmeasured. |

Tests verified keyboard focus return after canceling Delete, status and accessible-name markup, answer-safe sample figure text, and persisted save status. The contrast check covers the primary recall action at a minimum ratio of 4.5:1. A physical phone, real touch ergonomics, native screen reader announcements, and platform assistive technology still need a manual session. The automated checks do not establish comprehensive accessibility conformance. [Browser fixtures](../../e2e/accessibility.spec.ts) · [PDF source](../../e2e/pdf-source.spec.ts) · [Study progress](../../e2e/study-progress.spec.ts) · [Visual practice](../../e2e/visual-practice.spec.ts)

The isolated Windows WebKit rerun reproduced both PDF workflow failures. Reviewie surfaced the persistence error and prevented generation.
