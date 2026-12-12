import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

// Builder session tracking: active time, first edit, feature use, batching, retries and cleanup.
const file = 'src/app/lib/builderTracking.ts';
const mod = { exports: {} };
let configured = true;
new Function('require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), 'builderTracking.ts', { format: 'cjs' })).code)(
  n => { if (n === './supabaseClient') return { get isSupabaseConfigured() { return configured; }, getSupabase: () => { throw new Error('no db in unit test'); } }; throw new Error('unexpected ' + n); }, mod, mod.exports);
const { BuilderTracker, featureForStep, deviceFor, startBuilderTracking } = mod.exports;

assert.deepEqual([1, 2, 3, 8, 9, 10, 11, 12, 13].map(featureForStep), ['sizing', 'fabrics', 'construction', 'construction', 'artwork', 'labels_packaging', 'labels_packaging', 'quantities', 'review']);
assert.deepEqual([375, 800, 1440].map(deviceFor), ['mobile', 'tablet', 'desktop']);

const make = (opts = {}) => {
  let clock = Date.parse('2026-12-08T10:00:00Z');
  const calls = [];
  let fail = opts.fail ?? 0;
  const rpc = async (name, args) => { calls.push([name, structuredClone(args)]); if (name === 'builder_session_track' && fail > 0) { fail--; return { error: { message: 'offline' } }; } return { error: opts.startError && name === 'builder_session_start' ? { message: 'denied' } : null }; };
  const tracker = new BuilderTracker(rpc, { project: 'p1', garment: 'hoodie', step: 1, device: 'desktop', now: () => clock, id: 's1' });
  return { tracker, calls, advance: ms => { clock += ms; }, tracks: () => calls.filter(c => c[0] === 'builder_session_track').map(c => c[1]) };
};

// Start + active time only with recent input; idle gaps are excluded.
{
  const { tracker, calls, advance, tracks } = make();
  assert.equal(await tracker.start(), true);
  assert.deepEqual(calls[0], ['builder_session_start', { p_session: 's1', p_project: 'p1', p_garment: 'hoodie', p_device: 'desktop', p_step: 1 }]);
  advance(30_000); tracker.tick();
  assert.equal(tracker.activeSeconds, 30, 'Time within a minute of input counts');
  advance(120_000); tracker.tick();
  assert.equal(tracker.activeSeconds, 30, 'An idle stretch after the last input does not count');
  tracker.edit(); tracker.edit(); tracker.setStep(2); tracker.edit(); tracker.setStep(2);
  await tracker.flush();
  const sent = tracks()[0];
  assert.equal(sent.p_active_seconds, 30); assert.equal(sent.p_last_step, 2); assert.equal(sent.p_project, 'p1');
  const types = sent.p_events.map(e => e.type);
  assert.deepEqual(types.filter(t => t === 'first_edit').length, 1, 'First edit is sent once');
  assert.equal(types.filter(t => t === 'step_viewed').length, 2, 'Repeated step changes to the same step are ignored');
  const uses = Object.fromEntries(sent.p_events.filter(e => e.type === 'feature_used').map(e => [e.feature, e.quantity]));
  assert.deepEqual(uses, { sizing: 2, fabrics: 1 }, 'Edits are aggregated per feature');
  tracker.record('artwork_uploaded', 3); tracker.record('artwork_upload_failed', 5000);
  await tracker.flush();
  const second = tracks()[1].p_events;
  assert.deepEqual(second.map(e => [e.type, e.feature, e.quantity]), [['artwork_uploaded', 'artwork', 3], ['artwork_upload_failed', 'artwork', 1000]], 'Quantities are capped and artwork events tagged');
  assert.equal(second.some(e => e.type === 'first_edit'), false);
  console.log('PASS builder tracking: start, active time, idle exclusion, first edit, feature use and event batches.');
}

// Failed batches are kept and sent again; nothing is sent when the session could not start.
{
  const { tracker, advance, tracks } = make({ fail: 1 });
  await tracker.start();
  tracker.record('design_saved'); await tracker.flush();
  assert.equal(tracks().length, 1);
  advance(1000); await tracker.flush();
  assert.equal(tracks().length, 2);
  assert.deepEqual(tracks()[1].p_events.map(e => e.type), ['step_viewed', 'design_saved'], 'Failed events are retried in order');
  await tracker.flush();
  assert.equal(tracks()[2].p_events.length, 0, 'Sent events are not repeated');

  const denied = make({ startError: true });
  assert.equal(await denied.tracker.start(), false);
  denied.tracker.record('design_saved'); await denied.tracker.flush();
  assert.equal(denied.tracks().length, 0, 'No events are sent for a session the database refused');
  for (let i = 0; i < 400; i++) denied.tracker.record('design_saved');
  await denied.tracker.flush();
  assert.ok(denied.tracker.queue.length <= 240, 'Unsent events are capped');
  console.log('PASS builder tracking: retry after failure, refused session and queue cap.');
}

// Ending removes listeners and timers, sends session_ended once and ignores later calls.
{
  const listeners = new Map();
  const target = { addEventListener: (n, f) => listeners.set(n, f), removeEventListener: n => listeners.delete(n) };
  globalThis.window = { ...target, innerWidth: 1440 }; globalThis.document = { ...target, visibilityState: 'visible' };
  const { tracker, tracks } = make();
  await tracker.start();
  assert.deepEqual([...listeners.keys()].sort(), ['keydown', 'pagehide', 'pointerdown', 'touchstart', 'visibilitychange', 'wheel']);
  await tracker.end(); await tracker.end();
  assert.equal(listeners.size, 0, 'Listeners are removed');
  assert.equal(tracks().length, 1);
  assert.equal(tracks()[0].p_events.filter(e => e.type === 'session_ended').length, 1);
  tracker.record('design_saved'); await tracker.flush();
  assert.equal(tracks().at(-1).p_events.length, 0, 'Nothing is recorded after the session ends');
  document.visibilityState = 'hidden';
  const hidden = make(); await hidden.tracker.start(); hidden.advance(10_000); hidden.tracker.tick();
  assert.equal(hidden.tracker.activeSeconds, 0, 'A hidden tab does not count as active');
  await hidden.tracker.end();
  configured = false;
  assert.equal(typeof startBuilderTracking({ project: null, garment: null, step: 1, signedIn: true }), 'function', 'No database: tracking is a no-op');
  configured = true;
  startBuilderTracking({ project: null, garment: null, step: 1, signedIn: false });
  delete globalThis.window; delete globalThis.document;
  console.log('PASS builder tracking: end cleanup, hidden tab and signed-out no-op.');
}
