import { mixHex } from './garmentFades';
import type { StitchSettings, StitchStyle } from './tshirtStitching';

/*
 * Thread drawn as thread: every stitch is its own rounded strand with a shadow under it and light along it.
 * Used for decorative stitches, added seams and the lines customers draw themselves. Pure maths, no DOM.
 */
export type SewnPoint = { x: number; y: number };
type Strand = { d: string; second?: boolean; weight?: number };
/** Stitches only this engine can draw. */
export const SEWN_STYLES: StitchStyle[] = ['saddle', 'sashiko', 'blanket', 'exposedOverlock', 'overlock', 'flatlock'];
export const needsSewnInk = (settings: StitchSettings, style = settings.style ?? 'standard') => style !== 'none' && style !== 'piping' &&
  (SEWN_STYLES.includes(style) || Boolean(settings.color2 || settings.bartacks || settings.looseEnds || settings.sheen === 'shiny' || (settings.weight && settings.weight !== 1)));

const n = (value: number) => Math.round(value * 10) / 10;
const randomFrom = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

/** A smooth curve through the points, or straight sides between them. */
export function smoothRow(points: SewnPoint[], closed = false, straight = false): SewnPoint[] {
  const clean = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > .01);
  // A closed row may repeat its first point at the end.
  if (closed && clean.length > 3 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) < .01) clean.pop();
  if (clean.length < 2) return clean;
  if (straight) return closed ? [...clean, clean[0]] : clean;
  const at = (i: number) => closed ? clean[(i + clean.length) % clean.length] : clean[Math.max(0, Math.min(clean.length - 1, i))];
  const out: SewnPoint[] = [clean[0]];
  for (let i = 0; i < (closed ? clean.length : clean.length - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), steps = Math.max(1, Math.min(40, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / 5)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t, f = (k: 'x' | 'y') => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
      out.push({ x: f('x'), y: f('y') });
    }
  }
  return out;
}

function ruler(points: SewnPoint[]) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = at[at.length - 1];
  const spot = (distance: number): SewnPoint => {
    let low = 1, high = at.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (at[mid] < distance) low = mid + 1; else high = mid; }
    const a = points[low - 1], b = points[low], t = (distance - at[low - 1]) / (at[low] - at[low - 1] || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  return { total, place: (along: number, off = 0) => {
    const p = spot(along), a = spot(Math.max(0, along - 3)), b = spot(Math.min(total, along + 3)), length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - (b.y - a.y) / length * off, y: p.y + (b.x - a.x) / length * off };
  } };
}

/** How large each stitch is sewn on the garment: close to its real size, so it never looks oversized. */
export const sewnScale = (style: StitchStyle = 'standard') => SEWN_STYLES.includes(style) ? .6 : .8;

/** Every strand of one row, measured at full size and sewn at its scale. */
function strands(row: SewnPoint[], settings: StitchSettings, closed: boolean, thickness: number): { lines: Strand[]; loose: Strand[] } {
  const style = settings.style ?? 'standard', size = sewnScale(style), points = row.map(p => ({ x: p.x / size, y: p.y / size })), n = (value: number) => Math.round(value * size * 10) / 10;
  const { total, place } = ruler(points), lines: Strand[] = [], loose: Strand[] = [];
  if (total < 2) return { lines, loose };
  // Sashiko is sewn with far fewer, longer stitches than a machine seam.
  const usual = style === 'sashiko' ? 6 : 10, fine = usual / Math.max(4, Math.min(14, settings.density ?? usual)), gauge = Math.max(3, Math.min(10, settings.spacingMm ?? 6)) / 6;
  const at = (along: number, off: number) => { const p = place(along, off); return `${n(p.x)} ${n(p.y)}`; };
  const run = (stitch: number, gap: number, off: number, shift = 0, mark: Omit<Strand, 'd'> = {}, alternate = false) => {
    const count = Math.max(1, Math.round((total - shift) / ((stitch + gap) * fine))), step = (total - shift) / count, length = step * stitch / (stitch + gap), odd: string[] = ['', ''];
    for (let i = 0; i < count; i++) { const from = shift + i * step + (step - length) / 2; odd[alternate ? i % 2 : 0] += `M${at(from, off)}Q${at(from + length / 2, off)} ${at(from + length, off)}`; }
    lines.push({ ...mark, d: odd[0] }); if (odd[1]) lines.push({ ...mark, second: true, d: odd[1] });
  };
  const repeat = (pitch: number, draw: (from: number, step: number, index: number) => string) => {
    const count = Math.max(1, Math.round(total / (pitch * fine))), step = total / count; let d = '';
    for (let i = 0; i < count; i++) d += draw(i * step, step, i);
    return d;
  };
  const rail = (off: number, mark: Omit<Strand, 'd'> = {}) => { let d = ''; const count = Math.max(2, Math.ceil(total / 9)); for (let i = 0; i <= count; i++) d += (i ? 'L' : 'M') + at(total * i / count, off); lines.push({ ...mark, d }); };
  const two = Boolean(settings.color2);
  switch (style) {
    case 'double': run(9, 7, -4 * gauge); run(9, 7, 4 * gauge, 0, { second: two }); break;
    case 'triple': run(9, 7, -7 * gauge); run(9, 7, 0, 0, { second: two }); run(9, 7, 7 * gauge); break;
    case 'zigzag': lines.push({ d: repeat(13, (from, step, i) => `${i ? '' : 'M' + at(0, -4)}L${at(from + step / 2, 4)}L${at(from + step, -4)}`) }); break;
    case 'chain': lines.push({ d: repeat(17, (from, step) => `M${at(from, 0)}C${at(from + step * .3, 4.6)} ${at(from + step * .9, 4.4)} ${at(from + step * 1.08, 0)}C${at(from + step * .9, -4.4)} ${at(from + step * .3, -4.6)} ${at(from, 0)}`), weight: .85 }); break;
    case 'coverstitch': lines.push({ d: repeat(9, (from, step) => `M${at(from, -4 * gauge)}L${at(from + step, 4 * gauge)}`), second: two, weight: .55 }); run(8, 4, -4 * gauge); run(8, 4, 4 * gauge); break;
    case 'saddle': run(17, 7, 0, 0, { weight: 1.75 }, two); break;
    case 'sashiko': [-13, 0, 13].forEach((off, row) => run(15, 9, off * gauge, row % 2 ? 12 * fine : 0, { weight: 1.3, second: two && row === 1 })); break;
    case 'blanket': rail(0, { weight: 1.2 }); lines.push({ d: repeat(15, (from, step) => `M${at(from + step / 2, 0)}Q${at(from + step * .56, 9)} ${at(from + step / 2, 18)}`), weight: 1.2, second: two }); break;
    // Needle thread down the inside, loopers wrapping out to the cut edge and back.
    case 'overlock': case 'exposedOverlock': {
      const w = style === 'overlock' ? 6.5 : 11, pitch = style === 'overlock' ? 9 : 10;
      lines.push({ d: repeat(pitch, (from, step) => `M${at(from, -w)}C${at(from + step * .1, 0)} ${at(from + step * .2, w * .7)} ${at(from + step * .55, w)}C${at(from + step * .9, w * .7)} ${at(from + step * .8, 0)} ${at(from + step, -w)}`), second: two, weight: .8 });
      if (style === 'exposedOverlock') { lines.push({ d: repeat(pitch, (from, step) => `M${at(from, w)}Q${at(from + step / 2, w + 4.5)} ${at(from + step, w)}`), second: two, weight: .9 }); run(8, 3, -1); }
      run(8, 3, -w); break;
    }
    // Two needle rows with the cover thread laced tightly across them.
    case 'flatlock': {
      const w = 7.5 * gauge;
      lines.push({ d: repeat(8, (from, step) => `M${at(from, -w)}C${at(from + step * .7, -w * .5)} ${at(from + step * .3, w * .5)} ${at(from + step, w)}M${at(from, w)}C${at(from + step * .7, w * .5)} ${at(from + step * .3, -w * .5)} ${at(from + step, -w)}`), second: two, weight: .62 });
      run(8, 3, -w); run(8, 3, w); break;
    }
    default: run(9, 7, 0, 0, {}, two);
  }
  if (settings.bartacks && !closed) {
    const bar = (from: number) => { let d = ''; for (let i = 0; i <= 12; i++) d += (i ? 'L' : 'M') + at(Math.max(0, Math.min(total, from + i * 1.5)), i % 2 ? 7.5 : -7.5); return d; };
    lines.push({ d: bar(0) + (total > 50 ? bar(total - 18) : ''), weight: 1.05 });
  }
  if (settings.looseEnds && !closed) {
    const random = randomFrom(Math.round(points[0].x * 7 + points[0].y * 13)), tail = (end: SewnPoint, inner: SewnPoint) => {
      const out = Math.atan2(end.y - inner.y, end.x - inner.x);
      for (let i = 0; i < 2; i++) {
        const a = out + (random() - .5) * 1.1, length = (30 + random() * 46) * (.8 + thickness / 12 / size), drop = length * (.25 + random() * .5), side = random() > .5 ? 1 : -1;
        const x = (t: number, off: number) => end.x + Math.cos(a) * length * t - Math.sin(a) * off, y = (t: number, off: number) => end.y + Math.sin(a) * length * t + Math.cos(a) * off + drop * t * t;
        loose.push({ d: `M${n(end.x)} ${n(end.y)}C${n(x(.35, side * 11))} ${n(y(.35, side * 11))} ${n(x(.65, -side * 13))} ${n(y(.65, -side * 13))} ${n(x(1, side * 5))} ${n(y(1, side * 5))}`, second: two && i === 1, weight: .7 });
      }
    };
    tail(points[0], place(Math.min(total, 12))); tail(points[points.length - 1], place(Math.max(0, total - 12)));
  }
  return { lines: lines.filter(line => line.d), loose };
}

/** The same stitch as one plain path, for the places that only draw outlines. */
export const sewnPath = (points: SewnPoint[], settings: StitchSettings) => strands(points, settings, false, 3).lines.map(line => line.d).join('');

/** One row of thread as SVG. `loose` hangs past the cloth, so it is kept apart from what is clipped to it. */
export function sewnInk(points: SewnPoint[], settings: StitchSettings, colour: string, options: { closed?: boolean; colour2?: string } = {}) {
  const size = sewnScale(settings.style), thickness = size * { fine: 2.3, regular: 3, heavy: 4 }[settings.thread ?? 'regular'] * Math.max(.4, Math.min(3, settings.weight ?? 1));
  const { lines, loose } = strands(points, settings, Boolean(options.closed), thickness), second = options.colour2 ?? settings.color2 ?? colour, shiny = settings.sheen === 'shiny';
  const draw = (items: Strand[]) => {
    const stroke = (item: Strand, extra: number, paint: string, shift = '') => `<path d="${item.d}" stroke="${paint}" stroke-width="${n(thickness * (item.weight ?? 1) * extra * 10) / 10}"${shift}/>`;
    return items.map(item => { const tone = item.second ? second : colour;
      return stroke(item, 1.25, '#000', ' stroke-opacity=".3" transform="translate(.4 .9)"') + stroke(item, 1, tone) + stroke(item, shiny ? .34 : .4, mixHex(tone, '#ffffff', shiny ? .85 : .4), ` stroke-opacity="${shiny ? .9 : .45}" transform="translate(-.2 -.35)"`); }).join('');
  };
  const wrap = (body: string) => body && `<g data-sewn-thread="" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
  return { sewn: wrap(draw(lines)), loose: wrap(draw(loose)) };
}
