/** A small QR code (41 × 41, medium correction) for links of up to 106 bytes. No request leaves the browser. */
const SIZE = 41, BLOCKS = 4, DATA = 27, CHECK = 16;
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const times = (a: number, b: number) => a && b ? EXP[LOG[a] + LOG[b]] : 0;

const GENERATOR = Array.from({ length: CHECK }).reduce<number[]>((poly, _, i) => {
  const next = [...poly, 0];
  poly.forEach((value, at) => { next[at + 1] ^= times(value, EXP[i]); });
  return next;
}, [1]);
function checkWords(data: number[]) {
  const rest = [...data, ...Array<number>(CHECK).fill(0)];
  for (let i = 0; i < data.length; i++) { const lead = rest[i]; if (lead) GENERATOR.forEach((value, at) => { rest[i + at] ^= times(value, lead); }); }
  return rest.slice(data.length);
}

/** Rows of dark (true) and light squares, or null when the text is too long. */
export function qrSquares(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  if (!bytes.length || bytes.length > 106) return null;
  const bits: number[] = [], push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push(value >> i & 1); };
  push(4, 4); push(bytes.length, 8); bytes.forEach(byte => push(byte, 8));
  push(0, Math.min(4, BLOCKS * DATA * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((value, bit) => value * 2 + bit, 0));
  for (let pad = 0xec; words.length < BLOCKS * DATA; pad ^= 0xec ^ 0x11) words.push(pad);
  const blocks = Array.from({ length: BLOCKS }, (_, i) => words.slice(i * DATA, (i + 1) * DATA)), checks = blocks.map(checkWords);
  const stream = [...Array.from({ length: DATA }, (_, i) => blocks.map(block => block[i])).flat(), ...Array.from({ length: CHECK }, (_, i) => checks.map(block => block[i])).flat()];

  const grid: (boolean | null)[][] = Array.from({ length: SIZE }, () => Array<boolean | null>(SIZE).fill(null));
  const finder = (row: number, col: number) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) if (grid[row + r]?.[col + c] !== undefined) {
    const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3)); grid[row + r][col + c] = ring < 2 || ring === 3; } };
  finder(0, 0); finder(0, SIZE - 7); finder(SIZE - 7, 0);
  for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) grid[34 + r][34 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
  for (let i = 8; i < SIZE - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
  // Which correction level and pattern was used: level M (00), pattern 0.
  let left = 0; for (let i = 0; i < 10; i++) left = left << 1 ^ (left >> 9) * 0x537;
  const format = left ^ 0x5412, bit = (i: number) => (format >> i & 1) === 1;
  for (let i = 0; i < 15; i++) {
    grid[i < 6 ? i : i < 8 ? i + 1 : SIZE - 15 + i][8] = bit(i);
    grid[8][i < 8 ? SIZE - 1 - i : i === 8 ? 7 : 14 - i] = bit(i);
  }
  grid[SIZE - 8][8] = true;
  let at = 0;
  for (let right = SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < SIZE; step++) for (const col of [right, right - 1]) {
      const row = ((right + 1) & 2) === 0 ? SIZE - 1 - step : step;
      if (grid[row][col] !== null) continue;
      const on = at < stream.length * 8 && (stream[at >> 3] >> (7 - at % 8) & 1) === 1; at++;
      grid[row][col] = on !== ((row + col) % 2 === 0);
    }
  }
  return grid as boolean[][];
}
/** One drawing for the whole code, in squares of 1. */
export const qrPath = (squares: boolean[][]) => squares.map((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : '').join('')).join('');
