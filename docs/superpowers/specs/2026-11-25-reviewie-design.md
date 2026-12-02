# Original first-version design · November 25, 2026

**Historical reference.** This design explains why the project centered on a single study preset, a bundled sample, and readable PDF uploads. Later decisions about the stack, $0 budget, and learner controls are in the [project reference](../../../PROJECT.md). The [implementation milestones](../../../IMPLEMENTATION.md) define the build order.

## What the learner gets

Reviewie turns a readable PDF into a study session. The first preset, **Simplify and repeat**, helps a learner understand a dense definition or diagram, explain the idea in their own words, and revisit it. The longer-term idea is five selectable presets. This version tests one on real material before choosing the other four.

## Two ways to start

- **Try a sample** opens a prepared butterfly reviewer immediately. Bundle a short, original sample PDF, a labeled life-cycle diagram, and cards derived from both. Include a transition that the learner can discover only from the figure. The sample uses the same practice and feedback flow as an upload.
- **Upload a PDF** accepts a short document with selectable text, including official handouts with bullets, paragraphs, and embedded figures. Show progress during generation and identify pages that could not be processed. Explain the supported format when a file is scan-only, locked, or unreadable. Handwriting and scan transcription are outside this version.

## From source pages to cards

Keep PDF page numbers attached to extracted text. For pages containing diagrams, send the page image with the surrounding text to an image-capable model so it can interpret arrows, labels, and spatial relationships. Page rendering should preserve vector drawings as well as embedded images. The implementation may process every page of a short PDF visually if this proves more reliable than detecting figures.

For each card, save a concise explanation, a recall question, the ideas a correct answer should contain, and the supporting page. For a diagram card, also save a view of the relevant figure or page and identify the visible evidence for the expected answer. A question can cover a fact shown only in a figure. Skip a question if the source is ambiguous or unreadable. Preserve qualifiers when simplifying a definition.

## One review session

1. The learner reads a short explanation and can open its original page. A diagram card includes the relevant figure.
2. After intervening cards when available, show a recall question with the explanation hidden. For a diagram question, keep the figure visible and ask for an interpretation that the learner can make from it.
3. The learner types a short answer. The app sends the answer, question, expected ideas, and supporting evidence to the model. Feedback identifies what the answer captured and one specific correction when needed. Accept accurate paraphrases. Show the source so the learner can check a disputed judgment.
4. Bring missed or partly understood ideas back after a few cards. End a round with an option to retry outstanding items. Keep the repetition queue, cards, sources, and progress on the device so reopening the reviewer can resume the session.

## Approaches and hosting

**Chosen direction.** One web app runs locally and as an unlisted hosted demo. Both offer the sample, uploads, diagram questions, typed feedback, and repetition. The owner privately shares the hosted link with people who ask. Anyone who receives or is forwarded the link can use it. Use an opaque demo URL, keep it out of public navigation and documentation, and request that search engines exclude it. Link distribution is manual.

**Local use.** A learner runs the full app on their own computer with their own model API credential. Their local server calls the provider directly. Local sessions use the learner's provider quota and work independently of hosted demo traffic or budget. Keep credentials server-side in both environments. Tell learners before upload which PDF content and answers the model service receives. Existing reviewers support self-review without a model call.

**Alternatives considered.** A sample-only demo would be inexpensive to serve, but visitors could not try their own handouts. Running the model on each learner's computer would avoid a hosted inference dependency but introduce a model download and hardware requirements. The shared web app and hosted API fit the goal of trying the reviewer on an ordinary laptop.

**Initial demo proposal.** Device storage keeps each learner's study material local. A shared server-side allowance limits hosted AI usage. At exhaustion, the learner can reveal answers and self-review existing cards. The original proposal left hosting and budget open. The approved direction uses Cloudflare with a hard $0 budget and sets document limits after evaluation.

## First acceptance check

Use the bundled sample and one representative official handout with selectable text and a diagram. Verify that both entry points lead to a study session. Trace generated answers to the correct page, including at least one answer supported only by a diagram. Check that an unclear figure produces no unsupported question. For one card, try a correct paraphrase, a partially correct answer, and a fluent but wrong answer. Check whether the feedback distinguishes them and whether the missed idea returns. Reopen the session and verify that progress survives. Exercise the demo with its AI allowance exhausted.

Confirm that the shared URL opens the demo, the public root omits it, and deployed pages request exclusion from indexing. Exhaust the hosted allowance, then generate and review a PDF locally with separate credentials. Record generation time and usage per PDF and per feedback request alongside the accuracy checks. Use the results to choose the model and initial hosted limits.
