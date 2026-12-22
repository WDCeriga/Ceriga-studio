// Print films: true size, one page per ink, registration, halftone tone, white base.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
const dir = 'node_modules/.cache/print-films'; await mkdir(dir, { recursive: true });
await build({ entryPoints: ['src/app/lib/printSeparations.ts'], outfile: `${dir}/films.mjs`, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
const { makeFilms, platesOf, exposeFilm, inkBox, filmDpi, whiteBase } = await import(pathToFileURL(`${process.cwd()}/${dir}/films.mjs`));
const width = 300, height = 200, data = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const red = x < 150, on = x > 9 && x < 290 && y > 9 && y < 190;
  data.set([...(red ? [211, 47, 47] : [24, 42, 82]), on ? 255 : 0], (y * width + x) * 4);
}
assert.deepEqual(inkBox(data, width, height), { x: 10, y: 10, width: 280, height: 180 });
assert.equal(inkBox(new Uint8ClampedArray(16), 2, 2), null);
const sheet = { width, height, widthMm: 100 };
const colours = [{ colour: '#d32f2f', name: 'Red ink', keep: true }, { colour: '#182a52', name: 'Navy (ink)', keep: true }];
const job = { title: 'Test é', sheet, film: { mode: 'solid', lines: 45, angle: 22.5 }, base: true, ground: '#111111', picture: { data, colours } };
const plates = platesOf(job), count = cover => cover.reduce((sum, v) => sum + (v > 127), 0);
assert.deepEqual(plates.map(p => p.name), ['White base', 'Red ink', 'Navy (ink)']);
assert.equal(count(plates[1].cover), 140 * 180); assert.equal(count(plates[2].cover), 140 * 180);
// The base sits inside the art by the choke on every side, with no gap where two inks meet.
assert.deepEqual(count(plates[0].cover), 278 * 178);
assert.deepEqual(platesOf({ ...job, picture: { data, colours: [colours[0], { ...colours[1], keep: false }] }, base: false }).map(p => p.name), ['Red ink']);
assert.equal(count(whiteBase([plates[1]], sheet).cover), 138 * 178);
// A tone prints as that much ink, and flats stay solid.
for (const tone of [.1, .3, .5, .8]) { const big = { width: 1200, height: 1200, widthMm: 101.6 }, film = exposeFilm(new Uint8Array(1440000).fill(tone * 255), big, { mode: 'dots', lines: 45, angle: 22.5 }); assert.ok(Math.abs(count(film) / 1440000 - tone) < .015, `${tone} tone printed ${count(film) / 1440000}`); }
assert.equal(count(exposeFilm(new Uint8Array(100).fill(255), { width: 10, height: 10, widthMm: 10 }, { mode: 'dots', lines: 45, angle: 0 })), 100);
assert.equal(filmDpi(100, 100), 600); assert.ok(filmDpi(400, 500) < 300 && filmDpi(400, 500) > 200);
const files = await makeFilms(job); assert.equal(files.length, 4);
const png = Buffer.from(files[2].data); assert.equal(png.readUInt32BE(16), width); assert.equal(png[24], 1);
assert.equal(png.readUInt32BE(33 + 8), 3000, 'PNG states 3 pixels per mm');
const idat = png.indexOf('IDAT'), rows = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4))), stride = 39;
const ink = (x, y) => !(rows[y * stride + 1 + (x >> 3)] & 128 >> (x & 7));
assert.ok(ink(20, 50) && !ink(200, 50) && !ink(2, 2));
const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
for (const mode of ['solid', 'dots', 'soft']) {
  const made = mode === 'solid' ? files : await makeFilms({ ...job, film: { ...job.film, mode } });
  const pdf = await getDocument({ data: made[0].data.slice(), verbosity: 0 }).promise; assert.equal(pdf.numPages, 4);
  const boxes = [];
  for (let i = 1; i <= 4; i++) { const page = await pdf.getPage(i), view = page.getViewport({ scale: 1 }), text = (await page.getTextContent()).items.map(t => t.str).join(' '); boxes.push(`${view.width.toFixed(2)}x${view.height.toFixed(2)}`); if (i === 4) { assert.match(text, /Film 3 of 3 {3}Navy \(ink\) {3}#182A52/); assert.match(text, /Test é\s+10\.0 x 6\.7 cm/); }
    const ops = await page.getOperatorList(); assert.ok(ops.fnArray.length > 10); }
  assert.equal(new Set(boxes).size, 1, 'every page is the same size'); assert.ok(Math.abs(parseFloat(boxes[0]) - 132 * 72 / 25.4) < .1, 'true width plus margins');
}
// On a small print the heading stays clear of the top mark (which starts 14 mm down) and inside the page.
{
  const small = await makeFilms({ ...job, title: 'A very long artwork name that would never fit on a small label film', sheet: { ...job.sheet, widthMm: 16 } });
  const page = await (await getDocument({ data: small[0].data.slice(), verbosity: 0 }).promise).getPage(2), view = page.getViewport({ scale: 1 });
  const top = (await page.getTextContent()).items.filter(t => t.str.trim()).slice(0, 2);
  for (const line of top) { assert.ok(view.height - line.transform[5] < 12 * 72 / 25.4, 'heading above the mark'); assert.ok(line.transform[4] + line.width < view.width, 'heading inside the page'); }
}
await assert.rejects(makeFilms({ ...job, picture: { data, colours: [] } }));
console.log('Print films passed.');
