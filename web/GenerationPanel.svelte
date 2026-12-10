<script lang="ts">
  import type { AiStatus } from './api';
  import type { Reviewer } from './study';

  let { reviewer, busy, stopped, processing, sourceOmitted, conflict, ai, stop, prepare, generate, viewPage }: {
    reviewer: Reviewer; busy: boolean; stopped: boolean; processing?: string; sourceOmitted: boolean;
    conflict: boolean; ai: AiStatus | null; stop: () => void;
    prepare: (pages: number[]) => void; generate: (pages: number[]) => void; viewPage: (page: number) => void;
  } = $props();
  let failed = $derived(reviewer.selection.filter(page => reviewer.pageStates[page]?.status === 'failed'));
  let pending = $derived(reviewer.selection.filter(page => reviewer.pageStates[page]?.status === 'pending'));
  let localUnfinished = $derived(reviewer.localPages ? reviewer.selection.filter(page =>
    !reviewer.localPages?.[page] || reviewer.localPages[page].failed) : []);
</script>

{#if busy && !stopped}
  <button class="button secondary compact" type="button" onclick={stop}>Stop preparation</button>
{:else if stopped}
  <p class="notice" role="status">Preparation stopped. Saved pages are available. Continue when you’re ready. A request already sent may have used AI allowance.</p>
{/if}

{#if reviewer.localPages}
  <section class="surface generation" aria-label="Local preparation status">
    {#if busy && !reviewer.enrichmentStarted}
      <p role="status">{processing ?? 'Preparing on this device…'}</p>
    {:else if localUnfinished.length}
      <p>Local preparation has {localUnfinished.length} unfinished {localUnfinished.length === 1 ? 'page' : 'pages'}.</p>
      <button class="button secondary compact" type="button" disabled={sourceOmitted || conflict}
        onclick={() => prepare(localUnfinished)}>Retry local preparation</button>
    {:else}
      <p><strong>Local preparation complete.</strong> {reviewer.cards.length ? "Glossary and table cards cover supported lookups on these pages." : "Local preparation found no supported questions. Open the source pages to study them, or choose AI enrichment when available."}</p>
      {#if !reviewer.enrichmentStarted}
        <p id="enrichment-disclosure" class="small muted">Enrichment sends selected text, source structure and saved study objectives to Cloudflare. Pages with graphics may send full-page images.</p>
        <button class="button secondary compact" type="button" disabled={sourceOmitted || busy || ai !== 'ready' || conflict}
          aria-describedby="enrichment-disclosure" onclick={() => generate(reviewer.selection)}>Enrich with AI</button>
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
            : outcome.count ? `${outcome.count} ${outcome.count === 1 ? 'card' : 'cards'} added.` : 'No exact-source cards for a supported glossary or table lookup.'}
            {#if !sourceOmitted}<button class="button quiet compact" type="button" aria-label={'View local physical page ' + page} onclick={() => viewPage(page)}>View page</button>{/if}
          </li>
        {/each}
      </ul>
    </details>
  </section>
{/if}

{#if reviewer.source.kind === 'pdf' && (!reviewer.localPages || reviewer.enrichmentStarted) && (busy || failed.length || pending.length)}
  <section class="surface generation" aria-label="PDF generation status">
    {#if busy}
      <p role="status"><strong>Generating reviewer…</strong> {reviewer.selection.length - failed.length - pending.length} of {reviewer.selection.length} pages complete{processing ? ` · ${processing}` : ''}</p>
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
      <button class="button secondary compact" type="button" disabled={sourceOmitted || ai === 'paused'} onclick={() => generate([...failed, ...pending].sort((a, b) => a - b))}>
        {failed.length ? 'Retry failed pages' : 'Continue generation'}
      </button>
    {/if}
  </section>
{/if}

{#if reviewer.source.kind === 'pdf' && (!reviewer.localPages || reviewer.enrichmentStarted)}
  <details class="surface generation">
    <summary>Selected page outcomes</summary>
    <p class="muted small">Added counts describe processing results. Active cards reflect exclusions. Some concepts may still be missing.</p>
    <ul class="failure-list" aria-label="Selected page outcomes">
      {#each reviewer.selection as page}
        {@const state = reviewer.pageStates[page]}
        {@const outcome = state?.outcome}
        {@const active = reviewer.cards.filter(card => card.page === page && !card.excluded).length}
        <li>
          <strong>Page {page}</strong> ·
          {#if reviewer.enrichmentStarted}Enrichment · {/if}
          {#if state?.reason?.startsWith('This page was not submitted') || (state?.status === 'pending' && !state.reason)}
            Not submitted.
          {:else if state?.status === 'failed'}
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
          {active} active saved {active === 1 ? 'card' : 'cards'}.
          {#if !sourceOmitted}<button class="button quiet compact" type="button" aria-label={'View physical page ' + page} onclick={() => viewPage(page)}>View page</button>{/if}
        </li>
      {/each}
    </ul>
  </details>
{/if}
