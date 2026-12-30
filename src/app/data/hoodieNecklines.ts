import type { HOODIE_NECKLINE_ARTWORK } from './hoodieNecklineArtwork';

let neckArtwork: typeof HOODIE_NECKLINE_ARTWORK | undefined;
export const hoodieNeckArtworkReady = () => Boolean(neckArtwork);
export async function loadHoodieNeckArtwork() {
  neckArtwork ??= (await import('./hoodieNecklineArtwork')).HOODIE_NECKLINE_ARTWORK;
}
export const hoodieNeckArtwork = (id: keyof typeof HOODIE_NECKLINE_ARTWORK) => neckArtwork?.[id];

export const HOODIE_NECKLINES = {
  crew: { id: 'crew', label: 'Crew neck', depth: 700, band: 40, pointed: false },
  'thin-crew': { id: 'thin-crew', label: 'Thin crew neck', depth: 692, band: 18, pointed: false },
  v: { id: 'v', label: 'V-neck', depth: 746, band: 36, pointed: true },
  'deep-v': { id: 'deep-v', label: 'Deep V-neck', depth: 817, band: 38, pointed: true },
  scoop: { id: 'scoop', label: 'Scoop neck', depth: 800, band: 30, pointed: false },
  polo: { id: 'polo', label: 'Polo collar', depth: 731, band: 36, pointed: false },
} as const;

export const HOODIE_PROFILES = [
  ['standard', 'Center seam'],
  ['seamless', 'Seamless hood'],
  ['three-panel', 'Three-panel'],
] as const;

export const HOODIE_POSITIONS = [['raised', 'Raised'], ['relaxed', 'Relaxed']] as const;

export const HOODIE_TYPES = [
  ['regular', 'Regular'],
  ['oversized', 'Oversized'],
  ['scuba', 'Scuba'],
] as const;

export function hoodieTypeOption(value?: string) {
  return HOODIE_TYPES.find(([id]) => id === value) ?? HOODIE_TYPES[0];
}

export function hoodiePositionOption(value?: string, legacyProfile?: string) {
  return HOODIE_POSITIONS.find(([id]) => id === value)
    ?? HOODIE_POSITIONS[legacyProfile === 'low' || legacyProfile === 'relaxed' ? 1 : 0];
}

export function hoodieProfileOption(value?: string) {
  return HOODIE_PROFILES.find(([id]) => id === value) ?? HOODIE_PROFILES[0];
}

export function hoodieNeckline(value?: string) {
  return HOODIE_NECKLINES[value as keyof typeof HOODIE_NECKLINES] ?? HOODIE_NECKLINES.crew;
}

export const HOODLESS_NECK_OFFSET = 14;
export const HOODLESS_NECK_Y = 605 + HOODLESS_NECK_OFFSET;

export function hoodieNeckCurve(depth: number, pointed: boolean, to: string) {
  return pointed ? `L 1024 ${depth} L ${to}` : `Q 1024 ${2 * depth - HOODLESS_NECK_Y} ${to}`;
}
