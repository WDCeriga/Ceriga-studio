// Measured sizes against a private copy of the database: only the factory making the order, only numbers, carried to the next report.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, factory, rival] = Array.from({ length: 3 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
try {
  for (const id of [customer, factory, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.ie']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,1000,'f@mail.ie')", [id]);
  await asAccount(db, customer);
  const order = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [{ id: 'b', kind: 'bulk', targetTotal: 10, bySize: { m: 10 } }] } }])).id;
  await root(); await db.exec('alter table orders disable trigger user');
  await db.query(`update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),selected_price_option_id='b',price_options='[{"id":"b","totalUnits":10}]' where id=$1`, [order, factory]);
  await db.exec('alter table orders enable trigger user');
  await asAccount(db, factory);
  const report = await one("select qc_action($1,'start_report','{}')", [order]);
  const save = values => db.query('select qc_save_measurements($1,$2,$3::jsonb)', [order, report, JSON.stringify(values)]);
  const read = async () => { await root(); const v = await one('select measurements from qc_inspections where order_id=$1 order by report_version desc limit 1', [order]); await asAccount(db, factory); return v; };
  await save({ chestWidth: { m: '55.2' } }); assert.deepEqual(await read(), { chestWidth: { m: '55.2' } });
  for (const bad of [{ chestWidth: { m: 'big' } }, { chestWidth: '55' }, [1]]) await assert.rejects(save(bad), /as numbers/);
  await asAccount(db, rival); await assert.rejects(save({}), /denied/); await asAccount(db, customer); await assert.rejects(save({}), /denied/);
  console.log('PASS only the factory making the order saves measured sizes, and only numbers.');
  await root(); await db.exec('alter table qc_inspections disable trigger qc_guard_write; alter table qc_inspections drop constraint qc_report_shape');
  await db.query("update qc_inspections set qc_status='changes_required',result='submitted',submitted_at=now(),production_summary='x',has_issues=false,manufacturer_confirmed=true,photo_ids='[\"a\"]' where id=$1", [report]);
  await db.exec('alter table qc_inspections enable trigger qc_guard_write'); await asAccount(db, factory);
  await assert.rejects(save({}), /no longer editable/);
  await one("select qc_action($1,'start_report','{}')", [order]); assert.deepEqual(await read(), { chestWidth: { m: '55.2' } });
  console.log('PASS a sent report is fixed, and its correction starts from the same sizes.');
} finally { await db.close(); }
