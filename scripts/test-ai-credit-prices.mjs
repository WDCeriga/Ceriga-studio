import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),user=randomUUID();
const expected={real_view:15,artwork_image:6,custom_part:14,assistant:8,photo_mockup:60,photo_regions:10,support_chat:0,techpack_analysis:0,techpack_review:0,techpack_submit:0};
const quote=async(kind,views=['front'])=>{await asAccount(db,user);const q=(await db.query('select quote_ai_customer_request($1,$2,$3)q',[kind,randomUUID(),views])).rows[0].q;await db.exec('reset role');return q;};
try{
 await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[user,'prices@example.invalid']);
 // Charging off (the production default): every quote is a free preview.
 for(const kind of Object.keys(expected)){const q=await quote(kind);assert.equal(q.credits,0,kind);assert.equal(q.enforced,false,kind);}
 assert.equal((await db.query('select charging_enabled from ai_billing_settings')).rows[0].charging_enabled,false,'charging must stay off');
 // Charging on, in this test database only: the server quotes the agreed prices.
 await db.query('update ai_billing_settings set charging_enabled=true');await db.query('update ai_credit_accounts set charging_enabled=true where owner_id=$1',[user]);
 for(const [kind,credits] of Object.entries(expected)){const q=await quote(kind);assert.equal(q.credits,credits,kind);}
 assert.equal((await quote('photo_mockup',['front','back'])).credits,120,'garment from a photo is priced per view');
 // Internal provider steps never carry a customer price of their own.
 assert.equal((await db.query("select count(*)n from ai_credit_policies where action not like 'request:%' and credits is not null")).rows[0].n,0);
 // The migration is repeatable.
 const migration=await fs.readFile('supabase/migrations/20261218070000_ai_credit_prices.sql','utf8');await db.exec(migration);await db.exec(migration);
 console.log('PASS credit prices: free previews while charging is off, agreed request prices when on, per-view photo pricing, unpriced internal steps, repeatable migration. No provider calls.');
}finally{await db.close();}
