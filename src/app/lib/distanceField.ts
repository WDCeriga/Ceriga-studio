/** Distances and blurs over a pixel mask, shared by the 3D brushes and the print materials. */
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Exact Euclidean distance to the nearest pixel outside the form. */
export function insideDistance(mask: Float32Array, w: number, h: number) {
  const BIG = 1e12, field = new Float64Array(w * h), size = Math.max(w, h), f = new Float64Array(size), d = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
  for (let i = 0; i < field.length; i++) field[i] = mask[i] > .5 ? BIG : 0;
  const pass = (n: number) => {
    let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (let q = 1; q < n; q++) {
      let s = 0;
      while (true) { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[k] = q; z[k + 1] = BIG; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = field[y * w + x]; pass(h); for (let y = 0; y < h; y++) field[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = field[y * w + x]; pass(w); for (let x = 0; x < w; x++) field[y * w + x] = d[x]; }
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(field[i]);
  return out;
}
export function boxBlur(source: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return source.slice();
  const across = new Float32Array(source.length), out = new Float32Array(source.length), span = 2 * r + 1;
  for (let y = 0; y < h; y++) { let sum = 0; for (let x = -r; x <= r; x++) sum += source[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { across[y * w + x] = sum / span; sum += source[y * w + Math.min(w - 1, x + r + 1)] - source[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += across[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = sum / span; sum += across[Math.min(h - 1, y + r + 1) * w + x] - across[Math.max(0, y - r) * w + x]; } }
  return out;
}
/** Local tube radius: the largest inside distance nearby, so thin tapers stay as round as thick sections. */
export function localRadius(distance: Float32Array, w: number, h: number, r: number) {
  const line = new Float32Array(Math.max(w, h)), queue = new Int32Array(Math.max(w, h)), a = new Float32Array(distance.length), out = new Float32Array(distance.length);
  const sweep = (n: number, read: (i: number) => number, write: (i: number, v: number) => void) => {
    for (let i = 0; i < n; i++) line[i] = read(i);
    let head = 0, tail = 0, next = 0;
    for (let i = 0; i < n; i++) {
      while (next < n && next <= i + r) { while (tail > head && line[queue[tail - 1]] <= line[next]) tail--; queue[tail++] = next++; }
      while (queue[head] < i - r) head++;
      write(i, line[queue[head]]);
    }
  };
  for (let y = 0; y < h; y++) sweep(w, x => distance[y * w + x], (x, v) => { a[y * w + x] = v; });
  for (let x = 0; x < w; x++) sweep(h, y => a[y * w + x], (y, v) => { out[y * w + x] = v; });
  return boxBlur(out, w, h, Math.max(1, Math.round(r * .3)));
}
