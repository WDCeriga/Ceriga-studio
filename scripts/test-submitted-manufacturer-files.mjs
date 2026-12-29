import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {asAccount,testDatabase} from './support/testDatabase.mjs';
const db=await testDatabase();
const buyer='33333333-3333-3333-3333-333333333333',factory='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222',admin='66666666-6666-6666-6666-666666666666';
const emails={[buyer]:'buyer@example.invalid',[factory]:'factory@example.invalid',[other]:'other@example.invalid',[admin]:'owner@ceriga.io'};
const as=id=>asAccount(db,id,emails[id]);
const rpc=async(name,args)=>(await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
try{
 const migration=await fs.readFile('supabase/migrations/20261203010000_submitted_manufacturer_files.sql','utf8');await db.exec(migration);await db.exec(migration);await db.exec(await fs.readFile('supabase/migrations/202612290008_order_artwork_role.sql','utf8'));
 for(const id of [buyer,factory,other,admin])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,emails[id]]);
 for(const id of [factory,other]){await db.query("update profiles set role='manufacturer'where id=$1",[id]);await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete)values($1,'Factory','active',true)",[id]);}
 await as(buyer);const order=await rpc('create_customer_order',[{kind:'production',product_name:'Shirt',garment_type:'tshirt',specifications:{}}]);
 const path=buyer+'/'+order.id+'/artwork-1.png',path2=buyer+'/'+order.id+'/studioArtwork-1ef9d86385922e24.svg',alien=other+'/'+order.id+'/private.pdf';
 await rpc('patch_account_order',[order.id,{quote_request:{storagePaths:[path]}}]);
 await as(admin);await db.exec('reset role');await db.query("select set_config('app.routing_write',$1,false)",[order.id]);
 await db.query('update orders set assigned_manufacturer_id=$2,assigned_at=now(),quote_request=$3 where id=$1',[order.id,factory,{storagePaths:[path,path2,alien]}]);
 await as(factory);assert.deepEqual(await rpc('factory_order_detail_assets',[order.id]),[]);
 await db.exec('reset role');
 for(const p of [path,path2,alien])await db.query("insert into storage.objects(bucket_id,name,owner,metadata)values('order-uploads',$1,$2,'{\"mimetype\":\"image/png\"}')",[p,buyer]);
 await as(factory);let assets=await rpc('factory_order_detail_assets',[order.id]);assert.equal(assets.length,2);assert.ok(assets.every(item=>item.role==='artwork'));assert.doesNotMatch(JSON.stringify(assets),/storage_path|private.pdf/);
 assert.equal(await rpc('factory_authorize_order_document',[order.id,assets[0].id]),factory);
 await as(admin);await db.exec('reset role;begin');
 const extraPaths=['submitted-mockup-front.png','submitted-mockup-back.png','reference-screen.png'].map(name=>buyer+'/'+order.id+'/'+name);
 await db.query('update orders set quote_request=$2 where id=$1',[order.id,{storagePaths:[path,path2,...extraPaths]}]);
 for(const p of extraPaths)await db.query("insert into storage.objects(bucket_id,name,owner,metadata)values('order-uploads',$1,$2,'{\"mimetype\":\"image/png\"}')",[p,buyer]);
 await as(factory);const views=await rpc('factory_order_detail_assets',[order.id]);assert.equal(views.filter(a=>a.view==='front').length,1);assert.equal(views.filter(a=>a.view==='back').length,1);assert.equal(views.filter(a=>a.role==='mockup').length,2);assert.equal(views.filter(a=>a.view==null).length,3);
 await db.exec('reset role;rollback');await as(factory);
 await assert.rejects(()=>rpc('sync_submitted_order_documents',[order.id]),/permission denied/);
 await as(other);assert.deepEqual(await rpc('factory_order_detail_assets',[order.id]),[]);await assert.rejects(()=>rpc('factory_authorize_order_document',[order.id,assets[0].id]),/denied/);
 await as(buyer);assert.deepEqual(await rpc('factory_order_detail_assets',[order.id]),[]);
 await as(admin);await rpc('admin_share_factory_order_document',[order.id,0,null]);
 await db.exec('reset role');
 // Simulate a pre-migration withdrawal, where the old admin function deleted its row.
 await db.query('delete from factory_order_documents where order_id=$1',[order.id]);
 await db.exec(migration);
 await rpc('sync_submitted_order_documents',[order.id]);
 await as(factory);assert.equal((await rpc('factory_order_detail_assets',[order.id])).length,1);
 await as(admin);await rpc('admin_share_factory_order_document',[order.id,0,'quotation']);
 await as(factory);assert.equal((await rpc('factory_order_detail_assets',[order.id])).length,2);
 console.log('PASS submitted uploads, late uploads, private paths, factory isolation, withdrawal retention, re-sharing, empty files, migration repeatability');
}catch(error){console.error(error.message);process.exitCode=1;}finally{await db.close();}
