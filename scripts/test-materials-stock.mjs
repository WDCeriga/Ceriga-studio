import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
// Materials & stock against the real schema: stock changes, supplier orders, cutting, isolation between factories and members, and superadmin access.
const db=await testDatabase(),[admin,buyer,factory,other,cutter,keeper,outsider]=Array.from({length:7},randomUUID);
const mail=id=>id===admin?'owner@ceriga.io':id.slice(0,8)+'@example.invalid';
const as=id=>asAccount(db,id,mail(id));
const call=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) r`,args.map(v=>v&&typeof v==='object'?JSON.stringify(v):v))).rows[0].r;
const ago=days=>new Date(Date.now()-days*864e5).toISOString(),day=days=>ago(-days).slice(0,10);
try{
 const migration=await readFile('supabase/migrations/202612230001_materials_stock.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 for(const id of[admin,buyer,factory,other,cutter,keeper,outsider])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,mail(id)]);
 for(const id of[factory,other])await db.query(`insert into public.manufacturer_profiles(user_id,factory_name,status,onboarding_complete,garments,pricing) values($1,'Fixture factory','active',true,array['Hoodie'],'{"preferredCurrency":"EUR"}')`,[id]);

 await as(factory);let s=await call('factory_stock');
 for(const key of['materials','suppliers','orders','supplies','logs'])assert.deepEqual(s[key],[],key+' is empty, never demo data');
 assert.equal(s.tracking,false);assert.equal(s.currency,'EUR');assert.equal(s.costs,true);

 await db.exec('reset role;set session_replication_role=replica'); // Fixture rows skip the order workflow triggers.
 const sizes={xs:0,s:0,m:50,l:50};
 const add=async(name,{released=null,status='processing',f=factory,factoryStatus='in_production'}={})=>(await db.query(`insert into public.orders(user_id,kind,product_name,garment_type,status,status_label,factory_status,price_options,selected_price_option_id,production_released_at,created_at,assigned_manufacturer_id,specifications,order_quantities)
   values($1,'production',$2,'Hoodie',$3,'x',$4,$5::jsonb,'a',$6,now()-interval '40 days',$7,$8,$9) returning id`,
   [buyer,name,status,factoryStatus,JSON.stringify([{id:'a',kind:'bulk',totalUnits:100,leadTimeDays:30,priceCents:9000}]),released==null?null:ago(released),f,
    JSON.stringify({fabricType:'Brushed fleece',gsm:'380',colorName:'Black',color:'#111111',secret:'x'.repeat(200)}),JSON.stringify({sample:{id:'sample',kind:'sample',targetTotal:1,bySize:{m:1}},bulkRuns:[{id:'a',kind:'bulk',targetTotal:100,bySize:sizes},{id:'b',kind:'bulk',targetTotal:900,bySize:{m:900}}]})])).rows[0].id;
 const running=await add('Hoodie for '+mail(buyer),{released:10}),second=await add('Second',{released:5}),quote=await add('Quoted',{status:'submitted',factoryStatus:'new'}),declined=await add('Declined',{status:'submitted',factoryStatus:'rejected'}),foreign=await add('Foreign',{released:3,f:other}),open=await add('Open',{status:'submitted',factoryStatus:null,f:null});
 await db.query("update public.orders set selected_price_option_id=null where id=$1",[quote]);
 const member=(id,permissions,name)=>db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,permissions,member_name) values($1,$2,'staff',$3,$4)",[factory,id,permissions,name]);
 await member(cutter,['view_orders','production'],'Cutter');await member(keeper,['view_orders','inventory'],'Ana K.');await member(outsider,['view_orders'],'Outsider');
 for(const id of[cutter,keeper])await db.query('insert into public.manufacturer_team_order_assignments(manufacturer_id,user_id,order_id) values($1,$2,$3)',[factory,id,running]);
 await db.exec('set session_replication_role=origin');

 await as(factory);s=await call('factory_stock');const order=id=>s.orders.find(o=>o.id===id),stock=id=>s.materials.find(m=>m.id===id);
 assert.deepEqual(new Set(s.orders.map(o=>o.id)),new Set([running,second,quote]),'Open orders of this factory only: nothing declined, unassigned or foreign');
 assert.equal(order(running).state,'confirmed');assert.equal(order(running).holds,true);assert.equal(order(quote).state,'quote');assert.equal(order(quote).holds,false,'A quote never holds fabric back');
 assert.equal(order(running).units,100);assert.equal(order(running).weighted,102.5,'50 M and 50 L pieces count as 102.5 M pieces');assert.equal(order(quote).units,900,'Before a choice the largest run asked for is used');
 assert.deepEqual(order(running).fabric,{name:'Brushed fleece',gsm:380,colour:'Black',hex:'#111111'});
 assert.ok(!JSON.stringify(s).includes(mail(buyer)),'Customer identity never reaches the factory');assert.ok(!JSON.stringify(s).includes('xxxx')&&!JSON.stringify(s).includes('9000'),'Only the fields needed for materials are read');

 // Turning tracking on and adding materials.
 s=await call('factory_stock_tracking',true);assert.equal(s.tracking,true);assert.ok(s.since);const since=s.since;assert.equal((await call('factory_stock_tracking',true)).since,since);
 s=await call('factory_material_save',null,{name:'Brushed fleece 380 GSM',kind:'fabric',colour:'Black',hex:'#111111',gsm:'380',unit:'metres',quantity:'480',reorderAt:'200',cost:'6.40',supplier:'Tessimax',certificate:'OEKO-TEX',lot:'24-118',rolls:'7'});
 const fleece=s.materials[0].id;assert.equal(stock(fleece).quantity,480);assert.equal(stock(fleece).cost,6.4);assert.equal(stock(fleece).costCurrency,'EUR');assert.equal(stock(fleece).supplier,'Tessimax');assert.equal(stock(fleece).lots[0].quantity,480);assert.equal(s.suppliers.length,1);
 await assert.rejects(call('factory_material_save',null,{name:'brushed fleece 380 gsm',colour:'black',gsm:'380'}),/already track/);
 await assert.rejects(call('factory_material_save',null,{name:' '}),/a name/);await assert.rejects(call('factory_material_save',null,{name:'X',quantity:'-4'}),/zero or more/);await assert.rejects(call('factory_material_save',null,{name:'X',unit:'miles'}),/material details/);
 s=await call('factory_material_save',fleece,{reorderAt:'250',certificate:'OEKO-TEX 100'});assert.equal(stock(fleece).reorderAt,250);assert.equal(stock(fleece).colour,'Black','A partial change keeps the rest');assert.equal(stock(fleece).cost,6.4);

 // Imports save every row or none.
 await assert.rejects(call('factory_materials_import',[{name:'Good',quantity:'5'},{name:'Bad',quantity:'many'}],'sheet'),/Row 2/);assert.equal((await call('factory_stock')).materials.length,1);
 s=await call('factory_materials_import',[{name:'YKK zip 60 cm',kind:'trim',colour:'Olive',unit:'units',quantity:'0',supplier:'tessimax'},{name:'Rib 2x2',unit:'kg',quantity:'40'}],'sheet');
 assert.equal(s.materials.length,3);assert.equal(s.suppliers.length,1,'The same supplier name is not added twice');const zip=s.materials.find(m=>m.kind==='trim').id,rib=s.materials.find(m=>m.name==='Rib 2x2').id;

 s=await call('factory_material_estimate_save',fleece,'Hoodie','1.2','8');assert.deepEqual(stock(fleece).estimates,[{garment:'Hoodie',perUnit:1.2,waste:8}]);await assert.rejects(call('factory_material_estimate_save',fleece,'Hoodie','0','8'),/above zero/);
 s=await call('factory_order_material_save',running,zip,{perUnit:'1'});assert.equal(order(running).lines[0].materialId,zip);s=await call('factory_order_material_save',running,zip,{ignored:true});assert.deepEqual([order(running).lines[0].ignored,order(running).lines[0].perUnit],[true,1]);
 await assert.rejects(call('factory_order_material_save',foreign,zip,{perUnit:'1'}),/not one of yours/);

 // Supplier orders appear on the Schedule; moving the date in either place moves both and is logged.
 await assert.rejects(call('factory_supply_save',null,{materialId:zip,quantity:'120'}),/date it should arrive/);await assert.rejects(call('factory_supply_save',null,{materialId:zip,on:day(5)}),/how much/);await assert.rejects(call('factory_supply_save',null,{source:'brand',name:'Labels',on:day(5)}),/order the brand/);
 s=await call('factory_supply_save',null,{materialId:zip,quantity:'120',supplier:'YKK',orderId:running,on:day(5),confirmed:true});let supply=s.supplies[0];assert.equal(supply.number,1);assert.equal(supply.supplier,'YKK');
 let plan=await call('factory_schedule');let event=plan.events.find(e=>e.details.supplyId===supply.id);assert.equal(event.on,day(5));assert.equal(event.orderId,running);assert.match(event.title,/YKK zip/);
 s=await call('factory_supply_save',supply.id,{...supply,quantity:'120',on:day(9),reason:'Late boat'});supply=s.supplies[0];assert.equal(supply.on,day(9));assert.equal(supply.firstOn,day(5));
 plan=await call('factory_schedule');assert.equal(plan.events.find(e=>e.id===event.id).on,day(9));assert.equal(plan.log[0].kind,'delivery');assert.equal(plan.log[0].before,day(5));assert.equal(plan.log[0].reason,'Late boat');
 await call('factory_schedule_event_save',event.id,{kind:'delivery',on:day(12),title:event.title,orderId:running});s=await call('factory_stock');assert.equal(s.supplies[0].on,day(12),'A move on the Schedule reaches the supplier order');
 await assert.rejects(call('factory_supply_save',supply.id,{...supply,quantity:'120',on:day(3)}),/Someone else changed/);
 await assert.rejects(call('factory_material_save',zip,null,true),/on the way/);
 s=await call('factory_stock_receive',null,supply.id,{quantity:'50',lot:'Z-1',complete:false});assert.equal(stock(zip).quantity,50);assert.equal(s.supplies[0].receivedOn,null,'A part delivery stays open');
 s=await call('factory_stock_receive',null,supply.id,{quantity:'70',lot:'Z-1',rolls:'2'});assert.equal(stock(zip).quantity,120);assert.equal(stock(zip).lots[0].quantity,120);assert.equal(s.supplies[0].receivedOn,day(0));await assert.rejects(call('factory_stock_receive',null,supply.id,{quantity:'1'}),/already received/);
 s=await call('factory_supply_save',null,{source:'brand',name:'Woven neck labels',orderId:second,on:day(4)});const labels=s.supplies.find(y=>y.source==='brand');s=await call('factory_supply_save',labels.id,{revision:labels.revision},true);assert.ok(!s.supplies.some(y=>y.id===labels.id));assert.ok(!(await call('factory_schedule')).events.some(e=>e.details.supplyId===labels.id),'A cancelled delivery leaves the Schedule');

 // A second lot, then a stocktake that refuses to overwrite newer numbers.
 s=await call('factory_stock_receive',fleece,null,{quantity:'140',lot:'24-140',rolls:'3'});assert.equal(stock(fleece).quantity,620);const [first,newer]=stock(fleece).lots;
 await assert.rejects(call('factory_stocktake',[{materialId:fleece,lotId:first.id,counted:'470',expected:999}]),/while you were counting/);
 s=await call('factory_stocktake',[{materialId:fleece,lotId:first.id,counted:'478',expected:480},{materialId:rib,lotId:null,counted:'41.5',expected:40}]);assert.equal(stock(fleece).quantity,618);assert.equal(stock(rib).quantity,41.5);assert.ok(s.stocktakeAt);

 // Cutting: the cutter may log it without seeing money or changing stock.
 await as(cutter);s=await call('factory_stock');assert.equal(s.costs,false);assert.equal(s.materials.find(m=>m.id===fleece).cost,null);assert.deepEqual(s.orders.filter(o=>o.id).map(o=>o.id),[running]);assert.equal(s.orders.length,3,'Hidden orders still hold fabric');assert.ok(s.orders.filter(o=>!o.id).every(o=>o.name===null));
 for(const [name,...args] of[['factory_stock_tracking',false],['factory_material_save',null,{name:'x'}],['factory_stock_receive',fleece,null,{quantity:'1'}],['factory_supply_save',null,{materialId:zip,quantity:'1',on:day(2)}],['factory_cutting_undo',running],['factory_material_history',fleece]])await assert.rejects(call(name,...args),/do not have access/,name);
 const usage=[{materialId:fleece,lotId:first.id,estimate:'310',used:'318',waste:{marker:'12',faults:'5'}},{materialId:zip,used:'100'}];
 await assert.rejects(call('factory_cutting_save',running,{pieces:'100',usage:[{materialId:fleece,used:'10',waste:{marker:'11'}}]}),/more than what you used/);await assert.rejects(call('factory_cutting_save',running,{pieces:'0',usage}),/how many pieces/);await assert.rejects(call('factory_cutting_save',second,{pieces:'10',usage}),/not one of yours/);
 await assert.rejects(call('factory_cutting_save',running,{pieces:'100',usage,photos:[`${factory}/${running}/missing.jpg`]}),/photos again/);
 const photo=`${factory}/${running}/a.jpg`;await db.query("insert into storage.objects(bucket_id,name,owner) values('cutting-photos',$1,$2)",[photo,cutter]);await assert.rejects(db.query("insert into storage.objects(bucket_id,name,owner) values('cutting-photos',$1,$2)",[`${factory}/${second}/a.jpg`,cutter]),/row-level security/);await assert.rejects(db.query("insert into storage.objects(bucket_id,name,owner) values('cutting-photos',$1,$2)",[`${other}/${running}/a.jpg`,cutter]),/row-level security/);
 s=await call('factory_cutting_save',running,{pieces:'100',usage,photos:[photo]});assert.equal(s.materials.find(m=>m.id===fleece).quantity,300);assert.equal(s.logs[0].weighted,102.5);assert.deepEqual(s.logs[0].usage[0].waste,{marker:12,faults:5});assert.equal(s.logs[0].usage[0].cost,null);assert.equal(s.orders.find(o=>o.id===running).holds,false,'Cutting ends the reservation');
 await assert.rejects(call('factory_cutting_save',running,{pieces:'100',usage}),/already logged/);
 assert.equal((await db.query("delete from storage.objects where name=$1",[photo])).affectedRows,0,'A saved photo cannot be removed');
 await assert.rejects(call('factory_order_material_cost',running),/Financial access denied/);

 await as(factory);s=await call('factory_stock');assert.equal(s.logs[0].usage[0].cost,6.4);assert.equal(stock(fleece).lots.find(l=>l.id===first.id).quantity,160);assert.equal(await call('factory_order_material_cost',running),null,'No total while a material has no cost');
 const history=await call('factory_material_history',fleece);assert.deepEqual(history.map(h=>h.kind),['cutting','stocktake','received','opening']);assert.equal(history[0].change,-318);assert.equal(history[0].who,'Cutter');assert.equal(history[0].details.estimate,310);
 s=await call('factory_cutting_undo',running);assert.equal(stock(fleece).quantity,618);assert.equal(stock(zip).quantity,120);assert.equal(order(running).holds,true);assert.deepEqual(s.logs,[]);
 await call('factory_material_save',zip,{cost:'0.5'});s=await call('factory_cutting_save',running,{pieces:'100',usage:[{materialId:fleece,used:'700'},{materialId:zip,used:'100'}]});assert.equal(stock(fleece).quantity,0,'Using more than recorded empties the stock');assert.ok(stock(fleece).lots.every(l=>l.quantity===0));
 assert.deepEqual(await call('factory_order_material_cost',running),{cents:453000,currency:'EUR'});s=await call('factory_cutting_undo',running);assert.equal(stock(fleece).quantity,618,'Undo gives back exactly what was taken');
 await call('factory_cutting_save',running,{pieces:'100',usage});

 // Stock access without financial access: costs are neither shown nor changed.
 await as(keeper);s=await call('factory_material_save',rib,{cost:'9',reorderAt:'5'});assert.equal(s.materials.find(m=>m.id===rib).reorderAt,5);assert.equal(s.costs,false);
 assert.equal((await db.query('select id from public.factory_materials')).rows.length,3);for(const table of['factory_material_costs','factory_stock_settings','factory_suppliers','factory_material_lots','factory_supply_orders','factory_material_moves','factory_cutting_logs','factory_cutting_usage','factory_order_materials','factory_material_estimates'])assert.equal((await db.query(`select 1 from public.${table}`)).rows.length,0,table+' is only reached through its functions');
 await assert.rejects(db.query('insert into public.factory_suppliers(manufacturer_id,name) values($1,$2)',[factory,'x']),/row-level security/);
 for(const id of[outsider,buyer]){await as(id);await assert.rejects(call('factory_stock'),/do not have access/);await assert.rejects(call('admin_factory_stock',factory),/Superadmin/);}
 await as(other);s=await call('factory_stock');assert.deepEqual(s.materials,[]);assert.deepEqual(s.orders.map(o=>o.id),[foreign]);await assert.rejects(call('factory_material_save',fleece,{name:'Mine'}),/no longer exists/);assert.deepEqual(await call('factory_material_history',fleece),[]);await assert.rejects(call('admin_stock_ask',factory),/Superadmin/);assert.equal((await db.query('select 1 from storage.objects')).rows.length,0);
 await as(factory);assert.equal((await call('factory_stock')).materials.find(m=>m.id===rib).cost,null);

 // Superadmin.
 await as(admin);s=await call('admin_factory_stock',factory);assert.equal(s.averageWaste,5.3);assert.ok(s.orders.some(o=>o.name.includes(mail(buyer))));assert.equal(s.materials.length,3);
 const network=await call('admin_stock_network');assert.deepEqual(network.factories.map(f=>f.factoryId),[factory]);assert.deepEqual(network.orders.map(o=>o.id),[open]);assert.equal(network.factories[0].materials[0].cost,null);
 assert.equal(await call('admin_stock_ask',factory),true);assert.equal(await call('admin_stock_ask',factory),false,'Once a day at most');await assert.rejects(call('admin_stock_ask',other),/does not track/);
 assert.equal((await db.query("select count(*)::int n from public.portal_notifications where user_id=$1 and href like '%stocktake%'",[factory])).rows[0].n,1);assert.equal((await db.query("select count(*)::int n from storage.objects where bucket_id='cutting-photos'")).rows[0].n,1);
 assert.equal((await db.query('update public.factory_suppliers set minimum=$2 where manufacturer_id=$1',[factory,'50 m'])).affectedRows,2);
 await as(factory);assert.ok((await call('factory_stock')).askedAt);s=await call('factory_stock_tracking',false);assert.equal(s.tracking,false);assert.equal(s.materials.length,3,'Turning tracking off keeps the records');await assert.rejects(call('factory_cutting_save',running,{pieces:'1',usage}),/Turn on stock/);
 console.log('materials and stock: ok');
}finally{await db.close();}
