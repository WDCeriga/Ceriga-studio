/*
 * A traced drawing keeps its stitching inside the outline ink. Potrace writes each shape (with its
 * holes) as one <path>, and stitch dashes are the small ones, so they can be lifted out and drawn
 * as thread the Builder can recolour, thicken or hide.
 */

/** Longest side, in the 2048 drawing, of a shape that reads as one stitch. */
const DASH_MAX = 24;

/** Width and height of a path in drawing pixels, after the group's scale. */
function pathSize(d: string, scale: number) {
  const tokens = d.match(/[MmLlCcHhVvZz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let x = 0, y = 0, startX = 0, startY = 0, cmd = '', i = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const see = (px: number, py: number) => { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); };
  const take = (n: number) => { const values = tokens.slice(i, i + n).map(Number); i += n; return values; };
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'Z' || cmd === 'z') { x = startX; y = startY; continue; }
    if (i >= tokens.length) break;
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': { const [a, b] = take(2); x = rel ? x + a : a; y = rel ? y + b : b; startX = x; startY = y; cmd = rel ? 'l' : 'L'; break; }
      case 'L': { const [a, b] = take(2); x = rel ? x + a : a; y = rel ? y + b : b; break; }
      case 'H': { const [a] = take(1); x = rel ? x + a : a; break; }
      case 'V': { const [b] = take(1); y = rel ? y + b : b; break; }
      case 'C': { const v = take(6); const ox = rel ? x : 0, oy = rel ? y : 0;
        see(ox + v[0], oy + v[1]); see(ox + v[2], oy + v[3]); x = ox + v[4]; y = oy + v[5]; break; }
      default: return null;
    }
    see(x, y);
  }
  if (!Number.isFinite(minX)) return null;
  return { width: (maxX - minX) * scale, height: (maxY - minY) * scale };
}

const cache = new Map<string, { solid: string; stitches: string } | null>();

/** The ink without its stitch dashes, and the dashes on their own; null when there are none. */
export function splitInkStitches(svg: string | undefined) {
  if (!svg || svg.length < 200) return null;
  if (cache.has(svg)) return cache.get(svg)!;
  const scale = Math.abs(Number(/scale\(\s*(-?[\d.e-]+)/.exec(svg.slice(svg.lastIndexOf('<g', svg.indexOf('<path'))))?.[1] ?? 1)) || 1;
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]*)"[^>]*\/>/g)];
  let solid = '', dashes = '', last = 0, count = 0;
  for (const path of paths) {
    const size = pathSize(path[1], scale);
    const dash = size && Math.max(size.width, size.height) <= DASH_MAX;
    solid += svg.slice(last, path.index) + (dash ? '' : path[0]);
    if (dash) { dashes += path[0]; count += 1; }
    last = path.index! + path[0].length;
  }
  solid += svg.slice(last);
  // Too few to be stitching (a dot or two), or nothing but specks: leave the drawing as it is.
  const result = count >= 12 && paths.length - count >= 1 ? (() => {
    const first = paths[0].index!, end = paths[paths.length - 1].index! + paths[paths.length - 1][0].length;
    return { solid, stitches: svg.slice(0, first) + dashes + svg.slice(end) };
  })() : null;
  if (cache.size > 24) cache.clear();
  cache.set(svg, result);
  return result;
}

const filled = new Map<string, string>();

/**
 * A fabric area read from a traced drawing has a hole where every stitch dash sat, so the stitching
 * still shows once it is hidden or changed. This closes those holes, and the long thin ones left by
 * lines inside the area such as ribs; pockets, buttons and openings stay.
 */
export function fillStitchHoles(path: string): string {
  if (/[^MLZmlz\d\s,.e-]/.test(path) || /[ml]/.test(path)) return path;
  const known = filled.get(path);
  if (known !== undefined) return known;
  const loops = path.match(/M[^M]*/g) ?? [];
  const kept = loops.filter(loop => {
    const n = (loop.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    let area = 0, round = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i + 1 < n.length; i += 2) {
      const j = i + 3 < n.length ? i + 2 : 0;
      area += n[i] * n[j + 1] - n[j] * n[i + 1];
      round += Math.hypot(n[j] - n[i], n[j + 1] - n[i + 1]);
      minX = Math.min(minX, n[i]); maxX = Math.max(maxX, n[i]); minY = Math.min(minY, n[i + 1]); maxY = Math.max(maxY, n[i + 1]);
    }
    // Twice the area over the outline is about how thick the hole is: a drawn line, not an opening.
    if (loop !== loops[0] && Math.abs(area) / Math.max(1, round) < 8) return false;
    return Math.max(maxX - minX, maxY - minY) > DASH_MAX + 6 || Math.abs(area / 2) > 220;
  });
  const result = kept.length && kept.length < loops.length ? kept.join('') : path;
  if (filled.size > 200) filled.clear();
  filled.set(path, result);
  return result;
}
