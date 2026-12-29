import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { addLook, lookSettings, lookStack, MAX_LOOKS } from './imageFilters';
import { isMaterial, type MaterialId } from './printMaterials';
import { createShapeEffect, createTextEffect } from './textEffects';

/** One surface at a time for any kind of artwork: choosing another swaps it, and every other effect stays. */
export const takesMaterial = (element: DesignElement) => element.type === 'text' || element.type === 'image' || element.type === 'drawing' || element.type === 'shape';
export function materialOf(element: DesignElement): MaterialId | undefined {
  const ids: string[] = element.type === 'image' ? lookStack(element.imageFilter).map(look => look.id) : (element.type === 'text' ? element.textEffects : element.shapeEffects)?.map(effect => effect.type) ?? [];
  return ids.reverse().find(isMaterial) as MaterialId | undefined;
}
export function setMaterial(element: DesignElement, id: MaterialId | null): Partial<DesignElement> | null {
  if (element.locked || !takesMaterial(element)) return null;
  if (element.type === 'image') {
    const kept = lookStack(element.imageFilter).filter(look => !isMaterial(look.id)); if (id && kept.length >= MAX_LOOKS) return null;
    return { imageFilter: id ? addLook(lookSettings(kept), { id, intensity: 100 }) : lookSettings(kept) };
  }
  const text = element.type === 'text', kept = (text ? element.textEffects : element.shapeEffects)?.filter(effect => !isMaterial(effect.type)) ?? [];
  const next = id ? [...kept, { ...(text ? createTextEffect : createShapeEffect)(id), id: globalThis.crypto?.randomUUID?.() ?? `material-${id}` }] : kept;
  return text ? { textEffects: next } : { shapeEffects: next };
}
