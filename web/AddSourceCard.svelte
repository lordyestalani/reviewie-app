<script lang="ts">
  import { normalizeQuote, readCard, type Card } from '../src/contracts.ts';
  import { openPdf } from './pdf';
  import { sampleSourceText } from './sample';
  import { readPdfFile } from './storage';
  import type { Reviewer } from './study';

  let { reviewer, save }: { reviewer: Reviewer; save: (card: Card) => boolean } = $props();
  let dialog: HTMLDialogElement;
  let visible = $state(false);
  let busy = $state(false);
  let error = $state('');
  let pages = $derived(reviewer.source.kind === 'sample' ? [1] : reviewer.selection);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const page = Number(field('page'));
    const card = readCard({
      page,
      concept: field('topic'),
      question: field('question'),
      explanation: field('explanation'),
      expectedIdeas: field('ideas').split('\n').map(idea => idea.trim()).filter(Boolean),
      evidence: { kind: 'text', quote: field('quote') },
    });
    if (!card || !pages.includes(page)) {
      error = 'Enter a question, topic, explanation, one to twelve expected ideas, and a quote from a selected page.';
      return;
    }
    const { source, id } = reviewer;
    const quote = normalizeQuote(field('quote'));
    busy = true;
    error = '';
    try {
      let text = sampleSourceText;
      if (source.kind === 'pdf') {
        const file = source.file ?? await readPdfFile(id);
        if (!file) throw new Error();
        const pdf = await openPdf(file, false);
        try {
          text = await pdf.readText(page);
        } finally {
          await pdf.close();
        }
      }
      if (!quote || !normalizeQuote(text).includes(quote)) {
        error = 'That quote was not found on the selected physical page. Copy selectable text from that page.';
      } else if (save(card)) {
        dialog.close();
      } else {
        error = 'This card already exists, or the reviewer changed before it could be saved.';
      }
    } catch {
      error = 'Reviewie could not read the selected source page.';
    } finally {
      busy = false;
    }
  }
</script>

<button type="button" class="button secondary compact"
  disabled={!pages.length || (reviewer.source.kind === 'pdf' && reviewer.source.attachmentOmitted)}
  onclick={() => { error = ''; visible = true; dialog.showModal(); }}>Add question from source</button>

<dialog bind:this={dialog} onclose={() => visible = false} aria-labelledby="add-question-title" oncancel={event => { if (busy) event.preventDefault(); }}>
  <h2 id="add-question-title">Add question from source</h2>
  <p>Write your own question and copy a short quote from the physical page. Reviewie checks that the quote appears on that page. You decide what the quote supports.</p>
  {#if visible}
    <form onsubmit={submit}>
      <label class="field">Physical page
        <select name="page" required>{#each pages as page}<option value={page}>Page {page}</option>{/each}</select>
      </label>
      <label class="field">Topic <input name="topic" required maxlength="160" /></label>
      <label class="field">Question <input name="question" required maxlength="500" /></label>
      <label class="field">Explanation <textarea name="explanation" required rows="2" maxlength="1500"></textarea></label>
      <label class="field">Expected ideas, one per line <textarea name="ideas" required rows="3"></textarea></label>
      <label class="field">Source quote <textarea name="quote" required rows="2" maxlength="1500"></textarea></label>
      {#if error}<p class="notice error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button class="button secondary" type="button" disabled={busy} onclick={() => dialog.close()}>Cancel</button>
        <button class="button primary" type="submit" disabled={busy}>{busy ? 'Checking source…' : 'Save question'}</button>
      </div>
    </form>
  {/if}
</dialog>
