import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getSupabase } from './supabaseClient';
import { FABRIC_LIBRARY } from '../data/garmentFabrics';
import { ORDER_SIZE_KEYS } from '../data/builderSteps';
import { garmentLabel } from './appOverview';
import type { ProjectListItem } from './projectsDb';

/**
 * Drops: a named group of projects released together ("SS27", "Winter capsule"), with the prices a brand
 * shows shops and investors. Local-first like the Brand Kit; mirrored to the `drops` table when it exists.
 * A drop only points at projects by id, so a project can sit in several drops and is never copied.
 */
export type DropPiece = {
  projectId: string;
  /** Prices in cents, entered by the brand. Never derived or invented. */
  wholesaleCents?: number;
  retailCents?: number;
  /** Shown on the line sheet under the piece. */
  note?: string;
};

export type Drop = {
  id: string;
  name: string;
  /** Free text: "SS27", "Autumn 2027". */
  season?: string;
  /** Free text: "March 2027". */
  launch?: string;
  currency: 'EUR' | 'GBP' | 'USD';
  /** Line sheet terms, e.g. "Minimum order 6 units per style". */
  terms?: string;
  pieces: DropPiece[];
  createdAt: string;
  updatedAt: string;
};

type Store = { drops: Drop[] };

const EVENT = 'ceriga:drops';
const keyFor = (scope: string) => `ceriga.drops:${scope}`;
const scopeOf = (userId: string | null | undefined) => (userId ? `user:${userId}` : 'guest');
const now = () => new Date().toISOString();

function read(scope: string): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(keyFor(scope)) ?? 'null') as Store | null;
    if (parsed && Array.isArray(parsed.drops)) return { drops: parsed.drops.map((d) => ({ ...d, currency: d.currency ?? 'EUR', pieces: d.pieces ?? [] })) };
  } catch { /* fall through */ }
  return { drops: [] };
}

function write(scope: string, store: Store) {
  localStorage.setItem(keyFor(scope), JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: scope }));
}

let cloudMissing = false;
const missing = (error: unknown) => { const code = (error as { code?: string })?.code; return code === '42P01' || code === 'PGRST205' || code === 'PGRST204'; };

async function pushCloud(userId: string, drop: Drop | null, removedId?: string) {
  if (cloudMissing) return;
  try {
    const supabase = getSupabase();
    if (removedId) { const { error } = await supabase.from('drops').delete().eq('id', removedId); if (error) throw error; }
    if (drop) {
      const { error } = await supabase.from('drops').upsert({ id: drop.id, owner_id: userId, name: drop.name, data: { season: drop.season, launch: drop.launch, currency: drop.currency, terms: drop.terms, pieces: drop.pieces }, created_at: drop.createdAt, updated_at: drop.updatedAt });
      if (error) throw error;
    }
  } catch (error) { if (missing(error)) cloudMissing = true; }
}

async function pullCloud(userId: string): Promise<Drop[] | null> {
  if (cloudMissing) return null;
  try {
    const { data, error } = await getSupabase().from('drops').select('id,name,data,created_at,updated_at').eq('owner_id', userId);
    if (error) throw error;
    return (data ?? []).map((row) => {
      const d = (row.data ?? {}) as Partial<Drop>;
      return { id: row.id, name: row.name, season: d.season, launch: d.launch, currency: d.currency ?? 'EUR', terms: d.terms, pieces: d.pieces ?? [], createdAt: row.created_at, updatedAt: row.updated_at };
    });
  } catch (error) { if (missing(error)) cloudMissing = true; return null; }
}

/*
 * One shared copy per scope for the whole app: every card's menu, the strip and the drop page read the same
 * list, so opening Projects reads storage once and asks the cloud once (not once per card).
 */
const shared = new Map<string, Drop[]>();
const pulled = new Map<string, number>();
const PULL_FRESH_MS = 60_000;
const sortDrops = (drops: Drop[]) => [...drops].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
function sharedDrops(scope: string): Drop[] {
  let drops = shared.get(scope);
  if (!drops) { drops = sortDrops(read(scope).drops); shared.set(scope, drops); }
  return drops;
}
if (typeof window !== 'undefined') {
  window.addEventListener(EVENT, (event) => { const scope = (event as CustomEvent).detail as string; shared.set(scope, sortDrops(read(scope).drops)); });
  window.addEventListener('storage', (event) => { if (event.key?.startsWith('ceriga.drops:')) { const scope = event.key.slice('ceriga.drops:'.length); shared.set(scope, sortDrops(read(scope).drops)); window.dispatchEvent(new CustomEvent(EVENT, { detail: scope })); } });
}
function pullOnce(userId: string, scope: string) {
  const last = pulled.get(scope);
  if (last && Date.now() - last < PULL_FRESH_MS) return;
  pulled.set(scope, Date.now());
  void pullCloud(userId).then((remote) => {
    if (!remote?.length) return;
    const local = read(scope).drops;
    const merged = remote.map((r) => { const l = local.find((d) => d.id === r.id); return l && Date.parse(l.updatedAt) > Date.parse(r.updatedAt) ? l : r; });
    const next = [...merged, ...local.filter((l) => !remote.some((r) => r.id === l.id))];
    if (JSON.stringify(next) !== JSON.stringify(local)) write(scope, { drops: next });
  });
}

/** The signed-in brand's drops (or this device's, for guests), newest first. */
export function useDrops() {
  const { user, authReady } = useAuth();
  const userId = user?.id ?? null;
  const scope = scopeOf(userId);
  const [drops, setDrops] = useState<Drop[]>(() => sharedDrops(scope));

  useEffect(() => {
    setDrops(sharedDrops(scope));
    const on = (event: Event) => { if ((event as CustomEvent).detail === scope) setDrops(sharedDrops(scope)); };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [scope]);

  useEffect(() => {
    if (authReady && userId) pullOnce(userId, scope);
  }, [authReady, userId, scope]);

  const save = useCallback((drop: Drop) => {
    const next = { ...drop, updatedAt: now() };
    const current = read(scope).drops;
    write(scope, { drops: current.some((d) => d.id === next.id) ? current.map((d) => (d.id === next.id ? next : d)) : [next, ...current] });
    if (userId) void pushCloud(userId, next);
    return next;
  }, [scope, userId]);

  const create = useCallback((name: string, projectIds: string[] = []) => save({
    id: crypto.randomUUID(), name: name.trim() || 'New collection', currency: 'EUR',
    pieces: projectIds.map((projectId) => ({ projectId })), createdAt: now(), updatedAt: now(),
  }), [save]);

  const update = useCallback((id: string, change: (drop: Drop) => Drop) => {
    const drop = read(scope).drops.find((d) => d.id === id);
    return drop ? save(change(drop)) : null;
  }, [scope, save]);

  const remove = useCallback((id: string) => {
    write(scope, { drops: read(scope).drops.filter((d) => d.id !== id) });
    if (userId) void pushCloud(userId, null, id);
  }, [scope, userId]);

  const addPieces = useCallback((id: string, projectIds: string[]) => update(id, (d) => ({
    ...d, pieces: [...d.pieces, ...projectIds.filter((p) => !d.pieces.some((x) => x.projectId === p)).map((projectId) => ({ projectId }))],
  })), [update]);

  return { drops, create, update, remove, addPieces, save };
}

/* ---------------- What a line sheet says about a piece ---------------- */

export type PieceFacts = {
  type: string;
  fabric: string | null;
  colourways: { name: string; hex: string }[];
  sizes: string | null;
};

type SavedState = {
  colors?: { hex?: string; pantone?: string }[];
  savedColourways?: { name?: string; design?: { colors?: { hex?: string }[] } }[];
  fabricAssignments?: { garmentDefault?: string };
  fabricType?: string;
  gsm?: string | number;
  orderQuantities?: { sample?: { bySize?: Record<string, number> }; bulkRuns?: { bySize?: Record<string, number> }[] };
};

const SIZE_LABEL: Record<string, string> = { xs: 'XS', s: 'S', m: 'M', l: 'L', xl: 'XL', xxl: 'XXL' };

/** Facts read from the saved project only. Missing facts stay missing; the sheet never fills gaps with guesses. */
export function pieceFacts(project: ProjectListItem): PieceFacts {
  const s = (project.state ?? {}) as SavedState;
  const fabric = FABRIC_LIBRARY.find((f) => f.id === s.fabricAssignments?.garmentDefault) ?? FABRIC_LIBRARY.find((f) => f.id === s.fabricType);
  const gsm = s.gsm ? Number(s.gsm) : fabric?.gsm;
  const fabricText = fabric ? `${fabric.name}, ${fabric.composition}${gsm ? `, ${gsm} gsm` : ''}` : s.fabricType ? s.fabricType.replaceAll('-', ' ') : null;

  const saved = (s.savedColourways ?? []).map((c) => ({ name: c.name ?? 'Colourway', hex: c.design?.colors?.[0]?.hex ?? '' })).filter((c) => /^#[0-9a-f]{6}$/i.test(c.hex));
  const main = s.colors?.[0]?.hex;
  const colourways = saved.length ? saved : main ? [{ name: s.colors?.[0]?.pantone ? `Pantone ${s.colors[0].pantone}` : 'Main colour', hex: main }] : [];

  const q = s.orderQuantities;
  const used = ORDER_SIZE_KEYS.filter((k) => (q?.sample?.bySize?.[k] ?? 0) > 0 || (q?.bulkRuns ?? []).some((r) => (r.bySize?.[k] ?? 0) > 0));
  const sizes = used.length > 1 ? `${SIZE_LABEL[used[0]]}–${SIZE_LABEL[used[used.length - 1]]}` : used.length ? SIZE_LABEL[used[0]] : null;

  return { type: garmentLabel(project.garment_type), fabric: fabricText, colourways, sizes };
}

export const CURRENCY_SIGN: Record<Drop['currency'], string> = { EUR: '€', GBP: '£', USD: '$' };
export const money = (cents: number | undefined, currency: Drop['currency']) =>
  cents == null ? '' : `${CURRENCY_SIGN[currency]}${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** A short style code per piece for order forms: first letters of the drop + position. */
export const styleCode = (drop: Drop, index: number) =>
  `${(drop.season || drop.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'STY'}-${String(index + 1).padStart(2, '0')}`;
