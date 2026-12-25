import { useSyncExternalStore } from 'react';
import type { RetouchKind } from '../../../../lib/imageRetouch';

/** The retouch brush in the hand. Kept while the app is open, never saved. */
export type RetouchTool = { kind: RetouchKind; /** Percent of the longest edge. */ size: number; strength: number; /** Where cloning copies from, once chosen. */ source?: { x: number; y: number }; offset?: [number, number]; picking?: boolean; /** Shows the picture before retouching while held. */ before?: boolean };
let state: RetouchTool = { kind: 'heal', size: 8, strength: 80 };
const listeners = new Set<() => void>();
export function setRetouchTool(patch: Partial<RetouchTool>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); }
export const getRetouchTool = () => state;
export const useRetouchTool = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getRetouchTool, getRetouchTool);
