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

/* ---------- Uploaded garment drawings ---------- */
const TEXT_REF = 'ceriga-text:', POINTS_REF = 'ceriga-points:', MIN_SHARED = 512;
type Swap = { text?: (text: string) => unknown; list?: (list: unknown[]) => unknown };
function swapDeep(item: unknown, swap: Swap): unknown {
  if (typeof item === 'string') return swap.text?.(item) ?? item;
  if (Array.isArray(item)) return swap.list?.(item) ?? item.map(entry => swapDeep(entry, swap));
  if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, swapDeep(entry, swap)]));
  return item;
}
/** Outline points: a list of numbers, or of short lists of numbers. */
const isPoints = (list: unknown[]) => list.length > 24 && list.every(item => Number.isFinite(item) || (Array.isArray(item) && item.every(Number.isFinite)));
async function throughStream(data: Blob, stream: GenericTransformStream) {
  return new Response(data.stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer();
}
/**
 * An uploaded garment holds the same drawings in several places (its parts, its manifest, its regions), which made
 * saves of 10 to 20 MB that the database gave up on. Each long drawing is stored once, compressed, in `sharedText` on
 * the garment itself, and put back in every place on load. Nothing is dropped.
 */
async function packGarmentDrawings(state: State): Promise<State> {
  const garment = state.importedGarment as State | undefined;
  if (!garment || typeof garment !== 'object' || garment.sharedText) return state;
  const place = new Map<string, number>();
  const keep = (text: string) => { let index = place.get(text); if (index === undefined) place.set(text, index = place.size); return index; };
  const packed = swapDeep(garment, {
    text: text => text.length >= MIN_SHARED ? TEXT_REF + keep(text) : undefined,
    list: list => isPoints(list) ? POINTS_REF + keep(JSON.stringify(list)) : undefined,
  }) as State;
  if (!place.size) return state;
  const texts = [...place.keys()];
  if (typeof CompressionStream === 'undefined') return { ...state, importedGarment: { ...packed, sharedText: texts } };
  const bytes = new Uint8Array(await throughStream(new Blob([JSON.stringify(texts)]), new CompressionStream('gzip')));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { ...state, importedGarment: { ...packed, sharedText: btoa(binary) } };
}
/** The garment with its drawings back in place (saves from before this open unchanged). */
export async function unpackGarmentDrawings(state: State): Promise<State> {
  const garment = state.importedGarment as State | undefined;
  if (!garment?.sharedText) return state;
  const { sharedText, ...rest } = garment;
  let texts = sharedText as string[];
  if (typeof sharedText === 'string') {
    const bytes = Uint8Array.from(atob(sharedText), letter => letter.charCodeAt(0));
    texts = JSON.parse(new TextDecoder().decode(await throughStream(new Blob([bytes]), new DecompressionStream('gzip'))));
  }
  return { ...state, importedGarment: swapDeep(rest, {
    text: text => text.startsWith(TEXT_REF) ? texts[Number(text.slice(TEXT_REF.length))]
      : text.startsWith(POINTS_REF) ? JSON.parse(texts[Number(text.slice(POINTS_REF.length))]) : undefined,
  }) };
}

/** State as it should be stored: current version, images moved to the image store, garment drawings kept once. */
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
  return { ...await packGarmentDrawings(packed), stateVersion: PROJECT_STATE_VERSION } as T;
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
  return migrateProjectState(await unpackGarmentDrawings(restored)) as T;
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
