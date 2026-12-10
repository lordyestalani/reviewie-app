<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { limits } from '../src/contracts';
  import SourcePanel from './SourcePanel.svelte';
  import { checkPractice, currentQuizItem, emptyQuizReason, moveQuiz, quizMissingStimulus, quizPool, quizScore, retryableItems, selectOption, startQuiz, submitExam, type QuizItem, type QuizMode } from './quiz';
  import { cardsForChoiceGeneration, type Reviewer } from './study';

  let { reviewer, busy, canGenerate, generate, create, initialMode = 'practice', close, update }: {
    reviewer: Reviewer; busy: boolean; canGenerate: boolean; generate: () => void; create: boolean; initialMode?: QuizMode; close: () => void;
    update: (apply: (current: Reviewer) => Reviewer) => boolean;
  } = $props();

  const figure = new URL('./butterfly-question.svg', import.meta.url).href;
  const figureAlt = 'Four circles form a clockwise loop: Egg at upper left, Caterpillar at upper right, Chrysalis at lower right, and an unlabeled circle at lower left. Each circle points to the next.';
  const maxDefault = 10;
  let setup = $state(untrack(() => create || !reviewer.quiz));
  let mode = $state<QuizMode>(untrack(() => initialMode));
  let length = $state<number | undefined | null>(null);
  let error = $state('');
  let showSource = $state(false);
  let resultIndex = $state<number | null>(null);
  let resultStem = $state<HTMLElement>();
  let focusTarget = $state<HTMLElement>();
  let dialog: HTMLDialogElement;
  let confirmation = $state.raw<{ action: 'replace'; id: string; mode: QuizMode; length: number }
    | { action: 'submit'; id: string; cardId: string }
    | { action: 'retry'; id: string } | null>(null);

  let pool = $derived(quizPool(reviewer).length);
  let demandDriven = $derived(reviewer.localPages !== undefined);
  let requestedLength = $derived(length === null ? Math.min(maxDefault, pool || (demandDriven ? 1 : 0)) : length);
  let short = $derived(demandDriven && (requestedLength ?? 0) > pool);
  let emptyReason = $derived(emptyQuizReason(reviewer));
  let more = $derived(reviewer.source.kind === 'pdf' ? Math.min(limits.choiceFallbackCards, cardsForChoiceGeneration(reviewer, true).length) : 0);
  let total = $derived(reviewer.cards.filter(card => !card.excluded).length);
  let quiz = $derived(reviewer.quiz);
  let missingStimulus = $derived(quizMissingStimulus(quiz));
  let finished = $derived(quiz?.status === 'finished');
  let results = $derived(finished ? quiz!.items.map((question, index) => ({ index, verdict: verdict(question) })) : []);
  let missedResults = $derived(results.filter(result => result.verdict !== 'Correct'));
  let correctResults = $derived(results.filter(result => result.verdict === 'Correct'));
  let reviewedIndex = $derived(resultIndex !== null && resultIndex < results.length ? resultIndex : (missedResults[0]?.index ?? 0));
  let item = $derived(quiz?.items[finished ? reviewedIndex : quiz.cursor] ?? quiz?.items[0]);
  let answer = $derived(item && quiz?.answers[item.cardId]);
  let reveal = $derived(finished || (quiz?.mode === 'practice' && Boolean(answer?.checked)));
  let blanks = $derived(quiz ? quiz.items.length - Object.keys(quiz.answers).length : 0);
  let retryCount = $derived(retryableItems(reviewer).length);

  function verdict(question: QuizItem) {
    const selected = quiz?.answers[question.cardId]?.optionId;
    return !selected ? 'Unanswered' : selected === question.correctId ? 'Correct' : 'Incorrect';
  }

  function focusQuestion() {
    showSource = false;
    error = '';
    void tick().then(() => focusTarget?.focus());
  }

  function reviewResult(index: number) {
    resultIndex = index;
    showSource = false;
    void tick().then(() => resultStem?.focus());
  }

  function openSetup() {
    mode = 'practice';
    length = null;
    setup = true;
    focusQuestion();
  }

  function begin(newMode: QuizMode, count: number, replaceId?: string, retryId?: string) {
    if (update(current => startQuiz(current, newMode, count, { replaceId, retryId }))) {
      setup = false;
      resultIndex = null;
      focusQuestion();
    }
  }

  function start(event: SubmitEvent) {
    event.preventDefault();
    const requested = requestedLength;
    if (requested === undefined || !Number.isSafeInteger(requested) || requested < 1 || (!demandDriven && requested > pool)) {
      error = demandDriven ? 'Enter a positive whole number of questions.' : `Enter a whole number from 1 to ${pool}.`;
      return;
    }
    const count = Math.min(requested, pool);
    if (!count) return;
    if (quiz?.status === 'active') {
      confirmation = { action: 'replace', id: quiz.id, mode, length: count };
      dialog.showModal();
    } else begin(mode, count, quiz?.id);
  }

  function select(id: string | null) {
    if (!quiz || !item) return;
    const { id: quizId } = quiz;
    const { cardId } = item;
    if (update(current => selectOption(current, quizId, cardId, id))) error = '';
  }

  function check() {
    if (!quiz || !item) return;
    if (!answer) {
      error = 'Choose an answer before checking.';
      return;
    }
    const { id } = quiz;
    const { cardId } = item;
    if (update(current => checkPractice(current, id, cardId))) focusQuestion();
  }

  function move(direction: -1 | 1) {
    if (!quiz || !item) return;
    const { id } = quiz;
    const { cardId } = item;
    if (update(current => moveQuiz(current, id, cardId, direction))) focusQuestion();
  }

  function confirm(action: 'submit' | 'retry') {
    if (!quiz || !item) return;
    confirmation = action === 'submit' ? { action, id: quiz.id, cardId: item.cardId } : { action, id: quiz.id };
    dialog.showModal();
  }

  function finishConfirmation() {
    const request = confirmation;
    dialog.close();
    if (!request) return;
    if (request.action === 'replace') begin(request.mode, request.length, request.id);
    else if (request.action === 'retry') begin('practice', retryCount, undefined, request.id);
    else if (update(current => submitExam(current, request.id, request.cardId))) focusQuestion();
  }
</script>

<div class="actions quiz-toolbar">
  <button class="button secondary compact" type="button" onclick={close}>Return to study</button>
  {#if !setup && !missingStimulus && quiz?.status === 'active'}
    <button class="button quiet compact" type="button" onclick={openSetup}>Create another quiz</button>
  {/if}
</div>

{#if setup || missingStimulus || !quiz || !item}
  <section class="surface quiz-section" aria-labelledby="quiz-setup-title">
    <h2 id="quiz-setup-title" tabindex="-1" bind:this={focusTarget}>Create quiz</h2>
    {#if missingStimulus}<p role="status">The saved quiz includes a diagram that cannot be shown before grading. Create a new quiz to continue.</p>{/if}
    <p>{pool} quiz {pool === 1 ? 'question' : 'questions'} available from {total} study {total === 1 ? 'card' : 'cards'}.</p>
    {#if pool || demandDriven}
      <form onsubmit={start} novalidate>
        <fieldset class="quiz-fieldset">
          <legend>Quiz mode</legend>
          <label><input type="radio" bind:group={mode} value="practice" /> Smart practice</label>
          <label><input type="radio" bind:group={mode} value="exam" /> Mock exam</label>
        </fieldset>
        <p class="small muted">{mode === 'practice'
          ? 'Revisit difficult ideas and check each answer as you go.'
          : 'Each eligible question has an equal chance of selection. Answers are revealed after submission.'}</p>
        <label class="field quiz-length">Number of questions <input type="number" min="1" max={demandDriven ? undefined : pool}
          bind:value={() => requestedLength, value => { length = value; error = ''; }} /></label>
        {#if short && pool}<p>{pool} {pool === 1 ? 'question' : 'questions'} ready now.</p>{/if}
        {#if error}<p role="alert" class="notice error">{error}</p>{/if}
        {#if pool}<button class="button primary" type="submit">{short ? `Start with ${pool}` : 'Start quiz'}</button>{/if}
      </form>
    {/if}
    {#if !pool}
      {#if busy}<p role="status">Still checking for quiz questions…</p>
      {:else if emptyReason}<p role="status">{emptyReason}</p>{/if}
      <p class="muted">You can continue ordinary review. To add a question, open a text card’s source and choose Edit choices.</p>
    {/if}
    {#if pool && reviewer.quizFallback?.manual}
      {#if busy}<p role="status">Still checking for quiz questions…</p>
      {:else if reviewer.quizFallback.state === 'complete' && !reviewer.quizFallback.choices?.accepted}
        <p role="status">This attempt added no quiz questions.</p>
      {:else if reviewer.quizFallback.state !== 'complete'}
        <p role="status">{reviewer.quizFallback.failureReason ?? 'Quiz question generation was interrupted. You can try again.'}</p>
      {/if}
    {/if}
    {#if more && (!demandDriven || short)}
      <p class="small muted">Generate questions from up to {more} saved text {more === 1 ? 'card' : 'cards'}. Cloudflare Workers AI receives their questions, expected ideas, and text from their cited pages.</p>
      <button class="button secondary compact" type="button" disabled={busy || !canGenerate} onclick={generate}>Generate more questions</button>
    {/if}
    {#if quiz && !missingStimulus}
      <button class="button quiet" type="button" onclick={() => { setup = false; focusQuestion(); }}>
        {finished ? 'View quiz results' : 'Resume quiz'}
      </button>
    {/if}
  </section>
{:else}
  {#if finished}
    {@const score = quizScore(quiz)}
    <section class="surface quiz-section" aria-labelledby="quiz-score">
      <p class="eyebrow">{quiz.mode === 'practice' ? 'Practice results' : 'Mock exam results'}</p>
      <h2 id="quiz-score" tabindex="-1" bind:this={focusTarget}>{score.correct} / {score.total} correct</h2>
      <p role="status">{score.total - score.correct} missed{quiz.mode === 'exam' ? `, including ${blanks} unanswered` : ''}.</p>
      <div class="actions">
        {#if retryCount}<button class="button primary" type="button" onclick={() => confirm('retry')}>Retry missed</button>{/if}
        <button class="button secondary" type="button" onclick={openSetup}>Create quiz</button>
      </div>
      {#if retryCount < score.total - score.correct}<p class="small muted">{retryCount} missed {retryCount === 1 ? 'question is' : 'questions are'} still eligible after card changes.</p>{/if}
      {#snippet resultLinks(group: typeof results, label: string)}
        {#if group.length}
          <div class="quiz-result-group" role="group" aria-label={label}>
            <p class="small"><strong>{label}</strong></p>
            <div class="actions">
              {#each group as result (result.index)}
                <button class="button secondary compact" type="button" aria-pressed={reviewedIndex === result.index}
                  onclick={() => reviewResult(result.index)}>{`Question ${result.index + 1}: ${result.verdict}`}</button>
              {/each}
            </div>
          </div>
        {/if}
      {/snippet}
      {@render resultLinks(missedResults, 'Missed and unanswered questions')}
      {@render resultLinks(correctResults, 'Correct answers')}
    </section>
  {/if}

  <div class="study-layout">
    <section class="surface study-card quiz-card" aria-labelledby="quiz-stem">
      {#if !finished}
        <p class="eyebrow">{quiz.mode === 'practice' ? 'Smart practice' : 'Mock exam'}</p>
        <div class="quiz-meta muted small">
          <p>Question {quiz.cursor + 1} of {quiz.items.length}</p>
          {#if quiz.mode === 'exam'}<p role="status">{quiz.items.length - blanks} of {quiz.items.length} answered</p>{/if}
        </div>
      {/if}
      {#if finished}
        <p class="eyebrow">Question {reviewedIndex + 1} of {quiz.items.length}</p>
        <h2 id="quiz-stem" data-testid="quiz-stem" tabindex="-1" bind:this={resultStem}>{item.stem}</h2>
      {:else}
        <h2 id="quiz-stem" data-testid="quiz-stem" tabindex="-1" bind:this={focusTarget}>{item.stem}</h2>
      {/if}
      {#if item.authored}<p class="small muted">Choices authored on this device</p>{/if}
      {#if item.figure}<img class="quiz-figure" src={figure} alt={figureAlt} />{/if}

      <fieldset class="quiz-fieldset">
        <legend>Answer choices</legend>
        <div class="quiz-answer-options">
          {#each item.options as option (option.id)}
            {#if reveal}
              {@const correct = option.id === item.correctId}
              {@const incorrect = !correct && option.id === answer?.optionId}
              <div class="quiz-option graded" class:correct class:incorrect>
                <span>{option.label}
                  {#if correct}<strong class="quiz-option-verdict">Correct</strong>
                  {:else if incorrect}<strong class="quiz-option-verdict">Incorrect</strong>{/if}
                </span>
              </div>
            {:else}
              <label class="quiz-option"><input type="radio" name="quiz-answer" checked={answer?.optionId === option.id}
                onchange={() => select(option.id)} /> <span>{option.label}</span></label>
            {/if}
          {/each}
        </div>
      </fieldset>

      {#if error}<p role="alert" class="notice error">{error}</p>{/if}
      {#if !finished}
        <div class="actions quiz-controls">
          {#if quiz.mode === 'practice'}
            {#if reveal}
              <button class="button primary" type="button" onclick={() => move(1)}>{quiz.cursor + 1 === quiz.items.length ? 'Finish practice' : 'Next question'}</button>
            {:else}<button class="button primary" type="button" onclick={check}>Check answer</button>{/if}
          {:else}
            <button class="button secondary compact" type="button" disabled={quiz.cursor === 0} onclick={() => move(-1)}>Previous question</button>
            <button class="button secondary compact" type="button" disabled={quiz.cursor + 1 >= quiz.items.length} onclick={() => move(1)}>Next question</button>
            <button class="button quiet compact" type="button" disabled={!answer} onclick={() => select(null)}>Clear answer</button>
            <button class="button primary" type="button" onclick={() => confirm('submit')}>Submit exam</button>
          {/if}
        </div>
      {/if}
      {#if reveal}
        <div class="feedback quiz-feedback" role="status">
          <span class="visually-hidden">{verdict(item)}.</span>
          <p>Your answer: {item.options.find(option => option.id === answer?.optionId)?.label ?? 'Unanswered'}</p>
          <p>Correct answer: {item.options.find(option => option.id === item?.correctId)?.label}</p>
          {#if !item.authored}
            {#if reviewer.source.kind === 'pdf' && item.evidence.kind === 'text'}
              {#if item.evidence.header}<p class="small">Column headings · {item.evidence.header}</p>{/if}
              <blockquote>{item.evidence.quote}</blockquote>
            {:else}
              <p>{item.explanation}</p>
            {/if}
          {/if}
        </div>
        {#if !currentQuizItem(reviewer, item)}<p class="small muted">This question uses the saved snapshot. The study card has since changed.</p>{/if}
        <div class="card-footer">
          <span class="small muted">Page {item.page}</span>
          {#if !showSource}<button class="button quiet compact" type="button" onclick={() => showSource = true}>Open source</button>{/if}
        </div>
      {/if}
    </section>
    {#if reveal && showSource}
      <SourcePanel reviewerId={reviewer.id} source={reviewer.source} card={item} expanded showTextQuote={!item.authored}
        close={() => showSource = false} editedEvidence={item.editedEvidence} />
    {/if}
  </div>
{/if}

<dialog bind:this={dialog} aria-labelledby="quiz-confirm-title">
  <h2 id="quiz-confirm-title">{confirmation?.action === 'submit' ? 'Submit exam' : confirmation?.action === 'retry' ? 'Retry missed questions' : 'Replace unfinished quiz?'}</h2>
  {#if confirmation?.action === 'submit'}
    <p>You have {blanks} unanswered {blanks === 1 ? 'question' : 'questions'}. Submission ends the exam and counts blanks as incorrect.</p>
  {:else if confirmation?.action === 'retry'}
    <p>Start a new practice quiz with {retryCount} eligible missed {retryCount === 1 ? 'question' : 'questions'}. The new quiz replaces the displayed result.</p>
  {:else}
    <p>Starting a new quiz replaces the unfinished quiz and its selections.</p>
  {/if}
  <div class="actions">
    <button type="button" class="button secondary" onclick={() => dialog.close()}>Cancel</button>
    <button type="button" class="button primary" onclick={finishConfirmation}>
      {confirmation?.action === 'submit' ? 'Confirm submission' : confirmation?.action === 'retry' ? 'Start retry' : 'Replace quiz'}
    </button>
  </div>
</dialog>
