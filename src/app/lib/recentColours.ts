import { useEffect, useState } from 'react';

/**
 * Colours the person has used, kept across the whole site.
 * A picker lists those used in the same section of the same project first, then the rest of that project, then any others.
 */
export type RecentColour = { hex: string; section: string; project: string; at: number };

export const RECENT_COLOURS_KEY = 'ceriga.recentColours.v1';
/** The sketch dock kept its own list before colours were shared; it still counts. */
const OLD_KEY = 'ceriga.sketch.recentColours';
const CHANGE = 'ceriga-recent-colours-change';
const KEPT = 80;
export const RECENT_SHOWN = 10;

const HEX = /^#[0-9A-F]{6}$/;
const clean = (hex: unknown) => { const value = typeof hex === 'string' ? hex.trim().toUpperCase() : ''; return HEX.test(value) ? value : null; };
const readList = (key: string): unknown[] => { try { const value = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; } };

export function recentColours(): RecentColour[] {
  const rows = readList(RECENT_COLOURS_KEY).flatMap(item => {
    const row = item as Partial<RecentColour> | null, hex = clean(row?.hex);
    return hex ? [{ hex, section: String(row?.section ?? ''), project: String(row?.project ?? ''), at: Number(row?.at) || 0 }] : [];
  });
  const old = readList(OLD_KEY).flatMap(item => { const hex = clean(item); return hex ? [{ hex, section: 'Artwork & Graphics', project: '', at: 0 }] : []; });
  return [...rows, ...old].sort((a, b) => b.at - a.at);
}

export function rankRecentColours(rows: RecentColour[], place: { section: string; project: string }, count = RECENT_SHOWN): string[] {
  const rank = (row: RecentColour) => row.project === place.project ? row.section === place.section ? 0 : 1 : row.section === place.section ? 2 : 3;
  return [...new Set(rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index).map(({ row }) => row.hex))].slice(0, count);
}

let place: { section: string; project: string } | null = null;
const here = () => place ?? { section: typeof location === 'undefined' ? '' : location.pathname.split('/')[1] ?? '', project: '' };

function save(rows: RecentColour[]) {
  const seen = new Set<string>();
  const next = rows.filter(row => { const key = `${row.hex}|${row.project}|${row.section}`; return !seen.has(key) && Boolean(seen.add(key)); }).slice(0, KEPT);
  try { localStorage.setItem(RECENT_COLOURS_KEY, JSON.stringify(next)); } catch { return; }
  window.dispatchEvent(new Event(CHANGE));
}

/** Tells the pickers which section and project they are being used in. */
export function useRecentColourPlace(section: string, project: string) {
  useEffect(() => {
    // A design gets its id at its first save: the colours already chosen in it go along.
    const draft = place?.project;
    if (draft?.startsWith('draft-') && draft !== project) {
      const rows = recentColours().filter(row => row.at);
      if (rows.some(row => row.project === draft)) save(rows.map(row => row.project === draft ? { ...row, project } : row));
    }
    place = { section, project };
    window.dispatchEvent(new Event(CHANGE));
  }, [section, project]);
  useEffect(() => () => { place = null; }, []);
}

let pending: RecentColour | null = null, timer = 0, held = false, watching = false;
function watchPointer() {
  if (watching) return;
  watching = true;
  document.addEventListener('pointerdown', () => { held = true; }, true);
  for (const end of ['pointerup', 'pointercancel']) document.addEventListener(end, () => { held = false; }, true);
}

export function keepPendingColour() {
  window.clearTimeout(timer);
  const row = pending;
  pending = null;
  if (row) save([row, ...recentColours().filter(item => item.at)]);
}

/**
 * Notes a colour as used. Dragging through a spectrum passes hundreds of colours, so only the one settled on is kept:
 * when the picker closes, or a moment after the last change for a picker that stays on the page.
 */
export function noteColour(value: string, when: 'close' | 'settle' | 'now' = 'now') {
  const hex = clean(value);
  if (!hex) return;
  pending = { hex, ...here(), at: Date.now() };
  window.clearTimeout(timer);
  if (when === 'now') return keepPendingColour();
  if (when === 'close') return;
  watchPointer();
  const settle = () => { if (held) timer = window.setTimeout(settle, 400); else keepPendingColour(); };
  timer = window.setTimeout(settle, 900);
}

/** The colours to offer. Swatches never move under the pointer: a new colour joins at the front, the rest keep their place. */
export function useRecentColours(count = RECENT_SHOWN) {
  const [shown, setShown] = useState(() => ({ at: here(), list: rankRecentColours(recentColours(), here(), count) }));
  useEffect(() => {
    const update = () => setShown(old => {
      const at = here(), list = rankRecentColours(recentColours(), at, count);
      if (at.section !== old.at.section || at.project !== old.at.project) return { at, list };
      const added = list.filter(hex => !old.list.includes(hex));
      return added.length ? { at, list: [...added, ...old.list].slice(0, count) } : old;
    });
    update();
    window.addEventListener(CHANGE, update);
    window.addEventListener('ceriga-account-library-change', update);
    return () => { window.removeEventListener(CHANGE, update); window.removeEventListener('ceriga-account-library-change', update); };
  }, [count]);
  return shown.list;
}
