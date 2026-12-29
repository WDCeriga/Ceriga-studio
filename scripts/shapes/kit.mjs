// Drawing kit for the shape library: shapes are drawn from fills, strokes and cut-outs, joined for real,
// then written as few smooth curves. No contour overlaps another, so outlines and fills both look right.
import clipperLib from 'clipper-lib';
import svgpath from 'svgpath';
const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType, PolyTree } = clipperLib;
const K = 10000;
const up = points => points.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }));

/** An SVG path as dense points. */
export function flatten(d) {
  const out = []; let now, start;
  svgpath(d).abs().unshort().unarc().iterate(s => {
    const c = s[0], v = s.slice(1);
    if (c === 'M') { start = now = v; out.push({ closed: false, points: [v] }); return; }
    const line = out.at(-1).points;
    if (c === 'Z') { out.at(-1).closed = true; now = start; return; }
    if (c === 'L' || c === 'H' || c === 'V') { now = c === 'H' ? [v[0], now[1]] : c === 'V' ? [now[0], v[0]] : v; line.push(now); return; }
    const [a, b, e] = c === 'C' ? [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]]] : [[now[0] + (v[0] - now[0]) * 2 / 3, now[1] + (v[1] - now[1]) * 2 / 3], [v[2] + (v[0] - v[2]) * 2 / 3, v[3] + (v[1] - v[3]) * 2 / 3], [v[2], v[3]]];
    const n = 96, p = now;
    for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; line.push([0, 1].map(k => u ** 3 * p[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * e[k])); }
    now = e;
  });
  return out;
}
const run = (type, a, b = []) => {
  const c = new Clipper(), tree = new PolyTree(); c.StrictlySimple = true;
  c.AddPaths(a, PolyType.ptSubject, true); if (b.length) c.AddPaths(b, PolyType.ptClip, true);
  c.Execute(type, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return Clipper.PolyTreeToPaths(tree);
};
const grow = (paths, delta, join = JoinType.jtRound, end = EndType.etClosedPolygon) => { const o = new ClipperOffset(4, .002 * K), out = []; o.AddPaths(paths, join, end); o.Execute(out, delta * K); return out; };

export class Shape {
  constructor(paths) { this.paths = paths; }
  add(...others) { return new Shape(run(ClipType.ctUnion, [...this.paths, ...others.flat().flatMap(o => o.paths)])); }
  cut(...others) { return new Shape(run(ClipType.ctDifference, this.paths, others.flat().flatMap(o => o.paths))); }
  keep(other) { return new Shape(run(ClipType.ctIntersection, this.paths, other.paths)); }
  grow(by, sharp) { return new Shape(grow(this.paths, by, sharp ? JoinType.jtMiter : JoinType.jtRound)); }
  /** Softens outside corners, then inside ones. */
  soften(outer, inner = outer) { let s = this; if (outer) s = s.grow(-outer, true).grow(outer); if (inner) s = s.grow(inner, true).grow(-inner); return s; }
  map(f) { const paths = this.paths.map(p => p.map(q => { const [x, y] = f(q.X / K, q.Y / K); return { X: Math.round(x * K), Y: Math.round(y * K) }; })); return new Shape(run(ClipType.ctUnion, paths.map(p => p)).length ? orient(paths) : paths); }
  move(dx, dy) { return this.map((x, y) => [x + dx, y + dy]); }
  scale(sx, sy = sx, cx = 50, cy = 50) { return this.map((x, y) => [cx + (x - cx) * sx, cy + (y - cy) * sy]); }
  turn(deg, cx = 50, cy = 50) { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return this.map((x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); }
  flip(cx = 50) { return this.map((x, y) => [2 * cx - x, y]); }
  mirrored(cx = 50) { return this.add(this.flip(cx)); }
  around(count, cx = 50, cy = 50) { return join(Array.from({ length: count }, (_, i) => this.turn(i * 360 / count, cx, cy))); }
  box() { const xs = this.paths.flat().map(p => p.X / K), ys = this.paths.flat().map(p => p.Y / K); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
}
/** Mirroring reverses direction: put solid contours back to positive and holes to negative. */
function orient(paths) {
  const c = new Clipper(), tree = new PolyTree(); c.StrictlySimple = true; c.AddPaths(paths, PolyType.ptSubject, true);
  c.Execute(ClipType.ctUnion, tree, PolyFillType.pftEvenOdd, PolyFillType.pftEvenOdd); return Clipper.PolyTreeToPaths(tree);
}
export const fill = d => new Shape(run(ClipType.ctUnion, flatten(d).map(p => up(p.points)).map(p => Clipper.Orientation(p) ? p : [...p].reverse())));
export const line = (d, width, cap = 'round', joinStyle = 'round') => {
  const o = new ClipperOffset(6, .002 * K), out = [];
  for (const p of flatten(d)) o.AddPath(up(p.points), { round: JoinType.jtRound, miter: JoinType.jtMiter }[joinStyle], p.closed ? EndType.etClosedLine : { round: EndType.etOpenRound, butt: EndType.etOpenButt, square: EndType.etOpenSquare }[cap]);
  o.Execute(out, width / 2 * K); return new Shape(run(ClipType.ctUnion, out));
};
/** A brush line that swells and thins: widths at even steps along the path. */
export const swell = (d, widths) => {
  const pts = flatten(d)[0].points.filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6), left = [], right = [], lengths = [0];
  pts.forEach((p, i) => i && lengths.push(lengths[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])));
  pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const at = lengths[i] / lengths.at(-1) * (widths.length - 1), k = Math.min(widths.length - 2, Math.floor(at)), t = at - k, s = t * t * (3 - 2 * t), w = (widths[k] * (1 - s) + widths[k + 1] * s) / 2; left.push([p[0] + nx * w, p[1] + ny * w]); right.push([p[0] - nx * w, p[1] - ny * w]); });
  const ring = up([...left, ...right.reverse()]); return new Shape(run(ClipType.ctUnion, [Clipper.Orientation(ring) ? ring : ring.reverse()]));
};
export const circle = (cx, cy, r, ry = r) => fill(`M${cx - r} ${cy}A${r} ${ry} 0 1 1 ${cx + r} ${cy}A${r} ${ry} 0 1 1 ${cx - r} ${cy}Z`);
export const box = (x, y, w, h, r = 0) => { r = Math.min(r, w / 2, h / 2); return fill(r ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`); };
export const poly = (...p) => fill('M' + p.map(q => q.join(' ')).join('L') + 'Z');
export const star = (count, outer, inner, cx = 50, cy = 50, turn = 0) => poly(...Array.from({ length: count * 2 }, (_, i) => { const a = (turn - 90 + i * 180 / count) * Math.PI / 180, r = i % 2 ? inner : outer; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
export const join = list => list[0].add(...list.slice(1));

// ---- points back to curves (Schneider's fit between real corners) ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = a => Math.hypot(a[0], a[1]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1], plus = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s];
const bez = (c, t) => { const u = 1 - t; return [0, 1].map(k => u ** 3 * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t ** 3 * c[3][k]); };
function fit(pts, t1, t2, error, out) {
  if (pts.length === 2) { const d = len(sub(pts[1], pts[0])) / 3; out.push([pts[0], plus(pts[0], t1, d), plus(pts[1], t2, d), pts[1]]); return; }
  let u = [0]; for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + len(sub(pts[i], pts[i - 1]))); u = u.map(v => v / u.at(-1));
  let curve, worst, at;
  for (let round = 0; round < 6; round++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0; const first = pts[0], last = pts.at(-1);
    pts.forEach((p, i) => { const t = u[i], s = 1 - t, b0 = s ** 3, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t ** 3, a1 = [t1[0] * b1, t1[1] * b1], a2 = [t2[0] * b2, t2[1] * b2], r = sub(p, [first[0] * (b0 + b1) + last[0] * (b2 + b3), first[1] * (b0 + b1) + last[1] * (b2 + b3)]); c00 += dot(a1, a1); c01 += dot(a1, a2); c11 += dot(a2, a2); x0 += dot(a1, r); x1 += dot(a2, r); });
    const det = c00 * c11 - c01 * c01, chord = len(sub(last, first)); let l1 = det ? (x0 * c11 - x1 * c01) / det : 0, l2 = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (l1 < chord * 1e-3 || l2 < chord * 1e-3) l1 = l2 = chord / 3;
    curve = [first, plus(first, t1, l1), plus(last, t2, l2), last]; worst = 0; at = pts.length >> 1;
    pts.forEach((p, i) => { const d = len(sub(bez(curve, u[i]), p)); if (d > worst) { worst = d; at = i; } });
    if (worst < error) { out.push(curve); return; }
    if (worst > error * 12) break;
    u = u.map((t, i) => { const q = bez(curve, t), d1 = [0, 1].map(k => 3 * (1 - t) ** 2 * (curve[1][k] - curve[0][k]) + 6 * (1 - t) * t * (curve[2][k] - curve[1][k]) + 3 * t * t * (curve[3][k] - curve[2][k])), d2 = [0, 1].map(k => 6 * (1 - t) * (curve[2][k] - 2 * curve[1][k] + curve[0][k]) + 6 * t * (curve[3][k] - 2 * curve[2][k] + curve[1][k])), e = sub(q, pts[i]), n = dot(d1, d1) + dot(e, d2); return n ? Math.min(1, Math.max(0, t - dot(e, d1) / n)) : t; });
  }
  at = Math.max(1, Math.min(pts.length - 2, at)); const mid = unit(sub(pts[at - 1], pts[at + 1]));
  fit(pts.slice(0, at + 1), t1, mid, error, out); fit(pts.slice(at), [-mid[0], -mid[1]], t2, error, out);
}
function contour(raw, error, scale) {
  let p = raw.map(q => [q.X / K, q.Y / K]); p = p.filter((q, i) => len(sub(q, p[(i + p.length - 1) % p.length])) > .004 * scale);
  const n = p.length, turnAt = i => { const a = unit(sub(p[i], p[(i + n - 1) % n])), b = unit(sub(p[(i + 1) % n], p[i])); return Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180 / Math.PI; };
  // A corner turns sharply at one point; round joins spread the turn over many. A long straight edge stays a straight line.
  const edge = i => len(sub(p[(i + 1) % n], p[i])), corner = p.map((_, i) => turnAt(i) > 17), straight = p.map((_, i) => { const l = edge(i); return l > 3.5 * scale && (corner[i] || l > 3.5 * edge((i + n - 1) % n)) && (corner[(i + 1) % n] || l > 3.5 * edge((i + 1) % n)); });
  let breaks = p.map((_, i) => i).filter(i => corner[i] || straight[i] || straight[(i + n - 1) % n]); if (!breaks.length) { let top = 0; p.forEach((q, i) => { if (q[1] < p[top][1]) top = i; }); breaks = [top]; }
  const r = v => String(Math.round(v * 100) / 100), at = q => r(q[0]) + ' ' + r(q[1]); let d = 'M' + at(p[breaks[0]]);
  // Leaving a smooth join, the curve follows the edge it came from.
  const heading = i => { const before = (i + n - 1) % n; return straight[before] ? unit(sub(p[i], p[before])) : straight[i] ? unit(sub(p[(i + 1) % n], p[i])) : unit(sub(p[(i + 1) % n], p[before])); };
  breaks.forEach((from, k) => { const to = breaks[(k + 1) % breaks.length], span = [p[from]]; for (let i = (from + 1) % n; ; i = (i + 1) % n) { span.push(p[i]); if (i === to) break; }
    if (span.length === 2) { d += 'L' + at(span[1]); return; }
    const base = len(sub(span.at(-1), span[0])), off = base < 1e-6 ? Infinity : Math.max(...span.map(q => Math.abs((span.at(-1)[0] - span[0][0]) * (span[0][1] - q[1]) - (span[0][0] - q[0]) * (span.at(-1)[1] - span[0][1])) / base));
    if (corner[from] && corner[to] && off < error * .8) { d += 'L' + at(span.at(-1)); return; }
    const t1 = corner[from] ? unit(sub(span[1], span[0])) : heading(from), t2 = corner[to] ? unit(sub(span.at(-2), span.at(-1))) : heading(to).map(v => -v), curves = [];
    fit(span, t1, t2, error, curves); d += curves.map(c => 'C' + [c[1], c[2], c[3]].map(at).join(' ')).join(''); });
  return d + 'Z';
}
/** Final artwork: moved to 0,0, longest side `size`, written as curves. */
export function draw(shape, size = 140) {
  const [x0, y0, x1, y1] = shape.box(), k = size / Math.max(x1 - x0, y1 - y0), ready = shape.map((x, y) => [(x - x0) * k, (y - y0) * k]);
  const area = p => Math.abs(Clipper.Area(p)) / K / K, paths = ready.paths.filter(p => area(p) > .25).sort((a, b) => area(b) - area(a));
  return { size: [Math.round((x1 - x0) * k), Math.round((y1 - y0) * k)], d: paths.map(p => contour(p, .05, size / 140)).join('') };
}
