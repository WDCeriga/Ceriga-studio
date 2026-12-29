// Finding, reading and lifting lettering out of a picture: the calculations, without a browser or real fonts.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const made = await build({ stdin: { contents: "export * from './src/app/lib/readWords';export {liftWords,findPieces} from './src/app/lib/splitObjects';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' });
const t = await import('data:text/javascript;base64,' + Buffer.from(made.outputFiles[0].text).toString('base64'));
// Block letters on a 5 by 7 grid.
const FACE = { H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'] };
const sheet = { family: 'Block', bold: false, ascender: 1, small: .7, glyphs: Object.entries(FACE).map(([ch, rows]) => ({ ch, grid: t.gridOf((x, y) => rows[Math.floor(y / 10)][Math.floor(x / 10)] === '1' ? 1 : 0, { x: 0, y: 0, width: 50, height: 70 }), ratio: Math.log(5 / 7), top: 1, bottom: 0 })) };
const picture = (width, height, ground) => { const data = new Uint8ClampedArray(width * height * 4); for (let i = 0; i < width * height; i++) data.set(ground, i * 4); return { data, width, height }; };
const write = (pic, text, x0, y0, k, colour, angle = 0) => { const cos = Math.cos(angle), sin = Math.sin(angle); for (let y = 0; y < pic.height; y++) for (let x = 0; x < pic.width; x++) { const u = (x - x0) * cos + (y - y0) * sin, v = -(x - x0) * sin + (y - y0) * cos, col = Math.floor(u / k), row = Math.floor(v / k), at = Math.floor(col / 6); if (v < 0 || row > 6 || u < 0 || at >= text.length || col % 6 > 4) continue; if (FACE[text[at]]?.[row][col % 6] === '1') pic.data.set(colour, (y * pic.width + x) * 4); } };
const px = (data, width, x, y) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];

const pic = picture(620, 300, [240, 235, 220, 255]); write(pic, 'HELLO TEA', 60, 60, 8, [20, 30, 60, 255]); write(pic, 'HOTEL', 100, 190, 7, [200, 40, 30, 255], .12);
const found = t.findLines(pic); assert.equal(found.lines.length, 2, 'two lines of lettering, and no gaps inside letters');
const [top, low] = [...found.lines].sort((a, b) => a.y - b.y), read = t.readLine(top, [sheet]);
assert.equal(read.text, 'HELLO TEA', 'reads letters and the space between words'); assert(read.miss < .06, 'and is sure of it');
assert(Math.abs(low.angle - .12 * 180 / Math.PI) < 1.5, 'measures the slant'); assert.equal(t.readLine(low, [sheet]).text, 'HOTEL', 'reads slanted words'); assert.equal(low.colour, '#c8281e', 'keeps the colour');
assert.equal(t.closestFont(top, 'HELLO TEA', [{ ...sheet, family: 'Odd', glyphs: sheet.glyphs.map(g => ({ ...g, grid: g.grid.map(v => 1 - v) })) }, sheet]).font, 1, 'picks the font the letters look like');
assert.equal(t.closestFont(top, 'HELLO', [sheet]), null, 'a different number of letters keeps the font it had');

const touching = picture(500, 160, [255, 255, 255, 255]); write(touching, 'HOTEL', 40, 40, 9, [0, 0, 0, 255]); for (let x = 40 + 5 * 9 - 2; x < 40 + 6 * 9 + 2; x++) for (let y = 70; y < 73; y++) touching.data.set([0, 0, 0, 255], (y * 500 + x) * 4);
assert.equal(t.readLine(t.findLines(touching).lines[0], [sheet]).text, 'HOTEL', 'parts letters that touch');

const dots = picture(500, 160, [255, 255, 255, 255]); for (let i = 0; i < 6; i++) for (let y = -30; y <= 30; y++) for (let x = -30; x <= 30; x++) if (Math.abs(x) + Math.abs(y) < 30) dots.data.set([0, 0, 0, 255], ((80 + y) * 500 + 50 + i * 78 + x) * 4);
assert(t.findLines(dots).lines.every(line => t.readLine(line, [sheet]).miss > .2), 'a row of shapes is not taken for words');

const map = t.findPieces(pic, 50), lifted = t.liftWords(pic, [top], found, map), at = px(lifted.data, 620, 64, 64);
assert(at.every((v, i) => Math.abs(v - [240, 235, 220, 255][i]) < 6), 'the ground closes behind the words'); assert.notDeepEqual(px(lifted.data, 620, 64, 64), px(pic.data, 620, 64, 64));
assert(low.mask.on.some(Boolean) && lifted.left.some((v, i) => i && v < .4) && lifted.left.some((v, i) => i && v > .9), 'only the lifted words leave their pieces');
const clear = picture(620, 200, [0, 0, 0, 0]); write(clear, 'HELLO', 60, 60, 8, [20, 30, 60, 255]); const open = t.findLines(clear); assert.equal(px(t.liftWords(clear, open.lines, open, t.findPieces(clear, 50)).data, 620, 64, 64)[3], 0, 'words on an empty ground leave it empty');
console.log('picture words: finding, reading, fonts, touching letters and lifting ok');
