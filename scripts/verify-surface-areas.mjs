import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime("export * from './src/app/lib/surfaceAreas';export * from './src/app/lib/surfaceColours';export * from './src/app/lib/surfaceDesigns';export * from './src/app/lib/surfaceMigration';export {labelFoldZones} from './src/app/lib/labelSurfaceRules';export {createGarmentLabel,normalizeLabel,CARE_OPTIONS} from './src/app/data/garmentLabels';export * from './src/app/data/packaging';");
const near = (a, b, m) => assert(Math.abs(a - b) < .05, `${m}: ${a} vs ${b}`), byId = (value, id) => value.document.elements.find(e => e.id === id);
const clean = value => assert(!/NaN|Infinity/.test(JSON.stringify(value).replace(/data:[^"]*/g, '')), 'no broken numbers');

// Every kind of area draws, stays inside its box and can be redrawn.
for (const kind of api.AREA_KINDS) for (const [w, h] of [[50, 25], [20, 15], [55, 85], [400, 60]]) {
  const area = api.createArea({ kind: kind.id, x: 0, y: 0, width: w, height: h, colour: '#cc2d24' });
  if (area.shapePath) for (const path of [area.shapePath, ...(area.shapePath.subpaths ?? [])]) for (const node of path.nodes) assert(node.x > -.1 && node.x < 100.1 && node.y > -.1 && node.y < 100.1, `${kind.id} stays inside`);
  assert.equal(api.areaParams(area).kind, kind.id); clean(area);
}
const round = api.createArea({ kind: 'circle', x: 0, y: 0, width: 30, height: 30, colour: '#111111' }), wide = api.settleArea({ ...round, width: 60 });
near(wide.shapePath.nodes[0].x, 25, 'a stretched circle stays round');
assert.equal(api.settleArea({ ...round, width: 60, shapePath: { closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] } }).shapePath.nodes.length, 3, 'hand-drawn outlines are left alone');

// Layouts: one shared edge moves both neighbours, splits leave no gap, words stay readable.
let label = api.layoutLabel(api.createGarmentLabel('neck'), 'thirds'), value = api.readLabelSurface(label);
assert.equal(api.surfaceAreas(value).length, 3); clean(label);
const edges = api.areaDividers(value); assert.equal(edges.length, 2); assert.equal(edges[0].edges.length, 2);
value = api.moveDivider(value, edges[0], 12); const [first, second] = api.surfaceAreas(value);
near(first.y + first.height / 2, 12, 'upper area'); near(second.y - second.height / 2, 12, 'lower area'); near(value.document.frames.find(f => f.id === first.id).height, 12, 'saved frame');
const pinned = api.moveDivider(value, api.areaDividers(value)[0], 90); assert(api.surfaceAreas(pinned)[1].height > 0, 'an area never collapses');
const cut = api.splitArea(value, first.id, 'side', '#abcdef'); assert.equal(api.surfaceAreas(cut.value).length, 4); near(byId(cut.value, cut.id).x - byId(cut.value, cut.id).width / 2, 25, 'split edge');
assert.equal(api.surfaceAreas(api.removeArea(cut.value, cut.id)).length, 3);
assert.equal(api.surfaceAreas(api.moveAreaOrder(value, first.id, 1))[1].id, first.id);
label = api.layoutLabel(label, 'plain'); assert.equal(api.surfaceAreas(api.readLabelSurface(label)).length, 0, 'plain clears the areas'); assert(api.readLabelSurface(label).document.elements.some(e => e.type === 'text'), 'the words stay');

// Designs on every label type, in every palette.
for (const category of ['neck', 'tag', 'hand', 'care']) for (const design of api.labelDesigns(api.createGarmentLabel(category))) {
  let made = api.applyLabelDesign({ ...api.createGarmentLabel(category), brand: 'NORTH SEA' }, design.id); clean(made);
  const art = api.readLabelSurface(made), text = art.document.elements.filter(e => e.type === 'text');
  if (category !== 'care') assert(text.length || design.id === 'tag-stripe' || design.id === 'tag-star', `${design.id} has words`);
  for (const item of text) if (!item.svgPrecision) { const turned = Math.abs(item.rotation) === 90, w = turned ? item.height : item.width; assert(item.x - w / 2 > -.5 && item.x + w / 2 < made.widthMm + .5, `${design.id}: ${item.content} fits`); assert(api.contrast(item.color, api.colourAt(art, item.x, item.y, made.background)) > 1.4, `${design.id}: ${item.content} can be read`); }
  for (const palette of api.SURFACE_PALETTES) { made = api.paintLabel(made, palette); assert.equal(made.background, palette.ground); }
  clean(made);
}
// Words follow the label's details, unless they were retyped on the label.
let worded = api.applyLabelDesign({ ...api.createGarmentLabel('neck'), brand: 'NORTH SEA' }, 'heavy');
const words = item => api.readLabelSurface(item).document.elements.filter(e => e.type === 'text').map(e => e.content);
worded = api.writeLabelWords(worded, 'brand', 'SOUTH'); assert(words(worded).includes('SOUTH')); assert(!words(worded).includes('NORTH SEA')); assert(!words(worded).includes('YOUR'), 'old words do not come back');
const typed = api.readLabelSurface(worded), own = api.saveLabelSurface(worded, { ...typed, document: { ...typed.document, elements: typed.document.elements.map(e => e.content === 'SOUTH' ? { ...e, content: 'By hand' } : e) } });
assert(words(api.writeLabelWords(own, 'brand', 'EAST')).includes('By hand'));
const bigger = api.reconcileLabelSurface({ ...worded, widthMm: 80, heightMm: 40 }); near(api.readLabelSurface(bigger).surface.width, 80, 'resized'); assert.deepEqual(words(bigger).sort(), words(worded).sort());
assert(api.labelWordsShown(worded).has('brand')); assert(words(api.addLabelWords(worded, 'origin', 'Made in Portugal').label).includes('Made in Portugal'));
// One colour, changed everywhere.
const before = api.labelColours(worded).map(c => c.hex), moved = api.recolourLabel(worded, worded.background, '#123456'); assert(before.includes(worded.background)); assert.equal(moved.background, '#123456'); assert(!api.labelColours(moved).some(c => c.hex === worded.background && c.uses > 0) || before.length > 1);

// Packs: every pack takes every design, and one side can be copied to the others.
for (const template of api.PACKAGING_TEMPLATES) for (const design of api.PACK_DESIGNS) {
  const pack = api.applyPackDesign(api.createPackagingDesign(template.id), design.id, 'NORTH SEA'); clean(pack);
  const panels = api.readPackagingSurfaces(pack); assert.deepEqual(Object.keys(panels).sort(), [...template.panels].sort());
  for (const [panel, art] of Object.entries(panels)) for (const item of art.document.elements.filter(e => e.type === 'text')) assert(api.contrast(item.color, api.colourAt(art, item.x, item.y, api.packGround(pack, panel))) > 1.35, `${template.id} ${design.id} ${panel} can be read`);
}
// The name survives a design that shows only its first letter, being cleared, and being typed again.
for (const start of ['pack-emblem', 'pack-centre']) {
  const texts = pack => Object.values(api.readPackagingSurfaces(pack)).flatMap(art => art.document.elements.filter(e => e.type === 'text').map(e => e.content.trim()));
  let named = api.applyPackDesign(api.createPackagingDesign(api.PACKAGING_TEMPLATES.find(t => t.category === 'box').id), start, 'NORTH SEA'); assert.equal(api.packBrand(named), 'NORTH SEA');
  named = api.writePackBrand(named, 'HARBOUR'); assert.equal(api.packBrand(named), 'HARBOUR'); assert(!texts(named).some(text => /north|^n$/i.test(text)), `${start}: old name left`); assert(texts(named).includes(start === 'pack-emblem' ? 'H' : 'HARBOUR'));
  named = api.writePackBrand(api.writePackBrand(named, ''), 'TIDE'); assert.equal(api.packBrand(named), 'TIDE'); assert(texts(named).includes('TIDE'), `${start}: name typed after clearing`);
  named = api.applyPackDesign(named, 'pack-band', api.packBrand(named)); assert(texts(named).includes('TIDE'));
}
// Everything on a care label stays off its folds, in every design, fold, size and amount of wording, and after an older label takes a design.
const filled = { care: { washing: '40', bleaching: 'no', drying: 'line', ironing: 'low', cleaning: 'no' }, composition: '80% Cotton, 20% Polyester', origin: 'Made in Portugal' };
const offFolds = (label, name) => { const zones = api.labelFoldZones(label), marks = api.readLabelSurface(label).document.elements.filter(e => !e.hidden && (e.type === 'text' || e.svgPrecision?.owner === 'careText')); assert(marks.length, name);
  for (const e of marks) for (const zone of zones) if (zone.width >= label.widthMm - .01) assert(e.y - e.height / 2 >= zone.y + zone.height - .01 || e.y + e.height / 2 <= zone.y + .01, `${name}: "${e.content}" sits on the fold`); };
for (const design of ['care-plain', 'care-header', 'care-tipped', 'care-stripe']) for (const fold of ['centre', 'loop', 'manhattan']) for (const [heightMm, foldMm] of [[100, 5], [100, 15], [60, 8]]) {
  const name = `${design} ${fold} ${heightMm}/${foldMm}`, blank = api.normalizeLabel({ ...api.createGarmentLabel('care'), fold, heightMm, foldMm });
  offFolds(api.applyLabelDesign(blank, design), name); offFolds(api.reconcileLabelSurface(api.normalizeLabel({ ...api.applyLabelDesign(blank, design), ...filled })), `${name} filled later`);
  const { clearOfFolds, ...older } = api.normalizeLabel({ ...blank, ...filled }); offFolds(api.applyLabelDesign(api.saveLabelSurface(older, api.readLabelSurface(older)), design), `${name} older label`);
}
{ const { clearOfFolds, ...older } = api.normalizeLabel({ ...api.createGarmentLabel('care'), ...filled }), line = label => api.readLabelSurface(label).document.elements.find(e => /Cotton/.test(e.content)).y; assert(line(older) > 93, 'an untouched older label keeps its spacing'); assert(line({ ...older, clearOfFolds }) < 93, 'a new label is spaced above the fold'); }

// A care label keeps one brand name, clear of the header edge, however long the name is, and still takes new care symbols.
for (const design of ['care-plain', 'care-header', 'care-tipped', 'care-stripe']) {
  let care = api.applyLabelDesign(api.createGarmentLabel('care'), design); const names = label => api.readLabelSurface(label).document.elements.filter(e => e.type === 'text' && /YOUR|BRAND|NORTH|DOCK|SUPPLY/.test(e.content));
  assert.equal(names(care).length, 1, `${design}: one name`); care = api.writeLabelWords(care, 'brand', 'NORTH DOCK SUPPLY AND SONS'); assert.deepEqual(names(care).map(e => e.content), ['NORTH DOCK SUPPLY AND SONS'], `${design}: long name`);
  const name = names(care)[0], areas = api.surfaceAreas(api.readLabelSurface(care)); for (const area of areas) assert(name.y + name.height / 2 <= area.y - area.height / 2 + .01 || name.y - name.height / 2 >= area.y + area.height / 2 - .01 || name.y + name.height / 2 <= area.y + area.height / 2 + .01, `${design}: name crosses an edge`);
  const before = api.readLabelSurface(care).document.elements.length; care = api.reconcileLabelSurface(api.normalizeLabel({ ...care, care: { ...care.care, washing: Object.keys(api.CARE_OPTIONS.washing).find(Boolean) } })); assert(api.readLabelSurface(care).document.elements.length > before, `${design}: symbol added`);
}
let box = api.applyPackDesign(api.createPackagingDesign(api.PACKAGING_TEMPLATES.find(t => t.category === 'box' && t.panels.length > 4).id), 'pack-split', 'NORTH SEA');
const panels = api.packagingTemplate(box.templateId).panels; box = api.copyPackPanel(box, 'top', panels); const top = api.readPackagingSurfaces(box).top, side = api.readPackagingSurfaces(box)[panels.find(p => p !== 'top')];
assert.equal(side.document.elements.length, top.document.elements.length); assert.notEqual(side.document.elements[0].id, top.document.elements[0].id);
const recoloured = api.recolourPack(box, box.exterior, '#0a5c36'); assert.equal(recoloured.exterior, '#0a5c36'); for (const palette of api.SURFACE_PALETTES) clean(api.paintPack(box, palette));
clean(api.layoutPack(box, 'stripes', ['top'], '#171717'));
console.log('Surface areas, designs and colours: all good');
