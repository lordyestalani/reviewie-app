# Engineering checks

Install the pinned dependencies with npm ci and Playwright Chromium with npx playwright install chromium. Run these checks from the repository root.

| Check | Command |
| --- | --- |
| Types and unused code | npm run check |
| Whitespace in the current diff | git diff --check |
| Unit suite and V8 coverage | npm run test:coverage |
| Chromium browser suite | npm run test:browser |
| Focus and accessible dialog names | npm run test:a11y |
| Small HTTP and IndexedDB benchmark | npm run check:perf |

CI checks the latest commit's whitespace, compiler diagnostics, unit coverage, both builds, Wrangler's demo dry run, the complete Chromium suite including keyboard focus, and the storage smoke workload. The smoke verifies data counts and committed revisions and reports latency. Use the full [storage benchmark](storage-performance.md) for a performance decision.

The Phase 3 Windows run measured 90.63% line, 86.96% branch, and 92.45% function coverage of the modules loaded by Node's tests. Browser orchestration, IndexedDB and PDF rendering are exercised by Chromium and are outside those figures. Targeted gaps include device and browser storage eviction, Firefox and WebKit, real mobile CPU and storage, screen-reader announcements, and live model behavior. The keyboard check verifies focus and the named dialog in Chromium.

A temporary unused declaration with trailing spaces triggered both the TypeScript unused-code check and the Git whitespace check. The declaration was removed and the normal checks passed.
