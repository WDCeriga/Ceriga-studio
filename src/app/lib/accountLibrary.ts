import { getSupabase } from './supabaseClient';
import { cloudImageStore } from './projectsDb';
import { packProjectState, unpackProjectState, type ImageStore } from './projectDocument';
import { brushTipIds, restoreBrushTip, storedBrushTips } from './brushTips';
import { restoreWorkspaceFonts, storedWorkspaceFonts, type WorkspaceFont } from './workspaceFonts';

/**
 * Brand libraries the builders keep in this browser are mirrored to the account (public.account_library),
 * so a brand's brushes, text styles, fonts, uploads, colours and guides follow them to any device.
 *
 * - On sign-in: the account copy is pulled. If both this browser and the account changed, lists are merged.
 * - While signed in: changes are pushed a few seconds after they happen, and when the tab is hidden.
 * - Big images and font files go to the private project-images bucket; the row keeps a short reference.
 */

type LocalLibrary = { name: string; key: (uid: string) => string; perAccount?: boolean; event?: string };

const LOCAL_LIBRARIES: LocalLibrary[] = [
  { name: 'brushes', key: () => 'ceriga.print.customBrushes.v1' },
  { name: 'saved-brushes', key: () => 'ceriga.print.savedBrushes' },
  { name: 'text-styles', key: uid => `ceriga-text-styles:${uid}`, perAccount: true, event: 'ceriga-text-styles-change' },
  { name: 'brand-inks', key: uid => `ceriga-brand-inks:${uid}`, perAccount: true },
  { name: 'pattern-colours', key: () => 'ceriga.patternSavedColors' },
  { name: 'recent-colours-shared', key: () => 'ceriga.recentColours.v1' },
  { name: 'recent-colours', key: () => 'ceriga.sketch.recentColours' },
  { name: 'artwork-uploads', key: () => 'ceriga_print_upload_library' },
  { name: 'font-recents', key: () => 'ceriga-font-recents' },
  { name: 'font-favourites', key: () => 'ceriga-font-favourites' },
  { name: 'packaging-guides', key: () => 'ceriga.packaging.guides' },
  { name: 'packaging-contents', key: () => 'ceriga.packaging.contents' },
  { name: 'measurement-guides', key: () => 'ceriga_measurement_guides_v6' },
  { name: 'logo-rights', key: uid => `ceriga-logo-rights:${uid}`, perAccount: true },
];
const FONTS = 'fonts';
const BRUSH_TIPS = 'brush-tips';

const TABLE = 'account_library';
const OWNER_KEY = 'ceriga_library_owner';
const metaKey = (uid: string) => `ceriga_library_sync:${uid}`;
const TICK_MS = 15_000;

type Meta = Record<string, { sig: string; at: string }>;
type Row = { key: string; data: { value?: unknown } | null; updated_at: string };

/* ---------- small helpers ---------- */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${text.length.toString(36)}.${(h >>> 0).toString(36)}`;
}
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch { return false; }
};
const parse = (raw: string | null): unknown => { if (raw === null) return null; try { return JSON.parse(raw); } catch { return raw; } };
const serialise = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
const isEmpty = (value: unknown) => value === null || value === undefined || value === '' ||
  (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value as object).length);
const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Both copies changed: keep everything from the account, plus what only this browser has. */
function merge(remote: unknown, local: unknown): unknown {
  if (Array.isArray(remote) && Array.isArray(local)) {
    const keyOf = (item: unknown) => (isPlainObject(item) && typeof item.id === 'string' ? `id:${item.id}` : `v:${JSON.stringify(item)}`);
    const known = new Set(remote.map(keyOf));
    return [...remote, ...local.filter(item => !known.has(keyOf(item)))];
  }
  if (isPlainObject(remote) && isPlainObject(local)) return { ...remote, ...local };
  return isEmpty(local) ? remote : local;
}
const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/* ---------- the sync session ---------- */
class LibrarySync {
  private meta: Meta;
  private lastRaw = new Map<string, string | null>();
  private images: Promise<ImageStore> | null = null;
  private busy = false;
  private stopped = false;
  private dirty = new Set<string>();
  private timer = 0;

  constructor(private uid: string) {
    this.meta = (parse(read(metaKey(uid))) as Meta | null) ?? {};
  }

  private saveMeta() { write(metaKey(this.uid), JSON.stringify(this.meta)); }
  private store() { return (this.images ??= cloudImageStore()); }

  async start() {
    const previousOwner = read(OWNER_KEY);
    const { data, error } = await getSupabase().from(TABLE).select('key,data,updated_at').eq('owner_id', this.uid);
    if (error || this.stopped) return;
    const rows = new Map((data as Row[]).map(row => [row.key, row]));

    for (const lib of LOCAL_LIBRARIES) {
      const key = lib.key(this.uid);
      // A different account used this browser last: its unscoped libraries are not this account's.
      if (!lib.perAccount && previousOwner && previousOwner !== this.uid) {
        const row = rows.get(lib.name);
        const value = row ? (await this.unpack(row)) : null;
        write(key, value === null || value === undefined ? null : serialise(value));
        this.remember(lib.name, read(key), row?.updated_at);
        if (lib.event) window.dispatchEvent(new Event(lib.event));
        continue;
      }
      await this.reconcileLocal(lib, key, rows.get(lib.name));
    }
    await this.reconcileFonts(rows.get(FONTS));
    await this.reconcileTips(rows.get(BRUSH_TIPS));
    write(OWNER_KEY, this.uid);
    this.saveMeta();
    window.dispatchEvent(new Event('ceriga-account-library-change'));
    if (this.stopped) return;

    window.addEventListener('ceriga-font-library-change', this.onFonts);
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.onHide);
    this.timer = window.setInterval(() => void this.check(), TICK_MS);
  }

  stop() {
    this.stopped = true;
    window.clearInterval(this.timer);
    window.removeEventListener('ceriga-font-library-change', this.onFonts);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.onHide);
  }

  private onFonts = () => { this.dirty.add(FONTS); };
  private onHide = () => { if (document.visibilityState === 'hidden') void this.check(); };

  private remember(name: string, raw: string | null, at?: string) {
    this.lastRaw.set(name, raw);
    this.meta[name] = { sig: hash(raw ?? ''), at: at ?? this.meta[name]?.at ?? '' };
  }

  private async unpack(row: Row): Promise<unknown> {
    if (!row.data) return null;
    const restored = await unpackProjectState(row.data as Record<string, unknown>, await this.store());
    return (restored as { value?: unknown }).value ?? null;
  }

  private async push(name: string, value: unknown): Promise<string | null> {
    const data = await packProjectState({ value }, await this.store());
    const { data: saved, error } = await getSupabase().from(TABLE)
      .upsert({ owner_id: this.uid, key: name, data, updated_at: new Date().toISOString() })
      .select('updated_at').single();
    if (error) throw error;
    return (saved as { updated_at: string }).updated_at;
  }

  private async reconcileLocal(lib: LocalLibrary, key: string, row: Row | undefined) {
    const raw = read(key);
    const known = this.meta[lib.name];
    const localChanged = !known || hash(raw ?? '') !== known.sig;
    const remoteChanged = !!row && (!known || row.updated_at > known.at);
    try {
      if (remoteChanged && row) {
        const remote = await this.unpack(row);
        const local = parse(raw);
        const next = localChanged && !isEmpty(local) ? merge(remote, local) : remote;
        const nextRaw = next === null || next === undefined ? null : serialise(next);
        if (nextRaw !== raw) { write(key, nextRaw); if (lib.event) window.dispatchEvent(new Event(lib.event)); }
        const stored = read(key);
        const at = localChanged && !isEmpty(local) && nextRaw !== serialise(remote) ? await this.push(lib.name, next) : row.updated_at;
        this.remember(lib.name, stored, at ?? row.updated_at);
      } else if (localChanged && raw !== null) {
        const at = await this.push(lib.name, parse(raw));
        this.remember(lib.name, raw, at ?? undefined);
      } else {
        this.lastRaw.set(lib.name, raw);
      }
    } catch { /* retried on the next check */ }
  }

  private async reconcileFonts(row: Row | undefined) {
    try {
      const local = await storedWorkspaceFonts(this.uid);
      if (row) {
        const remote = ((await this.unpack(row)) as WorkspaceFont[] | null) ?? [];
        await restoreWorkspaceFonts(this.uid, remote);
        const remoteIds = new Set(remote.map(font => font.id));
        if (local.some(font => !remoteIds.has(font.id))) { await this.pushFonts(); return; }
        this.meta[FONTS] = { sig: hash([...remoteIds].sort().join(',')), at: row.updated_at };
      } else if (local.length) {
        await this.pushFonts();
      }
    } catch { /* retried when fonts change */ }
  }

  private async pushFonts() {
    const fonts = await storedWorkspaceFonts(this.uid);
    const sig = hash(fonts.map(font => font.id).sort().join(','));
    if (this.meta[FONTS]?.sig === sig) return;
    const at = await this.push(FONTS, fonts);
    if (at) this.meta[FONTS] = { sig, at };
  }

  private async reconcileTips(row: Row | undefined) {
    try {
      const localIds = await brushTipIds();
      if (row) {
        const remote = ((await this.unpack(row)) as { id: string; dataUrl: string }[] | null) ?? [];
        for (const tip of remote) {
          if (!tip?.id || !tip.dataUrl?.startsWith('data:') || localIds.includes(tip.id)) continue;
          await restoreBrushTip(tip.id, await (await fetch(tip.dataUrl)).blob());
        }
        const remoteIds = new Set(remote.map(tip => tip.id));
        if (localIds.some(id => !remoteIds.has(id))) { await this.pushTips(); return; }
        this.meta[BRUSH_TIPS] = { sig: hash([...new Set([...localIds, ...remoteIds])].sort().join(',')), at: row.updated_at };
      } else if (localIds.length) {
        await this.pushTips();
      }
    } catch { /* retried on the next check */ }
  }

  private async pushTips() {
    const tips = await storedBrushTips();
    const sig = hash(tips.map(tip => tip.id).sort().join(','));
    if (this.meta[BRUSH_TIPS]?.sig === sig) return;
    const value = await Promise.all(tips.map(async tip => ({ id: tip.id, dataUrl: await blobToDataUrl(tip.blob) })));
    const at = await this.push(BRUSH_TIPS, value);
    if (at) this.meta[BRUSH_TIPS] = { sig, at };
  }

  /** Push anything that changed in this browser since the last sync. */
  private async check() {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      for (const lib of LOCAL_LIBRARIES) {
        const raw = read(lib.key(this.uid));
        if (raw === this.lastRaw.get(lib.name)) continue;
        if (hash(raw ?? '') === this.meta[lib.name]?.sig) { this.lastRaw.set(lib.name, raw); continue; }
        try {
          const at = await this.push(lib.name, raw === null ? null : parse(raw));
          this.remember(lib.name, raw, at ?? undefined);
        } catch { /* retried on the next check */ }
      }
      if (this.dirty.delete(FONTS)) { try { await this.pushFonts(); } catch { this.dirty.add(FONTS); } }
      try {
        const ids = (await brushTipIds()).sort().join(',');
        if (this.meta[BRUSH_TIPS]?.sig !== hash(ids) && ids) await this.pushTips();
      } catch { /* retried on the next check */ }
      this.saveMeta();
    } finally {
      this.busy = false;
    }
  }
}

let active: LibrarySync | null = null;

/** Starts mirroring this account's libraries; returns a stop function. One session at a time. */
export function startAccountLibrarySync(uid: string): () => void {
  active?.stop();
  const session = new LibrarySync(uid);
  active = session;
  void session.start().catch(() => { /* offline: libraries stay in this browser until the next sign-in */ });
  return () => { session.stop(); if (active === session) active = null; };
}
