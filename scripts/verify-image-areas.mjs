// Areas on pictures: lasso, box, paint, tapped colour, fades, soft edges, and effects kept inside them.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const dir = 'node_modules/.cache/image-areas'; await mkdir(dir, { recursive: true });
const load = async name => { const out = `${dir}/${name}.mjs`; await build({ entryPoints: [`src/app/lib/${name}.ts`], outfile: out, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' }); return import(pathToFileURL(`${process.cwd()}/${out}`)); };
const { areaCover, blendArea, coverBox, thinPoints } = await load('imageArea'), { applyImageLooks, applyImageFilter, addLook, lookStack, topLook, setTopLook } = await load('imageFilters');
// Two red discs with soft edges on cream, clear outer frame.
const make = (w, h) => { const data = new Uint8ClampedArray(w * h * 4), k = w / 200; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.max(...[[60, 50], [140, 50]].map(([cx, cy]) => Math.max(0, Math.min(1, 25 * k + .5 - Math.hypot(x + .5 - cx * k, y + .5 - cy * k))))); data.set([243 + (211 - 243) * d, 234 + (47 - 234) * d, 210 + (47 - 210) * d, x < 5 * k || y < 5 * k ? 0 : 255], (y * w + x) * 4); } return data; };
const w = 200, h = 100, data = make(w, h), source = data.slice(), sum = cover => cover.reduce((a, b) => a + b, 0) / 255;
const close = (value, want, off, name) => assert.ok(Math.abs(value - want) <= off, `${name}: ${value} should be near ${want}`);
const box = { kind: 'shape', points: [{ x: .1, y: .1 }, { x: .5, y: .1 }, { x: .5, y: .6 }, { x: .1, y: .6 }] };
close(sum(areaCover({ parts: [box] }, data, w, h)), 80 * 50, 1, 'box');
assert.deepEqual(coverBox(areaCover({ parts: [box] }, data, w, h), w, h), { x: 20, y: 10, width: 80, height: 50 });
const circle = Array.from({ length: 90 }, (_, i) => ({ x: .3 + .125 * Math.cos(i * 4 * Math.PI / 180), y: .5 + .25 * Math.sin(i * 4 * Math.PI / 180) }));
close(sum(areaCover({ parts: [{ kind: 'shape', points: circle }] }, data, w, h)), Math.PI * 625, 12, 'lasso');
// A loop drawn over itself, and off the picture, still fills.
close(sum(areaCover({ parts: [{ kind: 'shape', points: [...circle, ...circle] }] }, data, w, h)), Math.PI * 625, 12, 'double loop');
close(sum(areaCover({ parts: [{ kind: 'shape', points: [{ x: -1, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 2 }, { x: -1, y: 2 }] }] }, data, w, h)), w * h, 1, 'outside');
close(sum(areaCover({ parts: [box, { ...box, cut: true }] }, data, w, h)), 0, 0, 'take away');
close(sum(areaCover({ parts: [box], invert: true }, data, w, h)), w * h - 4000, 1, 'swap');
close(sum(areaCover({ parts: [{ kind: 'brush', points: [{ x: .5, y: .5 }], size: .2 }] }, data, w, h)), Math.PI * 400, 15, 'brush dot');
close(sum(areaCover({ parts: [{ kind: 'brush', points: [{ x: .25, y: .5 }, { x: .5, y: .5 }, { x: .75, y: .5 }], size: .1 }] }, data, w, h)), 100 * 20 + Math.PI * 100, 25, 'brush line');
// A tap takes one disc, or both, and the same share of the picture at any size.
const tap = { kind: 'colour', x: .3, y: .5, colour: [211, 47, 47], tolerance: 18 };
close(sum(areaCover({ parts: [tap] }, data, w, h)), Math.PI * 625, 40, 'one disc');
close(sum(areaCover({ parts: [{ ...tap, everywhere: true }] }, data, w, h)), 2 * Math.PI * 625, 80, 'both discs');
close(sum(areaCover({ parts: [tap] }, make(1200, 600), 1200, 600)) / 36, Math.PI * 625, 20, 'one disc, large');
const ground = areaCover({ parts: [{ kind: 'colour', x: .9, y: .9, colour: [243, 234, 210], tolerance: 10 }] }, data, w, h);
assert.equal(ground[2 * w + 100], 0, 'clear pixels are never picked'); assert.equal(ground[90 * w + 5], 255, 'a clean cut-out edge is fully picked');
// Fades: strong at the start, gone at the end, and only inside the rest of the area.
const fade = { kind: 'fade', from: { x: 0, y: .5 }, to: { x: 1, y: .5 } }, faded = areaCover({ parts: [fade] }, data, w, h);
assert.ok(faded[50 * w] > 250 && faded[50 * w + 199] < 5 && Math.abs(faded[50 * w + 100] - 127) < 4);
const both = areaCover({ parts: [box, fade] }, data, w, h); assert.equal(both[50 * w + 5], 0); assert.ok(both[50 * w + 25] > 230 && both[50 * w + 95] < 160);
const soft = areaCover({ parts: [box], feather: 30 }, data, w, h); assert.ok(soft[30 * w + 20] > 80 && soft[30 * w + 20] < 180); close(sum(soft), 4000, 120, 'soft edge keeps its size');
assert.equal(sum(areaCover({ parts: [] }, data, w, h)), 0);
// An effect with an area changes only that area; the picture itself never changes.
const inverted = applyImageFilter(data, w, h, { id: 'invert' }), look = { id: 'invert', intensity: 100, area: { parts: [box] } }, out = applyImageLooks(data, w, h, look);
const at = (pixels, x, y) => [...pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
assert.deepEqual(at(out, 40, 30), at(inverted, 40, 30)); assert.deepEqual(at(out, 150, 80), at(source, 150, 80)); assert.deepEqual(data, source);
const fill = applyImageLooks(data, w, h, { id: 'area-fill', inkColor: '#1746a2', area: { parts: [tap] } });
assert.deepEqual(at(fill, 60, 50), [23, 70, 162, 255]); assert.deepEqual(at(fill, 140, 50), at(source, 140, 50));
const erased = applyImageLooks(data, w, h, { id: 'area-clear', area: { parts: [fade], invert: true } });
assert.ok(at(erased, 8, 50)[3] > 245 && at(erased, 198, 50)[3] < 5); assert.deepEqual(at(erased, 8, 50).slice(0, 3), at(source, 8, 50).slice(0, 3));
// A later effect still finds the colours of the original picture.
const recoloured = applyImageLooks(data, w, h, { id: 'invert', layers: [{ id: 'area-fill', inkColor: '#1746a2', area: { parts: [tap] } }] });
assert.deepEqual(at(recoloured, 60, 50), [23, 70, 162, 255]);
assert.deepEqual(applyImageLooks(data, w, h, { id: 'invert', area: undefined }), inverted, 'effects saved before areas are unchanged');
const stack = addLook({ id: 'area-fill', area: { parts: [tap] } }, { id: 'bw' }); assert.equal(topLook(stack).id, 'bw'); assert.equal(lookStack(setTopLook(stack, 'none')).length, 1, 'Original keeps fills');
assert.deepEqual(blendArea(data, inverted, new Uint8Array(w * h)), source);
assert.ok(thinPoints(Array.from({ length: 500 }, (_, i) => ({ x: i / 500, y: .5 }))).length === 2); assert.ok(thinPoints([...circle, ...circle]).length > 20);
const big = make(4000, 2000), t = performance.now(); areaCover({ parts: [tap, box], feather: 20 }, big, 4000, 2000); console.log(`Image areas passed. 8 megapixels in ${Math.round(performance.now() - t)} ms.`);
