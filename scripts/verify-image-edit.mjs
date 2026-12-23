// Changing part of a placed picture: the request sent, the versions kept and the AI look tool. No provider is called.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const dir = 'node_modules/.cache/image-looks'; await mkdir(dir, { recursive: true });
const assets = { name: 'assets', setup(b) { b.onResolve({ filter: /\?(url|raw)$|\.(png|jpe?g|webp|svg|ttf|woff2?)$|^figma:/ }, a => ({ path: a.path, namespace: 'asset' })); b.onLoad({ filter: /.*/, namespace: 'asset' }, () => ({ contents: 'export default ""' })); } };
const load = async (entry, name) => { const out = `${dir}/${name}.mjs`; await build({ entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'silent', plugins: [assets], define: { 'import.meta.glob': '__glob', 'import.meta.env': '{}' }, loader: { '.css': 'empty', '.json': 'json' }, banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);const __glob=()=>({});" } }); return import(pathToFileURL(`${process.cwd()}/${out}`)); };
const server = await load('shared/assistant/server.ts', 'server'), tools = await load('shared/assistant/tools.ts', 'tools'), ops = await load('src/app/lib/assistant/artworkOps.ts', 'ops');

const calls = []; let replies = [];
const config = { apiKey: 'test', imageModel: 'test-image', fetchImpl: async (url, init) => { calls.push({ url, form: init.body }); return replies.shift(); } };
const good = () => new Response(JSON.stringify({ data: [{ b64_json: 'AAAA' }] })), bad = status => new Response(JSON.stringify({ error: { message: 'no' } }), { status });
const image = 'data:image/png;base64,iVBORw0K', signal = new AbortController().signal, edit = body => server.editAssistantImage(config, body, signal);
replies = [good()];
assert.deepEqual(await edit({ image, change: 'make the stripe blue', size: '1536x1024', transparent: true }), { image: 'data:image/png;base64,AAAA', transparent: true });
assert.equal(calls.length, 1); assert.match(calls[0].url, /images\/edits$/); assert.equal(calls[0].form.get('size'), '1536x1024'); assert.equal(calls[0].form.get('background'), 'transparent'); assert.equal(calls[0].form.getAll('image[]').length, 1); assert.match(calls[0].form.get('prompt'), /Keep everything else the same[\s\S]*make the stripe blue/);
// A model without clear backgrounds is asked once more, and the app is told the background came back filled.
replies = [bad(400), good()]; assert.equal((await edit({ image, change: 'add 23', transparent: true })).transparent, false); assert.equal(calls.length, 3); assert.equal(calls[2].form.get('background'), null);
// A refused opaque edit is not sent twice.
replies = [bad(400)]; await assert.rejects(edit({ image, change: 'add 23' })); assert.equal(calls.length, 4);
for (const body of [{ change: 'x y z' }, { image: 'https://example.invalid/a.png', change: 'add 23' }, { image, change: ' ' }, { image: 'data:image/png;base64,' + 'A'.repeat(8_000_004), change: 'add 23' }]) await assert.rejects(edit(body));
assert.equal(calls.length, 4, 'bad requests never reach the provider');

const list = Object.values(tools).find(value => Array.isArray(value) && value.some(tool => tool.name === 'generate_artwork')), tool = list.find(item => item.name === 'edit_artwork_image');
assert.deepEqual(tool.parameters.required, ['id', 'change']); assert(list.find(item => item.name === 'apply_image_filter').parameters.properties.add);

const picture = { id: 'a', type: 'image', content: 'one', layerName: 'Car', x: 1, y: 2, width: 30, height: 20, rotation: 5, cropTop: 4, imageFilter: { id: 'vintage', intensity: 60 }, imagePixels: { width: 9, height: 6 } };
let elements = [picture];
elements = ops.setImageVersion(elements, 'a', { content: 'two', label: 'stripe blue', pixels: { width: 12, height: 8 } }).elements;
assert.deepEqual(elements[0].imageVersions.map(v => [v.content, v.label]), [['one', 'Original'], ['two', 'stripe blue']]);
assert.deepEqual([elements[0].content, elements[0].cropTop, elements[0].rotation, elements[0].imageFilter.id], ['two', 4, 5, 'vintage']); assert.equal(picture.content, 'one');
for (let i = 0; i < 9; i++) elements = ops.setImageVersion(elements, 'a', { content: `n${i}`, label: `${i}` }).elements;
assert.equal(elements[0].imageVersions.length, 6); assert.equal(elements[0].imageVersions[0].content, 'one'); assert.equal(elements[0].imageVersions.at(-1).content, 'n8');
assert.equal(ops.setImageVersion([picture], 'a', { content: 'two', label: 'x' }, true).elements[0].imageGrade.cutout.id, 'remove-background');
assert.equal(ops.imageEditIssue(picture), null); for (const other of [{ ...picture, locked: true }, { id: 't', type: 'text', content: 'hi' }, { ...picture, imageTrace: {} }, { id: 'g', type: 'group', content: 'ink-layers' }]) assert(ops.imageEditIssue(other));

const filter = args => ops.applyImageFilter([picture], { id: 'a', ...args }).elements[0].imageFilter;
assert.deepEqual(filter({ filter: 'halftone', add: true }), { id: 'vintage', intensity: 60, layers: [{ id: 'halftone', intensity: 100 }] });
assert.deepEqual(filter({ filter: 'duotone', ink: '#112233', background: '#ffeedd', intensity: 80 }), { id: 'duotone', intensity: 80, shadowColor: '#112233', highlightColor: '#ffeedd' });
assert.deepEqual(filter({ filter: 'extract-dark', ink: '#112233' }), { id: 'extract-dark', intensity: 100, inkColor: '#112233', layers: [{ id: 'vintage', intensity: 60 }] });
assert.equal(filter({ filter: 'none' }), undefined); assert.throws(() => filter({ filter: 'ink-layer' }));
console.log('Image edits: request, clear-background retry, refusals, kept versions and stacked AI looks passed.');

// Copy style and select similar work across every kind of artwork.
const style = await load('src/app/components/builder/artwork-engine/state/artworkStyle.ts', 'style');
const text = { id: 't', type: 'text', content: 'ONE', x: 1, y: 1, width: 10, height: 5, rotation: 0, color: '#AA0000', fontFamily: 'Anton', letterSpacing: 4, fontSize: 20, opacity: 60, textEffects: [{ id: 'x', type: 'cracked', enabled: true }] };
const plain = { id: 'u', type: 'text', content: 'TWO', x: 9, y: 9, width: 30, height: 8, rotation: 3, color: '#000000', fontFamily: 'Inter', fontSize: 11 }, box = { id: 's', type: 'shape', content: 'rect', x: 0, y: 0, width: 5, height: 5, rotation: 0, shapeFilled: true, shapeFillColor: '#aa0000', borderWidth: 0 };
const all = [text, plain, box, { ...plain, id: 'l', locked: true }, { ...text, id: 'back', side: 'back' }, { ...text, id: 'far', content: 'X' }];
const pasted = style.pasteStyle(all, ['u', 's', 'l'], text);
assert.deepEqual(['content', 'x', 'width', 'rotation', 'fontSize'].map(key => pasted[1][key]), ['TWO', 9, 30, 3, 11], 'words, place and size stay');
assert.deepEqual([pasted[1].fontFamily, pasted[1].color, pasted[1].letterSpacing, pasted[1].opacity, pasted[1].textEffects.length], ['Anton', '#AA0000', 4, 60, 1]);
assert.notEqual(pasted[1].textEffects, text.textEffects); assert.equal(pasted[2].shapeFillColor, '#AA0000'); assert.equal(pasted[2].fontFamily, undefined); assert.equal(pasted[3], all[3], 'locked objects stay');
const cutTarget = { ...picture, id: 'b', content: 'other', imageFilter: { id: 'extract-dark' }, imageGrade: { cutout: { id: 'remove-background' } } }, looked = style.pasteStyle([cutTarget], ['b'], { ...picture, imageGrade: { vibrance: 20, recolour: { colours: [], range: 1 } } })[0];
assert.equal(looked.content, 'other'); assert.deepEqual([looked.imageFilter.id, looked.imageFilter.layers[0].id], ['extract-dark', 'vintage']); assert.deepEqual(Object.keys(looked.imageGrade).sort(), ['cutout', 'vibrance']);
assert.deepEqual(style.similarTo(all, text, 'colour'), ['t', 's', 'far']); assert.deepEqual(style.similarTo(all, text, 'font'), ['t', 'far']); assert.deepEqual(style.similarTo(all, text, 'kind'), ['t', 'u', 'far']);
console.log('Copy style and select similar passed.');

// Live edges keep the outline, its size and its corners, and are never applied twice.
const geo = await load('src/app/lib/shapeGeometry.ts', 'geo'), paths = await load('src/app/lib/artworkPathOperations.ts', 'paths'), commands = await load('src/app/lib/artworkPathCommands.ts', 'commands');
const { SHAPE_DISTORTS } = await load('src/app/lib/shapeDistort.ts', 'distort');
const square = { id: 'q', type: 'shape', content: 'custom-path', shapeGeometry: 'bounds', x: 50, y: 50, width: 80, height: 40, rotation: 0, shapeFilled: true, borderWidth: 0, shapePath: { closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], subpaths: [{ closed: true, nodes: [{ x: 30, y: 30 }, { x: 60, y: 30 }, { x: 60, y: 60 }] }] } };
const extent = path => { const all = [path, ...(path.subpaths ?? [])].flatMap(p => paths.pathPolygons({ ...p, subpaths: undefined }).flat(2)); return [Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))]; };
for (const { id, detail } of SHAPE_DISTORTS) for (const amount of [1, 40, 100]) for (const base of [square, { ...square, content: 'ellipse', shapePath: undefined }, { ...square, shapePath: { closed: false, nodes: [{ x: 0, y: 50 }, { x: 100, y: 50 }] } }]) {
  const live = { ...base, shapeDistort: { style: id, amount, detail } }, path = geo.shapeToEditablePath(live), again = geo.shapeToEditablePath(live);
  assert.deepEqual(path, again, id + ' is repeatable'); assert.ok(!/NaN|Infinity/.test(JSON.stringify(path)) && !geo.shapePathData(path).includes('NaN')); assert.equal(path.closed, geo.shapeBasePath(live).closed);
  if (path.closed) { assert.notEqual(geo.shapePathData(path), geo.shapePathData(geo.shapeBasePath(live))); const want = extent(geo.shapeBasePath(live)), got = extent(path); want.forEach((v, i) => assert.ok(Math.abs(v - got[i]) < 1.5, `${id} ${amount} keeps its size: ${want} / ${got}`)); }
}
const rough = { ...square, shapeDistort: { style: 'rough', amount: 40, detail: 50, seed: 2 } }, baked = commands.offsetArtwork(rough, 1);
assert.equal(baked.shapeDistort, undefined); assert.ok(baked.shapePath.nodes.length > 10); assert.equal('shapeDistort' in paths.reframeEditedPath(rough, rough.shapePath), false, 'point edits keep the live edge');
assert.equal(geo.shapeToEditablePath(rough).subpaths.length, 1); assert.deepEqual(geo.shapeToEditablePath(square), geo.shapeBasePath(square)); assert.equal(style.stylePatch(rough, box).shapeDistort.style, 'rough');
console.log('Live shape edges passed.');
