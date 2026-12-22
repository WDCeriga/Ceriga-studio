/**
 * A copy of a design kept on this device while it could not be saved to the account. Uploaded garments are far
 * bigger than localStorage allows, so these live in IndexedDB. Dropped as soon as a save succeeds.
 */
export type UnsavedCopy<State> = { state: State; name?: string; at: number };
const STORE = 'copies', KEEP_DAYS = 14;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ceriga-unsaved', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const database = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE, mode), request = work(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally { database.close(); }
  } catch { return undefined; } // Storage unavailable: the design stays open and saving is tried again.
}
export const keepOnDevice = <State>(id: string, copy: UnsavedCopy<State>) => run('readwrite', store => store.put(copy, id));
export const dropFromDevice = (id: string) => run('readwrite', store => store.delete(id));
export async function readFromDevice<State>(id: string): Promise<UnsavedCopy<State> | null> {
  const copy = await run<UnsavedCopy<State> | undefined>('readonly', store => store.get(id));
  if (!copy) return null;
  if (Date.now() - copy.at < KEEP_DAYS * 86_400_000) return copy;
  void dropFromDevice(id);
  return null;
}
