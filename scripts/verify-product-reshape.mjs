/* An uploaded or AI-made product is drawn to its own numbers, whatever it is, and the saved drawing is never touched. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const out = 'node_modules/.cache/product-reshape.mjs';
await build({ stdin: { contents: "export * from './src/app/data/productMeasurements';export * from './src/app/data/importedReshape';export { comparisonRatios } from './src/app/lib/measurementGrading';export * from './src/app/data/garmentRegressionFixtures';export * from './src/app/lib/measurementLabels';export {MEASUREMENT_HOW_TO} from './src/app/lib/measurementHowTo';export {getMeasurementTolerance} from './src/app/lib/measurementTolerances';export {matchMeasurement} from './src/app/lib/measurementImport';export {unpackGarmentDrawings} from './src/app/lib/projectDocument';export {buildOrderSnapshot} from './src/app/lib/orderSnapshot';", resolveDir: '.', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: out, loader: { '.png': 'text', '.svg': 'text', '.jpg': 'text', '.webp': 'text', '.css': 'empty' }, logLevel: 'error', define: { 'import.meta.env': '{}', 'import.meta.glob': '__glob' }, banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const __glob=()=>({});" } });
const { productProfile, productMeasurementPresets, createGarmentRegressionFixture, shapedState, shapedGuides, shapedScale, productShaping, comparisonRatios } = await import('../' + out);
let checks = 0; const failed = []; const ok = (value, message) => { checks++; if (!value) failed.push(message); };
const show = process.argv.includes('--show');
const box = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
const drawn = outline => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="translate(0,2048) scale(0.1,-0.1)"><path d="M${outline.map(([x, y]) => `${x * 20480} ${20480 - y * 20480}`).join('L')}Z"/></g></svg>`;
const part = (id, semanticType, outline, view = 'front') => ({ id, view, semanticType, structuralRole: semanticType, structural: true, name: id, userFacingName: id, outline, svg: drawn(outline), bounds: [Math.min(...outline.map(p => p[0])), Math.min(...outline.map(p => p[1])), Math.max(...outline.map(p => p[0])), Math.max(...outline.map(p => p[1]))] });
const product = (garmentType, parts) => ({ accepted: true, manifest: { garmentType, construction: '', view: 'front', regions: [] }, provenance: { garmentVersion: garmentType }, lineArtSvg: '', stitchSvg: '', parts });
const products = {
  'long beanie': product('beanie', [part('Crown', 'body', box(.3, .1, .7, .68)), part('Ribbed cuff', 'hem', box(.29, .68, .71, .81))]),
  'plain beanie': product('beanie', [part('Crown', 'body', box(.3, .1, .7, .6))]),
  cap: product('trucker cap', [part('Crown', 'body', box(.3, .2, .7, .5)), part('Brim', 'panel', box(.28, .5, .72, .6))]),
  'bucket hat': product('bucket hat', [part('Crown', 'body', box(.35, .2, .65, .4)), part('Brim', 'panel', box(.2, .4, .8, .55))]),
  'tote bag': product('tote bag', [part('Body', 'body', box(.25, .4, .75, .95)), part('Handle', 'panel', box(.4, .05, .6, .4))]),
  backpack: product('backpack', [part('Body', 'body', box(.25, .2, .75, .95))]),
  scarf: product('scarf', [part('Body', 'body', box(.42, .05, .58, .95))]),
  socks: product('socks', [part('Left sock', 'body', box(.1, .1, .4, .9)), part('Right sock', 'body', box(.6, .1, .9, .9))]),
  lampshade: product('lampshade', [part('Body', 'body', box(.2, .2, .8, .8))]),
  ...Object.fromEntries(['tee', 'hoodie', 'jacket', 'shorts', 'trousers', 'jeans', 'skirt', 'dress'].map(type => [type, createGarmentRegressionFixture(type, true)])),
};
const size = guide => Math.hypot(guide.x2 - guide.x1, guide.y2 - guide.y1);
for (const [name, garment] of Object.entries(products)) {
  const presets = productMeasurementPresets(garment, 'regular'), before = JSON.stringify(garment), ids = productShaping(garment), base = { importedGarment: garment, fit: 'regular', measurementsShapeGarment: true };
  const state = changes => ({ ...base, measurements: Object.fromEntries(Object.entries(changes).map(([id, ratio]) => [id, { m: String(Number(presets[id].m) * ratio) }])) });
  ok(ids.length >= (name === 'socks' ? 1 : 2), `${name} follows its main numbers: ${ids}`);
  const untouched = state({}); ok(shapedState(untouched) === untouched, `${name} is left alone until a number changes`);
  const same = state(Object.fromEntries(ids.map(id => [id, 1]))); ok(shapedState(same) === same, `${name} at its starting size is the original drawing`);
  const before2 = { ...state({ [ids[0]]: 1.3 }), measurementsShapeGarment: undefined }; ok(shapedState(before2) === before2, `${name} saved before this feature keeps its drawing`);
  for (const id of ids) for (const ratio of [1.2, .85]) {
    const wanted = state({ [id]: ratio }), shaped = shapedState(wanted);
    ok(shaped !== wanted && shaped.importedGarment !== garment, `${name} ${id} moves the drawing`);
    ok(shapedState(wanted).importedGarment === shaped.importedGarment, `${name} ${id} is worked out once`);
    ok(shapedState(shaped).importedGarment === shaped.importedGarment, `${name} ${id} is never applied twice`);
    ok(!/NaN|Infinity|undefined/.test(shaped.importedGarment.parts.map(item => item.svg + JSON.stringify(item.outline) + JSON.stringify(item.bounds)).join()), `${name} ${id} draws real points`);
    for (const view of ['front', 'back']) {
      const from = productProfile(garment).guides[view].find(guide => guide.id === id), to = shapedGuides(wanted, view)?.find(guide => guide.id === id);
      if (!from || size(from) < 15) continue;
      const got = size(to) / size(from) / shapedScale(wanted);
      if (show) console.log(name.padEnd(13), view, id.padEnd(16), ratio, got.toFixed(3));
      ok(Math.abs(got - ratio) < .06, `${name} ${view} ${id} set to ${ratio} is drawn at ${got.toFixed(3)}`);
    }
    const all = shaped.importedGarment.parts.flatMap(item => item.outline); ok(all.every(([x, y]) => x > -.02 && x < 1.02 && y > -.02 && y < 1.02), `${name} ${id} ${ratio} stays on the page`);
  }
  ok(JSON.stringify(garment) === before, `${name} keeps its saved drawing`);
}
// The path and the outline are two records of one shape: they must move together.
const hat = products['long beanie'], tall = shapedState({ importedGarment: hat, measurementsShapeGarment: true, measurements: { hatHeight: { m: String(Number(productMeasurementPresets(hat).hatHeight.m) * 1.1) } } }).importedGarment;
for (const item of tall.parts) { const ys = [...item.svg.matchAll(/[ML]([-\d.]+),([-\d.]+)/g)].map(m => (20480 - Number(m[2])) / 20480), low = Math.max(...ys); ok(Math.abs(low - Math.max(...item.outline.map(p => p[1]))) < .002, `${item.id} path and outline agree`); }
// Comparing sizes starts from the drawing on screen, so an edited size is never stretched twice.
const trousers = productMeasurementPresets(products.trousers), wider = { measurements: { ...trousers, hip: { ...trousers.hip, m: '80', xl: '96' } } };
ok(comparisonRatios(wider, trousers, 'm').width === 1, 'the base size is the drawing itself'); ok(Math.abs(comparisonRatios(wider, trousers, 'xl').width - 1.2) < .001 && comparisonRatios(wider, trousers, 'xl').height > 1, 'trousers compare by hip and length');
assert.deepEqual(failed, []);
console.log(`Product reshaping verified: ${checks} checks.`);
