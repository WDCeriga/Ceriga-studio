import assert from 'node:assert/strict';
import { surfaceRuntime } from './surface-test-runtime.mjs';
const { api } = await surfaceRuntime(`export {constructionFacts} from './shared/assistant/garmentFlats';export {generateAssistantImage} from './shared/assistant/server';export {baseForDescription} from './src/app/lib/startHandoff';`);

// The garment asked for is the one opened: a describing word never picks the wrong base.
const bases = { 'black 8 panel cap': null, 'zip-up leather jacket': null, 'cap sleeve t-shirt': 'T-shirt', 't shirt dress': null, 'cargo pants': null, 'washed black joggers': 'Joggers', 'hoodie with cargo pockets': 'Hoodie', 'hooded jacket': null, 'puffer vest': null, 'a vest top': 'Tank top', 'tote bag in cream': null, 'denim shirt': null };
for (const [words, base] of Object.entries(bases)) assert.equal(api.baseForDescription(words)?.name ?? null, base, words);
for (const [words, shown, seams] of [['8 panel cap', 4, 3], ['six-panel cap', 4, 3], ['5 panel cap', 3, null], ['12 panel cap', 6, 5]]) { const facts = api.constructionFacts(words); assert.match(facts, new RegExp(`Exactly ${shown}|exactly ${shown}`), words); if (seams) assert.match(facts, new RegExp(`${seams} seams`), words); }
assert.match(api.constructionFacts('8 panel cap'), /71%/); assert.match(api.constructionFacts('6 panel cap'), /87%/); assert.equal(api.constructionFacts('8 panel skirt'), '');
console.log('PASS: the product comes from the main word, and panel counts are worked out');

// Any garment is planned, drawn, checked and corrected once. The customer's words reach every step.
const words = 'pleated midi skirt with a side zip and two welt pockets';
const make = ({ faults = [], plan = true, editFails = false } = {}) => {
  const calls = [], json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
  const fetchImpl = async (url, init) => {
    const kind = url.split('/').slice(4).join('/'), text = typeof init.body === 'string' ? init.body : String(init.body.get('prompt')); calls.push([kind, text]);
    if (kind === 'images/generations') return json({ data: [{ b64_json: btoa('first') }] });
    if (kind === 'images/edits') return editFails ? new Response('{}', { status: 500 }) : json({ data: [{ b64_json: btoa('second') }] });
    if (calls.length === 1) return plan ? json({ output_text: JSON.stringify({ garment: 'Skirt', spec: 'Twelve knife pleats below a waistband.', checklist: ['12 pleats', 'one side zip', 'two welt pockets'] }) }) : new Response('{}', { status: 500 });
    return json({ output_text: JSON.stringify({ faults }) });
  };
  return { calls, run: () => api.generateAssistantImage({ apiKey: 'test', imageModel: 'image', chatModel: 'chat', vision: true, reasoning: 'none', fetchImpl }, { prompt: words, kind: 'technical-flat' }, new AbortController().signal) };
};
const image = value => 'data:image/png;base64,' + btoa(value), steps = job => job.calls.map(call => call[0]);
let job = make(); assert.equal((await job.run()).image, image('first')); assert.deepEqual(steps(job), ['responses', 'images/generations', 'responses']); for (const call of job.calls) assert(call[1].includes(words), 'the words reach every step');
job = make({ faults: ['Only one welt pocket; there should be two'] }); assert.equal((await job.run()).image, image('second')); assert.deepEqual(steps(job), ['responses', 'images/generations', 'responses', 'images/edits']); assert(job.calls[3][1].includes('Only one welt pocket') && job.calls[3][1].includes(words));
job = make({ faults: ['Wrong'], editFails: true }); assert.equal((await job.run()).image, image('first'), 'a failed correction keeps the first drawing');
job = make({ plan: false }); assert.equal((await job.run()).image, image('first')); assert.deepEqual(steps(job), ['responses', 'images/generations']); assert(job.calls[1][1].includes(words));
// Three different versions to pick from, for one price and at most four AI calls. One failing never loses the rest.
const offer = async ({ plan = true, broken = [] } = {}) => {
  const calls = [], json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }); let drawn = 0;
  const fetchImpl = async (url, init) => { const kind = url.split('/').slice(4).join('/'), body = JSON.parse(init.body); calls.push([kind, init.body]);
    if (kind === 'responses') return plan ? json({ output_text: JSON.stringify({ garment: 'Skirt', versions: ['Short', 'Full', 'Slim'].map(name => ({ name, note: `${name} shape`, spec: `A ${name} pleated skirt.` })) }) }) : new Response('{}', { status: 500 });
    const turn = drawn++; assert.match(body.prompt, /FINE black line/); return broken.includes(turn) ? new Response('{}', { status: 500 }) : json({ data: [{ b64_json: btoa(`drawing ${turn}`) }] }); };
  const result = await api.generateAssistantImage({ apiKey: 'test', imageModel: 'image', chatModel: 'chat', vision: true, reasoning: 'none', fetchImpl }, { prompt: words, kind: 'technical-flat', options: 3 }, new AbortController().signal);
  assert.equal(calls.length, 4); assert(calls.every(call => call[1].includes(words))); assert.equal(new Set(calls.map(call => call[1])).size, 4, 'each version is asked for differently'); return result.options;
};
assert.deepEqual((await offer()).map(item => item.name), ['Short', 'Full', 'Slim']); assert.equal((await offer({ broken: [0] })).length, 2); assert.equal((await offer({ plan: false })).length, 3); await assert.rejects(offer({ broken: [0, 1, 2] }));
console.log('PASS: three different drawings are offered, even when one fails');
console.log('PASS: any garment is planned, drawn, checked and corrected from the customer’s own words');
