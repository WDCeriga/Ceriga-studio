// Every product starts on a fabric it is really made of, and a fabric the customer picked is never replaced.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

mkdirSync('node_modules/.cache', { recursive: true });
const outfile = resolve('node_modules/.cache/verify-product-fabrics.mjs');
await build({ stdin: { contents: "export * from './src/app/data/productFabrics';export { FABRIC_LIBRARY } from './src/app/data/fabricLibrary';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'error' });
const { accessoryFabric, fabricForGarmentType, fitFabricsToProduct, namedYarn, recommendedFabrics, startingFabric, FABRIC_LIBRARY } = await import(pathToFileURL(outfile).href);
const library = new Map(FABRIC_LIBRARY.map(fabric => [fabric.id, fabric]));

const body = (type, material) => accessoryFabric(type, material)?.body;
for (const [type, material, want] of [
  ['beanie', 'Fine-gauge brown knit with a contrasting ribbed band', 'yarn-plain'], ['beanie', undefined, 'yarn-rib-2x2'], ['beanie', 'chunky rib knit', 'yarn-rib-2x2'],
  ['beanie', 'Mottled knit with an open diamond-mesh overlay', 'yarn-rib-2x2'], ['peaked beanie', 'dark green textured knit', 'yarn-rib-2x2'], ['beanie', 'polar fleece', 'polar-fleece'], ['beanie', 'cotton jersey', 'single-jersey'],
  ['knit_hat', undefined, 'yarn-rib-2x2'], ['scarf', 'wool knit', 'yarn-rib-2x2'], ['socks', undefined, 'yarn-plain'], ['cardigan', undefined, 'yarn-plain'],
  ['trucker cap', 'cotton front, mesh back', 'cotton-twill'], ['baseball-cap', 'washed denim', 'denim-twill'], ['bucket hat', undefined, 'cotton-twill'], ['tote bag', undefined, 'canvas'], ['backpack', 'black nylon', 'nylon-taslan'],
  ['t-shirt', 'knit jersey', undefined], ['cap sleeve top', undefined, undefined], ['hoodie', 'fleece', undefined], ['sweatshirt', 'smooth knit', undefined], ['jacket', 'shell', undefined],
]) assert.equal(body(type, material), want, `${type}: ${material}`);
assert.equal(fabricForGarmentType('puffer jacket').body, 'nylon-taslan'); assert.equal(fabricForGarmentType('trucker jacket').body, 'denim-twill'); assert.equal(fabricForGarmentType('hoodie').body, 'french-terry');

// The reported fault: a hat's cuff or body specified as cotton with elastane.
for (const type of ['beanie', 'scarf', 'gloves', 'sweater']) for (const id of Object.values(accessoryFabric(type))) assert(!/elastane/.test(library.get(id).composition), `${type} on ${id}`);
for (const id of ['beanie', 'cap', 'tote bag'].flatMap(recommendedFabrics)) assert(library.has(id), id);
assert.equal(recommendedFabrics('t-shirt'), undefined);
for (const type of ['hoodie', 'jacket', 'jeans', 'trousers']) for (const id of recommendedFabrics(type)) assert(library.has(id), id);
// Clothes too: what the picture was described as, or else what such a garment is made of.
for (const [type, material, want] of [
  ['jacket', 'Wool-like melton body and sleeves with striped rib-knit trim', 'wool-melton'], ['jacket', 'smooth shell fabric, fiber unspecified', 'nylon-taslan'], ['jacket', 'unknown', 'cotton-twill'],
  ['hoodie', 'black sweatshirt knit with matching knit bands', 'loopback-jersey'], ['hoodie', 'heavyweight fleece', 'heavyweight-fleece'], ['hoodie', undefined, 'french-terry'], ['leather jacket', 'unknown', 'faux-leather'],
  ['varsity jacket', undefined, 'wool-melton'], ['trousers', 'fine-wale corduroy', 'corduroy-fine'], ['jeans', undefined, 'denim-twill'], ['shorts', 'ripstop', 'ripstop-nylon'], ['short sleeve top', undefined, undefined], ['sweatshorts', undefined, 'french-terry'],
  ['shirt', 'linen', 'linen'], ['dress shirt', undefined, 'poplin'], ['skirt', 'satin', 'satin'], ['swimsuit', undefined, 'stretch-jersey'], ['leggings', undefined, 'stretch-jersey'], ['polo shirt', undefined, 'pique'], ['football jersey', undefined, 'football-mesh'],
  ['t-shirt', 'knit jersey', 'single-jersey'], ['t-shirt', undefined, 'single-jersey'], ['tank top', 'unknown', undefined], ['blanket', undefined, 'polar-fleece'], ['beanie', undefined, 'yarn-rib-2x2'], ['jacket', 'cotton twill with satin lining', 'cotton-twill'],
]) assert.equal(startingFabric(type, material)?.body, want, `${type}: ${material}`);
const jacket = garment => fitFabricsToProduct({ importedGarment: { manifest: { garmentType: 'jacket', material: 'smooth shell fabric' } }, ...garment });
assert.equal(jacket({}).garmentDefault, 'nylon-taslan'); assert.equal(jacket({ fabricAssignments: { garmentDefault: 'cotton-twill', unlinkedGroups: [], assignments: {} } }).garmentDefault, 'cotton-twill', 'an earlier choice stays'); assert.equal(jacket({ gsm: '200' }).garmentDefault, undefined, 'a picked fabric stays');
for (const fabric of FABRIC_LIBRARY) if (fabric.textureOf) assert(library.has(fabric.textureOf) && !library.get(fabric.textureOf).textureOf, fabric.id);
assert.equal(library.size, FABRIC_LIBRARY.length);

const hat = (extra = {}, garment = {}) => ({ importedGarment: { manifest: { garmentType: 'beanie', material: 'knit' }, ribParts: ['cuff'], ...garment }, fabricAssignments: { garmentDefault: 'single-jersey', unlinkedGroups: [], assignments: { cuff: 'rib-2x2', crown: 'waffle' }, categoryDefaults: { cuffs: 'rib-1x1' } }, ...extra });
const saved = hat(), before = JSON.stringify(saved), fitted = fitFabricsToProduct(saved);
assert.equal(JSON.stringify(saved), before, 'input untouched');
assert.deepEqual([fitted.garmentDefault, fitted.assignments, fitted.categoryDefaults], ['yarn-plain', { cuff: 'yarn-rib-2x2', crown: 'waffle' }, { cuffs: 'yarn-rib-1x1' }]);
assert.equal(fitFabricsToProduct({ ...saved, fabricAssignments: fitted }), fitted, 'runs once');
const later = { ...fitted, garmentDefault: 'single-jersey' };
assert.equal(fitFabricsToProduct({ ...saved, fabricAssignments: later }), later, 'a later choice stays');
for (const extra of [{ gsm: '180' }, { fabricType: 'Single jersey' }, { materialSpecs: { composition: '100% cotton' } }]) assert.equal(fitFabricsToProduct(hat(extra)).garmentDefault, 'single-jersey', 'a picked fabric stays');
const tee = hat({}, { manifest: { garmentType: 'tshirt', material: 'jersey knit' } }); assert.equal(fitFabricsToProduct(tee), tee.fabricAssignments);
assert.equal(fitFabricsToProduct({ fabricAssignments: undefined }), undefined);
assert.equal(namedYarn('beanie', 'merino wool knit'), 'Merino yarn, exact blend to confirm'); assert.equal(namedYarn('beanie', 'knit'), undefined); assert.equal(namedYarn('tshirt', 'cotton'), undefined);
console.log('Product fabric checks passed.');
