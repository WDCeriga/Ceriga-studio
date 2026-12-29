// Ceriga AI for factories: what is sent, how answers are checked, and who may ask.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { orderFacts, readJobCard, readPhotoCheck, jobCardPrompt } from '../shared/factoryAi.ts';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const facts = orderFacts({ product: 'Hoodie', specification: { gsm: 400, email: 'a@b.ie', customerName: 'A', storagePath: 'x/y', artwork: [{ id: '1', content: 'data:image/png;base64,AAAA', printMethod: 'DTG', widthCm: 28 }], notes: 'Wash first', fileName: 'studioArtwork-1.png', link: 'https://x.y' } });
assert.deepEqual(facts, { product: 'Hoodie', specification: { gsm: 400, artwork: [{ printMethod: 'DTG', widthCm: 28 }], notes: 'Wash first' } });
const card = readJobCard({ summary: ' A hoodie ', stages: [{ stage: 'sewing', title: 'Dikiş', steps: ['a', '', 'b'] }, { stage: 'bad', title: '', steps: ['x'] }, { stage: 'cutting', title: 'Kesim', steps: ['c'] }], watch: ['w'], missing: 'no' });
assert.deepEqual([card.summary, card.stages.map(item => item.stage), card.stages[1].steps, card.missing], ['A hoodie', ['cutting', 'sewing'], ['a', 'b'], []]);
assert.throws(() => readJobCard({ stages: [] }));
assert.deepEqual(readPhotoCheck({ summary: 's', points: [{ photo: 1, result: 'check', text: 'Logo is low' }, { photo: 9, result: 'check', text: 'x' }, { photo: 1, result: 'pass', text: 'x' }] }, 2).points, [{ photo: 1, result: 'check', text: 'Logo is low' }]);
assert.match(jobCardPrompt('tr'), /Turkish/);
console.log('PASS only garment facts are sent, and answers are cut to what the page can show.');

const db = await testDatabase(), [customer, factory, worker, rival] = Array.from({ length: 4 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const begin = (order, kind = 'card', key = 'en:1', start = true) => one('select factory_ai_begin($1,$2,$3,$4)', [order, kind, key, start]);
try {
  for (const id of [customer, factory, worker, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.ie']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,1000,'f@mail.ie')", [id]);
  await db.query("insert into manufacturer_team_members(manufacturer_id,user_id,role) values($1,$2,'staff')", [factory, worker]);
  await asAccount(db, customer);
  const order = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [{ id: 'b', kind: 'bulk', bySize: { m: 50 } }] }, specifications: { fit: 'relaxed' } }])).id;
  await root(); await db.exec('alter table orders disable trigger user');
  await db.query("update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now() where id=$1", [order, factory]);
  await db.exec('alter table orders enable trigger user');
  await asAccount(db, factory);
  assert.deepEqual(await begin(order, 'card', 'en:1', false), { result: null });
  const booked = await begin(order); assert.ok(booked.id); await assert.rejects(begin(order), /already working/);
  await root(); await db.query('update factory_ai_notes set result=$2 where id=$1', [booked.id, { summary: 'ok' }]);
  await asAccount(db, factory); assert.deepEqual((await begin(order)).result, { summary: 'ok' }); assert.equal(await one('select count(*)::int from (select factory_ai_begin($1,\'card\',\'en:1\')) x', [order]), 1);
  await assert.rejects(db.query('select * from factory_ai_notes'), /permission/);
  console.log('PASS one answer per order and version is made once and shared.');
  for (const id of [worker, rival, customer]) { await asAccount(db, id); await assert.rejects(begin(order), /denied/); }
  await root(); await db.exec('set role anon'); await assert.rejects(begin(order), /permission/); await db.exec('reset role');
  await db.query("insert into factory_ai_notes(manufacturer_id,order_id,kind,key,result) select $1,$2,'card','x'||n,'{}' from generate_series(1,60) n", [factory, order]);
  await asAccount(db, factory); await assert.rejects(begin(order, 'card', 'tr:1'), /60 times/); assert.ok((await begin(order)).result);
  console.log('PASS other factories, unassigned staff, customers and visitors are refused, and the daily limit holds.');
} finally { await db.close(); }
