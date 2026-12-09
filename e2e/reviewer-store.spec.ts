import { expect, test } from '@playwright/test';
import { fixturePdf, mockWorker } from './fixtures.ts';

test('serializes reviewer writes and retains one source across rename until atomic deletion', async ({ page }) => {
  await mockWorker(page, { available: false });
  await page.goto('/');
  const result = await page.evaluate(async bytes => {
    const storePath = '/web/reviewer-store.svelte.ts';
    const studyPath = '/web/study.ts';
    const storagePath = '/web/storage.ts';
    const { createReviewerStore } = await import(storePath) as typeof import('../web/reviewer-store.svelte.ts');
    const { makeReviewer, renameReviewer } = await import(studyPath) as typeof import('../web/study.ts');
    const { readPdfFile, readReviewer } = await import(storagePath) as typeof import('../web/storage.ts');
    const originalPut = IDBObjectStore.prototype.put;
    const originalDelete = IDBObjectStore.prototype.delete;
    const writes: string[] = [];
    const deletes: { store: string; tx: IDBTransaction }[] = [];
    IDBObjectStore.prototype.put = function(value, key) {
      writes.push(this.name === 'reviewers' ? value.title : this.name);
      return originalPut.call(this, value, key);
    };
    IDBObjectStore.prototype.delete = function(key) {
      deletes.push({ store: this.name, tx: this.transaction });
      return originalDelete.call(this, key);
    };
    try {
      const store = createReviewerStore();
      const file = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      const reviewer = makeReviewer('Original', { kind: 'pdf', file, pageCount: 40 }, [8]);
      const id = reviewer.id;
      store.add(reviewer);
      store.change(id, item => renameReviewer(item, 'First change'));
      store.change(id, item => renameReviewer(item, 'Final name'));
      await store.waiting(id);
      const saved = await readReviewer(id);
      const source = await readPdfFile(id);
      await store.remove(id, () => {});
      return {
        writes, title: saved?.title, revision: saved?.storageRevision, sourceSize: source?.size,
        sourceRemoved: !(await readPdfFile(id)), reviewerRemoved: !(await readReviewer(id)),
        sameTransaction: deletes.length === 2 && deletes[0].tx === deletes[1].tx,
        deleted: deletes.map(entry => entry.store),
      };
    } finally {
      IDBObjectStore.prototype.put = originalPut;
      IDBObjectStore.prototype.delete = originalDelete;
    }
  }, [...fixturePdf().buffer]);
  expect(result).toEqual({
    writes: ['reviewerSources', 'Original', 'First change', 'Final name'],
    title: 'Final name', revision: 3, sourceSize: fixturePdf().buffer.length,
    sourceRemoved: true, reviewerRemoved: true, sameTransaction: true,
    deleted: ['reviewers', 'reviewerSources'],
  });
});
