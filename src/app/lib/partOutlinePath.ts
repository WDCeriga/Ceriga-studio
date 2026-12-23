type Point = { x: number; y: number };
const cache = new Map<string, string>();

const areaOf = (points: Point[], from = 0, to = points.length - 1) => {
  let sum = 0;
  for (let i = from; i <= to; i++) { const a = points[i], b = points[i === to ? from : i + 1]; sum += a.x * b.y - b.x * a.y; }
  return Math.abs(sum) / 2;
};

/** Skips slits: places where the edge runs in along a drawn fold and straight back out again. */
function withoutSlits(points: Point[], step: number, width: number) {
  const kept: Point[] = [];
  const reach = Math.min(points.length - 1, Math.floor(points.length * .3));
  for (let i = 0; i < points.length; i++) {
    kept.push(points[i]);
    for (let j = Math.min(points.length - 1, i + reach); (j - i) * step > width * 4; j--) {
      if (Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) > width) continue;
      if (areaOf(points, i, j) < (j - i) * step * width * .5) { i = j - 1; break; }
    }
  }
  return kept;
}

const lengthOf = (loop: Point[]) => loop.reduce((sum, point, i) => i ? sum + Math.hypot(point.x - loop[i - 1].x, point.y - loop[i - 1].y) : 0, 0);

/** Reads the lines and curves of a path straight from its text: many times faster than asking the browser to walk it. */
function readLoops(d: string): Point[][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const loops: Point[][] = [];
  let at = 0, command = '', x = 0, y = 0, startX = 0, startY = 0, loop: Point[] = [];
  const next = () => { const value = Number(tokens[at++]); if (!Number.isFinite(value)) throw new Error('Unreadable path'); return value; };
  while (at < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[at])) command = tokens[at++];
    const relative = command === command.toLowerCase(), baseX = relative ? x : 0, baseY = relative ? y : 0, kind = command.toUpperCase();
    if (kind === 'Z') { loop.push({ x: startX, y: startY }); x = startX; y = startY; continue; }
    if (kind === 'M') { x = startX = baseX + next(); y = startY = baseY + next(); loops.push(loop = [{ x, y }]); command = relative ? 'l' : 'L'; continue; }
    if (kind === 'C') {
      const x1 = baseX + next(), y1 = baseY + next(), x2 = baseX + next(), y2 = baseY + next(), endX = baseX + next(), endY = baseY + next();
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
        loop.push({ x: a * x + b * x1 + c * x2 + e * endX, y: a * y + b * y1 + c * y2 + e * endY });
      }
      x = endX; y = endY; continue;
    }
    if (kind === 'L') { x = baseX + next(); y = baseY + next(); }
    else if (kind === 'H') x = baseX + next();
    else if (kind === 'V') y = baseY + next();
    else throw new Error('Unreadable path');
    loop.push({ x, y });
  }
  return loops;
}

/** The same edge as evenly spaced points. */
function evenly(loop: Point[], step: number): Point[] {
  const points = loop.slice(0, 1);
  let due = step;
  for (let i = 1; i < loop.length; i++) {
    const a = loop[i - 1], b = loop[i], length = Math.hypot(b.x - a.x, b.y - a.y);
    let along = 0;
    while (length - along >= due) { along += due; due = step; points.push({ x: a.x + (b.x - a.x) * along / length, y: a.y + (b.y - a.y) * along / length }); }
    due -= length - along;
  }
  return points;
}

/**
 * The edge of a part as a person sees it. Drawings cut their fold lines out of a part and can leave specks
 * beside it; followed exactly, a highlight would trace those too.
 */
export function partOutlinePath(d: string): string {
  const known = cache.get(d);
  if (known !== undefined) return known;
  let result = d;
  try {
    const read = readLoops(d);
    const total = read.reduce((sum, loop) => sum + lengthOf(loop), 0);
    const step = total / Math.min(1000, Math.max(200, Math.ceil(total / 3)));
    const loops = read.map(loop => evenly(loop, step));
    const all = loops.flat(), xs = all.map(point => point.x), ys = all.map(point => point.y);
    const width = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * .012;
    const areas = loops.map(loop => areaOf(loop));
    const largest = Math.max(...areas);
    const shown = loops.filter((loop, index) => loop.length > 3 && (areas[index] === largest
      || areas[index] > largest * .004 && areas[index] > loop.length * step * width * .5));
    if (total > 0 && shown.length) result = shown.map(loop => `M${withoutSlits(loop, step, width).map(point => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('L')}Z`).join('');
  } catch { /* An unreadable path is outlined exactly as it is. */ }
  if (cache.size > 300) cache.clear();
  cache.set(d, result);
  return result;
}
