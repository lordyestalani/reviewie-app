<script lang="ts">
  import type { AiStatus } from './api';
  import type { Reviewer } from './study';

  let { reviewer, busy, stopped, processing, sourceOmitted, conflict, ai, stop, prepare, generate }: {
    reviewer: Reviewer; busy: boolean; stopped: boolean; processing?: string; sourceOmitted: boolean;
    conflict: boolean; ai: AiStatus | null; stop: () => void;
    prepare: (pages: number[]) => void; generate: (pages: number[]) => void;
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
      <p><strong>Local preparation complete.</strong> Glossary and table cards cover the supported lookups on these pages. Other concepts may need further study.</p>
      {#if !reviewer.enrichmentStarted}
        <p class="small muted">Enrichment sends selected text, source structure and saved study objectives to Cloudflare. Pages with graphics may send full-page images.</p>
        <button class="button secondary compact" type="button" disabled={sourceOmitted || busy || ai !== 'ready' || conflict}
          onclick={() => generate(reviewer.selection)}>Enrich with AI</button>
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
