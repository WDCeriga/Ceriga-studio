/**
 * A garment silhouette as one small SVG path, traced from its mask picture.
 *
 * Brush strokes are clipped to the garment and keep that clip with the stroke, so it can be replayed at any size.
 * The full garment drawing (knit texture, ribs, stitching) is over a megabyte, and every stroke used to carry a copy,
 * which slowed down saving, undo and redrawing until the page could crash. The outline below is usually 5–20 KB and
 * stays sharp at any size (it is a vector path, accurate to under a pixel of the traced mask).
 */
type P = [number, number];

/** Perpendicular distance from p to the line a-b. */
function distance(p: P, a: P, b: P) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  if (!len) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
}

/** Ramer–Douglas–Peucker on an open run of points (iterative, so long outlines never overflow the stack). */
function simplifyRun(points: P[], epsilon: number): P[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let worst = 0, index = -1;
    for (let i = start + 1; i < end; i++) { const d = distance(points[i], points[start], points[end]); if (d > worst) { worst = d; index = i; } }
    if (index >= 0 && worst > epsilon) { keep[index] = 1; stack.push([start, index], [index, end]); }
  }
  return points.filter((_, i) => keep[i]);
}

function simplifyLoop(loop: P[], epsilon: number): P[] {
  if (loop.length < 8) return loop;
  // Split the loop at its two most distant points and simplify each half.
  let far = 0, best = 0;
  for (let i = 1; i < loop.length; i++) { const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]); if (d > best) { best = d; far = i; } }
  const a = simplifyRun(loop.slice(0, far + 1), epsilon), b = simplifyRun([...loop.slice(far), loop[0]], epsilon);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/**
 * Trace the inside (alpha >= 128) of a mask canvas. Returns path data in the canvas' own pixel units, using even-odd
 * filling so holes stay holes. `maxSide` bounds the tracing grid (the outline is scaled back up afterwards).
 */
export function traceMaskOutline(source: HTMLCanvasElement, maxSide = 1400): { d: string; width: number; height: number } | null {
  const k = Math.min(1, maxSide / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * k)), h = Math.max(1, Math.round(source.height * k));
  const grid = document.createElement('canvas'); grid.width = w; grid.height = h;
  const ctx = grid.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const alpha = ctx.getImageData(0, 0, w, h).data;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && alpha[(y * w + x) * 4 + 3] >= 128;

  // Directed pixel edges with the inside on the right; each vertex id = y * (w + 1) + x.
  const W = w + 1, next = new Map<number, number[]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => { const from = y0 * W + x0, list = next.get(from); if (list) list.push(y1 * W + x1); else next.set(from, [y1 * W + x1]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    if (!inside(x, y - 1)) add(x, y, x + 1, y);
    if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!inside(x - 1, y)) add(x, y + 1, x, y);
  }
  if (!next.size) return null;

  const loops: P[][] = [];
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop: P[] = []; let at = start;
      for (let guard = 0; guard < 4 * W * (h + 1); guard++) {
        loop.push([at % W, Math.floor(at / W)]);
        const outs = next.get(at); if (!outs?.length) break;
        const to = outs.pop()!; if (!outs.length) next.delete(at);
        at = to; if (at === start) break;
      }
      // Drop specks (a few stray pixels) that cannot hold a stroke anyway.
      if (loop.length >= 12) loops.push(loop);
    }
  }
  const scale = 1 / k, num = (n: number) => String(Math.round(n * scale * 10) / 10);
  const d = loops.map((loop) => {
    const simple = simplifyLoop(loop, 0.75);
    return 'M' + simple.map(([x, y]) => num(x) + ',' + num(y)).join('L') + 'Z';
  }).join('');
  return { d, width: source.width, height: source.height };
}

/** The traced outline as a small SVG data URL, filled white on transparent like the mask it came from. */
export function maskOutlineUrl(source: HTMLCanvasElement): string | undefined {
  const traced = traceMaskOutline(source);
  if (!traced) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${traced.width}" height="${traced.height}" viewBox="0 0 ${traced.width} ${traced.height}"><path fill="#fff" fill-rule="evenodd" d="${traced.d}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
