// Worn ink and yarn chenille: new artwork gets them, artwork saved before them keeps its look; Rise climbs; new shapes stay in their box.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const dir = 'node_modules/.cache/worn-ink'; await mkdir(dir, { recursive: true });
const load = async (path, name) => { await build({ entryPoints: [path], outfile: `${dir}/${name}.mjs`, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' }); return import(pathToFileURL(`${dir}/${name}.mjs`)); };
const [effects, shapes, warp] = await Promise.all([load('src/app/lib/textEffects.ts', 'effects'), load('src/app/components/builder/artwork-engine/geometry/shapes/registry.ts', 'shapes'), load('src/app/lib/warpGeometry.ts', 'warp')]);
const w = 160, h = 100, block = new Uint8ClampedArray(w * h * 4);
for (let y = 20; y < 80; y++) for (let x = 20; x < 140; x++) block.set([200, 40, 40, 255], (y * w + x) * 4);
const draw = (type, change) => { const effect = { ...effects.createTextEffect(type), seed: 7 }; effect.settings = { ...effect.settings, ...change }; for (const key of Object.keys(change ?? {})) if (change[key] === undefined) delete effect.settings[key]; return Buffer.from(effects.applyTextEffects(block, w, h, [effect], {}, 2)); };
for (const [type, key, before, now] of [['distressed', 'style', 'speckled', 'chipped'], ['chenille-patch', 'pile', 'loops', 'yarn']]) {
  assert.ok(draw(type, { [key]: undefined }).equals(draw(type, { [key]: before })), `${type} saved earlier keeps its look`);
  assert.ok(draw(type).equals(draw(type, { [key]: now })), `new ${type} uses ${now}`);
  assert.ok(!draw(type).equals(draw(type, { [key]: before })));
}
// Chipped ink is mostly there or gone, never a grey haze, and more wear always removes more.
const worn = amount => { const out = draw('distressed', { amount }); let left = 0, soft = 0; for (let i = 3; i < out.length; i += 4) { left += out[i] / 255; if (out[i] > 40 && out[i] < 215) soft++; } return { left, soft }; };
const [light, middle, heavy] = [20, 55, 95].map(worn); assert.ok(light.left > middle.left && middle.left > heavy.left && heavy.left > 0); assert.ok(middle.soft < 7200 * .3);
const grid = warp.warpGrid({ ...warp.createWarpSettings(), preset: 'climb', bend: 40 }, 6); assert.ok(grid[2].y < grid[0].y && grid[8].y < grid[6].y);
for (const id of ['deco-hot-rod', 'deco-sun-rays']) assert.ok(shapes.LIBRARY_SHAPE_IDS.includes(id), `${id} is in the library`);
for (const id of ['deco-hot-rod', 'deco-sun-rays']) for (const seed of [1, 9, 40, 99]) { const path = shapes.parametricShapePath({ content: id, shapeParameters: { seed } }); for (const part of [path, ...(path.subpaths ?? [])]) for (const n of part.nodes) assert.ok(n.x >= -1 && n.x <= 101 && n.y >= -1 && n.y <= 101, id); }
console.log('Worn ink, yarn chenille, Rise and the new shapes passed.');
