// Ceriga AI chat: the design is sent once per request and each step only adds what changed.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { liveState, stateChanges } from '../src/app/lib/assistant/liveState.ts';
const start = { artwork: { fonts: ['Inter'], shapes: ['star'], objects: [{ id: 'a', x: 1 }, { id: 'b', x: 2 }, { id: 'c', x: 3 }] }, garment: { colour: '#fff', wash: { type: 'acid' } }, selected: 'a' };
assert.equal(stateChanges(start, structuredClone(start)), undefined);
assert.deepEqual(stateChanges(start, { artwork: { fonts: ['Inter'], objects: [{ id: 'a', x: 9 }, { id: 'c', x: 3 }, { id: 'd', x: 4 }] }, garment: { colour: '#000' }, selected: 'd' }),
  { artwork: { objects: { new_or_edited: [{ id: 'a', x: 9 }, { id: 'd', x: 4 }], removed_ids: ['b'] } }, garment: { colour: '#000', no_longer_set: ['wash'] }, selected: 'd' });
assert.deepEqual(stateChanges(start, { ...start, artwork: { ...start.artwork, objects: [...start.artwork.objects].reverse() } }), { artwork: { objects: { new_or_edited: [], order_now: ['c', 'b', 'a'] } } });
assert.deepEqual(stateChanges({ objects: [{ id: 'a' }] }, { objects: [] }), { objects: [] }); assert.deepEqual(stateChanges({}, { objects: [{ id: 'a' }] }), { objects: [{ id: 'a' }] });
console.log('PASS a step sends only what changed: edits, additions, removals, order and cleared settings.');

const bundled = await build({ stdin: { contents: "export * from './shared/assistant/server.ts'; export * from './shared/assistant/artworkBriefPolicy.ts';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', write: false });
const api = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const sent = [], config = { apiKey: 'x', chatModel: 'm', imageModel: 'i', reasoning: 'low', vision: true, maxOutputTokens: 100, fetchImpl: async (_, init) => { sent.push(JSON.parse(init.body)); return new Response('data: {"type":"response.completed","response":{"output":[]}}\n\n'); } };
const say = { role: 'user', content: 'Make a logo' }, stepped = [say, { type: 'function_call', call_id: '1', name: 'x', arguments: '{}' }, { type: 'function_call_output', call_id: '1', output: 'ok' }];
const step = async body => { await api.streamAssistantStep(config, api.sanitiseTurn({ builder: 'artwork', scope: ['artwork'], ...body }, true), () => {}, new AbortController().signal); return sent.at(-1); };
const state = liveState(start), first = await step(state(start, [say])), second = await step(state({ ...start, selected: 'b' }, stepped));
assert.deepEqual(second.input.slice(0, 3), first.input.slice(0, 3)); assert.equal(second.instructions, first.instructions);
assert.match(first.input[1].output[0].text, /^\{"selected":"a"/); assert.match(first.input.at(-1).content, /Exactly as in/); assert.match(second.input.at(-1).content, /"changes":\{"selected":"b"\}/); assert.doesNotMatch(second.input.at(-1).content, /Inter/);
// The state must not be mistaken for something the customer asked for.
for (const input of [[say], stepped]) assert.equal(api.artworkNeedsBrief({ builder: 'artwork', scope: ['artwork'], input: state(start, input).input }), api.artworkNeedsBrief({ builder: 'artwork', scope: ['artwork'], input }));
const big = await step(liveState({ artwork: 'x'.repeat(200_000), selected: 'the star' })(start, [say])), text = big.input[1].output.map(part => part.text).join('');
assert.match(text, /^\{"selected":"the star"/); assert.match(text, /The rest did not fit\. Read it with get_design_state\.\]$/); assert.equal(big.input[1].output.length, 3);
console.log('PASS every step of a request opens identically on the server that is live now, and a huge design never hides the selection.');
