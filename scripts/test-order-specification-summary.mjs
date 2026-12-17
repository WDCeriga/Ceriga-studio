// The tech pack card: real Studio designs must read as plain facts, never as editor data.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { detailedStudio, plainStudio } from './support/studioSpecifications.mjs';
import { fixtures } from './support/ordersPreview.mjs';

const server = await createServer({ cacheDir: 'node_modules/.vite-orders-tests', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', plugins: [fixtures({ board: true })] });
try {
  const load = path => server.ssrLoadModule(path);
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { designSummary } = await load('/src/app/lib/designSummary.ts');
  const { specSummary } = await load('/src/app/lib/orderPage.ts');
  const { SpecificationDetails } = await load('/src/app/components/manufacturer/order/SpecificationDetails.tsx');
  const { displayLanguage, prepareLanguage } = await load('/src/app/i18n/i18n.ts').catch(() => load('/src/app/i18n/i18n.tsx'));
  globalThis.document ??= { documentElement: {} };
  globalThis.window ??= { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
  const sections = ['materials', 'measurements', 'artwork'];
  const show = (specs, section) => renderToStaticMarkup(createElement(SpecificationDetails, { specs, section }));
  const words = html => html.replace(/style="[^"]*"/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

  const plain = designSummary(plainStudio);
  assert.deepEqual(plain.parts.map(part => [part.id, part.colour.hex, part.fabric]), [['base', '#242B32', 'French Terry'], ['hood', '#9B9B91', 'French Terry'], ['sleeves', '#E9E2D5', 'French Terry'], ['cuffs', '#242B32', 'Rib 1×1'], ['bodyHem', '#242B32', 'Rib 1×1']], 'matching sides share a line; a drawn garment\'s cuffs take the cuff fabric');
  assert.deepEqual(plain.artwork, [{ kind: 'image', title: '', side: 'front', details: ['DTG', '834 × 1198 px'], colours: [] }]);
  assert.deepEqual([plain.fabric, plain.methods, plain.construction, plain.other], [['French Terry'], ['DTG'], [], []]);
  const summary = specSummary(plainStudio, value => value);
  assert.deepEqual([summary.fabric, summary.decoration], [['French Terry'], ['DTG']], 'the request summary fills in from the design');

  const full = designSummary(detailedStudio), construction = Object.fromEntries(full.construction.map(row => [row.label, row.value]));
  assert.deepEqual(full.parts.map(part => part.id), ['base', 'hood', 'sleeveLeft', 'sleeveRight', 'cuffs', 'bodyHem'], 'sides that differ stay apart'); assert.equal(full.parts[1].colour.name, 'Cloud');
  for (const [key, value] of Object.entries({ hood: 'Oversized', hoodLining: 'Double layer', hoodOpening: 'Stitched edge', shoulder: 'Drop shoulder', sleeves: 'Flared', bodyCrop: '8.6%', part_bodyHem: 'Distressed · 2.5 cm', part_cuffs: 'Distressed · 2.5 cm', stitch_armhole: 'Flatlock', wash: 'Vintage wash' })) assert.equal(construction[key], value, key);

  for (const specs of [plainStudio, detailedStudio]) for (const section of sections) {
    const said = words(show(specs, section));
    assert.doesNotMatch(said, /builder|ceriga-image|rgba|layout|opacity|shadow|rotation|11111111|0123456789|1797335860641|14px|studio-hoodie|\[object|undefined|NaN|true|false|"key"/i, section + ' shows no editor data'); assert.ok(said.length < 1800, section + ' stays short');
  }
  let html = show(detailedStudio, 'materials');
  for (const text of ['Piqué', '220 gsm', '100% cotton', 'Cloud', 'Left sleeve', 'Kangaroo pocket 1', '“cold”', 'Leather', 'Pre-shrunk, please.', 'Dye lot', 'Keep one lot']) assert.ok(html.includes(text), text);
  html = show(detailedStudio, 'artwork');
  for (const text of ['“TEAM NAME”', 'Back', 'DTG', 'Graduate', '#FFFFFF', 'Neck Labels', 'Woven', '50 × 25 mm', 'End fold', 'Inside back neck', 'Use a soft backing.']) assert.ok(html.includes(text), text);
  html = show(detailedStudio, 'measurements');
  assert.match(html, /Chest width/i); assert.match(html, /<td>49<\/td><td>52<\/td>/); assert.match(html, /<th scope="col">XS<\/th><th scope="col">S<\/th><th scope="col">M<\/th>/); assert.doesNotMatch(html, /Hood depth/i, 'a measurement without any value is left out');

  // Older short records and empty ones.
  const old = { fit: 'relaxed', fabricType: 'french-terry', gsm: '236', colorName: 'Pantone 3268C', color: '#10B981', neckTrimColor: '#FFFFFF', cuffType: 'ribbed', pocketType: 'none', decoration: [{ printMethod: 'Embroidery', placement: 'Chest', hidden: false }, { printMethod: 'DTF', hidden: true }], labelType: 'woven', packagingType: 'Polybag', garmentAssets: { base: 'hoodie/base/Hoodie-1', hood: 'hoodie/hood/Hoodie-1', zips: '__none__' }, printZone: { width: 407 } };
  html = show(old, 'materials'); for (const text of ['French Terry', '236 gsm', 'Pantone 3268C', '#10B981', '#FFFFFF']) assert.ok(html.includes(text), text); assert.doesNotMatch(html, /__none__|Hoodie-1|407|Pockets|Zips/); assert.match(html, /Hood<\/dt><dd>Hoodie 1/, 'older records keep their chosen pieces');
  assert.equal(designSummary({ builderState: { cuffType: 'raw', partColors: { sleeveHemLeft: '#111111', sleeveHemRight: '#111111' }, fabricAssignments: { garmentDefault: 'pique', categoryDefaults: { cuffs: 'rib-1x1' } } } }).parts.at(-1).fabric, 'Piqué', 'outline garments use the sleeve fabric unless the cuffs are ribbed');
  html = show(old, 'artwork'); assert.match(html, /Embroidery/); assert.match(html, /Polybag/); assert.doesNotMatch(html, /DTF/);
  for (const specs of [{}, { builderState: null, colours: 'x', measurements: [], decoration: [null], extraDetails: null }]) for (const section of sections) assert.match(show(specs, section), /ob-muted/);
  for (const language of ['es', 'fr', 'pt', 'tr', 'zh-CN']) {
    await prepareLanguage(language); await displayLanguage(language);
    for (const section of sections) assert.doesNotMatch(words(show(detailedStudio, section)), /orderPage\.|Armhole stitching|Hood lining|Bottom hem|Placement/, language + ' ' + section);
  }
  console.log('PASS tech pack card: studio designs as plain facts, no editor data, older and empty records, notes and unknown fields kept, every language.');
} finally { await server.close(); }
