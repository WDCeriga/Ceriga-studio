import { useSyncExternalStore } from 'react';
import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { mapShapePath, shapeWorldPath } from './artworkPathOperations';
import type { ShapePath } from './shapeGeometry';

/**
 * The outline of live words, so they can clip and cut other artwork without being converted first.
 * Fonts load in the background: the first ask returns the last known outline (or nothing) and everyone listening is told when it is ready.
 */
type Outline = { path: ShapePath; width: number; height: number };
const outlines = new Map<string, Outline | null>(), loading = new Map<string, Promise<void>>(), latest = new Map<string, Outline>(), listeners = new Set<() => void>();
let version = 0;
/** Only what changes the letters themselves: moving, turning or recolouring words keeps their outline. */
const keyOf = (element: DesignElement) => JSON.stringify({ ...element, id: '', x: 0, y: 0, rotation: 0, color: '', opacity: 100, hidden: undefined, locked: undefined, layerName: undefined, textEffects: undefined, inkWear: undefined, artworkFade: undefined, artworkFinish: undefined, clipToArtworkId: undefined, clipToArtworkIds: undefined, artworkClipPaths: undefined, cutOut: undefined, artworkCutPaths: undefined, artworkBlendMode: undefined });

function load(element: DesignElement, key: string, fonts?: { family: string; dataUrl: string }[]) {
  const started = loading.get(key); if (started) return started;
  const task = (async () => {
    try {
      const [{ outlineLettering }, library] = await Promise.all([import('./editableLettering'), fonts ? null : import('../components/builder/printsStudio/designLibrary')]);
      const still = { ...element, x: 0, y: 0, rotation: 0 } as DesignElement, patch = await outlineLettering(still, fonts ?? library!.loadFontLibrary());
      const outline = { path: shapeWorldPath({ ...still, ...patch, type: 'shape', shapeFilled: true, borderWidth: 0 } as DesignElement), width: element.width, height: element.height };
      if (outlines.size > 120) outlines.delete(outlines.keys().next().value!);
      outlines.set(key, outline); latest.set(element.id, outline);
    } catch { outlines.set(key, null); }
    loading.delete(key); version++; listeners.forEach(tell => tell());
  })();
  loading.set(key, task);
  return task;
}

/** The words' outline where they stand now, or null while the font is still loading. */
export function textWorldPath(element: DesignElement): ShapePath | null {
  const key = keyOf(element), found = outlines.get(key);
  if (found === undefined) void load(element, key);
  const outline = found ?? latest.get(element.id); if (!outline) return null;
  // While words are being resized the last outline is stretched to fit, then replaced.
  const sx = found ? 1 : element.width / Math.max(1, outline.width), sy = found ? 1 : element.height / Math.max(1, outline.height), angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return mapShapePath(outline.path, p => ({ x: element.x + p.x * sx * cos - p.y * sy * sin, y: element.y + p.x * sx * sin + p.y * sy * cos }));
}
/** Waits for every word that clips or cuts something, so an export never misses one. */
export async function readyTextOutlines(elements: DesignElement[], fonts?: { family: string; dataUrl: string }[]): Promise<void> {
  const wanted = new Set(elements.flatMap(element => [...(element.clipToArtworkIds ?? []), ...(element.clipToArtworkId ? [element.clipToArtworkId] : []), ...(element.cutOut?.ids ?? [])]));
  await Promise.all(elements.flatMap(element => {
    const words = wanted.has(element.id) ? (function find(item: DesignElement): DesignElement[] { return item.type === 'text' ? [item] : item.type === 'group' ? (item.children ?? []).flatMap(find) : []; })(element) : [];
    return [...words.filter(item => outlines.get(keyOf(item)) === undefined).map(item => load(item, keyOf(item), fonts)), ...(element.children ? [readyTextOutlines(element.children, fonts)] : [])];
  }));
}
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
/** Redraws the caller when an outline arrives. */
export const useTextOutlines = () => useSyncExternalStore(subscribe, () => version, () => version);
