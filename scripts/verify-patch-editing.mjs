import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime("export * from './src/app/data/garmentPatches';export * from './src/app/data/patchPresets';export * from './src/app/data/patchShapes';export {PATCH_MOTIFS} from './src/app/data/patchMotifs';export {ASSISTANT_TOOLS} from './shared/assistant/tools'");
const base = { id: 'p', name: 'Patch', type: 'patch', x: .5, y: .4, scale: 1, rotation: 0, fill: '#A9202B', outline: '#F1EAD9', stitch: '#EFE7D4', hardware: '#C9CCD0' };
const draw = (patch, ratio = 1.25) => { const svg = api.patchSvg({ ...base, patch: { ...api.DEFAULT_PATCH, ...patch } }, ratio); assert(!/NaN|undefined|Infinity/.test(svg.replace(/data:[^"]+/g, '')), JSON.stringify(patch)); return svg; };
let drawn = 0;
for (const material of Object.keys(api.PATCH_TYPES)) { for (const edgeStyle of Object.keys(api.PATCH_EDGES)) { draw({ material, edgeStyle, motif: 'star', text: 'Ab', text2: 'Cd', textCurve: 40, wear: 30, shine: 40 }); drawn++; } for (const finish of api.patchAttachments(material)) { draw({ material, finish }); drawn++; } draw({ material, designMode: 'logo', motif: 'heart', cutBorder: 4 }); }
for (const shape of Object.keys(api.PATCH_SHAPES)) for (const stitchStyle of Object.keys(api.PATCH_STITCHES)) { draw({ shape, stitchStyle }, api.PATCH_OUTLINES[shape]?.ratio); drawn++; }
for (const motif of Object.keys(api.PATCH_MOTIFS)) draw({ motif });
for (const preset of api.PATCH_PRESETS) { const detail = { ...base, ...api.presetDetail(preset) }; assert(Math.abs(api.patchRatio(detail) - preset.ratio) < .02 || preset.size / preset.ratio * 1.25 < .2, preset.id); draw(detail.patch, preset.ratio); }
console.log(`PASS: ${drawn} material, edge, stitch and attachment combinations and ${api.PATCH_PRESETS.length} ready-made patches draw cleanly`);

const outline = (shape, radius, nodes) => api.patchOutline(shape, 0, 0, 100, 100, radius, undefined, nodes);
const gap = (a, b) => Math.max(...a.map(p => Math.min(...b.map((q, i) => { const r = b[(i + 1) % b.length], dx = r[0] - q[0], dy = r[1] - q[1], t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy); }))));
for (const shape of Object.keys(api.PATCH_OUTLINES)) {
  const start = outline(shape, 18), points = api.editableNodes(shape, 18), own = outline('custom', points.cornerRadius, points.nodes);
  assert(gap(own, start) < 1.2 && gap(start, own) < 1.2, `${shape} keeps its look when its points are opened: ${gap(own, start).toFixed(2)}`);
  const split = api.splitNode(points.nodes, 0); assert.equal(split.length, points.nodes.length + 1);
  const plain = outline('custom', 0, points.nodes); assert(gap(outline('custom', 0, split), plain) < .6, `${shape} is unchanged by an added point`);
  assert(api.bendNode(points.nodes, 1, true)[1].in && !api.bendNode(points.nodes, 1, false)[1].in);
}
console.log(`PASS: all ${Object.keys(api.PATCH_OUTLINES).length} shapes open as editable points without changing, and points can be added, bent and straightened`);

// Dragging a point outside the box must not move any other part of the patch on the garment.
const bounds = { minX: 0, maxX: 400, minY: 0, maxY: 500 };
const world = (detail, u, v) => { const w = detail.scaleX * .2 * 400, h = w / api.patchRatio(detail), a = detail.rotation * Math.PI / 180, x = (u - .5) * w * (detail.flipX ? -1 : 1), y = (v - .5) * h; return [detail.x * 400 + x * Math.cos(a) - y * Math.sin(a), detail.y * 500 + x * Math.sin(a) + y * Math.cos(a)]; };
for (const extra of [{}, { rotation: 35 }, { rotation: -20, flipX: true }]) {
  const nodes = api.editableNodes('rectangle', 0).nodes.map((node, index) => index === 1 ? { ...node, x: 1.4, y: -.3 } : node);
  const before = { ...base, ...extra, scaleX: 1, scaleY: 1, patch: api.patchSettings({ ...api.DEFAULT_PATCH, shape: 'custom', nodes, text: 'Ab', textX: .4, textY: .6, motif: 'star' }) }, after = api.refitPatch(before, bounds);
  { const settings = api.patchSettings(after.patch), height = 200 / api.patchRatio(after), { inset } = api.patchEdge(settings, 200, height), line = api.patchOutline('custom', 0, 0, 200 - inset * 2, height - inset * 2, settings.cornerRadius, undefined, settings.nodes);
    assert(line.every(([x, y]) => x > -.6 && y > -.6 && x < 200 - inset * 2 + .6 && y < height - inset * 2 + .6), 'the outline fits its box again'); }
  const place = (detail, index) => { const settings = api.patchSettings(detail.patch), height = 200 / api.patchRatio(detail), { inset } = api.patchEdge(settings, 200, height), node = settings.nodes[index]; return world(detail, (inset + node.x * (200 - inset * 2)) / 200, (inset + node.y * (height - inset * 2)) / height); };
  for (let index = 0; index < 4; index++) { const [a, b] = [place(before, index), place(after, index)]; assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5, `corner ${index} moved ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(2)}`); }
  const [a, b] = [world(before, .4, .6), world(after, after.patch.textX, after.patch.textY)]; assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1, 'wording stays put');
  assert.equal(api.refitPatch(after, bounds), after, 'an outline that already fits is left alone');
}
console.log('PASS: pulling a point outside the patch grows it without moving the rest');

const tool = api.ASSISTANT_TOOLS?.find(row => row.name === 'edit_detail_style'); if (tool) { const props = tool.parameters.properties.patch.properties; assert.deepEqual([...props.material.enum].sort(), Object.keys(api.PATCH_TYPES).sort()); assert.deepEqual([...props.shape.enum].sort(), [...Object.keys(api.PATCH_OUTLINES), 'auto'].sort()); assert.deepEqual([...props.motif.enum].sort(), Object.keys(api.PATCH_MOTIFS).sort()); assert.deepEqual([...props.finish.enum].sort(), Object.keys(api.PATCH_FINISHES).sort()); console.log('PASS: Ceriga AI is offered the same materials, shapes, emblems and fixings'); } else console.log('NOTE: assistant tool list not found');
