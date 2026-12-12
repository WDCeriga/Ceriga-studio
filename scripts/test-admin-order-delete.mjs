import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db=await testDatabase();
const buyer='11111111-1111-1111-1111-111111111111',factory='22222222-2222-2222-2222-222222222222',admin='33333333-3333-3333-3333-333333333333';
const reset=()=>db.exec("reset role;select set_config('request.jwt.claims','{}',false)");
const remove=id=>db.query('select public.admin_delete_order($1) result',[id]);
const linked=['order_shipping_amendments','order_freight_selections','order_logistics_events','order_freight_quotes'];
async function fixture(name){
  await reset();
  const id=(await db.query("insert into orders(user_id,kind,product_name,garment_type,status,status_label) values($1,'production',$2,'T-shirt','submitted','Submitted') returning id",[buyer,name])).rows[0].id;
  const quote=(await db.query("insert into order_freight_quotes(order_id,option_id,manufacturer_id,tier_snapshot,source,terms,created_by)values($1,'sample',$2,'{}','manufacturer','{}',$3)returning id",[id,factory,admin])).rows[0].id;
  await db.query("insert into order_freight_selections(order_id,option_id,quote_id,selected_by)values($1,'sample',$2,$3)",[id,quote,admin]);
  await db.query("insert into order_shipping_amendments(order_id,quote_id,reason,approved_by)values($1,$2,'Fixture amendment',$3)",[id,quote,admin]);
  // Isolated fixture only: include legacy logistics history without running a paid shipping workflow.
  await db.exec('alter table order_logistics_events disable trigger freight_logistics_progression_guard');
  await db.query("insert into order_logistics_events(id,order_id,status,details,created_by)values(gen_random_uuid(),$1,'collection_scheduled','{}',$2)",[id,admin]);
  await db.exec('alter table order_logistics_events enable trigger freight_logistics_progression_guard');
  return id;
}
async function counts(id){await reset();return Promise.all(linked.map(async table=>(await db.query('select count(*)::int n from '+table+' where order_id=$1',[id])).rows[0].n));}
try{
  for(const [id,email]of [[buyer,'buyer@example.invalid'],[factory,'factory@example.invalid'],[admin,'owner@ceriga.io']])await db.query('insert into auth.users(id,email)values($1,$2)',[id,email]);
  const target=await fixture('Delete test'),untouched=await fixture('Other order');
  await asAccount(db,admin,'owner@ceriga.io');
  await assert.rejects(db.query('delete from order_freight_quotes where order_id=$1',[target]),/immutable/);
  await assert.rejects(db.query("update order_freight_quotes set terms='{}' where order_id=$1",[target]),/immutable/);
  await asAccount(db,buyer);await assert.rejects(remove(target),/Superadmin/);
  await asAccount(db,factory);await assert.rejects(remove(target),/Superadmin/);
  await asAccount(db,admin,'owner@ceriga.io.attacker.invalid');await assert.rejects(remove(target),/Superadmin/);
  assert.deepEqual(await counts(target),[1,1,1,1]);
  await asAccount(db,admin,'owner@ceriga.io');assert.equal((await remove(target)).rows[0].result,target);
  assert.deepEqual(await counts(target),[0,0,0,0]);assert.deepEqual(await counts(untouched),[1,1,1,1]);
  assert.equal((await db.query('select count(*)::int n from orders where id=$1',[target])).rows[0].n,0);
  await asAccount(db,admin,'owner@ceriga.io');await assert.rejects(remove(target),/Order not found/);
  const paid=await fixture('Paid order');
  await db.query("insert into order_verified_payments(order_id,provider_event_id,option_id,amount_cents,currency,provider_paid_at)values($1,'verified-fixture','sample',1000,'EUR',now())",[paid]);
  await asAccount(db,admin,'owner@ceriga.io');await assert.rejects(remove(paid),/verified payments/);
  assert.deepEqual(await counts(paid),[1,1,1,1]);
  assert.equal((await db.query('select count(*)::int n from order_verified_payments where order_id=$1',[paid])).rows[0].n,1);
  const blocked=await fixture('Block deletion');
  await db.exec("create function delete_failure_fixture()returns trigger language plpgsql as $$begin if old.product_name='Block deletion'then raise exception 'Fixture deletion failure';end if;return old;end$$;create trigger delete_failure_fixture before delete on orders for each row execute function delete_failure_fixture();");
  await asAccount(db,admin,'owner@ceriga.io');await assert.rejects(remove(blocked),/Fixture deletion failure/);
  assert.deepEqual(await counts(blocked),[1,1,1,1]);
  await db.exec(await fs.readFile('supabase/migrations/20261125010000_admin_order_freight_delete.sql','utf8'));
  await db.exec(await fs.readFile('supabase/migrations/20261125010000_admin_order_freight_delete.sql','utf8'));
  assert.equal((await db.query("select has_function_privilege('anon','public.admin_delete_order(uuid)','execute') allowed")).rows[0].allowed,false);
  console.log('PASS admin deletes freight-linked orders atomically; unrelated orders, verified payments and failed-deletion records remain; full-email admin authorization, missing orders, anonymous denial and repeatable migration checked.');
}finally{await db.close();}
