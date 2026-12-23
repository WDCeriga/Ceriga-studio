// Stacked image looks, print-colour layers, see-through halftone and dither.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const dir = 'node_modules/.cache/image-looks'; await mkdir(dir, { recursive: true });
const load = async name => { const out = `${dir}/${name}.mjs`; await build({ entryPoints: [`src/app/lib/${name}.ts`], outfile: out, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' }); return import(pathToFileURL(`${process.cwd()}/${out}`)); };
const looks = await load('imageFilters'), inks = await load('printColours');
const { applyImageFilter, applyImageLooks, lookStack, lookSettings, setTopLook, topLook, setCutLook, cutLook, addLook, imageFilterControls, IMAGE_FILTERS } = looks;
const w = 120, h = 120, picture = new Uint8ClampedArray(w * h * 4);
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), RED = [211, 47, 47], CREAM = [243, 234, 210], NAVY = [24, 42, 82];
// Cream ground, navy disc with a red bar, soft edges, transparent outer ring.
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const r = Math.hypot(x - 59.5, y - 59.5), disc = Math.max(0, Math.min(1, 40.5 - r)), bar = Math.max(0, Math.min(1, 8.5 - Math.abs(y - 59.5))) * (Math.abs(x - 59.5) < 25 ? 1 : 0);
  picture.set([...mix(mix(CREAM, NAVY, disc), RED, bar), r > 58 ? 0 : 255], (y * w + x) * 4);
}
const source = picture.slice();

// Every look keeps the original, keeps transparency, and is the same image at zero strength.
for (const { id } of IMAGE_FILTERS) {
  const out = applyImageFilter(picture, w, h, { id, plateColours: ['#d32f2f', '#f3ead2'], plateIndex: 0 });
  assert.deepEqual(picture, source, `${id} must not change the original`);
  assert.equal(out[3], 0, `${id} must keep transparent areas clear`);
  assert.deepEqual(applyImageFilter(picture, w, h, { id, intensity: 0 }), source);
}
// Older saves: one look, exactly as before.
assert.deepEqual(applyImageLooks(picture, w, h, { id: 'vintage', intensity: 60 }), applyImageFilter(picture, w, h, { id: 'vintage', intensity: 60 }));
assert.deepEqual(lookStack({ id: 'vintage', intensity: 60 }), [{ id: 'vintage', intensity: 60 }]);
assert.deepEqual(lookStack(undefined), []); assert.deepEqual(lookStack({ id: 'none' }), []);
// Order matters, each look keeps its own strength, hidden looks are skipped but kept.
const stack = lookSettings([{ id: 'invert', intensity: 40 }, { id: 'duotone', intensity: 100 }]);
assert.deepEqual(applyImageLooks(picture, w, h, stack), applyImageFilter(applyImageFilter(picture, w, h, { id: 'invert', intensity: 40 }), w, h, { id: 'duotone' }));
assert.notDeepEqual(applyImageLooks(picture, w, h, lookSettings([...lookStack(stack)].reverse())), applyImageLooks(picture, w, h, stack));
const hidden = { ...stack, hidden: true };
assert.deepEqual(applyImageLooks(picture, w, h, hidden), applyImageFilter(picture, w, h, { id: 'duotone' })); assert.equal(lookStack(hidden).length, 2);
assert.deepEqual(JSON.parse(JSON.stringify(stack)), stack);
// Quick controls swap only the top look; cut-outs run first and survive.
const cut = setCutLook(stack, { id: 'extract-dark', intensity: 100 });
assert.deepEqual(lookStack(cut).map(look => look.id), ['extract-dark', 'invert', 'duotone']);
assert.deepEqual(lookStack(setTopLook(cut, 'vintage')).map(look => look.id), ['extract-dark', 'invert', 'vintage']);
assert.deepEqual(lookStack(setTopLook(cut, 'none')).map(look => look.id), ['extract-dark']);
assert.equal(topLook(cut).id, 'duotone'); assert.equal(cutLook(setCutLook(cut)), undefined);
let full = stack; for (let i = 0; i < 12; i++) full = addLook(full, { id: 'bw' }); assert.equal(lookStack(full).length, looks.MAX_LOOKS);

// Print colours: the real inks are found, and the layers rebuild the picture with no gaps.
const found = inks.printColours(picture); assert.equal(found.suggested, 3); assert.deepEqual([...found.colours].sort(), ['#182a52', '#d32f2f', '#f3ead2'].sort());
const over = (under, top) => { const out = under.slice(); for (let i = 0; i < out.length; i += 4) { const a = top[i + 3] / 255, b = out[i + 3] / 255, alpha = a + b * (1 - a); for (let c = 0; c < 3; c++) out[i + c] = alpha ? (top[i + c] * a + out[i + c] * b * (1 - a)) / alpha : 0; out[i + 3] = alpha * 255; } return out; };
const element = { id: 'p', type: 'image', content: 'data:x', x: 50, y: 60, width: 100, height: 100, rotation: 12, opacity: 80, flipHorizontal: true, cropTop: 5, imageFilter: { id: 'warm', intensity: 30 }, imageGrade: { vibrance: 5 } };
let next = 0; const group = { ...element, ...inks.splitIntoInks(element, found.colours, found.colours, () => `ink-${next++}`) };
assert.equal(group.type, 'group'); assert.equal(group.rotation, 12); assert.equal(group.opacity, 80); assert.equal(group.cropTop, undefined); assert(inks.isInkGroup(group));
let rebuilt = new Float64Array(picture.length);
for (const child of group.children) { const ink = inks.inkLayerOf(child); assert.equal(child.cropTop, 5); assert.equal(lookStack(child.imageFilter)[0].id, 'warm'); rebuilt = over(rebuilt, applyImageFilter(picture, w, h, ink)); }
let worst = 0; for (let i = 0; i < picture.length; i += 4) { if (Math.abs(rebuilt[i + 3] - picture[i + 3]) > 2) assert.fail('ink layers leave a gap'); if (picture[i + 3]) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(rebuilt[i + c] - picture[i + c])); }
assert(worst <= 14, `ink layers must rebuild the picture (off by ${worst})`);
// Recolouring one ink leaves the others alone; joining restores the original picture.
const recoloured = inks.setInk(group.children[0], { inkColor: '#00aa88' }); assert.equal(inks.inkLayerOf(recoloured).inkColor, '#00aa88'); assert.equal(inks.inkLayerOf(group.children[0]).inkColor, found.colours[0]);
const solo = applyImageFilter(picture, w, h, inks.inkLayerOf(recoloured)), at = (60 * w + 5) * 4; assert.deepEqual([...solo.slice(at, at + 3)], [0, 170, 136]);
const joined = { ...group, ...inks.joinInks({ ...group, x: 70 }) };
assert.equal(joined.type, 'image'); assert.deepEqual(joined.imageFilter, element.imageFilter); assert.deepEqual(joined.imageGrade, element.imageGrade); assert.equal(joined.cropTop, 5); assert.equal(joined.flipHorizontal, true); assert.equal(joined.children, undefined);
assert.equal(inks.joinInks({ ...group, flipHorizontal: true }).flipHorizontal, false);
assert.equal(inks.splitIntoInks(element, found.colours, found.colours.slice(1)).children.length, 2); assert.throws(() => inks.splitIntoInks(element, found.colours, []));
// White base: under everything, solid, and pulled in from the edge.
const based = { ...group, ...inks.toggleBase(group, () => 'base') }; assert.equal(based.children.length, 4); assert(inks.isBase(based.children[0])); assert.equal({ ...based, ...inks.toggleBase(based) }.children.length, 3);
const wide = 1200, big = new Uint8ClampedArray(wide * 40 * 4); for (let y = 5; y < 35; y++) for (let x = 100; x < 1100; x++) big.set([200, 30, 30, 255], (y * wide + x) * 4);
const white = applyImageFilter(big, wide, 40, inks.inkLayerOf(based.children[0])); assert.equal(white[(20 * wide + 100) * 4 + 3], 0); assert.deepEqual([...white.slice((20 * wide + 600) * 4, (20 * wide + 600) * 4 + 4)], [255, 255, 255, 255]);

// See-through halftone: average cover follows tone, black disappears on dark cloth, white disappears on light cloth.
const flat = value => { const d = new Uint8ClampedArray(300 * 300 * 4); for (let i = 0; i < d.length; i += 4) d.set([value, value, value, 255], i); return d; };
const cover = (value, settings) => { const out = applyImageFilter(flat(value), 300, 300, { id: 'see-through-halftone', spacing: 20, ...settings }); let sum = 0; for (let i = 3; i < out.length; i += 4) sum += out[i]; return sum / (300 * 300 * 255); };
for (const shape of ['round', 'line', 'square']) for (const value of [0, 64, 128, 200, 255]) { const got = cover(value, { shape }); assert(Math.abs(got - value / 255) < .06, `${shape} ${value}: ${got}`); }
assert.equal(cover(255, { cloth: 'light' }), 0); assert.equal(cover(0, { cloth: 'light' }), 1); assert(cover(128, { amount: 80 }) > cover(128, {}));
const dots = ['round', 'line', 'diamond', 'square'].map(shape => applyImageFilter(picture, w, h, { id: 'halftone', shape }).join()); assert.equal(new Set(dots).size, 4); assert.equal(applyImageFilter(picture, w, h, { id: 'halftone' }).join(), dots[0]);
// Dither prints only its two inks.
for (const pattern of ['grid', 'grain']) { const out = applyImageFilter(picture, w, h, { id: 'dither', pattern, shadowColor: '#102030', highlightColor: '#f0e0d0' }); const seen = new Set(); for (let i = 0; i < out.length; i += 4) if (out[i + 3]) seen.add(out.slice(i, i + 3).join()); assert.deepEqual([...seen].sort(), ['16,32,48', '240,224,208']); }
for (const { id } of IMAGE_FILTERS) for (const control of imageFilterControls(id)) if (control.type === 'choice') assert(control.options.some(option => option.id === control.default));
console.log('Image looks: stacking, order, hiding, cut-outs, print-colour layers, white base, see-through halftone, dot shapes and dither passed.');
