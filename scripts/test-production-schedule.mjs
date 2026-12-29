import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),[admin,buyer,factory,other,staff,outsider]=Array.from({length:6},randomUUID);
const mail=id=>id===admin?'owner@ceriga.io':id.slice(0,8)+'@example.invalid';
const as=id=>asAccount(db,id,mail(id));
const call=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) r`,args.map(v=>v&&typeof v==='object'&&!Array.isArray(v)?JSON.stringify(v):v))).rows[0].r;
const ago=days=>new Date(Date.now()-days*864e5).toISOString(),day=days=>ago(-days).slice(0,10);
try{
 const migration=await readFile('supabase/migrations/202612220002_production_schedule.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 for(const id of[admin,buyer,factory,other,staff,outsider])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,mail(id)]);
 for(const id of[factory,other])await db.query("insert into public.manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,garments) values($1,'Fixture factory','active',true,1000,array['Hoodie'])",[id]);

 await as(factory);const empty=await call('factory_schedule');
 for(const key of['orders','lines','minutes','partners','events','log','closures'])assert.deepEqual(empty[key],[],key+' is empty, never demo data');
 assert.equal(empty.rules.method,'monthly');assert.equal(empty.rules.confirmedAt,null);assert.equal(empty.monthly,1000);

 await db.exec('reset role;set session_replication_role=replica'); // Fixture rows skip the order workflow triggers.
 const add=async(name,{released=null,dispatched=null,status='processing',f=factory,factoryStatus='in_production',lead=30}={})=>(await db.query(`insert into public.orders(user_id,kind,product_name,garment_type,status,status_label,factory_status,price_options,selected_price_option_id,production_released_at,created_at,fully_dispatched_at,assigned_manufacturer_id,specifications,order_quantities)
   values($1,'production',$2,'Hoodie',$3,'x',$4,$5::jsonb,'a',$6,now()-interval '40 days',$7,$8,'{"decoration":[{"printMethod":"Screen print"}]}','{"sample":{"targetTotal":"60"}}') returning id`,
   [buyer,name,status,factoryStatus,JSON.stringify([{id:'a',kind:'bulk',totalUnits:300,leadTimeDays:lead,priceCents:9000}]),released==null?null:ago(released),dispatched==null?null:ago(dispatched),f])).rows[0].id;
 const running=await add('Hoodie for '+mail(buyer),{released:10}),second=await add('Second',{released:5}),quote=await add('Quoted',{status:'priced',factoryStatus:'quoted'}),shipped=await add('Shipped',{released:30,dispatched:2}),foreign=await add('Foreign',{released:10,f:other}),draft=await add('Unassigned',{status:'submitted',factoryStatus:null,f:null});
 await db.query("insert into public.order_production_updates(order_id,manufacturer_id,submitted_by,version,stage,created_at) values($1,$2,$2,1,'cutting',$3),($1,$2,$2,2,'sewing',$4)",[running,factory,ago(6),ago(3)]);
 await db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,permissions,member_name) values($1,$2,'staff',array['calendar','view_orders'],'Line lead')",[factory,staff]);
 await db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,permissions) values($1,$2,'staff',array['view_orders'])",[factory,outsider]);
 await db.query('insert into public.manufacturer_team_order_assignments(manufacturer_id,user_id,order_id) values($1,$2,$3)',[factory,staff,running]);
 await db.exec('set session_replication_role=origin');

 await as(factory);let facts=await call('factory_schedule');const order=id=>facts.orders.find(o=>o.id===id);
 assert.deepEqual(new Set(facts.orders.map(o=>o.id)),new Set([running,second,quote]),'Running and quoted orders only: nothing dispatched, unassigned or from another factory');
 assert.equal(order(running).state,'active');assert.equal(order(quote).state,'quote');assert.equal(order(running).units,300);assert.equal(order(quote).dueOn,null);
 assert.equal(order(running).dueOn,day(20),'Released 10 days ago with 30 days to make');assert.deepEqual(order(running).decoration,['Screen print']);
 assert.equal(order(running).stage,'cutting_sewing');assert.equal(order(running).history.length,1);assert.ok(Array.isArray(order(running).stages));
 assert.ok(!JSON.stringify(facts).includes(mail(buyer)),'Customer identity never reaches the factory');assert.ok(!JSON.stringify(facts).includes('9000'),'Prices are not part of the schedule');

 // Capacity and lines.
 await assert.rejects(call('factory_planning_save',{method:'lines'}),/sewing line first/);
 let capacity=await call('factory_line_save',null,{area:'sewing',name:'Line 1',garments:['Hoodie'],machines:18,people:22,shifts:1,lead:'Maria'});
 const line=capacity.lines[0].id;assert.equal(capacity.lines[0].machines,18);assert.ok(capacity.rules.confirmedAt,'Saving confirms the capacity');
 await assert.rejects(call('factory_line_save',null,{area:'sewing',name:'Empty'}),/machines or people/);await assert.rejects(call('factory_line_save',null,{area:'printing',name:'Print'}),/pieces a day/);
 await assert.rejects(call('factory_line_save',null,{area:'moon',name:'x',dailyUnits:5}),/line details/);await assert.rejects(call('factory_line_save',null,{area:'sewing',name:'x',machines:-1}),/line details/);
 capacity=await call('factory_planning_save',{method:'lines',overtime:1,warnOver:85});assert.equal(capacity.rules.method,'lines');assert.equal(capacity.rules.warnOver,85);
 await assert.rejects(call('factory_planning_save',{efficiency:500}),/allowed range/);await assert.rejects(call('factory_planning_save',{secret:1}),/Unknown/);
 capacity=await call('factory_partner_save',null,{name:'Tintura Norte',service:'washes',days:5});const partner=capacity.partners[0].id;
 capacity=await call('factory_line_save',null,{area:'washes',name:'Washes & dye',partnerId:partner});await assert.rejects(call('factory_partner_save',partner,null,true),/uses this partner/);await assert.rejects(call('factory_partner_save',null,{name:'x',service:'washes',days:0}),/1 to 180/);
 capacity=(await db.query('select public.factory_minutes_save($1::jsonb) r',[JSON.stringify([{garment:'Hoodie',sewing:20,finishing:3,lineId:line},{garment:'T-shirt',sewing:8}])])).rows[0].r;assert.equal(capacity.minutes.length,2);
 capacity=(await db.query('select public.factory_minutes_save($1::jsonb) r',[JSON.stringify([{garment:'T-shirt',sewing:null}])])).rows[0].r;assert.deepEqual(capacity.minutes.map(m=>m.garment),['Hoodie'],'An empty time goes back to the typical one');

 // Moving an order is logged, checked for clashes, and never touches the promised date or the customer.
 const notices=async()=>(await db.query('select count(*)::int n from public.brand_notifications')).rows[0].n;
 await db.exec('reset role');const before=await notices(),release=(await db.query('select production_released_at,price_options from public.orders where id=$1',[second])).rows[0];await as(factory);
 await assert.rejects(call('factory_schedule_move',second,day(3),line,'',null,null,3,0),/short reason/);await assert.rejects(call('factory_schedule_move',second,day(-9),line,'Later',null,null,3,0),/today onwards/);
 facts=await call('factory_schedule_move',second,day(3),line,'Fabric is late',day(10),day(40),3,0);
 assert.equal(order(second).startOn,day(3));assert.equal(order(second).lineId,line);assert.equal(order(second).revision,1);assert.equal(facts.log[0].kind,'move');assert.equal(facts.log[0].reason,'Fabric is late');assert.equal(facts.log[0].days,3);assert.equal(facts.log[0].missesDue,true,'Past the due date is flagged for Ceriga');
 await assert.rejects(call('factory_schedule_move',second,day(4),line,'Again',null,null,1,0),/Someone else moved/);
 await db.exec('reset role');assert.equal(await notices(),before,'Moving work is never told to the brand');await as(factory);
 facts=await call('factory_schedule_finish',second,day(22),'Extra checks',day(20));assert.equal(order(second).finishOn,day(22));assert.equal(facts.log[0].kind,'finish');assert.equal(facts.log[0].missesDue,false);
 for(const id of[foreign,shipped,draft])await assert.rejects(call('factory_schedule_move',id,day(3),null,'Not mine',null,null,1,0),/not on your schedule/);
 await db.exec('reset role');assert.equal(await notices(),before+1,'A finish date the factory sets is told to the brand once');assert.deepEqual((await db.query('select production_released_at,price_options from public.orders where id=$1',[second])).rows[0],release);

 // Events, overtime limit, deliveries and progress.
 await as(factory);facts=await call('factory_schedule_event_save',null,{kind:'delivery',on:day(2),title:'Fleece rolls',orderId:running});const delivery=facts.events[0];
 facts=await call('factory_schedule_event_save',delivery.id,{kind:'delivery',on:day(5),title:'Fleece rolls',orderId:running,note:'Truck broke down'});assert.equal(facts.log[0].kind,'delivery');assert.equal(facts.log[0].after,day(5));
 await call('factory_schedule_event_save',null,{kind:'overtime',on:day(6),title:'Saturday overtime'});await assert.rejects(call('factory_schedule_event_save',null,{kind:'overtime',on:day(6),title:'Second'}),/overtime days/);
 await assert.rejects(call('factory_schedule_event_save',null,{kind:'party',on:day(6),title:'x'}),/Check the entry/);await assert.rejects(call('factory_schedule_event_save',null,{kind:'visit',on:day(6),title:' '}),/Check the entry/);
 facts=await call('factory_schedule_event_save',delivery.id,null,true);assert.ok(!facts.events.some(e=>e.id===delivery.id));await assert.rejects(call('factory_schedule_event_save',delivery.id,null,true),/already removed/);
 facts=await call('factory_schedule_progress_save',running,'sewing',day(0),34);facts=await call('factory_schedule_progress_save',running,'sewing',day(0),40);assert.deepEqual(order(running).progress,[{stage:'sewing',on:day(0),done:40}]);
 await assert.rejects(call('factory_schedule_progress_save',running,'sewing',day(0),-1),/how many pieces/);await assert.rejects(call('factory_schedule_progress_save',running,'dancing',day(0),1),/how many pieces/);
 const token=await call('factory_calendar_link',false);assert.match(token,/^[0-9a-f]{64}$/);assert.equal(await call('factory_calendar_link',false),token);await assert.rejects(call('factory_calendar_feed',token),/permission denied/);

 // Team access: calendar permission, own orders by name, everything else only as load.
 await as(staff);facts=await call('factory_schedule');assert.deepEqual(facts.orders.filter(o=>o.id).map(o=>o.id),[running]);assert.equal(facts.orders.length,3);assert.ok(facts.orders.filter(o=>!o.id).every(o=>o.name===null&&o.problem===null));
 assert.ok(facts.log.every(l=>l.orderId===running),'Moves of hidden orders stay hidden');await assert.rejects(call('factory_schedule_move',second,day(3),null,'Not visible',null,null,1,2),/not on your schedule/);
 await assert.rejects(call('factory_line_save',null,{area:'sewing',name:'x',machines:2}),/do not have access/);await assert.rejects(call('factory_planning_save',{overtime:4}),/do not have access/);assert.ok((await call('factory_planning_save',{})).rules.confirmedAt,'Staff who plan can confirm the capacity');
 facts=await call('factory_schedule_progress_save',running,'sewing',day(0),41);
 for(const table of['factory_planning','factory_lines','factory_partners','factory_garment_minutes','factory_schedule_plans','factory_schedule_events','factory_schedule_progress','factory_schedule_log'])assert.equal((await db.query(`select count(*)::int n from public.${table}`)).rows[0].n,0,table+' is closed to members');
 await assert.rejects(db.query("insert into public.factory_planning(manufacturer_id) values($1)",[factory]),/row-level security/);
 for(const id of[outsider,buyer]){await as(id);await assert.rejects(call('factory_schedule'),/do not have access/);}
 await as(other);facts=await call('factory_schedule');assert.deepEqual(facts.orders.map(o=>o.id),[foreign]);assert.deepEqual(facts.lines,[]);await assert.rejects(call('factory_line_save',line,{area:'sewing',name:'Mine',machines:1}),/no longer exists/);await assert.rejects(call('admin_schedule'),/authorization/);await assert.rejects(call('admin_schedule_ask_capacity',[factory]),/authorization/);

 // Superadmin: every factory, unassigned orders, asking for fresh numbers, full table access.
 await as(admin);const network=await call('admin_schedule');assert.equal(network.factories.length,2);assert.equal(network.staleDays,30);assert.deepEqual(network.openOrders.map(o=>o.id),[draft]);assert.equal(network.openOrders[0].units,300);
 const mine=network.factories.find(f=>f.id===factory);assert.ok(mine.orders.some(o=>o.name.includes(mail(buyer))),'Superadmin sees the real order name');assert.deepEqual(mine.record,{orders:1,onTime:1});
 assert.equal(await call('admin_schedule_ask_capacity',[factory,other]),2);assert.equal(await call('admin_schedule_ask_capacity',[factory]),0,'Asked once a day at most');
 assert.equal((await db.query("select count(*)::int n from public.portal_notifications where user_id=$1 and category='capacity'",[factory])).rows[0].n,1);
 assert.equal((await db.query("update public.factory_planning set buffer_days=4 where manufacturer_id=$1",[factory])).affectedRows,1);
 await as(factory);assert.equal((await call('factory_schedule')).rules.bufferDays,4);assert.equal((await call('factory_planning_save',{})).rules.askedAt,null,'Confirming answers the request');

 // The calendar feed: service role with the secret only, and a reset stops the old address.
 const feed=async key=>{await db.exec('reset role;set role service_role');const r=(await db.query('select public.factory_calendar_feed($1) r',[key])).rows[0].r;await db.exec('reset role');return r;};
 const seen=await feed(token);assert.equal(seen.orders.length,3);assert.equal(seen.log,undefined);assert.ok(!JSON.stringify(seen).includes(mail(buyer)));assert.equal(await feed('wrong'),null);
 await as(factory);const next=await call('factory_calendar_link',true);assert.notEqual(next,token);assert.equal(await feed(token),null);assert.ok(await feed(next));

 await as(factory);capacity=await call('factory_line_save',line,null,true);assert.equal(capacity.rules.method,'monthly','Without a sewing line the monthly number is used again');assert.equal(capacity.minutes[0].lineId,null);
 const assigned=await db.query("select pg_get_constraintdef(oid) d from pg_constraint where conname='factory_setup_assignments_section_check'");assert.match(assigned.rows[0].d,/lines/);
 assert.ok((await db.query("select count(*)::int n from pg_proc where proname like 'factory_setup_%' and prosrc like '%Production lines%'")).rows[0].n>0,'The step has a name in assignment messages');
 console.log('production schedule: ok');
}finally{await db.close();}
