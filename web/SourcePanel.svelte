<script lang="ts">
  import { openPdf, type PdfDocument } from './pdf';
  import { sampleDiagram, sampleDiagramAlt, sampleQuestionDiagram, sampleQuestionDiagramAlt, sampleSourceText } from './sample';
  import { readPdfFile } from './storage';
  import type { Reviewer, StudyCard } from './study';

  let { reviewerId, source, card, expanded, showTextQuote = true, maskSample = false, close, edit, editChoices, mark, canMark, editedEvidence }: {
    reviewerId: string; source: Reviewer['source']; card: Pick<StudyCard, 'page'> & Partial<Pick<StudyCard, 'evidence'>>; expanded: boolean;
    showTextQuote?: boolean; maskSample?: boolean; close: () => void; edit?: () => void; editChoices?: () => void; mark?: () => void;
    canMark?: boolean; editedEvidence?: boolean;
  } = $props();

  let opened = $state.raw<{ reviewerId: string; pdf: PdfDocument } | null>(null);
  let citation = $state.raw<{ url: string; text: string } | null>(null);
  let openError = $state('');
  let pageError = $state('');
  let zoom = $state(100);
  let showImage = $derived(expanded || card.evidence?.kind !== 'text');
  let sourceError = $derived(openError || pageError);

  $effect(() => {
    const id = reviewerId;
    openError = '';
    if (source.kind !== 'pdf' || source.attachmentOmitted || !showImage) return;
    const file = source.file;
    let active = true;
    let document: PdfDocument | undefined;
    void (async () => {
      const blob = file ?? await readPdfFile(id);
      if (!active) return;
      if (!blob) throw new Error('Source PDF is missing.');
      const pdf = await openPdf(blob, false);
      if (!active) return pdf.close();
      document = pdf;
      opened = { reviewerId: id, pdf };
    })().catch(() => { if (active) openError = 'This source PDF could not be opened.'; });
    return () => {
      active = false;
      opened = null;
      void document?.close().catch(() => {});
    };
  });

  $effect(() => {
    const page = card.page;
    const document = opened;
    citation = null;
    pageError = '';
    zoom = 100;
    if (!showImage || !document || document.reviewerId !== reviewerId) return;
    const controller = new AbortController();
    let url = '';
    void document.pdf.readSourcePage(page, controller.signal).then(({ image, text }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(image);
      citation = { url, text };
    }).catch(() => { if (!controller.signal.aborted) pageError = 'This source page could not be displayed.'; });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  });
</script>

{#if showImage}
  <aside class="surface source" aria-label="Source evidence">
    <div class="source-header">
      <div>
        <div class="eyebrow">{expanded ? 'Citation' : 'Figure'}</div>
        <h2>Source page {card.page}</h2>
      </div>
      {#if expanded}<button class="button quiet compact" type="button" onclick={close}>Close source</button>{/if}
    </div>
    {#if source.kind === 'sample'}
      <img class="source-image" src={maskSample ? sampleQuestionDiagram : sampleDiagram}
        alt={maskSample ? sampleQuestionDiagramAlt : sampleDiagramAlt} />
    {:else if citation}
      <div class="source-zoom" role="group" aria-label="Source page zoom">
        <button class="button secondary compact" type="button" disabled={zoom <= 100} onclick={() => zoom -= 50}>Zoom out</button>
        <button class="button secondary compact" type="button" onclick={() => zoom = 100}>Fit page</button>
        <button class="button secondary compact" type="button" disabled={zoom >= 300} onclick={() => zoom += 50}>Zoom in</button>
        <output class="small muted" aria-label="Source zoom">{zoom}%</output>
      </div>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need focus to pan the zoomed page.) -->
      <div class="source-viewport" role="region" aria-label="Scrollable source page" tabindex="0">
        <img class="pdf-page" style:width={`${zoom}%`} src={citation.url} alt={`Physical page ${card.page} of the source PDF`} />
      </div>
      {#if expanded && citation.text}
        <details class="source-transcript">
          <summary>Page text</summary>
          <p class="source-text">{citation.text}</p>
        </details>
      {/if}
    {:else if source.attachmentOmitted}
      <p class="muted">This backup did not include the original PDF.</p>
    {:else if sourceError}
      <p role="alert" class="notice error">{sourceError}</p>
    {:else}
      <p role="status" class="muted">Opening source page…</p>
    {/if}

    {#if expanded}
      {#if card.evidence?.kind === 'text'}
        {#if showTextQuote}
          {#if card.evidence.header}<p class="small">Column headings · {card.evidence.header}</p>{/if}
          <blockquote>{card.evidence.quote}</blockquote>
        {/if}
      {:else if editedEvidence}
        <p class="muted small">Use the page image to check the corrected relationship.</p>
      {:else if card.evidence?.kind === 'diagram'}
        <p>{card.evidence.description}</p>
      {:else if card.evidence?.kind === 'arrow'}
        <p><strong>{card.evidence.from}</strong> → <strong>{card.evidence.to}</strong></p>
      {/if}
      {#if source.kind === 'sample'}<p class="muted small">{sampleSourceText}</p>{/if}
      {#if edit || editChoices || canMark}
        <div class="actions">
          {#if edit}<button class="button secondary compact" type="button" onclick={edit}>Edit card</button>{/if}
          {#if editChoices}<button class="button secondary compact" type="button" onclick={editChoices}>Edit choices</button>{/if}
          {#if canMark}<button class="button primary compact" type="button" onclick={mark}>Mark as understood</button>{/if}
        </div>
      {/if}
    {/if}
  </aside>
{/if}
