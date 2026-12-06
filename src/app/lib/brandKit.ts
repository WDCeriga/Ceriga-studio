import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getSupabase } from './supabaseClient';

/**
 * Brand Kit store.
 * Local-first like the asset library: the kit is always kept in this browser (per account, or "guest"),
 * and, when signed in and the `brands` / `brand_items` tables exist, mirrored to Supabase.
 * Images are never copied in: logos, graphics and patterns point at asset projects by id.
 */

export type BrandItemKind = 'logo' | 'graphic' | 'pattern' | 'colour' | 'font' | 'label' | 'packaging';
export type LogoRole = 'primary' | 'secondary' | 'wordmark' | 'mark' | 'emblem';
export type ColourRole = 'primary' | 'secondary' | 'accent' | 'neutral';
export type TypeRole = 'display' | 'body' | 'label';

export type BrandItem = {
  id: string;
  kind: BrandItemKind;
  role?: string;
  name: string;
  /** Logos, graphics, patterns: the asset project this item points at. */
  assetId?: string;
  data: {
    hex?: string;
    /** A production reference (Pantone, TCX, a mill code) the brand typed in. Never generated. */
    reference?: string;
    /** Legacy: older kits stored a screen suggestion here. Read as "not confirmed". */
    referenceApprox?: boolean;
    /** The brand checked the reference against a physical swatch. Only then is it a production spec. */
    confirmed?: boolean;
    family?: string;
    /** Legacy free-text weights. */
    weights?: string;
    /** Type style: weight, size in px, tracking in em/1000, upper case. */
    weight?: number;
    size?: number;
    tracking?: number;
    upper?: boolean;
    /** Logo tile ground. */
    ground?: 'checker' | 'light' | 'dark' | 'brand';
    /** Logo versions: other asset projects for the same logo. */
    reversedAssetId?: string;
    /** Labels and packaging: the saved Labels Studio or Packaging project this points at. */
    projectId?: string;
    summary?: string;
  };
  version: number;
  sort: number;
  createdAt: string;
  updatedAt: string;
};

export type BrandProfile = {
  description?: string;
  website?: string;
  company?: string;
  address?: string;
  origin?: string;
  rn?: string;
  ca?: string;
};

export type BrandKit = {
  id: string;
  name: string;
  profile: BrandProfile;
  items: BrandItem[];
  createdAt: string;
  updatedAt: string;
};

type Store = { active: string | null; brands: BrandKit[] };

const EVENT = 'ceriga:brand';
const keyFor = (scope: string) => `ceriga.brand:${scope}`;
const scopeOf = (userId: string | null | undefined) => (userId ? `user:${userId}` : 'guest');
const now = () => new Date().toISOString();

function read(scope: string): Store {
  try {
    const raw = localStorage.getItem(keyFor(scope));
    const parsed = raw ? (JSON.parse(raw) as Store) : null;
    if (parsed && Array.isArray(parsed.brands)) return { ...parsed, brands: parsed.brands.map((b) => ({ ...b, items: (b.items ?? []).map(migrate) })) };
  } catch { /* fall through */ }
  return { active: null, brands: [] };
}

function write(scope: string, store: Store) {
  localStorage.setItem(keyFor(scope), JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: scope }));
}

export function activeBrand(store: Store): BrandKit | null {
  return store.brands.find((b) => b.id === store.active) ?? store.brands[0] ?? null;
}

export function newBrand(name: string): BrandKit {
  const t = now();
  return { id: crypto.randomUUID(), name: name.trim() || 'My brand', profile: {}, items: [], createdAt: t, updatedAt: t };
}

export function newItem(kind: BrandItemKind, fields: Partial<BrandItem> = {}): BrandItem {
  const t = now();
  return { id: crypto.randomUUID(), kind, name: '', data: {}, version: 1, sort: Date.now(), createdAt: t, updatedAt: t, ...fields };
}

/** A brand colour from a hex, with a suggested Pantone reference marked as approximate. */
/** A brand colour from a hex. No production reference is guessed: the brand adds one when it has it. */
export function colourItem(hex: string, fields: Partial<BrandItem> = {}): BrandItem {
  return newItem('colour', { name: fields.name ?? '', role: fields.role ?? 'neutral', data: { hex: hex.toUpperCase(), ...fields.data } });
}

/** A reference counts as a production spec only when typed in and confirmed against a swatch. */
export const confirmedReference = (item: BrandItem) => (item.data.reference && item.data.confirmed && !item.data.referenceApprox ? item.data.reference : '');

/** Older kits: "heading" fonts are now "display", and guessed references are dropped. */
function migrate(item: BrandItem): BrandItem {
  let next = item;
  if (item.kind === 'font' && item.role === 'heading') next = { ...next, role: 'display' };
  if (item.kind === 'colour' && item.data.referenceApprox) next = { ...next, data: { ...next.data, reference: undefined, referenceApprox: undefined, confirmed: false } };
  return next;
}

export const itemsOf = (kit: BrandKit | null, kind: BrandItemKind) =>
  (kit?.items ?? []).filter((i) => i.kind === kind).sort((a, b) => a.sort - b.sort);

/* ---------------- Cloud mirror (best effort) ---------------- */

let cloudMissing = false;

async function pushCloud(userId: string, kit: BrandKit) {
  if (cloudMissing) return;
  try {
    const supabase = getSupabase();
    const { error } = await supabase.from('brands').upsert({ id: kit.id, owner_id: userId, name: kit.name, profile: kit.profile, updated_at: kit.updatedAt });
    if (error) throw error;
    const rows = kit.items.map((i) => ({ id: i.id, brand_id: kit.id, kind: i.kind, role: i.role ?? null, name: i.name, asset_id: i.assetId ?? null, data: i.data, version: i.version, sort: i.sort, updated_at: i.updatedAt }));
    if (rows.length) { const { error: e } = await supabase.from('brand_items').upsert(rows); if (e) throw e; }
    const ids = kit.items.map((i) => i.id);
    let del = supabase.from('brand_items').delete().eq('brand_id', kit.id);
    if (ids.length) del = del.not('id', 'in', `(${ids.join(',')})`);
    const { error: d } = await del; if (d) throw d;
  } catch (error) {
    // Tables not created yet (or offline): stay local for this session, silently.
    const code = (error as { code?: string })?.code;
    if (code === '42P01' || code === 'PGRST205' || code === 'PGRST204') cloudMissing = true;
  }
}

async function pullCloud(userId: string): Promise<BrandKit[] | null> {
  if (cloudMissing) return null;
  try {
    const supabase = getSupabase();
    const { data: brands, error } = await supabase.from('brands').select('id,name,profile,created_at,updated_at').eq('owner_id', userId).is('archived_at', null);
    if (error) throw error;
    if (!brands?.length) return [];
    const { data: items, error: e } = await supabase.from('brand_items').select('id,brand_id,kind,role,name,asset_id,data,version,sort,created_at,updated_at').in('brand_id', brands.map((b) => b.id)).is('archived_at', null);
    if (e) throw e;
    return brands.map((b) => ({
      id: b.id, name: b.name, profile: b.profile ?? {}, createdAt: b.created_at, updatedAt: b.updated_at,
      items: (items ?? []).filter((i) => i.brand_id === b.id).map((i) => migrate({ id: i.id, kind: i.kind, role: i.role ?? undefined, name: i.name, assetId: i.asset_id ?? undefined, data: i.data ?? {}, version: i.version, sort: i.sort, createdAt: i.created_at, updatedAt: i.updated_at } as BrandItem)),
    }));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === '42P01' || code === 'PGRST205') cloudMissing = true;
    return null;
  }
}

/* ---------------- Hook ---------------- */

/** The active brand kit for whoever is signed in (or this device, for guests). */
export function useBrandKit() {
  const { user, authReady } = useAuth();
  const userId = user?.id ?? null;
  const scope = scopeOf(userId);
  const [store, setStore] = useState<Store>(() => read(scope));

  useEffect(() => {
    setStore(read(scope));
    const on = (event: Event) => { if ((event as CustomEvent).detail === scope) setStore(read(scope)); };
    const onStorage = (event: StorageEvent) => { if (event.key === keyFor(scope)) setStore(read(scope)); };
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('storage', onStorage); };
  }, [scope]);

  // Signed in: take the cloud copy when it is newer.
  useEffect(() => {
    if (!authReady || !userId) return;
    let cancelled = false;
    void pullCloud(userId).then((remote) => {
      if (cancelled || !remote?.length) return;
      const local = read(scope);
      const merged = remote.map((r) => { const l = local.brands.find((b) => b.id === r.id); return l && Date.parse(l.updatedAt) > Date.parse(r.updatedAt) ? l : r; });
      const extra = local.brands.filter((l) => !remote.some((r) => r.id === l.id));
      write(scope, { active: local.active ?? merged[0]?.id ?? null, brands: [...merged, ...extra] });
    });
    return () => { cancelled = true; };
  }, [authReady, userId, scope]);

  const kit = activeBrand(store);

  /** Change the active kit (creating one if needed). Bumps the version of items that changed. */
  const update = useCallback((change: (kit: BrandKit) => BrandKit) => {
    const current = read(scope);
    const base = activeBrand(current) ?? newBrand('My brand');
    const next = { ...change(base), updatedAt: now() };
    next.items = next.items.map((item) => {
      const before = base.items.find((i) => i.id === item.id);
      return before && before !== item && JSON.stringify({ ...before, version: 0, updatedAt: '' }) !== JSON.stringify({ ...item, version: 0, updatedAt: '' })
        ? { ...item, version: before.version + 1, updatedAt: now() } : item;
    });
    const brands = current.brands.some((b) => b.id === next.id) ? current.brands.map((b) => (b.id === next.id ? next : b)) : [...current.brands, next];
    write(scope, { active: next.id, brands });
    if (userId) void pushCloud(userId, next);
    return next;
  }, [scope, userId]);

  const addItem = useCallback((item: BrandItem) => update((k) => ({ ...k, items: [...k.items, item] })), [update]);
  const patchItem = useCallback((id: string, patch: Partial<BrandItem>) => update((k) => ({ ...k, items: k.items.map((i) => (i.id === id ? { ...i, ...patch, data: { ...i.data, ...patch.data } } : i)) })), [update]);
  const removeItem = useCallback((id: string) => update((k) => ({ ...k, items: k.items.filter((i) => i.id !== id) })), [update]);
  /** Put `id` before `beforeId` (or last) among items of the same kind. */
  const moveItem = useCallback((id: string, beforeId: string | null) => update((k) => {
    const item = k.items.find((i) => i.id === id);
    if (!item) return k;
    const same = k.items.filter((i) => i.kind === item.kind && i.id !== id).sort((a, b) => a.sort - b.sort);
    const at = beforeId ? same.findIndex((i) => i.id === beforeId) : same.length;
    same.splice(at < 0 ? same.length : at, 0, item);
    const order = new Map(same.map((i, n) => [i.id, n + 1]));
    return { ...k, items: k.items.map((i) => (order.has(i.id) ? { ...i, sort: order.get(i.id)! } : i)) };
  }), [update]);

  return { kit, brands: store.brands, update, addItem, patchItem, removeItem, moveItem, userId, authReady };
}

/**
 * What a project took from the kit, and when. Applying copies assets into the project, so later kit changes never
 * reach it on their own; the stamp lets the project say "Brand Kit has changed since" and offer an update.
 */
export type BrandStamp = { brandId: string; brandName: string; appliedAt: string; items: { id: string; kind: BrandItemKind; version: number }[] };

export const brandStamp = (kit: BrandKit, items: BrandItem[]): BrandStamp => ({
  brandId: kit.id, brandName: kit.name, appliedAt: now(), items: items.map((i) => ({ id: i.id, kind: i.kind, version: i.version })),
});

/** Items in the kit that changed since a project applied them. */
export function changedSince(kit: BrandKit | null, stamp?: BrandStamp | null) {
  if (!kit || !stamp || stamp.brandId !== kit.id) return [];
  return stamp.items.filter((s) => { const now2 = kit.items.find((i) => i.id === s.id); return now2 && now2.version > s.version; });
}
