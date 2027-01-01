import { BUTTON_COLOUR, BUTTON_SIZE, PLACKET_WIDTH, buttonStops, canOpenWithButtons, createButtonRow, isFullRow, opensCentreFront, rowLength } from './buttonRow';
import type { DetailBounds, GarmentDetail } from './garmentDetails';
import type { ImportedGarment } from './importedGarment';
import { constructionRegionsForView, type ConstructionRegion } from './importedConstructionRegions';
import { drawnZips } from './importedZips';
import { rings } from './importedRegionEdits';

/** Buttons or snaps the AI drew down the middle of a front, measured so they can really be done up and undone. */
export interface DrawnButtons {
  parts: string[];
  /** Changes when the garment is drawn again. */
  drawing: string;
  x: number;
  stops: number[];
  radius: number;
  width: number;
  /** Where a short placket ends. */
  bottom?: number;
  over: 'left' | 'right';
  snaps: boolean;
}
type Box = { minX: number; maxX: number; minY: number; maxY: number };
const ELSEWHERE = /\b(cuff|sleeve|pocket|epaulettes?|epaulets?|shoulder|side|tab|hood|flap|belt|back)\b/i;
const SNAP = /\b(snaps?|press[- ]?studs?|poppers?|fasteners?)\b/i;
const boxOf = (path: string): Box | undefined => {
  const points = rings(path).flat();
  if (!points.length) return undefined;
  return points.reduce<Box>((box, p) => ({ minX: Math.min(box.minX, p.X), maxX: Math.max(box.maxX, p.X), minY: Math.min(box.minY, p.Y), maxY: Math.max(box.maxY, p.Y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
};
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const known = new WeakMap<object, DrawnButtons | null>();
export function drawnButtons(garment: ImportedGarment | undefined): DrawnButtons | undefined {
  const data = garment && constructionRegionsForView(garment, 'front');
  if (!garment || !data) return undefined;
  if (!known.has(data)) {
    let found: DrawnButtons | undefined;
    try { found = measure(garment, data.regions, data.hardware as ConstructionRegion[]); } catch { /* Buttons that cannot be measured stay as drawn. */ }
    known.set(data, found ?? null);
  }
  return known.get(data) ?? undefined;
}

function measure(garment: ImportedGarment, regions: ConstructionRegion[], hardware: ConstructionRegion[]): DrawnButtons | undefined {
  const front = (item: ConstructionRegion) => Boolean(item?.id && item.path && (!item.view || item.view === 'front'));
  const seen = new Set<string>();
  const buttons = [...hardware, ...regions].filter(front).flatMap(item => {
    if (seen.has(item.id) || ELSEWHERE.test(item.label ?? '') || !(item.semanticType === 'button' || item.semanticType === 'rivet' && SNAP.test(item.label ?? ''))) return [];
    seen.add(item.id);
    const box = boxOf(item.path);
    if (!box) return [];
    const wide = box.maxX - box.minX, tall = box.maxY - box.minY;
    return wide >= 8 && tall >= 8 && wide <= 90 && tall <= 90 && Math.max(wide, tall) < Math.min(wide, tall) * 2.4
      ? [{ id: item.id, label: item.label ?? '', x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, size: Math.min(wide, tall) }] : [];
  });
  const column = (x: number) => buttons.filter(item => Math.abs(item.x - x) <= 24);
  const columns = buttons.map(item => column(item.x)).sort((a, b) => b.length - a.length), row = columns[0];
  if (!row || row.length < 2) return undefined;
  // Two rows side by side, as on a double-breasted coat, do not open along either of them.
  if (columns.some(other => other.length > 1 && !other.some(item => row.includes(item)))) return undefined;
  const x = middle(row.map(item => item.x)), cloth = regions.filter(item => front(item) && ['body', 'panel', 'placket'].includes(item.semanticType)).flatMap(item => { const box = boxOf(item.path); return box ? [{ type: item.semanticType, box }] : []; });
  if (!cloth.length) return undefined;
  const left = Math.min(...cloth.map(item => item.box.minX)), right = Math.max(...cloth.map(item => item.box.maxX));
  if (Math.abs(x - (left + right) / 2) > (right - left) * .1) return undefined;
  // Buttons on the flap over a zip: the zip is what opens the front.
  if (drawnZips(garment, 'front').some(zip => Math.abs((zip.start.x + zip.end.x) / 2 - x) < 90 && Math.abs(zip.end.y - zip.start.y) > 200)) return undefined;
  const placket = cloth.filter(item => item.type === 'placket' && item.box.maxX - item.box.minX < 160 && item.box.minX < x && item.box.maxX > x).sort((a, b) => b.box.maxY - b.box.minY - (a.box.maxY - a.box.minY))[0];
  // Without a placket of its own, the front that lies on top ends a little to one side of the buttons.
  const edges = cloth.flatMap(({ box }) => [{ at: box.minX, over: 'right' as const }, { at: box.maxX, over: 'left' as const }]).filter(edge => { const away = edge.over === 'right' ? x - edge.at : edge.at - x; return away > 12 && away < 60; }).sort((a, b) => Math.abs(b.at - x) - Math.abs(a.at - x));
  const width = clamp(placket ? placket.box.maxX - placket.box.minX : edges[0] ? Math.abs(edges[0].at - x) * 2 : 54, PLACKET_WIDTH.min, PLACKET_WIDTH.max);
  const sorted = [...row].sort((a, b) => a.y - b.y);
  return { parts: sorted.map(item => item.id), drawing: sorted.map(item => `${Math.round(item.x)},${Math.round(item.y)}`).join(' '), x, stops: sorted.map(item => item.y), radius: middle(row.map(item => item.size)) / 2, width,
    ...(placket ? { bottom: placket.box.maxY } : {}), over: edges[0]?.over ?? 'right', snaps: row.filter(item => SNAP.test(item.label)).length > row.length / 2 };
}

/** What can be changed about a row. While none of it has been, the AI's own drawing stays on screen. */
const look = (detail: GarmentDetail) => {
  const row = detail.buttonRow!;
  return JSON.stringify([detail.variant, detail.fill, detail.stitch, row.placket, row.end, row.hole, row.over, row.count, row.size, row.colour, row.piping, row.first, row.undone, row.stops, detail.opening?.width, isFullRow(detail) ? 0 : Math.round(rowLength(detail))]);
};
export const isRowAsDrawn = (detail: GarmentDetail) => Boolean(detail.buttonRow && detail.rowAsDrawn && !detail.hidden && !detail.buttonRow.motion && detail.rowAsDrawn === look(detail));

/** The drawn buttons a working row has taken the place of. */
export function replacedButtons(details: GarmentDetail[], view: 'front' | 'back'): Set<string> {
  return new Set(view === 'front' ? details.filter(detail => detail.buttonParts && !isRowAsDrawn(detail)).flatMap(detail => detail.buttonParts!) : []);
}
/** The drawing's lines without those buttons. */
export function withoutDrawnButtons(svg: string, garment: ImportedGarment, replaced: Set<string>): string {
  const data = replaced.size ? constructionRegionsForView(garment, 'front') : undefined;
  if (!data || !svg.includes('</svg>')) return svg;
  const paths = [...data.hardware as ConstructionRegion[], ...data.regions].filter(item => replaced.has(item.id) && item.path).map(item => item.path);
  const id = `drawn-buttons-${[...replaced].join('-').replace(/[^\w-]/g, '')}`;
  return svg.replace(/^([\s\S]*?<svg\b[^>]*>)([\s\S]*)<\/svg>\s*$/, (_all, head: string, body: string) =>
    `${head}<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048" style="mask-type:luminance"><rect width="2048" height="2048" fill="#fff"/><path d="${paths.join(' ')}" fill="#000" stroke="#000" stroke-width="12"/></mask></defs><g mask="url(#${id})">${body}</g></svg>`);
}

/** Gives drawn buttons their working row. Returns the same list when nothing is missing. */
export function withDrawnButtons(garment: ImportedGarment | undefined, details: GarmentDetail[], bounds: DetailBounds | undefined, colour: (id: string) => string | undefined): GarmentDetail[] {
  const drawn = drawnButtons(garment), stale = details.filter(detail => detail.buttonParts && detail.buttonDrawing !== drawn?.drawing);
  const kept = stale.length ? details.filter(detail => !stale.includes(detail)) : details;
  if (!drawn || kept.some(detail => detail.buttonParts) || !bounds?.imported || !canOpenWithButtons(bounds) || kept.some(detail => !detail.hidden && opensCentreFront(detail))) return kept;
  const bottom = bounds.hemY ?? bounds.maxY, last = drawn.stops.at(-1)!;
  const top = bounds.necklineY ?? bounds.minY, full = last > top + (bottom - top) * .7;
  const made = createButtonRow([...kept], bounds, full ? 'full' : 'henley'), opening = made.opening!;
  // Buttons above the neck seam, such as a collar's own, stay part of the drawing.
  const used = drawn.stops.map((y, i) => ({ y: y - opening.start.y, part: drawn.parts[i] })).filter(item => item.y > drawn.radius * .5);
  if (used.length < 2) return kept;
  const length = full ? opening.end.y - opening.start.y : Math.max(drawn.bottom ?? 0, last + drawn.width * .9) - opening.start.y;
  const near = Math.abs(drawn.x - opening.start.x) <= 12 ? opening.start.x : drawn.x, start = { x: near, y: opening.start.y }, end = { x: near, y: opening.start.y + length };
  const fill = colour(used[0].part);
  const detail: GarmentDetail = { ...made, selected: false, fill: fill && /^#[\da-f]{6}$/i.test(fill) ? fill : BUTTON_COLOUR, variant: drawn.snaps ? 'button-06' : 'button-02', name: full ? 'Button front' : 'Henley', buttonParts: used.map(item => item.part), buttonDrawing: drawn.drawing,
    opening: { ...opening, width: drawn.width, start, end, defaults: { ...opening.defaults, width: drawn.width, start, end } },
    buttonRow: { ...made.buttonRow!, over: drawn.over, count: used.length, stops: used.map(item => Math.round(item.y)), size: clamp(drawn.radius / (drawn.width * .31), BUTTON_SIZE.min, BUTTON_SIZE.max), undone: [] } };
  if (buttonStops(detail).length !== used.length) return kept;
  return [...kept, { ...detail, rowAsDrawn: look(detail) }];
}
