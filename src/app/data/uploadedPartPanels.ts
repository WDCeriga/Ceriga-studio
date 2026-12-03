import ClipperLib from 'clipper-lib';

/** Panels inside an uploaded part, cut along its drawn panel seams so each one takes its own colour or fabric. */
export interface UploadedPartPanel { id: string; name: string; svgRaw: string }

type Point = { X: number; Y: number };
const SCALE = 8;

/** Flattens an absolute M/L/H/V/C/Q/Z path into rings (open or closed). */
function flatten(d: string): [number, number][][] {
  const tokens = d.match(/[MLHVCQZmlhvcqz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/g) ?? [];
  const rings: [number, number][][] = [];
  let ring: [number, number][] = [], command = '', index = 0, x = 0, y = 0;
  const next = () => Number(tokens[index++]);
  while (index < tokens.length) {
    if (/[a-z]/i.test(tokens[index])) command = tokens[index++];
    if (/[a-z]/.test(command) && command !== 'z') return [];
    if (command === 'M') { if (ring.length) rings.push(ring); x = next(); y = next(); ring = [[x, y]]; command = 'L'; }
    else if (command === 'L') { x = next(); y = next(); ring.push([x, y]); }
    else if (command === 'H') { x = next(); ring.push([x, y]); }
    else if (command === 'V') { y = next(); ring.push([x, y]); }
    else if (command === 'C' || command === 'Q') {
      const controls = command === 'C' ? [[next(), next()], [next(), next()]] : [[next(), next()]];
      const end: [number, number] = [next(), next()], start: [number, number] = [x, y];
      for (let step = 1; step <= 10; step++) {
        const t = step / 10, u = 1 - t;
        const [px, py] = command === 'C'
          ? [0, 1].map(k => u * u * u * start[k] + 3 * u * u * t * controls[0][k] + 3 * u * t * t * controls[1][k] + t * t * t * end[k])
          : [0, 1].map(k => u * u * start[k] + 2 * u * t * controls[0][k] + t * t * end[k]);
        ring.push([px, py]);
      }
      [x, y] = end;
    } else if (/z/i.test(command)) { if (ring.length) rings.push(ring); ring = []; command = ''; }
    else return [];
  }
  if (ring.length) rings.push(ring);
  return rings.filter(item => item.every(([px, py]) => Number.isFinite(px) && Number.isFinite(py)));
}

const toClipper = (ring: [number, number][]): Point[] => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));
const pathOf = (rings: Point[][]) => rings.filter(ring => ring.length > 2)
  .map(ring => `M${ring.map(point => `${(point.X / SCALE).toFixed(1)},${(point.Y / SCALE).toFixed(1)}`).join('L')}Z`).join('');

function offset(paths: Point[][], by: number, open: boolean): Point[][] {
  const engine = new ClipperLib.ClipperOffset(2, .5 * SCALE), output: Point[][] = [];
  engine.AddPaths(paths, ClipperLib.JoinType.jtRound, open ? ClipperLib.EndType.etOpenButt : ClipperLib.EndType.etClosedPolygon);
  engine.Execute(output, by * SCALE);
  return output;
}

/** A seam that stops just short of the outline is carried on to it, so it always closes a panel. */
function extended(line: [number, number][], outline: [number, number][][]): [number, number][] {
  if (line.length < 2) return line;
  const nearest = ([x, y]: [number, number]) => {
    let best: [number, number] = [x, y], distance = Infinity;
    for (const ring of outline) for (let index = 0; index < ring.length; index++) {
      const [ax, ay] = ring[index], [bx, by] = ring[(index + 1) % ring.length];
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
      const px = ax + (bx - ax) * t, py = ay + (by - ay) * t, gap = Math.hypot(px - x, py - y);
      if (gap < distance) { distance = gap; best = [px, py]; }
    }
    return { point: best, distance };
  };
  const reach = (end: [number, number], toward: [number, number]): [number, number][] => {
    const dx = end[0] - toward[0], dy = end[1] - toward[1], length = Math.hypot(dx, dy) || 1;
    const ahead: [number, number] = [end[0] + dx / length * 28, end[1] + dy / length * 28];
    const edge = nearest(end);
    if (edge.distance > 80) return [ahead];
    // Straight on to the outline, then a little past it.
    const ex = edge.point[0] - end[0], ey = edge.point[1] - end[1], gap = Math.hypot(ex, ey) || 1;
    return [[edge.point[0] + ex / gap * 6, edge.point[1] + ey / gap * 6]];
  };
  const back = line[Math.min(3, line.length - 1)], front = line[Math.max(0, line.length - 4)];
  return [...reach(line[0], back).reverse(), ...line, ...reach(line[line.length - 1], front)];
}

const cache = new Map<string, UploadedPartSplit>();

export interface UploadedPartSplit {
  /** The part's own drawing, without the seams of panels that were taken off. */
  svgRaw: string;
  panels: UploadedPartPanel[];
}

type Line = { tag: string; points: [number, number][] };
const distanceTo = ([x, y]: [number, number], rings: Point[][]) => {
  let best = Infinity;
  for (const ring of rings) for (let index = 0; index < ring.length; index++) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    const ax = a.X / SCALE, ay = a.Y / SCALE, bx = b.X / SCALE, by = b.Y / SCALE, length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y));
  }
  return best;
};
const sampled = (points: [number, number][], count = 60) => points.filter((_, index) => index % Math.max(1, Math.floor(points.length / count)) === 0);
const lengthOf = (points: [number, number][]) => points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - points[index][0], point[1] - points[index][1]), 0);

/**
 * Splits an uploaded part's fabric along its drawn seams (panel seams, hem bands, cuffs). The largest panel stays the
 * part itself. A removed panel merges into the panel it shares the most seam with, and that seam goes from the drawing.
 */
export function uploadedPartPanels(svg: string, partId: string, label: string, removed: string[] = []): UploadedPartSplit {
  const none = { svgRaw: svg, panels: [] };
  if (!svg.includes('data-line-kind="construction"') || !svg.includes('<g id="fabric"')) return none;
  const key = `${partId}|${svg.length}|${svg.slice(-200)}|${[...removed].sort().join(',')}`;
  const cached = cache.get(key);
  if (cached) return cached;
  let result: UploadedPartSplit = none;
  try {
    const fabric = svg.match(/<g id="fabric"[^>]*>\s*<path[^>]*\sd="([^"]+)"/)?.[1];
    const lines: Line[] = [...svg.matchAll(/<path\b[^>]*data-line-kind="construction"[^>]*>/g)]
      .map(match => ({ tag: match[0], points: flatten(match[0].match(/\sd="([^"]+)"/)?.[1] ?? '').flat() }))
      .filter(line => line.points.length > 1);
    if (fabric && lines.length) {
      const outline = flatten(fabric), body = outline.map(toClipper);
      const cuts = offset(lines.map(line => toClipper(extended(line.points, outline))), 1.5, true);
      const engine = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
      engine.AddPaths(body, ClipperLib.PolyType.ptSubject, true);
      engine.AddPaths(cuts, ClipperLib.PolyType.ptClip, true);
      engine.Execute(ClipperLib.ClipType.ctDifference, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
      type Node = { Contour(): Point[]; Childs(): Node[] };
      const all: Point[][][] = tree.Childs().map((node: Node) => [node.Contour(), ...node.Childs().map(hole => hole.Contour())]);
      const area = (rings: Point[][]) => rings.reduce((sum, ring, index) => sum + (index ? -1 : 1) * Math.abs(ClipperLib.Clipper.Area(ring)), 0);
      const total = all.reduce((sum, piece) => sum + area(piece), 0);
      const kept = all.filter(piece => area(piece) > total * .02).sort((a, b) => area(b) - area(a));
      if (kept.length > 1) {
        const centre = (piece: Point[][]) => piece[0].reduce((sum, point) => sum + point.Y, 0) / piece[0].length;
        // Piece 0 is the part itself; the rest are numbered top to bottom, so ids stay put whatever is removed.
        const pieces = [kept[0], ...kept.slice(1).sort((a, b) => centre(a) - centre(b))];
        const idOf = (index: number) => `${partId}UploadPanel${index}`;
        const gone = new Set(pieces.map((_, index) => index).filter(index => index && removed.includes(idOf(index))));
        const parent = pieces.map((_, index) => index);
        const root = (index: number): number => parent[index] === index ? index : (parent[index] = root(parent[index]));
        const dropped = new Set<number>();
        if (gone.size) {
          // How much of each seam runs along each piece's edge.
          const share = lines.map(line => { const points = sampled(line.points); return pieces.map(piece => points.filter(point => distanceTo(point, piece) < 6).length / points.length); });
          for (const index of gone) {
            let host = -1, best = 0;
            pieces.forEach((_, other) => {
              if (other === index) return;
              const shared = lines.reduce((sum, line, lineIndex) => sum + Math.min(share[lineIndex][index], share[lineIndex][other]) * lengthOf(line.points), 0);
              if (shared > best) { best = shared; host = other; }
            });
            if (host < 0) continue;
            lines.forEach((_, lineIndex) => { if (share[lineIndex][index] > .5 && share[lineIndex][host] > .5) dropped.add(lineIndex); });
            // The part itself, then a panel that stays, holds the merged area.
            const [a, b] = [root(index), root(host)];
            const keep = a === 0 || b === 0 ? 0 : !gone.has(a) ? a : !gone.has(b) ? b : Math.min(a, b);
            parent[a] = keep; parent[b] = keep;
          }
        }
        // Topstitching that ran beside a dropped seam goes with it.
        const droppedPoints = [...dropped].flatMap(index => lines[index].points);
        const near = (points: [number, number][]) => {
          const samples = sampled(points, 30);
          return samples.filter(([x, y]) => droppedPoints.some(([px, py]) => Math.hypot(px - x, py - y) < 40)).length > samples.length * .6;
        };
        let edited = svg;
        for (const index of dropped) edited = edited.replace(lines[index].tag, '');
        if (droppedPoints.length) edited = edited.replace(/<path\b[^>]*data-line-kind="stitch"[^>]*>/g, tag => near(flatten(tag.match(/\sd="([^"]+)"/)?.[1] ?? '').flat()) ? '' : tag);
        const drawn = [...edited.matchAll(/<g id="(?:outline|construction)"[\s\S]*?<\/g>/g)].map(match => match[0].replace(/\sid="[^"]*"/, '')).join('');
        const groups = new Map<number, number[]>();
        pieces.forEach((_, index) => groups.set(root(index), [...(groups.get(root(index)) ?? []), index]));
        const panels = [...groups].filter(([first]) => first !== 0).sort(([a], [b]) => a - b).map(([first, members]) => {
          // Merged pieces close over the cut between them.
          const shape = members.length > 1 ? (() => {
            const join = new ClipperLib.Clipper(), output: Point[][] = [];
            join.AddPaths(members.flatMap(member => offset(pieces[member], 2.5, false)), ClipperLib.PolyType.ptSubject, true);
            join.AddPaths(body, ClipperLib.PolyType.ptClip, true);
            join.Execute(ClipperLib.ClipType.ctIntersection, output, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
            return output;
          })() : pieces[first];
          const id = idOf(first), clip = `${id}-lines`;
          return {
            id, name: `${label} panel ${first + 1}`,
            svgRaw: `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048"><defs><clipPath id="${clip}"><path d="${pathOf(offset(shape, 10, false))}"/></clipPath></defs>`
              + `<g id="fabric" fill="#000000"><path fill-rule="evenodd" d="${pathOf(shape)}"/></g><g clip-path="url(#${clip})">${drawn}</g></svg>`,
          };
        });
        result = { svgRaw: edited, panels };
      }
    }
  } catch {
    result = none;
  }
  cache.set(key, result);
  return result;
}
