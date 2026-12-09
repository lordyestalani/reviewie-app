import type { Reviewer } from './study.ts';
import { deleteReviewer, listReviewers, putReviewer, readBackupSnapshot, readReviewer, ReviewerConflictError } from './storage.ts';

export function setMember(map: Set<string>, id: string, present: boolean) {
  const next = new Set(map);
  if (present) next.add(id);
  else next.delete(id);
  return next;
}


export function createReviewerStore() {
  let reviewers = $state.raw<Reviewer[]>([]);
  let saveErrors = $state.raw(new Set<string>());
  let saveConflicts = $state.raw(new Set<string>());
  let reloadErrors = $state.raw(new Set<string>());
  let writing = $state.raw(new Set<string>());
  const persisted = new Map<string, number>();
  const writes = new Map<string, Promise<void>>();
  const removal = new Set<string>();

  async function load() {
    const items = await listReviewers();
    reviewers = items;
    for (const item of items) persisted.set(item.id, item.storageRevision ?? 0);
    return items;
  }

  function find(id: string) {
    return reviewers.find(item => item.id === id);
  }

  function add(item: Reviewer) {
    reviewers = [item, ...reviewers];
    save(item);
  }

  async function restore(item: Reviewer, pdf?: Blob) {
    const stored = item.source.kind === 'pdf' && pdf ? { ...item, source: { ...item.source, file: pdf } } : item;
    const revision = await putReviewer(stored, undefined);
    persisted.set(item.id, revision);
    reviewers = [item, ...reviewers];
  }

  function clearErrors(id: string) {
    saveErrors = setMember(saveErrors, id, false);
    saveConflicts = setMember(saveConflicts, id, false);
    reloadErrors = setMember(reloadErrors, id, false);
  }

  function enqueue(id: string, action: () => Promise<void>) {
    const next = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(action);
    writes.set(id, next);
    return next;
  }

  function save(snapshot: Reviewer) {
    const { id } = snapshot;
    writing = setMember(writing, id, true);
    const result = enqueue(id, async () => {
      persisted.set(id, await putReviewer(snapshot, persisted.get(id)));
      if (snapshot.source.kind === 'pdf' && snapshot.source.file) {
        const { file: _file, ...source } = snapshot.source;
        reviewers = reviewers.map(item => item.id === id && item.source === snapshot.source ? { ...item, source } : item);
      }
    });
    const settle = (failed: boolean, error?: unknown) => {
      if (writes.get(id) !== result) return;
      saveErrors = setMember(saveErrors, id, failed);
      saveConflicts = setMember(saveConflicts, id, error instanceof ReviewerConflictError);
      writes.delete(id);
      writing = setMember(writing, id, false);
    };
    void result.then(() => settle(false), error => settle(true, error));
  }

  async function reload(id: string, cancel: () => void) {
    if (removal.has(id)) return;
    removal.add(id);
    cancel();
    try {
      await writes.get(id)?.catch(() => {});
      const saved = await readReviewer(id);
      if (saved) {
        persisted.set(id, saved.storageRevision ?? 0);
        reviewers = reviewers.map(item => item.id === id ? saved : item);
      } else {
        persisted.delete(id);
        reviewers = reviewers.filter(item => item.id !== id);
      }
      clearErrors(id);
      return saved ? 'loaded' : 'missing';
    } catch {
      reloadErrors = setMember(reloadErrors, id, true);
      return 'failed';
    } finally {
      removal.delete(id);
    }
  }

  function change(id: string, apply: (current: Reviewer) => Reviewer) {
    const previous = reviewers.find(item => item.id === id);
    if (!previous || removal.has(id)) return false;
    const next = apply(previous);
    if (next === previous) return false;
    reviewers = reviewers.map(item => item.id === id ? next : item);
    save(next);
    return true;
  }

  async function remove(id: string, cancel: () => void) {
    removal.add(id);
    cancel();
    const result = enqueue(id, async () => {
      const revision = persisted.get(id);
      if (revision !== undefined) await deleteReviewer(id, revision);
      persisted.delete(id);
    });
    try {
      await result;
      reviewers = reviewers.filter(item => item.id !== id);
      clearErrors(id);
      writing = setMember(writing, id, false);
    } catch (error) {
      if (error instanceof ReviewerConflictError) saveConflicts = setMember(saveConflicts, id, true);
      throw error;
    } finally {
      if (writes.get(id) === result) {
        writes.delete(id);
        writing = setMember(writing, id, false);
      }
      removal.delete(id);
    }
  }

  return {
    get reviewers() { return reviewers; },
    load, find, add, restore, save, change, reload, remove,
    readBackup: readBackupSnapshot,
    waiting: (id: string) => writes.get(id),
    revision: (id: string) => persisted.get(id),
    isPersisted: (id: string) => persisted.has(id),
    isRemoving: (id: string) => removal.has(id),
    isWriting: (id: string) => writing.has(id),
    saveFailed: (id: string) => saveErrors.has(id),
    hasConflict: (id: string) => saveConflicts.has(id),
    reloadFailed: (id: string) => reloadErrors.has(id),
  };
}
