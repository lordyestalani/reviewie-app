<script lang="ts">
  import { onMount } from 'svelte';
  import { limits, type Choice } from '../src/contracts.ts';
  import type { AiStatus, Feedback } from './api';
  import { baseCardEdited, reviewDue, type Rating, type Reviewer, type ReviewMode, type StudyCard } from './study';
  import ChoiceEditor from './ChoiceEditor.svelte';
  import SourcePanel from './SourcePanel.svelte';

  const ratings: { value: Rating; label: string }[] = [
    { value: 'missed', label: 'Missed it' }, { value: 'partial', label: 'Almost' }, { value: 'understood', label: 'Got it' },
  ];

  let { reviewer, card, feedback, ai, answer, answerError, answering, rewriting, rewriteNotice, eligible,
    phase = $bindable(), showSource = $bindable(), edit = $bindable(), choiceEditor = $bindable(), editError, actions }: {
    reviewer: Reviewer; card?: StudyCard; feedback: { card: StudyCard; result: Feedback } | null; ai: AiStatus | null;
    answer: string; answerError: string; answering: boolean; rewriting: boolean; rewriteNotice: string; eligible: number;
    phase: 'learn' | 'recall' | 'self'; showSource: boolean;
    edit: { id: string; question: string; explanation: string; ideas: string } | null;
    choiceEditor: StudyCard | null; editError: string;
    actions: {
      resetCard: () => void; simplify: (card: StudyCard) => void; selfReview: () => void; rate: (rating: Rating) => void;
      submitAnswer: (event: SubmitEvent) => void; changeDraft: (answer: string) => void; openEditor: () => void;
      override: () => void; saveChoice: (draft: StudyCard, choice: Choice) => boolean;
      submitEdit: (event: SubmitEvent) => void; exclude: () => void; start: (mode: ReviewMode) => void;
    };
  } = $props();

  let now = $state(Date.now());
  let due = $derived(card ? undefined : reviewDue(reviewer, now));
  onMount(() => {
    const syncClock = () => { now = Date.now(); };
    const interval = window.setInterval(syncClock, 15_000);
    window.addEventListener('focus', syncClock);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', syncClock); };
  });
</script>

{#if card}
  <div class="study-layout">
    <section class="surface study-card" aria-labelledby="question-title">
      <div class="section-top card-meta">
        <span class="eyebrow">{feedback ? 'Feedback' : phase === 'learn' ? 'Understand' : phase === 'self' ? 'Self-review' : 'Recall'}</span>
        {#if reviewer.round}<span class="progress-text">{reviewer.round.completed} of {reviewer.round.total} attempts</span>{/if}
      </div>
      {#if reviewer.round}<progress max={Math.max(1, reviewer.round.total)} value={reviewer.round.completed} aria-label="Round progress"></progress>{/if}
      {#if card.provenance === 'learner'}<p class="small muted">Learner-authored</p>{/if}
      <h2 id="question-title" tabindex="-1">{card.question}</h2>
      {#if feedback}
        <div class="feedback" role="status">
          <strong>{ratings.find(item => item.value === feedback?.result.rating)?.label}</strong>
          {#if feedback.result.gotRight}<p>{feedback.result.gotRight}</p>{/if}
          {#if feedback.result.correction}<p>{feedback.result.correction}</p>{/if}
        </div>
        <button class="button primary" type="button" onclick={actions.resetCard}>Next card</button>
      {:else if phase === 'learn'}
        <p class="explanation">{card.explanation}</p>
        {#if card.simplifiedExplanation}
          <p><strong>Simpler explanation</strong> {card.simplifiedExplanation}</p>
        {:else if card.provenance === 'local-template' && card.evidence.kind === 'text' && !card.evidence.header && !baseCardEdited(card) && ai === 'ready'}
          <p class="muted small" id="rewrite-disclosure">This sends the definition, question and evidence to Cloudflare.</p>
          <button class="button quiet compact" type="button" aria-describedby="rewrite-disclosure" disabled={Boolean(rewriting)}
            onclick={() => card && actions.simplify(card)}>Explain more simply</button>
          {#if rewriting}<p role="status" class="muted small">Checking a simpler explanation…</p>{/if}
        {/if}
        {#if rewriteNotice}<p role="status" class="muted small">{rewriteNotice}</p>{/if}
        <div class="actions">
          <button class="button primary" type="button" onclick={() => { phase = 'recall'; }}>Recall</button>
          <button class="button secondary" type="button" onclick={actions.selfReview}>Self-review</button>
        </div>
      {:else if phase === 'self'}
        <p class="eyebrow answer-label">Expected ideas</p>
        <ul class="idea-list">{#each card.expectedIdeas as idea}<li>{idea}</li>{/each}</ul>
        <div class="actions ratings">
          {#each ratings as rating}
            <button class="button secondary" type="button" onclick={() => actions.rate(rating.value)}>{rating.label}</button>
          {/each}
        </div>
      {:else}
        {#if card.evidence.kind !== 'text'}
          {#if reviewer.source.kind === 'sample' && !baseCardEdited(card)}
            <p class="small muted">The figure and its description leave one stage blank. Open source to reveal the full diagram.</p>
          {:else}
            <p class="small muted">This question depends on a figure. An equivalent description that keeps the answer hidden is unavailable. Choose Self-review to study the expected ideas.</p>
          {/if}
        {/if}
        <form onsubmit={actions.submitAnswer}>
          <label class="field">Answer <textarea value={answer} oninput={event => actions.changeDraft(event.currentTarget.value)} readonly={Boolean(answering)} rows="4" maxlength={limits.answer} placeholder="Explain it in your own words…"></textarea></label>
          {#if answerError}<p class="notice error" role="alert">{answerError}</p>{/if}
          {#if ai === 'paused'}<p class="muted small">The demo’s AI allowance is paused. You can use Self-review.</p>
          {:else if ai === 'unavailable'}<p class="muted small">AI feedback is unavailable. Self-review works offline.</p>{/if}
          <p class="muted small">{reviewer.keepTypedAnswers === false ? 'Typed answers stay in this tab until you leave the card.' : 'Typed answers are saved in this browser.'} Get feedback sends this answer and the card’s rubric and evidence to Cloudflare.</p>
          <div class="actions">
            <button class="button primary" type="submit" disabled={Boolean(answering) || !answer.trim() || ai === 'paused' || ai === 'unavailable'}>Get feedback</button>
            <button class="button secondary" type="button" onclick={actions.selfReview}>Self-review</button>
          </div>
          {#if answering}<p role="status" class="muted small">Getting feedback…</p>{/if}
        </form>
      {/if}
      <div class="card-footer">
        <span class="muted small">Page {card.page}</span>
        {#if !showSource}<button class="button quiet compact" type="button" onclick={() => { showSource = true; }}>Open source</button>{/if}
      </div>
    </section>
    <SourcePanel reviewerId={reviewer.id} source={reviewer.source} {card} expanded={showSource}
      maskSample={phase === 'recall' && !feedback && !showSource && card.evidence.kind === 'arrow' && !baseCardEdited(card)}
      close={() => { showSource = false; edit = null; choiceEditor = null; }}
      edit={() => { choiceEditor = null; actions.openEditor(); }}
      editChoices={card.evidence.kind === 'text' ? () => { edit = null; choiceEditor = card ?? null; } : undefined}
      editedEvidence={baseCardEdited(card)} mark={actions.override} canMark={Boolean(feedback && feedback.result.rating !== 'understood')} />
  </div>

  {#if choiceEditor && card.id === choiceEditor.id}
    {@const draft = choiceEditor}
    {#key draft}
      <ChoiceEditor card={draft} close={() => choiceEditor = null}
        save={choice => actions.saveChoice(draft, choice)} />
    {/key}
  {/if}

  {#if edit}
    <section class="surface editor" aria-labelledby="edit-title">
      <div class="section-top"><h2 id="edit-title">Correct this card</h2><button class="button quiet compact" type="button" onclick={() => { edit = null; }}>Cancel edit</button></div>
      <form onsubmit={actions.submitEdit}>
        <label class="field">Question <input bind:value={edit.question} maxlength="500" /></label>
        <label class="field">Explanation <textarea bind:value={edit.explanation} maxlength="1500" rows="3"></textarea></label>
        <label class="field">Expected ideas <textarea bind:value={edit.ideas} rows="4" aria-describedby="ideas-help"></textarea></label>
        <p id="ideas-help" class="small muted">One idea per line. The citation stays on its original page.</p>
        {#if editError}<p class="notice error" role="alert">{editError}</p>{/if}
        <div class="actions"><button class="button primary" type="submit">Save changes</button><button class="button secondary" type="button" onclick={actions.exclude}>Exclude card</button></div>
      </form>
    </section>
  {/if}
{:else}
  <section class="surface round-summary" aria-label="Practice options">
    {#if reviewer.round}
      <p class="eyebrow">Practice</p><h2>Round complete</h2>
      <p class="muted">{reviewer.round.completed} {reviewer.round.completed === 1 ? 'attempt' : 'attempts'} this round.</p>
    {:else}
      <p class="eyebrow">Practice</p><h2>{eligible ? 'Ready to review' : 'No cards to review yet'}</h2>
      {#if eligible}<p class="muted">Quick review prioritizes difficult cards and brings back some familiar ones.</p>{/if}
    {/if}
    {#if eligible}
      {#if due}<p class="small muted">{due.due} due · {due.unseen} unseen</p>{/if}
      <div class="actions">
        {#if reviewer.round?.retry.length}<button type="button" class="button primary" onclick={() => actions.start('retry')}>Retry missed cards</button>{/if}
        <button type="button" class="button secondary" disabled={!due?.queue.length} onclick={() => actions.start('due')}>Review due cards</button>
        <button type="button" class="button primary" onclick={() => actions.start('quick')}>Start review</button>
        <button type="button" class="button secondary" onclick={() => actions.start('all')}>Practice all</button>
      </div>
    {/if}
  </section>
{/if}
