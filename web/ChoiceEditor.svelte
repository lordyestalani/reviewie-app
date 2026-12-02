<script lang="ts">
  import { untrack } from 'svelte';
  import { readChoice, type Choice } from '../src/contracts.ts';
  import { currentChoice, type StudyCard } from './study';

  let { card, close, save }: { card: StudyCard; close: () => void; save: (choice: Choice) => boolean } = $props();
  const initial = untrack(() => currentChoice(card));
  let stem = $state(untrack(() => initial?.stem ?? card.question));
  let labels = $state(Array.from({ length: 4 }, (_, index) => initial?.options[index]?.label ?? ''));
  let correct = $state(initial?.options.findIndex(option => option.id === initial.correctId) ?? -1);
  let error = $state('');

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const ids = labels.map((_, index) => String(index + 1));
    const options = labels.flatMap((label, index) => (index === 3 && !label.trim()) ? [] : [{ id: ids[index], label }]);
    const choice = readChoice({ stem, options, correctId: ids[correct] });
    if (!choice) {
      error = 'Enter a question and three or four distinct options, then mark one nonempty option correct.';
      return;
    }
    if (save(choice)) close();
    else error = 'This study card changed. Reopen Edit choices to use the current card.';
  }
</script>

<section class="surface editor" aria-labelledby="choice-edit-title">
  <div class="section-top">
    <h2 id="choice-edit-title">Edit choices</h2>
    <button class="button quiet compact" type="button" onclick={close}>Cancel choice editing</button>
  </div>
  <p class="small muted">Check the answer and each alternative against page {card.page}. Include any context the learner needs in the question itself. The source page appears after grading.</p>
  <form onsubmit={submit}>
    <label class="field">Quiz question <input bind:value={stem} maxlength="500" /></label>
    <fieldset class="quiz-fieldset">
      <legend>Options and correct answer</legend>
      {#each labels as _, index (index)}
        <div class="choice-editor-option">
          <label class="field">Option {index + 1}{index === 3 ? ' (optional)' : ''}<input bind:value={labels[index]} maxlength="200" /></label>
          <label><input type="radio" bind:group={correct} value={index} /> Option {index + 1} is correct</label>
        </div>
      {/each}
    </fieldset>
    {#if error}<p class="notice error" role="alert">{error}</p>{/if}
    <button class="button primary" type="submit">Save choices</button>
  </form>
</section>
