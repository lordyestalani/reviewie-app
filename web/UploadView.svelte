<script lang="ts">
  import type { AiStatus } from './api';

  let { file, pageCount, preparing, uploadError, ai, sharedAllowance, rangeMode = $bindable(),
    first = $bindable(), last = $bindable(), cancelUpload, submitUpload }: {
    file: File | null; pageCount: number; preparing: boolean; uploadError: string; ai: AiStatus | null;
    sharedAllowance: boolean; rangeMode: 'all' | 'range'; first: string; last: string;
    cancelUpload: () => void; submitUpload: (event: SubmitEvent) => void;
  } = $props();
</script>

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
