import assert from 'node:assert/strict';
import { detectConstructionTypes, importedConstructionTypes } from '../../src/app/data/importedConstructionTypes';
import type { ImportedGarment } from '../../src/app/data/importedGarment';

const garment = (construction: string, roles: string[], extra: Record<string, unknown> = {}) => ({
  manifest: { garmentType: 'top', construction, ...extra },
  parts: roles.map((semanticType, index) => ({ id: `p${index}`, name: semanticType, semanticType })),
}) as unknown as ImportedGarment;

const jacket = garment('Short, wide body with a lined hood, high front neck and overlapping throat tab. Long set-in sleeves taper to tab-adjusted cuffs. The hem gathers at either side.', ['hood', 'collar', 'sleeve', 'cuff', 'body'], { garmentType: 'jacket' });
assert.deepEqual(detectConstructionTypes(jacket), { neck: 'Hood with stand collar', sleeve: 'Set-in', sleeveLength: 'Long', hem: 'Gathered', cuff: 'Tab adjusted' });

const tee = garment('Ribbed crew neck, short raglan sleeves and a straight hem.', ['neckband', 'sleeve', 'body']);
assert.deepEqual(detectConstructionTypes(tee), { neck: 'Crew neck', sleeve: 'Raglan', sleeveLength: 'Short', hem: 'Straight', cuff: 'Plain hem' });

const tank = garment('Sleeveless tank with a scoop neck.', ['body']);
assert.equal(detectConstructionTypes(tank).sleeve, 'Sleeveless');
assert.equal(detectConstructionTypes(tank).cuff, 'None');

// What the person picks wins over the guess, field by field.
const edited = { ...jacket, constructionTypes: { neck: 'Funnel neck' } } as ImportedGarment;
assert.equal(importedConstructionTypes(edited).neck, 'Funnel neck');
assert.equal(importedConstructionTypes(edited).cuff, 'Tab adjusted');
console.log('PASS imported construction types: guessed from the upload, editable per field');
