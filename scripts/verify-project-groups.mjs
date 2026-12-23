// Groups on the Projects page: a project sits in one group at most, moves keep order, and nothing is lost.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const stub = { name: 'stub', setup(b) {
  b.onResolve({ filter: /AuthContext|supabaseClient|friendlyError|^sonner$|^react$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `
    export const useAuth=()=>({user:{id:'u1'},authReady:true}),getSupabase=()=>globalThis.fakeDb,isSupabaseConfigured=true,friendlyError=(e,m)=>m,
    toast={error:(m)=>globalThis.toasts.push(m)},useState=(v)=>[v,()=>{}],useEffect=(run)=>{run()},useCallback=(f)=>f;` }));
} };
const out = await build({ entryPoints: ['src/app/lib/projectGroups.ts'], bundle: true, write: false, format: 'esm', plugins: [stub] });
globalThis.toasts = [];
globalThis.localStorage = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
/** A small stand-in for the two tables; `fail` makes every write answer with that error. */
const tables = { project_groups: [], project_group_items: [] };
let fail = null, gone = false;
globalThis.fakeDb = { from(name) {
  const key = name === 'project_groups' ? 'id' : 'project_id', where = [];
  let act = () => tables[name].filter((r) => where.every((w) => w(r))), write = false;
  const q = {
    select: () => q, order: () => q,
    eq: (k, v) => { where.push((r) => r[k] === v); return q; }, in: (k, v) => { where.push((r) => v.includes(r[k])); return q; },
    insert: (r) => q.upsert(r),
    upsert: (r) => { write = true; act = () => { for (const row of [r].flat()) { tables[name] = tables[name].filter((x) => x[key] !== row[key]); tables[name].push(row); } }; return q; },
    update: (p) => { write = true; const rows = act; act = () => rows().forEach((r) => Object.assign(r, p)); return q; },
    delete: () => { write = true; const rows = act; act = () => { const out = rows(); tables[name] = tables[name].filter((r) => !out.includes(r)); if (name === 'project_groups') tables.project_group_items = tables.project_group_items.filter((i) => !out.some((g) => g.id === i.group_id)); }; return q; },
    then: (ok) => ok(gone ? { error: { code: 'PGRST205' } } : write && fail ? { error: fail } : { data: act(), error: null }),
  };
  return q;
} };
const { withMoved, useProjectGroups } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
const g = (id, projectIds) => ({ id, name: id, projectIds, createdAt: '1', updatedAt: '1' });
const start = [g('a', ['p1', 'p2']), g('b', ['p3'])];
const moved = withMoved(start, ['p2', 'p4', 'p4'], 'b', '2');
assert.deepEqual(moved.map((x) => x.projectIds), [['p1'], ['p3', 'p2', 'p4']]);
assert.deepEqual(moved.map((x) => x.updatedAt), ['2', '2']);
assert.deepEqual(start[0].projectIds, ['p1', 'p2'], 'the list it was given is unchanged');
assert.deepEqual(withMoved(moved, ['p2', 'p3'], null).map((x) => x.projectIds), [['p1'], ['p4']]);
assert.equal(withMoved(start, ['p1'], 'a')[0], start[0], 'already there: nothing changes');
const all = withMoved(withMoved(moved, ['p1'], 'b'), ['p3'], 'a').flatMap((x) => x.projectIds);
assert.equal(new Set(all).size, all.length, 'no project is in two groups');

// Saving to the account.
const tick = () => new Promise((done) => setTimeout(done, 5));
const [p1, p2, p3] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const use = () => useProjectGroups();
gone = true; // Before the tables exist, groups stay on this device…
use(); await tick();
const early = await use().create('Early', [p3]);
assert.equal(use().groups[0].device, true);
assert.equal(tables.project_groups.length, 0);
gone = false; // …and move to the account once they do.
for (let visit = 0; visit < 3; visit += 1) { use(); await tick(); }
assert.deepEqual(tables.project_groups.map((r) => r.name), ['Early']);
assert.deepEqual(tables.project_group_items.map((r) => [r.project_id, r.group_id]), [[p3, early.id]]);
assert(!use().groups[0].device);
const made = await use().create('  Client  ', [p1, p2]);
assert.equal(tables.project_groups.find((r) => r.id === made.id).name, 'Client');
await use().move([p1], early.id);
assert.equal(tables.project_group_items.filter((r) => r.project_id === p1).length, 1);
assert.equal(tables.project_group_items.find((r) => r.project_id === p1).group_id, early.id);
await use().move([p2], null);
assert(!tables.project_group_items.some((r) => r.project_id === p2));
await use().rename(made.id, 'Renamed');
assert.equal(tables.project_groups.find((r) => r.id === made.id).name, 'Renamed');
fail = { code: '500' };
const shown = JSON.stringify(use().groups);
assert.equal(await use().rename(made.id, 'Lost'), false);
assert.equal(await use().create('Lost', []), null);
assert.equal(await use().move([p2], made.id), false);
await tick();
assert.equal(JSON.stringify(use().groups.map(({ id, name, projectIds }) => [id, name, projectIds]).sort()), JSON.stringify(JSON.parse(shown).map(({ id, name, projectIds }) => [id, name, projectIds]).sort()), 'a failed save puts everything back');
assert.equal(toasts.length, 3, 'and says so each time');
fail = null;
await use().remove(early.id);
assert(!tables.project_groups.some((r) => r.id === early.id) && !tables.project_group_items.some((r) => r.group_id === early.id));

const migration = readFileSync('supabase/migrations/20261223090000_project_groups.sql', 'utf8').replaceAll('\r\n', '\n').trim();
assert(readFileSync('supabase/schema.sql', 'utf8').replaceAll('\r\n', '\n').includes(migration), 'schema.sql carries the same tables');
const thumb = readFileSync('src/app/components/studio/ProjectThumb.tsx', 'utf8');
assert(!thumb.slice(thumb.indexOf('export function projectTypeLabel')).includes('<img'), 'the line under a card is words, never a second picture');
console.log('Project groups: one group per project, moves and undo keep every project, schema matches.');
