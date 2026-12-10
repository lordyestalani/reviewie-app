<script lang="ts">
  import { quizPool } from './quiz';
  import { latestRecallAttempts, type Reviewer } from './study';

  let { reviewer, busy, offline, learn, practice, exam, viewSource, manage }: {
    reviewer: Reviewer; busy: boolean; offline: boolean; learn: () => void; practice: () => void;
    exam: () => void; viewSource: () => void; manage: () => void;
  } = $props();
  let eligible = $derived(reviewer.cards.filter(card => !card.excluded));
  let latest = $derived(latestRecallAttempts(eligible, reviewer.history));
  let understood = $derived(eligible.filter(card => latest.get(card.id)?.rating === 'understood').length);
  let unseen = $derived(eligible.filter(card => !latest.has(card.id)).length);
  let needsPractice = $derived(eligible.length - understood - unseen);
  let ready = $derived(quizPool(reviewer).length);
</script>

<details class="surface round-summary">
  <summary>Reviewer overview</summary>
  <section aria-label="Reviewer overview">
    <p>{eligible.length} available · {unseen} unseen · {needsPractice} needs practice · {understood} previously understood · {ready} quiz-ready</p>
    {#if !eligible.length}
      <p>{busy ? 'Cards will be available as pages finish.' : 'There are no study cards yet. Check the page outcomes or open the source.'}</p>
    {:else if offline}
      <p>Saved cards and quizzes are available offline.</p>
    {/if}
    <div class="actions">
      {#if eligible.length}
        <button class="button primary compact" type="button" onclick={learn}>{reviewer.round?.queue.length ? 'Continue review' : 'Learn saved cards'}</button>
        <button class="button secondary compact" type="button" onclick={practice}>Practice options</button>
      {/if}
      {#if reviewer.quiz?.status === 'active'}
        <button class="button secondary compact" type="button" onclick={exam}>Continue saved quiz</button>
      {:else if ready}
        <button class="button secondary compact" type="button" onclick={exam}>Set up mock exam</button>
      {/if}
      {#if reviewer.source.kind === 'sample' || (!reviewer.source.attachmentOmitted && reviewer.selection.length)}
        <button class="button secondary compact" type="button" onclick={viewSource}>View source</button>
      {/if}
      <button class="button quiet compact" type="button" onclick={manage}>Manage reviewer</button>
    </div>
  </section>
</details>
