// Pictures and people on the factory's pages, against a private copy of the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, factory, worker, rival] = Array.from({ length: 4 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
try {
  for (const id of [customer, factory, worker, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.ie']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,1000,'f@mail.ie')", [id]);
  await db.query("insert into manufacturer_team_members(manufacturer_id,user_id,role) values($1,$2,'staff')", [factory, worker]);
  const make = async () => { await asAccount(db, customer); return (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [{ id: 'b', kind: 'bulk', bySize: { M: 10 } }] } }])).id; };
  const mine = await make(), other = await make();
  await root(); await db.exec('alter table orders disable trigger user');
  for (const [order, owner] of [[mine, factory], [other, rival]]) await db.query("update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now() where id=$1", [order, owner]);
  await db.exec('alter table orders enable trigger user');
  const file = async (order, owner, name) => { await db.query('alter table orders disable trigger user'); await db.query("update orders set quote_request=coalesce(quote_request,'{}')||jsonb_build_object('storagePaths',coalesce(quote_request->'storagePaths','[]')||to_jsonb($2::text)) where id=$1", [order, customer + '/' + order + '/' + name]); await db.query('alter table orders enable trigger user'); await db.query('insert into factory_order_documents(order_id,manufacturer_id,storage_path,purpose) values($1,$2,$3,$4)', [order, owner, customer + '/' + order + '/' + name, 'production']); return one('select id from factory_order_documents where order_id=$1 and storage_path like $2', [order, '%' + name]); };
  const cover = await file(mine, factory, 'submitted-mockup-front.png'), techpack = await file(mine, factory, 'pack.pdf'), theirs = await file(other, rival, 'submitted-mockup-front.png');

  await asAccount(db, factory);
  let floor = await one('select factory_floor()');
  assert.deepEqual(floor.covers, { [mine]: cover }); assert.equal(floor.canAssign, true);
  assert.deepEqual(floor.team.map(person => [person.id, person.me]).sort(), [[factory, true], [worker, false]].sort());
  assert.equal(await one('select factory_authorize_order_cover($1,$2)', [mine, cover]), factory);
  await assert.rejects(one('select factory_authorize_order_cover($1,$2)', [mine, techpack]), /denied/);
  await assert.rejects(one('select factory_authorize_order_cover($1,$2)', [other, theirs]));
  console.log('PASS a factory gets the front picture of its own orders only, and only pictures through the small-picture door.');

  await asAccount(db, worker);
  floor = await one('select factory_floor()'); assert.deepEqual([floor.covers, floor.people, floor.canAssign], [{}, {}, false]);
  await assert.rejects(one('select factory_authorize_order_cover($1,$2)', [mine, cover]));
  await asAccount(db, factory); await one('select factory_team_assign_order($1,$2,true)', [worker, mine]);
  assert.deepEqual((await one('select factory_floor()')).people, { [mine]: [worker] });
  await asAccount(db, worker); floor = await one('select factory_floor()'); assert.deepEqual([floor.covers, floor.people], [{ [mine]: cover }, { [mine]: [worker] }]);
  console.log('PASS staff see an order and its picture once it is given to them.');
  await asAccount(db, customer); await assert.rejects(one('select factory_floor()'), /denied/);
  await root(); await db.exec('set role anon'); await assert.rejects(one('select factory_floor()'), /permission/); await db.exec('reset role');
  console.log('PASS customers and visitors get nothing.');
} finally { await db.close(); }
