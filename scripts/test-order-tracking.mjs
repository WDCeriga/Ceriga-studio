// Tracking numbers: how they are read, and who may correct one after the parcel has left.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount as sign } from './support/testDatabase.mjs';
import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['src/app/lib/tracking.ts'], bundle: true, format: 'esm', write: false });
const { readTracking, trackingLine, guessCourier, looksWrong } = await import('data:text/javascript,' + encodeURIComponent(outputFiles[0].text));

assert.equal(trackingLine('dhl', '', ' 1234 567 890 '), 'DHL 1234567890'); assert.equal(trackingLine('dhl', '', ''), null); assert.equal(trackingLine('', '', '1234567890'), null);
assert.equal(trackingLine('other', 'Cainiao', 'lp00123456789012'), 'Cainiao · LP00123456789012'); assert.equal(trackingLine('other', 'Our own van', ''), 'Our own van'); assert.equal(trackingLine('other', 'Van', 'abc'), null);
for (const [id, number] of [['dhl', '1234567890'], ['fedex', '123456789012'], ['ups', '1Z999AA10123456784'], ['sf', 'SF1234567890123'], ['ems', 'EA123456789CN'], ['yun', 'YT2412345678901234'], ['dpd', '12345678901234'], ['royalmail', 'AB123456789GB']]) {
  const parcel = readTracking(trackingLine(id, '', number)); assert.equal(parcel.courier, id); assert.equal(parcel.number, number); assert.ok(parcel.url.startsWith('https://') && parcel.url.includes(number), id); assert.equal(looksWrong(id, number), false);
}
assert.deepEqual(['1Z999AA10123456784', 'SF1234567890123', 'EA123456789CN', '1234567890', '123456789012'].map(guessCourier), ['ups', 'sf', 'ems', 'dhl', null]);
assert.equal(looksWrong('ups', '1234567'), true);
// What older orders hold.
assert.equal(readTracking('DHL: 1234567890').number, '1234567890'); assert.ok(readTracking('123456789012').url); assert.equal(readTracking('Handed to driver at gate').url, null); assert.equal(readTracking('Handed to driver at gate').name, 'Handed to driver at gate');
assert.equal(readTracking('SF1234567890123').courier, 'sf'); assert.equal(readTracking('Cainiao · LP00123456789012').name, 'Cainiao');
console.log('PASS every courier line reads back the same, opens a page, and old notes stay notes.');

const db = await testDatabase(), [customer, factory, rival, boss, order, inspection, release] = Array.from({ length: 7 }, () => randomUUID());
const as = id => sign(db, id, id + '@mail.test'), root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)"), rows = async (sql, args) => (await db.query(sql, args)).rows;
const set = async (who, line) => { await as(who); return (await rows('select order_tracking_set($1,$2) v', [order, line]))[0].v; };
try {
  for (const id of [customer, factory, rival, boss]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [id]);
  await db.query('insert into superadmin_emails(email) values($1)', [boss + '@mail.test']);
  await db.exec('set session_replication_role=replica');
  await db.query(`insert into orders(id,user_id,kind,product_name,status,status_label,assigned_manufacturer_id,qc_status,tracking,production_released_at,factory_status) values($1,$2,'production','Hoodie','shipping','Shipped',$3,'approved','DHL 1234567890',now(),'in_production')`, [order, customer, factory]);
  await db.query(`insert into qc_shipment_releases(id,order_id,inspection_id,quantity,reason,approved_by,dispatched_at,tracking) values($1,$2,$3,10,'x',$4,now(),'DHL 1234567890')`, [release, order, inspection, boss]);
  await db.exec('set session_replication_role=origin');
  assert.equal(await set(factory, ' DHL  9999999999 '), 'DHL 9999999999');
  await root(); assert.deepEqual((await rows('select o.tracking a,r.tracking b from orders o join qc_shipment_releases r on r.order_id=o.id where o.id=$1', [order]))[0], { a: 'DHL 9999999999', b: 'DHL 9999999999' });
  assert.equal(await set(boss, 'FedEx 123456789012'), 'FedEx 123456789012'); await set(factory, 'FedEx 123456789012');
  await root(); assert.deepEqual((await rows("select title,body from brand_notifications where user_id=$1 order by created_at", [customer])), [{ title: 'New tracking number', body: 'Tracking: DHL 9999999999' }, { title: 'New tracking number', body: 'Tracking: FedEx 123456789012' }], 'saving the same number again tells nobody');
  for (const who of [customer, rival]) await assert.rejects(set(who, 'DHL 1111111111'), /denied/);
  for (const bad of ['', 'x', '<b>1</b>', 'see https://example.com']) await assert.rejects(set(factory, bad), /Enter the courier/);
  await root(); await db.exec('set session_replication_role=replica'); await db.query("update orders set status='completed' where id=$1", [order]); await db.exec('set session_replication_role=origin');
  await assert.rejects(set(factory, 'DHL 1111111111'), /on its way/);
  console.log('PASS the factory and Ceriga can correct a number on its way, the customer hears once, nobody else can.');
} finally { await db.close?.(); }
