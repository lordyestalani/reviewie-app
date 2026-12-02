# Milestone 2 local study acceptance

Verified on Windows with Node.js 24, Chrome and Edge, and the pinned dependencies in `package-lock.json`. The 20 unit tests, nine browser scenarios, type check, and production build passed. A clean export installed from the lockfile and passed the same checks in Edge. Playwright opens the app through Vite on loopback, generates synthetic PDF files, and simulates inference for repeatable failures and late responses.

| Check | Result |
| --- | --- |
| Start and resume | The original butterfly sample completes a round with AI unavailable. An uploaded reviewer retains its source, queue, and current card after Vite restarts at the same address. |
| Delete a reviewer | Cancel retains the named reviewer. Confirm removes its saved record, including source and progress, while a second reviewer remains available. Delayed generation and feedback fail to recreate a deleted reviewer. |
| Save failure | Simulated IndexedDB quota exhaustion reports that the latest change is session-only. In-memory review continues, and reload restores the last committed state. |
| Select pages | A 40-page PDF sends only physical pages 8–12, in bounded requests. Page 10 has vector art and no selectable text, and its source image remains visible. Invalid ranges, locked PDFs, unreadable files, and wholly scanned documents are blocked before generation. |
| Rate an answer | The three self-ratings advance the local schedule with AI available or unavailable. Typed feedback works on a later card. A pending duplicate produces only one rated attempt. Allowance exhaustion leaves self-review usable. |
| Correct a mistake | An override survives reload. A later feedback request uses the edited rubric and includes only the public card fields and answer. Excluded cards stay out of the active queue and future rounds. |
| Retry after a correction | A partial result keeps usable cards. Retrying only unfinished pages preserves the correction, exclusion, and physical citations. Editing a card cancels pending feedback for its old revision. |
| Repeat | The 20-card unit fixture prioritizes five difficult cards, includes some familiar cards, and preserves saved order. Practice all includes all eligible cards, and repeated misses can be retried after a round. |

Quick review schedules up to ten eligible cards. A difficult card can repeat once after other queued cards, then remains available for an explicit retry if needed. The checker uses TypeScript 6.0.3, the latest supported major for the pinned Svelte checker at verification time.

Reviewed the library at 1,440 pixels and the study view at 390 pixels. The study view fit without horizontal scrolling, and the original figure remained available in the source panel. The production build includes the PDF.js worker, fonts, character maps, profiles, and image decoders as same-origin assets.

The [clean-clone rehearsal](milestone-4.md) verified the local live upload and restart check. Edge generated a card from the approved synthetic page with Workers AI, opened its citation, and resumed the same question after Vite restarted.

The [hosted evaluation](milestone-3.md) records the separate checks for shared quota, unlisted routing, and indexing.

## Remaining gaps

- Browser acceptance uses Chromium. Firefox and Safari sessions and an independent operator walkthrough remain unverified.
- The model can still omit concepts and discard usable figure cards. The local app keeps the cited source visible for correction. [Worker evaluation](milestone-1.md)
