import ClipperLib from 'clipper-lib';
import type { ImportedGarment, ImportedGarmentView } from './importedGarment';
import type { ConstructionRegion } from './importedConstructionRegions';
import { constructionRegionsForView } from './importedConstructionRegions';
import { createGarmentDetail, ZIP_METALS, type GarmentDetail } from './garmentDetails';
import { openingGap, openingGapProfile, ZIP_TAPE, type ZipRails } from './garmentOpenings';
import { fillStitchHoles } from './inkStitches';
import type { Dash } from './importedStitchStyles';
import { combine, evenOdd, grow, hull, pathOf, rings, type Ring } from './importedRegionEdits';

/** A zip the AI drew, measured from its own lines so it can become a working Builder zip. */
export interface DrawnZip {
  id: string;
  label: string;
  view: ImportedGarmentView;
  /** Changes when the garment is drawn again. */
  drawing: string;
  /** The zip runs from where it opens (start) to its closed end. */
  start: Point;
  end: Point;
  curve?: Point[];
  /** Drawn width of one tape, in the 2048 drawing. */
  tape: number;
  /** How far open the zip was drawn, 0 to 1. */
  open: number;
  rails: ZipRails;
  /** The drawn slider and pull, along the zip. */
  slider: { from: number; to: number; half: number } | null;
  /** Drawn tooth by tooth on the fabric itself: the pieces of metal that hang from its slider. */
  hardware?: Ring[];
  /** Every traced part this zip was drawn as. */
  parts: string[];
  /** Those teeth are set on a drawn strip of tape, this much of the side's width. */
  strip?: number;
  /** Drawn as bare tape, without teeth. */
  plain?: boolean;
}
type Point = { x: number; y: number };
type Run = { from: number; to: number };

const LINE = 5;
const RAIL_STEPS = 32;
const NOT_A_ZIP = /\b(tab|guard|garage|flap|placket|panel|welt|bag|facing|loop)\b/i;

interface Source { id: string; label: string; path: string; /** Every traced part this zip was drawn as. */ parts: string[] }
/** Every traced piece that is a zip, from the hardware list, the closures list or a region the customer marked. */
function sources(garment: ImportedGarment, view: ImportedGarmentView): Source[] {
  const data = constructionRegionsForView(garment, view);
  if (!data) return [];
  const extracted = new Map((((data as unknown as { inkExtractions?: { id: string; path: string }[] }).inkExtractions) ?? []).map(item => [item.id, item.path]));
  const found = new Map<string, Source>();
  for (const value of [...data.hardware, ...data.closures, ...data.regions] as (Partial<ConstructionRegion> & { view?: string })[]) {
    if (!value?.id || found.has(value.id) || value.view && value.view !== view) continue;
    const label = value.label ?? 'Zip', path = value.path ?? extracted.get(value.id);
    if (!path) continue;
    const named = ['decoration', 'fly'].includes(value.semanticType ?? '') && /\bzip(per)?s?\b/i.test(label) && !NOT_A_ZIP.test(label);
    if (value.semanticType === 'zip' || named) found.set(value.id, { id: value.id, label, path, parts: [value.id] });
  }
  return together([...found.values()]);
}

const joinedSources = new Map<string, Source[]>();
/** Two sides, a slider and its stops are often traced as parts of their own: parts that touch are one zip. */
function together(list: Source[]): Source[] {
  if (list.length < 2) return list;
  const key = list.map(item => `${item.id}:${item.path.length}:${item.path.slice(0, 40)}`).join('|'), known = joinedSources.get(key);
  if (known) return known;
  const near = list.map(item => grow(evenOdd(rings(item.path)), 14)), group = list.map((_, i) => i);
  const find = (i: number): number => group[i] === i ? i : find(group[i]);
  for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) if (near[i].length && near[j].length && combine(near[i], near[j], ClipperLib.ClipType.ctIntersection).length) group[find(i)] = find(j);
  const size = (i: number) => near[i].reduce((sum, ring) => sum + Math.abs(ClipperLib.Clipper.Area(ring)), 0);
  const result = list.flatMap((item, i) => {
    if (find(i) !== i) return [];
    const members = list.map((_, j) => j).filter(j => find(j) === i).sort((a, b) => size(b) - size(a));
    if (members.length < 2) return [item];
    const words = members.map(j => list[j].label.toLowerCase()), where = ['front', 'back', 'crown', 'side', 'neck', 'sleeve', 'pocket'].find(word => words.every(label => label.includes(word)));
    return [{ id: list[members[0]].id, label: where ? `${where[0].toUpperCase()}${where.slice(1)} zip` : 'Zip', path: members.map(j => list[j].path).join(' '), parts: members.map(j => list[j].id) }];
  });
  if (joinedSources.size > 24) joinedSources.clear();
  joinedSources.set(key, result);
  return result;
}

/** Where a set of outlines is filled along one line, joining cells split only by a drawn line. */
function rows(shape: Ring[], step: number) {
  const hits = new Map<number, number[]>();
  for (const ring of shape) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (a.Y === b.Y) continue;
    const low = Math.min(a.Y, b.Y), high = Math.max(a.Y, b.Y);
    for (let row = Math.ceil((low - .5) / step); row * step + .5 < high; row++) {
      const y = row * step + .5;
      if (y < low) continue;
      const list = hits.get(row) ?? [];
      list.push(a.X + (y - a.Y) / (b.Y - a.Y) * (b.X - a.X));
      hits.set(row, list);
    }
  }
  return [...hits.entries()].sort((a, b) => a[0] - b[0]).map(([row, xs]) => {
    xs.sort((a, b) => a - b);
    const runs: Run[] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const last = runs.at(-1);
      if (last && xs[i] - last.to <= LINE * 2) last.to = Math.max(last.to, xs[i + 1]);
      else runs.push({ from: xs[i], to: xs[i + 1] });
    }
    return { y: row * step + .5, runs: runs.filter(run => run.to - run.from > 1.5) };
  }).filter(row => row.runs.length);
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const turn = (shape: Ring[], angle: number, about: Point): Ring[] => {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return shape.map(ring => ring.map(p => ({ X: about.x + (p.X - about.x) * cos - (p.Y - about.y) * sin, Y: about.y + (p.X - about.x) * sin + (p.Y - about.y) * cos })));
};
/** Read a value off an evenly spaced list. */
export function railAt(values: number[], at: number) {
  const place = Math.max(0, Math.min(1, at)) * (values.length - 1), low = Math.floor(place), high = Math.min(values.length - 1, low + 1);
  return values[low] + (values[high] - values[low]) * (place - low);
}

/** The zip runs on to the top of its drawn slider, so sliding it back brings the pull home to where it was drawn. */
function withSliderTravel(zip: DrawnZip): DrawnZip {
  const length = Math.hypot(zip.end.x - zip.start.x, zip.end.y - zip.start.y), reach = zip.slider?.to ?? 0;
  if (zip.open < 1 || reach < length + 10) return zip;
  const longer = (values: number[], from: number) => values.map((_, i) => {
    const down = i / (values.length - 1) * (reach - from), past = down - (reach - length);
    // Behind the slider the two sides are only just apart.
    return past > 0 ? Math.max(4, railAt(values, past / (length - from))) : 4 * Math.max(0, down / (reach - length));
  });
  const share = reach / length;
  return { ...zip, end: { x: zip.start.x + (zip.end.x - zip.start.x) * share, y: zip.start.y + (zip.end.y - zip.start.y) * share },
    rails: { ...zip.rails, minus: longer(zip.rails.minus, zip.rails.minusStart), plus: longer(zip.rails.plus, zip.rails.plusStart) } };
}

const area = (ring: Ring) => ClipperLib.Clipper.Area(ring);
type Box = { minX: number; maxX: number; minY: number; maxY: number };
const boxOf = (paths: Ring[]): Box => { const all = paths.flat(), xs = all.map(p => p.X), ys = all.map(p => p.Y); return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }; };
/** The panel edges a hem or cuff is joined to. */
const EDGE = ['hem', 'waistband', 'cuff', 'neckband'];

/**
 * An open zip with a ring, tag or charm hanging between its two sides. However the sides are drawn, as teeth, tape or both,
 * their outer edges are followed from the open end to where they meet; what is left in the middle is the pull.
 */
function hungZip(source: Source, view: ImportedGarmentView, drawing: string, shape: Ring[], inside: (x: number, y: number) => boolean): DrawnZip | null {
  const STEP = 4, pieces = evenOdd(shape).filter(ring => area(ring) > 20).map(ring => ({ ring, size: area(ring), box: boxOf([ring]), lines: rows([ring], STEP) }));
  if (pieces.length < 3) return null;
  const byRow = new Map<number, { piece: number; from: number; to: number }[]>();
  pieces.forEach((piece, index) => piece.lines.forEach(line => line.runs.forEach(run => { const list = byRow.get(line.y) ?? []; list.push({ piece: index, ...run }); byRow.set(line.y, list); })));
  // The tag has the zip on both sides of it.
  const between = (index: number) => pieces[index].lines.filter(line => {
    const others = byRow.get(line.y)!.filter(run => run.piece !== index), from = line.runs[0].from, to = line.runs.at(-1)!.to;
    return others.some(run => run.to < from + LINE) && others.some(run => run.from > to - LINE);
  }).length / Math.max(1, pieces[index].lines.length);
  const tag = pieces.map((piece, index) => ({ piece, index })).filter(({ piece }) => piece.box.maxX - piece.box.minX > 28 && piece.box.maxY - piece.box.minY > 28)
    .sort((a, b) => b.piece.size - a.piece.size).find(({ index }) => between(index) > .4);
  const all = boxOf(pieces.map(piece => piece.ring)), tall = all.maxY - all.minY;
  const wide = (from: number, to: number) => { const list = [...byRow].filter(([y]) => y >= from && y <= to).flatMap(([, runs]) => runs); return Math.max(...list.map(run => run.to)) - Math.min(...list.map(run => run.from)); };
  const down = wide(all.maxY - tall * .15, all.maxY) > wide(all.minY, all.minY + tall * .15);
  // With nothing hanging in the opening, the slider sits where the two sides first come together.
  const meeting = () => {
    const across = [...byRow].map(([y, runs]) => ({ y: down ? all.maxY - y : y - all.minY, from: Math.min(...runs.map(run => run.from)), to: Math.max(...runs.map(run => run.to)) })).sort((a, b) => a.y - b.y);
    // One side can hang lower than the other, so start where both are there.
    across.splice(0, across.findIndex(line => line.to - line.from >= Math.max(...across.map(item => item.to - item.from)) - 4));
    const least = Math.min(...across.map(line => line.to - line.from)), at = across.find(line => line.to - line.from <= Math.max(least * 1.5, least + 12))!;
    return (at.from + at.to) / 2;
  };
  if (!tag && source.parts.length < 2) return null;
  const axis = tag ? (tag.piece.box.minX + tag.piece.box.maxX) / 2 : meeting();
  const central = pieces.map((piece, index) => index === tag?.index || piece.box.minX < axis && piece.box.maxX > axis);
  const within = (a: Box, b: Box) => a.minX >= b.minX && a.maxX <= b.maxX && a.minY >= b.minY && a.maxY <= b.maxY;
  const side = pieces.map((piece, index) => central[index] || pieces.some((other, i) => central[i] && within(piece.box, other.box)) ? 0 : piece.box.maxX <= axis ? -1 : 1);
  const along = (y: number) => down ? all.maxY - y : y - all.minY, back = (y: number) => down ? all.maxY - y : all.minY + y;
  // Follow each side up from the open end.
  type Mark = { y: number; outer: number; inner: number };
  const follow = (hand: -1 | 1): Mark[] => {
    const marks: Mark[] = [];
    for (const y of [...byRow.keys()].sort((a, b) => along(a) - along(b))) {
      const runs = byRow.get(y)!.filter(run => side[run.piece] === hand).map(run => hand < 0 ? { near: run.from - axis, far: run.to - axis } : { near: axis - run.to, far: axis - run.from }).sort((a, b) => a.near - b.near);
      if (!runs.length) continue;
      const last = marks.at(-1);
      if (last && along(y) - last.y > 64) break;
      let far = runs[0].far;
      for (const run of runs) if (run.near <= far + 14) far = Math.max(far, run.far);
      marks.push({ y: along(y), outer: -runs[0].near, inner: -far });
    }
    // Past the narrowest point the lines belong to the slider or the ring.
    let least = marks.length - 1;
    for (let i = marks.length - 1; i >= 0; i--) if (marks[i].outer < marks[least].outer) least = i;
    return marks.slice(0, least + 1);
  };
  const smooth = (marks: Mark[]) => marks.map((mark, i) => { const near = marks.slice(Math.max(0, i - 3), i + 4); return { y: mark.y, outer: Math.max(...near.map(item => item.outer)), inner: Math.min(...near.map(item => item.inner)) }; });
  const left = smooth(follow(-1)), right = smooth(follow(1));
  const span = (marks: Mark[]) => marks.length ? marks.at(-1)!.y - marks[0].y : 0;
  if (Math.min(span(left), span(right)) < tall * .45) return null;
  const width = Math.max(8, Math.min(64, median([...left, ...right].map(mark => mark.outer - mark.inner))));
  // Measured straight across; a slanting side is thinner than that.
  const thin = median([left, right].flatMap(marks => marks.slice(8).map((mark, i) => (mark.outer - mark.inner) / Math.hypot(1, (mark.outer - marks[i].outer) / Math.max(1, mark.y - marks[i].y)))));
  if (left[0].outer + right[0].outer < 120 || Math.min(left[0].outer, right[0].outer) < 2 * width) return null;
  const outerAt = (marks: Mark[], y: number) => marks.reduce((best, mark) => Math.abs(mark.y - y) < Math.abs(best.y - y) ? mark : best).outer;
  // A piece is part of a side when it sits on that side's edge.
  const middle = pieces.map(({ box }) => ({ x: (box.minX + box.maxX) / 2 - axis, y: along((box.minY + box.maxY) / 2) }));
  const top = Math.max(left.at(-1)!.y, right.at(-1)!.y);
  const hangs = pieces.map((_, i) => side[i] === 0 || middle[i].y > top + 6 || Math.abs(middle[i].x) < outerAt(side[i] < 0 ? left : right, middle[i].y) - width * 1.4 && Math.abs(middle[i].x) < (tag ? tag.piece.box.maxX - axis : 40));
  const hardware = pieces.filter((_, i) => hangs[i]).map(piece => piece.ring), sides = pieces.filter((_, i) => !hangs[i]), tooth = median(sides.map(piece => piece.size));
  const strips = sides.filter(piece => piece.size > tooth * 8 && Math.max(piece.box.maxY - piece.box.minY, piece.box.maxX - piece.box.minX) > 90);
  if (!hardware.length) return null;
  const pull = boxOf(tag ? [tag.piece.ring] : hardware), plain = sides.length <= 24;
  const strip = plain ? .62 : strips.length ? Math.max(.25, Math.min(.7, median(strips.flatMap(piece => piece.lines.map(line => line.runs.at(-1)!.to - line.runs[0].from))) / width)) : undefined;
  const crown = tag ? along(down ? pull.minY : pull.maxY) : 0, endAt = { x: axis, y: Math.max(top, crown) };
  const startAt = { x: axis + (right[0].inner - left[0].inner) / 2, y: 0 }, total = Math.hypot(endAt.x - startAt.x, endAt.y) || 1, unit = { x: (endAt.x - startAt.x) / total, y: endAt.y / total };
  const rail = (marks: Mark[], hand: -1 | 1) => {
    const points = marks.map(mark => {
      // Where only teeth or only tape is drawn, the side still has its full width.
      const inner = mark.outer - mark.inner > width * 1.6 || mark.outer - mark.inner < width * .4 ? mark.outer - width : mark.inner, dx = axis + hand * Math.max(0, inner) - startAt.x;
      return { y: dx * unit.x + mark.y * unit.y, off: hand * (dx * unit.y - mark.y * unit.x) };
    }).sort((a, b) => a.y - b.y);
    points.push({ y: total, off: 0 });
    const base = points[0], further = points[Math.min(points.length - 1, 12)], slope = (further.off - base.off) / Math.max(1, further.y - base.y);
    for (let extra = 8; extra <= 72; extra += 8) {
      const y = base.y - extra, off = hand * (base.off - slope * extra);
      if (!inside(startAt.x + off * unit.y + y * unit.x, back(y * unit.y - off * unit.x))) break;
      points.unshift({ y, off: base.off - slope * extra });
    }
    const from = points[0].y, values = Array.from({ length: RAIL_STEPS + 1 }, (_, i) => {
      const y = total - i / RAIL_STEPS * (total - from), next = Math.max(1, points.findIndex(p => p.y >= y)), a = points[next - 1], b = points[next];
      return Math.max(0, b.y > a.y ? a.off + (b.off - a.off) * Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))) : a.off);
    });
    const even = values.map((value, i) => i && i < RAIL_STEPS ? (values[i - 1] + 2 * value + values[i + 1]) / 4 : value);
    even[0] = 0;
    // Close to the slider, behind the tag, the two sides part in one smooth curve.
    const half = RAIL_STEPS / 2;
    for (let i = 0; i < half;) {
      let next = i + 1;
      for (let j = i + 1; j <= half; j++) if ((even[j] - even[i]) / (j - i) <= (even[next] - even[i]) / (next - i)) next = j;
      for (let j = i + 1; j < next; j++) even[j] = even[i] + (even[next] - even[i]) * (j - i) / (next - i);
      i = next;
    }
    return { from, values: even };
  };
  const [one, two] = [rail(left, -1), rail(right, 1)], minus = down ? two : one, plus = down ? one : two;
  const low = along(down ? pull.maxY : pull.minY);
  return { id: source.id, parts: source.parts, label: source.label, view, drawing, start: { x: startAt.x, y: back(0) }, end: { x: endAt.x, y: back(endAt.y) }, tape: Math.max(8, Math.min(48, thin - LINE / 2)), open: 1, hardware, strip, plain,
    rails: { minus: minus.values, plus: plus.values, minusStart: minus.from, plusStart: plus.from, topstitch: true },
    slider: { from: Math.min(low, total - 20), to: total + 2, half: (pull.maxX - pull.minX) / 2 + LINE } };
}

function measure(source: Source, view: ImportedGarmentView, drawing: string, shape: Ring[], inside: (x: number, y: number) => boolean): DrawnZip | null {
  const all = shape.flat();
  if (all.length < 4) return null;
  const xs = all.map(p => p.X), ys = all.map(p => p.Y);
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  const about = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  // A long thin zip is read along its own length; an open front zip is always read top to bottom.
  let xx = 0, yy = 0, xy = 0;
  for (const p of all) { const dx = p.X - about.x, dy = p.Y - about.y; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const spread = Math.hypot((xx - yy) / 2, xy), slim = Math.sqrt(((xx + yy) / 2 + spread) / Math.max(1, (xx + yy) / 2 - spread)) > 4;
  const lean = slim ? Math.PI / 2 - Math.atan2(2 * xy, xx - yy) / 2 : 0;
  const tilt = lean > Math.PI / 2 ? lean - Math.PI : lean;
  const place = (x: number, y: number): Point => { const p = turn([[{ X: x, Y: y }]], -tilt, about)[0][0]; return { x: p.X, y: p.Y }; };
  const lines = rows(turn(shape, tilt, about), 4);
  if (lines.length < 12) return null;
  const top = lines[0].y, bottom = lines.at(-1)!.y, length = bottom - top;
  if (length < 60) return null;
  const single = median(lines.map(line => line.runs[0].to - line.runs[0].from));
  const gapOf = (line: typeof lines[number]) => line.runs.length > 1 ? line.runs.at(-1)!.from - line.runs[0].to : 0;
  const openLines = lines.map(line => gapOf(line) > Math.max(14, single * .8));
  const isOpen = openLines.filter(Boolean).length > lines.length * .12;
  if (single > 90) return null;
  if (isOpen) {
    let first = openLines.indexOf(true), last = openLines.lastIndexOf(true);
    const widest = (from: number, to: number) => Math.max(...lines.slice(from, to + 1).map(gapOf));
    const third = Math.max(1, Math.floor((last - first) / 5));
    // It opens at whichever end is wider.
    const down = widest(last - third, last) > widest(first, first + third);
    // The two tapes meet where they are closest; lines past that belong to the slider.
    const across = (line: typeof lines[number]) => line.runs.at(-1)!.to - line.runs[0].from;
    const least = Math.min(...lines.slice(first, last + 1).filter((_, i) => openLines[first + i]).map(across));
    if (down) { while (last > first && !(openLines[last] && across(lines[last]) <= least + 14)) last--; first = last; last = openLines.lastIndexOf(true); }
    else { while (first < last && !(openLines[first] && across(lines[first]) <= least + 14)) first++; last = first; first = openLines.indexOf(true); }
    const open = lines.slice(first, last + 1).filter(line => line.runs.length > 1);
    if (Math.min(widest(first, first + third), widest(last - third, last)) > .6 * Math.max(...open.map(gapOf))) return null;
    // Distance is measured from the open end, whichever way the zip points.
    const far = down ? bottom : top, along = (y: number) => down ? far - y : y - far;
    const tipY = down ? lines[first].y : lines[last].y;
    const closed = down ? tipY - top : bottom - tipY;
    // Lines beyond the opening are the drawn slider unless they carry on like a zip.
    const track = closed > length * .2;
    const mouth = down ? open.at(-1)! : open[0], tip = down ? open[0] : open.at(-1)!;
    const middle = (line: typeof lines[number]) => (line.runs[0].to + line.runs.at(-1)!.from) / 2;
    const beyond = down ? lines[0] : lines.at(-1)!;
    const startAt = { x: middle(mouth), y: 0 }, tipAt = { x: middle(tip), y: along(tipY) };
    const endAt = track ? { x: (beyond.runs[0].from + beyond.runs.at(-1)!.to) / 2, y: along(beyond.y) } : tipAt;
    const total = Math.hypot(endAt.x - startAt.x, endAt.y - startAt.y) || 1;
    const unit = { x: (endAt.x - startAt.x) / total, y: (endAt.y - startAt.y) / total };
    const local = (x: number, y: number) => { const dx = x - startAt.x, dy = along(y) - startAt.y; return { y: dx * unit.x + dy * unit.y, off: dx * unit.y - dy * unit.x }; };
    const tapes = open.flatMap(line => [line.runs[0], line.runs.at(-1)!]).map(run => run.to - run.from);
    const tape = Math.max(8, Math.min(48, median(tapes) + LINE));
    const sides = ([0, 1] as const).map(side => {
      const points = open.map(line => local(side ? line.runs.at(-1)!.from - LINE / 2 : line.runs[0].to + LINE / 2, line.y)).sort((a, b) => a.y - b.y);
      // The tape carries on to the hem where the drawing ends it with a small stop.
      const base = points[0], back = points[Math.min(points.length - 1, 6)], slope = (base.off - back.off) / Math.min(-1, base.y - back.y);
      for (let extra = 8; extra <= 72; extra += 8) {
        const off = base.off - slope * extra, y = base.y - extra;
        const px = startAt.x + off * unit.y + y * unit.x, py = startAt.y - off * unit.x + y * unit.y, real = place(px, down ? far - py : far + py);
        if (!inside(real.x, real.y)) break;
        points.unshift({ y, off });
      }
      return points;
    });
    const tipLocal = local(tipAt.x, tipY).y;
    const rail = (points: { y: number; off: number }[]) => {
      const from = points[0].y, full = total - from, sampled: number[] = [];
      for (let i = 0; i <= RAIL_STEPS; i++) {
        const y = tipLocal - i / RAIL_STEPS * full;
        if (y < from) { const last = sampled.at(-1)!, before = sampled.at(-2) ?? last; sampled.push(last + (last - before) * .6); continue; }
        const next = points.findIndex(p => p.y >= y), b = points[next < 0 ? points.length - 1 : next], a = points[Math.max(0, (next < 0 ? points.length : next) - 1)];
        const t = b.y > a.y ? Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))) : 0;
        sampled.push(Math.abs(a.off + (b.off - a.off) * t));
      }
      // Smooth the traced steps, and close to nothing at the slider.
      const smooth = sampled.map((value, i) => (sampled[Math.max(0, i - 1)] + 2 * value + sampled[Math.min(sampled.length - 1, i + 1)]) / 4);
      smooth[0] = 0;
      return { from, values: smooth };
    };
    const [left, right] = sides.map(rail);
    const at = (p: Point) => place(p.x, down ? far - p.y : far + p.y);
    const widths = (down ? lines.slice(0, first) : lines.slice(last + 1)).map(line => line.runs.at(-1)!.to - line.runs[0].from);
    // The pull often hangs over the opening: rows with something between the two tapes.
    const hanging = open.filter(line => line.runs.length > 2).map(line => along(line.y)).filter(y => tipAt.y - y < length * .35);
    const flip = down ? { minus: right, plus: left } : { minus: left, plus: right };
    return withSliderTravel({ id: source.id, parts: source.parts, label: source.label, view, drawing, start: at(startAt), end: at(endAt), tape, open: track ? tipLocal / total : 1,
      rails: { minus: flip.minus.values, plus: flip.plus.values, minusStart: flip.minus.from, plusStart: flip.plus.from, topstitch: true },
      slider: { from: Math.min(tipLocal, ...hanging) - 12, to: track ? tipLocal + 20 : along(down ? top : bottom) + 3, half: Math.max(tape, ...(track ? [] : widths.map(w => w / 2))) + LINE } });
  }
  const width = median(lines.map(line => line.runs.at(-1)!.to - line.runs[0].from));
  if (width > length * .2) return null;
  const centres = lines.map(line => ({ y: line.y, x: (line.runs[0].from + line.runs.at(-1)!.to) / 2, wide: line.runs.at(-1)!.to - line.runs[0].from }));
  const steady = centres.filter(line => line.wide < width * 1.35), body = steady.length > 6 ? steady : centres;
  const near = (y: number) => median(body.filter(line => Math.abs(line.y - y) < Math.max(24, length * .04)).map(line => line.x)) || median(body.map(line => line.x));
  const from = { x: near(body[0].y), y: top }, to = { x: near(body.at(-1)!.y), y: bottom };
  const bend = Math.max(...body.map(line => Math.abs(line.x - (from.x + (to.x - from.x) * (line.y - top) / length))));
  const curve = bend > 10 ? Array.from({ length: 13 }, (_, i) => { const y = top + length * i / 12; return place(i === 0 ? from.x : i === 12 ? to.x : near(y), y); }) : undefined;
  const wideAt = (list: typeof centres) => Math.max(...list.map(line => line.wide));
  const part = Math.max(3, Math.floor(centres.length * .16));
  const reach = Math.min(110, length * .062), values = Array.from({ length: RAIL_STEPS + 1 }, (_, i) => reach * Math.pow(i / RAIL_STEPS, 1.25));
  return { id: source.id, parts: source.parts, label: source.label, view, drawing, start: place(from.x, from.y), end: place(to.x, to.y), curve,
    tape: Math.max(7, Math.min(40, (width + LINE) / 2)), open: 0, rails: { minus: values, plus: values, minusStart: 0, plusStart: 0, inside: true },
    slider: { from: -6, to: Math.min(length * .2, 130), half: Math.max(width, wideAt(centres.slice(0, part))) / 2 + LINE } };
}

const known = new WeakMap<object, Map<string, DrawnZip[]>>();
/** The zips drawn on one side of an uploaded or described garment. */
export function drawnZips(garment: ImportedGarment | undefined, view: ImportedGarmentView): DrawnZip[] {
  const data = garment && constructionRegionsForView(garment, view);
  if (!garment || !data) return [];
  const cached = known.get(data)?.get(view);
  if (cached) return cached;
  const result: DrawnZip[] = [];
  try {
    for (const source of sources(garment, view)) {
      const shape = rings(source.path);
      if (!shape.length) continue;
      const drawing = `${source.path.length}:${source.path.slice(1, 24)}`;
      const areas = data.regions.filter(region => region.view === view && !source.parts.includes(region.id) && !EDGE.includes(region.semanticType)).map(region => rings(region.path));
      const inside = (x: number, y: number) => areas.some(area => insideRings(area, x, y));
      const read = [() => hungZip(source, view, drawing, shape, inside), () => measure(source, view, drawing, shape, inside)];
      // Teeth drawn one by one leave nothing solid to measure across.
      const one = shape.length > 40 || source.parts.length > 1 ? read[0]() ?? read[1]() : read[1]() ?? read[0]();
      // One side by itself is not a zip, and pieces that belong together are never read apart.
      if (source.parts.length === 1 && /\b(?:left|right)\b.*\b(?:tapes?|teeth|half|stop)\b/i.test(source.label)) continue;
      if (one) { result.push(one); continue; }
      if (source.parts.length > 1) continue;
      // One traced piece can hold a zip on each side, such as two pocket zips.
      const middle = shape.map(ring => ring.reduce((sum, p) => sum + p.X, 0) / ring.length), split = (Math.min(...middle) + Math.max(...middle)) / 2;
      const halves = [shape.filter((_, i) => middle[i] <= split), shape.filter((_, i) => middle[i] > split)];
      if (!halves[0].length || !halves[1].length) continue;
      // Two sides that lean towards each other are one open zip: better left as drawn than split in two.
      const [a, b] = halves.map(boxOf), reach = (from: number, to: number) => { const near = shape.flat().filter(p => p.Y >= from && p.Y <= to), x = near.map(p => p.X); return x.length ? Math.max(...x) - Math.min(...x) : 0; };
      const low = Math.min(a.minY, b.minY), high = Math.max(a.maxY, b.maxY), end = (high - low) * .15, spans = [reach(low, low + end), reach(high - end, high)];
      if (Math.min(...spans) < .6 * Math.max(...spans)) continue;
      halves.forEach((half, i) => {
        const zip = measure({ ...source, id: `${source.id}#${i + 1}`, label: `${source.label} (${i ? 'right' : 'left'})` }, view, drawing, half, inside);
        if (zip && !zip.open) result.push(zip);
      });
    }
  } catch { /* A drawing that cannot be measured keeps its zip as drawn. */ }
  const views = known.get(data) ?? new Map<string, DrawnZip[]>();
  views.set(view, result);
  known.set(data, views);
  return result;
}
function insideRings(shape: Ring[], x: number, y: number) {
  let odd = false;
  for (const ring of shape) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.Y > y) !== (b.Y > y) && x < (b.X - a.X) * (y - a.Y) / (b.Y - a.Y) + a.X) odd = !odd;
  }
  return odd;
}

/** Everything about a zip that changes how it looks. While it matches, the AI's own drawing stays on screen. */
const look = (detail: GarmentDetail) => JSON.stringify([detail.variant, detail.fill, detail.outline, detail.stitch === 'none' ? '' : detail.stitch, detail.hardware, detail.zipTeeth, detail.zipSliderPosition, detail.zipBottomOpening, detail.zipPullSide, detail.zipPullStyle,
  detail.zipPullColor, detail.zipPullScale, detail.zipSliderColor, detail.zipSliderScale, detail.zipTeethColor, detail.opening?.start, detail.opening?.end, detail.opening?.width, detail.opening?.curve, detail.opening?.facingColor]);
export const isZipAsDrawn = (detail: GarmentDetail) => Boolean(detail.importedClosureId && detail.zipAsDrawn && !detail.hidden && !detail.zipPullMaterial && !detail.zipPullArt && detail.zipAsDrawn === look({ ...detail, stitch: detail.stitch === 'none' ? '#707070' : detail.stitch }));

/** Puts a zip back exactly as the AI drew it. */
export function zipAsDrawnAgain(detail: GarmentDetail): Partial<GarmentDetail> {
  if (!detail.zipAsDrawn || !detail.opening) return {};
  const [variant, fill, outline, stitch, hardware, zipTeeth, zipSliderPosition, zipBottomOpening, zipPullSide, zipPullStyle, zipPullColor, zipPullScale, zipSliderColor, zipSliderScale, zipTeethColor, start, end, width, curve, facingColor] = (JSON.parse(detail.zipAsDrawn) as unknown[]).map(value => value ?? undefined) as any[];
  return { variant, fill, outline, stitch, hardware, zipTeeth, zipSliderPosition, zipBottomOpening, zipPullSide, zipPullStyle, zipPullColor, zipPullScale, zipSliderColor, zipSliderScale, zipTeethColor, zipPullMaterial: undefined, zipPullArt: undefined, opening: { ...detail.opening, start, end, width, curve, facingColor } };
}

/** The metal the photo or description names, so the first change keeps the right finish. */
function metalFor(garment: ImportedGarment) {
  const words = JSON.stringify([garment.sourceManifest ?? '', garment.reviewNotes ?? '']).toLowerCase();
  for (const sentence of words.split(/[.;"]/)) {
    if (sentence.length > 2000 || !/\b(?:zip|zipper|slider|puller)\b/.test(sentence)) continue;
    const metal = ZIP_METALS.find(item => item.words.test(sentence));
    if (metal) return metal;
  }
  return ZIP_METALS.find(item => item.id === 'silver')!;
}

/** A zip the AI drew shut is the Builder's own zip as soon as it is touched, at the size the Builder would sew in but never far wider than it was drawn. */
const sewnWidth = (zip: DrawnZip) => Math.max(zip.tape / ZIP_TAPE, 12, Math.min(80, Math.max(36, zip.tape / ZIP_TAPE * 1.7), Math.hypot(zip.end.x - zip.start.x, zip.end.y - zip.start.y) * .06));
/** Saved before drawn zips worked like that: it opened along a made-up shape of its own. */
function asSewnZip(detail: GarmentDetail, zip: DrawnZip): GarmentDetail {
  const opening = detail.opening;
  if (zip.open || !opening?.rails) return detail;
  const width = Math.abs(opening.width - opening.defaults.width) < .01 ? sewnWidth(zip) : opening.width, drawn = detail.zipAsDrawn ? JSON.parse(detail.zipAsDrawn) as unknown[] : undefined;
  if (drawn) drawn[17] = sewnWidth(zip);
  const { rails: _rails, ...rest } = opening, { zipHardwareScale: _scale, ...other } = detail;
  return { ...other, opening: { ...rest, width, defaults: { ...rest.defaults, width: sewnWidth(zip) } }, ...(drawn ? { zipAsDrawn: JSON.stringify(drawn) } : {}) };
}
function zipDetail(garment: ImportedGarment, zip: DrawnZip, details: GarmentDetail[], colour: string, inside: string, drawn?: string): GarmentDetail {
  // Teeth and a tag drawn in their own colour keep it until a metal is chosen.
  const width = zip.open ? zip.tape / ZIP_TAPE : sewnWidth(zip), metal = zip.hardware && drawn ? { color: drawn } : metalFor(garment);
  const defaults = { start: zip.start, end: zip.end, width, attachment: 'free' as const, facingColor: inside, ...(zip.curve ? { curve: zip.curve } : {}) };
  const detail: GarmentDetail = { ...createGarmentDetail('zip', details, colour, 'zip-01'), name: zip.label.replace(/\b(zipper)\b/i, 'zip').slice(0, 60), selected: false, view: zip.view, importedClosureId: zip.id, ...(zip.parts.length > 1 ? { importedClosureParts: zip.parts } : {}), zipDrawing: zip.drawing,
    zipTeeth: 'metal', zipSliderPosition: zip.open, hardware: metal.color, zipTeethColor: zip.plain ? metalFor(garment).color : metal.color, zipSliderColor: metal.color, zipPullColor: metal.color, freeResize: true,
    // As big as the slider and pull the AI drew.
    ...(!zip.open ? width < 62 ? { zipHardwareScale: 62 / width } : {} : zip.hardware ? { zipHardwareScale: zip.tape / 8 * 48 / width } : zip.slider ? { zipHardwareScale: Math.min((zip.slider.to - zip.slider.from) / 66, zip.slider.half / 9) * 48 / width } : {}),
    rotation: (Math.atan2(zip.end.y - zip.start.y, zip.end.x - zip.start.x) * 180 / Math.PI - 90 + 360) % 360,
    opening: { ...defaults, version: 1, closure: 'zip', ...(zip.open ? { rails: shapeOf(garment, zip).inner.size ? { ...zip.rails, edges: shapeOf(garment, zip).edges } : { ...zip.rails, inside: true as const } } : {}), defaults: structuredClone(defaults) } };
  const tab = shapeOf(garment, zip).tab;
  if (tab) detail.zipTab = { part: tab.part, color: garment.parts.find(part => part.id === tab.part)?.color ?? colour, shape: tab.shape, ink: tab.ink, grain: tab.grain, length: tab.length, half: tab.half, ...(tab.metal ? { metal: tab.metal, from: tab.from, strip: zip.strip } : {}) };
  return { ...detail, zipAsDrawn: look(detail) };
}

/** Gives every zip on an AI-made garment its working copy. Returns the same list when nothing is missing. */
export function withDrawnZips(garment: ImportedGarment | undefined, details: GarmentDetail[], colours: { tape: (id: string) => string | undefined; body?: (view: ImportedGarmentView) => string | undefined; part?: (id: string) => string | undefined; inside: (view: ImportedGarmentView) => string }): GarmentDetail[] {
  const zips = garment ? (['front', 'back'] as const).flatMap(view => drawnZips(garment, view)) : [];
  const own = (detail: GarmentDetail) => Boolean(detail.importedClosureId && detail.zipDrawing);
  if (!zips.length && !details.some(own)) return details;
  const kept = details.filter(detail => !own(detail) || zips.some(zip => zip.id === detail.importedClosureId && zip.drawing === detail.zipDrawing));
  const missing = zips.filter(zip => !kept.some(detail => own(detail) && detail.importedClosureId === zip.id));
  // Recolouring the drawn zip keeps its working copy in step.
  // Teeth drawn straight onto the garment sit on tape of its own colour.
  const tapeOf = (id: string) => { const zip = zips.find(zip => zip.id === id); return zip?.hardware && !zip.strip && colours.body?.(zip.view) || colours.tape(id.replace(/#\d$/, '')); };
  const tabColour = (detail: GarmentDetail) => { const color = detail.zipTab && colours.part?.(detail.zipTab.part); return color && color !== detail.zipTab!.color ? { ...detail, zipTab: { ...detail.zipTab!, color } } : detail; };
  // The inside keeps following the garment's colour until it is given its own.
  const insideColour = (detail: GarmentDetail) => {
    const zip = own(detail) && zips.find(zip => zip.id === detail.importedClosureId), opening = detail.opening;
    if (!zip || !opening?.defaults || !detail.zipAsDrawn || opening.facingColor !== opening.defaults.facingColor) return detail;
    const facingColor = colours.inside(zip.view);
    if (facingColor === opening.facingColor) return detail;
    const drawn = JSON.parse(detail.zipAsDrawn) as unknown[];
    drawn[drawn.length - 1] = facingColor;
    return { ...detail, opening: { ...opening, facingColor, defaults: { ...opening.defaults, facingColor } }, zipAsDrawn: JSON.stringify(drawn) };
  };
  const next = kept.map(detail => { const zip = own(detail) && zips.find(item => item.id === detail.importedClosureId); return zip ? asSewnZip(detail, zip) : detail; }).map(tabColour).map(insideColour).map(detail => {
    const fill = own(detail) && isZipAsDrawn(detail) ? tapeOf(detail.importedClosureId!) : undefined;
    if (!fill || fill === detail.fill) return detail;
    const recoloured = { ...detail, fill };
    return { ...recoloured, zipAsDrawn: look(recoloured) };
  });
  if (!missing.length && kept.length === details.length && next.every((detail, i) => detail === kept[i])) return details;
  for (const zip of missing) next.push(tabColour(zipDetail(garment!, zip, next, tapeOf(zip.id) ?? '#D8D8D8', colours.inside(zip.view), colours.tape(zip.id))));
  return next;
}

interface ZipTab { part: string; shape: string; ink: string; grain: string; length: number; half: number; area: Ring[]; metal?: string; from?: number }
const FINE = 8;
/** The traced lines near a box, as polygons eight times finer than the drawing. */
function inkNear(garment: ImportedGarment, view: ImportedGarmentView, box: [number, number, number, number]): Ring[] {
  const svg = garment.parts.find(part => part.view === view && part.structuralRole === 'source-ink')?.constructionSvg ?? '';
  const scale = /translate\(0,\s*([\d.]+)\)\s*scale\(([\d.]+),\s*-[\d.]+\)/.exec(svg), found: Ring[] = [];
  if (!scale) return found;
  const place = (x: number, y: number) => ({ X: Math.round(x * +scale[2] * FINE), Y: Math.round((+scale[1] - y * +scale[2]) * FINE) });
  for (const [, d] of svg.matchAll(/<path\b[^>]*\bd="([^"]*)"/g)) {
    let x = 0, y = 0, sx = 0, sy = 0, ring: Ring = [];
    const close = () => {
      if (ring.length > 2) {
        const xs = ring.map(p => p.X / FINE), ys = ring.map(p => p.Y / FINE);
        const reach = (values: number[], pick: 'min' | 'max') => values.reduce((a, b) => Math[pick](a, b));
        if (reach(xs, 'max') > box[0] && reach(xs, 'min') < box[2] && reach(ys, 'max') > box[1] && reach(ys, 'min') < box[3]) found.push(ring);
      }
      ring = [];
    };
    for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
      const n = rest.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
      if (command === 'z' || command === 'Z') { close(); x = sx; y = sy; continue; }
      if (command === 'M' || command === 'm') {
        close();
        x = command === 'M' ? n[0] : x + n[0]; y = command === 'M' ? n[1] : y + n[1]; sx = x; sy = y; ring.push(place(x, y));
        for (let i = 2; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; ring.push(place(x, y)); }
      } else if (command === 'l') for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; ring.push(place(x, y)); }
      else if (command === 'c') for (let i = 0; i + 5 < n.length; i += 6) {
        for (let k = 1; k <= 5; k++) {
          const t = k / 5, u = 1 - t, a = 3 * u * u * t, b = 3 * u * t * t, c = t * t * t;
          ring.push(place(x + a * n[i] + b * n[i + 2] + c * n[i + 4], y + a * n[i + 1] + b * n[i + 3] + c * n[i + 5]));
        }
        x += n[i + 4]; y += n[i + 5];
      } else return [];
    }
    close();
  }
  return found;
}

type Area = { id: string; label: string; type: string; size: number; shape: Ring[] };
const PULL = /\b(?:tab|pull|puller|strap|loop|webbing|cord|ring|tag|charm|toggle|decoration|trim)\b/i;
/** The drawn pull itself: the tag, link and ring at the slider, with the strap they hang from. */
function hungTab(garment: ImportedGarment, zip: DrawnZip, areas: Area[], local: (p: { X: number; Y: number }, by?: number) => { y: number; off: number }, reach: number): ZipTab {
  const metal = zip.hardware!, rise = Math.max(...metal.flat().map(p => local(p).y));
  const strap = areas.find(item => {
    if (item.size > 70000 || !PULL.test(`${item.label} ${item.type}`)) return false;
    const points = item.shape.flat().map(p => local(p)), near = Math.min(...points.map(p => p.y)), far = Math.max(...points.map(p => p.y));
    const left = Math.min(...points.map(p => p.off)), right = Math.max(...points.map(p => p.off));
    return near > -12 && near < Math.max(reach, rise + 30) && far < 620 && left < 0 && right > 0 && right - left < 220;
  });
  const fine = (paths: Ring[]) => paths.map(ring => ring.map(p => ({ X: p.X * FINE, Y: p.Y * FINE })));
  const coarse = (paths: Ring[]) => paths.map(ring => ring.map(p => ({ X: Math.round(p.X / FINE), Y: Math.round(p.Y / FINE) })));
  const cloth = fine((strap?.shape ?? []).filter(ring => area(ring) > 0)), steel = fine(metal), all = combine(cloth, steel, ClipperLib.ClipType.ctUnion), box = boxOf([...metal, ...(strap?.shape ?? [])]);
  const ink = combine(inkNear(garment, zip.view, [box.minX - 8, box.minY - 8, box.maxX + 8, box.maxY + 8]), grow(all, 6 * FINE), ClipperLib.ClipType.ctIntersection);
  const trace = (paths: Ring[]) => ClipperLib.Clipper.CleanPolygons(paths, 1.5).filter((ring: Ring) => ring.length > 2)
    .map((ring: Ring) => `M${ring.map(p => { const q = local(p, FINE); return `${q.off.toFixed(1)} ${q.y.toFixed(1)}`; }).join('L')}Z`).join('');
  const points = [...metal, ...(strap?.shape ?? [])].flat().map(p => local(p)), length = Math.max(...points.map(p => p.y));
  return { part: strap?.id ?? '', shape: trace(grow(cloth, 3 * FINE)), metal: trace(grow(steel, 3 * FINE)), ink: trace(ink), grain: '', length, from: Math.min(...points.map(p => p.y)), half: Math.max(...points.map(p => Math.abs(p.off))),
    area: coarse(grow(grow(all, 16 * FINE), -6 * FINE).filter(ring => area(ring) > 0)) };
}

/** A strap, loop or tab joined to the slider: it is the zip's pull, so it goes where the slider goes. */
function tabOf(garment: ImportedGarment, zip: DrawnZip, areas: { id: string; label: string; type: string; size: number; shape: Ring[] }[]): ZipTab | undefined {
  if (!zip.slider || zip.curve) return undefined;
  const { length, at } = frame(zip), ux = (zip.end.x - zip.start.x) / length, uy = (zip.end.y - zip.start.y) / length;
  // Local places are measured from the end of the zip, outwards.
  const local = (p: { X: number; Y: number }, by = 1) => { const x = p.X / by - zip.end.x, y = p.Y / by - zip.end.y; return { y: x * ux + y * uy, off: x * uy - y * ux }; };
  const reach = Math.max(70, zip.slider.half * 2.2);
  if (zip.hardware) return hungTab(garment, zip, areas, local, reach);
  for (const area of areas) {
    if (area.size > 70000 || !PULL.test(`${area.label} ${area.type}`)) continue;
    const points = area.shape.flat().map(p => local(p)), near = Math.min(...points.map(p => p.y)), far = Math.max(...points.map(p => p.y));
    const left = Math.min(...points.map(p => p.off)), right = Math.max(...points.map(p => p.off));
    if (near < -12 || near > reach || far > 520 || left > 0 || right < 0 || right - left > 220) continue;
    // Everything between the strap and the slider comes too, such as the ring that links them.
    const corner = (y: number, off: number) => { const p = at(length + y, off); return { X: Math.round(p.x * FINE), Y: Math.round(p.y * FINE) }; };
    const box: Ring = [corner(1, left - 26), corner(far + 3, left - 5), corner(far + 3, right + 5), corner(1, right + 26)];
    const xs = box.map(p => p.X / FINE), ys = box.map(p => p.Y / FINE);
    const ink = combine(inkNear(garment, zip.view, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), [box], ClipperLib.ClipType.ctIntersection);
    const fine = area.shape.map(ring => ring.map(p => ({ X: p.X * FINE, Y: p.Y * FINE })));
    const outline = grow(grow(combine(ink, fine, ClipperLib.ClipType.ctUnion), 5 * FINE), -5 * FINE).filter(ring => ClipperLib.Clipper.Area(ring) > 0);
    // The link below the strap is a solid piece of hardware, closed off where the drawn slider began.
    const link = ink.flat().filter(p => local(p, FINE).y < near + 6), piece = near > 8 && link.length > 2 ? hull(link) : [];
    const shape = combine(outline.length ? outline : fine, piece.length > 2 ? [piece] : [], ClipperLib.ClipType.ctUnion);
    const edge = piece.length > 2 ? combine(grow([piece], 2 * FINE), grow([piece], -2 * FINE), ClipperLib.ClipType.ctDifference) : [];
    const trace = (paths: Ring[]) => ClipperLib.Clipper.CleanPolygons(paths, 1.5).filter((ring: Ring) => ring.length > 2)
      .map((ring: Ring) => `M${ring.map(p => { const q = local(p, FINE); return `${q.off.toFixed(1)} ${q.y.toFixed(1)}`; }).join('L')}Z`).join('');
    const lines: Ring[] = [];
    for (let off = left + 5; off < right; off += 6) lines.push([corner(near, off), corner(far, off), corner(far, off + 1.4), corner(near, off + 1.4)]);
    const coarse = (paths: Ring[]) => paths.map(ring => ring.map(p => ({ X: Math.round(p.X / FINE), Y: Math.round(p.Y / FINE) })));
    return { part: area.id, shape: trace(shape), ink: trace(combine(ink, edge, ClipperLib.ClipType.ctUnion)), grain: trace(combine(lines, fine, ClipperLib.ClipType.ctIntersection)), length: far, half: Math.max(-left, right), area: grow(coarse(shape), 4) };
  }
  return undefined;
}

interface ZipShape { tab?: ZipTab; zip: DrawnZip; inner: Set<string>; covers: Map<string, Ring[]>; under: string; stitches: string; seam: string; hems: string; hem?: { at: (off: number) => number; reach: number; stitch: number; inner: Ring[]; beyond: Ring[] }; above: string; window: Ring[]; edges?: ZipRails['edges'] }
const shapes = new WeakMap<object, Map<string, ZipShape>>();
const toRing = (points: Point[]): Ring => points.map(p => ({ X: Math.round(p.x), Y: Math.round(p.y) }));
function frame(zip: Pick<DrawnZip, 'start' | 'end'>) {
  const length = Math.hypot(zip.end.x - zip.start.x, zip.end.y - zip.start.y) || 1, dx = (zip.end.x - zip.start.x) / length, dy = (zip.end.y - zip.start.y) / length;
  return { length, at: (y: number, off: number): Point => ({ x: zip.start.x + dx * y + dy * off, y: zip.start.y + dy * y - dx * off }) };
}

/** What lies under and beside a drawn zip: the drawn lines to lift out, and the fabric that closes over it. */
function shapeOf(garment: ImportedGarment, zip: DrawnZip): ZipShape {
  const data = constructionRegionsForView(garment, zip.view)!;
  const cached = shapes.get(data)?.get(zip.id);
  if (cached) return cached;
  const { length, at } = frame(zip), regions = data.regions.filter(region => region.view === zip.view && !zip.parts.includes(region.id) && !region.decorative && region.path);
  const everything = regions.map(region => ({ id: region.id, label: region.label, type: String(region.semanticType), shape: evenOdd(rings(region.path)) })).map(area => ({ ...area, size: Math.abs(area.shape.reduce((sum, ring) => sum + ClipperLib.Clipper.Area(ring), 0)) }));
  const tab = tabOf(garment, zip, everything), areas = everything.filter(area => area.id !== tab?.part);
  const covers = new Map<string, Ring[]>(), inner = new Set<string>();
  const start = (side: 1 | -1) => side < 0 ? zip.rails.minusStart : zip.rails.plusStart, values = (side: 1 | -1) => side < 0 ? zip.rails.minus : zip.rails.plus;
  const tip = zip.open * length;
  const drawn = (side: 1 | -1, y: number) => zip.open && y < tip ? railAt(values(side), (tip - y) / (length - start(side))) : 0;
  const outer = (side: 1 | -1, y: number) => side * (drawn(side, y) + zip.tape);
  const stations = (side: 1 | -1, from = start(side), to = length) => Array.from({ length: 65 }, (_, i) => from + (to - from) * i / 64);
  const band = (from: number, to: number, side: 1 | -1, near: (y: number) => number, far: (y: number) => number) => {
    const ys = stations(side, from, to);
    return toRing([...ys.map(y => at(y, side * near(y))), ...[...ys].reverse().map(y => at(y, side * far(y)))]);
  };
  const curved = Boolean(zip.curve);
  // The drawn zip itself: tapes, teeth, slider and pull.
  const drawnZip = curved ? grow(evenOdd(rings(sources(garment, zip.view).find(item => zip.id.startsWith(item.id))!.path)), LINE + 2)
    : ([-1, 1] as const).map(side => band(start(side) - 2, length + (zip.open === 1 ? 0 : 2), side, y => Math.max(0, drawn(side, y) - LINE - 2), y => drawn(side, y) + zip.tape + LINE));
  if (!curved && zip.open) drawnZip.push(...grow(evenOdd(rings(sources(garment, zip.view).find(item => zip.id.startsWith(item.id))!.path)), LINE + 2));
  if (!curved && zip.slider) drawnZip.push(toRing([at(zip.slider.from, -zip.slider.half), at(zip.slider.to, -zip.slider.half), at(zip.slider.to, zip.slider.half), at(zip.slider.from, zip.slider.half)]));
  // Joined one at a time: overlapping shapes drawn in opposite directions would cancel each other out.
  const join = (pieces: Ring[][]) => pieces.reduce<Ring[]>((sum, piece) => combine(sum, piece, ClipperLib.ClipType.ctUnion), []);
  const under = curved ? drawnZip : join(drawnZip.map(ring => [ring]));
  const hems: Ring[] = [], mouth = new Map<1 | -1, string>();
  let clear: Ring[] = [];
  let stitches = '', edges: ZipRails['edges'], open: Ring[] = [];
  if (zip.open && !curved) {
    // The topstitch that followed the drawn opening moves with the zip.
    const beyond = zip.hardware ? 78 : 42, thread = ([-1, 1] as const).map(side => band(start(side) - (zip.hardware ? 6 : 44), length + (zip.hardware ? 60 : 0), side, y => Math.max(0, drawn(side, y) - LINE), y => drawn(side, y) + zip.tape + beyond));
    stitches = pathOf(thread);
    if (zip.hardware) {
      // Everything drawn along the zip goes with it, up to the garment's own outline and hem.
      const cloth = grow(grow(join([...everything.map(area => area.shape), under]), 12), -24), edge = areas.filter(area => EDGE.includes(area.type)).flatMap(area => grow(area.shape, 3));
      clear = combine(combine(join(thread.map(ring => [ring])), cloth, ClipperLib.ClipType.ctIntersection), edge, ClipperLib.ClipType.ctDifference);
    }
    const between: Ring = toRing([...stations(-1).map(y => at(y, outer(-1, y) - LINE)), ...stations(1).reverse().map(y => at(y, outer(1, y) + LINE))]);
    const size = (paths: Ring[]) => Math.abs(paths.reduce((sum, ring) => sum + ClipperLib.Clipper.Area(ring), 0));
    for (const area of areas) if (size(combine(area.shape, [between], ClipperLib.ClipType.ctIntersection)) > .6 * size(area.shape)) inner.add(area.id);
    const insides = areas.filter(area => inner.has(area.id)).flatMap(area => area.shape);
    const hem = Math.max(start(-1), start(1)) + 46;
    if (insides.length) {
      const sample = (side: 1 | -1) => {
        const far = values(side).at(-1)!, found = Array.from({ length: 13 }, (_, i) => {
          const off = side * far * i / 12, strip = toRing([at(-200, off - 3), at(length * .6, off - 3), at(length * .6, off + 3), at(-200, off + 3)]);
          const local = combine(insides, [strip], ClipperLib.ClipType.ctIntersection).flat().map(p => ((p.X - zip.start.x) * (zip.end.x - zip.start.x) + (p.Y - zip.start.y) * (zip.end.y - zip.start.y)) / length);
          return local.length ? Math.max(-160, Math.min(...local)) : undefined;
        });
        return found.map((value, i) => value ?? found.slice(0, i).reverse().find(item => item !== undefined) ?? start(side));
      };
      edges = { minus: sample(-1), plus: sample(1) };
    }
    const window: Ring[] = [toRing([...stations(-1, hem).map(y => at(y, outer(-1, y) - LINE)), at(zip.slider!.to, -zip.slider!.half), at(zip.slider!.to, zip.slider!.half), ...stations(1, hem).reverse().map(y => at(y, outer(1, y) + LINE))])];
    const all = join([...(insides.length ? [...window.map(ring => [ring]), grow(insides, 3)] : [[between]]), under, clear]);
    if (insides.length) open = all;
    const reach = zip.hardware ? 150 : 60;
    for (const side of [-1, 1] as const) {
      // Fabric beside the tape follows it: each panel closes over its own stretch.
      const ys = stations(side, start(side), length), beside = ys.map(y => { const p = at(y, outer(side, y) + side * 16); return areas.find(area => !inner.has(area.id) && insideRings(area.shape, p.x, p.y))?.id; });
      // A short stretch at the end, such as a hem band beside the opening, belongs to the panel next to it.
      for (let i = 0, j = 0; i < ys.length; i = j) { for (j = i + 1; j < ys.length && beside[j] === beside[i]; j++); if (j - i < 7) beside.fill(undefined, i, j); }
      const nearest = (i: number) => { for (let d = 0; d < ys.length; d++) { const found = beside[i - d] ?? beside[i + d]; if (found) return found; } return undefined; };
      const first = nearest(0);
      if (first) mouth.set(side, first);
      for (let i = 0; i < ys.length; i++) {
        const id = nearest(i); let j = i;
        while (j + 1 < ys.length && nearest(j + 1) === id) j++;
        if (id) {
          const from = i ? (ys[i - 1] + ys[i]) / 2 : -120 + start(side), to = j < ys.length - 1 ? (ys[j] + ys[j + 1]) / 2 : length + 140;
          const strip = toRing([at(from, 0), ...ys.slice(i, j + 1).map(y => at(y, 0)), at(to, 0), at(to, side * (zip.slider!.half + LINE)), ...ys.slice(i, j + 1).reverse().map(y => at(y, outer(side, y) + side * reach)), at(from, outer(side, start(side)) + side * reach)]);
          covers.set(id, [...(covers.get(id) ?? []), ...combine(all, [strip], ClipperLib.ClipType.ctIntersection)]);
        }
        i = j;
      }
    }
  } else if (!curved) {
    // The topstitch drawn beside it is sewn by the working zip instead. Stitching that crosses it, at a hem or the neck, stays.
    const hems = areas.filter(area => EDGE.includes(area.type) || area.type === 'hood' || area.type === 'collar').flatMap(area => grow(area.shape, 30));
    stitches = pathOf(combine([toRing([at(40, -sewnWidth(zip)), at(length - 40, -sewnWidth(zip)), at(length - 40, sewnWidth(zip)), at(40, sewnWidth(zip))])], hems, ClipperLib.ClipType.ctDifference));
    // Drawn closed: the panels meet behind the tape.
    for (const side of [-1, 1] as const) for (const [id, from, to] of runsBeside(side)) covers.set(id, [...(covers.get(id) ?? []), toRing([at(from, 0), at(to, 0), at(to, side * (zip.tape + LINE)), at(from, side * (zip.tape + LINE))])]);
  }
  function runsBeside(side: 1 | -1): [string, number, number][] {
    const ys = stations(side, 0, length), found = ys.map(y => { const p = at(y, side * (zip.tape + 14)); return areas.find(area => insideRings(area.shape, p.x, p.y))?.id; }), out: [string, number, number][] = [];
    found.forEach((id, i) => { if (!id) return; const last = out.at(-1); if (last && last[0] === id) last[2] = ys[i]; else out.push([id, last ? last[2] : 0, ys[i]]); });
    return out;
  }
  const beside: (string | undefined)[] = [];
  if (tab) for (const side of [-1, 1] as const) {
    // The cloth carries on underneath the strap.
    const found = [.5, .25, .75, .9].map(share => { const p = at(length + tab.length * share, side * (tab.half + 24)); return areas.find(area => insideRings(area.shape, p.x, p.y))?.id; }).find(Boolean);
    beside.push(found);
    const half = toRing([at(length - 4, 0), at(length + tab.length + 20, 0), at(length + tab.length + 20, side * (tab.half + 40)), at(length - 4, side * (tab.half + 40))]);
    if (found) covers.set(found, combine(covers.get(found) ?? [], combine(tab.area, [half], ClipperLib.ClipType.ctIntersection), ClipperLib.ClipType.ctUnion));
  }
  // Where the zip opens straight through the garment's own bottom edge, that edge is made whole again.
  let hem: ZipShape['hem'];
  if (zip.hardware && mouth.size === 2 && !areas.some(area => EDGE.includes(area.type) && combine(area.shape, grow(under, 14), ClipperLib.ClipType.ctIntersection).length)) {
    const ux = (zip.end.x - zip.start.x) / length, uy = (zip.end.y - zip.start.y) / length;
    const local = (p: { X: number; Y: number }, by = 1) => { const x = p.X / by - zip.start.x, y = p.Y / by - zip.start.y; return { y: x * ux + y * uy, off: x * uy - y * ux }; };
    const across = Math.max(-outer(-1, start(-1)), outer(1, start(1))) + 90, points: { y: number; off: number }[] = [];
    for (const side of [-1, 1] as const) {
      const shape = areas.find(area => area.id === mouth.get(side))!.shape;
      for (let step = 0; step < 9; step++) {
        const off = side * (across + step * 18), strip = toRing([at(-220, off - 2), at(length * .5, off - 2), at(length * .5, off + 2), at(-220, off + 2)]), found = combine(shape, [strip], ClipperLib.ClipType.ctIntersection).flat().map(p => local(p).y);
        if (found.length) points.push({ y: Math.min(...found), off });
      }
    }
    if (points.filter(p => p.off < 0).length > 3 && points.filter(p => p.off > 0).length > 3) {
      // The edge on both sides, carried across as one curve.
      const sum = (f: (p: typeof points[number]) => number) => points.reduce((total, p) => total + f(p), 0), k = 1 / across;
      const m = [0, 1, 2].map(r => [0, 1, 2].map(c => sum(p => (p.off * k) ** (r + c)))), v = [0, 1, 2].map(r => sum(p => p.y * (p.off * k) ** r));
      for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = 0; c < 3; c++) m[r][c] -= f * m[i][c]; v[r] -= f * v[i]; }
      const [a, b, c] = v.map((value, i) => value / m[i][i]), fit = (off: number) => a + b * off * k + c * (off * k) ** 2;
      // It meets the drawn edge exactly where the two join.
      const [before, after] = [-1, 1].map(side => { const p = points.find(point => point.off === side * across); return p ? p.y - fit(p.off) : 0; }), edgeAt = (off: number) => fit(off) + before + (after - before) * Math.max(0, Math.min(1, (off * k + 1) / 2));
      if (Math.max(...points.map(p => Math.abs(fit(p.off) - p.y))) < 14) {
        const steps = Array.from({ length: 25 }, (_, i) => -across + across * 2 * i / 24), zone = (from: number, to: number) => toRing([...steps.map(off => at(edgeAt(off) + from, off)), ...[...steps].reverse().map(off => at(edgeAt(off) + to, off))]);
        for (const side of [-1, 1] as const) {
          const half = toRing([at(-400, 0), at(length, 0), at(length, side * (across + 2)), at(-400, side * (across + 2))]), id = mouth.get(side)!;
          covers.set(id, [...(covers.get(id) ?? []), ...combine([zone(0, 90)], [half], ClipperLib.ClipType.ctIntersection)]);
        }
        for (const [id, cover] of covers) covers.set(id, combine(join(cover.map(ring => [ring])), [zone(-300, 0)], ClipperLib.ClipType.ctDifference));
        const spare = grow(insidesOf(), 8), near = zone(-24, 74), box = boxOf([toRing([at(-60, -across - 170), at(160, -across - 170), at(160, across + 170), at(-60, across + 170)])]);
        const marks = inkNear(garment, zip.view, [box.minX, box.minY, box.maxX, box.maxY]).map(mark => { const size = boxOf([mark]); return { wide: Math.max(size.maxX - size.minX, size.maxY - size.minY) / FINE, ...local({ X: (size.minX + size.maxX) / 2, Y: (size.minY + size.maxY) / 2 }, FINE) }; })
          .filter(mark => mark.wide > 5 && mark.wide < 40 && Math.abs(mark.off) > across - 30 && Math.abs(mark.off) < across + 170).map(mark => mark.y - edgeAt(mark.off)).filter(y => y > 8 && y < 70);
        clear = join([clear, combine([near], spare, ClipperLib.ClipType.ctDifference)]);
        // The tapes run right down to that edge.
        const ends = (side: 1 | -1) => Array.from({ length: 13 }, (_, i) => edgeAt(side * values(side).at(-1)! * i / 12));
        edges = { minus: ends(-1), plus: ends(1) };
        hem = { at: edgeAt, beyond: [zone(-300, 0)], reach: across, stitch: marks.length > 4 ? median(marks) : 0, inner: combine([near], spare, ClipperLib.ClipType.ctIntersection) };
      }
    }
  }
  function insidesOf() { return areas.filter(area => inner.has(area.id)).flatMap(area => area.shape); }
  if (zip.open && !curved) {
    // Lifting the zip out must not break the line of a hem or band it ran into.
    for (const area of areas) if (!covers.has(area.id) && !inner.has(area.id)) hems.push(...combine(combine(grow(area.shape, 2), grow(area.shape, -2), ClipperLib.ClipType.ctDifference), under, ClipperLib.ClipType.ctIntersection));
  }
  if (curved) {
    const p = zip.curve![6], beside = areas.map(area => ({ id: area.id, far: Math.min(...area.shape.flat().map(q => Math.hypot(q.X - p.x, q.Y - p.y))) })).sort((a, b) => a.far - b.far)[0];
    if (beside) covers.set(beside.id, under);
  }
  const line = curved ? zip.curve! : [at(0, 0), at(length, 0)];
  // One panel on both sides has no seam to show.
  const whole = new Set(beside.filter(Boolean)).size === 1 && Boolean(zip.hardware || beside[0] === beside[1]);
  const top = whole ? [] : tab ? [at(length, 0), at(length + tab.length, 0)] : zip.open && zip.slider && zip.slider.to > length + 6 ? [at(length, 0), at(zip.slider.to, 0)] : [];
  const trace = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  const result: ZipShape = { zip, tab, above: trace(top), window: open, edges, inner, covers, under: pathOf(join([under, clear, tab?.area ?? []])), stitches: stitches + (tab ? pathOf(tab.area) : ''), seam: whole ? '' : trace(top.length ? [line[0], top[1]] : line), hems: pathOf(hems), hem };
  const stored = shapes.get(data) ?? new Map<string, ZipShape>();
  stored.set(zip.id, result);
  shapes.set(data, stored);
  return result;
}

const panels = new Map<string, Ring[]>();
function panelRings(path: string) {
  const known = panels.get(path);
  if (known) return known;
  if (panels.size > 24) panels.clear();
  const found = evenOdd(rings(fillStitchHoles(path)));
  panels.set(path, found);
  return found;
}

const closedPanels = new WeakMap<ZipShape, Map<string, string>>();

export interface WorkingZips {
  key: string;
  /** Drawn zip pieces that a working zip replaced. */
  replaced: Set<string>;
  /** A panel's shape now: outer panels gain the fabric the zip closes, the panel behind loses it. */
  panel: (id: string, path: string) => string;
  /** Cloth cut back to a hem that was made whole again. */
  trim: (path: string) => string;
  mask: (id: string, stitches: boolean) => string;
  /** Where a zip opens through a stitched hem: the hem's stitching carried on to the zip, and which drawn dashes it takes over. */
  hemStitches: { key: string; dashes: Dash[]; keeps: (dash: Dash) => boolean; inside: (dash: Dash) => boolean; mask: (id: string) => string } | null;
  seams: string;
}
const BOUNDS = 'maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048"';

/** An uploaded garment's fabric as it is with every zip shut (the panel behind: whole). It never depends on where a slider is,
 *  so prints keep one outline and only the opening itself is cut live. */
export function zipFabric(garment: ImportedGarment, view: ImportedGarmentView, details: GarmentDetail[]): { closed: (id: string, path: string) => string | undefined; inside: (id: string) => boolean } | null {
  const active = drawnZips(garment, view).filter(zip => details.some(item => item.importedClosureId === zip.id && item.zipDrawing === zip.drawing && (item.view ?? 'front') === view)).map(zip => ({ shape: shapeOf(garment, zip) }));
  if (!active.length) return null;
  return {
    inside: id => active.some(({ shape }) => shape.inner.has(id)),
    closed: (id, path) => {
      const covers = active.flatMap(({ shape }) => shape.covers.get(id) ?? []), inner = active.find(({ shape }) => shape.inner.has(id))?.shape;
      if (!covers.length && !inner) return undefined;
      const owner = active[0].shape, memo = closedPanels.get(owner) ?? new Map<string, string>(), key = [id, path.length, path.slice(0, 60), ...active.map(({ shape }) => shape.zip.id)].join('|');
      closedPanels.set(owner, memo);
      let found = memo.get(key);
      if (found === undefined) {
        const hem = active.find(({ shape }) => shape.hem && shape.covers.has(id))?.shape.hem, own = hem ? combine(panelRings(path), hem.beyond, ClipperLib.ClipType.ctDifference) : panelRings(path);
        found = pathOf(covers.length ? combine(own, hem ? combine(grow(covers, 3), hem.beyond, ClipperLib.ClipType.ctDifference) : grow(covers, 3), ClipperLib.ClipType.ctUnion)
          : inner!.inner.size === 1 ? combine(own, inner!.window, ClipperLib.ClipType.ctUnion) : own);
        memo.set(key, found);
      }
      return found;
    },
  };
}

/** The changes to a drawing once its zips have been moved, restyled or removed. */
export function workingZips(garment: ImportedGarment, view: ImportedGarmentView, details: GarmentDetail[]): WorkingZips | null {
  const zips = drawnZips(garment, view);
  if (!zips.length) return null;
  const active = zips.flatMap(zip => {
    const detail = details.find(item => item.importedClosureId === zip.id && item.zipDrawing === zip.drawing && (item.view ?? 'front') === view);
    return detail && !isZipAsDrawn(detail) ? [{ detail, shape: shapeOf(garment, zip) }] : [];
  });
  if (!active.length) return null;
  const fabrics = new Map<string, Ring[]>();
  for (const { detail, shape } of active) {
    const { zip } = shape;
    const clear = detail.hidden || !zip.open || zip.curve ? [] : [zipWindow(detail)];
    for (const [id, cover] of shape.covers) fabrics.set(id, [...(fabrics.get(id) ?? []), ...(clear.length ? combine(cover, clear, ClipperLib.ClipType.ctDifference) : cover)]);
  }
  const key = active.map(({ shape }) => shape.zip.id).join('-').replace(/[^\w-]/g, '');
  return { key: `${view}-${key}`, replaced: new Set(active.filter(({ shape }) => zips.filter(zip => zip.id.replace(/#\d$/, '') === shape.zip.id.replace(/#\d$/, '')).every(zip => active.some(item => item.shape.zip === zip))).flatMap(({ shape }) => [shape.zip.id.replace(/#\d$/, ''), ...shape.zip.parts, ...(shape.tab?.part ? [shape.tab.part] : [])])),
    trim: path => { const beyond = active.flatMap(({ shape }) => shape.hem?.beyond ?? []); return beyond.length ? pathOf(combine(panelRings(path), beyond, ClipperLib.ClipType.ctDifference)) : path; },
    panel: (id, path) => {
      const gained = fabrics.get(id), inner = active.find(({ shape }) => shape.inner.has(id))?.shape;
      if (!gained?.length && !inner) return path;
      const hem = active.find(({ shape }) => shape.hem && shape.covers.has(id))?.shape.hem, own = hem ? combine(panelRings(path), hem.beyond, ClipperLib.ClipType.ctDifference) : panelRings(path);
      return pathOf(gained?.length ? combine(own, hem ? combine(grow(gained, 3), hem.beyond, ClipperLib.ClipType.ctDifference) : grow(gained, 3), ClipperLib.ClipType.ctUnion) : combine(inner!.inner.size === 1 ? combine(own, inner!.window, ClipperLib.ClipType.ctUnion) : own, [...[...fabrics.values()].flat(), ...(inner!.hem?.beyond ?? [])], ClipperLib.ClipType.ctDifference)) || 'M0 0Z';
    },
    mask: (id, stitches) => `<mask id="${id}" ${BOUNDS} style="mask-type:luminance"><rect width="2048" height="2048" fill="#fff"/>${active.map(({ detail, shape }) => `<path d="${shape.under}" fill="#000"/>${stitches && shape.stitches ? `<path d="${shape.stitches}" fill="#000"/>` : ''}${shape.hem ? `<path d="${pathOf(detail.hidden ? shape.hem.inner : combine(shape.hem.inner, [zipWindow(detail)], ClipperLib.ClipType.ctDifference))}" fill="#000"/>` : ''}`).join('')}</mask>`,
    // Where a drawn slider sat above the zip, the closed fabric keeps its seam.
    seams: active.map(({ detail, shape }) => ({ d: detail.hidden ? shape.seam : shape.above })).filter(({ d }) => d).map(({ d }) => `<path d="${d}" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>`).join('') + active.filter(({ shape }) => shape.hems).map(({ shape }) => `<path d="${shape.hems}" fill="#000000"/>`).join('') + active.map(({ detail, shape }) => hemLine(detail, shape)).join(''),
    hemStitches: hemStitches(key, active) };
}

/** The bottom edge of the closed cloth, up to each side of the opening. */
function hemLine(detail: GarmentDetail, { hem, zip }: ZipShape): string {
  if (!hem) return '';
  const { length, at } = frame(zip), profile = openingGapProfile(detail, detail.opening!.width, length), open = !detail.hidden && profile.amount > 0;
  return ([-1, 1] as const).map(side => {
    const near = open ? profile.halfGap(profile.stationsFor(side)[0], side) : 0, line = (up: number) => Array.from({ length: 13 }, (_, i) => { const off = side * (near + (hem.reach + 2 - near) * i / 12), p = at(hem.at(off) + up, off); return `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join('');
    return `<path d="${line(-3)}" fill="none" stroke="#000000" stroke-width="6" stroke-linecap="round"/>`;
  }).join('');
}

const hemDashCache = new WeakMap<ZipShape, Dash[]>();
/** The stitching of a hem the zip opens through, sewn right up to the zip. The dashes stay put as it slides; only the opening's mask moves. */
function hemStitches(key: string, active: { detail: GarmentDetail; shape: ZipShape }[]): WorkingZips['hemStitches'] {
  const sewn = active.filter(({ shape }) => shape.hem?.stitch);
  if (!sewn.length) return null;
  const dashes = sewn.flatMap(({ shape }) => {
    const known = hemDashCache.get(shape);
    if (known) return known;
    const { at } = frame(shape.zip), hem = shape.hem!, count = Math.max(2, Math.round(hem.reach * 2 / 22)), step = hem.reach * 2 / count;
    const made = Array.from({ length: count }, (_, i): Dash => {
      const off = -hem.reach + step * (i + .5), a = at(hem.at(off - 6.5) + hem.stitch, off - 6.5), b = at(hem.at(off + 6.5) + hem.stitch, off + 6.5);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x), length: 13, thickness: 3.5 };
    });
    hemDashCache.set(shape, made);
    return made;
  });
  const inner = sewn.flatMap(({ shape }) => shape.hem!.inner), under = active.flatMap(({ shape }) => panelRings(shape.under));
  return { key: key + sewn.map(({ shape }) => `${shape.zip.id}${shape.hem!.reach.toFixed(1)}`).join(), dashes, inside: dash => insideRings(inner, dash.x, dash.y), keeps: dash => !insideRings(under, dash.x, dash.y),
    mask: id => `<mask id="${id}" ${BOUNDS} style="mask-type:luminance"><rect width="2048" height="2048" fill="#fff"/>${sewn.filter(({ detail }) => !detail.hidden).map(({ detail }) => `<path d="${pathOf([zipWindow(detail)].filter(ring => ring.length))}" fill="#000" style="stroke:none"/>`).join('')}</mask>` };
}

/** The opening between the two rows of teeth, past the hem so the fabric edge is clean. */
function zipWindow(detail: GarmentDetail): Ring {
  const opening = detail.opening!, { length, at } = frame(opening), profile = openingGapProfile(detail, opening.width, length);
  if (!profile.amount) return [];
  const edge = (side: 1 | -1) => { const ys = profile.stationsFor(side).filter(y => y <= profile.tip); return [at(ys[0] - 160, side * profile.halfGap(ys[0], side)), ...ys.map(y => at(y, side * profile.halfGap(y, side)))]; };
  return toRing([...edge(-1), ...edge(1).reverse()]);
}

/** What an uploaded garment's zips show right now, and that gap with the zip's own tape around it. */
export function drawnZipOpening(details: GarmentDetail[]): { through: string; taken: string; widest: string } | undefined {
  const own = details.filter(detail => detail.zipDrawing && detail.importedClosureId && detail.opening), shown = own.filter(detail => !detail.hidden);
  if (!own.length) return undefined;
  const taken = (detail: GarmentDetail): Ring[] => {
    const opening = detail.opening!, tape = opening.width * ZIP_TAPE + 1;
    if (opening.curve?.length) return openingGap(detail, tape, 2).flat().map(ring => toRing(ring.map(([x, y]) => ({ x, y }))));
    const { length, at } = frame(opening), profile = openingGapProfile(detail, opening.width, length), ys = Array.from({ length: 65 }, (_, i) => length * i / 64);
    const edge = (side: 1 | -1) => ys.map(y => at(y, side * (profile.halfGap(y, side) + tape)));
    return [toRing([...edge(-1), ...edge(1).reverse()])];
  };
  const through = (detail: GarmentDetail): Ring[] => { if (detail.opening!.curve?.length) return openingGap(detail).flat().map(ring => toRing(ring.map(([x, y]) => ({ x, y })))); const gap = zipWindow(detail); return gap.length ? [gap] : []; };
  const gaps = shown.flatMap(through);
  // As far as each zip was drawn open: where art behind it can be, however far it is closed now.
  const widest = shown.flatMap(detail => { const drawn = Number((JSON.parse(detail.zipAsDrawn ?? '[]') as unknown[])[6]) || 0, now = detail.zipSliderPosition ?? 0; return drawn > now ? through({ ...detail, zipSliderPosition: drawn }) : through(detail); });
  return { widest: widest.length ? pathOf(widest) : '', through: gaps.length ? pathOf(gaps) : '', taken: pathOf(combine(gaps, shown.flatMap(taken), ClipperLib.ClipType.ctUnion)) };
}

/** The drawing's lines without the zip that was drawn there. */
export function withoutDrawnZips(svg: string, zips: WorkingZips | null, stitches = false): string {
  if (!zips || !svg.includes('</svg>')) return svg;
  const id = `zip-lines-${stitches ? 'thread-' : ''}${zips.key}`;
  return svg.replace(/^([\s\S]*?<svg\b[^>]*>)([\s\S]*)<\/svg>\s*$/, (_all, head: string, body: string) => `${head}<defs>${zips.mask(id, stitches)}</defs><g mask="url(#${id})">${body}</g></svg>`);
}
