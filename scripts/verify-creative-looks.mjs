// Graphic picture looks, melted/sliced/liquid-chrome text, printing on cloth, and the AI's art directions and brief.
import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime(`
export * as F from './src/app/lib/imageFilters';export * as T from './src/app/lib/textEffects';export * as A from './src/app/lib/assistant/artworkOps';
export * as I from './src/app/components/assistant/creativeIdeas';export * as K from './shared/assistant/tools';export {briefMessage} from './src/app/components/assistant/CreativeBrief';export {artworkControls} from './src/app/lib/assistant/advancedArtworkOps';`);
const { F, T, A, I, K, briefMessage, artworkControls } = api;

// A shaded ball on a clear background.
const w = 160, h = 200, ball = new Uint8ClampedArray(w * h * 4);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 80, y - 100) / 55, v = 235 - 200 * Math.max(0, (x - 40) / 90); if (r < 1) ball.set([v, v * .8, v * .6, 255], (y * w + x) * 4); }
const source = ball.slice(), run = settings => F.applyImageFilter(ball, w, h, settings);
const ink = data => { let sum = 0; for (let i = 3; i < data.length; i += 4) sum += data[i]; return sum / 255; }, area = ink(ball);
for (const id of ['engraving', 'stipple', 'contour-lines', 'slice-stretch', 'paper-cut']) {
  const out = run({ id }); assert.deepEqual(ball, source, `${id} keeps the original`); assert.notDeepEqual(out, source, `${id} must show`);
  assert.deepEqual(run({ id }), out, `${id} must be repeatable`); assert.deepEqual(run({ id, intensity: 0 }), source);
  for (const control of F.imageFilterControls(id)) for (const value of control.type === 'range' ? [control.min, control.max, NaN] : control.type === 'choice' ? [...control.options.map(option => option.id), 'nonsense'] : ['#123456', 'nope']) assert.equal(run({ id, [control.key]: value }).length, ball.length, `${id}.${control.key}`);
}
// One-ink looks print only their ink on cloth. Dark cloth takes the light parts, so the two plates differ.
for (const id of F.ONE_INK_LOOKS) {
  const light = run({ id, cloth: 'light', shadowColor: '#c81010' }), dark = run({ id, cloth: 'dark', shadowColor: '#c81010' });
  for (const plate of [light, dark]) { assert(ink(plate) > area * .03 && ink(plate) < area * .99, `${id} leaves cloth showing (${Math.round(ink(plate))}/${Math.round(area)})`); for (let i = 0; i < plate.length; i += 4) if (plate[i + 3]) assert.deepEqual([...plate.slice(i, i + 3)], [200, 16, 16], `${id} prints one ink`); }
  assert.notDeepEqual(light, dark);
}
// Neutral photo grain uses the same engine as text/shape grain, without changing the source or adding a colour cast.
const photoGrain=run({id:'grain',amount:70,size:1.5,detail:75,seed:9});assert.notDeepEqual(photoGrain,source);assert.deepEqual(photoGrain,run({id:'grain',amount:70,size:1.5,detail:75,seed:9}));assert.deepEqual(run({id:'grain',intensity:0}),source);assert.deepEqual(ball,source);
// Saved designs made before "Print on" existed still print on paper.
const old = run({ id: 'threshold' }); for (let i = 0; i < old.length; i += 4) if (old[i + 3]) assert(old[i] === 0 || old[i] === 255); assert.equal(ink(old), area);
assert.equal(ink(run({ id: 'halftone' })), area);
assert(ink(run({ id: 'paper-cut', amount: 0, detail: 0 })) > area * 1.05, 'the paper edge grows outside the cut-out');

// Text: melted letters close the gap between them, slices keep about the same ink, liquid chrome differs from classic.
const tw = 260, th = 180, words = new Uint8ClampedArray(tw * th * 4), box = (x0, x1) => { for (let y = 70; y < 110; y++) for (let x = x0; x < x1; x++) words.set([200, 30, 30, 255], (y * tw + x) * 4); }; box(75, 125); box(131, 185);
const effect = (type, settings = {}) => { const e = T.createTextEffect(type); return { ...e, seed: 3, settings: { ...e.settings, ...settings } }; }, text = (...effects) => T.applyTextEffects(words, tw, th, effects), at = (data, x, y) => data[(y * tw + x) * 4 + 3];
assert.equal(at(words, 128, 90), 0); const blob = text(effect('blob', { amount: 60, swell: 60 })); assert(at(blob, 128, 90) > 200, 'letters join');
for (let i = 0; i < blob.length; i += 4) if (blob[i + 3] > 8) assert(Math.abs(blob[i] - 200) < 6 && blob[i + 1] < 40, 'melted ink keeps its colour');
assert(Math.abs(ink(text(effect('slice'))) / ink(words) - 1) < .03);
assert.deepEqual(text(effect('chrome')), text(effect('chrome', { style: 'nonsense' }))); assert.notDeepEqual(text(effect('chrome', { style: 'liquid' })), text(effect('chrome')));

// The AI can reach all of it, and is told exactly what it got wrong.
const scene = { side: 'front', area: { x: 0, y: 0, width: 400, height: 500 }, unitsPerCm: 10, ink: '#222222', sided: false };
const image = { id: 'pic', type: 'image', content: 'data:x', x: 0, y: 0, width: 100, height: 100, rotation: 0 };
let result = A.applyImageFilter([image], { id: 'pic', filter: 'engraving', ink: '#112233', cloth: 'dark', settings: { spacing: 5, pattern: 'waves' } });
assert.deepEqual(result.elements[0].imageFilter, { id: 'engraving', intensity: 100, shadowColor: '#112233', cloth: 'dark', spacing: 5, pattern: 'waves' });
assert.throws(() => A.applyImageFilter([image], { id: 'pic', filter: 'engraving', settings: { spacing: 900 } }), /spacing \(3–30\)/);
assert(artworkControls([image], 'pic', 'engraving').settings.some(control => control.key === 'centerX'));
result = A.createText([image], scene, { text: 'AIR', font: 'bagel fat one' }); const word = result.elements.at(-1); assert.equal(word.fontFamily, 'Bagel Fat One'); assert.equal(word.fontId, 'builtin:bagel-fat-one');
assert.throws(() => A.applyEffect(result.elements, { id: word.id, effect: 'image-fill' }), /picture_id/);
const filled = A.applyEffect(result.elements, { id: word.id, effect: 'image-fill', picture_id: 'pic' }); assert.equal(filled.elements.at(-1).textEffects[0].source, 'data:x'); assert.equal(filled.elements[0].hidden, true);
assert.equal(A.applyEffect(result.elements, { id: word.id, effect: 'chrome', settings: { style: 'liquid', depth: 9 } }).elements.at(-1).textEffects[0].settings.style, 'liquid');
assert.throws(() => A.applyEffect(result.elements, { id: word.id, effect: 'chrome', settings: { style: 'gold' } }));
for (const [look, families] of Object.entries(A.ARTWORK_FONT_LOOKS)) for (const font of families) assert.doesNotThrow(() => A.createText([], scene, { text: 'A', font }), `${look}: ${font}`);


// The AI edits the same per-layer stack and area data as the manual inspector.
const picture={id:'photo',type:'image',content:'original-source',x:0,y:0,width:160,height:200,rotation:0,imageFilter:{id:'grayscale',intensity:70,layers:[{id:'engraving',spacing:6,intensity:90}]}};
const snapshot=JSON.stringify(picture);
let edited=A.applyImageFilter([picture],{id:'photo',filter:'grayscale',index:0,intensity:25,area:{points:[{x:0,y:0},{x:.5,y:0},{x:.5,y:1},{x:0,y:1}],feather:0}}).elements[0];
assert.equal(F.lookStack(edited.imageFilter)[0].intensity,25);assert.equal(F.lookStack(edited.imageFilter)[1].spacing,6);assert.equal(edited.content,'original-source');assert.equal(JSON.stringify(picture),snapshot);
const controlled=artworkControls([edited],'photo');assert.equal(controlled.image_looks.stack.length,2);assert(controlled.image_looks.stack[1].controls.some(control=>control.key==='spacing'));
let version=A.applyImageFilter([edited],{id:'photo',filter:'grayscale',index:0,duplicate:true}).elements[0];
assert.equal(F.lookStack(version.imageFilter).length,3);assert.notEqual(F.lookStack(version.imageFilter)[0].area,F.lookStack(version.imageFilter)[1].area);
version=A.applyImageFilter([version],{id:'photo',filter:'grayscale',index:1,hidden:true}).elements[0];assert.equal(F.lookStack(version.imageFilter)[1].hidden,true);
version=A.applyImageFilter([version],{id:'photo',filter:'grayscale',index:1,move_to:2}).elements[0];assert.equal(F.lookStack(version.imageFilter)[2].hidden,true);
version=A.applyImageFilter([version],{id:'photo',filter:'grayscale',index:2,remove:true}).elements[0];assert.equal(F.lookStack(version.imageFilter).length,2);
version=A.applyImageFilter([version],{id:'photo',filter:'grayscale',index:0,clear_area:true}).elements[0];assert.equal(F.lookStack(version.imageFilter)[0].area,undefined);
assert.throws(()=>A.applyImageFilter([picture],{id:'photo',filter:'grayscale',index:8}));
assert.throws(()=>A.applyImageFilter([picture],{id:'photo',filter:'grayscale',area:{points:[{x:2,y:0},{x:1,y:0},{x:0,y:1}]}}));
assert.throws(()=>A.applyImageFilter([{...picture,locked:true}],{id:'photo',filter:'grayscale',index:0}));
// Actual area rendering must leave pixels outside the region unchanged.
const half={id:'duotone',shadowColor:'#ff0000',highlightColor:'#ff0000',area:{parts:[{kind:'shape',points:[{x:0,y:0},{x:.5,y:0},{x:.5,y:1},{x:0,y:1}]}]}};
const local=F.applyImageLooks(ball,w,h,half);let insideChanged=0;
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=(y*w+x)*4;if(x>w*.6)assert.deepEqual(local.slice(at,at+4),source.slice(at,at+4),'outside image area is preserved');if(x<w*.4&&local[at]!==source[at])insideChanged++;}
assert(insideChanged>100);
// The brief: ideas are written by the AI for each request, never picked from a list, and what was shown is remembered.
const spec = K.TOOL_BY_NAME.get('ask_creative_brief'), idea = (name, about = 'about it') => ({ name, idea: about, sketch: `${name} drawn` });
assert.deepEqual(spec.builders, ['artwork']); assert.equal(spec.parameters.properties.ideas.items.properties.name.enum, undefined, 'no fixed menu of styles');
const ideas = [idea('Boot room'), idea('Night bus', 'his face in rain on glass.')];
assert.equal(briefMessage(ideas, { picked: [1], answers: { 'Words on it?': 'Ronaldo 9', Colours: '' }, how: 'made' }), 'Idea: Night bus (his face in rain on glass).\nWords on it: “Ronaldo 9”');
assert.match(briefMessage(ideas, { picked: [], answers: {}, how: 'more' }), /different ideas/); assert.match(briefMessage(ideas, { picked: [], answers: {}, how: 'surprise' }), /^Surprise me/);
assert.match(I.sheetPrompt(ideas), /^2 columns by 2 rows, 2 panels.*Leave any panel left over/); assert.match(I.sheetPrompt([...ideas, ...ideas, ...ideas]), /^3 columns by 2 rows/);
const saved = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } });
for (let i = 0; i < 90; i++) I.rememberIdeas('shown', [idea(`Idea ${i}`)]); I.rememberIdeas('shown', [idea('Idea 89')]); I.rememberIdeas('liked', [ideas[1]]);
assert.equal(I.ideaMemory().shown.length, 60); assert.match(I.ideaMemory().shown.at(-1), /^Idea 89/); assert.equal(I.ideaMemory().liked.length, 1);
console.log('Creative looks: 5 picture looks, one-ink printing on cloth, melted, sliced and liquid-chrome text, AI access, fonts and the brief passed.');
