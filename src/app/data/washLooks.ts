import { defaultGarmentWash, type GarmentWash } from './garmentWash';
import { newFade, type GarmentFade } from './garmentFades';

/** One-tap finishes. Each is only a starting point: it sets the wash and adds fades that stay editable. */
export type WashLookKind = 'hoodie' | 'top' | 'trousers';
type Part = [look: GarmentFade['look'], patch: Partial<GarmentFade>];
type Look = { id: string; name: string; wash: Partial<GarmentWash>; fades: (kind: WashLookKind) => Part[]; printFade: number; threadFade: number };

const both = { view: 'both' as const };
/** Where the sun and wear land first on each garment: top of the hood, shoulders, thighs and knees. */
const exposed = (kind: WashLookKind, strength: number): Part[] => kind === 'trousers'
  ? [['sun', { ...both, x: .3, y: .36, width: .34, height: .5, strength, mirror: true }]]
  : [['sun', { ...both, x: .24, y: kind === 'hoodie' ? .4 : .2, width: .36, height: .3, strength, mirror: true, rotation: -24 }],
    ...(kind === 'hoodie' ? [['sun', { ...both, x: .5, y: .07, width: .36, height: .26, strength }] as Part] : [])];

export const WASH_LOOKS: Look[] = [
  { id: 'sunbaked', name: 'Sun-baked', wash: { type: 'vintage', intensity: 45, contrast: 40 }, fades: kind => exposed(kind, 75), printFade: 45, threadFade: 40 },
  { id: 'washed', name: 'Washed out', wash: { type: 'stone', intensity: 62, contrast: 45, tone: 55 }, fades: () => [['crease', { strength: 38, detail: 30 }]], printFade: 55, threadFade: 50 },
  { id: 'acid', name: 'Heavy acid', wash: { type: 'acid', intensity: 68, contrast: 60, noiseScale: 55 }, fades: () => [], printFade: 60, threadFade: 60 },
  { id: 'bleach', name: 'Bleach splash', wash: { type: 'vintage', intensity: 25, contrast: 35 }, fades: kind => [['splatter', { ...both, y: kind === 'trousers' ? .45 : .58, width: .85, height: .75, detail: 62 }]], printFade: 20, threadFade: 20 },
  { id: 'grunge', name: 'Grunge', wash: { type: 'mineral', intensity: 45, contrast: 55 }, fades: kind => [['tint', { strength: 55 }], ...exposed(kind, 35)], printFade: 50, threadFade: 45 },
  { id: 'dipped', name: 'Dipped', wash: { type: 'none' }, fades: kind => [['dip', { y: kind === 'trousers' ? .78 : .74 }]], printFade: 0, threadFade: 30 },
  { id: 'spiral', name: 'Tie dye', wash: { type: 'none' }, fades: kind => [['tiedye', { y: kind === 'hoodie' ? .6 : .48 }]], printFade: 0, threadFade: 30 },
  { id: 'worn', name: 'Worn denim', wash: { type: 'stone', intensity: 48, contrast: 55 }, fades: kind => kind === 'trousers'
    ? [['whiskers', { view: 'front', x: .3, y: .2, width: .32, height: .13 }], ['sanded', { view: 'front', x: .28, y: .56, width: .26, height: .24, mirror: true }], ['sanded', { view: 'front', x: .28, y: .34, width: .24, height: .34, mirror: true, strength: 45 }]]
    : [['sanded', { ...both, x: .5, y: .62, width: .52, height: .5, strength: 50 }], ['whiskers', { view: 'front', x: .13, y: .62, width: .18, height: .1, rotation: 20 }]], printFade: 45, threadFade: 30 },
];

export function applyWashLook(id: string, current: GarmentWash, kind: WashLookKind): GarmentWash {
  const look = WASH_LOOKS.find(item => item.id === id);
  if (!look) return current;
  const start = defaultGarmentWash();
  return { ...start, references: current.references, specification: { notes: current.specification?.notes ?? '', confirmed: false }, colour: current.colour, ...look.wash,
    mode: look.wash.type === 'acid' ? 'bleach' : 'natural', fades: look.fades(kind).map(([type, patch], index) => newFade(type, 'front', start.seed + index * 13, patch)), printFade: look.printFade, threadFade: look.threadFade };
}
/** Which one-tap look the garment still matches, if it was not changed since. */
export const isFinished = (wash: GarmentWash | undefined) => Boolean(wash && (wash.type !== 'none' || wash.fades?.length));
