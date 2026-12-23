import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
// Messages redesign against the real schema: team chats, Ceriga ↔ factory person chats, announcements with audiences,
// read state, pins, admin viewing with an audit log, settings rules and isolation between factories.
const db=await testDatabase();
const [sam,priya,factory,rui,aisha,li,cutter,other,otherOwner,buyer]=Array.from({length:10},randomUUID);
const mail=id=>id===sam?'owner@ceriga.io':id===priya?'priya@ceriga.io':id.slice(0,8)+'@example.invalid';
const as=id=>asAccount(db,id,mail(id));
const call=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) r`,args.map(v=>v&&typeof v==='object'&&!Array.isArray(v)?JSON.stringify(v):v))).rows[0].r;
const send=async(thread,body)=>(await db.query("insert into public.admin_chat_messages(thread_id,sender,body,attachments) values($1,'participant',$2,'[]') returning *",[thread,body])).rows[0];
const rows=async sql=>(await db.query(sql)).rows;
const list=async()=>(await call('chat_list')).threads;
try{
 const migration=await readFile('supabase/migrations/202612240001_messages_redesign.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 for(const id of[sam,priya,factory,rui,aisha,li,cutter,other,otherOwner,buyer])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,mail(id)]);
 await db.query("insert into public.superadmin_emails(email) values('priya@ceriga.io') on conflict do nothing");
 await db.query("update public.profiles set full_name='Sam E.' where id=$1",[sam]);await db.query("update public.profiles set full_name='Priya S.' where id=$1",[priya]);
 await db.query("update public.profiles set preferred_language='pt' where id=$1",[rui]);
 for(const [id,name,country] of[[factory,'Two Manufacturing','Portugal'],[other,'Atlas Knit','Turkey']]){
   await db.query("update public.profiles set role='manufacturer' where id=$1",[id]);
   await db.query("insert into public.manufacturer_profiles(user_id,factory_name,country) values($1,$2,$3)",[id,name,country]);
 }
 const member=(id,role,permissions,name,f=factory)=>db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,permissions,member_name) values($1,$2,$3,$4,$5)",[f,id,role,permissions,name]);
 await member(rui,'admin',null,'Rui Costa');await member(aisha,'production',null,'Aisha K.');await member(li,'production',null,'Li M.');
 await member(cutter,'staff',['view_orders','production'],'Cutter');await member(otherOwner,'admin',null,'Other admin',other);

 // Empty start: real lists, never demo data.
 await as(rui);let me=await call('chat_list');assert.deepEqual(me.threads,[]);assert.equal(me.is_factory_admin,true);assert.equal(me.settings.auto_translate,true);
 await as(cutter);await assert.rejects(call('chat_list'),/not available/,'People without the Messages permission get no inbox');
 await as(buyer);await assert.rejects(call('chat_list'),/not available/);await assert.rejects(call('chat_people'),/not available/);

 // Factory team: groups and direct messages.
 await as(rui);let people=await call('chat_people');
 assert.deepEqual(new Set(people.team.map(p=>p.id)),new Set([factory,aisha,li]),'Teammates with Messages only');assert.ok(people.ceriga.some(p=>p.id===sam),'Factory admins may message Ceriga staff');
 await assert.rejects(call('chat_start',[aisha,cutter],'production',true),/your factory/);
 await assert.rejects(call('chat_start',[aisha],'',true),/name/);
 const production=await call('chat_start',[aisha,li],'production',true);
 const direct=await call('chat_start',[aisha],null,false);assert.equal(await call('chat_start',[aisha],null,false),direct,'One direct chat per pair');
 await as(aisha);const aishaLi=await call('chat_start',[li],null,false);
 await assert.rejects(call('chat_start',[sam],null,false),/Only factory admins/,'Other team members cannot start a direct chat with Ceriga');
 const note=await send(production,'Bom dia, line 1 starts the zip hoodies');assert.equal(note.sender_user_id,aisha);assert.equal(note.lang,'en');
 await as(rui);const said=await send(production,'Obrigado');assert.equal(said.lang,'pt','The sender language is saved for translation');
 let threads=await list();const group=threads.find(t=>t.id===production);
 assert.equal(group.section,'team');assert.equal(group.title,'production');assert.equal(group.member_count,3);assert.equal(group.unread,1);assert.equal(group.last_sender,'you');
 const watched=threads.find(t=>t.id===aishaLi);assert.equal(watched.section,'view','A factory admin can open team chats as a reader');assert.equal(watched.view_only,true);assert.match(watched.title,/Aisha K\. ↔ Li M\./);

 // Admin viewing is read-only and logged; members see who looked.
 await as(aisha);await send(aishaLi,'Can you check the rib colour?');
 await as(rui);assert.equal(await call('can_access_chat',aishaLi),true);assert.equal(await call('can_post_chat',aishaLi),false);
 await assert.rejects(send(aishaLi,'Admin reply'),/access denied|row-level security/i,'Readers cannot post');
 await call('chat_log_view',aishaLi);await call('chat_log_view',aishaLi);let info=await call('chat_info',aishaLi);assert.equal(info.can_post,false);assert.equal(info.is_member,false);
 await as(li);info=await call('chat_info',aishaLi);assert.equal(info.audit.length,1,'Opening twice in half an hour is logged once');assert.equal(info.audit[0].name,'Rui Costa');assert.equal(info.admins_can_read,true);
 await as(sam);await db.exec('reset role');await db.query("update public.chat_settings set factory_admin_read_team=false");
 await as(rui);assert.equal(await call('can_access_chat',aishaLi),false,'Turning admin viewing off hides team chats from admins');assert.ok(!(await list()).some(t=>t.id===aishaLi));
 await db.exec('reset role');await db.query("update public.chat_settings set factory_admin_read_team=true");

 // Read state, stars, pins.
 await as(li);threads=await list();assert.equal(threads.find(t=>t.id===production).unread,2);await call('chat_mark_read',production);assert.equal((await list()).find(t=>t.id===production).unread,0);
 await as(rui);info=await call('chat_info',production);assert.ok(info.reads.some(r=>r.id===li),'Seen by');
 await call('chat_set_state',production,'starred',true);await call('chat_set_state',production,'archived',true);threads=await list();assert.equal(threads.find(t=>t.id===production).starred,true);assert.equal(threads.find(t=>t.id===production).archived,true);
 await assert.rejects(call('chat_set_state',production,'title',true),/Invalid/);
 await call('chat_pin_message',note.id,true);assert.ok((await rows(`select pinned_at from public.admin_chat_messages where id='${note.id}'`))[0].pinned_at,'Any member may pin a message');
 await as(aisha);await assert.rejects(db.query("update public.admin_chat_messages set body='changed' where id=$1",[note.id]).then(r=>{if(!r.affectedRows)throw new Error('row-level security');}),/row-level|security|denied/);
 const edited=await call('change_chat_message',note.id,'edit','Line 1 starts after lunch',(await rows(`select created_at from public.admin_chat_messages where id='${note.id}'`))[0].created_at);assert.equal(edited,note.id,'Own team messages can be edited');
 await as(li);await assert.rejects(call('chat_pin_message',note.id,false).then(()=>call('chat_add_member',aishaLi,rui)),/Only members/,'Direct chats take no new members');
 await as(rui);await call('chat_add_member',production,factory);await assert.rejects(call('chat_add_member',production,cutter),/cannot join/);

 // Ceriga ↔ factory: the support thread and person-to-person chats.
 const support=await call('start_chat',null);await as(sam);await db.exec('reset role');await db.query('update public.admin_chat_threads set assigned_to=$1 where id=$2',[sam,support]);
 await db.query("insert into public.chat_away(user_id,starts_on,ends_on,cover_user_id) values($1,current_date,current_date+7,$2)",[sam,priya]);
 await as(sam);await db.query("insert into public.admin_chat_messages(thread_id,sender,body) values($1,'admin','Could you confirm January capacity?')",[support]);
 threads=await list();const supportRow=threads.find(t=>t.id===support);assert.equal(supportRow.section,'factories');assert.equal(supportRow.title,'Two Manufacturing');
 assert.ok(!threads.some(t=>t.id===production),'Superadmins are not shown factory team chats');
 await as(rui);info=await call('chat_info',support);assert.equal(info.handover.name,'Sam E.');assert.equal(info.handover.cover,'Priya S.');
 assert.deepEqual(info.people.filter(p=>p.group==='ceriga').map(p=>[p.name,p.role]),[['Sam E.','account_manager'],['Priya S.','ceriga']]);assert.ok(info.people.some(p=>p.id===aisha&&p.group==='factory'));
 const cross=await call('chat_start',[sam],null,false);threads=await list();assert.equal(threads.find(t=>t.id===cross).section,'ceriga');assert.equal(threads.find(t=>t.id===cross).title,'Sam E.');
 await send(cross,'Thanks for the photos');
 await as(sam);threads=await list();assert.equal(threads.find(t=>t.id===cross).section,'direct');assert.equal(threads.find(t=>t.id===cross).factory_name,'Two Manufacturing');
 await as(aisha);assert.ok(!(await list()).some(t=>t.id===cross),'Person-to-person chats with Ceriga are private to the two people');
 await as(otherOwner);assert.equal(await call('can_access_chat',cross),false);assert.equal(await call('can_access_chat',production),false);assert.equal((await rows('select * from public.admin_chat_messages')).length,0,'Other factories see nothing');
 await assert.rejects(call('chat_add_member',production,otherOwner),/Only members/);

 // Ceriga team: groups, direct chats and the superadmin reading view.
 await as(sam);people=await call('chat_people');assert.deepEqual(people.ceriga.map(p=>p.id),[priya]);assert.ok(people.factory_people.some(p=>p.id===aisha&&p.factory_name==='Two Manufacturing'));
 const ops=await call('chat_start',[priya],'ops',true);const samLi=await call('chat_start',[li],null,false);
 await assert.rejects(call('chat_start',[priya,aisha],'mixed',true),/Ceriga staff/);
 await as(priya);await send(ops,'Atlas is nearly full in Jan');assert.equal((await list()).find(t=>t.id===ops).section,'ceriga_team');
 await as(li);assert.equal((await list()).find(t=>t.id===samLi).title,'Sam E.');
 const priyaDm=await (async()=>{await as(priya);const thread=await call('chat_start',[sam],null,false);await send(thread,'Can you cover Kora next week?');return thread;})();
 const third=randomUUID();await db.exec('reset role');await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'tom@ceriga.io',now())",[third]);await db.query("insert into public.superadmin_emails(email) values('tom@ceriga.io') on conflict do nothing");
 await asAccount(db,third,'tom@ceriga.io');threads=await list();const viewing=threads.find(t=>t.id===priyaDm);assert.equal(viewing.section,'view');assert.equal(viewing.view_only,true);
 assert.equal(await call('can_post_chat',priyaDm),false,'Superadmins read Ceriga team chats without posting');await call('chat_log_view',priyaDm);
 await as(priya);assert.equal((await call('chat_info',priyaDm)).audit.length,1);

 // Announcements: audience, per-factory reading, stats and nudges.
 await as(sam);await assert.rejects(call('chat_post_announcement','',[],{type:'all'}),/Write/);await assert.rejects(call('chat_post_announcement','x',[],{type:'country',country:'Mars'}),/No factories/);
 const all=await call('chat_post_announcement','Christmas closures: please confirm your dates',[],{type:'all'});
 const turkey=await call('chat_post_announcement','Turkey only update',[],{type:'country',country:'turkey'});
 await as(aisha);threads=await list();const news=threads.find(t=>t.section==='announcements');assert.equal(news.view_only,true);assert.equal(news.last_message,'Christmas closures: please confirm your dates','Announcements for other countries stay hidden');assert.equal(news.unread,1);
 assert.deepEqual((await rows('select id from public.admin_chat_messages where audience is not null')).map(r=>r.id),[all]);
 await assert.rejects(db.query("insert into public.admin_chat_messages(thread_id,sender,body) values($1,'participant','reply')",[news.id]),/access denied|row-level/i,'Factories cannot reply to announcements');
 await call('chat_mark_read',news.id);
 await as(otherOwner);threads=await list();assert.equal(threads.find(t=>t.section==='announcements').last_message,'Turkey only update');
 await as(sam);let stats=await call('chat_announcement_stats');const first=stats.messages.find(m=>m.id===all);
 assert.equal(first.factories,2);assert.equal(first.people,6,'Owners and members with Messages at both factories');assert.equal(first.seen,1);assert.equal(first.factories_seen,1);
 assert.equal(stats.latest_id,turkey);assert.deepEqual(stats.unread_factories.map(f=>[f.name,f.seen,f.people]),[['Atlas Knit',0,2]]);
 assert.equal(await call('chat_nudge_factories',[other]),1);assert.equal((await rows("select * from public.portal_notifications where user_id='"+other+"' and category='message'")).length,1);
 await as(rui);await assert.rejects(call('chat_announcement_stats'),/Super admin/);await assert.rejects(call('chat_nudge_factories',[factory]),/Super admin/);await assert.rejects(call('chat_post_announcement','x',[],{type:'all'}),/Super admin/);

 // Settings switch whole kinds of chat off.
 await as(sam);await db.query(`update public.chat_settings set rules=rules||'{"factory_team":false}'`);
 await as(aisha);await assert.rejects(call('chat_start',[li],'line',true),/turned off/);await assert.rejects(send(production,'still there?'),/access denied|row-level/i);
 await as(sam);await db.query(`update public.chat_settings set rules=rules||'{"factory_team":true}'`);
 await as(rui);await assert.rejects(db.query("update public.chat_settings set auto_translate=false"),/permission|denied|row-level/i).catch(async()=>{assert.equal((await rows('select auto_translate from public.chat_settings'))[0].auto_translate,true,'Only superadmins change settings');});
 await assert.rejects(db.query("insert into public.chat_quick_replies(body) values('hi')"),/row-level|denied/);
 await as(sam);await db.query("insert into public.chat_quick_replies(body,sort) values('Thanks, noted',1)");assert.equal((await rows('select * from public.chat_quick_replies')).length,1);

 // Old support tools keep working.
 await as(rui);const order=await call('chat_order_lookup',support,'',1);assert.equal(order.total,0);
 await as(sam);await db.exec('reset role');assert.equal(await call('chat_purge_history'),0,'Nothing is old enough to remove');
 assert.equal((await rows("select jobname from cron.job where jobname='ceriga-chat-retention'")).length,1);
 for(const table of['chat_members','chat_user_state','chat_view_log','chat_settings','chat_quick_replies','chat_away'])
   assert.equal((await rows(`select 1 from pg_policies where tablename='${table}' and policyname='superadmin_full_access'`)).length,1,table+' gives superadmins full access');
 console.log('PASS messages hub database: factory team groups and direct chats, Ceriga team, Ceriga ↔ factory person chats, read-only admin viewing with an audit log, read state and pins, announcements by audience with stats and nudges, settings rules, handover and isolation between factories');
}finally{await db.close();}
