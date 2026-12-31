// The recipient's name and phone reach the factory for the courier label, only once the quality check is approved.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount as sign } from './support/testDatabase.mjs';
const db = await testDatabase(), [customer, stranger, factory, other, helper, order] = Array.from({ length: 6 }, () => randomUUID());
const address = { firstName: 'Ana', lastName: 'Silva', email: 'ana@mail.test', phone: '+353 1 000 0000', address1: '1 Test Street', city: 'Dublin', postcode: 'D01', country: 'IE', instructions: 'Call me' };
const { email, instructions, ...label } = address;
const raw = async (sql, args = []) => { await db.exec("reset role; select set_config('request.jwt.claims','',false); set session_replication_role=replica"); await db.query(sql, args); await db.exec('set session_replication_role=origin'); };
const seen = async who => { await sign(db, who, who + '@mail.test'); return (await db.query('select contact_name,contact_email,contact_phone,delivery_address from account_orders where id=$1', [order])).rows[0]; };
const hidden = { contact_name: null, contact_email: null, contact_phone: null };
try {
  for (const id of [customer, stranger, factory, other, helper]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, other]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,$2,'active',true,100,'f@example.org')", [id, 'Factory ' + id.slice(0, 4)]);
  await raw("insert into manufacturer_team_members(manufacturer_id,user_id,role,permissions) values($1,$2,'staff',array['orders'])", [factory, helper]);
  await raw(`insert into orders(id,user_id,kind,product_name,status,status_label,assigned_manufacturer_id,factory_status,contact_name,contact_email,contact_phone,delivery_address,production_released_at)
    values($1,$2,'production','Hoodie','processing','x',$3,'quoted','Ana Silva','ana@mail.test','1',$4,now())`, [order, customer, factory, JSON.stringify(address)]);
  for (const status of ['not_submitted', 'pending_review', 'changes_required']) {
    await raw('update orders set qc_status=$2 where id=$1', [order, status]);
    assert.deepEqual(await seen(factory), { ...hidden, delivery_address: { country: 'IE' } }, status);
  }
  console.log('PASS before approval the factory sees only the country.');
  await raw("update orders set qc_status='approved' where id=$1", [order]);
  assert.deepEqual(await seen(factory), { ...hidden, delivery_address: label });
  assert.deepEqual((await seen(customer)).delivery_address, address);
  assert.deepEqual((await seen(helper))?.delivery_address ?? { country: 'IE' }, { country: 'IE' }, 'staff without shipping access');
  assert.equal(await seen(other), undefined); assert.equal(await seen(stranger), undefined);
  console.log('PASS after approval it sees name and phone, never email or notes; other people see nothing new.');
} finally { await db.close?.(); }
