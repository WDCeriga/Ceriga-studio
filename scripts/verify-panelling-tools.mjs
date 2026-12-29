/** Panelling tools: layouts, shapes, closed areas, openings, point edits, splitting, merging and copying to the other side. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const modules = ['panellingTools', 'panelLayouts', 'panellingTopology', 'panellingMirroring', 'panellingMaterials'];
const bundled = await build({ stdin: { contents: modules.map(name => `export * from './src/app/features/panelling/${name}';`).join(''), resolveDir: process.cwd(), loader: 'ts' }, bundle: true, plugins: [{ name: 'raw', setup(b) { b.onLoad({ filter: /\.(svg|png|webp|jpe?g)$/ }, () => ({ contents: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"/>', loader: 'text' })); } }], platform: 'node', format: 'esm', define: { 'import.meta.glob': 'garmentGlob' }, banner: { js: 'const garmentGlob = () => ({});' }, write: false, logLevel: 'error' });
const T = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const loop = (id, surfaceId, points) => ({ id, surfaceId, role: 'outer', points: points.map(([x, y]) => ({ x, y })) });
const garment = [loop('b0', 'base', [[650, 500], [850, 430], [1024, 640], [1198, 430], [1398, 500], [1398, 1850], [650, 1850]]), loop('s0', 'sleeveLeft', [[650, 500], [650, 1000], [380, 950]]), loop('s1', 'sleeveRight', [[1398, 500], [1668, 950], [1398, 1000]])];
const names = { base: 'Body', sleeveLeft: 'Left sleeve', sleeveRight: 'Right sleeve' };
const point = (x, y) => ({ id: crypto.randomUUID(), x, y }), seam = (...points) => ({ id: crypto.randomUUID(), label: 'Seam', construction: 'standard', parentSurfaceId: 'base', anchors: points.map(([x, y]) => point(x, y)) });
const topology = seams => T.recomputeGarmentPanellingTopology(garment, T.linkedMirrorSeams(seams, 1024)).panels, made = seams => topology(seams).filter(panel => panel.seamIds.length);
const totalArea = panels => panels.reduce((sum, panel) => sum + panel.area, 0), whole = totalArea(topology([]));

const parts = T.layoutParts(garment, names);
assert.deepEqual(parts.map(part => part.label), ['Body', 'Sleeves'], 'a left and right pair is offered once');
for (const part of parts) for (const layout of T.PANEL_LAYOUTS.filter(row => row.kinds.includes(part.kind))) {
  const seams = T.layoutSeams(layout, part, garment, 1024), panels = topology(seams);
  assert(made(seams).length >= 2, `${layout.id} divides the ${part.label}`);
  assert(Math.abs(totalArea(panels) - whole) < 5, `${layout.id} keeps all the fabric`);
  assert.equal(T.panelIssues(garment, seams, panels, .07).length, 0, `${layout.id} leaves no slivers`);
}
for (const shape of T.INSET_SHAPES) {
  const inset = { ...seam(), anchors: T.insetAnchors(shape.id, { x: 900, y: 900, width: 250, height: 300 }) }, first = inset.anchors[0].id;
  assert.equal(made([inset]).length, 1, `${shape.id} makes a panel inside the body`); // the body around it stays the body
  assert(Math.abs(totalArea(topology([inset])) - whole) < 5);
  for (const next of [T.roundPoint(inset, first, 20), T.movePoint(inset, first, { x: 1000, y: 850 }), T.removePoint(inset, first), T.smoothSeam(inset), T.turnSeam(inset, 30), T.scaleSeam(inset, 1.2, .8)]) assert(T.isClosedSeam(next), `${shape.id} stays closed when edited`);
}
// Ceriga AI offers exactly the shapes the editor has.
const ai = await build({ stdin: { contents: `export {TOOL_BY_NAME} from './shared/assistant/tools'`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', logLevel: 'silent' });
const { TOOL_BY_NAME } = await import('data:text/javascript;base64,' + Buffer.from(ai.outputFiles[0].text).toString('base64'));
assert.deepEqual(TOOL_BY_NAME.get('edit_opening').parameters.properties.shape.enum, T.INSET_SHAPES.map(row => row.id));
// A circle over two pieces takes in both sides of the join, and nothing outside it.
const over = { ...seam(), anchors: T.insetAnchors('circle', { x: 1290, y: 640, width: 200, height: 200 }) }, within = T.panelsInsideSeam(over, topology([over]));
assert.deepEqual(within.map(panel => panel.parentId).sort(), ['base', 'sleeveRight']);
assert(Math.abs(totalArea(within) - Math.PI * 1e4) < 400);
// Four separate lines that meet make one area, which can become an opening.
const box = [seam([800, 900], [1200, 900]), seam([1200, 900], [1200, 1300]), seam([1200, 1300], [800, 1300]), seam([800, 1300], [800, 900])];
const inside = made(box).sort((a, b) => a.area - b.area)[0];
assert(Math.abs(inside.area - 160000) < 5);
assert.equal(made(box.slice(0, 3)).length, 0, 'three sides are not an area yet');
const nudged = box.map((row, i) => i ? row : { ...row, anchors: [row.anchors[0], { ...row.anchors[1], x: 1197 }] });
assert.equal(made(nudged).length, 1, 'ends a hair apart still meet');
// Short seams are allowed, and can be taken to the edge.
const short = seam([700, 900], [1300, 900]);
assert.deepEqual(T.looseEnds(short, garment, [short]), ['start', 'end']);
assert.deepEqual(T.reachEdges(short, garment).anchors.map(anchor => Math.round(anchor.x)), [650, 1398]);
assert.equal(T.panelIssues(garment, [short], topology([short]), .07).length, 0);
// Splitting and merging.
const across = seam([650, 1000], [1398, 1000]), down = seam([1024, 1000], [1024, 1850]), three = made([across, down]);
assert.equal(three.length, 3);
const lower = three.filter(panel => panel.seamIds.length === 2);
assert.equal(made(T.mergePanels([across, down], lower[0], lower[1], 1024)).length, 2, 'merging takes out only the shared line');
const yoke = T.layoutSeams(T.PANEL_LAYOUTS.find(row => row.id === 'western'), parts[0], garment, 1024)[0], split = T.splitSeamAt(yoke, yoke.anchors[2].id);
assert.equal(split.length, 2);
const top = made(split).sort((a, b) => a.area - b.area)[0], all = [...split, ...T.dividePanel(top, 2, 'down', 'Split')], pair = made(all).filter(panel => panel.area < top.area * .6);
assert.equal(pair.length, 2);
const merged = T.mergePanels(all, pair[0], pair[1], 1024);
assert.deepEqual(merged.map(row => row.anchors.map(anchor => Math.round(anchor.x))), split.map(row => row.anchors.map(anchor => Math.round(anchor.x))), 'seams that only touch the merged line are untouched');
// Copying to the other side meets at the side seams and matches panels through the garment.
const back = T.seamsForOtherSide(split, garment, 1024, 'back');
assert.deepEqual(back.map(row => [row.anchors[0].x, row.anchors.at(-1).x].map(Math.round)), [[1398, 1024], [1024, 650]]);
const diagonal = seam([650, 1000], [1398, 1400]), other = T.seamsForOtherSide([diagonal], garment, 1024, 'back');
const matches = T.matchOtherSide(made([diagonal]), made(other), 1024);
assert.equal(matches.length, 2); for (const [to, from] of matches) assert(Math.abs(made(other).find(row => row.id === to).area - made([diagonal]).find(row => row.id === from).area) < 5);
// A coloured panel keeps its colour, fabric and opening when it is cut again; its name is not copied to both halves.
const scoped = panels => panels.map(panel => ({ ...panel, view: 'front', fit: 'regular' })), before = scoped(made([across])), after = scoped(made([across, down])), old = before.find(panel => panel.area > 500000);
const kept = T.retainRefreshedPanelAssignments({ partColors: { [old.id]: '#112233' }, panellingOpenings: { [old.id]: 'open' }, panellingNames: { [old.id]: 'Skirt' }, fabricAssignments: { assignments: { [old.id]: 'denim' } } }, before, after, true);
const children = after.filter(panel => panel.seamIds.length === 2);
assert.equal(children.length, 2);
for (const child of children) { assert.equal(kept.partColors[child.id], '#112233'); assert.equal(kept.panellingOpenings[child.id], 'open'); assert.equal(kept.fabricAssignments.assignments[child.id], 'denim'); if (child.id !== old.id) assert.equal(kept.panellingNames[child.id], undefined); }
assert.equal(T.withPanellingFabricParts([{ id: 'base', label: 'Body' }], [{ ...after[0], opening: true }]).length, 1, 'an opening is not offered as a fabric part');
// Colour ideas: neighbours differ and mirrored panels match.
const sides = made(T.layoutSeams(T.PANEL_LAYOUTS.find(row => row.id === 'sides'), parts[0], garment, 1024)), colours = T.blockColours(sides, T.colourIdeas('#3366aa')[0].colours), small = sides.filter(panel => panel.area < 400000);
assert.equal(small.length, 2); assert.equal(colours[small[0].id], colours[small[1].id]); assert.notEqual(colours[small[0].id], colours[sides.find(panel => !small.includes(panel)).id]);
console.log('Panelling tools: layouts, shapes, closed areas, split, merge, copy to the other side, colours and names verified');
