# Reviewie

![TypeScript][tech-typescript] ![Svelte][tech-svelte] ![Vite][tech-vite] ![PDF.js][tech-pdf-js] ![IndexedDB][tech-indexeddb] ![Cloudflare Workers][tech-cloudflare-workers] ![Workers AI][tech-workers-ai] ![Cloudflare Durable Objects][tech-cloudflare-durable-objects] ![Wrangler][tech-wrangler] ![Playwright][tech-playwright] ![GitHub Actions][tech-github-actions]

Reviewie turns a readable PDF into a reviewer for studying in your own words. Its first preset, **Simplify and repeat**, pairs short explanations with recall questions. A learner who understands a concept can move on. A learner who misses part of it will see it again.

**Project status.** Reviewie is in active development. The local browser app and Cloudflare Worker are available from source. The unlisted hosted demo is available from the owner on request.

**Repository history.** I started Reviewie in a private development repository. I created this separate repository to share the code, documentation, and evaluation results while keeping the original Git history private and leaving out private materials and third-party walkthrough screenshots. The first commit is the snapshot I transferred for sharing.

**Milestone 4 accepted.** The owner followed the clean-checkout workflow, studied a handout using Workers Free, and resumed after restart. A second operator’s walkthrough remains unverified. [Reproducibility notes](docs/evaluation/milestone-4.md)

## App overview

**Try a sample** opens a five-card butterfly review that works offline. **Upload a PDF** lets you study your own handout.

Choose **Rename** in **Your reviewers** or next to a reviewer’s title. Enter a name and choose **Save name** to keep studying the same cards with the same source and progress. If another tab saved a newer version, choose **Load saved version** to continue from that copy and discard this tab’s unsaved changes. Reload any tab that was open before the storage update.

![Reviewie home screen with the butterfly life-cycle diagram and buttons to try a sample or upload a PDF](docs/screenshots/start.png)

Choose the whole PDF or a range. Select **Prepare on this device** for exact-source glossary and table cards. Tables with enough distinct comparable values can also supply quiz questions. Local preparation, self-review, and saved quizzes work offline. Check **Local page outcomes** to see which pages supplied cards. Select **Generate reviewer** to use the AI upload for broader coverage, including figures. The app shows the page count and explains what Cloudflare receives. The walkthrough uses an original synthetic specimen handout. Select page 8 as both the start and end of the range.

After preparing locally, **Enrich with AI** adds material from the selected source pages to the same reviewer. You can keep studying while the request runs. To restate a local glossary definition, choose **Explain more simply**. A verified restatement appears alongside the original wording.

In a locally prepared reviewer, **Create quiz** starts with eligible saved questions. If you request more than are ready, you can start with the available questions or choose **Generate more questions** to send up to three eligible text cards to Workers AI. A quota denial leaves the ready questions available. Local quizzes are scored and saved in the browser.

![Upload form for the 40-page synthetic specimen handout with page 8 selected and a notice about what Cloudflare receives](docs/screenshots/page-selection.png)

### Study a card

Choose **Generate reviewer**, then **Start review**. This walkthrough selected one page of the 40-page synthetic specimen handout and saved one card. The screenshots show Reviewie's browser interface with simulated generation and typed feedback. The [live evaluations](docs/evaluation/milestone-1.md) report separate Workers AI results.

![Understand view showing a question about specimen number 108 and a citation to page 8](docs/screenshots/specimen-question.png)

Choose **Recall**, type an answer in your own words, then select **Open source** to read the cited PDF page and evidence alongside the question. Use **Zoom in**, then focus the page and use the arrow keys to pan. Expand **Page text** to read the selectable text.

![Recall view showing a typed answer alongside the rendered synthetic PDF and evidence from physical page 8](docs/screenshots/specimen-recall-and-source.png)

Choose **Get feedback** to see the rating and any correction. The captured run credited the answer identifying specimen 108. **Self-review** lets you rate yourself, and **Edit card** lets you correct a card from the source panel.

![Got it feedback crediting specimen number 108, with source page 8 and the Edit card button visible](docs/screenshots/specimen-feedback-and-source.png)

### Take a quiz

1. Choose **Try a sample**, then **Create quiz**. The butterfly sample has five questions and works offline. Choose **Smart practice** or **Mock exam**, enter a whole number from 1 to the available count, and choose **Start quiz**. The default is 10 or the number available, whichever is smaller.
2. In **Smart practice**, check each answer to see the result and citation. Verified PDF questions show the supporting excerpt after grading. Choose **Next question** to move on. **Retry missed** starts a separate practice quiz after you confirm it.
3. In **Mock exam**, each eligible question has an equal chance of being drawn. Move between questions, change selections, or leave an answer blank. Confirm **Submit exam** to see the score and review each source. Blanks count as incorrect.
4. Use **Return to study** to resume the ordinary round. Use **Resume quiz** or **View quiz results** to return to the latest quiz. The browser keeps its questions, option order, answers, and progress in the same profile and site address. Clearing site data removes the local reviewer and quiz.

On a saved PDF, the setup shows how many cards have a usable choice question. Both the local app and hosted demo verify AI-generated choices for text cards against the source. Uploaded diagram and arrow cards are available in ordinary review with their figures. An empty pool can trigger one automatic follow-up using up to three verified text cards and their quotes. Choose **Generate more questions** to try up to three remaining cards, even if some questions already exist. That request can send nearby text from their cited pages to Cloudflare Workers AI. You can retry a failed request. On the demo, these requests share the daily inference allowance. To write a question locally, choose **Open source → Edit choices**, enter three or four options, and mark one correct. Quiz play and grading use no AI calls. [Quiz acceptance results](docs/evaluation/quiz.md)

## Objectives and v1 features

- **Study an assigned reading.** Open the prepared butterfly sample or choose pages from your own PDF. Each card links back to the original page.
- **Learn from figures as well as text.** A clear arrow can support a question even if the surrounding paragraph never describes the relationship. Ambiguous figures should be skipped.
- **Practice in your own words.** Type an answer for AI feedback, or reveal the answer and choose **Missed it**, **Almost**, or **Got it**. Edit or exclude a card if its explanation is wrong.
- **Return for a shorter round.** Quick review prioritizes difficult cards and mixes in familiar ones. The browser saves progress and chooses the next cards without spending AI quota.
- **Quiz yourself.** Smart practice draws a fixed number of questions and checks answers as you go. Mock exams use a uniform draw and reveal results after submission.

## Access and reproducibility

The owner shares the unlisted demo on request with interested students, developers, and recruiters. It runs on Workers Free with a shared daily AI allowance. A ready connection can have room for smaller requests while larger ones are blocked. Reviewie keeps each saved result and lets visitors retry unfinished pages after the reset. When the allowance runs out, visitors can still practice the sample and saved cards. [Hosted deployment and checks](docs/evaluation/milestone-3.md)

The local app uses the operator's own free Cloudflare allowance. Vite serves the Svelte interface during local development and forwards `/api` requests to the local Wrangler Worker.

## Local storage and backups

Reviewie saves PDFs, cards, corrections, typed answers, and progress in the current browser profile at this site address. Switching profiles or addresses opens a separate library. Clearing site data or automatic browser cleanup can erase the library. Anyone who shares the profile can open the saved reviewers.

1. Open a reviewer, wait for its changes to save, and choose **Export backup**. Select **Include the original PDF** if you want to open cited pages or continue PDF preparation after restoring. The PDF is optional and the backup file is unencrypted.
2. Choose **Download backup** and keep the file somewhere you control. **Delete** in Reviewie only removes the browser copy. It leaves any downloaded backups on disk.
3. In **Your reviewers**, choose **Restore backup**, select the file, and choose **Restore as new reviewer**. You can restore it in another browser profile or at another Reviewie address. A backup without the PDF still restores saved cards, text citations, and study progress.

## How it works

```mermaid
flowchart LR
    PDF[Selected PDF] --> Browser["Svelte app with PDF.js"]
    Browser <-->|Save and resume| Storage[(IndexedDB)]
    Browser <-->|Generation and feedback| Worker[TypeScript Worker]
    Worker <-->|Inference| AI["Workers AI with Gemma 4"]
    Worker -->|Hosted allowance| Quota[(SQLite Durable Object)]
```

- **PDF handling.** PDF.js checks the file in the browser and loads ranges on demand for large files. Cloudflare receives the extracted text from the selected pages and may receive full rendered images of pages with graphics, including other visible content on those pages. The original PDF, generated cards, edits, and study progress are stored in IndexedDB.
- **Card generation.** The browser batches up to four consecutive text pages and sends rendered image pages or sections of dense pages separately to `/api/generate`. After checking citation and quote matches, the Worker makes a second model call to verify the proposed cards against the page text or image. The browser keeps verified cards when another page fails and lets the learner retry unfinished pages.
- **Typed feedback.** The browser posts the current answer, question, expected ideas, and evidence to `/api/feedback`. The Worker calls the model and returns a rating plus a specific correction when needed. Edited rubrics take precedence over the original evidence. Self-review, scheduling, and resume run in the browser.
- **Quizzes.** The browser snapshots eligible questions and shuffles their options once when a quiz starts. Grading compares option IDs locally. Quiz results influence future smart practice while the ordinary review queue and its recall ratings stay separate.
- **Hosting.** The Worker keeps Cloudflare credentials server-side. The hosted demo uses a shared SQLite Durable Object to reserve allowance before each model call. Its connection status can report a paused allowance. Local installations use their operator’s account and allowance.

## How the stack is used

- **Browser.** Svelte and TypeScript implement the study interface. PDF.js reads and renders source pages, and IndexedDB stores PDFs, reviewers, and progress on the device.
- **Generation and hosting.** Cloudflare Workers runs the TypeScript API and calls Workers AI for generation and feedback. Cloudflare Durable Objects provides the SQLite-backed quota counter for the hosted demo.
- **Build and verification.** Vite serves and builds the browser app, Wrangler runs and deploys the Worker, and Playwright exercises study flows. GitHub Actions runs the checks.

## Run the local app

Use Git with read access to the repository, Node.js 24.20.0, and a current Chromium-based browser. The tested npm version is 11.19.0. The repository pins Node in `.node-version` and dependencies in `package-lock.json`. In Windows PowerShell, use `npm.cmd` and `npx.cmd` if PowerShell blocks the script shims.

```sh
git clone https://github.com/lordyestalani/reviewie-app.git reviewie
cd reviewie
node --version
npm ci
npm run dev:web
```

Leave Vite running and open [the local app](http://127.0.0.1:5173) in your browser. Use that address if you opened `index.html` as a file and saw a blank page. Choose **Try a sample**, open **Self-review**, and mark an answer. The sample and saved reviewers work without an AI account, including when the header shows **AI unavailable**.

### Connect Workers AI and study a handout

1. Follow [Run the local Worker](#run-the-local-worker) in a second terminal. When Wrangler is ready on port `8787`, select **Refresh AI connection** using the status button in the app header. The same-origin [health endpoint](http://127.0.0.1:5173/api/health) should report `"aiConfigured": true`. This checks the binding configuration without spending inference allowance.
2. Select **Upload a PDF** and choose a readable handout you have permission to process with Workers AI. Start with one physical page. Select **Page range**, enter that page in both fields, and choose **Generate reviewer**. The original PDF stays in this browser. The app can batch up to four consecutive text pages. When a selected page needs vision, its request can include a full rendered image of that page, including other visible content.
3. Choose **Start review**, open the cited page with **Open source**, and try either **Self-review** or **Recall** followed by **Get feedback**. Typed recall drafts and rated answers are saved in this browser profile. Get feedback sends your answer, the question, expected ideas, and evidence to Cloudflare. Retry failed pages from the reviewer. **Self-review** stays available when AI is unavailable.
4. With a card still in the queue, wait for the saving indicator to clear. Stop and restart `npm run dev:web` and open the same address in the same browser profile. The reviewer should resume with the same card and source. Clearing site data deletes the local PDFs, cards, and progress.

To create the walkthrough handout, run this command from the repo root and upload `.local/Synthetic specimen handout.pdf`. Physical page 8 contains one invented specimen fact. A live Workers AI run can return different cards and feedback. The `.local` directory is ignored by Git.

```sh
node --input-type=module -e "import {mkdirSync,writeFileSync} from 'node:fs'; import {fixturePdf} from './e2e/fixtures.ts'; mkdirSync('.local',{recursive:true}); writeFileSync('.local/Synthetic specimen handout.pdf',fixturePdf().buffer)"
```

### Verify a checkout

`npm run build` builds the app and its PDF.js resources into `dist`. `npm test` runs the logic and Worker fixtures. `npm run check` checks TypeScript and Svelte. The browser suite runs with simulated inference. GitHub Actions runs these checks, the demo build, and the Wrangler dry run for main and incoming pull requests.

```sh
npx playwright install chromium
npm run test:browser
```

Set `REVIEWIE_CHROMIUM_EXECUTABLE` to an installed Chromium or Edge executable to use it in place of the Playwright download. [Local study acceptance results](docs/evaluation/milestone-2.md) · [Reproducibility notes](docs/evaluation/milestone-4.md)

## Run the local Worker

Use your own Workers Free account. Register a `workers.dev` subdomain under **Workers & Pages**. Use an account where you can authorize Wrangler to use Workers development and Workers AI. Wrangler handles OAuth in your browser and stores credentials locally. [Wrangler and Workers AI setup](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/) · [Subdomain setup](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

```sh
npx wrangler login
npx wrangler whoami
```

Check that `whoami` recognizes your account. If Wrangler can reach several accounts, set `CLOUDFLARE_ACCOUNT_ID` in the Worker terminal before launching it. Replace the placeholder with your Workers Free account ID. Keep account configuration and credentials local. [Wrangler environment variables](https://developers.cloudflare.com/workers/wrangler/system-environment-variables/#supported-environment-variables)

```sh
export CLOUDFLARE_ACCOUNT_ID='<your-account-id>'
```

```powershell
$env:CLOUDFLARE_ACCOUNT_ID = '<your-account-id>'
```

Start the live Worker in that terminal.

```sh
npm run dev -- --port 8787
```

Check the Worker directly at [port 8787](http://127.0.0.1:8787/api/health) if the app shows **AI unavailable**. Confirm both processes use their documented ports. A newly registered subdomain may need time to accept TLS connections. On Workers Free, the 10,000-Neuron daily AI allocation resets at 00:00 UTC. If generation pauses, keep studying saved cards and retry failed pages after the reset. [Cloudflare pricing and limits](https://developers.cloudflare.com/workers-ai/platform/pricing/)

For a local Worker with its AI binding disabled, run `npm run dev:offline -- --port 8787`. The health endpoint reports `"aiConfigured": false`.

### Local API

`POST /api/generate` accepts an array of selected pages with physical page numbers, extracted text, and an optional PNG or JPEG data URL per page. Send POST bodies as `application/json`. Use an empty text string for an image-only page. This example uses invented text.

```json
{"pages":[{"page":8,"text":"A library loan lets you borrow a book for two weeks."}]}
```

The response includes `cards`, `failedPages`, per-page counts, and usage with provider-reported input tokens, output tokens, and Neurons. In usage, `calls` counts inference attempts, including hosted allowance denials. `providerStarts` counts attempts that invoked the provider, including invocations that later failed. Older responses and saved metrics can omit that field. A token or Neuron total is `null` when a call did not report that measure. A successful response can include failed pages. Keep its usable cards and show which pages failed. A request accepts up to four physical pages. Dense pages are processed in overlapping sections. Workers AI receives selected text, optional rendered images, physical page numbers, and a bounded summary for duplicate detection. A second call verifies eligible candidates. If verification could not finish, the response can return `retryCandidates` for the client to resend with the matching page. Scoped hosted responses report initial holds through `X-Reviewie-Reserved-Neurons`. The ledger releases unused amounts when the provider reports usage. [Evaluation notes](docs/evaluation/milestone-1.md)

`POST /api/feedback` accepts `{ "card": { ... }, "answer": "..." }`, where `card` is a returned card or its current edited version. Pass `"corrected": true` for a learner-edited rubric. Workers AI receives the question, expected ideas, evidence, and typed answer. The response includes `feedback` with `rating`, `gotRight`, and `correction`. The supported ratings are `understood`, `partial`, and `missed`. Feedback returns `503` if AI is unavailable or the allowance cannot cover the request. Other provider errors and invalid model output return `502`.

## How I used AI during development

I used Codex as a coding assistant and a way to learn the stack while building Reviewie. I set the study workflow, the $0 hosting budget, and the privacy requirements. I also tried the app and used what I saw to steer changes, including how citations open and how quiz results should be displayed.

- **Understanding technical choices.** I asked Codex to explain how PDF.js reads and renders pages, how IndexedDB keeps progress in the browser, and why a Worker handles inference. Those discussions helped me choose which work could stay on the device and understand why the hosted demo needs a shared counter before it calls Workers AI.
- **Writing and debugging code.** Codex helped implement features in stages, read audit findings, and trace failures across the browser, Worker, and model. For example, it helped distinguish a browser request that received no response from a Worker response containing a model error for one page. That distinction shaped the retry messages and the decision to send image pages separately.
- **Testing and reviewing evidence.** Codex helped write synthetic fixtures and run TypeScript, unit, and Playwright checks. Simulated inference made browser workflows repeatable. Separate live checks measured model behavior, latency, and free-plan usage. I tried the upload flow with a PDF and supplied screenshots of the study and citation flow. [Worker evaluation](docs/evaluation/milestone-1.md) · [Hosted release checks](docs/evaluation/milestone-3.md)
- **Git and releases.** Codex helped check branches and diffs, test prompt changes on a separate branch, write commits, and push verified changes. GitHub Actions repeats repository checks. For demo releases, Codex ran the Wrangler dry run, compared the deployed assets with the build, and recorded the live checks. I controlled account authorization and approval to send handout pages for live evaluation. [Contributor workflow](AGENTS.md) · [Deployment notes](docs/evaluation/milestone-3.md#deployment)

Inside the app, Reviewie uses Workers AI to generate and verify study material and give typed feedback. Local preparation, self-review, quiz scoring, and scheduling run in the browser.

## What I learned

- **Keep the source easy to check.** Carrying the physical page number from PDF.js through generation made it possible to reopen the exact page even after choosing a range or resuming a review. In the synthetic walkthrough, page 8 stayed with the same card through recall and feedback.
- **Keep practice local.** Separating AI calls from the study loop let me store the PDF, cards, and progress together in IndexedDB. Self-review and scheduling can keep working when inference is unavailable.
- **Check what the citation supports.** In the first evaluation, the model cited the correct diagram and still reversed its arrows. A second image check caught reversed arrows, and it also discarded some correct ones. That trade-off made the source view and card corrections important. [Model evaluation](docs/evaluation/milestone-1.md)
- **Reserve shared usage before inference.** Two visitors can reach the last of the hosted allowance at the same time. Reserving it atomically in a Durable Object let only one claim it in the concurrency test. [Hosted acceptance checks](docs/evaluation/milestone-3.md)

## Future research and iterations

**Optional AI providers for the local app.** Future contributors could add support for a locally run model such as Ollama or a user-configured API. Reviewie currently uses Workers AI for inference. In the tested Ollama configuration, only 3 of 12 first attempts produced a faithful, clearly easier explanation, and the verifier accepted two meaning-changing rewrites. Contributors can reuse the fixtures to evaluate a candidate provider separately for simplification and answer feedback. [Ollama evaluation](docs/evaluation/ollama/ollama-evaluation.md) · [Simplification follow-up](docs/evaluation/ollama/ollama-evaluation-wave-2.md)

Compare the explanations learners can give before studying and a day later. Use those results and learner feedback to decide which additional presets to build. Candidates include visual review, big-picture overviews, example-first explanations, and applied practice. Desktop packaging can be revisited if local setup becomes a barrier.

## Project references

- [Browse the documentation](docs/README.md) — feature plans, evaluations, audits, and screenshots.
- [Project reference](PROJECT.md) — agreed scope, learner workflows, access, and budget.
- [Implementation milestones](IMPLEMENTATION.md) — build order, acceptance checks, and evaluation criteria.
- [Quiz plan and acceptance](docs/plans/feature.md) — approved defaults and five implementation slices.
- [Contributor instructions](AGENTS.md) — how to make, verify, commit, and push each task.
- [MIT License](LICENSE) — terms for Reviewie's own code and documentation.

[tech-cloudflare-durable-objects]: https://img.shields.io/badge/Cloudflare%20Durable%20Objects-F38020?style=flat-square&logo=cloudflare&logoColor=white
[tech-cloudflare-workers]: https://img.shields.io/badge/Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=black
[tech-github-actions]: https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white
[tech-indexeddb]: https://img.shields.io/badge/IndexedDB-5145CD?style=flat-square
[tech-pdf-js]: https://img.shields.io/badge/PDF.js-D04439?style=flat-square
[tech-playwright]: https://img.shields.io/badge/Playwright-2E8B57?style=flat-square
[tech-svelte]: https://img.shields.io/badge/Svelte-FF3E00?style=flat-square&logo=svelte&logoColor=white
[tech-typescript]: https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white
[tech-vite]: https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white
[tech-workers-ai]: https://img.shields.io/badge/Workers%20AI-BF5700?style=flat-square
[tech-wrangler]: https://img.shields.io/badge/Wrangler-B35800?style=flat-square
