// Keeps the /debug form (the draft, the files attached with it, the prompt,
// the option) across the sign-in redirect. A draft can be up to 10 MB, too much for localStorage,
// so it goes to IndexedDB, in this browser only, and is deleted as soon as
// the page has read it back.

const DB_NAME = "legalese-debug";
const STORE = "drafts";
const KEY = "pending";
/** A stored form older than this is dropped unread. */
const MAX_AGE_MS = 30 * 60 * 1000;

export interface StoredForm {
  file: File;
  /** Files attached with the draft as context; absent in older entries. */
  extras?: File[];
  prompt: string;
  commons: boolean;
  /** When it was stored (epoch ms). */
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveForm(form: Omit<StoredForm, "savedAt">): Promise<void> {
  const value: StoredForm = { ...form, savedAt: Date.now() };
  await run("readwrite", (s) => s.put(value, KEY));
}

/** The stored form, if any, removed from storage as it is read. */
export async function takeForm(): Promise<StoredForm | null> {
  try {
    const value = (await run("readonly", (s) => s.get(KEY))) as
      | StoredForm
      | undefined;
    await run("readwrite", (s) => s.delete(KEY));
    if (!value || !(value.file instanceof Blob)) return null;
    if (Date.now() - value.savedAt > MAX_AGE_MS) return null;
    return value;
  } catch {
    return null;
  }
}
