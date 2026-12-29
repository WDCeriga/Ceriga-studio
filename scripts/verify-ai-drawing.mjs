import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
import { portraitCalls } from './fixtures/drawn-portrait.mjs';
const { api } = await surfaceRuntime(`export {createBuilderAdapter} from './src/app/components/assistant/builderAdapter';export {validateArgs,TOOL_BY_NAME,toolsFor,openAiTools} from './shared/assistant/tools';export {ARTWORK_STUDIO_SKILL} from './shared/assistant/artworkStudioSkill';export {assistantInstructions} from './shared/assistant/instructions';export {assistantModelConfig} from './shared/assistant/models';export {sanitiseTurn} from './shared/assistant/server';`);
document.querySelectorAll = () => [];
const scene = { side: 'front', area: { x: 0, y: 0, width: 600, height: 600 }, unitsPerCm: 20, ink: '#222222', sided: false };
let paid = 0, elements = [], selected = null;
const env = { attachments: [], brand: null, signal: new AbortController().signal, progress() {}, generateImage() { paid++; throw Error('No paid calls allowed'); } };
const host = { builder: 'artwork', garment: { name: 'Test', primary: '#ffffff' }, artwork: { read: () => ({ elements, selectedId: selected, scene, kind: 'asset' }), write: (rows, id) => { elements = rows; selected = id; }, select: id => { selected = id; }, showSide() {}, patternTargets: [] } };
const adapter = api.createBuilderAdapter({ current: host }, 'artwork', 'offline-drawing');
const run = async (name, args) => { const errors = api.validateArgs(api.TOOL_BY_NAME.get(name).parameters, args); if (errors.length) return { ok: false, error: errors.join('; ') }; return adapter.run(name, args, env).catch(error => ({ ok: false, error: error.message })); };
const good = async (name, args) => { const result = await run(name, args); assert.equal(result.ok, true, `${name}: ${result.error}`); return result; };
const bad = async (name, args, reason) => { const before = JSON.stringify(elements), result = await run(name, args); assert.equal(result.ok, false, `${name} should refuse`); assert.match(result.error, reason); assert.equal(JSON.stringify(elements), before, 'a refused edit changes nothing'); };

// A whole portrait becomes named parts made of shapes, with no picture anywhere.
for (const call of portraitCalls) { assert(JSON.stringify(call).length < 60_000); await good('draw_artwork', call); }
const all = list => list.flatMap(item => item.children ? [item, ...all(item.children)] : [item]), shapes = all(elements).filter(item => item.type !== 'group');
assert(elements.length >= 12, 'each part is its own layer'); assert(shapes.length > 60); assert(shapes.every(item => item.type === 'shape'), 'no pictures'); assert.equal(new Set(all(elements).map(item => item.id)).size, all(elements).length);
assert(all(elements).every(item => [item.x, item.y, item.width, item.height].every(Number.isFinite)));
console.log(`PASS: a portrait drawn in ${portraitCalls.length} steps is ${elements.length} named layers and ${shapes.length} editable shapes`);

const part = name => elements.find(item => item.layerName === name), inside = (name, child) => part(name).children.find(item => item.layerName === child);
const iris = inside('Left eye', 'Iris'), white = inside('Left eye', 'White'); assert.deepEqual(iris.clipToArtworkIds, [white.id]);
assert(inside('Scars', 'Scar 1').shapeBrush.pathBrush, 'brush strokes stay live'); assert(Math.abs(inside('Scars', 'Scar 1').borderWidth - 13 * .6) < 1e-6);
console.log('PASS: shading stays inside its shape and brush strokes stay live');

// Any single shape can be changed with the ordinary tools; the rest is untouched.
const others = () => JSON.stringify(elements.filter(item => item.layerName !== 'Left eye')), before = others();
await good('update_object', { id: iris.id, fill: '#2f8f4e' }); assert.equal(inside('Left eye', 'Iris').shapeFillColor, '#2f8f4e');
await good('apply_effect', { id: white.id, effect: 'grain' }); assert.equal(inside('Left eye', 'White').shapeEffects[0].type, 'grain');
await good('edit_artwork_brush', { id: inside('Left eye', 'Bag').id, preset: 'ink-pen' }); assert.equal(inside('Left eye', 'Bag').shapeBrush.strokes[0].settings.brushPreset, 'ink-pen');
await good('edit_drawn_shapes', { id: part('Left eye').id, shapes: [{ shape_id: inside('Left eye', 'Pupil').id, hidden: true }, { shape_id: inside('Left eye', 'Glint').id, remove: true }], add: [{ name: 'Slit', d: 'M385 325 C396 345 396 360 385 380 C374 360 374 345 385 325 Z', fill: '#0b1116', inside: 'White' }] });
assert(inside('Left eye', 'Pupil').hidden); assert(!inside('Left eye', 'Glint')); assert.equal(inside('Left eye', 'Slit').clipToArtworkId, white.id); assert.equal(others(), before);
assert((await good('get_artwork_controls', { id: part('Left eye').id })).data.shapes.some(item => item.name === 'Slit')); assert.equal((await good('get_artwork_controls', { id: iris.id })).data.id, iris.id);
await good('edit_artwork_finish', { id: part('Scars').id, finish: 'Embroidery', style: 'Satin' }); await good('apply_effect', { id: part('Scars').id, effect: 'grain' }); assert(part('Scars').children.every(item => item.shapeEffects?.some(effect => effect.type === 'grain')));
console.log('PASS: colour, effect, brush, shape, finish and hide work on one shape or a whole part');

// New points still land in the right place after a part was moved, turned and resized.
const world = (group, item) => { const a = group.rotation * Math.PI / 180, x = (item.x / group.groupSourceWidth - .5) * group.width, y = (item.y / group.groupSourceHeight - .5) * group.height; return [group.x + x * Math.cos(a) - y * Math.sin(a), group.y + x * Math.sin(a) + y * Math.cos(a)]; };
await good('transform_objects', { ids: [part('Nose').id], dx: 40, dy: -10, scale: 1.5, rotation: 30 });
await good('edit_drawn_shapes', { id: part('Nose').id, shapes: [{ shape_id: inside('Nose', 'Nostril left').id, d: 'M480 480 L520 480 L520 520 L480 520 Z' }], add: [{ name: 'Dot', shape: 'ellipse', box: { x: 200, y: 700, width: 40, height: 40 }, fill: '#ffffff' }] });
for (const [name, x, y] of [['Nostril left', 300, 300], ['Dot', 120, 420]]) { const at = world(part('Nose'), inside('Nose', name)); assert(Math.hypot(at[0] - x, at[1] - y) < 25, `${name} landed at ${at}`); }
const dot = world(part('Nose'), inside('Nose', 'Dot')); assert(Math.hypot(dot[0] - 120, dot[1] - 420) < .01);
const mouth = part('Mouth and teeth'), place = elements.indexOf(mouth); await good('draw_artwork', { parts: [{ name: 'Mouth and teeth', replace: mouth.id, shapes: [{ d: 'M350 680 C450 640 560 640 660 680 L640 720 L370 720 Z', fill: '#8e2630', effects: [{ effect: 'halftone', amount: 60 }] }] }] });
assert.equal(elements[place].id, mouth.id); assert.equal(elements[place].shapeEffects[0].type, 'halftone');
console.log('PASS: redrawing keeps the layer, its place and its position on the canvas');

await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ d: '<svg onload=alert(1)>', fill: '#ffffff' }] }] }, /path data/); await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ d: 'M0 0 L10 10' }] }] }, /fill, a line/);
await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ d: 'M0 0 L99999 10 L5 5 Z', fill: '#ffffff' }] }] }, /grid/); await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ d: 'M0 0 L10 10', line: '#ffffff', brush: 'magic' }] }] }, /brush must be/);
await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ shape: 'star', fill: '#ffffff' }] }] }, /box/); await bad('draw_artwork', { parts: [{ name: 'X', shapes: [{ d: 'M0 0 L10 10 L0 10 Z', fill: '#ffffff', inside: 'Nobody' }] }] }, /earlier shape/);
elements = elements.map(item => item.layerName === 'Hair' ? { ...item, locked: true } : item); await bad('update_object', { id: inside('Hair', 'Strands').id, fill: '#ffffff' }, /locked/); await bad('edit_drawn_shapes', { id: part('Hair').id, shapes: [{ shape_id: inside('Hair', 'Strands').id, fill: '#ffffff' }] }, /Unlock/);
elements = [...elements, { id: 'photo', type: 'image', content: 'data:x', x: 1, y: 1, width: 9, height: 9, rotation: 0 }]; await bad('draw_artwork', { parts: [{ name: 'X', replace: 'photo', shapes: [{ d: 'M0 0 L10 10 L0 10 Z', fill: '#ffffff' }] }] }, /Only drawn parts/);
for (const kind of ['graphic', 'illustration', 'lettering', 'ink-drawing']) await bad('generate_artwork', { prompt: 'a blue face', kind, reason: 'photo-realism' }, /draw_artwork/); assert.equal(paid, 0);
await run('generate_artwork', { prompt: 'a blue face', kind: 'illustration', reason: 'user-asked-for-picture' }); assert.equal(paid, 1, 'a picture is still made when the user asks for one');
console.log('PASS: bad input, locked parts and photos are left alone; pictures are only made on request');

const rules = api.assistantInstructions('artwork'); assert.match(rules, /The pen is one tool among many/); assert.doesNotMatch(rules, /commissioned with generate_artwork|which is most ambitious work/);
const names = api.openAiTools(['artwork']).map(tool => tool.name); assert(names.includes('draw_artwork') && names.includes('edit_drawn_shapes')); assert(names.indexOf('draw_artwork') < names.indexOf('generate_artwork')); assert(!api.toolsFor('packaging').some(tool => tool.name === 'draw_artwork'));
assert.equal(api.assistantModelConfig(() => 'x').drawingOutputTokens, 12000); const big = JSON.stringify(portraitCalls[0]).padEnd(40_000, ' '); assert.equal(api.sanitiseTurn({ builder: 'artwork', input: [{ type: 'function_call', call_id: 'a', name: 'draw_artwork', arguments: big }] }, true).input[0].arguments.length, 40_000);
console.log('PASS: the AI is offered the drawing tools and told to use the whole studio');
