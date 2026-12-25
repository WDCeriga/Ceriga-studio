// Mesh gradients, 3D turn, splitting a picture and saved areas: the calculations, without a browser.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const made = await build({ stdin: { contents: `
export * from './src/app/lib/splitObjects';export * from './src/app/lib/turn3d';export * from './src/app/lib/imageArea';
export * from './src/app/components/builder/artwork-engine/geometry/colourMesh';
export {colourFieldSvg,colourFieldCss,asMesh,asPoints,activeMesh,COLOUR_FIELD_PRESETS} from './src/app/components/builder/artwork-engine/geometry/colourField';
export {parseField} from './src/app/lib/colourFieldSetting';export {validQuad,UNIT_QUAD} from './src/app/lib/designGeometry';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' });
const t = await import('data:text/javascript;base64,' + Buffer.from(made.outputFiles[0].text).toString('base64'));
const pic = (width, height, colour) => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colour(x, y), (y * width + x) * 4); return { data, width, height }; };
const px = (data, width, x, y) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];

// Separate things on a plain ground.
const flat = pic(600, 420, (x, y) => Math.hypot(x - 150, y - 150) < 90 ? [200, 30, 40, 255] : x > 350 && x < 550 && y > 80 && y < 220 ? [20, 60, 180, 255] : y > 330 && y < 370 && x > 200 && x < 420 && x % 40 < 28 ? [20, 20, 20, 255] : [240, 236, 220, 255]);
const map = t.findPieces(flat, 50); assert.equal(map.mode, 'objects'); assert.equal(map.count, 3, 'circle, box and one word');
assert(t.findPieces(flat, 100).count > 5, 'full detail keeps letters apart');
const cut = t.cutPieces(flat, map, [[1], [2]]); assert.equal(cut.pieces.length, 2);
const circle = cut.pieces.find(piece => piece.x < 100); assert(Math.abs(circle.width - 181) < 4 && Math.abs(circle.x - 60) < 4, 'cut to its own box');
assert.deepEqual(px(circle.data, circle.width, 90, 90), [200, 30, 40, 255]); assert.equal(px(circle.data, circle.width, 1, 1)[3], 0, 'clear round the object');
assert.deepEqual(px(cut.behind, 600, 150, 150), [240, 236, 220, 255], 'filled in behind'); assert.deepEqual(px(cut.behind, 600, 205, 350), [20, 20, 20, 255], 'what was not picked stays');
// An empty background stays empty.
const loose = pic(200, 100, (x, y) => Math.hypot(x - 50, y - 50) < 30 ? [255, 0, 0, 255] : Math.hypot(x - 150, y - 50) < 30 ? [0, 0, 255, 255] : [0, 0, 0, 0]);
const two = t.findPieces(loose, 50), all = t.cutPieces(loose, two, [[1], [2]]); assert.equal(two.count, 2); assert.equal(all.behind, null, 'nothing is left behind');
// Things that touch are found by colour.
const scene = pic(420, 300, (x, y) => { const n = (x * 7 + y * 13) % 11, c = y > 200 ? [70, 120, 60] : Math.hypot(x - 180, y - 156) < 66 ? [210, 120, 60] : [120 + y * .2, 170, 220]; return [...c.map(v => v + n), 255]; });
const areas = t.findPieces(scene, 40), ball = areas.label[156 * 420 + 180]; assert.equal(areas.mode, 'areas'); assert(ball && areas.label[20 * 420 + 20] !== ball && areas.label[280 * 420 + 20] !== ball);
assert(t.findPieces(scene, 0, 'areas').count <= t.findPieces(scene, 90, 'areas').count, 'more detail never finds fewer');
const taken = t.cutPieces(scene, areas, [[ball]]), sky = px(taken.behind, 420, 180, 110); assert(sky[2] > 120, 'the ball is gone from behind'); assert(taken.outline.length >= 1);

// Mesh.
for (const { id, mesh } of t.MESH_PRESETS) { assert(t.validMesh(mesh), id); const pixels = t.meshPixels(mesh, 120, 80); for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], 255, id + ' has no gaps'); }
const base = t.MESH_PRESETS[0].mesh, five = t.resizeMesh(base, 5), a = t.meshSampler(base, 100, 100), b = t.meshSampler(five, 100, 100);
for (let i = 0; i < 64; i++) { const u = (i % 8 + .5) / 8, v = (Math.floor(i / 8) + .5) / 8; assert(a(u, v).every((n, k) => Math.abs(n - b(u, v)[k]) < 14), 'more points keep the look'); }
assert.deepEqual(t.moveMeshPoint(five, 0, 40, 40).points[0], five.points[0], 'corners stay'); assert.equal(t.moveMeshPoint(five, 2, 40, 40).points[2].y, 0, 'edges slide'); assert(t.moveMeshPoint(five, 6, 500, 500).points[6].x < five.points[7].x, 'points never cross');
let wild = five; for (let i = 0; i < 300; i++) wild = t.moveMeshPoint(wild, i % 25, (i * 37) % 130 - 15, (i * 53) % 130 - 15); const hard = t.meshPixels(wild, 90, 90); let gaps = 0; for (let i = 3; i < hard.length; i += 4) if (!hard[i]) gaps++; assert.equal(gaps, 0, 'no gaps after 300 drags');
const field = t.COLOUR_FIELD_PRESETS[2].field, meshed = t.asMesh(field, 300, 200); assert(t.activeMesh(meshed)); assert.deepEqual(t.asPoints(meshed).points, field.points, 'points come back'); assert(!t.activeMesh(t.asPoints(meshed)));
assert.match(t.colourFieldSvg('x', meshed, 300, 200).layers, /^<image href="data:image\/png/); assert.match(t.colourFieldSvg('x', field, 300, 200).layers, /^<rect/); assert(t.activeMesh(t.parseField(JSON.stringify(meshed)))); assert(!t.activeMesh(t.parseField(JSON.stringify({ ...meshed, mesh: { size: 3, points: [] } }))), 'a broken mesh is refused');

// 3D turn.
for (const { id, turn } of t.TURN_PRESETS) { const quad = t.turnQuad(turn, 300, 120); assert(t.validQuad(quad) && quad !== t.UNIT_QUAD, id); }
for (let x = -75; x <= 75; x += 15) for (let y = -75; y <= 75; y += 15) for (const z of [-170, -45, 0, 90]) for (const depth of [0, 50, 100]) assert(x || y || z ? t.turnQuad({ x, y, z, depth }, 400, 90) !== t.UNIT_QUAD : true, `${x} ${y} ${z} ${depth}`);
assert.deepEqual(t.turnPatch(t.FLAT_TURN, 10, 10), { turn3d: undefined, perspective: undefined });
const wall = t.turnQuad(t.TURN_PRESETS[0].turn, 200, 200); assert(wall[3].y - wall[0].y > wall[2].y - wall[1].y, 'the near side is taller');

// Saved areas inside another area, added and taken away.
const box = (x0, y0, x1, y1) => ({ kind: 'shape', points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }), blank = new Uint8ClampedArray(100 * 100 * 4).fill(255), read = (area, x, y) => t.areaCover(area, blank, 100, 100)[y * 100 + x];
const kept = { parts: [box(0, 0, .5, 1)] }, plus = { parts: [box(.6, 0, 1, 1), { kind: 'area', area: kept }] }, minus = { parts: [box(0, 0, 1, 1), { kind: 'area', area: kept, cut: true }] };
assert.deepEqual([read(plus, 20, 50), read(plus, 55, 50), read(plus, 80, 50)], [255, 0, 255]); assert.deepEqual([read(minus, 20, 50), read(minus, 80, 50)], [0, 255]);
assert.equal(read({ parts: [{ kind: 'area', area: { ...kept, invert: true } }] }, 80, 50), 255, 'a saved area keeps its own inside and outside');
console.log('PASS mesh gradients, 3D turn, splitting into objects and saved areas.');

// One group-has-… or peer-has-… utility makes the browser restyle the whole page each time artwork is redrawn (55 ms, not 0.6 ms).
const { globSync, readFileSync } = await import('node:fs');
for (const file of globSync('src/**/*.{ts,tsx,css}')) assert(!/\b(group|peer)-has-/.test(readFileSync(file, 'utf8')), file + ' uses a group-has or peer-has utility');
console.log('PASS no whole-page restyle utilities.');
