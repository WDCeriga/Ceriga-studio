import { useSyncExternalStore } from 'react';

/** How the next touch on the picture chooses an area. Kept while the app is open, never saved. */
export type AreaTool = { tool: 'lasso' | 'box' | 'colour' | 'brush' | 'fade'; cut: boolean; tolerance: number; /** Percent of the longest edge. */ size: number; everywhere: boolean };
let state: AreaTool = { tool: 'lasso', cut: false, tolerance: 18, size: 6, everywhere: false };
const listeners = new Set<() => void>();
export function setAreaTool(patch: Partial<AreaTool>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); }
export const getAreaTool = () => state;
export const useAreaTool = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getAreaTool, getAreaTool);
