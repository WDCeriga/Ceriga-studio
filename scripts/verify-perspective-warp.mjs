// Perspective and Warp drawn at full quality: smooth bends, no cracks through solid ink, clean edges at the enlarged end.
import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime(`export * as P from './src/app/lib/perspectiveRaster';export * as W from './src/app/lib/warpGeometry';`);
const { P, W } = api;

const arc = W.warpGrid({ ...W.createWarpSettings(), preset: 'arc', bend: 100 }), at = x => W.interpolateWarpGrid(arc, 3, x, 0).y;
arc.forEach((point, i) => { const p = W.interpolateWarpGrid(arc, 3, i % 3 / 2, Math.floor(i / 3) / 2); assert(Math.hypot(p.x - point.x, p.y - point.y) < 1e-9, 'the bend passes through its points'); });
assert(Math.abs(at(.51) - 2 * at(.5) + at(.49)) < 1e-3, 'an arc has no fold in the middle');
assert(at(.25) < (at(0) + at(.5)) / 2 - .01, 'an arc is curved between its points');
assert.equal(W.warpRoom(W.createWarpSettings().points, 400, 50), 0);
const tall = W.warpRoom(W.warpGrid({ ...W.createWarpSettings(), preset: 'arc', bend: 50 }, 8), 400, 50); assert(tall >= 24 && tall <= 50, 'an arched line of text gets only the room it needs');
for (const size of [2, 3, 4]) { const grid = W.resizeWarpGrid({ ...W.createWarpSettings(), mode: 'freeform' }, size), p = W.interpolateWarpGrid(grid, size, .3, .7); assert(Math.abs(p.x - .3) < 1e-9 && Math.abs(p.y - .7) < 1e-9, 'an untouched mesh changes nothing'); }

// A solid block with clear space around it.
const w = 120, h = 80, block = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
for (let y = 15; y < 65; y++) for (let x = 20; x < 100; x++) block.data.set([23, 75, 56, 255], (y * w + x) * 4);
const alpha = (r, x, y) => r.data[(Math.round(y) * r.width + Math.round(x)) * 4 + 3];
const bent = (x, y) => { const p = W.interpolateWarpGrid(arc, 3, Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))); return { x: p.x * w * 3 + 60, y: p.y * h * 3 + 90 }; };
const warped = await P.meshRaster(block, bent, w * 3 + 120, h * 3 + 180, 64);
for (let i = 0; i <= 60; i++) for (let j = 0; j <= 40; j++) { const p = bent(.2 + .6 * i / 60, .23 + .54 * j / 40); assert.equal(alpha(warped, p.x - .5, p.y - .5), 255, 'no cracks through solid ink'); }
for (let i = 0; i < warped.data.length; i += 4) if (warped.data[i + 3]) assert(Math.abs(warped.data[i] - 23) < 3 && Math.abs(warped.data[i + 1] - 75) < 3, 'edges keep the ink colour');

const quad = [{ x: 0, y: .35 }, { x: 1.2, y: -.2 }, { x: 1.2, y: 1.25 }, { x: 0, y: .75 }], stretch = P.quadStretch(quad, w, h);
assert(stretch > 1.5 && Number.isFinite(stretch)); assert(Math.abs(P.quadStretch([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], w, h) - 1) < 1e-6);
const box = P.projectedBox(quad, w, h, 0); assert(box.x <= 0 && box.x + box.width >= w * 1.2 && box.y <= -.2 * h && box.y + box.height >= 1.25 * h, 'the whole shape is kept');
// Captured large enough, a hard edge at the enlarged end is about one pixel soft instead of several.
const big = { data: new Uint8ClampedArray(w * 6 * h * 6 * 4), width: w * 6, height: h * 6 };
for (let y = 90; y < 390; y++) for (let x = 120; x < 600; x++) big.data.set([23, 75, 56, 255], (y * w * 6 + x) * 4);
const sharp = await P.projectRaster(big, quad, { width: w, height: h, padding: 0 }, box, 2);
const row = Math.round((.5 * h - box.y) * 2), soft = Array.from({ length: sharp.width }, (_, x) => sharp.data[(row * sharp.width + x) * 4 + 3]).filter(a => a > 0 && a < 255).length;
assert(soft <= 5, `edges stay crisp (${soft} soft pixels across)`);
assert.equal(await P.projectRaster(big, quad, { width: w, height: h, padding: 0 }, { ...box, height: 4000 }, 2, () => true), undefined, 'a superseded drawing stops');
console.log('Perspective and warp: smooth bends, solid ink without cracks, true edge colour, crisp enlarged ends.');
