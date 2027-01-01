import { resolveStitchSettings, TSHIRT_STITCH_REGIONS, type StitchRegion, type StitchSettings, type TshirtStitching } from './tshirtStitching';

/** One-tap stitching. Each sets the thread for the whole garment; every seam stays editable afterwards. */
type Look = { id: string; name: string; settings: (dark: boolean) => StitchSettings; added: StitchRegion[] };
const every: StitchRegion[] = ['neckline', 'shoulder', 'side', 'hood', 'hoodSeam', 'pocket'];
export const STITCH_LOOKS: Look[] = [
  { id: 'clean', name: 'Clean', settings: dark => ({ style: 'standard', density: 12, color: dark ? '#8a8a88' : '#8f8d86' }), added: [] },
  { id: 'workwear', name: 'Workwear', settings: () => ({ style: 'double', density: 9, spacingMm: 6, color: '#d08a34', material: 'cotton', bartacks: true }), added: every },
  { id: 'sport', name: 'Sporty flatlock', settings: dark => ({ style: 'flatlock', density: 12, color: dark ? '#f2f2ef' : '#1f1f1d', color2: '#e2492f', material: 'polyester' }), added: every },
  { id: 'undone', name: 'Raw and undone', settings: dark => ({ style: 'exposedOverlock', density: 9, color: dark ? '#e9e3d4' : '#3b3a37', looseEnds: true, material: 'cotton' }), added: every },
  { id: 'hand', name: 'Hand stitched', settings: dark => ({ style: 'saddle', density: 9, color: dark ? '#efe6d2' : '#7a4a2b', material: 'cotton' }), added: every },
  { id: 'mended', name: 'Sashiko', settings: dark => ({ style: 'sashiko', density: 6, color: dark ? '#f4f1e8' : '#2f4a73', material: 'cotton' }), added: ['hood', 'side', 'shoulder', 'pocket'] },
  { id: 'blanket', name: 'Blanket edge', settings: dark => ({ style: 'blanket', density: 8, color: dark ? '#e8c04a' : '#b8452f', material: 'cotton' }), added: ['hood', 'neckline', 'pocket'] },
  { id: 'twotone', name: 'Two-tone', settings: dark => ({ style: 'double', density: 9, color: dark ? '#f2f2ef' : '#1f1f1d', color2: '#3f7fd6', sheen: 'shiny', material: 'polyester' }), added: every },
];
/** Everything a look may set, so one look never leaves traces of the last. */
const BLANK: StitchSettings = { style: 'standard', thread: 'regular', density: 10, spacingMm: 6, material: 'core-poly', color: undefined, color2: undefined, weight: undefined, sheen: undefined, bartacks: undefined, looseEnds: undefined };
export function applyStitchLook(id: string, current: TshirtStitching, darkFabric: boolean): TshirtStitching {
  const look = STITCH_LOOKS.find(item => item.id === id);
  if (!look) return current;
  const notes = resolveStitchSettings(current, 'bottom').notes, global = { ...BLANK, ...look.settings(darkFabric), ...(notes ? { notes } : {}) };
  return { ...current, hidden: false, global, added: [...look.added], ...Object.fromEntries(Object.keys(TSHIRT_STITCH_REGIONS).map(key => [key, { ...global }])) };
}
