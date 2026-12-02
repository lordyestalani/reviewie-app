# Milestone 4 reproducibility

The owner accepted this milestone on 2 December 2026 based on the successful 27 November clean-clone rehearsal on their workstation. A walkthrough with a second operator and fresh account remains unverified and optional.

## Clean-clone rehearsal

Cloned `origin/main` at `87b7add` into an empty directory and installed the lockfile with `npm ci`. The environment was Windows, Node.js 24.20.0, npm 11.19.0, Wrangler 4.168.0, and Microsoft Edge 158.0.4370.33.

| Check | Result |
| --- | --- |
| Local setup and offline sample | The documented Vite and offline Wrangler commands started on ports `5173` and `8787`. Both health routes reported `aiConfigured: false`. Edge completed the five-card sample without submitting an inference request. TypeScript and Svelte checks, 33 unit tests, nine simulated-inference browser scenarios, and the production build passed. |
| Connect Workers Free | Wrangler recognized the owner’s existing login and launched the remote AI binding. The Vite proxy reached the live health endpoint. Fresh OAuth authorization with a second account remains unverified. |
| Study a handout and resume | Generated the README’s synthetic PDF and selected physical page 8. The browser sent the approved invented sentence once. Gemma 4 returned one card with a page 8 citation and no failed pages in 3.89 seconds. The call used 354 input tokens, 131 output tokens, and 6.79 Neurons. Edge opened the cited PDF page, resumed the same question after Vite restarted at the same address, and completed the round with self-review. |

## Lessons and priorities

1. For a future independent walkthrough, verify repository access first. The clone succeeded with repository credentials. Anonymous Git access failed from this environment, so make sure the tester has read access. Have them follow the README from a fresh checkout, connect their own Workers Free account, and complete a round with a handout they can process. The owner’s existing Wrangler login left fresh account authorization unverified.
2. Use the tester’s first blocker to prioritize setup improvements. Opening the HTML file directly and waiting for TLS on a new `workers.dev` subdomain caused confusion in earlier checks. The README now names both launch commands, the required ports, and the connection check.
3. Evaluate a wider variety of handouts after setup is reproducible. This rehearsal used one short text-only page. Prior evaluation found omissions and overly conservative arrow checks. The subsequent first audit measured one hosted four-page vision batch. Sustained traffic remains unmeasured. [Worker evaluation](milestone-1.md) · [Hosted evaluation](milestone-3.md)

## Independent run record

Record the tested commit, OS, Node and browser versions, whether the sample opened before login, whether the tester’s own Free account connected, whether the handout cited the physical page and resumed after restart, and which instruction first needed clarification. A result summary is sufficient. Keep credentials, account identifiers, private handouts, learner answers, and the unlisted URL outside the repository.
