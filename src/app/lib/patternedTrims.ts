import { useSyncExternalStore } from 'react';

/**
 * Trims (pockets, patches, cuffs and other garment details) that have a fabric pattern on them.
 * The pattern is blended onto the trim so its stitching and outline stay visible, so the trim
 * itself is drawn white underneath; otherwise a dark garment colour would darken the pattern.
 */
const sources = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();
let current: ReadonlySet<string> = new Set();

/** Marks a trim lying on a whole-garment pattern, which has to run across it. */
export const PATTERN_THROUGH = 'through:';

export function publishPatternedTrims(source: string, ids: Iterable<string> | null) {
  const next = new Set(ids ?? []);
  const before = sources.get(source);
  if (before && before.size === next.size && [...next].every(id => before.has(id))) return;
  if (next.size) sources.set(source, next); else sources.delete(source);
  current = new Set([...sources.values()].flatMap(set => [...set]));
  listeners.forEach(listener => listener());
}

export function usePatternedTrims() {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => current,
  );
}
