import { reachEdges, smoothSeam, surfaceLoops, trimToSurface } from './panellingTools';
import { signedArea } from './panellingGeometry';
import type { BoundaryLoop, PanelRegion, PanellingPoint, PanellingSeam } from './panellingTypes';

export type PartKind = 'body' | 'sleeve' | 'leg' | 'hood' | 'other';
type Line = { through: [number, number][]; curve?: boolean; pair?: boolean };
/** Positions are fractions of the part: across it, then along it. */
export type PanelLayout = { id: string; label: string; kinds: PartKind[]; lines: Line[] };

const across = (y: number): Line => ({ through: [[-.2, y], [1.2, y]] });
const down = (x: number): Line => ({ through: [[x, -.2], [x, 1.2]] });
const ALL: PartKind[] = ['body', 'sleeve', 'leg', 'hood', 'other'];
export const PANEL_LAYOUTS: PanelLayout[] = [
  { id: 'yoke', label: 'Yoke', kinds: ['body'], lines: [across(.2)] },
  { id: 'western', label: 'Western yoke', kinds: ['body'], lines: [{ through: [[-.05, .16], [.24, .3], [.5, .23], [.76, .3], [1.05, .16]], curve: true }] },
  { id: 'chest', label: 'Chest block', kinds: ['body'], lines: [across(.42)] },
  { id: 'chevron', label: 'Chevron', kinds: ['body'], lines: [{ through: [[-.2, .2], [.5, .5], [1.2, .2]] }] },
  { id: 'sides', label: 'Side panels', kinds: ['body'], lines: [{ ...down(.2), pair: true }] },
  { id: 'princess', label: 'Princess', kinds: ['body'], lines: [{ through: [[-.02, .26], [.2, .44], [.27, .66], [.24, 1.1]], curve: true, pair: true }] },
  { id: 'hourglass', label: 'Curved sides', kinds: ['body', 'leg'], lines: [{ through: [[-.04, .3], [.19, .64], [-.04, .98]], curve: true, pair: true }] },
  { id: 'raglan', label: 'Raglan', kinds: ['body'], lines: [{ through: [[.4, -.05], [.2, .16], [-.05, .36]], curve: true, pair: true }] },
  { id: 'half', label: 'Half & half', kinds: ALL, lines: [down(.5)] },
  { id: 'quarters', label: 'Quarters', kinds: ['body', 'other'], lines: [down(.5), across(.5)] },
  { id: 'thirds', label: 'Thirds', kinds: ['body', 'sleeve', 'leg', 'other'], lines: [across(1 / 3), across(2 / 3)] },
  { id: 'band', label: 'Band', kinds: ALL, lines: [across(.4), across(.54)] },
  { id: 'lower', label: 'Lower block', kinds: ['body', 'sleeve', 'leg', 'other'], lines: [across(.72)] },
  { id: 'diagonal', label: 'Diagonal', kinds: ALL, lines: [{ through: [[-.3, .9], [1.3, .3]] }] },
  { id: 'sash', label: 'Sash', kinds: ['body', 'leg', 'other'], lines: [{ through: [[-.3, .74], [1.3, .14]] }, { through: [[-.3, .96], [1.3, .36]] }] },
  { id: 'stripe', label: 'Long stripe', kinds: ['sleeve', 'leg', 'hood', 'other'], lines: [down(.4), down(.6)] },
  { id: 'upper', label: 'Upper block', kinds: ['sleeve', 'leg'], lines: [across(.36)] },
  { id: 'knee', label: 'Knee panel', kinds: ['leg'], lines: [across(.46), across(.64)] },
];

export function partKind(id: string, label = ''): PartKind {
  const name = `${id} ${label}`.toLowerCase();
  if (/hem|cuff|rib|neck|collar|waistband/.test(name)) return 'other';
  if (/sleeve/.test(name)) return 'sleeve';
  if (/leg|trouser|pant/.test(name)) return 'leg';
  if (/hood/.test(name)) return 'hood';
  return /^base\b|body|torso|front|back/.test(name) ? 'body' : 'other';
}
const twinId = (id: string) => id.replace(/(Left|Right)/, side => side === 'Left' ? 'Right' : 'Left');

type Frame = { at: (u: number, v: number) => PanellingPoint; tilted: boolean };
/** Sleeves hang at an angle, so their lines run along and across the sleeve, not the page. */
function partFrame(points: PanellingPoint[], guide: PanellingPoint[] | undefined, kind: PartKind, axis: number): Frame {
  let way = { x: 1, y: 0 };
  if (kind === 'sleeve') {
    const spread = guide ?? points, cx = spread.reduce((sum, p) => sum + p.x, 0) / spread.length, cy = spread.reduce((sum, p) => sum + p.y, 0) / spread.length;
    let xx = 0, xy = 0, yy = 0;
    for (const p of spread) { xx += (p.x - cx) ** 2; xy += (p.x - cx) * (p.y - cy); yy += (p.y - cy) ** 2; }
    const long = Math.atan2(2 * xy, xx - yy) / 2, angle = guide ? long : long + Math.PI / 2;
    way = { x: Math.cos(angle), y: Math.sin(angle) };
    if (way.x < 0) way = { x: -way.x, y: -way.y };
  }
  const along = { x: -way.y, y: way.x };
  const u = points.map(p => p.x * way.x + p.y * way.y), v = points.map(p => p.x * along.x + p.y * along.y);
  let left = Math.min(...u), right = Math.max(...u); const top = Math.min(...v), bottom = Math.max(...v);
  // Centre lines on a symmetrical body belong on the garment's own centre line.
  if (kind === 'body' && Math.abs((left + right) / 2 - axis) < 30) { const half = Math.max(right - axis, axis - left); left = axis - half; right = axis + half; }
  return { tilted: way.y !== 0, at: (across, down) => { const a = left + across * (right - left), b = top + down * (bottom - top); return { x: a * way.x + b * along.x, y: a * way.y + b * along.y }; } };
}

export type LayoutPart = { id: string; label: string; kind: PartKind; loops: BoundaryLoop[]; twin?: string; area: number };
/** The pieces a layout can go on, largest first; a left and right pair is offered once. */
export function layoutParts(boundaries: BoundaryLoop[], names: Record<string, string>): LayoutPart[] {
  const ids = [...new Set(boundaries.map(loop => loop.surfaceId ?? 'base'))];
  const parts = ids.map(id => {
    const loops = surfaceLoops(boundaries, id), label = names[id] ?? id;
    return { id, label, kind: partKind(id, label), loops, twin: twinId(id) !== id && ids.includes(twinId(id)) ? twinId(id) : undefined, area: loops.reduce((sum, loop) => sum + (loop.role === 'hole' ? -1 : 1) * Math.abs(signedArea(loop.points)), 0) };
  }).filter(part => part.area > 9000 && !/lining|inside|inner/i.test(part.id + part.label));
  return parts.filter(part => !(part.twin && /Right/.test(part.id))).sort((a, b) => Number(b.kind === 'body') - Number(a.kind === 'body') || b.area - a.area)
    .map(part => part.twin ? { ...part, label: part.label.replace(/^(left|right)\s+/i, '').replace(/^./, letter => letter.toUpperCase()) + 's' } : part);
}

export const layoutTag = (layout: string, part: string) => `${layout}@${part}`;
/** Editable seams for a layout on one part, trimmed to that part's own outline. */
export function layoutSeams(layout: PanelLayout, part: Pick<LayoutPart, 'id' | 'kind' | 'loops' | 'twin'>, boundaries: BoundaryLoop[], axis: number): PanellingSeam[] {
  const outer = part.loops.filter(loop => loop.role === 'outer').flatMap(loop => loop.points);
  if (outer.length < 3) return [];
  const cuff = part.kind === 'sleeve' ? surfaceLoops(boundaries, part.id.replace(/^sleeve/, 'sleeveHem')).flatMap(loop => loop.points) : [];
  const frame = partFrame(outer, part.id.startsWith('sleeve') && cuff.length > 5 ? cuff : undefined, part.kind, axis);
  return layout.lines.flatMap((line, index) => {
    const seam: PanellingSeam = { id: crypto.randomUUID(), label: layout.lines.length > 1 ? `${layout.label} ${index + 1}` : layout.label, parentSurfaceId: part.id, construction: 'standard', layout: layoutTag(layout.id, part.id),
      anchors: line.through.map(([u, v]) => ({ id: crypto.randomUUID(), handleMode: 'corner' as const, ...frame.at(u, v) })) };
    return trimToSurface(line.curve ? smoothSeam(seam) : seam, part.loops).map(piece => line.pair || part.twin ? { ...piece, mirrorLinked: true, mirrorGroupId: piece.id } : piece);
  });
}

/** The same panel lines on the other side of the garment. Seen from behind, left and right swap, so seams meet at the sides. */
export function seamsForOtherSide(seams: PanellingSeam[], boundaries: BoundaryLoop[], axis: number, view: 'front' | 'back'): PanellingSeam[] {
  const flip = (p: PanellingPoint) => ({ x: 2 * axis - p.x, y: p.y });
  const result: PanellingSeam[] = [];
  for (const seam of seams) {
    const id = crypto.randomUUID(), twin = seam.parentSurfaceId && twinId(seam.parentSurfaceId);
    const surface = twin && surfaceLoops(boundaries, twin).length ? twin : seam.parentSurfaceId && surfaceLoops(boundaries, seam.parentSurfaceId).length ? seam.parentSurfaceId : undefined;
    const copy: PanellingSeam = { ...seam, id, view, layout: undefined, mirrorGroupId: seam.mirrorLinked ? id : undefined, parentSurfaceId: surface,
      anchors: seam.anchors.map(anchor => ({ ...anchor, id: crypto.randomUUID(), ...flip(anchor), incoming: anchor.incoming && flip(anchor.incoming), outgoing: anchor.outgoing && flip(anchor.outgoing), boundaryId: undefined })) };
    const ends = [copy.anchors[0], copy.anchors[copy.anchors.length - 1]];
    // Two halves of one line either side of a front neckline meet again on a back that has no gap there.
    const partner = result.find(row => row.label.replace(/ \d+$/, '') === copy.label.replace(/ \d+$/, '') && row.parentSurfaceId === copy.parentSurfaceId && row.anchors.length === 2 && copy.anchors.length === 2 && row.anchors.every(anchor => Math.abs(anchor.y - ends[0].y) < 3) && Math.abs(ends[0].y - ends[1].y) < 3);
    if (partner) { const xs = [...partner.anchors, ...ends].map(anchor => anchor.x); partner.anchors = [{ ...partner.anchors[0], x: Math.min(...xs), incoming: undefined, outgoing: undefined }, { ...partner.anchors[1], x: Math.max(...xs), incoming: undefined, outgoing: undefined }]; }
    else result.push(copy);
  }
  if (!boundaries.length) return result;
  return result.flatMap(seam => { const loops = seam.parentSurfaceId ? surfaceLoops(boundaries, seam.parentSurfaceId) : boundaries; return trimToSurface(reachEdges(seam, boundaries, result), loops); });
}

// ---------------------------------------------------------------- colour blocking
const channel = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = (values: number[]) => '#' + values.map(value => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0')).join('');
const blend = (a: string, b: string, amount: number) => toHex(channel(a).map((value, i) => value + (channel(b)[i] - value) * amount));
function turnHue(hex: string, degrees: number, calm: number): string {
  const [r, g, b] = channel(hex).map(value => value / 255), high = Math.max(r, g, b), low = Math.min(r, g, b), light = (high + low) / 2, range = high - low;
  const hue = !range ? 210 : high === r ? 60 * (((g - b) / range + 6) % 6) : high === g ? 60 * ((b - r) / range + 2) : 60 * ((r - g) / range + 4);
  const strength = Math.min(.62, (range ? range / (1 - Math.abs(2 * light - 1)) : .3) * calm), h = (hue + degrees + 360) % 360, l = Math.max(.24, Math.min(.72, light)), c = (1 - Math.abs(2 * l - 1)) * strength, x = c * (1 - Math.abs(h / 60 % 2 - 1)), m = l - c / 2;
  return toHex(([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6]).map(value => (value + m) * 255));
}
export type ColourIdea = { id: string; label: string; colours: string[] };
export function colourIdeas(base: string): ColourIdea[] {
  const colour = /^#[\da-f]{6}$/i.test(base) ? base : '#808080', dark = channel(colour).reduce((sum, value) => sum + value, 0) < 300;
  return [
    { id: 'tonal', label: 'Tonal', colours: [colour, blend(colour, dark ? '#ffffff' : '#111111', .22), blend(colour, dark ? '#ffffff' : '#111111', .42)] },
    { id: 'ink', label: 'With black', colours: [colour, '#1b1b1b', blend(colour, '#1b1b1b', .5)] },
    { id: 'cream', label: 'With cream', colours: [colour, '#efe8da', blend(colour, '#efe8da', .5)] },
    { id: 'contrast', label: 'Contrast', colours: [colour, turnHue(colour, 180, .8), '#efe8da'] },
    { id: 'near', label: 'Neighbours', colours: [colour, turnHue(colour, 32, .9), turnHue(colour, -32, .9)] },
    { id: 'pop', label: 'Pop', colours: [colour, '#1b1b1b', turnHue(colour, 150, 1.6)] },
  ];
}
/** The matching panel on the other half of the garment, when its seams are mirrored. */
export function panelTwins(panel: PanelRegion, panels: PanelRegion[]): PanelRegion[] {
  const plain = (id: string) => id.replace(/:mirror$/, ''), seams = new Set(panel.seamIds.map(plain));
  if (!seams.size) return [];
  return panels.filter(row => row.id !== panel.id && Math.abs(row.area - panel.area) < panel.area * .03 && row.seamIds.length === panel.seamIds.length && row.seamIds.every(id => seams.has(plain(id))) && !row.seamIds.some(id => panel.seamIds.includes(id)));
}
/** Give every panel a colour that differs from the panels it touches. The largest keeps the garment colour. */
export function blockColours(panels: PanelRegion[], colours: string[]): Record<string, string> {
  const result: Record<string, string> = {}, picked = new Map<string, number>();
  for (const panel of [...panels].sort((a, b) => b.area - a.area)) {
    const twin = panelTwins(panel, panels).find(row => picked.has(row.id));
    const near = new Set(panels.filter(row => row.id !== panel.id && row.parentId === panel.parentId && row.seamIds.some(id => panel.seamIds.includes(id))).map(row => picked.get(row.id)));
    let index = twin ? picked.get(twin.id)! : 0;
    if (!twin) { while (near.has(index) && index < colours.length - 1) index++; if (near.has(index)) index = 0; }
    picked.set(panel.id, index); result[panel.id] = colours[index];
  }
  return result;
}
