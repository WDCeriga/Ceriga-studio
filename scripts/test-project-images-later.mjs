import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';

// Project lists load without their images (they can add up to many megabytes); cards and exports fetch them later.
// Also covers notifications keeping the same list when a refresh shows nothing new.
const supabaseStub = { name: 'supabase-stub', setup(b) {
  b.onResolve({ filter: /\/supabaseClient$/ }, () => ({ path: 'supabase', namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const isSupabaseConfigured = true; export const getSupabase = () => globalThis.__supabase;', loader: 'js' }));
} };
const out = 'node_modules/.cache/test-project-images-later.mjs';
await build({ stdin: { contents: "export * from './src/app/lib/projectsDb'; export * as doc from './src/app/lib/projectDocument'; export { sameNotifications } from './src/app/data/notifications';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, plugins: [supabaseStub], logLevel: 'error' });
const { listProjects, withProjectImages, doc, sameNotifications } = await import(new URL('../' + out + '?t=' + Date.now(), import.meta.url));

// Browser FileReader, as the app uses it to turn a downloaded image into a data URL.
globalThis.FileReader ??= class { readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onload?.(); this.onloadend?.(); }, (e) => { this.error = e; this.onerror?.(e); }); } };
const REF = 'ceriga-image:';
const png = 'data:image/png;base64,iVBORw0KGgo=';
const rows = [
  { id: 'p1', user_id: 'owner-a', product_id: 'ts-001', name: 'Tee', garment_type: 'tshirt', flow_type: 'builder', progress: 40, current_step: 3, updated_at: '2026-12-12', created_at: '2026-12-01', state: { stateVersion: 1, prints: [{ src: REF + 'img1' }, { src: REF + 'img2' }], note: 'plain text' } },
  { id: 'p2', user_id: 'owner-a', product_id: 'ts-001', name: 'Empty', garment_type: 'tshirt', flow_type: 'builder', progress: 0, current_step: 0, updated_at: '2026-12-11', created_at: '2026-12-01', state: {} },
];
const downloads = [];
let listError = null, missing = new Set();
globalThis.__supabase = {
  from: () => ({ select: () => ({ order: async () => (listError ? { data: null, error: listError } : { data: structuredClone(rows), error: null }) }) }),
  storage: { from: () => ({ download: async (path) => { downloads.push(path); return missing.has(path) ? { data: null, error: { message: 'not found' } } : { data: new Blob([Uint8Array.from([137, 80, 78, 71])], { type: 'image/png' }), error: null }; } }) },
};

// The list itself downloads no images, keeps the references, and still upgrades the state like before.
const later = await listProjects({ images: 'later' });
assert.equal(downloads.length, 0, 'listing must not download images');
assert.deepEqual(later.map((p) => p.id), ['p1', 'p2']);
assert.equal(later[0].state.prints[0].src, REF + 'img1');
assert.equal(later[0].state.note, 'plain text');
assert.equal('stateVersion' in later[0].state, false, 'state is upgraded (version field removed) as with full loading');
assert.equal(doc.hasImageRefs(later[0].state), true);
assert.equal(doc.hasImageRefs(later[1].state), false);

// One card's images: downloaded from that owner's folder, swapped in, and not upgraded a second time.
const shown = await withProjectImages(later[0]);
assert.deepEqual(downloads.sort(), ['owner-a/img1', 'owner-a/img2']);
assert.match(shown.state.prints[0].src, /^data:image\/png;base64,/);
assert.equal(shown.state.note, 'plain text');
assert.equal(doc.hasImageRefs(shown.state), false);
assert.notEqual(shown, later[0], 'returns a new project; the listed one is unchanged');
assert.equal(later[0].state.prints[0].src, REF + 'img1');

// Nothing to fetch: same object back, no downloads. Local drafts (no owner) are left alone.
downloads.length = 0;
assert.equal(await withProjectImages(later[1]), later[1]);
const local = { ...later[0], user_id: undefined };
assert.equal(await withProjectImages(local), local);
assert.equal(downloads.length, 0);

// A missing image keeps its reference, so the design still saves and draws what it can.
missing = new Set(['owner-b/gone']);
const partly = await withProjectImages({ id: 'p3', user_id: 'owner-b', state: { prints: [{ src: REF + 'gone' }] } });
assert.equal(partly.state.prints[0].src, REF + 'gone');

// Default listing still downloads everything (used where every design is needed at once, e.g. packaging library).
downloads.length = 0; missing = new Set();
const full = await listProjects();
assert.match(full[0].state.prints[0].src, /^data:image\//);

// Saving a listed project keeps its references untouched (packing only stores data: images).
const packed = await doc.packProjectState(later[0].state, { has: async () => true, put: async () => { throw new Error('nothing new to store'); }, get: async () => undefined, keys: async () => [], remove: async () => {} });
assert.equal(packed.prints[1].src, REF + 'img2');

// Database errors surface instead of an empty list.
listError = { message: 'permission denied' };
await assert.rejects(listProjects({ images: 'later' }), { message: 'permission denied' });
listError = null;

// Hook wiring: lists use images: 'later' through one shared in-flight request; cards and exports fetch images.
const hook = fs.readFileSync('src/app/hooks/useProjects.ts', 'utf8');
assert.match(hook, /listProjects\(\{ images: 'later' \}\)/);
assert.match(hook, /inFlight \?\?=/);
assert.match(fs.readFileSync('src/app/components/studio/ProjectThumb.tsx', 'utf8'), /withProjectImages\(/);
const drop = fs.readFileSync('src/app/pages/DropDetail.tsx', 'utf8');
assert.match(drop, /dropSnapshot\(drop, await withImages\(\)/);
assert.match(drop, /pieces: \(await withImages\(\)\)/);
assert.match(fs.readFileSync('src/app/pages/Drafts.tsx', 'utf8'), /projectSnapshot\(await withProjectImages\(sharing\)/);

// Notifications: an unchanged refresh keeps the list; any visible change replaces it.
const n = (o = {}) => ({ id: 'n1', category: 'order', title: 'Shipped', body: 'On its way', createdAt: '2026-12-12T10:00:00Z', read: false, ...o });
assert.equal(sameNotifications([n()], [n()]), true);
assert.equal(sameNotifications([], []), true);
assert.equal(sameNotifications([n()], [n({ read: true })]), false);
assert.equal(sameNotifications([n()], [n(), n({ id: 'n2' })]), false);
assert.equal(sameNotifications([n()], [n({ title: 'Delivered' })]), false);
const ctx = fs.readFileSync('src/app/contexts/NotificationsContext.tsx', 'utf8');
assert.match(ctx, /NOTIFICATIONS_REFRESH_MS = 60_000/);
assert.match(ctx, /sameNotifications\(prev,next\)\?prev:next/);
assert.match(ctx, /addEventListener\('focus',refresh\)/);

console.log('PASS project lists load images later; cards and exports fetch them; saving keeps references; notifications refresh every minute and skip unchanged lists.');
