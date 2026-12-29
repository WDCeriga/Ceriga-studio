// Overlaps, the fuller pathfinder, placed creases, and what the AI can do with them.
import assert from 'node:assert/strict';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime(`export * from './src/app/components/builder/artwork-engine/geometry/overlapModes';export * from './src/app/components/builder/artwork-engine/geometry/combine';export { createBoolean } from './src/app/lib/booleanArtwork';export { pathPolygons } from './src/app/lib/artworkPathOperations';export { shapeWorldPath } from './src/app/lib/artworkPathOperations';export { artworkClipPaths, artworkCutPaths, resolveArtworkClips } from './src/app/lib/artworkClipping';export { groupDesignLayers } from './src/app/lib/designGroups';export { duplicateStudioArtwork, duplicateTogether } from './src/app/lib/studioArtwork';export { productionArtworkSvg } from './src/app/lib/productionArtwork';export * from './src/app/lib/surfaceTexture';export { canvasTextureIssue, defaultCanvasTexture } from './src/app/lib/canvasTexture';export { createBuilderAdapter } from './src/app/components/assistant/builderAdapter';export { validateArgs, TOOL_BY_NAME } from './shared/assistant/tools';`);
const rect = (id, x, color, w = 100) => ({ id, type: 'shape', content: 'rect', x, y: 100, width: w, height: 100, rotation: 0, color, shapeFillColor: color, shapeFilled: true, borderWidth: 0, shapeGeometry: 'bounds', side: 'front', shapeParameters: { cornerTopLeft: 0, cornerTopRight: 0, cornerBottomLeft: 0, cornerBottomRight: 0 } });
const pair = () => [rect('back', 100, '#112233'), rect('top', 150, '#dd3322')], ids = ['back', 'top'], by = (rows, id) => rows.find(row => row.id === id);
const area = element => api.pathPolygons(api.shapeWorldPath(element)).reduce((sum, poly) => sum + poly.reduce((n, ring, i) => n + (i ? -1 : 1) * Math.abs(ring.reduce((s, p, j) => { const q = ring[(j + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2), 0), 0);

for (const { id: mode } of api.OVERLAP_MODES) {
  const source = pair(), before = JSON.stringify(source), made = await api.applyOverlap(source, ids, mode, { gap: mode === 'gap' ? 6 : undefined, colour: '#00aa88' });
  assert.equal(JSON.stringify(source), before, `${mode} leaves the original alone`);
  assert(by(made.elements, 'back') && by(made.elements, 'top'), `${mode} keeps both objects`);
  assert.equal(api.overlapModeOf(made.elements, by(made.elements, 'top'), [by(made.elements, 'back')]), mode, `${mode} is read back`);
  if (mode === 'colour') assert(made.elements.some(row => row.overlapOf && row.shapeFillColor === '#00aa88'), 'the crossing has its own colour');
  if (['through', 'gap', 'hollow'].includes(mode)) assert((await api.productionArtworkSvg(made.elements, 400, 400)).includes('<mask'), `${mode} reaches the print file`);
  const plain = await api.applyOverlap(made.elements, ids, 'none');
  assert.deepEqual(JSON.parse(JSON.stringify(plain.elements)), JSON.parse(before), `${mode} can be put back`);
}
console.log('overlap: every mode is live, printable and reversible');

const cut = (await api.applyOverlap(pair(), ids, 'gap', { gap: 6 })).elements;
const alone = api.groupDesignLayers([...cut, rect('other', 300, '#000000')], ['back', 'other']), inner = alone.elements?.flatMap(row => row.children ?? []) ?? alone.flatMap(row => row.children ?? []);
assert(by(inner, 'back').artworkCutPaths?.length && by(inner, 'back').cutOut.gap === 6, 'a cut survives being grouped without its partner');
const whole = api.groupDesignLayers(cut, ids), group = (whole.elements ?? whole).find(row => row.type === 'group'), copy = api.duplicateStudioArtwork(group), names = copy.children.map(row => row.id);
assert(copy.children.some(row => row.cutOut?.ids.length && row.cutOut.ids.every(id => names.includes(id))), 'a copied group cuts itself, not the original');
const [backCopy, topCopy] = api.duplicateTogether(cut); assert.deepEqual(backCopy.cutOut.ids, [topCopy.id], 'copies made together cut each other');
const word = { ...rect('word', 210, '#0a2a4a', 60), height: 60 }, sun = { ...rect('sun', 200, '#ee5522', 200), height: 200 };
const crossing = (await api.applyOverlap([sun, word], ['sun', 'word'], 'colour', { colour: '#fff0cc' })).elements;
assert(api.artworkCutPaths(by(crossing, 'word'), crossing)[0].inset > 0, 'the small top object gives up its ink under the new colour'); assert.equal(api.artworkCutPaths(by(crossing, 'sun'), crossing).length, 0);
assert((await api.productionArtworkSvg(crossing, 400, 400)).includes('stroke="white"'), 'the print file has no rim either');
assert.equal(api.artworkCutPaths(by(crossing, 'word'), crossing.map(row => row.overlapOf ? { ...row, hidden: true } : row)).length, 0, 'hiding the crossing brings the ink back');
console.log('overlap: grouping and copying keep the cut');

const join = op => api.createBoolean(pair(), ids, op, 'made')[0];
assert(Math.abs(area(join('subtract-back')) - 5000) < .1, 'the back cuts the front'); assert(api.shapeWorldPath(join('subtract-back')));
for (const [op, count, total] of [['trim', 2, 15000], ['crop', 1, 5000], ['pieces', 3, 15000]]) {
  let n = 0; const made = api.splitCombine(pair(), ids, op, () => 'n' + n++), parts = made.elements.filter(row => made.created.includes(row.id));
  assert.equal(parts.length, count, `${op} gives ${count}`); assert(Math.abs(parts.reduce((sum, row) => sum + area(row), 0) - total) < 1, `${op} keeps the right area`);
}
console.log('combine: cut by back, trim, crop and split ok');

assert.equal(api.checkCreases([api.newCrease({ y1: 20 })])[0].y1, 20); assert.throws(() => api.checkCreases(Array.from({ length: api.CREASE_LIMIT + 1 }, () => api.newCrease())), 'too many creases are refused');

document.querySelectorAll = () => []; const make = document.createElement; document.createElement = tag => tag === 'canvas' ? createCanvas(1, 1) : make(tag); globalThis.ImageData = ImageData;
const scene = { side: 'front', area: { x: 0, y: 0, width: 400, height: 400 }, unitsPerCm: 10, ink: '#222222', sided: false }, env = { attachments: [], brand: null, signal: new AbortController().signal, progress() {}, generateImage() { throw Error('No paid calls allowed'); } };
let elements = pair(), selected = null;
const host = { builder: 'artwork', garment: { name: 'Test', primary: '#ffffff' }, artwork: { read: () => ({ elements, selectedId: selected, scene, kind: 'asset', project: { width: 400, height: 400 } }), write: (rows, id) => { elements = rows; selected = id; }, select: id => { selected = id; }, showSide() {}, resizeCanvas: (size, rows) => { Object.assign(scene.area, size); elements = rows; }, patternTargets: [] } };
const adapter = api.createBuilderAdapter({ current: host }, 'artwork', 'offline-overlap');
const ask = async (name, args) => { assert.deepEqual(api.validateArgs(api.TOOL_BY_NAME.get(name).parameters, args), [], name + ' accepts these settings'); const result = await adapter.run(name, args, env); assert.equal(result.ok, true, name + ' ' + JSON.stringify(result)); return result; };
await ask('edit_artwork_structure', { operation: 'overlap', ids, overlap: 'gap', gap: 8 }); assert.equal(by(elements, 'back').cutOut.gap ?? by(elements, 'top').cutOut?.gap, 8);
await ask('edit_artwork_structure', { operation: 'overlap', ids, overlap: 'colour', overlap_colour: '#abcdef' }); assert(elements.some(row => row.overlapOf && row.shapeFillColor === '#abcdef') && !by(elements, 'back').cutOut);
elements = pair(); await ask('edit_artwork_structure', { operation: 'combine', ids, combine: 'pieces' }); assert.equal(elements.length, 3);
elements = pair(); await ask('edit_canvas_background', { surface: 'creases', creases: [{ x1: 0, y1: 30, x2: 100, y2: 34, wear: 80 }], grain: 20, grain_patchy: 60, grain_colour: 30, surface_size: 2 });
const paper = elements.find(row => row.canvasBackdrop).canvasBackdrop; assert.equal(paper.creases[0].y1, 30); assert.equal(paper.creases[0].wear, 80); assert.equal(typeof paper.creases[0].wobble, 'number'); assert.equal(paper.grainPatchy, 60); assert.equal(paper.surfaceScale, 2);
await ask('edit_canvas_texture', { style: 'creases', placement: 'above', creases: [{ x1: 50, y1: -2, x2: 52, y2: 102 }] }); assert.equal(elements.find(row => row.canvasTexture).canvasTexture.creases[0].x2, 52);
await ask('edit_canvas_texture', { style: 'grain', placement: 'above', patchy: 70, balance: -40, chroma: 25, light: '#ffffff', dark: '#101010' }); assert.equal(elements.find(row => row.canvasTexture).canvasTexture.patchy, 70);
elements = [...pair(), ...elements.filter(row => row.canvasBackdrop)]; const wasAt = by(elements, 'back').y;
await ask('resize_canvas', { width: 600, height: 800 }); assert.equal(scene.area.height, 800); assert.equal(by(elements, 'back').y, wasAt + 200); assert.deepEqual((({ x, y, width, height }) => [x, y, width, height])(elements.find(row => row.canvasBackdrop)), [300, 400, 600, 800], 'the background refits');
console.log('PASS overlaps, combine, placed creases and grain, and the AI tools that set them. No paid calls.');
