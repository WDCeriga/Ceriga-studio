import { TSHIRT_STITCH_OPTIONS, type StitchSettings, type TshirtStitching } from './tshirtStitching';
import { sewnInk, smoothRow, type SewnPoint } from './sewnStitch';
import { washedThread } from './garmentFades';
import { constructionColor } from '../lib/tshirtSvgUtils';

/** A line of stitching the customer drew. Points are fractions of the garment's own size, so it follows every size. */
export type StitchLine = { id: string; view: 'front' | 'back' | 'both'; points: SewnPoint[]; closed?: boolean; straight?: boolean; mirror?: boolean; hidden?: boolean; settings: StitchSettings };
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
export const MAX_STITCH_LINES = 40;

export function normaliseStitchLines(value: unknown): StitchLine[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_STITCH_LINES).flatMap(item => {
    const points = (Array.isArray(item?.points) ? item.points : []).filter((p: SewnPoint) => Number.isFinite(p?.x) && Number.isFinite(p?.y)).slice(0, 200).map((p: SewnPoint) => ({ x: Math.max(-.5, Math.min(1.5, p.x)), y: Math.max(-.5, Math.min(1.5, p.y)) }));
    return points.length > 1 && typeof item.id === 'string' ? [{ ...item, points, view: ['front', 'back', 'both'].includes(item.view) ? item.view : 'front', settings: item.settings && typeof item.settings === 'object' ? item.settings : {} }] : [];
  });
}
export const visibleStitchLines = (lines: unknown, view: 'front' | 'back') => normaliseStitchLines(lines).filter(line => !line.hidden && (line.view === view || line.view === 'both'));
export const linePoints = (line: Pick<StitchLine, 'points'>, bounds: Bounds, flip = false) => line.points.map(p => ({ x: bounds.minX + (flip ? 1 - p.x : p.x) * (bounds.maxX - bounds.minX), y: bounds.minY + p.y * (bounds.maxY - bounds.minY) }));
/** The drawn shape of a line, ready to sew along. */
export const lineRow = (line: StitchLine, bounds: Bounds, flip = false) => smoothRow(linePoints(line, bounds, flip), line.closed, line.straight);

export function stitchLineMarkup(line: StitchLine, bounds: Bounds, colour: string, fabric: string, threadFade = 0) {
  const tone = (value: string) => constructionColor(fabric, washedThread(value, threadFade)!);
  const own = line.settings.color ?? colour, rows = [false, ...(line.mirror ? [true] : [])].map(flip => sewnInk(lineRow(line, bounds, flip), line.settings, tone(own), { closed: line.closed, colour2: line.settings.color2 && tone(line.settings.color2) }));
  return { sewn: rows.map(row => row.sewn).join(''), loose: rows.map(row => row.loose).join('') };
}
/** Fewer points for a line drawn by hand, without losing its shape. */
export function simplifyLine(points: SewnPoint[], tolerance: number): SewnPoint[] {
  if (points.length < 3) return points;
  const a = points[0], b = points[points.length - 1], length = Math.hypot(b.x - a.x, b.y - a.y);
  let far = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], away = length ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length : Math.hypot(p.x - a.x, p.y - a.y);
    if (away > far) { far = away; at = i; }
  }
  return far <= tolerance ? [a, b] : [...simplifyLine(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplifyLine(points.slice(at), tolerance)];
}
/** One plain line about the stitching, for review pages. */
export function stitchingSummary(settings: TshirtStitching | undefined): string {
  if (!settings) return 'Single needle';
  if (settings.hidden) return 'No visible stitching';
  const own = settings.global ?? {}, name = TSHIRT_STITCH_OPTIONS.find(option => option.value === (own.style ?? 'standard'))?.label ?? 'Single needle', lines = normaliseStitchLines(settings.lines).filter(line => !line.hidden).length;
  return [name, own.color?.toUpperCase(), own.color2 && `second thread ${own.color2.toUpperCase()}`, settings.added?.length ? `${settings.added.length} extra seam${settings.added.length > 1 ? 's' : ''} topstitched` : '', lines ? `${lines} drawn line${lines > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
}
