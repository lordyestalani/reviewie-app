import type { Reviewer } from './study.ts';
import { cardContentKey, cardEvidenceKey } from '../src/contracts.ts';
import { sampleCards } from './sample.ts';

const databaseName = 'reviewie';
export const reviewerDatabaseVersion = 4;
const storeName = 'reviewers';
const sourceStore = 'reviewerSources';
type SavedReviewer = Reviewer & { storageRevision?: number };

export class ReviewerConflictError extends Error {}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new DOMException('This browser does not support local reviewer storage.', 'NotSupportedError'));
      return;
    }
    // Existing tabs using the old write path must reload before they can save.
    const request = indexedDB.open(databaseName, reviewerDatabaseVersion);
    let blocked = false;
    request.onupgradeneeded = event => {
      const sources = request.result.createObjectStore(sourceStore);
      if (!request.result.objectStoreNames.contains(storeName)) {
        request.result.createObjectStore(storeName, { keyPath: 'id' });
        return;
      }
      const scan = request.transaction!.objectStore(storeName).openCursor();
      scan.onsuccess = () => {
        const cursor = scan.result;
        if (!cursor) return;
        const saved = cursor.value as SavedReviewer;
        if (saved.source.kind === 'pdf' && saved.source.file) {
          const { file, ...source } = saved.source;
          sources.put(file, saved.id);
          cursor.update({ ...saved, source });
        } else if (saved.source.kind === 'sample' && event.oldVersion < 3) {
          const cards = saved.cards.map(card => {
            if (card.revision !== 0 || card.choice || card.excluded) return card;
            const sample = sampleCards.find(candidate => candidate.concept === card.concept
              && candidate.page === card.page && cardContentKey(candidate) === cardContentKey(card)
              && cardEvidenceKey(candidate) === cardEvidenceKey(card));
            return sample?.choice ? { ...card, choice: sample.choice, choiceRevision: card.revision } : card;
          });
          if (cards.some((card, index) => card !== saved.cards[index])) cursor.update({ ...saved, cards });
        }
        cursor.continue();
      };
    };
    request.onblocked = () => {
      blocked = true;
      reject(new DOMException('Close other Reviewie tabs to use local storage.', 'InvalidStateError'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

type StoreOperation<T> = (transaction: IDBTransaction, setResult: (value: T) => void, abort: (error: unknown) => void) => void;

async function useStore<T>(stores: string | string[], mode: IDBTransactionMode, operate: StoreOperation<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(stores, mode);
      let result: T;
      let failure: unknown;

      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Local storage operation failed.'));
      const abort = (error: unknown) => {
        failure = error;
        transaction.abort();
      };

      try {
        operate(transaction, value => { result = value; }, abort);
      } catch (error) {
        abort(error);
      }
    });
  } finally {
    database.close();
  }
}

export async function listReviewers(): Promise<SavedReviewer[]> {
  const reviewers = await useStore<SavedReviewer[]>(storeName, 'readonly', (transaction, setResult) => {
    const request = transaction.objectStore(storeName).getAll();
    request.onsuccess = () => setResult(request.result);
  });
  return reviewers.sort((left, right) => right.updatedAt - left.updatedAt || left.title.localeCompare(right.title));
}

export function readReviewer(id: string): Promise<SavedReviewer | undefined> {
  return useStore<SavedReviewer | undefined>(storeName, 'readonly', (transaction, setResult) => {
    const request = transaction.objectStore(storeName).get(id);
    request.onsuccess = () => setResult(request.result);
  });
}

export function readBackupSnapshot(id: string, expectedRevision: number, includePdf: boolean) {
  return useStore<{ reviewer: SavedReviewer; pdf?: Blob }>(includePdf ? [storeName, sourceStore] : storeName,
    'readonly', (transaction, setResult, abort) => {
      const reading = transaction.objectStore(storeName).get(id);
      reading.onsuccess = () => {
        const reviewer = reading.result as SavedReviewer | undefined;
        if (!reviewer || (reviewer.storageRevision ?? 0) !== expectedRevision) {
          abort(new ReviewerConflictError('The saved reviewer changed. Load the saved version before exporting.'));
          return;
        }
        if (!includePdf) {
          setResult({ reviewer });
          return;
        }
        const source = transaction.objectStore(sourceStore).get(id);
        source.onsuccess = () => {
          if (!(source.result instanceof Blob)) {
            abort(new Error('The original PDF is unavailable.'));
          } else setResult({ reviewer, pdf: source.result });
        };
      };
    });
}

export function readPdfFile(id: string): Promise<Blob | undefined> {
  return useStore<Blob | undefined>(sourceStore, 'readonly', (transaction, setResult) => {
    const request = transaction.objectStore(sourceStore).get(id);
    request.onsuccess = () => setResult(request.result);
  });
}

function updateReviewer<T>(id: string, expectedRevision: number | undefined, includeSource: boolean,
  update: (store: IDBObjectStore, transaction: IDBTransaction) => T): Promise<T> {
  return useStore<T>(includeSource ? [storeName, sourceStore] : storeName, 'readwrite', (transaction, setResult, abort) => {
    const store = transaction.objectStore(storeName);
    const existing = store.get(id);
    existing.onsuccess = () => {
      const saved = existing.result as SavedReviewer | undefined;
      const revision = saved ? saved.storageRevision ?? 0 : undefined;
      if (revision !== expectedRevision) {
        abort(new ReviewerConflictError('The saved reviewer changed in another tab.'));
        return;
      }
      try {
        setResult(update(store, transaction));
      } catch (error) {
        abort(error);
      }
    };
  });
}

export function putReviewer(reviewer: Reviewer, expectedRevision: number | undefined): Promise<number> {
  const saveSource = reviewer.source.kind === 'pdf' && expectedRevision === undefined;
  return updateReviewer(reviewer.id, expectedRevision, saveSource, (store, transaction) => {
    const storageRevision = (expectedRevision ?? 0) + 1;
    const source = reviewer.source.kind === 'pdf' ? {
      kind: 'pdf', pageCount: reviewer.source.pageCount,
      ...(reviewer.source.attachmentOmitted ? { attachmentOmitted: true } : {}),
    } : reviewer.source;
    if (saveSource && reviewer.source.kind === 'pdf') {
      if (reviewer.source.file) transaction.objectStore(sourceStore).put(reviewer.source.file, reviewer.id);
      else if (!reviewer.source.attachmentOmitted) throw new Error('The original PDF could not be saved.');
    }
    store.put({ ...reviewer, source, storageRevision });
    return storageRevision;
  });
}

export function deleteReviewer(id: string, expectedRevision: number): Promise<void> {
  return updateReviewer(id, expectedRevision, true, (store, transaction) => {
    store.delete(id);
    transaction.objectStore(sourceStore).delete(id);
  });
}
