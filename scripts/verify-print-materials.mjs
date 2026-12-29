/** Every print and stitch material: draws, repeats exactly, and each of its controls really changes it. */
import assert from 'node:assert/strict';
import { createCanvas, DOMMatrix, ImageData } from '@napi-rs/canvas';
import { surfaceRuntime } from './surface-test-runtime.mjs';
globalThis.document ??= { createElement: () => createCanvas(1, 1) }; globalThis.ImageData ??= ImageData; globalThis.DOMMatrix ??= DOMMatrix;
const { api } = await surfaceRuntime(`export * from './src/app/lib/textEffects';export {MATERIALS,controlNeeds,controlInUse} from './src/app/lib/printMaterials';export {finishMaterial} from './src/app/lib/finishMaterial';
export {FINISH_STYLES,EMBROIDERY_STYLES,finishDefaults,decorationOf} from './src/app/lib/artworkFinishes';export {IMAGE_FILTERS,imageFilterControls,applyImageLooks} from './src/app/lib/imageFilters';
export {renderBrushStroke,BRUSH_PRESETS,DEFAULT_BRUSH_SETTINGS} from './src/app/lib/drawingBrush';export {TEXT_RECIPES,applyTextRecipe} from './src/app/components/builder/artwork-engine/typography/recipes';`);
const W = 220, H = 120, canvas = createCanvas(W, H), g = canvas.getContext('2d');
g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#f3efe6'; g.fillStyle = '#a02838'; g.font = 'bold 72px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('RB', 110, 60); g.fillText('RB', 110, 60);
const source = new Uint8ClampedArray(g.getImageData(0, 0, W, H).data), before = source.slice();
const run = (effect, data = source) => api.applyTextEffects(data, W, H, [effect], {}, 1.4), same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const block = createCanvas(160, 160), b = block.getContext('2d'); b.fillStyle = '#a02838'; b.fillRect(12, 12, 136, 136); const patch = new Uint8ClampedArray(b.getImageData(0, 0, 160, 160).data);
let controls = 0;
for (const { id, label } of api.MATERIALS) {
  // Everything that depends on wear is checked with some wear switched on.
  const base = { ...api.createTextEffect(id), seed: 5 }, plain = run(base);
  assert.ok(!same(plain, source), label + ' changes the artwork'); assert.ok(same(plain, run(base)), label + ' repeats exactly');
  assert.ok(same(run({ ...base, intensity: 0 }), source), label + ' at zero is untouched');
  for (const control of api.textEffectControls(id)) {
    const values = control.type === 'range' ? [control.min, (control.min + control.max) / 3, control.max] : control.type === 'select' ? control.options.map(option => option.value) : ['#112233', '#ddee44'];
    const other = api.controlNeeds(id, control.key), needs = other ? { [other.key]: other.value } : {}; if (other) assert.ok(api.controlInUse(id, control.key, needs), `${label}: ${control.label} is shown once it counts`);
    const looks = values.map(value => run({ ...base, settings: { ...base.settings, ...needs, [control.key]: value } }));
    // Edge stitching is left off letters too thin to sew, so those settings are checked on a solid patch.
    const onPatch = () => { const made = values.map(value => api.applyTextEffects(patch, 160, 160, [{ ...base, settings: { ...base.settings, ...needs, [control.key]: value } }], {}, 1.4)); return made.some(look => !same(look, made[0])); };
    assert.ok(looks.some(look => !same(look, looks[0])) || onPatch(), `${label}: ${control.label} changes it`); controls++;
  }
}
assert.ok(same(source, before), 'the original artwork is never changed');
for (const id of ['embroidery', 'puff-print']) { assert.ok(api.RETIRED_EFFECTS.has(id)); assert.ok(!same(run({ ...api.createTextEffect(id), seed: 1 }), source), id + ' still renders in saved designs'); }
let finishes = 0;
for (const [type, styles] of Object.entries({ ...api.FINISH_STYLES, Embroidery: api.EMBROIDERY_STYLES, 'High density': [undefined], Flock: [undefined], 'Appliqué': [undefined], 'Woven patch': [undefined] })) for (const style of styles) {
  const finish = { ...api.finishDefaults(type), ...(style ? { style } : {}) }, element = { id: 'x', type: 'text', content: 'RB', width: 100, height: 40, artworkFinish: finish }, made = api.finishMaterial(element);
  if (['Screen ink', 'DTF', 'Vinyl'].includes(type)) { assert.equal(made, undefined); continue; }
  assert.ok(made, `${type} ${style ?? ''} has a material`); assert.ok(!same(run(made), source)); finishes++;
  assert.equal(api.finishMaterial({ ...element, textEffects: [api.createTextEffect('soft-puff')] }), undefined, 'a material is never doubled');
}
for (const { id, group } of api.MATERIALS) {
  assert.ok(api.IMAGE_FILTERS.some(item => item.id === id)); assert.equal(api.imageFilterControls(id).length, api.textEffectControls(id).length);
  assert.ok(!same(api.applyImageLooks(source, W, H, { id }), source), id + ' works on a logo');
  // Colour looks and mesh are ordinary full-colour prints, so they need no special method.
  if (group !== 'Colour' && id !== 'mesh-print') assert.notEqual(api.decorationOf({ id: 'x', type: 'text', textEffects: [api.createTextEffect(id)] }).method, 'DTG', id + ' tells the factory how it is made');
}
let brushes = 0;
for (const preset of api.BRUSH_PRESETS.filter(item => item.id !== 'distress-brush')) {
  const c = createCanvas(160, 80), x = c.getContext('2d'), points = Array.from({ length: 30 }, (_, i) => ({ x: 20 + i * 4, y: 40 + Math.sin(i / 5) * 8, p: .8, tilt: 0 }));
  const draw = () => { x.clearRect(0, 0, 160, 80); api.renderBrushStroke(x, points, { ...api.DEFAULT_BRUSH_SETTINGS, ...preset.settings, brushPreset: preset.id, brushSize: 18, color: '#a02838', pressure: true, pencil: { pencilOnly: false, tiltShading: true }, grain: preset.grain }, 1, 9); return new Uint8ClampedArray(x.getImageData(0, 0, 160, 80).data); };
  const first = draw(); let ink = 0; for (let i = 3; i < first.length; i += 4) if (first[i] > 40) ink++;
  assert.ok(ink > 60, preset.label + ' draws'); assert.ok(same(first, draw()), preset.label + ' repeats exactly'); brushes++;
}
for (const recipe of api.TEXT_RECIPES) { const patch = api.applyTextRecipe({ id: 't', type: 'text', content: 'RB', fontSize: 30, width: 100, height: 40, color: '#a02838' }, recipe.id, '#222222', 10); assert.ok(patch.textAppearance?.length); if (recipe.finish) for (const key of Object.keys(recipe.finish.settings ?? {})) assert.ok(api.textEffectControls(recipe.finish.type).some(control => control.key === key), `${recipe.label}: ${key}`); }
console.log(`${api.MATERIALS.length} materials, ${controls} controls, ${finishes} print finishes, ${brushes} brushes and ${api.TEXT_RECIPES.length} text styles verified.`);
