import type { ShapePath } from './shapeGeometry';

/** Real, scannable codes as editable shapes. QR: byte mode, medium error correction, versions 1 to 10 (up to 213 characters). */
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const rawCodewords = (v: number) => { let bits = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; bits -= (25 * n - 10) * n - 55; if (v >= 7) bits -= 36; } return bits >> 3; };
const times = (x: number, y: number) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function divisor(degree: number) { const out = new Uint8Array(degree); out[degree - 1] = 1; let root = 1; for (let i = 0; i < degree; i++) { for (let j = 0; j < degree; j++) { out[j] = times(out[j], root); if (j + 1 < degree) out[j] ^= out[j + 1]; } root = times(root, 2); } return out; }
function remainder(data: Uint8Array, by: Uint8Array) { const out = new Uint8Array(by.length); for (const b of data) { const factor = b ^ out[0]; out.copyWithin(0, 1); out[by.length - 1] = 0; for (let i = 0; i < by.length; i++) out[i] ^= times(by[i], factor); } return out; }

export const QR_MOST = 213;
/** Rows of dark (true) and light modules. */
export function qrModules(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text); let version = 1;
  const room = (v: number) => rawCodewords(v) - ECC[v - 1] * BLOCKS[v - 1], count = (v: number) => v < 10 ? 8 : 16;
  while (version <= 10 && 4 + count(version) + bytes.length * 8 > room(version) * 8) version++;
  if (version > 10) throw new Error('This is too long for a QR code. Use a shorter link.');
  const bits: number[] = [], put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); }, capacity = room(version) * 8;
  put(4, 4); put(bytes.length, count(version)); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, capacity - bits.length)); while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = new Uint8Array(bits.length / 8); bits.forEach((bit, i) => { data[i >> 3] |= bit << (7 - (i & 7)); });
  // Error correction, then blocks woven together.
  const blocks = BLOCKS[version - 1], ecc = ECC[version - 1], raw = rawCodewords(version), short = blocks - raw % blocks, size = Math.floor(raw / blocks), by = divisor(ecc), rows: { data: Uint8Array; ecc: Uint8Array }[] = [];
  for (let i = 0, k = 0; i < blocks; i++) { const part = data.slice(k, k + size - ecc + (i < short ? 0 : 1)); k += part.length; rows.push({ data: part, ecc: remainder(part, by) }); }
  const all: number[] = []; for (let i = 0; i <= size - ecc; i++) for (const row of rows) if (i < row.data.length) all.push(row.data[i]); for (let i = 0; i < ecc; i++) for (const row of rows) all.push(row.ecc[i]);

  const side = version * 4 + 17, dark = Array.from({ length: side }, () => new Array<boolean>(side).fill(false)), fixed = Array.from({ length: side }, () => new Array<boolean>(side).fill(false)), set = (x: number, y: number, on: boolean) => { dark[y][x] = on; fixed[y][x] = true; };
  for (let i = 0; i < side; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [side - 4, 3], [3, side - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < side && y < side) set(x, y, d !== 2 && d !== 4); }
  const marks: number[] = []; if (version > 1) { const n = Math.floor(version / 7) + 2, step = Math.ceil((version * 4 + 4) / (n * 2 - 2)) * 2; marks.push(6); for (let i = 0, at = side - 7 - (n - 2) * step; i < n - 1; i++, at += step) marks.push(at); }
  marks.forEach((y, i) => marks.forEach((x, j) => { const last = marks.length - 1; if ((!i && !j) || (!i && j === last) || (i === last && !j)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  if (version >= 7) { let rem = version; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); const code = version << 12 | rem; for (let i = 0; i < 18; i++) { const on = ((code >>> i) & 1) === 1, a = side - 11 + i % 3, b = Math.floor(i / 3); set(a, b, on); set(b, a, on); } }
  const format = (mask: number) => { let rem = mask; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537); const code = (mask << 10 | rem) ^ 0x5412, bit = (i: number) => ((code >>> i) & 1) === 1; for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i)); for (let i = 0; i < 8; i++) set(side - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, side - 15 + i, bit(i)); set(8, side - 8, true); };
  format(0);
  let at = 0; for (let right = side - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < side; v++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? side - 1 - v : v; if (!fixed[y][x] && at < all.length * 8) { dark[y][x] = ((all[at >> 3] >>> (7 - (at & 7))) & 1) === 1; at++; } } }
  const masks = [(x: number, y: number) => (x + y) % 2, (_: number, y: number) => y % 2, (x: number) => x % 3, (x: number, y: number) => (x + y) % 3, (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x: number, y: number) => x * y % 2 + x * y % 3, (x: number, y: number) => (x * y % 2 + x * y % 3) % 2, (x: number, y: number) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = (m: number) => { for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (!fixed[y][x] && !masks[m](x, y)) dark[y][x] = !dark[y][x]; };
  const score = () => { let sum = 0, on = 0; const line = (get: (i: number, j: number) => boolean) => { for (let i = 0; i < side; i++) { let run = 1, seen = ''; for (let j = 0; j < side; j++) { const value = get(i, j); seen += value ? 1 : 0; if (j && value === get(i, j - 1)) { run++; if (run === 5) sum += 3; else if (run > 5) sum++; } else run = 1; } for (const part of ['10111010000', '00001011101']) for (let k = seen.indexOf(part); k >= 0; k = seen.indexOf(part, k + 1)) sum += 40; } }; line((i, j) => dark[i][j]); line((i, j) => dark[j][i]); for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { if (dark[y][x]) on++; if (x && y && dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) sum += 3; } return sum + Math.floor(Math.abs(on * 20 - side * side * 10) / (side * side)) * 10; };
  let best = 0, least = Infinity; for (let m = 0; m < 8; m++) { format(m); flip(m); const value = score(); flip(m); if (value < least) { least = value; best = m; } }
  format(best); flip(best); return dark;
}

const rect = (x: number, y: number, w: number, h: number): ShapePath => ({ closed: true, nodes: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });
const joined = (parts: ShapePath[]): ShapePath => ({ ...parts[0], subpaths: parts.slice(1) });
/** Runs of modules become single bars, so there are fewer points and no hairlines between squares. */
export function qrPath(text: string): ShapePath {
  const rows = qrModules(text), side = rows.length, unit = 100 / side, used = rows.map(row => row.slice()), parts: ShapePath[] = [];
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    if (!used[y][x]) continue; let w = 1, h = 1; while (x + w < side && used[y][x + w]) w++;
    while (y + h < side && used[y + h].slice(x, x + w).every(Boolean)) h++;
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) used[y + dy][x + dx] = false;
    parts.push(rect(x * unit, y * unit, w * unit, h * unit));
  }
  return joined(parts);
}

/** The 13 digits with the check digit worked out, or `null` when the number is not a product code. */
export function eanDigits(value: string): string | null {
  const digits = value.replace(/[\s-]/g, ''); if (!/^\d{12,13}$/.test(digits)) return null;
  const check = (10 - [...digits.slice(0, 12)].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10) % 10;
  return digits.length === 13 && Number(digits[12]) !== check ? null : digits.slice(0, 12) + check;
}
export function eanPath(value: string): ShapePath {
  const digits = eanDigits(value); if (!digits) throw new Error('Enter the 12 or 13 numbers of a product barcode.');
  const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], sets = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][Number(digits[0])];
  const swap = (code: string) => [...code].map(b => b === '1' ? '0' : '1').join(''), turn = (code: string) => [...code].reverse().join('');
  const code = '101' + [...digits.slice(1, 7)].map((d, i) => sets[i] === 'L' ? left[Number(d)] : turn(swap(left[Number(d)]))).join('') + '01010' + [...digits.slice(7)].map(d => swap(left[Number(d)])).join('') + '101';
  const parts: ShapePath[] = []; for (let i = 0; i < code.length;) { let n = i; while (code[n] === code[i] && n < code.length) n++; if (code[i] === '1') parts.push(rect(i / 95 * 100, 0, (n - i) / 95 * 100, 100)); i = n; }
  return joined(parts);
}
export type ScanCode = { kind: 'qr' | 'barcode'; value: string };
export const codePath = (code: ScanCode) => code.kind === 'qr' ? qrPath(code.value) : eanPath(code.value);
