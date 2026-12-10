<script lang="ts">
  import type { Choice } from '../src/contracts.ts';
  import { BackupError, createBackup, readBackup } from './backup';
  import { onMount, tick } from 'svelte';
  import { checkAiConnection, type AiStatus, type Feedback } from './api';
  import { openPdf, parseRange, type PdfDocument } from './pdf';
  import { sampleCards, sampleTitle } from './sample';
  import ReviewerOverview from './ReviewerOverview.svelte';
  import StudyProgress from './StudyProgress.svelte';
  import CardBrowser from './CardBrowser.svelte';
  import AddSourceCard from './AddSourceCard.svelte';
  import SourcePanel from './SourcePanel.svelte';
  import { quizPool } from './quiz';
  import QuizPanel from './QuizPanel.svelte';
  import GenerationPanel from './GenerationPanel.svelte';
  import LibraryView from './LibraryView.svelte';
  import StudyView from './StudyView.svelte';
  import UploadView from './UploadView.svelte';
  import { ReviewerConflictError } from './storage';
  import { createReviewerStore } from './reviewer-store.svelte';
  import { createFeedbackController } from './feedback-controller.svelte';
  import { createGenerationRunner } from './generation-runner.svelte';
  import {
    addLearnerCard, currentCard, editCard, editChoice, excludeCard, restoreCard, makeReviewer,
    rateCard, currentRecallDraft, saveRecallDraft, recallRevision, renameReviewer, setAnswerRetention, setQuestionFlag, startRound, startScopedPractice, returnToRegularPractice, type ReviewMode, type Reviewer, type StudyCard,
  } from './study';

  type Rating = Feedback['rating'];
  const activeKey = 'reviewie-active';
  const quizViewKey = 'reviewie-quiz-view';

  const store = createReviewerStore();
  const runner = createGenerationRunner(store, signal => void refreshAi(signal), signal => {
    ai = 'unavailable';
    void refreshAi(signal, true);
  });
  let reviewers = $derived(store.reviewers);
  let activeId = $state('');
  let reviewer = $derived(reviewers.find(item => item.id === activeId));
  let nextCard = $derived(reviewer && currentCard(reviewer));
  const feedbackController = createFeedbackController(store, id => activeId === id, () => ai === 'ready',
    signal => void refreshAi(signal), signal => {
      ai = 'unavailable';
      void refreshAi(signal, true);
    });
  let feedback = $derived(feedbackController.current);
  let card = $derived(feedback ? reviewer?.cards.find(item => item.id === feedback?.card.id) : nextCard);
  let phase = $state<'learn' | 'recall' | 'self'>('learn');
  let showSource = $state(false);
  let temporaryAnswer = $state('');
  let answer = $derived(reviewer?.keepTypedAnswers === false ? temporaryAnswer : reviewer ? currentRecallDraft(reviewer) : '');
  let edit = $state<{ id: string; question: string; explanation: string; ideas: string } | null>(null);
  let editError = $state('');
  let choiceEditor = $state.raw<StudyCard | null>(null);
  let quizView = $state<'create' | 'resume' | null>(null);
  let quizInitialMode = $state<'practice' | 'exam'>('practice');
  let sourceDialog: HTMLDialogElement;
  let sourcePage = $state<number>();
  let sourceCard = $state<Pick<StudyCard, 'page' | 'evidence'>>();


  let loading = $state(true);
  let ai = $state<AiStatus | null>(null);
  let sharedAllowance = $state(false);
  let aiProbe = 0;
  let libraryError = $state('');
  let file = $state.raw<File | null>(null);
  let preparedPdf: PdfDocument | null = null;
  let pageCount = $state(0);
  let preparing = $state(false);
  let inputVersion = 0;
  let rangeMode = $state<'all' | 'range'>('all');
  let first = $state('1');
  let last = $state('1');
  let uploadError = $state('');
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
  let renameDialog: HTMLDialogElement;
  let renameId = '';
  let nameDraft = $state('');
  let nameError = $state('');
  let deleteTarget = $state.raw<Reviewer | null>(null);
  let deleting = $state(false);
  let deleteError = $state('');
  let deleteDialog: HTMLDialogElement;

  let busy = $derived(Boolean(reviewer && runner.isRunning(reviewer.id)));
  let excludedCards = $derived(reviewer?.cards.filter(item => item.excluded) ?? []);
  let eligible = $derived(reviewer?.cards.filter(item => !item.excluded).length ?? 0);

  const studyActions = {
    resetCard, selfReview, rate, submitAnswer, openEditor, submitEdit, exclude, start,
    changeDraft(value: string) {
      if (reviewer?.keepTypedAnswers === false) temporaryAnswer = value;
      else if (reviewer) store.change(reviewer.id, item => saveRecallDraft(item, value));
    },
    simplify(item: StudyCard) {
      if (reviewer) void feedbackController.simplify(reviewer, item);
    },
    override() {
      if (reviewer) feedbackController.override(reviewer.id);
    },
    saveChoice(draft: StudyCard, choice: Choice) {
      return store.change(activeId, current => editChoice(current, draft.id, draft.revision, choice));
    },
  };

  onMount(() => {
    const controller = new AbortController();
    void refreshAi(controller.signal);
    void store.load().then(items => {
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

  async function loadSavedVersion(id: string) {
    const result = await store.reload(id, () => {
      runner.abort(id);
      if (activeId === id) resetCard();
    });
    if (result === 'missing' && activeId === id) navigate();
  }

  function resetCard() {
    temporaryAnswer = '';
    feedbackController.reset();
    phase = 'learn';
    showSource = false;
    edit = null;
    editError = '';
    choiceEditor = null;
  }

  function setQuizView(view: typeof quizView, mode: 'practice' | 'exam' = 'practice') {
    quizInitialMode = mode;
    quizView = view;
    if (view) {
      feedbackController.cancelAnswer();
      feedbackController.cancelRewrite();
    }
    if (view === 'create' && ai !== 'ready') void refreshAi();
    try {
      if (view) localStorage.setItem(quizViewKey, activeId);
      else localStorage.removeItem(quizViewKey);
    } catch { /* optional navigation preference */ }
  }

  async function revealStudy() {
    if (quizView) setQuizView(null);
    await tick();
    document.getElementById('question-title')?.focus();
  }

  function revealSource(page?: number, selectedCard?: Pick<StudyCard, 'page' | 'evidence'>) {
    if (!reviewer) return;
    sourcePage = page ?? (reviewer.source.kind === 'sample' ? 1 : card?.page ?? reviewer.selection[0]);
    if (sourcePage === undefined) return;
    sourceCard = selectedCard;
    sourceDialog.showModal();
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
    store.add(item);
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
    const local = (event.submitter as HTMLButtonElement | null)?.value !== 'ai';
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
    if (local) void runner.runLocalPreparation(item, pages, pdf);
    else void runner.runGeneration(item, pages, pdf);
  }

  function start(mode: ReviewMode) {
    if (reviewer && store.change(reviewer.id, item => startRound(item, mode))) resetCard();
  }

  function changePractice(cardIds?: string[]) {
    if (!reviewer) return;
    const changed = store.change(reviewer.id, item => cardIds ? startScopedPractice(item, cardIds) : returnToRegularPractice(item));
    if (changed) {
      resetCard();
      void revealStudy();
    }
  }

  function selfReview() {
    feedbackController.resetAnswer();
    phase = 'self';
  }

  function rate(rating: Rating) {
    if (!reviewer || !nextCard || phase !== 'self') return;
    const card = nextCard;
    if (store.change(reviewer.id, item => rateCard(item, card.id, recallRevision(card), rating, undefined, answer, { method: 'self' }))) resetCard();
  }

  function submitAnswer(event: SubmitEvent) {
    event.preventDefault();
    if (reviewer && nextCard) void feedbackController.submit(reviewer.id, nextCard, answer);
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
    if (store.change(reviewer.id, item => editCard(item, id, { question, explanation, expectedIdeas }))) {
      if (id === nextCard?.id) temporaryAnswer = '';
      feedbackController.resetAnswer();
      edit = null;
    }
  }

  function exclude() {
    if (!reviewer || !edit) return;
    const reviewerId = reviewer.id;
    const cardId = edit.id;
    if (!store.change(reviewerId, item => excludeCard(item, cardId))) return;
    lastExclusion = { reviewerId, cardId };
    resetCard();
  }

  function restore(cardId: string) {
    if (!reviewer || store.hasConflict(reviewer.id)) return;
    if (store.change(reviewer.id, item => restoreCard(item, cardId)) && lastExclusion?.cardId === cardId) lastExclusion = null;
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
      await store.restore(restored, pdf);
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
    return !store.isWriting(id) && store.isPersisted(id) && !store.saveFailed(id) && !store.hasConflict(id) && !store.isRemoving(id);
  }

  async function exportBackup(event: SubmitEvent) {
    event.preventDefault();
    if (backupBusy) return;
    const id = backupId;
    const revision = store.revision(id);
    if (revision === undefined || !canExportBackup(id)) {
      backupError = 'Wait for the latest changes to save before exporting.';
      return;
    }
    backupBusy = true;
    backupError = '';
    try {
      const { reviewer: snapshot, pdf } = await store.readBackup(id, revision, includeBackupPdf);
      const backup = await createBackup(snapshot, pdf);
      if (!canExportBackup(id) || store.revision(id) !== revision) {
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
    store.change(renameId, item => renameReviewer(item, title));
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
    deleting = true;
    deleteError = '';
    try {
      await store.remove(id, () => {
        runner.abort(id);
        if (activeId === id) feedbackController.cancelAnswer();
      });
      if (activeId === id) navigate();
      deleteTarget = null;
      deleteDialog.close();
    } catch (error) {
      if (error instanceof ReviewerConflictError) {
        deleteError = 'This reviewer changed in another tab. Load the saved version before deleting it.';
      } else {
        deleteError = 'Browser storage could not delete this reviewer. The saved reviewer is still available.';
      }
    } finally {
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
    <LibraryView {libraryError} {reviewers} {trySample} {selectFile} {navigate} {openRename} {confirmDelete}
      restoreBackup={() => { restoreError = ''; restoreDialog.showModal(); }}
      isWriting={store.isWriting} hasConflict={store.hasConflict} saveFailed={store.saveFailed}>
      <UploadView {file} {pageCount} {preparing} {uploadError} {ai} {sharedAllowance}
        bind:rangeMode bind:first bind:last {cancelUpload} {submitUpload} />
    </LibraryView>
  {:else}
    <div class="review-heading">
      <div>
        <p class="eyebrow">{reviewer.source.kind === 'sample' ? 'Sample reviewer' : 'PDF reviewer'}</p>
        <h1>{reviewer.title}</h1>
        <p class="muted">{eligible} {eligible === 1 ? 'card' : 'cards'}{reviewer.source.kind === 'pdf' ? ` · ${reviewer.selection.length} selected pages` : ''}</p>
      </div>
      <div class="actions reviewer-actions" id="reviewer-manage" tabindex="-1">
        <button class="button quiet compact" type="button" disabled={!canExportBackup(reviewer.id)} onclick={() => reviewer && openBackup(reviewer)}>Export backup</button>
        <button class="button quiet compact" type="button" aria-label={`Rename ${reviewer.title}`} onclick={() => reviewer && openRename(reviewer)}>Rename</button>
        <button class="button quiet compact" type="button" aria-label={`Delete ${reviewer.title}`} onclick={() => reviewer && confirmDelete(reviewer)}>Delete</button>
      </div>
    </div>

    {#if store.isWriting(reviewer.id)}
      <p class="small muted save-status" role="status">Saving to this device…</p>
    {:else if store.hasConflict(reviewer.id)}
      <div class="notice error" role="alert">
        This reviewer changed in another tab. Changes from this tab are only available here. Loading the saved version discards those changes.
        {#if store.reloadFailed(reviewer.id)} The saved version could not be loaded. Try again. {/if}
        <button class="button quiet compact" type="button" onclick={() => reviewer && loadSavedVersion(reviewer.id)}>Load saved version</button>
      </div>
    {:else if store.saveFailed(reviewer.id)}
      <div class="notice error" role="alert">
        {store.isPersisted(reviewer.id) ? 'Earlier progress was saved. Your latest changes are only available in this open session.' : 'This reviewer could not be saved. It is still available in this open session.'}
        <button class="button quiet compact" type="button" onclick={() => reviewer && store.save(reviewer)}>Retry saving</button>
      </div>
    {:else}
      <p class="small muted save-status" role="status">
        {#if store.isPersisted(reviewer.id) && (!quizView || reviewer.quiz)}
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
        <button class="button secondary compact" type="button" disabled={store.hasConflict(reviewer.id)}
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
              <button class="button secondary compact" type="button" disabled={store.hasConflict(reviewer.id)}
                aria-label={'Restore ' + excluded.question} onclick={() => restore(excluded.id)}>Restore</button>
            </li>
          {/each}
        </ul>
      </details>
    {/if}

    {#if !quizView}
    <ReviewerOverview {reviewer} {busy} offline={ai === 'unavailable' || ai === 'paused'}
      learn={() => { if (!nextCard) start('quick'); void revealStudy(); }}
      practice={() => { if (reviewer && quizPool(reviewer).length) setQuizView('create');
        else { if (!nextCard) start('quick'); void revealStudy(); } }}
      exam={() => setQuizView(reviewer?.quiz?.status === 'active' ? 'resume' : 'create', 'exam')}
      viewSource={() => revealSource()} manage={() => document.getElementById('reviewer-manage')?.focus()} />
    {/if}

    <GenerationPanel {reviewer} {busy} {sourceOmitted} {ai} conflict={store.hasConflict(reviewer.id)}
      stopped={runner.isStopped(reviewer.id)} processing={runner.processing(reviewer.id)}
      viewPage={page => revealSource(page)} stop={() => reviewer && runner.stopPreparation(reviewer.id)}
      prepare={pages => reviewer && runner.runLocalPreparation(reviewer, pages)}
      generate={pages => reviewer && runner.runGeneration(reviewer, pages)} />

    {#if quizView}
      <QuizPanel {reviewer} busy={busy || runner.isConverting(reviewer.id)} canGenerate={!sourceOmitted && ai === 'ready' && !store.hasConflict(reviewer.id)}
        generate={() => reviewer && runner.generateMoreQuestions(reviewer.id)} create={quizView === 'create'} initialMode={quizInitialMode} close={() => setQuizView(null)}
        update={apply => store.change(activeId, apply)} />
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

    {#if !quizView}
      <StudyView {reviewer} {card} {feedback} {ai} {answer} {eligible} bind:phase bind:showSource bind:edit bind:choiceEditor {editError}
        answerError={feedbackController.answerError} answering={feedbackController.answering}
        rewriting={feedbackController.rewriting} rewriteNotice={feedbackController.rewriteNotice} actions={studyActions} />
      {#key reviewer.id}
        <AddSourceCard {reviewer} save={card => store.change(reviewer!.id, item => addLearnerCard(item, card))} />
        <CardBrowser {reviewer} sourceAvailable={!sourceOmitted} conflicted={store.hasConflict(reviewer.id)}
          viewSource={card => revealSource(card.page, card)} practice={changePractice} returnToRegular={() => changePractice()}
          setFlag={(id, flag) => store.change(activeId, item => setQuestionFlag(item, id, flag))} />
      {/key}
      <StudyProgress {reviewer} sourceAvailable={!sourceOmitted} conflicted={store.hasConflict(reviewer.id)}
        viewSource={card => revealSource(card.page, card)}
        retention={keep => {
          temporaryAnswer = '';
          store.change(activeId, item => setAnswerRetention(item, keep));
        }} />
    {/if}
  {/if}
</main>

<dialog bind:this={sourceDialog} aria-label="Reviewer source" onclose={() => { sourcePage = undefined; sourceCard = undefined; }}>
  {#if reviewer && sourcePage !== undefined}
    <SourcePanel reviewerId={reviewer.id} source={reviewer.source} card={sourceCard ?? { page: sourcePage }}
      expanded close={() => sourceDialog.close()} />
  {/if}
</dialog>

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
  <p>The download includes saved study progress and any typed answers kept by this reviewer’s settings. It is unencrypted, so store it somewhere private.</p>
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
