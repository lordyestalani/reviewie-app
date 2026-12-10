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
        <p>Prepare on this device to start with supported glossary and table questions. Saved cards become available as each page is processed.</p>
        <p class="privacy-note" id="direct-generation-disclosure">Optional AI generation sends selected page text to Cloudflare Workers AI. Graphics may require a full image of a selected page, including other visible content. An empty quiz pool may trigger one follow-up with up to three cards and their text quotes. The original PDF stays in this browser.</p>
        {#if ai === 'paused'}
          <p class="muted small">The demo’s AI allowance is paused. You can practice the sample and saved reviewers.</p>
        {:else if ai === 'unavailable'}
          <p class="muted small">AI is currently unavailable. You can still prepare and study on this device.</p>
        {:else if ai === 'ready' && sharedAllowance}
          <p class="muted small">Smaller requests may fit the remaining demo allowance when larger ones do not. If some pages cannot run, you can still study the saved cards and retry those pages after the daily reset.</p>
        {/if}
        <div class="actions">
          <button class="button primary" type="submit" value="local">Prepare on this device</button>
          <button class="button secondary" type="submit" value="ai" aria-describedby="direct-generation-disclosure" disabled={ai === 'paused'}>Generate reviewer</button>
        </div>
      </form>
    {/if}
  </section>
{/if}
