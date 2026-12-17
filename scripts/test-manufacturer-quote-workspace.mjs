import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase();
const [admin,buyer,factory,other]=Array.from({length:4},()=>randomUUID());
const workspace=async(order)=> (await db.query('select public.factory_quote_workspace($1) value',[order??null])).rows[0].value;
const tier={id:'sample',kind:'sample',label:'Sample',totalUnits:1,unitPriceCents:1250,manufacturerQuoteCents:1250,currency:'EUR',leadTimeDays:3,shipping:{priceCents:250,currency:'EUR',provider:'Factory carrier',method:'Air freight',origin:'Portugal',destination:'GB'}};
const base={at:null,status:'new'};
const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
const send=(order,comparison=false,terms={validUntil:tomorrow,notes:'Reviewed supplier notes',includes:['trims','fabric','fabric']},expected=base)=>db.query('select public.submit_factory_quote_workspace($1,$2,$3,$4,$5) value',[order,[tier],expected,comparison,terms]).then(r=>r.rows[0].value);
try{
 for(const id of [admin,buyer,factory,other])await db.query('insert into auth.users(id,email)values($1,$2)',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 for(const id of [factory,other])await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,garments,moq,calendar_workdays,calendar_timezone)values($1,'Quote workspace fixture','active',true,array['T-shirts'],1,array[1,2,3,4,5,6,7],'Europe/Lisbon')",[id]);
 const create=async()=>{await asAccount(db,buyer);return(await db.query('select public.create_customer_order($1) value',[{kind:'production',product_name:'Quote workspace fixture',garment_type:'T-shirts',delivery_address:{country:'GB'},order_quantities:{mode:'custom_clothing',sample:{id:'sample',kind:'sample',bySize:{m:1}},bulkRuns:[]}}])).rows[0].value.id;};
 const order=await create(),comparison=await create(),defaultOrder=await create();
 await asAccount(db,admin,'owner@ceriga.io');await db.query('select public.assign_order_manufacturer($1,$2,current_date+3)',[order,factory]);await db.query('select public.admin_request_factory_comparison($1,$2,$3,current_date+3,current_date+3)',[comparison,factory,other]);
 await db.query('select public.assign_order_manufacturer($1,$2,current_date+3)',[defaultOrder,factory]);
 await asAccount(db,factory);let data=await workspace();assert.deepEqual(data.terms,[]);assert.deepEqual(data.drafts,[]);assert.match(data.today,/^\d{4}-\d{2}-\d{2}$/);
 const payload={rows:[{id:'sample',unitPrice:'12.50',days:'3'}],shipping:{},currency:'EUR',comments:'Private unfinished notes',validUntil:tomorrow,includes:['labels']};
 await db.query("select public.factory_quote_draft($1,'save',$2,$3,0)",[order,payload,base]);assert.equal((await workspace()).drafts[0].orderId,order);
 await assert.rejects(send(order,false,{validUntil:'2000-01-01'}),/expired/);await assert.rejects(send(order,false,{validUntil:'not-a-date'}),/valid/);await assert.rejects(send(order,false,{validUntil:tomorrow,notes:'x'.repeat(2001)}),/terms/);
 await assert.rejects(db.query('select public.submit_factory_quote_workspace($1,$2,$3,false,$4)',[order,[{...tier,unitPriceCents:-1,manufacturerQuoteCents:-1}],base,{validUntil:tomorrow}]),/price|quote|tier|amount/i);
 await assert.rejects(send(order,false,{validUntil:tomorrow,includes:['everything']}),/terms/);await assert.rejects(send(order,false,{validUntil:tomorrow,includes:'fabric'}),/terms/);
 assert.equal(await send(defaultOrder,false,{}),defaultOrder);const defaults=await workspace(defaultOrder);assert.deepEqual(defaults.terms[0].includes,[]);assert.equal(defaults.terms[0].validUntil,(await db.query("select ((clock_timestamp()at time zone 'Europe/Lisbon')::date+30)::text d")).rows[0].d);
 assert.equal(await send(order),order);data=await workspace(order);assert.equal(data.terms[0].notes,'Reviewed supplier notes');assert.deepEqual(data.terms[0].includes,['fabric','trims']);assert.equal(data.terms[0].validUntil,tomorrow);assert.deepEqual(data.drafts,[]);assert.equal(data.terms.length,1);
 await assert.rejects(send(order),/changed/);
 for(const actor of [buyer,other]){await asAccount(db,actor);if(actor===buyer)await assert.rejects(workspace(order),/access denied/);else assert.equal((await workspace(order)).terms.length,0);assert.equal((await db.query('select *from manufacturer_quote_terms where order_id=$1',[order])).rows.length,0);await assert.rejects(send(order),/access denied|not assigned|not available/i);}
 await asAccount(db,factory);const extended=(await db.query('select (current_date+45)::text d')).rows[0].d;assert.equal(await send(comparison,true,{validUntil:extended}),comparison);assert.equal((await workspace(comparison)).terms[0].validUntil,extended);await db.exec('reset role');assert.equal((await db.query('select valid_until::date::text d from order_factory_quotes where order_id=$1 and factory_id=$2',[comparison,factory])).rows[0].d,(await db.query('select ($1::date+1)::text d',[extended])).rows[0].d);await asAccount(db,factory);assert.equal((await workspace(comparison)).terms[0].factoryId,factory);
 await asAccount(db,other);assert.equal((await workspace(comparison)).terms.length,0);assert.equal(await send(comparison,true,{validUntil:tomorrow,notes:'Second independent offer'}),comparison);assert.equal((await workspace(comparison)).terms[0].notes,'Second independent offer');
 await asAccount(db,admin,'owner@ceriga.io');assert.equal((await workspace(comparison)).terms.length,2);assert.deepEqual((await workspace(order)).drafts,[]);
 assert.equal((await db.query('select *from manufacturer_quote_terms')).rows.length,4);
 // Root administrative CRUD remains available; manufacturer/customer direct writes do not.
 await db.query("update manufacturer_quote_terms set valid_until=current_date-1 where order_id=$1",[order]);await assert.rejects(db.query("select public.publish_order_quote($1,'{}')",[order]),/expired/);
 await asAccount(db,buyer);assert.equal((await db.query("update manufacturer_quote_terms set notes='tampered' returning id")).rows.length,0);assert.equal((await db.query('select *from manufacturer_quote_terms')).rows.length,0);
 await db.exec('reset role');const migration=await readFile('supabase/migrations/20261125020000_manufacturer_quote_workspace.sql','utf8');await db.exec(migration);await db.exec(migration);assert.equal((await db.query('select count(*)::int n from manufacturer_quote_terms')).rows[0].n,4);
 assert.equal((await db.query("select has_function_privilege('authenticated','public.apply_superadmin_access()','execute') allowed")).rows[0].allowed,false);
 console.log('PASS quote workspace: persistent terms/drafts, empty reads, repeatable migration, single and dual submissions, validation/stale errors, expiry gate, root CRUD and manufacturer/customer isolation.');
}finally{await db.close();}
