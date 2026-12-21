import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
import { randomUUID } from 'node:crypto';

const db = await testDatabase();
const [admin,factory,user,order,other] = Array.from({length:5},()=>randomUUID());
const report = async (id=null) => (await db.query('select public.admin_factory_performance($1) payload',[id])).rows[0].payload;
const evidence = (id,stars=4) => db.query('insert into public.factory_rating_evidence(order_id,manufacturer_id,stars) values($1,$2,$3)',[order,id,stars]);
try {
  await db.exec(await readFile('supabase/migrations/202612200001_factory_ratings.sql','utf8'));
  await db.exec(`insert into auth.users(id,email) values ('${admin}','owner@ceriga.io'),('${factory}','factory@example.test'),('${user}','user@example.test'),('${other}','other@example.test')`);
  await asAccount(db,admin,'owner@ceriga.io');
  assert.deepEqual((await report(other)).factories,{});
  await db.exec('reset role');
  await db.exec(`insert into public.manufacturer_profiles(user_id,factory_name,onboarding_complete) values ('${factory}','One',true),('${other}','Two',true);
    insert into public.orders(id,user_id,assigned_manufacturer_id,kind,product_name,status,status_label,assigned_at,quoted_at)
    values ('${order}','${user}','${factory}','production','Test','completed','Completed',now()-interval '10 days',now()-interval '10 days'+interval '5 hours')`);
  await asAccount(db,admin,'owner@ceriga.io');
  const data = await report();
  assert.equal(data.factories[factory].finished,1);
  assert.equal(data.factories[factory].quotes[0].hours,5);
  await assert.rejects(evidence(other));
  await assert.rejects(evidence(factory,6));
  await evidence(factory);
  await assert.rejects(evidence(factory));
  assert.equal((await report(factory)).factories[factory].reviews[0].stars,4);
  const save = w => db.query('select public.save_factory_weights($1,$2)',[w,data.weights]);
  await assert.rejects(save({...data.weights,quality:101}));
  await save({...data.weights,quality:19,delivery:16});
  assert.equal((await report()).weights.quality,19);
  await assert.rejects(save(data.weights));
  await asAccount(db,user,'user@example.test');
  await assert.rejects(report(),/Superadmin/);
  await assert.rejects(save(data.weights),/Superadmin/);
  await assert.rejects(evidence(factory));
  assert.equal((await db.query('select * from public.factory_rating_evidence')).rows.length,0);
  await db.exec('reset role; set role anon');
  await assert.rejects(report());
  console.log('PASS factory performance, evidence relationships, weights, concurrency, RLS and anonymous isolation');
} catch(error) { console.error(error.message,error.detail,error.where,error.stack?.slice(0,320)); process.exitCode=1; }
finally { await db.close(); }
