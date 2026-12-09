<script lang="ts">
  import { BackupError, createBackup, readBackup } from './backup';
  import { onMount } from 'svelte';
  import { limits, normalizeQuote, type Card, type Page } from '../src/contracts.ts';
  import { checkAiConnection, FeedbackUnavailableError, generateCards, generateFallbackChoices, getFeedback, simplifyExplanation, type AiStatus, type Feedback } from './api';
  import { openPdf, parseRange, quoteWithContext, type PdfDocument } from './pdf';
  import { makeLocalCards } from './local-cards';
  import { planSections, saveSection, sectionInput, type PlannedSection } from './checkpoints';
  import { sampleCards, sampleDiagram, sampleDiagramAlt, sampleTitle } from './sample';
  import ChoiceEditor from './ChoiceEditor.svelte';
  import QuizPanel from './QuizPanel.svelte';
  import { quizPool } from './quiz';
  import SourcePanel from './SourcePanel.svelte';
  import { deleteReviewer, listReviewers, putReviewer, readBackupSnapshot, readPdfFile, readReviewer, ReviewerConflictError } from './storage';
  import {
    addInferenceMetrics, baseCardEdited, cardsForChoiceGeneration, choiceAttempts, currentCard, currentChoice, editCard, editChoice, excludeCard, restoreCard, generationContext, makeReviewer, markUnderstood, mergeLocalPage, mergePageResults,
    rateCard, currentRecallDraft, saveRecallDraft, recallRevision, renameReviewer, saveSimplification, startRound, type InferenceMetrics, type Reviewer, type StudyCard,
  } from './study';

  type Rating = Feedback['rating'];
  type RoundMode = 'quick' | 'all' | 'retry';
  const activeKey = 'reviewie-active';
  const quizViewKey = 'reviewie-quiz-view';
  const ratings: { value: Rating; label: string }[] = [
    { value: 'missed', label: 'Missed it' }, { value: 'partial', label: 'Almost' }, { value: 'understood', label: 'Got it' },
  ];

  let reviewers = $state.raw<Reviewer[]>([]);
  let activeId = $state('');
  let reviewer = $derived(reviewers.find(item => item.id === activeId));
  let nextCard = $derived(reviewer && currentCard(reviewer));
  let feedback = $state.raw<{ card: StudyCard; result: Feedback } | null>(null);
  let card = $derived(feedback ? reviewer?.cards.find(item => item.id === feedback?.card.id) : nextCard);
  let phase = $state<'learn' | 'recall' | 'self'>('learn');
  let showSource = $state(false);
  let answer = $derived(reviewer ? currentRecallDraft(reviewer) : '');
  let answerError = $state('');
  let edit = $state<{ id: string; question: string; explanation: string; ideas: string } | null>(null);
  let editError = $state('');
  let choiceEditor = $state.raw<StudyCard | null>(null);
  let quizView = $state<'create' | 'resume' | null>(null);

  let loading = $state(true);
  let ai = $state<AiStatus | null>(null);
  let sharedAllowance = $state(false);
  let aiProbe = 0;
  let libraryError = $state('');
  let saveErrors = $state.raw(new Set<string>());
  let saveConflicts = $state.raw(new Set<string>());
  let reloadErrors = $state.raw(new Set<string>());
  let writing = $state.raw(new Set<string>());
  const persisted = new Map<string, number>();
  const writes = new Map<string, Promise<void>>();
  const removal = new Set<string>();

  let file = $state.raw<File | null>(null);
  let preparedPdf: PdfDocument | null = null;
  let pageCount = $state(0);
  let preparing = $state(false);
  let inputVersion = 0;
  let rangeMode = $state<'all' | 'range'>('all');
  let first = $state('1');
  let last = $state('1');
  let uploadError = $state('');
  let generation = $state.raw(new Map<string, AbortController>());
  let stoppedPreparation = $state.raw(new Set<string>());
  let choiceGeneration = $state.raw(new Map<string, AbortController>());
  let processingPage = $state.raw(new Map<string, string>());
  let lastExclusion = $state.raw<{ reviewerId: string; cardId: string } | null>(null);
  let backupDialog: HTMLDialogElement;
  let backupId = '';
  let backupAllowsPdf = $state(false);
  let includeBackupPdf = $state(false);
  let backupBusy = $state(false);
  let backupError = $state('');
  let restoreDialog: HTMLDialogElement;
  let restoreBusy = $state(false);
  let restoreError = $state('');
  let sourceOmitted = $derived(reviewer?.source.kind === 'pdf' && reviewer.source.attachmentOmitted === true);
  let pendingAnswer = $state.raw<AbortController | null>(null);
  let pendingRewrite = $state.raw<AbortController | null>(null);
  let rewriteNotice = $state('');
  let renameDialog: HTMLDialogElement;
  let renameId = '';
  let nameDraft = $state('');
  let nameError = $state('');
  let deleteTarget = $state.raw<Reviewer | null>(null);
  let deleting = $state(false);
  let deleteError = $state('');
  let deleteDialog: HTMLDialogElement;

  let busy = $derived(Boolean(reviewer && generation.has(reviewer.id)));
  let failed = $derived(reviewer?.selection.filter(page => reviewer?.pageStates[page]?.status === 'failed') ?? []);
  let pending = $derived(reviewer?.selection.filter(page => reviewer?.pageStates[page]?.status === 'pending') ?? []);
  let excludedCards = $derived(reviewer?.cards.filter(item => item.excluded) ?? []);
  let localUnfinished = $derived(reviewer?.localPages ? reviewer.selection.filter(page =>
    !reviewer?.localPages?.[page] || reviewer.localPages[page].failed) : []);
  let eligible = $derived(reviewer?.cards.filter(item => !item.excluded).length ?? 0);

  onMount(() => {
    const controller = new AbortController();
    void refreshAi(controller.signal);
    void listReviewers().then(items => {
      reviewers = items;
      for (const item of items) persisted.set(item.id, item.storageRevision ?? 0);
      try {
        activeId = localStorage.getItem(activeKey) ?? '';
        if (activeId && localStorage.getItem(quizViewKey) === activeId && items.some(item => item.id === activeId && item.quiz)) quizView = 'resume';
      } catch { /* optional navigation preference */ }
    }).catch(() => {
      libraryError = 'Browser storage is unavailable. New work can stay open in this session.';
    }).finally(() => { loading = false; });
    return () => controller.abort();
  });

  async function refreshAi(signal?: AbortSignal, requestFailed = false) {
    const probe = ++aiProbe;
    const connection = await checkAiConnection(signal, requestFailed);
    if (!signal?.aborted && probe === aiProbe) {
      ai = connection.status;
      sharedAllowance = connection.sharedAllowance;
    }
  }

  function setMember(map: Set<string>, id: string, present: boolean) {
    const next = new Set(map);
    if (present) next.add(id);
    else next.delete(id);
    return next;
  }

  function enqueue(id: string, action: () => Promise<void>) {
    const next = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(action);
    writes.set(id, next);
    return next;
  }

  function save(snapshot: Reviewer) {
    const { id } = snapshot;
    writing = setMember(writing, id, true);
    const result = enqueue(id, async () => {
      persisted.set(id, await putReviewer(snapshot, persisted.get(id)));
      if (snapshot.source.kind === 'pdf' && snapshot.source.file) {
        const { file: _file, ...source } = snapshot.source;
        reviewers = reviewers.map(item => item.id === id && item.source === snapshot.source ? { ...item, source } : item);
      }
    });
    const settle = (failed: boolean, error?: unknown) => {
      if (writes.get(id) !== result) return;
      saveErrors = setMember(saveErrors, id, failed);
      saveConflicts = setMember(saveConflicts, id, error instanceof ReviewerConflictError);
      writes.delete(id);
      writing = setMember(writing, id, false);
    };
    void result.then(() => settle(false), error => settle(true, error));
  }

  async function loadSavedVersion(id: string) {
    if (removal.has(id)) return;
    removal.add(id);
    generation.get(id)?.abort();
    choiceGeneration.get(id)?.abort();
    if (activeId === id) resetCard();
    try {
      await writes.get(id)?.catch(() => {});
      const saved = await readReviewer(id);
      if (saved) {
        persisted.set(id, saved.storageRevision ?? 0);
        reviewers = reviewers.map(item => item.id === id ? saved : item);
      } else {
        persisted.delete(id);
        reviewers = reviewers.filter(item => item.id !== id);
        if (activeId === id) navigate();
      }
      saveErrors = setMember(saveErrors, id, false);
      saveConflicts = setMember(saveConflicts, id, false);
      reloadErrors = setMember(reloadErrors, id, false);
    } catch {
      reloadErrors = setMember(reloadErrors, id, true);
    } finally {
      removal.delete(id);
    }
  }

  function change(id: string, apply: (current: Reviewer) => Reviewer) {
    const previous = reviewers.find(item => item.id === id);
    if (!previous || removal.has(id)) return false;
    const next = apply(previous);
    if (next === previous) return false;
    reviewers = reviewers.map(item => item.id === id ? next : item);
    save(next);
    return true;
  }

  function resetCard() {
    pendingAnswer?.abort();
    pendingAnswer = null;
    pendingRewrite?.abort();
    pendingRewrite = null;
    rewriteNotice = '';
    phase = 'learn';
    feedback = null;
    showSource = false;
    answerError = '';
    edit = null;
    editError = '';
    choiceEditor = null;
  }

  function setQuizView(view: typeof quizView) {
    quizView = view;
    if (view) {
      pendingAnswer?.abort();
      pendingAnswer = null;
      pendingRewrite?.abort();
      pendingRewrite = null;
    }
    if (view === 'create' && ai !== 'ready') void refreshAi();
    try {
      if (view) localStorage.setItem(quizViewKey, activeId);
      else localStorage.removeItem(quizViewKey);
    } catch { /* optional navigation preference */ }
  }

  function navigate(id = '') {
    activeId = id;
    setQuizView(null);
    resetCard();
    try {
      if (id) localStorage.setItem(activeKey, id);
      else localStorage.removeItem(activeKey);
    } catch { /* optional navigation preference */ }
  }

  function add(item: Reviewer) {
    reviewers = [item, ...reviewers];
    save(item);
    navigate(item.id);
  }

  function trySample() {
    const saved = reviewers.find(item => item.source.kind === 'sample');
    if (saved) navigate(saved.id);
    else add(startRound(makeReviewer(sampleTitle, { kind: 'sample' }, [], sampleCards), 'all', () => 0.999));
  }

  async function selectFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const next = input.files?.[0];
    input.value = '';
    if (!next) return;
    const version = ++inputVersion;
    const prior = preparedPdf;
    preparedPdf = null;
    file = next;
    preparing = true;
    uploadError = '';
    pageCount = 0;
    try {
      await prior?.close();
      const pdf = await openPdf(next);
      if (inputVersion !== version) {
        await pdf.close();
        return;
      }
      preparedPdf = pdf;
      pageCount = pdf.pageCount;
      first = '1';
      last = String(pdf.pageCount);
      rangeMode = 'all';
    } catch (error) {
      if (inputVersion === version) uploadError = error instanceof Error ? error.message : 'This PDF could not be opened.';
    } finally {
      if (inputVersion === version) preparing = false;
    }
  }

  function cancelUpload() {
    ++inputVersion;
    const previous = preparedPdf;
    preparedPdf = null;
    void previous?.close().catch(() => {});
    file = null;
    pageCount = 0;
    preparing = false;
    uploadError = '';
  }

  function submitUpload(event: SubmitEvent) {
    event.preventDefault();
    const local = (event.submitter as HTMLButtonElement | null)?.value === 'local';
    if (!file || !preparedPdf || (!local && ai === 'paused')) return;
    let pages: number[];
    try {
      pages = parseRange(rangeMode, first, last, pageCount);
    } catch (error) {
      uploadError = error instanceof Error ? error.message : 'Choose a valid page range.';
      return;
    }
    const title = file.name.replace(/\.pdf$/i, '').trim() || 'Untitled handout';
    const item = makeReviewer(title, { kind: 'pdf', file, pageCount }, pages);
    if (local) item.localPages = {};
    const pdf = preparedPdf;
    preparedPdf = null;
    cancelUpload();
    add(item);
    if (local) void runLocalPreparation(item, pages, pdf);
    else void runGeneration(item, pages, pdf);
  }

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
    if (!item.localPages || generation.has(id) || removal.has(id) || !selection.length) return;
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
        if (!change(id, current => mergeLocalPage(current, page, cards, failed))) return;
        await writes.get(id);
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
    if (item.source.kind !== 'pdf' || generation.has(item.id) || !selection.length || removal.has(item.id)) return;
    const { id } = item;
    const controller = new AbortController();
    const { signal } = controller;
    stoppedPreparation = setMember(stoppedPreparation, id, false);
    generation = new Map(generation).set(id, controller);
    const enrichment = item.localPages !== undefined;
    const unsubmitted = new Set(selection);
    const rememberUnsubmitted = (reason: string) => unsubmitted.size && change(id, current => mergePageResults(current,
      [...unsubmitted].map(page => ({ page, status: 'failed', reason })), []));
    try {
      if (enrichment && !item.enrichmentStarted) change(id, current => ({ ...current, enrichmentStarted: true, updatedAt: Date.now() }));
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
        if (!change(id, current => work.reduce((saved, { plan, section, input }) => saveSection(saved, plan, section, {
          page: input.page, status: 'pending', reason: 'This request may have been sent. No result was saved.', retryCandidates: input.retryCandidates,
        }, []), current))) return false;
        await writes.get(id);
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
        if (!change(id, current => ({ ...work.reduce((saved, { plan, section, input }) => {
          const update = result.pages.find(page => page.page === input.page)!;
          return saveSection(saved, plan, section, update, result.cards.filter(card => card.page === input.page));
        }, current), generationMetrics: metrics }))) return false;
        await writes.get(id);
        signal.throwIfAborted();
        if (result.unavailable) {
          ai = 'unavailable';
          void refreshAi(signal, true);
        }
        if (!result.unavailable && !result.interrupted) return true;
        rememberUnsubmitted('This page was not submitted because generation stopped. Retry when ready.');
        await writes.get(id);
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
          change(id, current => mergePageResults(current, [{ page, status: 'failed',
            reason: `This page was not submitted. ${error instanceof Error ? error.message : 'The PDF page could not be read.'}` }], []));
          await writes.get(id);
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
      void refreshAi(signal);
    } catch {
      if (!signal.aborted) {
        rememberUnsubmitted(pdf ? 'This page was not submitted because generation stopped. Retry when ready.'
          : 'This page was not submitted because the original PDF could not be opened.');
        await writes.get(id)?.catch(() => {});
      }
    } finally {
      await pdf?.close().catch(() => {});
      const next = new Map(generation);
      next.delete(id);
      generation = next;
      setProcessing(id);
    }
  }

  async function requestSimplification(item: Reviewer, card: StudyCard) {
    if (pendingRewrite || ai !== 'ready') return;
    const controller = new AbortController();
    const revision = recallRevision(card);
    pendingRewrite = controller;
    rewriteNotice = '';
    try {
      const explanation = await simplifyExplanation(card, controller.signal);
      controller.signal.throwIfAborted();
      if (explanation) change(item.id, current => saveSimplification(current, card.id, revision, explanation));
      else rewriteNotice = 'The simpler version did not pass the source check.';
    } catch (error) {
      if (!controller.signal.aborted) rewriteNotice = error instanceof Error ? error.message : 'A simpler explanation could not be prepared.';
    } finally {
      if (pendingRewrite === controller) pendingRewrite = null;
    }
  }

  async function convertChoices(id: string, signal: AbortSignal, manual: boolean) {
    const convert = () => convertSavedCards(id, signal, manual);
    if (navigator.locks) {
      await navigator.locks.request(`reviewie-choices-${id}`, { ifAvailable: true }, lock => lock ? convert() : undefined);
    } else await convert();
  }

  async function convertSavedCards(id: string, signal: AbortSignal, manual: boolean) {
    const current = reviewers.find(item => item.id === id);
    if (current?.source.kind !== 'pdf' || saveConflicts.has(id)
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
          change(id, item => ({ ...item, quizFallback: fallback }));
        }
        return;
      }
    }
    signal.throwIfAborted();
    if (!change(id, item => ({ ...item, quizFallback: { state: 'started', manual, autoUsed, attempted } }))) return;
    // Claim the attempt in storage before spending inference, including when two tabs are open.
    const claimed = await writes.get(id)?.then(() => true, () => false);
    signal.throwIfAborted();
    if (!claimed || !reviewers.some(item => item.id === id)) return;
    const result = await generateFallbackChoices(cardsToSend, signal);
    signal.throwIfAborted();
    change(id, item => {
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
    if (generation.has(id) || choiceGeneration.has(id) || removal.has(id)) return;
    const controller = new AbortController();
    choiceGeneration = new Map(choiceGeneration).set(id, controller);
    try {
      await convertChoices(id, controller.signal, true);
    } catch (error) {
      if (!controller.signal.aborted) {
        change(id, item => ({ ...item, quizFallback: { ...item.quizFallback, state: 'failed', manual: true,
          failureReason: error instanceof Error ? error.message : 'Quiz question generation was interrupted.' } }));
      }
    } finally {
      const next = new Map(choiceGeneration);
      next.delete(id);
      choiceGeneration = next;
    }
  }

  function start(mode: RoundMode) {
    if (reviewer && change(reviewer.id, item => startRound(item, mode))) resetCard();
  }

  function selfReview() {
    pendingAnswer?.abort();
    pendingAnswer = null;
    answerError = '';
    phase = 'self';
  }

  function rate(rating: Rating) {
    if (!reviewer || !nextCard || phase !== 'self') return;
    const card = nextCard;
    if (change(reviewer.id, item => rateCard(item, card.id, recallRevision(card), rating))) resetCard();
  }

  async function submitAnswer(event: SubmitEvent) {
    event.preventDefault();
    if (!reviewer || !nextCard || pendingAnswer || !answer.trim()) return;
    const id = reviewer.id;
    const submitted = nextCard;
    const submittedAnswer = answer;
    const controller = new AbortController();
    pendingAnswer = controller;
    answerError = '';
    try {
      const result = await getFeedback(submitted, submittedAnswer.trim(), baseCardEdited(submitted), controller.signal);
      if (controller.signal.aborted || activeId !== id || pendingAnswer !== controller) return;
      if (change(id, item => rateCard(item, submitted.id, recallRevision(submitted), result.rating, undefined, submittedAnswer))) {
        feedback = { card: submitted, result };
        void refreshAi(controller.signal);
      }
    } catch (error) {
      if (controller.signal.aborted || activeId !== id || pendingAnswer !== controller) return;
      answerError = error instanceof Error ? error.message : 'Feedback is unavailable. You can self-review.';
      if (error instanceof FeedbackUnavailableError) {
        ai = 'unavailable';
        void refreshAi(controller.signal, true);
      } else void refreshAi(controller.signal);
    } finally {
      if (pendingAnswer === controller) pendingAnswer = null;
    }
  }

  function openEditor() {
    if (!card) return;
    edit = { id: card.id, question: card.question, explanation: card.explanation, ideas: card.expectedIdeas.join('\n') };
    editError = '';
  }

  function submitEdit(event: SubmitEvent) {
    event.preventDefault();
    if (!reviewer || !edit) return;
    const { id, question, explanation, ideas } = edit;
    const expectedIdeas = ideas.split('\n').map(idea => idea.trim()).filter(Boolean);
    if (!question.trim() || !explanation.trim() || !expectedIdeas.length || expectedIdeas.length > 12 || expectedIdeas.some(idea => idea.length > 500)) {
      editError = 'Enter a question, an explanation, and 1–12 expected ideas of up to 500 characters each.';
      return;
    }
    if (change(reviewer.id, item => editCard(item, id, { question, explanation, expectedIdeas }))) {
      pendingAnswer?.abort();
      pendingAnswer = null;
      answerError = '';
      edit = null;
    }
  }

  function exclude() {
    if (!reviewer || !edit) return;
    const reviewerId = reviewer.id;
    const cardId = edit.id;
    if (!change(reviewerId, item => excludeCard(item, cardId))) return;
    lastExclusion = { reviewerId, cardId };
    resetCard();
  }

  function restore(cardId: string) {
    if (!reviewer || saveConflicts.has(reviewer.id)) return;
    if (change(reviewer.id, item => restoreCard(item, cardId)) && lastExclusion?.cardId === cardId) lastExclusion = null;
  }

  function overrideRating() {
    if (!reviewer || !feedback || feedback.result.rating === 'understood') return;
    if (change(reviewer.id, item => markUnderstood(item, feedback!.card.id))) {
      feedback = { ...feedback, result: { rating: 'understood', gotRight: 'Marked as understood.', correction: '' } };
    }
  }

  async function restoreBackup(event: SubmitEvent) {
    event.preventDefault();
    if (restoreBusy) return;
    const form = event.currentTarget as HTMLFormElement;
    const backup = new FormData(form).get('backup');
    if (!(backup instanceof File) || !backup.size) return;
    restoreBusy = true;
    restoreError = '';
    try {
      const { reviewer: archived, pdf } = await readBackup(backup);
      if (pdf && archived.source.kind === 'pdf') {
        try {
          const document = await openPdf(pdf, false);
          try {
            if (document.pageCount !== archived.source.pageCount) throw new Error();
          } finally {
            await document.close();
          }
        } catch {
          throw new BackupError('The attached PDF could not be opened or its page count differs from the backup.');
        }
      }
      const restored: Reviewer = {
        ...archived, id: crypto.randomUUID(), title: archived.title.slice(0, 501) + ' (restored)',
        source: archived.source.kind === 'pdf' && !pdf
          ? { ...archived.source, attachmentOmitted: true } : archived.source,
      };
      const saved = restored.source.kind === 'pdf' && pdf ? { ...restored, source: { ...restored.source, file: pdf } } : restored;
      const revision = await putReviewer(saved, undefined);
      persisted.set(restored.id, revision);
      reviewers = [restored, ...reviewers];
      form.reset();
      restoreDialog.close();
      navigate(restored.id);
    } catch (error) {
      restoreError = error instanceof BackupError ? error.message : 'The backup could not be saved on this device. Existing reviewers were kept.';
    } finally {
      restoreBusy = false;
    }
  }

  function openBackup(item: Reviewer) {
    backupId = item.id;
    backupAllowsPdf = item.source.kind === 'pdf' && !item.source.attachmentOmitted;
    includeBackupPdf = false;
    backupError = '';
    backupDialog.showModal();
  }

  function canExportBackup(id: string) {
    return !writing.has(id) && persisted.has(id) && !saveErrors.has(id) && !saveConflicts.has(id) && !removal.has(id);
  }

  async function exportBackup(event: SubmitEvent) {
    event.preventDefault();
    if (backupBusy) return;
    const id = backupId;
    const revision = persisted.get(id);
    if (revision === undefined || !canExportBackup(id)) {
      backupError = 'Wait for the latest changes to save before exporting.';
      return;
    }
    backupBusy = true;
    backupError = '';
    try {
      const { reviewer: snapshot, pdf } = await readBackupSnapshot(id, revision, includeBackupPdf);
      const backup = await createBackup(snapshot, pdf);
      if (!canExportBackup(id) || persisted.get(id) !== revision) {
        backupError = 'The reviewer changed during export. Wait for the newest save and try again.';
        return;
      }
      const url = URL.createObjectURL(backup);
      const download = document.createElement('a');
      download.href = url;
      download.download = 'reviewie-backup.json';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      backupDialog.close();
    } catch (error) {
      backupError = error instanceof BackupError || error instanceof ReviewerConflictError ? error.message
        : 'The committed reviewer could not be read. Try again or export without the original PDF.';
    } finally {
      backupBusy = false;
    }
  }

  function openRename(item: Reviewer) {
    renameId = item.id;
    nameDraft = item.title;
    nameError = '';
    renameDialog.showModal();
  }

  function saveName(event: SubmitEvent) {
    event.preventDefault();
    const title = nameDraft.trim();
    if (!title) {
      nameError = 'Enter a reviewer name.';
      return;
    }
    change(renameId, item => renameReviewer(item, title));
    renameDialog.close();
  }

  function confirmDelete(item: Reviewer) {
    deleteTarget = item;
    deleteError = '';
    deleteDialog.showModal();
  }

  function cancelDelete(event?: Event) {
    event?.preventDefault();
    if (deleting) return;
    deleteTarget = null;
    deleteDialog.close();
  }

  async function removeReviewer() {
    if (!deleteTarget || deleting) return;
    const { id } = deleteTarget;
    removal.add(id);
    generation.get(id)?.abort();
    choiceGeneration.get(id)?.abort();
    if (activeId === id) pendingAnswer?.abort();
    deleting = true;
    deleteError = '';
    const result = enqueue(id, async () => {
      const revision = persisted.get(id);
      if (revision !== undefined) await deleteReviewer(id, revision);
      persisted.delete(id);
    });
    try {
      await result;
      reviewers = reviewers.filter(item => item.id !== id);
      saveErrors = setMember(saveErrors, id, false);
      saveConflicts = setMember(saveConflicts, id, false);
      reloadErrors = setMember(reloadErrors, id, false);
      writing = setMember(writing, id, false);
      if (activeId === id) navigate();
      deleteTarget = null;
      deleteDialog.close();
    } catch (error) {
      if (error instanceof ReviewerConflictError) {
        saveConflicts = setMember(saveConflicts, id, true);
        deleteError = 'This reviewer changed in another tab. Load the saved version before deleting it.';
      } else {
        deleteError = 'Browser storage could not delete this reviewer. The saved reviewer is still available.';
      }
    } finally {
      if (writes.get(id) === result) {
        writes.delete(id);
        writing = setMember(writing, id, false);
      }
      removal.delete(id);
      deleting = false;
    }
  }
</script>

<header class="site-header">
  <div class="shell masthead">
    <button class="wordmark" type="button" onclick={() => navigate()}>
      <span class="logo" aria-hidden="true"><span></span><span></span><span></span></span>
      Reviewie
    </button>
    <div class="masthead-right">
      {#if reviewer}<button class="button quiet compact" type="button" onclick={() => navigate()}>Reviewers</button>{/if}
      <button class="connection" type="button" onclick={() => refreshAi()} aria-label="Refresh AI connection" aria-describedby="ai-connection-status">
        <span class="connection-dot" class:online={ai === 'ready'} aria-hidden="true"></span><span id="ai-connection-status" role="status">{ai === null ? 'Checking AI' : ai === 'ready' ? 'AI connected' : ai === 'paused' ? 'AI allowance paused' : 'AI unavailable'}</span>
      </button>
    </div>
  </div>
</header>

<main class="shell content">
  {#if loading}
    <p role="status" class="notice">Opening your reviewers…</p>
  {:else if !reviewer}
    {#if libraryError}<p role="alert" class="notice error">{libraryError}</p>{/if}
    <section class="hero surface" aria-labelledby="home-title">
      <div class="hero-copy">
        <p class="eyebrow">Simplify and repeat</p>
        <h1 id="home-title">Study in your<br class="desktop-break" /> own words.</h1>
        <p class="lede">Turn a readable PDF into practice questions, revisit the source, and repeat what you miss.</p>
        <div class="actions hero-actions">
          <button class="button primary" type="button" onclick={trySample}>Try a sample <span aria-hidden="true">↗</span></button>
          <label class="button secondary file-button" for="pdf-file">Upload a PDF</label>
          <input id="pdf-file" class="file-input" aria-label="Upload a PDF" type="file" accept="application/pdf,.pdf" onchange={selectFile} />
        </div>
      </div>
      <figure class="hero-figure">
        <img src={sampleDiagram} alt={sampleDiagramAlt} />
        <figcaption>{sampleTitle}</figcaption>
      </figure>
    </section>

    {#if file}
      <section class="surface upload" aria-labelledby="upload-title">
        <div class="section-top">
          <div><p class="eyebrow">New reviewer</p><h2 id="upload-title">{file.name}</h2></div>
          <button class="button quiet compact" type="button" onclick={cancelUpload}>Cancel upload</button>
        </div>
        {#if preparing}<p role="status">Reading PDF on this device…</p>{/if}
        {#if uploadError}<p role="alert" class="notice error">{uploadError}</p>{/if}
        {#if pageCount}
          <form onsubmit={submitUpload}>
            <p>{pageCount} {pageCount === 1 ? 'page' : 'pages'} in the PDF. Page selections use the count from the start of the file, including covers.</p>
            <fieldset>
              <legend>Pages to study</legend>
              <label class="option"><input type="radio" value="all" bind:group={rangeMode} /> Whole document</label>
              <label class="option"><input type="radio" value="range" bind:group={rangeMode} /> Page range</label>
              {#if rangeMode === 'range'}
                <div class="range-fields">
                  <label>From page <input inputmode="numeric" bind:value={first} /></label>
                  <label>To page <input inputmode="numeric" bind:value={last} /></label>
                </div>
              {/if}
            </fieldset>
            <p class="privacy-note">Generating sends extracted text to Cloudflare Workers AI. When a selected page contains graphics, Cloudflare may also receive a full image of that page, including other visible content. If the quiz pool is empty, one follow-up may send up to three saved cards and their text quotes. Your original PDF stays in this browser. Typed feedback sends your answer and the card’s question, expected ideas, and evidence.</p>
            {#if ai === 'paused'}
              <p class="muted small">The demo’s AI allowance is paused. You can practice the sample and saved reviewers.</p>
            {:else if ai === 'ready' && sharedAllowance}
              <p class="muted small">Smaller requests may fit the remaining demo allowance when larger ones do not. If some pages cannot run, you can still study the saved cards and retry those pages after the daily reset.</p>
            {/if}
            <div class="actions">
              <button class="button primary" type="submit" value="local">Prepare on this device</button>
              <button class="button secondary" type="submit" value="ai" disabled={ai === 'paused'}>Generate reviewer</button>
            </div>
            <p class="muted small">Local preparation makes exact-source cards from supported glossary entries and tables. It works offline.</p>
          </form>
        {/if}
      </section>
    {/if}

    <section class="library" aria-labelledby="library-title">
      <div class="section-top">
        <h2 id="library-title">Your reviewers</h2>
        <button class="button secondary compact" type="button" onclick={() => { restoreError = ''; restoreDialog.showModal(); }}>Restore backup</button>
      </div>
      <p class="muted small">PDFs and study progress, including typed answers, are saved in this browser profile at this site address. Anyone using this profile can open them. Clearing site data or automatic browser cleanup can erase them. Open a reviewer to export a backup.</p>
      {#if reviewers.length}
        <ul class="reviewer-list">
          {#each reviewers as saved (saved.id)}
            <li class="surface reviewer-row">
              <button class="reviewer-link" type="button" onclick={() => navigate(saved.id)}>
                <span class="sheet-icon" aria-hidden="true">{saved.source.kind === 'sample' ? '↗' : '▤'}</span>
                <span><strong>{saved.title}</strong><span class="muted small">{saved.cards.filter(item => !item.excluded).length} cards{saved.round?.queue.length ? ' · Round in progress' : ''}{writing.has(saved.id) ? ' · Saving to this device' : saveConflicts.has(saved.id) ? ' · Changed in another tab' : saveErrors.has(saved.id) ? ' · Changes unsaved' : ''}</span></span>
              </button>
              <div class="actions reviewer-actions">
                <button class="button quiet compact" aria-label={`Rename ${saved.title}`} type="button" onclick={() => openRename(saved)}>Rename</button>
                <button class="button quiet compact" aria-label={`Delete ${saved.title}`} type="button" onclick={() => confirmDelete(saved)}>Delete</button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty-library">Reviewers you create will appear here.</p>
      {/if}
    </section>
  {:else}
    <div class="review-heading">
      <div>
        <p class="eyebrow">{reviewer.source.kind === 'sample' ? 'Sample reviewer' : 'PDF reviewer'}</p>
        <h1>{reviewer.title}</h1>
        <p class="muted">{eligible} {eligible === 1 ? 'card' : 'cards'}{reviewer.source.kind === 'pdf' ? ` · ${reviewer.selection.length} selected pages` : ''}</p>
      </div>
      <div class="actions reviewer-actions">
        <button class="button quiet compact" type="button" disabled={!canExportBackup(reviewer.id)} onclick={() => reviewer && openBackup(reviewer)}>Export backup</button>
        <button class="button quiet compact" type="button" aria-label={`Rename ${reviewer.title}`} onclick={() => reviewer && openRename(reviewer)}>Rename</button>
        <button class="button quiet compact" type="button" aria-label={`Delete ${reviewer.title}`} onclick={() => reviewer && confirmDelete(reviewer)}>Delete</button>
      </div>
    </div>

    {#if writing.has(reviewer.id)}
      <p class="small muted save-status" role="status">Saving to this device…</p>
    {:else if saveConflicts.has(reviewer.id)}
      <div class="notice error" role="alert">
        This reviewer changed in another tab. Changes from this tab are only available here. Loading the saved version discards those changes.
        {#if reloadErrors.has(reviewer.id)} The saved version could not be loaded. Try again. {/if}
        <button class="button quiet compact" type="button" onclick={() => reviewer && loadSavedVersion(reviewer.id)}>Load saved version</button>
      </div>
    {:else if saveErrors.has(reviewer.id)}
      <div class="notice error" role="alert">
        {persisted.has(reviewer.id) ? 'Earlier progress was saved. Your latest changes are only available in this open session.' : 'This reviewer could not be saved. It is still available in this open session.'}
        <button class="button quiet compact" type="button" onclick={() => reviewer && save(reviewer)}>Retry saving</button>
      </div>
    {:else}
      <p class="small muted save-status" role="status">
        {#if persisted.has(reviewer.id) && (!quizView || reviewer.quiz)}
          {quizView ? 'Quiz progress saved.' : 'Review progress saved.'}
        {/if}
      </p>
    {/if}

    {#if sourceOmitted}
      <p class="notice">This backup did not include the original PDF. You can study saved cards and read their text citations. Opening PDF pages or continuing page preparation requires a backup with the original PDF.</p>
    {/if}

    {#if lastExclusion?.reviewerId === reviewer.id && excludedCards.some(item => item.id === lastExclusion?.cardId)}
      <div class="notice" role="status">
        Card excluded from practice.
        <button class="button secondary compact" type="button" disabled={saveConflicts.has(reviewer.id)}
          onclick={() => lastExclusion && restore(lastExclusion.cardId)}>Undo exclusion</button>
      </div>
    {/if}
    {#if excludedCards.length}
      <details class="surface round-summary source-transcript">
        <summary>Excluded cards ({excludedCards.length})</summary>
        <ul class="reviewer-list">
          {#each excludedCards as excluded (excluded.id)}
            <li class="reviewer-row">
              <p>{excluded.question} <span class="small muted">· Page {excluded.page}</span></p>
              <button class="button secondary compact" type="button" disabled={saveConflicts.has(reviewer.id)}
                aria-label={'Restore ' + excluded.question} onclick={() => restore(excluded.id)}>Restore</button>
            </li>
          {/each}
        </ul>
      </details>
    {/if}

    {#if busy && generation.has(reviewer.id) && !stoppedPreparation.has(reviewer.id)}
      <button class="button secondary compact" type="button" onclick={() => reviewer && stopPreparation(reviewer.id)}>Stop preparation</button>
    {:else if stoppedPreparation.has(reviewer.id)}
      <p class="notice" role="status">Preparation stopped. Saved pages are available. Continue when you’re ready. A request already sent may have used AI allowance.</p>
    {/if}

    {#if reviewer.localPages}
      <section class="surface generation" aria-label="Local preparation status">
        {#if busy && !reviewer.enrichmentStarted}
          <p role="status">{processingPage.get(reviewer.id) ?? 'Preparing on this device…'}</p>
        {:else if localUnfinished.length}
          <p>Local preparation has {localUnfinished.length} unfinished {localUnfinished.length === 1 ? 'page' : 'pages'}.</p>
          <button class="button secondary compact" type="button" disabled={sourceOmitted || saveConflicts.has(reviewer.id)}
            onclick={() => reviewer && runLocalPreparation(reviewer, localUnfinished)}>Retry local preparation</button>
        {:else}
          <p><strong>Local preparation complete.</strong> Glossary and table cards cover the supported lookups on these pages. Other concepts may need further study.</p>
          {#if !reviewer.enrichmentStarted}
            <p class="small muted">Enrichment sends selected text, source structure and saved study objectives to Cloudflare. Pages with graphics may send full-page images.</p>
            <button class="button secondary compact" type="button" disabled={sourceOmitted || busy || ai !== 'ready' || saveConflicts.has(reviewer.id)}
              onclick={() => reviewer && runGeneration(reviewer, reviewer.selection)}>Enrich with AI</button>
          {:else if !busy && !failed.length && !pending.length}
            <p><strong>Enrichment complete.</strong></p>
          {/if}
        {/if}
        <details>
          <summary>Local page outcomes</summary>
          <ul class="failure-list">
            {#each reviewer.selection as page}
              {@const outcome = reviewer.localPages[page]}
              <li><strong>Page {page}</strong> · {outcome?.failed ? 'This page could not be read.' : !outcome ? 'Awaiting local preparation.'
                : outcome.count ? `${outcome.count} ${outcome.count === 1 ? 'card' : 'cards'} added.` : 'No exact-source cards for a supported glossary or table lookup.'}</li>
            {/each}
          </ul>
        </details>
      </section>
    {/if}

    {#if reviewer.source.kind === 'pdf' && (!reviewer.localPages || reviewer.enrichmentStarted) && (busy || failed.length || pending.length)}
      <section class="surface generation" aria-label="PDF generation status">
        {#if busy}
          <p role="status"><strong>Generating reviewer…</strong> {reviewer.selection.length - failed.length - pending.length} of {reviewer.selection.length} pages complete{processingPage.get(reviewer.id) ? ` · ${processingPage.get(reviewer.id)}` : ''}</p>
        {/if}
        {#if failed.length}
          <p><strong>Pages to retry</strong></p>
          <ul class="failure-list">
            {#each failed as page}<li>Page {page} · {reviewer.pageStates[page].reason}</li>{/each}
          </ul>
        {/if}
        {#if !busy && (failed.length || pending.length)}
          {#if pending.length}
            <ul class="failure-list">
              {#each pending as page}<li>Page {page} · {reviewer.pageStates[page].reason ?? 'This page has not been submitted yet.'}</li>{/each}
            </ul>
          {/if}
          <p class="muted small">Retrying sends extracted text and may send full images of unfinished pages with graphics to Cloudflare.
            {#if reviewer.enrichmentStarted} Saved study objectives help identify repeats.{:else} If the quiz pool is empty, one follow-up may send up to three saved cards and their text quotes.{/if}</p>
          <button class="button secondary compact" type="button" disabled={sourceOmitted || ai === 'paused'} onclick={() => reviewer && runGeneration(reviewer, [...failed, ...pending].sort((a, b) => a - b))}>
            {failed.length ? 'Retry failed pages' : 'Continue generation'}
          </button>
        {/if}
      </section>
    {/if}

    {#if reviewer.source.kind === 'pdf' && (!reviewer.localPages || reviewer.enrichmentStarted) && !busy && reviewer.selection.some(page => reviewer?.pageStates[page]?.status !== 'pending')}
      <details class="surface generation">
        <summary>Selected page outcomes</summary>
        <ul class="failure-list" aria-label="Selected page outcomes">
          {#each reviewer.selection as page}
            {@const state = reviewer.pageStates[page]}
            {@const outcome = state?.outcome}
            <li>
              <strong>Page {page}</strong> ·
              {#if state?.status === 'failed'}
                Failed. See the retry list above.
              {:else if state?.status === 'pending'}
                Awaiting completion.
              {:else if !outcome}
                Page outcome was not recorded.
              {:else if !outcome.added && !outcome.duplicates}
                No viable proposal was saved.
              {/if}
              {#if outcome?.added}
                {outcome.added} {outcome.added === 1 ? 'card' : 'cards'} added.
              {/if}
              {#if outcome?.duplicates}
                Already covered ({outcome.duplicates} matching {outcome.duplicates === 1 ? 'card' : 'cards'}).
              {/if}
            </li>
          {/each}
        </ul>
      </details>
    {/if}

    {#if quizView}
      <QuizPanel {reviewer} busy={busy || choiceGeneration.has(reviewer.id)} canGenerate={!sourceOmitted && ai === 'ready' && !saveConflicts.has(reviewer.id)}
        generate={() => reviewer && generateMoreQuestions(reviewer.id)} create={quizView === 'create'} close={() => setQuizView(null)}
        update={apply => change(activeId, apply)} />
    {:else}
      <div class="actions quiz-toolbar" aria-label="Reviewer activities">
        <button class="button secondary compact" type="button" onclick={() => setQuizView('create')}>Create quiz</button>
        {#if reviewer.quiz}
          <button class="button secondary compact" type="button" onclick={() => setQuizView('resume')}>
            {reviewer.quiz.status === 'active' ? 'Resume quiz' : 'View quiz results'}
          </button>
        {/if}
      </div>
    {/if}

    {#if !quizView && card}
      <div class="study-layout">
        <section class="surface study-card" aria-labelledby="question-title">
          <div class="section-top card-meta">
            <span class="eyebrow">{feedback ? 'Feedback' : phase === 'learn' ? 'Understand' : phase === 'self' ? 'Self-review' : 'Recall'}</span>
            {#if reviewer.round}<span class="progress-text">{reviewer.round.completed} of {reviewer.round.total} attempts</span>{/if}
          </div>
          {#if reviewer.round}<progress max={Math.max(1, reviewer.round.total)} value={reviewer.round.completed} aria-label="Round progress"></progress>{/if}
          <h2 id="question-title">{card.question}</h2>
          {#if feedback}
            <div class="feedback" role="status">
              <strong>{ratings.find(item => item.value === feedback?.result.rating)?.label}</strong>
              {#if feedback.result.gotRight}<p>{feedback.result.gotRight}</p>{/if}
              {#if feedback.result.correction}<p>{feedback.result.correction}</p>{/if}
            </div>
            <button class="button primary" type="button" onclick={resetCard}>Next card</button>
          {:else if phase === 'learn'}
            <p class="explanation">{card.explanation}</p>
            {#if card.simplifiedExplanation}
              <p><strong>Simpler explanation</strong> {card.simplifiedExplanation}</p>
            {:else if card.provenance === 'local-template' && card.evidence.kind === 'text' && !card.evidence.header && !baseCardEdited(card) && ai === 'ready'}
              <p class="muted small" id="rewrite-disclosure">This sends the definition, question and evidence to Cloudflare.</p>
              <button class="button quiet compact" type="button" aria-describedby="rewrite-disclosure" disabled={Boolean(pendingRewrite)}
                onclick={() => reviewer && card && requestSimplification(reviewer, card)}>Explain more simply</button>
              {#if pendingRewrite}<p role="status" class="muted small">Checking a simpler explanation…</p>{/if}
            {/if}
            {#if rewriteNotice}<p role="status" class="muted small">{rewriteNotice}</p>{/if}
            <div class="actions">
              <button class="button primary" type="button" onclick={() => { phase = 'recall'; }}>Recall</button>
              <button class="button secondary" type="button" onclick={selfReview}>Self-review</button>
            </div>
          {:else if phase === 'self'}
            <p class="eyebrow answer-label">Expected ideas</p>
            <ul class="idea-list">{#each card.expectedIdeas as idea}<li>{idea}</li>{/each}</ul>
            <div class="actions ratings">
              {#each ratings as rating}
                <button class="button secondary" type="button" onclick={() => rate(rating.value)}>{rating.label}</button>
              {/each}
            </div>
          {:else}
            <form onsubmit={submitAnswer}>
              <label class="field">Answer <textarea value={answer} oninput={event => reviewer && change(reviewer.id, item => saveRecallDraft(item, event.currentTarget.value))} readonly={Boolean(pendingAnswer)} rows="4" maxlength={limits.answer} placeholder="Explain it in your own words…"></textarea></label>
              {#if answerError}<p class="notice error" role="alert">{answerError}</p>{/if}
              {#if ai === 'paused'}<p class="muted small">The demo’s AI allowance is paused. You can use Self-review.</p>
              {:else if ai === 'unavailable'}<p class="muted small">AI feedback is unavailable. Self-review works offline.</p>{/if}
              <p class="muted small">Typed answers are saved in this browser. Get feedback sends this answer and the card’s rubric and evidence to Cloudflare.</p>
              <div class="actions">
                <button class="button primary" type="submit" disabled={Boolean(pendingAnswer) || !answer.trim() || ai === 'paused' || ai === 'unavailable'}>Get feedback</button>
                <button class="button secondary" type="button" onclick={selfReview}>Self-review</button>
              </div>
              {#if pendingAnswer}<p role="status" class="muted small">Getting feedback…</p>{/if}
            </form>
          {/if}
          <div class="card-footer">
            <span class="muted small">Page {card.page}</span>
            {#if !showSource}<button class="button quiet compact" type="button" onclick={() => { showSource = true; }}>Open source</button>{/if}
          </div>
        </section>
        <SourcePanel reviewerId={reviewer.id} source={reviewer.source} {card} expanded={showSource} close={() => { showSource = false; edit = null; choiceEditor = null; }}
          edit={() => { choiceEditor = null; openEditor(); }}
          editChoices={card.evidence.kind === 'text' ? () => { edit = null; choiceEditor = card ?? null; } : undefined}
          editedEvidence={baseCardEdited(card)} mark={overrideRating} canMark={Boolean(feedback && feedback.result.rating !== 'understood')} />
      </div>

      {#if choiceEditor && card.id === choiceEditor.id}
        {@const draft = choiceEditor}
        {#key draft}
          <ChoiceEditor card={draft} close={() => choiceEditor = null}
            save={choice => change(activeId, current => editChoice(current, draft.id, draft.revision, choice))} />
        {/key}
      {/if}

      {#if edit}
        <section class="surface editor" aria-labelledby="edit-title">
          <div class="section-top"><h2 id="edit-title">Correct this card</h2><button class="button quiet compact" type="button" onclick={() => { edit = null; }}>Cancel edit</button></div>
          <form onsubmit={submitEdit}>
            <label class="field">Question <input bind:value={edit.question} maxlength="500" /></label>
            <label class="field">Explanation <textarea bind:value={edit.explanation} maxlength="1500" rows="3"></textarea></label>
            <label class="field">Expected ideas <textarea bind:value={edit.ideas} rows="4" aria-describedby="ideas-help"></textarea></label>
            <p id="ideas-help" class="small muted">One idea per line. The citation stays on its original page.</p>
            {#if editError}<p class="notice error" role="alert">{editError}</p>{/if}
            <div class="actions"><button class="button primary" type="submit">Save changes</button><button class="button secondary" type="button" onclick={exclude}>Exclude card</button></div>
          </form>
        </section>
      {/if}
    {:else if !quizView}
      <section class="surface round-summary" aria-label="Practice options">
        {#if reviewer.round}
          <p class="eyebrow">Practice</p><h2>Round complete</h2>
          <p class="muted">{reviewer.round.completed} {reviewer.round.completed === 1 ? 'attempt' : 'attempts'} this round.</p>
        {:else}
          <p class="eyebrow">Practice</p><h2>{eligible ? 'Ready to review' : 'No cards to review yet'}</h2>
          {#if eligible}<p class="muted">Quick review prioritizes difficult cards and brings back some familiar ones.</p>{/if}
        {/if}
        {#if eligible}
          <div class="actions">
            {#if reviewer.round?.retry.length}<button type="button" class="button primary" onclick={() => start('retry')}>Retry missed cards</button>{/if}
            <button type="button" class="button primary" onclick={() => start('quick')}>Start review</button>
            <button type="button" class="button secondary" onclick={() => start('all')}>Practice all</button>
          </div>
        {/if}
      </section>
    {/if}
  {/if}
</main>

<dialog bind:this={restoreDialog} aria-labelledby="restore-title" oncancel={(event) => { if (restoreBusy) event.preventDefault(); }}>
  <h2 id="restore-title">Restore backup</h2>
  <p>Choose a local Reviewie backup to restore it as a separate reviewer.</p>
  <form onsubmit={restoreBackup}>
    <label class="backup-file">Backup file <input name="backup" type="file" accept=".json,application/json" required disabled={restoreBusy} /></label>
    {#if restoreError}<p class="notice error" role="alert">{restoreError}</p>{/if}
    <div class="actions">
      <button class="button secondary" type="button" disabled={restoreBusy} onclick={() => restoreDialog.close()}>Cancel</button>
      <button class="button primary" type="submit" disabled={restoreBusy}>{restoreBusy ? 'Restoring backup…' : 'Restore as new reviewer'}</button>
    </div>
  </form>
</dialog>

<dialog bind:this={backupDialog} aria-labelledby="backup-title">
  <h2 id="backup-title">Export backup</h2>
  <p>The download includes saved study progress and typed answers. It is unencrypted, so store it somewhere private.</p>
  <form onsubmit={exportBackup}>
    {#if backupAllowsPdf}
      <label class="option"><input type="checkbox" bind:checked={includeBackupPdf} disabled={backupBusy} /> Include the original PDF</label>
    {/if}
    {#if backupError}<p class="notice error" role="alert">{backupError}</p>{/if}
    <div class="actions">
      <button class="button secondary" type="button" disabled={backupBusy} onclick={() => backupDialog.close()}>Cancel</button>
      <button class="button primary" type="submit" disabled={backupBusy}>{backupBusy ? 'Preparing backup…' : 'Download backup'}</button>
    </div>
  </form>
</dialog>

<dialog bind:this={renameDialog} aria-labelledby="rename-title">
  <h2 id="rename-title">Rename reviewer</h2>
  <form onsubmit={saveName}>
    <label class="field">
      Reviewer name
      <input bind:value={nameDraft} oninput={() => nameError = ''} aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'name-error' : undefined} />
    </label>
    {#if nameError}<p id="name-error" class="notice error" role="alert">{nameError}</p>{/if}
    <div class="actions">
      <button class="button secondary" type="button" onclick={() => renameDialog.close()}>Cancel</button>
      <button class="button primary" type="submit">Save name</button>
    </div>
  </form>
</dialog>

<dialog bind:this={deleteDialog} oncancel={cancelDelete} aria-labelledby="delete-title">
  <h2 id="delete-title">Delete reviewer</h2>
  {#if deleteTarget}<p>Delete <strong>{deleteTarget.title}</strong> and remove its PDF, cards, edits, and study history from this browser?</p>{/if}
  <p>Downloaded backup files stay wherever you saved them.</p>
  {#if deleteError}<p class="notice error" role="alert">{deleteError}</p>{/if}
  <div class="actions">
    <button class="button secondary" type="button" disabled={deleting} onclick={() => cancelDelete()}>Cancel</button>
    <button class="button danger" type="button" disabled={deleting} onclick={removeReviewer}>Delete reviewer</button>
  </div>
</dialog>
