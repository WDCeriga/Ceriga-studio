/** Quick look: node scripts/collar/fabric_sheet.mjs out.png [ids] - every recipe lit on a colour, as a sheet of swatches. */
import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { RECIPES } from './fabric_recipes.mjs';
const [out, ids, mode = 'thumb', hex = 'b9aa94'] = process.argv.slice(2), names = ids && ids !== 'all' ? ids.split(',') : Object.keys(RECIPES), cell = 256, cols = Math.min(5, names.length), rows = Math.ceil(names.length / cols), W = cols * (cell + 8), H = rows * (cell + 8), rgb = Buffer.alloc(W * H * 3, 255);
const base = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
names.forEach((id, index) => {
  const t = Date.now(), recipe = RECIPES[id], n = mode === 'thumb' ? 256 : 512, map = recipe.draw(n * 2, mode === 'thumb' ? recipe.near : recipe.count, 101 + index), ox = (index % cols) * (cell + 8), oy = Math.floor(index / cols) * (cell + 8);
  for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) { const s = map[y * n + x], at = ((oy + y) * W + ox + x) * 3; for (let c = 0; c < 3; c++) rgb[at + c] = Math.round(s < 0 ? base[c] * (1 + s * .85) : base[c] + (255 - base[c]) * s * .55); }
  console.log(id, Date.now() - t + 'ms');
});
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const chunk = (type, data) => { const p = Buffer.concat([Buffer.from(type), data]); let crc = 0xffffffff; for (const b of p) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8); const l = Buffer.alloc(4), k = Buffer.alloc(4); l.writeUInt32BE(data.length); k.writeUInt32BE((crc ^ 0xffffffff) >>> 0); return Buffer.concat([l, p, k]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2; const raw = Buffer.alloc(H * (W * 3 + 1)); for (let y = 0; y < H; y++) rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
await writeFile(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
