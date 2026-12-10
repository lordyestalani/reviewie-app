import { limits, normalizeQuote, type Card, type Page } from '../src/contracts.ts';
import { generateCards, generateFallbackChoices } from './api.ts';
import { planSections, saveSection, sectionInput, type PlannedSection } from './checkpoints.ts';
import { makeLocalCards } from './local-cards.ts';
import { openPdf, quoteWithContext, type PdfDocument } from './pdf.ts';
import { quizPool } from './quiz.ts';
import { setMember, type createReviewerStore } from './reviewer-store.svelte.ts';
import { readPdfFile } from './storage.ts';
import {
  addInferenceMetrics, cardsForChoiceGeneration, choiceAttempts, currentChoice, generationContext,
  mergeLocalPage, mergePageResults, type Reviewer,
} from './study.ts';

type GenerationStore = Pick<ReturnType<typeof createReviewerStore>, 'find' | 'isRemoving' | 'hasConflict' | 'change' | 'waiting'>;

export function createGenerationRunner(
  store: GenerationStore, onReadyToProbe: (signal: AbortSignal) => void, onUnavailable: (signal: AbortSignal) => void,
) {
  let generation = $state.raw(new Map<string, AbortController>());
  let stoppedPreparation = $state.raw(new Set<string>());
  let choiceGeneration = $state.raw(new Map<string, AbortController>());
  let processingPage = $state.raw(new Map<string, string>());

  function setProcessing(id: string, status?: string) {
    const next = new Map(processingPage);
    if (status === undefined) next.delete(id);
    else next.set(id, status);
    processingPage = next;
  }

  function stopPreparation(id: string) {
    const active = generation.get(id);
    if (!active) return;
    stoppedPreparation = setMember(stoppedPreparation, id, true);
    active.abort();
  }

  async function openSavedPdf(item: Reviewer) {
    const file = item.source.kind === 'pdf' ? item.source.file ?? await readPdfFile(item.id) : undefined;
    if (!file) throw new Error('The original PDF could not be opened from this browser.');
    return openPdf(file, false);
  }

  async function runLocalPreparation(item: Reviewer, selection: number[], pdf?: PdfDocument) {
    const { id } = item;
    if (!item.localPages || generation.has(id) || store.isRemoving(id) || !selection.length) return;
    const controller = new AbortController();
    stoppedPreparation = setMember(stoppedPreparation, id, false);
    generation = new Map(generation).set(id, controller);
    try {
      pdf ??= await openSavedPdf(item);
      for (const page of selection) {
        controller.signal.throwIfAborted();
        setProcessing(id, `Preparing page ${page} on this device`);
        let cards: Card[] = [];
        let failed = false;
        try {
          cards = makeLocalCards(await pdf.readEvidence(page));
        } catch {
          failed = true;
        }
        controller.signal.throwIfAborted();
        if (!store.change(id, current => mergeLocalPage(current, page, cards, failed))) return;
        await store.waiting(id);
      }
    } catch {
      // Saved page outcomes survive cancellation and failed writes. A reload can retry unfinished pages.
    } finally {
      await pdf?.close().catch(() => {});
      const active = new Map(generation);
      active.delete(id);
      generation = active;
      setProcessing(id);
    }
  }

  async function runGeneration(item: Reviewer, selection: number[], pdf?: PdfDocument) {
    if (item.source.kind !== 'pdf' || generation.has(item.id) || !selection.length || store.isRemoving(item.id)) return;
    const { id } = item;
    const controller = new AbortController();
    const { signal } = controller;
    stoppedPreparation = setMember(stoppedPreparation, id, false);
    generation = new Map(generation).set(id, controller);
    const enrichment = item.localPages !== undefined;
    const unsubmitted = new Set(selection);
    const rememberUnsubmitted = (reason: string) => unsubmitted.size && store.change(id, current => mergePageResults(current,
      [...unsubmitted].map(page => ({ page, status: 'failed', reason })), []));
    try {
      if (enrichment && !item.enrichmentStarted) store.change(id, current => ({ ...current, enrichmentStarted: true, updatedAt: Date.now() }));
      let quizGeneration = false;
      let metrics = item.generationMetrics;
      let priorCards = generationContext(item.cards);
      pdf ??= await openSavedPdf(item);
      const source = pdf;
      if (enrichment) setProcessing(id, 'Checking selected pages for figures');
      const ornaments = enrichment ? await source.repeatedOrnaments(item.selection, signal) : new Set<number>();
      type Work = { input: Page; section: PlannedSection; plan: PlannedSection[] };
      let batch: Work[] = [];
      async function submitBatch() {
        if (!batch.length) return true;
        const work = batch;
        const pages = work.map(({ input }) => input);
        batch = [];
        if (!store.change(id, current => work.reduce((saved, { plan, section, input }) => saveSection(saved, plan, section, {
          page: input.page, status: 'pending', reason: 'This request may have been sent. No result was saved.', retryCandidates: input.retryCandidates,
        }, []), current))) return false;
        await store.waiting(id);
        signal.throwIfAborted();
        for (const { page } of pages) unsubmitted.delete(page);
        const single = work[0];
        setProcessing(id, single.plan.length > 1
          ? `Waiting for AI on page ${single.input.page} · section ${single.plan.indexOf(single.section) + 1} of ${single.plan.length}`
          : pages.length === 1 ? `Waiting for AI on page ${pages[0].page}`
          : `Waiting for AI on pages ${pages[0].page}–${pages.at(-1)!.page}`);
        const result = await generateCards(pages, signal, priorCards, enrichment);
        signal.throwIfAborted();
        priorCards = [...priorCards, ...result.cards].slice(-limits.priorIdeas);
        quizGeneration ||= result.quizGeneration === true;
        metrics = addInferenceMetrics(metrics, result.metrics);
        if (!store.change(id, current => ({ ...work.reduce((saved, { plan, section, input }) => {
          const update = result.pages.find(page => page.page === input.page)!;
          return saveSection(saved, plan, section, update, result.cards.filter(card => card.page === input.page));
        }, current), generationMetrics: metrics }))) return false;
        await store.waiting(id);
        signal.throwIfAborted();
        if (result.unavailable) {
          onUnavailable(signal);
        }
        if (!result.unavailable && !result.interrupted) return true;
        rememberUnsubmitted('This page was not submitted because generation stopped. Retry when ready.');
        await store.waiting(id);
        return false;
      }
      for (const page of selection) {
        signal.throwIfAborted();
        if (batch.length && batch.at(-1)!.input.page + 1 !== page && !await submitBatch()) return;
        setProcessing(id, `Preparing page ${page}`);
        let input: Page;
        try {
          input = await source.readPage(page, enrichment, ornaments.has(page));
        } catch (error) {
          signal.throwIfAborted();
          if (!await submitBatch()) return;
          unsubmitted.delete(page);
          store.change(id, current => mergePageResults(current, [{ page, status: 'failed',
            reason: `This page was not submitted. ${error instanceof Error ? error.message : 'The PDF page could not be read.'}` }], []));
          await store.waiting(id);
          continue;
        }
        const plan = await planSections(input);
        signal.throwIfAborted();
        const remaining = plan.flatMap(section => {
          const pending = sectionInput(item, section, plan.length === 1);
          return pending ? [{ input: pending, section, plan }] : [];
        });
        if (!remaining.length) {
          unsubmitted.delete(page);
          continue;
        }
        const isolated = Boolean(input.image) || plan.length > 1;
        if (isolated && !await submitBatch()) return;
        for (const part of remaining) {
          batch.push(part);
          if ((isolated || batch.length === limits.pages) && !await submitBatch()) return;
        }
      }
      if (!await submitBatch()) return;
      if (quizGeneration && !enrichment) {
        setProcessing(id, 'Checking for quiz questions');
        await convertChoices(id, signal, false);
      }
      onReadyToProbe(signal);
    } catch {
      if (!signal.aborted) {
        rememberUnsubmitted(pdf ? 'This page was not submitted because generation stopped. Retry when ready.'
          : 'This page was not submitted because the original PDF could not be opened.');
        await store.waiting(id)?.catch(() => {});
      }
    } finally {
      await pdf?.close().catch(() => {});
      const next = new Map(generation);
      next.delete(id);
      generation = next;
      setProcessing(id);
    }
  }

  async function convertChoices(id: string, signal: AbortSignal, manual: boolean) {
    const convert = () => convertSavedCards(id, signal, manual);
    if (navigator.locks) {
      await navigator.locks.request(`reviewie-choices-${id}`, { ifAvailable: true }, lock => lock ? convert() : undefined);
    } else await convert();
  }

  async function convertSavedCards(id: string, signal: AbortSignal, manual: boolean) {
    const current = store.find(id);
    if (current?.source.kind !== 'pdf' || store.hasConflict(id)
      || (!manual && ((current.quizFallback && current.quizFallback.autoUsed !== false) || quizPool(current).length))) return;
    const candidates = cardsForChoiceGeneration(current, manual);
    if (!candidates.length) return;
    const autoUsed = !manual || (current.quizFallback?.autoUsed ?? Boolean(current.quizFallback));
    const attempted = choiceAttempts(current);
    let cardsToSend = candidates;
    if (manual) {
      cardsToSend = [];
      let markedUnchanged = false;
      const source = await openSavedPdf(current).catch(() => undefined);
      try {
        const texts = new Map<number, string>();
        for (const card of candidates) {
          signal.throwIfAborted();
          const text = texts.get(card.page) ?? await source?.readText(card.page).catch(() => '') ?? '';
          texts.set(card.page, text);
          const original = normalizeQuote(card.evidence.quote);
          const quote = quoteWithContext(text, card.evidence.quote);
          const expanded = normalizeQuote(quote);
          if (attempted[card.id]?.revision === card.revision && !(expanded.length > original.length && expanded.includes(original))) {
            if (normalizeQuote(text)) {
              attempted[card.id] = { revision: card.revision, stage: 'no-context' };
              markedUnchanged = true;
            }
            continue;
          }
          cardsToSend.push({ ...card, evidence: { kind: 'text', quote, header: card.evidence.header } });
          if (cardsToSend.length === limits.choiceFallbackCards) break;
        }
      } finally {
        await source?.close().catch(() => {});
      }
      if (!cardsToSend.length) {
        signal.throwIfAborted();
        if (markedUnchanged && current.quizFallback) {
          const fallback = { ...current.quizFallback, attempted };
          store.change(id, item => ({ ...item, quizFallback: fallback }));
        }
        return;
      }
    }
    signal.throwIfAborted();
    if (!store.change(id, item => ({ ...item, quizFallback: { state: 'started', manual, autoUsed, attempted } }))) return;
    // Claim the attempt in storage before spending inference, including when two tabs are open.
    const claimed = await store.waiting(id)?.then(() => true, () => false);
    signal.throwIfAborted();
    if (!claimed || !store.find(id)) return;
    const result = await generateFallbackChoices(cardsToSend, signal);
    signal.throwIfAborted();
    store.change(id, item => {
      const choices = new Map(result.choices.map(({ index, choice }) => [cardsToSend[index].id, { candidate: cardsToSend[index], choice }]));
      let accepted = 0;
      const cards = item.cards.map(card => {
        const match = choices.get(card.id);
        if (!match || card.excluded || card.revision !== match.candidate.revision || currentChoice(card)) return card;
        accepted++;
        return { ...card, choice: match.choice, choiceRevision: card.revision,
          choiceSource: { page: match.candidate.page, evidence: match.candidate.evidence } };
      });
      return { ...item, cards, updatedAt: Date.now(), quizFallback: { state: result.failed ? 'failed' : 'complete',
        manual, autoUsed, attempted: result.failed ? attempted : { ...attempted, ...Object.fromEntries(cardsToSend.map(card =>
          [card.id, { revision: card.revision, stage: manual ? 'manual' : 'automatic' } as const])) },
        choices: { proposed: result.proposed, accepted, details: result.details }, failureReason: result.failureReason, metrics: result.metrics } };
    });
  }

  async function generateMoreQuestions(id: string) {
    if (generation.has(id) || choiceGeneration.has(id) || store.isRemoving(id)) return;
    const controller = new AbortController();
    choiceGeneration = new Map(choiceGeneration).set(id, controller);
    try {
      await convertChoices(id, controller.signal, true);
    } catch (error) {
      if (!controller.signal.aborted) {
        store.change(id, item => ({ ...item, quizFallback: { ...item.quizFallback, state: 'failed', manual: true,
          failureReason: error instanceof Error ? error.message : 'Quiz question generation was interrupted.' } }));
      }
    } finally {
      const next = new Map(choiceGeneration);
      next.delete(id);
      choiceGeneration = next;
    }
  }

  return {
    runLocalPreparation, runGeneration, generateMoreQuestions, stopPreparation,
    abort(id: string) {
      generation.get(id)?.abort();
      choiceGeneration.get(id)?.abort();
    },
    isRunning: (id: string) => generation.has(id),
    isConverting: (id: string) => choiceGeneration.has(id),
    isStopped: (id: string) => stoppedPreparation.has(id),
    processing: (id: string) => processingPage.get(id),
  };
}
