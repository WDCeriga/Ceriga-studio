// Uploaded garments are saved with each repeated drawing stored once, and open again exactly as they were.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const code = transformSync(readFileSync(new URL('../src/app/lib/projectDocument.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const { packProjectState, unpackProjectState, migrateProjectState, unpackGarmentDrawings } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const images = new Map();
const store = { has: async id => images.has(id), put: async (id, url) => { images.set(id, url); }, get: async id => images.get(id), keys: async () => [...images.keys()], remove: async () => {} };

const drawing = n => `M${n} 0 ` + Array.from({ length: 9000 }, (_, i) => `L${i * n} ${i}`).join(' ');
const parts = [1, 2, 3].map(n => ({ id: `part-${n}`, path: drawing(n), svg: `<svg>${drawing(n)}</svg>`, bounds: [0, 0, n, 1], seed: null, outline: Array.from({ length: 400 }, (_, i) => [i / 7 * n, i / 3]) }));
const state = { fit: 'regular', importedGarment: { parts, once: drawing(9), image: `data:image/png;base64,${'A'.repeat(20000)}`, manifest: { regions: structuredClone(parts), view: { regions: structuredClone(parts) } } } };
const before = structuredClone(state);

const packed = await packProjectState(state, store);
assert.deepEqual(state, before, 'saving must not change the open design');
const full = JSON.stringify(state).length, saved = JSON.stringify(packed).length;
assert.ok(saved < full * .25, `repeated drawings should be stored once (${saved} of ${full})`);
const stored = JSON.parse(JSON.stringify(packed));
assert.deepEqual(await unpackProjectState(stored, store), state, 'opens exactly as saved');
assert.deepEqual(migrateProjectState(await unpackGarmentDrawings(stored)).importedGarment.parts, parts, 'project cards get their drawings too');
assert.deepEqual(await unpackProjectState(await packProjectState(await unpackProjectState(stored, store), store), store), state, 'saving again loses nothing');
assert.deepEqual(await unpackProjectState({ ...structuredClone(state), stateVersion: 1 }, store), state, 'older saves still open');
const compression = globalThis.CompressionStream; globalThis.CompressionStream = undefined;
assert.deepEqual(await unpackProjectState(await packProjectState(state, store), store), state, 'browsers that cannot compress still save');
globalThis.CompressionStream = compression;
const plain = { fit: 'regular', studioArtwork: [{ path: drawing(1) }, { path: drawing(1) }] };
assert.deepEqual(await unpackProjectState(await packProjectState(plain, store), store), plain, 'other projects are untouched');
console.log(`Garment save size: passed (${full} characters became ${saved}).`);
