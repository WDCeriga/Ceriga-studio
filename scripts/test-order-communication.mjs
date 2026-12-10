import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
import { shippingFixture, selectTestShipping } from './support/shippingFixture.mjs';

const db = await testDatabase();
const buyer = randomUUID(), factory = randomUUID(), outsider = randomUUID(), admin = randomUUID();
const actor = id => asAccount(db, id, id === admin ? 'owner@ceriga.io' : 'account@example.invalid');
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const category = 'general';
const pdf = [{ type: 'application/pdf', data: Buffer.from('%PDF-1.5 test attachment').toString('base64') }];
const proposal = { field: 'quantity', current: '6', proposed: '12' };
let order;
const history = scope => value('select public.order_communication_history($1,$2) result', [order,scope]);
const attachment = (id,scope) => value('select public.order_communication_attachment($1,0,$2) result',[id,scope]);
const mutate = (scope, action, id, version, body = 'Test message', options = {}) =>
  value('select public.order_communication_localized_action($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result',
    [order, scope, action, id, version, body, options.category ?? category,
      options.proposal ? JSON.stringify(options.proposal) : null, JSON.stringify(options.files ?? []), options.share ?? false, options.language ?? null]);
try {
  await db.query("insert into auth.users(id,email) values($1,'buyer@example.invalid'),($2,'factory@example.invalid'),($3,'outsider@example.invalid'),($4,'owner@ceriga.io')",[buyer,factory,outsider,admin]);
  await db.query("update public.profiles set role='manufacturer' where id in($1,$2)",[factory,outsider]);
  await db.query("insert into public.manufacturer_profiles(user_id,factory_name,status,onboarding_complete) values($1,'Factory A','active',true),($2,'Factory B','active',true)",[factory,outsider]);
  await db.exec(await fs.readFile('supabase/migrations/20261112090000_order_communication.sql','utf8'));
  const quoteMigration = await fs.readFile('supabase/migrations/20261113090000_quotation_category_requests.sql','utf8');
  await db.exec(quoteMigration);
  await db.exec(quoteMigration);
  const extension = await fs.readFile('supabase/migrations/20261116120000_extend_order_communication.sql','utf8');
  await db.exec(extension);
  await db.exec(extension);
  await db.exec(await fs.readFile('supabase/migrations/20261117121500_order_communication_language.sql','utf8'));
  const refreshMigration=await fs.readFile('supabase/migrations/20261204020000_prequote_communication_requests.sql','utf8');await db.exec(refreshMigration);await db.exec(refreshMigration);const queueMigration=await fs.readFile('supabase/migrations/20261207010000_customer_request_queue_views.sql','utf8');await db.exec(queueMigration);await db.exec(queueMigration);
  await actor(buyer);
  order = (await value('select public.create_customer_order($1) result',[JSON.stringify({
    kind:'production',product_name:'Communication fixture',garment_type:'T-shirts',
    order_quantities:{sample:{id:'sample',kind:'sample',targetTotal:6,bySize:{m:6}},bulkRuns:[]}
  })])).id;
  assert.deepEqual(await history('customer'), []);
  await actor(admin);
  await db.query('select public.assign_order_manufacturer($1,$2,current_date+2)',[order,factory]);
  await db.exec('reset role;begin');
  const suggestion=randomUUID();await actor(factory);await mutate('manufacturer','submit',suggestion,0,'Could we use cotton instead?',{category:'fabric',proposal:{field:'material',kind:'request'}});
  let suggestionHistory=await history('manufacturer');assert.deepEqual(suggestionHistory[0].events.at(-1).proposal,{field:'material',kind:'request'});
  await actor(admin);await mutate('admin','approve',suggestion,1,'Would you prefer cotton?',{proposal:{field:'material',kind:'request'}});
  await actor(buyer);await mutate('customer','accept',suggestion,4,'Yes, please');
  await db.exec('reset role;rollback');await actor(admin);

  const id = randomUUID();
  await actor(factory);
  await assert.rejects(mutate('manufacturer','submit',randomUUID(),0,'Invalid attachment',{files:[{type:'image/png',data:pdf[0].data}]}),/Use PNG/);
  await mutate('manufacturer','draft',id,0,'Draft',{files:pdf});
  await mutate('manufacturer','submit',id,1,'印花面积是多少？',{category:'quotation',language:'zh-CN'});
  await assert.rejects(mutate('manufacturer','submit',id,1),/changed/);
  const source = (await history('manufacturer'))[0].events.at(-1);
  assert.equal(source.body, '印花面积是多少？');
  assert.equal(source.language, 'zh-CN');
  assert.deepEqual(source.files,['application/pdf']);
  await actor(outsider);
  await assert.rejects(history('manufacturer'),/access denied/);
  await assert.rejects(mutate('manufacturer','submit',randomUUID(),0),/access denied/);
  await assert.rejects(value('select public.order_communication_queue() result'),/access denied/);
  assert.equal(await attachment(source.id,'manufacturer'),null);
  assert.equal(await value('select count(*)::int result from public.order_communication_events'),0);
  await actor(buyer);
  assert.deepEqual(await history('customer'),[]);
  assert.equal(await attachment(source.id,'customer'),null);
  await assert.rejects(mutate('customer','reply',id,2),/unavailable/);
  await actor(admin);
  assert.equal((await value('select public.order_communication_queue() result')).pending,1);
  {
    // Tabs, search, request type and sort used by the superadmin Customer requests page.
    const queue = (args) => value('select public.order_communication_queue($1,$2,$3,$4,$5) result', args);
    const needs = await queue([0,'needs_review','','all','priority']);
    assert.equal(needs.total,1);assert.equal(needs.counts.needs_review,1);assert.equal(needs.counts.awaiting_brand,0);assert.equal(needs.counts.all,1);
    assert.equal(needs.rows[0].order_id,order);assert.ok(needs.rows[0].product_name);assert.ok(needs.rows[0].order_stage);
    assert.equal((await queue([0,'awaiting_brand','','all','newest'])).rows.length,0,'Empty tab returns no rows');
    assert.equal((await queue([0,'all','no-such-request','all','oldest'])).total,0,'Search filters rows');
    assert.equal((await queue([0,'all','','colour','priority'])).total,0,'Request type filters rows');
    assert.equal((await queue([0,'all',order.slice(0,8),'all','priority'])).total,1,'Search matches the order reference');
    await assert.rejects(queue([0,'everything','','all','priority']),/Invalid customer request filter/);
    await assert.rejects(queue([0,'all','','all','random']),/Invalid customer request filter/);
    await assert.rejects(queue([-1,'all','','all','priority']),/Invalid customer request filter/);
  }
  await mutate('admin','request_clarification',id,2,'What dimensions are needed?');
  await actor(factory);
  await mutate('manufacturer','clarify',id,3,'Need print area',{files:pdf});
  await actor(admin);
  await assert.rejects(mutate('admin','approve',id,4,'Email factory@private.example'),/Remove email/);
  await mutate('admin','approve',id,4,'What print area should we use?',{share:true,language:'en'});
  await actor(buyer);
  const delivered = (await history('customer'))[0];
  assert.equal(delivered.events.length,1);
  assert.equal(delivered.events[0].body,'What print area should we use?');
  assert.equal(delivered.events[0].language,'en');
  assert.deepEqual(await attachment(delivered.events[0].id,'customer'),pdf[0]);
  await mutate('customer','reply',id,7,'Private original customer reply',{files:pdf});
  await actor(factory);
  const waiting = (await history('manufacturer'))[0];
  assert.equal(waiting.status,'awaiting_customer');
  await actor(admin);
  { const q=await value("select public.order_communication_queue(0,'awaiting_brand','','all','priority') result"); assert.equal(q.counts.awaiting_brand+q.counts.needs_review,1); }
  await actor(factory);
  assert.ok(!JSON.stringify(waiting).includes('Private original'));
  await actor(admin);
  const raw = (await history('admin'))[0].events.at(-1);
  await actor(factory);
  assert.equal(await attachment(raw.id,'manufacturer'),null);
  await actor(admin);
  await mutate('admin','share_reply',id,8,'Use a 20 cm print area');
  await actor(factory);
  const resolved = (await history('manufacturer'))[0];
  assert.equal(resolved.status,'resolved');
  await actor(admin);
  { const q=await value("select public.order_communication_queue(0,'resolved','','all','newest') result"); assert.equal(q.total,1); assert.equal(q.rows[0].status,'resolved'); assert.equal(q.counts.needs_review,0); }
  await actor(factory);
  assert.equal(resolved.events.at(-1).body,'Use a 20 cm print area');
  assert.deepEqual(resolved.events.at(-1).files,[]);
  await mutate('manufacturer','follow_up',id,resolved.version,'Can we confirm the print placement too?');
  await actor(buyer);
  assert.ok(!(await history('customer')).find(r=>r.id===id).events.some(e=>e.body.includes('placement')));
  await actor(admin);
  const followUp = (await history('admin')).find(r=>r.id===id);
  assert.equal(followUp.events.find(e=>e.action==='share_reply').reviewer,admin);
  await mutate('admin','approve',id,followUp.version,'Where should the print sit?');
  await actor(buyer);
  assert.equal((await history('customer')).find(r=>r.id===id).events.at(-1).body,'Where should the print sit?');
  await actor(factory);
  const reject = randomUUID();
  await mutate('manufacturer','submit',reject,0);
  const formal = randomUUID();
  await mutate('manufacturer','submit',formal,0,'Proposed MOQ',{proposal,category:'moq'});
  await actor(admin);
  await mutate('admin','reject',reject,1,'Request declined');
  await mutate('admin','approve',formal,1,'Can you accept a different MOQ?',{proposal});
  await actor(buyer);
  await mutate('customer','reply',formal,4,'Does this apply to samples?');
  await actor(admin);
  await mutate('admin','share_reply',formal,5,'The customer asked whether this applies to samples.');
  await actor(factory);
  await mutate('manufacturer','clarify',formal,6,'It applies only to bulk production.');
  await actor(admin);
  await mutate('admin','approve',formal,7,'The MOQ change applies to bulk production only.',{proposal});
  await actor(buyer);
  await mutate('customer','decline',formal,10,'');
  assert.equal((await history('customer')).find(r=>r.id===formal).decision,'declined');
  await actor(admin);
  await mutate('admin','share_reply',formal,11,'The customer declined.');
  await actor(factory);
  assert.equal((await history('manufacturer')).find(r=>r.id===reject).status,'rejected');
  await db.query('select public.submit_manufacturer_quote($1,$2)',[order,JSON.stringify([
    {id:'sample',kind:'sample',shipping:shippingFixture,unitPriceCents:1000,currency:'EUR',leadTimeDays:7}
  ])]);
  await actor(admin);
  await selectTestShipping(db,order);
  await db.query('select public.publish_order_quote($1,$2)',[order,JSON.stringify([{id:'sample',cents:10000}])]);
  await db.exec("reset role;update public.order_payment_controls set enabled=true;select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);set role service_role;");
  await db.query("select public.confirm_order_payment($1,'sample','communication-payment',10000,'EUR',now())",[order]);
  await db.exec('reset role');
  const terms = () => value('select jsonb_build_object(\'options\',price_options,\'specifications\',specifications,\'payment\',payment_verified_at,\'release\',production_released_at) result from public.orders where id=$1',[order]);
  const before = await terms();
  const paid = randomUUID();
  await actor(factory);
  const blocking = randomUUID();
  await mutate('manufacturer','submit',blocking,0,'The agreed fabric failed inspection.',{category:'production_issue',proposal:{impact:'blocking'}});
  await actor(admin);
  assert.equal((await history('admin')).find(r=>r.id===blocking).impact,'blocking');
  assert.equal(await value("select count(*)::int result from public.portal_notifications where order_id=$1 and title='Production issue blocking work' and href like '/superadmin/orders/%#customer-communication'",[order]),1);
  await mutate('admin','resolve_issue',blocking,1,'Use the approved replacement roll from the same lot.');
  await actor(factory);
  assert.equal((await history('manufacturer')).find(r=>r.id===blocking).status,'resolved');
  assert.equal((await history('manufacturer')).find(r=>r.id===id).id,id);
  await mutate('manufacturer','submit',paid,0,'Proposed paid-order change',{proposal,category:'moq'});
  await assert.rejects(mutate('manufacturer','submit',randomUUID(),0,'Text-only paid-order change',{proposal:{field:'quantity',kind:'request'},category:'moq'}),/formal change proposal/);

  await actor(admin);
  await mutate('admin','approve',paid,1,'Ceriga proposes this change.',{proposal});
  await actor(buyer);
  assert.equal((await history('customer')).find(r=>r.id===paid).paid,true);
  await mutate('customer','accept',paid,4,'');
  await actor(admin);
  await mutate('admin','share_reply',paid,5,'Customer accepted. Amendment review required.');
  await mutate('admin','resolve',paid,6,'Amendment review closed without changing accepted terms.');
  await db.exec('reset role');
  assert.deepEqual(await terms(),before);

  await actor(buyer);
  order = (await value('select public.create_customer_order($1) result',[JSON.stringify({
    kind:'production', product_name:'Comparison communication fixture', garment_type:'T-shirts',
    order_quantities:{sample:{id:'sample',kind:'sample',targetTotal:6,bySize:{m:6}},bulkRuns:[]},
  })])).id;
  await actor(admin);
  await db.query('select public.assign_order_manufacturer($1,$2,current_date+2)',[order,factory]);
  await db.exec('reset role');
  await db.query('insert into public.order_factory_quotes(order_id,factory_id,due_on) values($1,$2,current_date+2),($1,$3,current_date+2)',[order,factory,outsider]);
  const firstFactory = randomUUID(), secondFactory = randomUUID();
  await actor(factory);
  await mutate('manufacturer','submit',firstFactory,0,'Factory A original',{files:pdf});
  const firstAttachment = (await history('manufacturer'))[0].events[0].id;
  await actor(outsider);
  assert.deepEqual(await history('manufacturer'),[]);
  assert.equal(await attachment(firstAttachment,'manufacturer'),null);
  await mutate('manufacturer','submit',secondFactory,0,'Factory B original');
  await actor(admin);
  assert.equal((await history('admin')).length,2);
  await mutate('admin','approve',secondFactory,1,'Can you confirm the shade?');
  await actor(buyer);
  assert.deepEqual((await history('customer')).map(row=>row.id),[secondFactory]);
  await actor(factory);
  assert.deepEqual((await history('manufacturer')).map(row=>row.id),[firstFactory]);
  console.log('PASS: two-way moderation, private attachments, duplicate-write protection, formal questions and decisions, production issue resolution, notifications and paid-order term preservation');
} catch(error){console.error(error.message);process.exitCode=1;} finally {
  await db.close();
}
