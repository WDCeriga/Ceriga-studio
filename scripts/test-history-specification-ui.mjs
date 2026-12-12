import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';
const file = 'src/app/components/manufacturer/HistorySpecification.tsx', module = { exports: {} };
const imports = {
  '../../i18n/i18n': localeMocks['../../i18n/i18n'],
  '../../data/builderSteps': { fitOptions: [{ id: 'relaxed', name: 'Relaxed' }] },
  '../../lib/techPackLabels': { FABRIC_OPTIONS_FALLBACK: [{ id: 'french-terry', name: 'French terry' }] },
  '../../lib/factoryOrderHistory': { specificationFields: [['fabric', 'Fabric'], ['fit', 'Fit'], ['gsm', 'GSM'], ['colourways', 'Colourways'], ['measurements', 'Measurements'], ['decoration', 'Printing / embroidery'], ['quantityPlan', 'Size quantities']] },
};
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await fs.readFile(file, 'utf8'), file, { format: 'cjs' })).code)(React, name => imports[name], module, module.exports);
const specification = { fabric: 'french-terry', fit: 'relaxed', gsm: 236, colourways: [{ hex: '#10B981', pantone: '3268C' }], measurements: {}, decoration: [{ type: 'image', width: 130, height: 130, method: 'DTG', rotation: 0 }], quantityPlan: { mode: 'custom_clothing', sample: { id: 'private-sample-id', kind: 'sample', bySize: { xs: 0, m: 1 }, targetTotal: 1 }, bulkRuns: [{ id: 'private-bulk-id', kind: 'bulk', bySize: { xs: 4, s: 7, m: 11, l: 11, xl: 9, xxl: 8 }, targetTotal: 50 }] } };
const before = JSON.stringify(specification);
const html = renderToStaticMarkup(React.createElement(module.exports.HistorySpecification, { specification }));
assert.match(html, /French terry/); assert.match(html, /Relaxed/); assert.match(html, /history-colour-swatch/);
assert.equal((html.match(/<table>/g) ?? []).length, 2);
assert.match(html, /50 units/); assert.match(html, /1 unit/); assert.match(html, />0<\/td>/); assert.match(html, /DTG/); assert.match(html, /Width/);
assert.doesNotMatch(html, /private-sample-id|private-bulk-id|custom_clothing|bySize|targetTotal|type · image|mode ·/);
assert.match(html, /design|canvas|units/i); assert.equal(JSON.stringify(specification), before);
const incomplete = renderToStaticMarkup(React.createElement(module.exports.HistorySpecificationValue, { field: 'quantityPlan', value: { bulkRuns: [{ kind: 'bulk', targetTotal: 25 }] } }));
assert.match(incomplete, /25 units/); assert.doesNotMatch(incomplete, />0 units</);
const unsafe = renderToStaticMarkup(React.createElement(module.exports.HistorySpecificationValue, { value: { notes: '<script>alert(1)</script>' } }));
assert.doesNotMatch(unsafe, /<script>/); assert.match(unsafe, /&lt;script&gt;/);
const custom = renderToStaticMarkup(React.createElement(module.exports.HistorySpecificationValue, { field: 'quantityPlan', value: { bulkRuns: [{ kind: 'bulk', bySize: { '3XL': 2, '42': 4 } }] } }));
assert.match(custom, /3XL/); assert.match(custom, /42/); assert.match(custom, /6 units/);
assert.doesNotMatch(await fs.readFile('src/app/components/manufacturer/FactoryOrderHistoryPanel.tsx', 'utf8'), /displaySpecification/);
console.log('PASS readable immutable history snapshots, separate sample/bulk size tables, zero values, custom sizes, unknown sizing, colour swatches, nested artwork and safe text rendering.');
