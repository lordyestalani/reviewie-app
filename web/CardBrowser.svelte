<script lang="ts">
  import { baseCardEdited, latestRecallAttempts, questionFlags, type QuestionFlag, type Reviewer, type StudyCard } from './study';

  let { reviewer, viewSource, sourceAvailable, conflicted, practice, returnToRegular, setFlag }: {
    reviewer: Reviewer;
    viewSource: (card: StudyCard) => void;
    sourceAvailable: boolean;
    conflicted: boolean;
    practice: (ids: string[]) => void;
    returnToRegular: () => void;
    setFlag: (id: string, flag?: QuestionFlag) => void;
  } = $props();

  let query = $state('');
  let physicalPage = $state('');
  let topic = $state('');
  let kind = $state('');
  let origin = $state('');
  let edited = $state(false);
  let difficult = $state(false);
  let selectedFlag = $state('');
  let availability = $state('available');
  const origins: Record<string, string> = { sample: 'Sample', 'local-template': 'Local preparation', ai: 'AI', learner: 'Learner-authored', legacy: 'Earlier reviewer' };
  const kinds = { text: 'Text', diagram: 'Diagram', arrow: 'Arrow' };
  const originOf = (card: StudyCard) => card.provenance ?? (reviewer.source.kind === 'sample' ? 'sample' : 'legacy');

  let pages = $derived([...new Set(reviewer.cards.map(card => card.page))].sort((a, b) => a - b));
  let topics = $derived([...new Set(reviewer.cards.map(card => card.concept))].sort((a, b) => a.localeCompare(b)));
  let attempts = $derived(latestRecallAttempts(reviewer.cards, reviewer.history));
  let search = $derived(query.trim().toLocaleLowerCase());
  let matches = $derived(reviewer.cards.filter(card => {
    const rating = attempts.get(card.id)?.rating;
    return (!physicalPage || card.page === Number(physicalPage)) && (!topic || card.concept === topic)
      && (!kind || card.evidence.kind === kind) && (!origin || originOf(card) === origin)
      && (!selectedFlag || (selectedFlag === 'any' ? card.flag !== undefined : card.flag === selectedFlag))
      && (!edited || baseCardEdited(card) || card.choiceAuthored)
      && (!difficult || (rating && rating !== 'understood'))
      && (availability === 'all' || card.excluded === (availability === 'excluded'))
      && (!search || (card.question + ' ' + card.concept).toLocaleLowerCase().includes(search));
  }));
</script>

{#if reviewer.parkedPractice}
  <div class="actions">
    <p class="small muted">Filtered practice</p>
    <button class="button secondary compact" type="button" disabled={conflicted} onclick={returnToRegular}>Return to regular practice</button>
  </div>
{/if}
<details class="surface generation">
  <summary>Browse cards</summary>
  <section aria-label="Card browser">
    <div class="browser-filters">
      <label class="field">Search cards<input type="search" bind:value={query} /></label>
      <label class="field">Physical page
        <select bind:value={physicalPage}>
          <option value="">All pages</option>
          {#each pages as page}<option value={String(page)}>Page {page}</option>{/each}
        </select>
      </label>
      <label class="field">Topic
        <select bind:value={topic}>
          <option value="">All topics</option>
          {#each topics as value}<option {value}>{value}</option>{/each}
        </select>
      </label>
      <label class="field">Evidence type
        <select bind:value={kind}>
          <option value="">All types</option>
          {#each Object.entries(kinds) as [value, label]}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="field">Card origin
        <select bind:value={origin}>
          <option value="">All origins</option>
          {#each Object.entries(origins) as [value, label]}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="field">Flag filter
        <select aria-label="Flag filter" bind:value={selectedFlag}>
          <option value="">All flags</option>
          <option value="any">Flagged cards</option>
          {#each Object.entries(questionFlags) as [value, label]}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="field">Availability
        <select bind:value={availability}>
          <option value="available">Available</option>
          <option value="excluded">Excluded</option>
          <option value="all">All cards</option>
        </select>
      </label>
    </div>
    <div class="actions">
      <label class="option"><input type="checkbox" bind:checked={edited} /> Edited only</label>
      <label class="option"><input type="checkbox" bind:checked={difficult} /> Needs practice</label>
    </div>
    <p class="small muted" role="status">{matches.length ? matches.length + (matches.length === 1 ? ' matching card' : ' matching cards') : 'No cards match these filters.'}</p>
    {#if !reviewer.parkedPractice}
      <button class="button secondary compact" type="button" disabled={conflicted || !matches.some(card => !card.excluded)}
        onclick={() => practice(matches.map(card => card.id))}>Practice matching cards</button>
    {/if}
    <ul class="reviewer-list">
      {#each matches as card (card.id)}
        <li class="reviewer-row">
          <div>
            <p>{card.question}</p>
            <p class="small muted">Page {card.page} · {kinds[card.evidence.kind]} · {origins[originOf(card)]}{card.excluded ? ' · Excluded' : ''}</p>
          </div>
          <div class="actions card-controls">
            <label class="field flag-field">Flag
              <select aria-label={'Flag for ' + card.question} disabled={conflicted} value={card.flag ?? ''}
                onchange={event => setFlag(card.id, (event.currentTarget.value || undefined) as QuestionFlag | undefined)}>
                <option value="">No flag</option>
                {#each Object.entries(questionFlags) as [value, label]}<option {value}>{label}</option>{/each}
              </select>
            </label>
            <button class="button secondary compact" type="button" disabled={!sourceAvailable}
              aria-label={'Open source for ' + card.question} onclick={() => viewSource(card)}>Open source</button>
          </div>
        </li>
      {/each}
    </ul>
  </section>
</details>

<style>
  .browser-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: 0.75rem; margin: 0.75rem 0; }
  .card-controls { align-items: end; }
  .flag-field { margin: 0; }
  select, input[type=search] { min-width: 0; width: 100%; }
</style>
