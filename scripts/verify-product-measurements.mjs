/* Every uploaded or AI-made product must be measured as what it is: a hat like a hat, never like a T-shirt. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
const out = 'node_modules/.cache/product-measurements.mjs';
await build({ stdin: { contents: "export * from './src/app/data/productMeasurements';export * from './src/app/data/garmentRegressionFixtures';export { readSizeChart, splitTable, applySizeChart } from './src/app/lib/measurementImport';export * from './src/app/lib/measurementLabels';export {MEASUREMENT_HOW_TO} from './src/app/lib/measurementHowTo';export {getMeasurementTolerance} from './src/app/lib/measurementTolerances';export {matchMeasurement} from './src/app/lib/measurementImport';export {unpackGarmentDrawings} from './src/app/lib/projectDocument';export {buildOrderSnapshot} from './src/app/lib/orderSnapshot';", resolveDir: '.', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: out, loader: { '.png': 'text', '.svg': 'text', '.jpg': 'text', '.webp': 'text', '.css': 'empty' }, logLevel: 'error', define: { 'import.meta.env': '{}', 'import.meta.glob': '__glob' }, banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const __glob=()=>({});" } });
const lib = await import('../' + out);
const { readSizeChart, splitTable, productProfile, productMeasurementPresets, productWidthCm, createGarmentRegressionFixture, measurementLabelsForPresets, labelName, MEASUREMENT_HOW_TO, getMeasurementTolerance, matchMeasurement, buildOrderSnapshot, unpackGarmentDrawings } = lib;
let checks = 0; const ok = (value, message) => { checks++; assert.ok(value, message); };
const show = process.argv.includes('--show');
const box = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
const part = (id, semanticType, outline, view = 'front', extra = {}) => ({ id, view, semanticType, structuralRole: semanticType, name: id, userFacingName: id, outline, ...extra });
const product = (garmentType, parts) => ({ accepted: true, manifest: { garmentType, construction: '' }, parts });

const TEE_ONLY = ['chestWidth', 'neckOpening', 'neckDrop', 'shoulderWidth', 'armhole', 'sleeveLength', 'sleeveOpening', 'halfLength', 'bottomWidth'];
function examine(name, garment, { needs, bans = [], kind }) {
  const profile = productProfile(garment), presets = productMeasurementPresets(garment, 'regular'), ids = Object.keys(presets);
  if (show) console.log(name.padEnd(24), profile.kind.padEnd(9), ids.map(id => `${id} ${presets[id].m}`).join(' · '), '| front', profile.guides.front.map(g => g.id).join(','), '| ratio', profile.widthRatio.toFixed(2));
  ok(profile.kind === kind, `${name} is a ${kind}, read as ${profile.kind}`);
  for (const id of needs) ok(ids.includes(id), `${name} needs ${id}: ${ids}`);
  for (const id of bans) ok(!ids.includes(id), `${name} must not have ${id}`);
  for (const id of ids) {
    const values = Object.values(presets[id]).map(Number);
    ok(values.length === 6 && values.every(value => value > 0 && value < 400), `${name} ${id} has real numbers: ${values}`);
    ok(values.every((value, index) => !index || value >= values[index - 1]), `${name} ${id} never shrinks in bigger sizes`);
    if (profile.oneSize) ok(new Set(values).size === 1, `${name} ${id} is one size`);
    ok(MEASUREMENT_HOW_TO[id], `${id} says how to measure it`);
    ok(getMeasurementTolerance(undefined, id, 'm').status === 'Recommended', `${id} has a tolerance`);
  }
  for (const label of measurementLabelsForPresets(presets)) ok(!/[a-z][A-Z]/.test(labelName(label.label)), `${label.id} has a readable name`);
  for (const side of ['front', 'back']) for (const guide of profile.guides[side]) {
    ok(ids.includes(guide.id), `${name} guide ${guide.id} has a row`);
    ok([guide.x1, guide.y1, guide.x2, guide.y2].every(value => value >= -1 && value <= 1001), `${name} ${guide.id} stays on the drawing`);
  }
  ok(presets[profile.widthId], `${name} width row exists`); ok(presets[profile.lengthId], `${name} length row exists`);
  ok(productWidthCm({ importedGarment: garment }) > 0, `${name} knows its width`);
  return { profile, presets };
}

const beanie = (height, cuff) => product('beanie', [part('Crown', 'body', box(.3, .1, .7, .1 + height)), ...(cuff ? [part('Ribbed cuff', 'hem', box(.29, .1 + height - cuff, .71, .1 + height + .01))] : [])]);
const short = examine('short beanie', beanie(.4, .12), { kind: 'beanie', needs: ['openingWidth', 'hatHeight', 'cuffHeight'], bans: TEE_ONLY });
const long = examine('long beanie', beanie(.7, .12), { kind: 'beanie', needs: ['openingWidth', 'hatHeight', 'cuffHeight'], bans: TEE_ONLY });
ok(Number(long.presets.hatHeight.m) > Number(short.presets.hatHeight.m) + 10, 'a longer beanie reads longer');
examine('beanie without a cuff', beanie(.5, 0), { kind: 'beanie', needs: ['openingWidth', 'hatHeight'], bans: [...TEE_ONLY, 'cuffHeight'] });
// Knit lines split a real hat: the saved outline is one rib, the path holds all of them.
const ribs = Array.from({ length: 8 }, (_, i) => `M${614 + i * 102},205 L${614 + i * 102 + 98},205 L${614 + i * 102 + 98},1000 L${614 + i * 102},1000 Z`).join(' ');
const split = examine('ribbed beanie', product('beanie', [part('Crown', 'body', box(.45, .1, .5, .488), 'front', { bounds: [.3, .1, .7, .488], svg: `<svg viewBox="0 0 2048 2048"><path d="${ribs}"/></svg>` }), part('Folded ribbed brim cuff', 'cuff', box(.29, .49, .33, .54), 'front', { bounds: [.29, .49, .71, .6], svg: `<svg viewBox="0 0 2048 2048"><path d="${[1004, 1120].flatMap(top => Array.from({ length: 8 }, (_, i) => `M${594 + i * 107.5},${top} L${594 + i * 107.5 + 104},${top} L${594 + i * 107.5 + 104},${top + 108} L${594 + i * 107.5},${top + 108} Z`)).join(' ')}"/></svg>` })]), { kind: 'beanie', needs: ['openingWidth', 'hatHeight', 'cuffHeight'], bans: [...TEE_ONLY, 'brimWidth', 'brimLength'] });
ok(split.profile.guides.front.find(guide => guide.id === 'openingWidth').x2 - split.profile.guides.front.find(guide => guide.id === 'openingWidth').x1 > 380, 'the opening runs across the whole hat, not one rib');
examine('trucker cap', product('trucker cap', [part('Crown', 'body', box(.3, .2, .7, .5)), part('Brim', 'panel', box(.28, .5, .72, .6))]), { kind: 'cap', needs: ['crownWidth', 'crownHeight', 'brimLength', 'headCircumference'], bans: TEE_ONLY });
examine('bucket hat', product('bucket hat', [part('Crown', 'body', box(.35, .2, .65, .4)), part('Brim', 'panel', box(.2, .4, .8, .55))]), { kind: 'hat', needs: ['crownWidth', 'brimLength'], bans: TEE_ONLY });
examine('tote bag', product('tote bag', [part('Body', 'body', box(.25, .4, .75, .95)), part('Handle', 'panel', box(.4, .05, .6, .4))]), { kind: 'bag', needs: ['bagWidth', 'bagHeight', 'handleDrop'], bans: [...TEE_ONLY, 'bagDepth'] });
examine('backpack', product('backpack', [part('Body', 'body', box(.25, .2, .75, .95))]), { kind: 'bag', needs: ['bagWidth', 'bagHeight', 'bagDepth'], bans: TEE_ONLY });
examine('scarf', product('scarf', [part('Body', 'body', box(.42, .05, .58, .95))]), { kind: 'flat', needs: ['itemWidth', 'itemLength'], bans: TEE_ONLY });
examine('socks', product('socks', [part('Left sock', 'body', box(.1, .1, .4, .9)), part('Right sock', 'body', box(.6, .1, .9, .9))]), { kind: 'socks', needs: ['sockHeight', 'footLength'], bans: TEE_ONLY });
examine('something new', product('lampshade', [part('Body', 'body', box(.2, .2, .8, .8))]), { kind: 'item', needs: ['itemWidth', 'itemLength'], bans: TEE_ONLY });
for (const [type, kind] of [['trucker jacket', 'top'], ['cap sleeve tee', 'top'], ['cape', 'top'], ['track pants', 'trousers'], ['sweatshirt', 'top'], ['shirt dress', 'dress'], ['dress shirt', 'top'], ['mini skirt', 'skirt'], ['pom pom hat', 'beanie'], ['baseball cap', 'cap'], ['hooded jumpsuit', 'jumpsuit'], ['crossbody bag', 'bag']])
  ok(productProfile(product(type, [part('Body', 'body', box(.3, .1, .7, .8))])).kind === kind, `${type} is a ${kind}, not a ${productProfile(product(type, [part('Body', 'body', box(.3, .1, .7, .8))])).kind}`);

const shapes = { tee: ['top', ['chestWidth', 'halfLength', 'sleeveLength', 'neckOpening'], ['hoodHeight', 'inseam']], hoodie: ['top', ['chestWidth', 'hoodHeight', 'sleeveLength'], ['neckDrop']], jacket: ['top', ['chestWidth', 'halfLength', 'sleeveLength'], ['inseam']],
  shorts: ['trousers', ['waist', 'hip', 'inseam', 'legOpening', 'thigh'], [...TEE_ONLY, 'knee']], trousers: ['trousers', ['waist', 'hip', 'inseam', 'outseam', 'legOpening', 'frontRise'], TEE_ONLY], jeans: ['trousers', ['waist', 'hip', 'inseam'], TEE_ONLY],
  skirt: ['skirt', ['waist', 'skirtLength', 'hemWidth'], TEE_ONLY], dress: ['dress', ['chestWidth', 'waist', 'dressLength', 'hemWidth'], ['halfLength', 'inseam']] };
for (const [type, [kind, needs, bans]] of Object.entries(shapes)) examine(type, createGarmentRegressionFixture(type, true), { kind, needs, bans });
const tee = createGarmentRegressionFixture('tee', true), regular = productMeasurementPresets(tee, 'regular');
ok(Number(productMeasurementPresets(tee, 'oversized').chestWidth.m) > Number(regular.chestWidth.m), 'an oversized upload is wider');
ok(Number(regular.chestWidth.xl) > Number(regular.chestWidth.m), 'clothes grow with size');

// Changing only colours must not measure the drawing again, and a hand-entered width rescales what sits on it.
const hat = beanie(.5, .1); ok(productProfile({ ...hat }) === productProfile(hat), 'the same shape is measured once');
ok(Math.abs(productWidthCm({ importedGarment: hat, measurements: { openingWidth: { m: '42' } } }) / productWidthCm({ importedGarment: hat }) - 2) < .01, 'an edited opening rescales the product');
const names = Object.keys(productMeasurementPresets(hat));
for (const [text, id] of [['Cuff height', 'cuffHeight'], ['Hat opening', 'openingWidth'], ['Total height', 'hatHeight'], ['Length', 'hatHeight']]) ok(matchMeasurement(text, names) === id, `"${text}" lands on ${id}, not ${matchMeasurement(text, names)}`);

// A hat's chart has one column of numbers, with or without a size name, unit or tolerance beside it.
const hatPresets = productMeasurementPresets(hat), hatIds = Object.keys(hatPresets);
for (const text of ['Measurement\tOne size\nTotal height\t29.5\nCuff height\t7', 'No\tPoint of measure\tcm\tTol +/-\n1\tTotal height\t29.5\t1\n2\tCuff height\t7\t0.5', 'Total height, 29.5cm\nCuff height, 7cm']) {
  const chart = readSizeChart(splitTable(text), hatIds, {}, hatPresets), height = chart.rows.find(row => /height/i.test(row.name) && !/cuff/i.test(row.name)), cuff = chart.rows.find(row => /cuff/i.test(row.name));
  ok(chart.rows.length === 2 && chart.unit === 'cm' && height?.values.m === 29.5 && height.match === 'hatHeight' && cuff?.match === 'cuffHeight', 'one-size chart reads: ' + JSON.stringify(chart));
}
ok(readSizeChart(splitTable('Measurement\tXXXL\nChest\t70'), ['chestWidth']).rows.length === 0, 'a size Ceriga does not make is not taken as another size');
ok(readSizeChart(splitTable('Measurement\tSample\nChest\t55'), ['chestWidth'], {}, {}, 'l').rows[0]?.values.l === 55, 'a single sample column fills the base size');
// The fabric page shows a name, weight and blend from the start: the factory must get the same ones.
const clothOrder = async extra => (await buildOrderSnapshot({ productId: 'sh-001', fit: 'regular', colors: [], labels: [], packaging: [], prints: [], extraDetails: {}, neckType: 'crew', sleeveType: 'set-in', sleeveLength: 'short', measurementUnit: 'cm', importedGarment: hat, measurements: {}, fabricAssignments: { garmentDefault: 'yarn-rib-2x2', unlinkedGroups: [], assignments: {} }, ...extra }, null)).specifications;
const untouched = await clothOrder({}); ok(untouched.fabricType === 'yarn-rib-2x2' && untouched.gsm === 360 && untouched.materialSpecs.composition === '100% acrylic', 'an untouched fabric still reaches the factory');
const chosen = await clothOrder({ fabricType: 'My own wool', gsm: '500' }); ok(chosen.fabricType === 'My own wool' && chosen.gsm === 500 && !chosen.materialSpecs, 'a chosen fabric is sent as chosen');
const order = (await buildOrderSnapshot({ productId: 'sh-001', fit: 'regular', colors: [], labels: [], packaging: [], prints: [], extraDetails: {}, neckType: 'crew', sleeveType: 'set-in', sleeveLength: 'short', measurementUnit: 'cm', importedGarment: hat, measurements: { hatHeight: { m: '30' }, halfLength: { m: '50' } } }, undefined, undefined, productMeasurementPresets(hat))).specifications;
ok(order.measurements.hatHeight.m === '30' && Object.keys(order.measurements.hatHeight).join() === 'm', 'the order carries one size with the edited height');
ok(!order.measurements.halfLength && !order.neckType && !order.sleeveType && !order.sleeveLength && !order.fit, 'nothing from a T-shirt reaches the factory');
ok(order.measurementLabels.cuffHeight === 'Cuff height' && order.garmentType === 'beanie', 'the factory reads plain names');

const design = (await buildOrderSnapshot({ productId: 'sh-001', designMode: true, fit: 'regular', colors: [], labels: [], packaging: [], prints: [], extraDetails: {}, importedGarment: hat, measurements: { hatHeight: { m: '30' } } })).specifications;
ok(Number(design.measurements.openingWidth.m) === 21 && /Set by the customer: Finished height\. The others are starting sizes/.test(design.measurementStatus), 'an uploaded design sends its sizes and says which were chosen');

// Real uploads kept on this computer, when they are here.
for (const file of ['zip-hat', 'zip-k', 'zip-m', 'zip-n', 'zip-w', 'zip-j1', 'zip-j2', 'zip-j3', 'zip-j4']) {
  const path = `.claude/harness/${file}.json`; if (!existsSync(path)) continue;
  const find = value => value && typeof value === 'object' ? value.importedGarment?.parts ? value.importedGarment : Object.values(value).map(find).find(Boolean) : undefined, garment = find(await unpackGarmentDrawings(JSON.parse(readFileSync(path, 'utf8'))));
  if (!garment) continue;
  const head = /beanie/.test(garment.manifest.garmentType);
  examine(file, garment, head ? { kind: 'beanie', needs: ['openingWidth', 'hatHeight'], bans: TEE_ONLY } : { kind: 'top', needs: ['chestWidth', 'halfLength'], bans: ['inseam'] });
}
console.log(`${checks} product measurement checks passed.`);
