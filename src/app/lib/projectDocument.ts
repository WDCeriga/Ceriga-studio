/**
 * How a project's `state` is written to and read from storage.
 *
 * 1. Version. Every saved project carries `stateVersion`. When a saved shape changes (an option renamed, a field
 *    restructured), raise PROJECT_STATE_VERSION and add a step to MIGRATIONS that upgrades older saves. Loading
 *    runs every step between the saved version and the current one, so old projects keep opening.
 *
 * 2. Images. Uploaded images (artwork, labels, packaging, custom garments) arrive as data: URLs inside the state.
 *    Before saving, each large one is moved into an image store and replaced by a short reference
 *    (`ceriga-image:<hash>`); on load the references are swapped back. Identical images are stored once. The app
 *    itself never sees a reference, so nothing else had to change.
 *    Today the store is this browser (IndexedDB). When Supabase is connected, give `imageStore` a Storage-backed
 *    implementation (upload by hash, read by hash) and use packProjectState/unpackProjectState in projectsDb too.
 */

export const PROJECT_STATE_VERSION = 1;

type State = Record<string, unknown>;
/** Step n upgrades a save from version n to n + 1. Version 0 = saved before versions existed. */
const MIGRATIONS: Record<number, (state: State) => State> = {
  0: state => state,
};

const REF = 'ceriga-image:';
/** Smaller data URLs (icons, tiny swatches) stay inline; they cost less than a lookup. */
const MIN_INLINE_BYTES = 8 * 1024;

export interface ImageStore {
  has(id: string): Promise<boolean>;
  put(id: string, dataUrl: string): Promise<void>;
  get(id: string): Promise<string | undefined>;
  keys(): Promise<string[]>;
  remove(ids: string[]): Promise<void>;
}

/* ---------- This browser's image store ---------- */
const DB = 'ceriga-project-images', STORE = 'images';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Image storage is unavailable.'));
  });
}
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(new Error('Image storage failed. Check available browser storage.'));
      transaction.onabort = () => reject(new Error('Image storage failed. Check available browser storage.'));
    });
  } finally { database.close(); }
}
export const browserImageStore: ImageStore = {
  async has(id) { return (await run<number>('readonly', store => store.count(id))) === 1; },
  async put(id, dataUrl) { await run('readwrite', store => store.put(dataUrl, id)); },
  async get(id) { return run<string>('readonly', store => store.get(id)) as Promise<string | undefined>; },
  async keys() { return ((await run<IDBValidKey[]>('readonly', store => store.getAllKeys())) ?? []).map(String); },
  async remove(ids) { if (ids.length) await run('readwrite', store => { ids.forEach(id => store.delete(id)); }); },
};

/* ---------- Packing ---------- */
const idByDataUrl = new Map<string, string>();
const dataUrlById = new Map<string, string>();

async function imageId(dataUrl: string) {
  const known = idByDataUrl.get(dataUrl);
  if (known) return known;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl));
  const id = [...new Uint8Array(digest).slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  idByDataUrl.set(dataUrl, id);
  dataUrlById.set(id, dataUrl);
  return id;
}

function isImage(value: unknown): value is string {
  return typeof value === 'string' && value.length >= MIN_INLINE_BYTES && value.startsWith('data:');
}

/**
 * Copy `value`, replacing every string that `match` picks with what `replace` returns for it.
 * The walk itself is synchronous: only the matched strings (images) are awaited, once each. Saved designs can
 * hold hundreds of thousands of numbers, and a promise per value froze the page for seconds.
 */
async function mapStrings(value: unknown, match: (text: string) => boolean, replace: (text: string) => Promise<string | undefined>): Promise<unknown> {
  const found = new Set<string>();
  const collect = (item: unknown): void => {
    if (typeof item === 'string') { if (match(item)) found.add(item); return; }
    if (Array.isArray(item)) { for (const entry of item) collect(entry); return; }
    if (item && typeof item === 'object') for (const entry of Object.values(item)) collect(entry);
  };
  collect(value);
  const swaps = new Map<string, string>();
  await Promise.all([...found].map(async text => { const next = await replace(text); if (next !== undefined) swaps.set(text, next); }));
  const copy = (item: unknown): unknown => {
    if (typeof item === 'string') return swaps.get(item) ?? item;
    if (Array.isArray(item)) return item.map(copy);
    if (item && typeof item === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(item)) out[key] = copy(entry);
      return out;
    }
    return item;
  };
  return copy(value);
}

/** State as it should be stored: current version, images moved to the image store. */
export async function packProjectState<T>(state: T, store: ImageStore = browserImageStore): Promise<T> {
  const saved = new Set<string>();
  const packed = await mapStrings(state, isImage, async text => {
    const id = await imageId(text);
    if (!saved.has(id)) {
      saved.add(id);
      if (!(await store.has(id))) await store.put(id, text);
    }
    return REF + id;
  }) as Record<string, unknown>;
  return { ...packed, stateVersion: PROJECT_STATE_VERSION } as T;
}

/** State as the app expects it: images restored, upgraded to the current version, no storage fields. */
export async function unpackProjectState<T>(state: T, store: ImageStore = browserImageStore): Promise<T> {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  const restored = await mapStrings(state, text => text.startsWith(REF), async text => {
    const id = text.slice(REF.length);
    const cached = dataUrlById.get(id);
    if (cached) return cached;
    const dataUrl = await store.get(id);
    if (!dataUrl) return undefined; // Missing image: keep the reference so a later sync can still fill it.
    dataUrlById.set(id, dataUrl);
    idByDataUrl.set(dataUrl, id);
    return dataUrl;
  }) as State;
  return migrateProjectState(restored) as T;
}

export function migrateProjectState(state: State): State {
  const { stateVersion, ...rest } = state;
  let version = typeof stateVersion === 'number' ? stateVersion : 0;
  let next: State = rest;
  while (version < PROJECT_STATE_VERSION) {
    const step = MIGRATIONS[version];
    if (step) next = step(next);
    version += 1;
  }
  return next;
}

/** Every image reference used by these saved states. */
function referencedImages(states: unknown[]) {
  const ids = new Set<string>();
  const walk = (value: unknown) => {
    if (typeof value === 'string') { if (value.startsWith(REF)) ids.add(value.slice(REF.length)); return; }
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  states.forEach(walk);
  return ids;
}

/** Remove stored images no saved project refers to (after a delete). */
export async function removeUnusedImages(savedStates: unknown[], store: ImageStore = browserImageStore) {
  const used = referencedImages(savedStates);
  // Images this tab has handled may sit in an open project that hasn't saved yet; keep them. (Another tab that
  // loses one simply stores it again on its next save, because packing checks the store every time.)
  const unused = (await store.keys()).filter(id => !used.has(id) && !dataUrlById.has(id));
  await store.remove(unused);
}
