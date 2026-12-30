// Where the days go, against a private copy of the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount as sign } from './support/testDatabase.mjs';
const db = await testDatabase(), [customer, factory, rival, boss] = Array.from({ length: 4 }, () => randomUUID());
const asAccount = (base, id) => sign(base, id, id + '@mail.test');
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const ago = n => new Date(Date.now() - n * 864e5).toISOString();
const days = s => Math.round((Date.parse(s.to ?? new Date().toISOString()) - Date.parse(s.from)) / 864e5);
try {
  for (const id of [customer, factory, rival, boss]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [id]);
  await db.query('insert into superadmin_emails(email) values($1)', [boss + '@mail.test']);
  const make = async (o, stages = [], sample = false) => {
    await root(); await db.exec('set session_replication_role=replica'); const id = randomUUID();
    await db.query(`insert into orders(id,user_id,kind,product_name,status,status_label,assigned_manufacturer_id,selected_price_option_id,price_options,qc_status,created_at,offer_issued_at,production_released_at,fully_dispatched_at,delivery_confirmed_at,completed_at)
      values($1,$2,'production',$3,$4,'x',$5,'a',$6,$7,$8,$9,$10,$11,$12,$13)`, [id, customer, o.title ?? 'Hoodie', o.status, factory, JSON.stringify([{ id: 'a', kind: sample ? 'sample' : 'bulk' }]), o.qc ?? 'not_submitted', ...[o.made, o.offer, o.released, o.sent, o.confirmed, o.closed].map(n => n == null ? null : ago(n))]);
    let version = 0; for (const [stage, n] of stages) await db.query('insert into order_production_updates(order_id,manufacturer_id,submitted_by,version,stage,created_at) values($1,$2,$2,$3,$4,$5)', [id, factory, ++version, stage, ago(n)]);
    await db.exec('set session_replication_role=origin'); return id;
  };
  const read = async (id, who = boss) => { await asAccount(db, who); return one('select order_step_days($1)', [id]); };

  const whole = await make({ status: 'completed', made: 60, offer: 55, released: 45, sent: 15, confirmed: 5, closed: 5, qc: 'approved' }, [['preparation', 44], ['cutting_sewing', 35], ['cutting_sewing', 30], ['finishing', 24], ['quality_control', 20]]);
  assert.deepEqual((await read(whole)).map(s => [s.step, days(s)]), [['price', 5], ['approval', 10], ['preparation', 10], ['cutting_sewing', 11], ['finishing', 4], ['quality', 5], ['transit', 10]]);
  assert.deepEqual((await read(whole, factory)).map(s => s.step), ['preparation', 'cutting_sewing', 'finishing', 'quality', 'transit'], 'a factory sees only its own part');
  for (const who of [customer, rival]) await assert.rejects(read(whole, who), /denied/);
  console.log('PASS every day of an order lands on one step, and only Ceriga and its factory can read it.');

  const skipped = await make({ status: 'processing', made: 20, offer: 18, released: 12 }, [['finishing', 3]]);
  const open = await read(skipped); assert.deepEqual(open.map(s => [s.step, days(s), s.to === null]), [['price', 2, false], ['approval', 6, false], ['preparation', 9, false], ['finishing', 3, true]]);
  const odd = await read(await make({ status: 'processing', made: 5, offer: 8, released: 9 })); assert.ok(odd.every(s => days(s) >= 0), 'never a negative day'); assert.equal(odd.at(-1).step, 'preparation');
  const auto = await read(await make({ status: 'completed', made: 40, offer: 39, released: 38, sent: 20, closed: 6, qc: 'approved' })); assert.equal(auto.at(-1).sure, false);
  assert.deepEqual(await read(await make({ status: 'admin_draft', made: 3 })), []);
  console.log('PASS skipped steps, odd dates and orders that closed themselves are handled.');

  assert.equal(open[0].usual, null, 'too few orders to call anything usual');
  for (const n of [1, 2]) await make({ status: 'completed', made: 60, offer: 50, released: 45, sent: 15, confirmed: 5 + n, closed: 4, qc: 'approved' }, [['cutting_sewing', 35], ['finishing', 24], ['quality_control', 20]]);
  assert.equal(Number((await read(whole)).find(s => s.step === 'cutting_sewing').usual), 11);
  await make({ status: 'processing', title: 'Stuck tee', made: 90, offer: 80, released: 70 }, [], true);
  await asAccount(db, boss); const all = await one('select admin_step_days()');
  assert.equal(all.now[0].title, 'Stuck tee'); assert.equal(all.now[0].step, 'preparation'); assert.ok(all.now.length <= 5);
  assert.equal(Number(all.bulk.find(s => s.step === 'transit').orders), 3, 'an unconfirmed delivery is left out'); assert.equal(Number(all.sample.find(s => s.step === 'price').days), 10);
  await asAccount(db, factory); await assert.rejects(db.query('select admin_step_days()')); await assert.rejects(db.query('select * from order_step_usual(true)'), /permission/);
  console.log('PASS usual times need three orders, samples and bulk stay apart, and the longest wait comes first.');
} finally { await db.close?.(); }
