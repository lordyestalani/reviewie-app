<script lang="ts">
  import type { Snippet } from 'svelte';
  import { sampleDiagram, sampleDiagramAlt, sampleTitle } from './sample';
  import type { Reviewer } from './study';

  let { libraryError, reviewers, trySample, selectFile, restoreBackup, navigate, openRename, confirmDelete,
    isWriting, hasConflict, saveFailed, children }: {
    libraryError: string; reviewers: Reviewer[]; trySample: () => void; selectFile: (event: Event) => void;
    restoreBackup: () => void; navigate: (id: string) => void; openRename: (item: Reviewer) => void;
    confirmDelete: (item: Reviewer) => void; isWriting: (id: string) => boolean;
    hasConflict: (id: string) => boolean; saveFailed: (id: string) => boolean; children: Snippet;
  } = $props();
</script>

{#if libraryError}<p role="alert" class="notice error">{libraryError}</p>{/if}
<section class="hero surface" aria-labelledby="home-title">
  <div class="hero-copy">
    <p class="eyebrow">Simplify and repeat</p>
    <h1 id="home-title">Study in your<br class="desktop-break" /> own words.</h1>
    <p class="lede">Turn a readable PDF into practice questions, revisit the source, and repeat what you miss.</p>
    <div class="actions hero-actions">
      <button class="button primary" type="button" onclick={trySample}>Try a sample <span aria-hidden="true">↗</span></button>
      <label class="button secondary file-button" for="pdf-file">Upload a PDF</label>
      <input id="pdf-file" class="file-input" aria-label="Upload a PDF" type="file" accept="application/pdf,.pdf" onchange={selectFile} />
    </div>
  </div>
  <figure class="hero-figure">
    <img src={sampleDiagram} alt={sampleDiagramAlt} />
    <figcaption>{sampleTitle}</figcaption>
  </figure>
</section>

{@render children()}

<section class="library" aria-labelledby="library-title">
  <div class="section-top">
    <h2 id="library-title">Your reviewers</h2>
    <button class="button secondary compact" type="button" onclick={restoreBackup}>Restore backup</button>
  </div>
  <p class="muted small">PDFs and study progress, including typed answers, are saved in this browser profile at this site address. Anyone using this profile can open them. Clearing site data or automatic browser cleanup can erase them. Open a reviewer to export a backup.</p>
  {#if reviewers.length}
    <ul class="reviewer-list">
      {#each reviewers as saved (saved.id)}
        <li class="surface reviewer-row">
          <button class="reviewer-link" type="button" onclick={() => navigate(saved.id)}>
            <span class="sheet-icon" aria-hidden="true">{saved.source.kind === 'sample' ? '↗' : '▤'}</span>
            <span><strong>{saved.title}</strong><span class="muted small">{saved.cards.filter(item => !item.excluded).length} cards{saved.round?.queue.length ? ' · Round in progress' : ''}{isWriting(saved.id) ? ' · Saving to this device' : hasConflict(saved.id) ? ' · Changed in another tab' : saveFailed(saved.id) ? ' · Changes unsaved' : ''}</span></span>
          </button>
          <div class="actions reviewer-actions">
            <button class="button quiet compact" aria-label={`Rename ${saved.title}`} type="button" onclick={() => openRename(saved)}>Rename</button>
            <button class="button quiet compact" aria-label={`Delete ${saved.title}`} type="button" onclick={() => confirmDelete(saved)}>Delete</button>
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty-library">Reviewers you create will appear here.</p>
  {/if}
</section>
