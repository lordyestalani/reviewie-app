<script lang="ts">
  import { currentQuizItem } from './quiz';
  import { currentRecallResults, type Attempt, type Reviewer, type StudyCard } from './study';

  let { reviewer, sourceAvailable, conflicted, viewSource, retention }: {
    reviewer: Reviewer;
    sourceAvailable: boolean;
    conflicted: boolean;
    viewSource: (card: Pick<StudyCard, 'page' | 'evidence'>) => void;
    retention: (keep: boolean) => void;
  } = $props();

  let open = $state(false);
  const ratingLabels = { understood: 'Got it', partial: 'Almost', missed: 'Missed it' };
  const methodLabels = { self: 'Self-rating', ai: 'AI judgment', override: 'Learner override' };
  function label(attempt: Attempt) {
    return ratingLabels[attempt.rating] + ' · ' + (attempt.method ? methodLabels[attempt.method] : 'Earlier rating');
  }

  let cards = $derived(reviewer.cards.filter(card => !card.excluded));
  let results = $derived(currentRecallResults(cards, reviewer.history));
  let recall = $derived(cards.map(card => {
    const attempts = results.get(card.id) ?? [];
    return { card, latest: attempts.at(-1), issue: attempts.findLast(attempt => attempt.rating !== 'understood') };
  }));
  let understood = $derived(recall.filter(({ latest }) => latest?.rating === 'understood').length);
  let needsPractice = $derived(recall.filter(({ latest }) => latest && latest.rating !== 'understood').length);
  let latestQuiz = $derived(reviewer.quiz?.status === 'finished' ? reviewer.quiz : undefined);
  let quizResults = $derived(latestQuiz?.items.filter(item => currentQuizItem(reviewer, item)).map(item => {
    const selected = latestQuiz?.answers[item.cardId]?.optionId;
    return { item, selected: item.options.find(option => option.id === selected)?.label,
      result: !selected ? 'Unanswered' : selected === item.correctId ? 'Correct' : 'Incorrect' };
  }) ?? []);
  let savedQuizResults = $derived(cards.filter(card => reviewer.quizSignals?.[card.id]?.revision === card.revision)
    .map(card => ({ card, correct: reviewer.quizSignals?.[card.id]?.correct === true })));
</script>

<details class="surface generation" bind:open>
  <summary>Study progress and mistakes</summary>
  {#if open}
    <section aria-label="Study progress and mistakes">
      <p>{understood} understood · {needsPractice} need practice · {cards.length - understood - needsPractice} unseen</p>
      <label class="option">
        <input type="checkbox" checked={reviewer.keepTypedAnswers !== false} disabled={conflicted} aria-describedby="answer-retention-help"
          onchange={event => retention(event.currentTarget.checked)} /> Save typed answers on this device
      </label>
      <p class="small muted" id="answer-retention-help">Turning this off removes this reviewer’s saved answers and drafts, including answer-specific AI corrections. Future backups omit them. Downloads you already made stay on disk.</p>

      <h2>Recall mistakes</h2>
      {#if !recall.some(({ issue }) => issue)}<p class="small muted">No recall mistakes on the current questions.</p>{/if}
      <ul class="reviewer-list">
        {#each recall as { card, issue, latest } (card.id)}
          {#if issue}
            <li>
              <details>
                <summary>{card.question}</summary>
                <p>{label(issue)}</p>
                {#if issue.answer}<p>Your answer · {issue.answer}</p>{/if}
                {#if latest && latest !== issue}<p>Later result · {label(latest)}</p>{/if}
                <p>{issue.correction || card.explanation}</p>
                <p class="small muted">Expected ideas</p>
                <ul>{#each card.expectedIdeas as idea}<li>{idea}</li>{/each}</ul>
                <button type="button" class="button secondary compact" disabled={!sourceAvailable}
                  onclick={() => viewSource(card)}>Open source page {card.page}</button>
              </details>
            </li>
          {/if}
        {/each}
      </ul>

      <h2>Quiz results</h2>
      <p class="small muted">{savedQuizResults.filter(({ correct }) => correct).length} correct · {savedQuizResults.filter(({ correct }) => !correct).length} incorrect across current questions. Skipped questions do not replace a previous scored result.</p>
      {#if latestQuiz}
        <p class="small muted">Most recent finished {latestQuiz.mode === 'exam' ? 'mock exam' : 'practice quiz'} · {quizResults.filter(({ result }) => result === 'Unanswered').length} unanswered on current questions</p>
        <ul class="reviewer-list">
          {#each quizResults.filter(({ result }) => result !== 'Correct') as { item, selected, result } (item.cardId)}
            <li>
              <details>
                <summary>{result} · {item.stem}</summary>
                {#if selected}<p>Your choice · {selected}</p>{/if}
                <p>Correct option · {item.options.find(option => option.id === item.correctId)?.label}</p>
                <p>{item.explanation}</p>
                <button type="button" class="button secondary compact" disabled={!sourceAvailable}
                  onclick={() => viewSource(item)}>Open source page {item.page}</button>
              </details>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</details>
