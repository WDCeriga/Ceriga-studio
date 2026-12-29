import { LIBRARY_SHAPE_IDS, PARAMETRIC_SHAPES } from '../artwork-engine/geometry/shapes/registry';
export const ARTWORK_UPLOAD_DRAG_MIME='application/x-ceriga-upload';
import { PATTERN_CATALOG } from '../../../lib/patternCatalog';
import { shapeIsClosed, type ShapeGeometryElement } from '../../../lib/shapeGeometry';
import { patternAppearance, type PatternPatch } from '../../../lib/patternEditing';

export type StudioAssetKind = 'shape' | 'pattern' | 'distress';

export interface StudioAsset {
  id: string;
  label: string;
  kind: StudioAssetKind;
}

export const SHAPE_ASSETS: StudioAsset[] = [
  { id: 'circle', label: 'Circle', kind: 'shape' },
  { id: 'shield', label: 'Shield badge', kind: 'shape' },
  { id: 'shield-frame', label: 'Shield frame', kind: 'shape' },
  { id: 'swallowtail-ribbon', label: 'Swallowtail ribbon', kind: 'shape' },
  { id: 'arch-ribbon', label: 'Arch ribbon', kind: 'shape' },
  { id: 'hangtag', label: 'Hangtag', kind: 'shape' },
  { id: 'ticket-tag', label: 'Ticket tag', kind: 'shape' },
  { id: 'neck-label', label: 'Neck label', kind: 'shape' },
  { id: 'pennant', label: 'Pennant', kind: 'shape' },
  { id: 'racing-plate', label: 'Racing plate', kind: 'shape' },
  { id: 'speed-stripe', label: 'Speed stripes', kind: 'shape' },
  { id: 'utility-patch', label: 'Utility patch frame', kind: 'shape' },
  { id: 'measurement-tag', label: 'Measurement tag frame', kind: 'shape' },
  { id: 'location-pin', label: 'Location pin', kind: 'shape' },
  {id:'party-silhouette',label:'Party silhouette',kind:'shape'},
  {id:'tribal-sigil',label:'Tribal sigil',kind:'shape'},
  { id: 'ellipse', label: 'Ellipse', kind: 'shape' },
  { id: 'rect', label: 'Rectangle', kind: 'shape' },
  { id: 'line', label: 'Line', kind: 'shape' },
  { id: 'zigzag', label: 'Zigzag', kind: 'shape' },
  { id: 'squiggly', label: 'Squiggly', kind: 'shape' },
  { id: 'triangle', label: 'Triangle', kind: 'shape' },
  { id: 'star', label: 'Star', kind: 'shape' },
  { id: 'arrow', label: 'Arrow', kind: 'shape' },
  { id: 'polygon', label: 'Polygon', kind: 'shape' },
  { id: 'diamond', label: 'Diamond', kind: 'shape' },
  { id: 'rounded-rect', label: 'Rounded rectangle', kind: 'shape' },
  { id: 'arc', label: 'Arc', kind: 'shape' },
  { id: 'ring', label: 'Ring', kind: 'shape' },
  { id: 'semicircle', label: 'Half circle', kind: 'shape' },
  { id: 'cross', label: 'Plus', kind: 'shape' },
  { id: 'chevron', label: 'Chevron', kind: 'shape' },
  { id: 'trapezoid', label: 'Trapezoid', kind: 'shape' },
  { id: 'parallelogram', label: 'Parallelogram', kind: 'shape' },
  { id: 'heart', label: 'Heart', kind: 'shape' },
  { id: 'lightning-bolt', label: 'Lightning Bolt', kind: 'shape' },
  { id: 'crescent', label: 'Crescent', kind: 'shape' },
  { id: 'spiral', label: 'Spiral', kind: 'shape' },
  { id: 'wave', label: 'Wave', kind: 'shape' },
  { id: 'burst', label: 'Starburst', kind: 'shape' },
  { id: 'badge', label: 'Badge / Seal', kind: 'shape' },
  { id: 'speech-bubble', label: 'Speech Bubble', kind: 'shape' },
  { id: 'cloud', label: 'Cloud', kind: 'shape' },
  { id: 'blob', label: 'Blob', kind: 'shape' },
  { id: 'custom-polygon', label: 'Custom Polygon', kind: 'shape' },
  // Parametric fashion shapes from the Artwork engine registry (Phase 1).
  ...Object.values(PARAMETRIC_SHAPES).map(shape => ({ id: shape.id, label: shape.label, kind: 'shape' as const })),
];

/** The shapes on offer. SHAPE_ASSETS also names older ones that saved designs still use. */
export const LIBRARY_SHAPES: StudioAsset[] = LIBRARY_SHAPE_IDS.map(id => SHAPE_ASSETS.find(asset => asset.id === id)!);

export function canFillShape(element: ShapeGeometryElement) {
  return element.type === 'shape' && shapeIsClosed(element);
}

export const PATTERN_ASSETS: StudioAsset[] = PATTERN_CATALOG.map(({ id, label }) => ({ id, label, kind: 'pattern' }));

export const DISTRESS_ASSETS: StudioAsset[] = [
  { id: 'holes', label: 'Holes', kind: 'distress' },
  { id: 'abrasion', label: 'Abrasion', kind: 'distress' },
  { id: 'rips', label: 'Rips & tears', kind: 'distress' },
];

export const STUDIO_DRAG_MIME = 'application/x-ceriga-asset';

export function encodeStudioDrag(kind: StudioAssetKind, id: string, settings?: PatternPatch) {
  return JSON.stringify({ kind, id, ...(kind === 'pattern' && settings ? { settings: patternAppearance(settings) } : {}) });
}

type PatternDrag = {kind:'pattern';id:string;settings?:PatternPatch};
let activePatternDrag: PatternDrag | null = null;
/** Native drag data is protected during dragover; keep an in-app appearance snapshot. */
export function beginPatternDrag(transfer:DataTransfer,id:string,settings:PatternPatch) {
 const payload=encodeStudioDrag('pattern',id,settings);
 activePatternDrag={kind:'pattern',id,settings:patternAppearance(settings)};
 transfer.setData(STUDIO_DRAG_MIME,payload);transfer.setData('text/plain',payload);
 transfer.setData('application/x-ceriga-pattern',id);transfer.effectAllowed='copy';
 window.addEventListener('dragend',()=>{activePatternDrag=null;},{once:true});
}
export const getActivePatternDrag=()=>activePatternDrag;

export function decodeStudioDrag(raw: string | undefined | null): { kind: StudioAssetKind; id: string; settings?: PatternPatch } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { kind?: StudioAssetKind; id?: string; settings?: unknown };
    if (!parsed || ![...SHAPE_ASSETS, ...PATTERN_ASSETS, ...DISTRESS_ASSETS].some(asset => asset.kind === parsed.kind && asset.id === parsed.id)) return null;
    return { kind: parsed.kind!, id: parsed.id!, ...(parsed.kind === 'pattern' && parsed.settings ? { settings: patternAppearance(parsed.settings) } : {}) };
  } catch {
    return null;
  }
}

export function defaultStudioSize(kind: StudioAssetKind, id?: string): { width: number; height: number } {
  if (kind === 'shape' && (id === 'line' || id === 'zigzag' || id === 'squiggly' || id === 'wave')) {
    return { width: 120, height: id === 'line' ? 22 : 40 };
  }
  if (kind === 'shape') return { width: 88, height: 88 };
  if (kind === 'distress') return id === 'rips' ? {width:120,height:26} : id === 'holes' ? {width:36,height:30} : {width:90,height:60};
  return { width: 140, height: 90 };
}

export function defaultPatternCount(id: string) {
  if (id === 'checks' || id === 'dots') return 4;
  return 5;
}

export function patternDensityOptions(id: string): { value: number; label: string }[] | null {
  if (id === 'checks' || id === 'dots') {
    return [2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n} × ${n}` }));
  }
  if (id === 'stripes' || id === 'stripes-h' || id === 'diagonal') {
    return [3, 4, 5, 6, 8].map((n) => ({ value: n, label: `${n} lines` }));
  }
  return null;
}
