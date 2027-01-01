// A limit on AI use must never read as a problem with the customer's picture.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const made = await build({ stdin: { contents: "export * from './src/app/lib/friendlyError';export * from './src/app/lib/aiLimits';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' });
const { friendlyError, explainAiLimit, isAiLimitMessage } = await import('data:text/javascript;base64,' + Buffer.from(made.outputFiles[0].text).toString('base64'));
console.warn = () => {};
const picture = 'Ceriga AI couldn’t read this picture.';
for (const said of ['The monthly AI spending ceiling has been reached', 'Your monthly AI spending ceiling has been reached', 'Reading the garment failed (OpenAI HTTP 429): The monthly AI spending ceiling has been reached']) {
  assert(isAiLimitMessage(said)); assert.match(friendlyError(new Error(said), picture), /limit for this month/);
}
assert.match(friendlyError(new Error('Not enough AI credits'), picture), /enough credits/);
assert.match(friendlyError(new Error('Daily limit reached for this AI action'), picture), /today/);
assert.match(explainAiLimit('AI cost ceiling is not configured; spending protection paused this action'), /paused for a moment/);
assert.equal(friendlyError(new Error('Part finder unavailable (HTTP 500)'), picture), picture); assert.equal(friendlyError(new Error(''), picture), picture);
assert.match(friendlyError(new Error('Reading the garment failed (OpenAI HTTP 401): Incorrect API key provided: [redacted].'), picture), /isn’t connected right now/);
assert.match(friendlyError(new Error('Clean drawing failed (OpenAI HTTP 503): Overloaded'), picture), /busy right now/);
// A drawing Ceriga's own check turned down is never blamed on the picture.
assert.match(friendlyError(new Error('The technical redraw failed source fidelity review: Snap flap missing'), picture), /Nothing is wrong with your picture/);
assert.equal(friendlyError(new Error('Clean drawing failed (OpenAI HTTP 400): Invalid image'), picture), picture);
console.log('AI limits are explained, and other failures keep their own message.');
