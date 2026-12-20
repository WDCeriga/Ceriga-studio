import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),[admin,buyer,buyer2,factory,other,sam,staff]=Array.from({length:7},randomUUID);
const mail=id=>id===admin?'owner@ceriga.io':id.slice(0,8)+'@example.invalid';
const as=id=>asAccount(db,id,mail(id));
const rpc=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) r`,args)).rows[0].r;
try{
 const migration=await readFile('supabase/migrations/202612210001_factory_setup_redesign.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 for(const id of[admin,buyer,buyer2,factory,other,sam,staff])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,mail(id)]);
 await db.query("update public.profiles set role='manufacturer' where id=any($1)",[[factory,other]]);
 for(const id of[factory,other])await db.query("insert into public.manufacturer_profiles(user_id,factory_name,status) values($1,'Atlas Knit','onboarding')",[id]);
 await db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,member_name,joined_at,permissions) values($1,$2,'admin','Sam',now()+interval '1 second',array['settings','verification','team']),($1,$3,'staff','Ali',now()+interval '2 seconds',null)",[factory,sam,staff]);

 // State, assignments and reminders.
 await as(factory);let state=await rpc('factory_setup_state');
 assert.deepEqual([state.assignments,state.requests,state.portfolio,state.verified],[[],[],0,false]);
 assert.deepEqual(state.members.map(m=>[m.name,m.canEdit]).slice(1),[['Sam',true],['Ali',false]]);
 state=await rpc('factory_setup_assign','calendar',sam);assert.equal(state.assignments[0].member,sam);
 await assert.rejects(rpc('factory_setup_assign','calendar',staff),/can manage factory settings/);
 await assert.rejects(rpc('factory_setup_assign','calendar',other),/active team member/);
 await assert.rejects(rpc('factory_setup_assign','nope',sam),/setup step/);
 await rpc('factory_setup_remind','calendar');await assert.rejects(rpc('factory_setup_remind','calendar'),/already sent/);
 await assert.rejects(rpc('factory_setup_remind','team'),/not assigned/);
 await db.exec('reset role');assert.equal((await db.query("select count(*)::int n from public.portal_notifications where user_id=$1 and category='team'",[factory])).rows[0].n,2);await as(factory);

 // Asking Ceriga: an admin task, its status comes back to the factory.
 const soon=new Date(Date.now()+864e5).toISOString();
 await assert.rejects(rpc('factory_setup_request','call','Türkçe',null,''),/Choose a time/);await assert.rejects(rpc('factory_setup_request','help','',null,' '),/Write your question/);
 state=await rpc('factory_setup_request','call','Türkçe',soon,'Please');assert.equal(state.requests[0].status,'open');
 await db.exec('reset role');const task=(await db.query('select * from public.admin_tasks')).rows[0];
 assert.match(task.title,/Setup call with Atlas Knit/);assert.match(task.description,/Language: Türkçe/);assert.equal(task.manufacturer_id,factory);
 await db.query("update public.admin_tasks set status='in_progress' where id=$1",[task.id]);
 await as(factory);state=await rpc('factory_setup_state');assert.equal(state.requests[0].status,'in_progress');
 state=await rpc('factory_setup_request_cancel',state.requests[0].id);assert.equal(state.requests[0].status,'cancelled');
 await db.exec('reset role');assert.equal((await db.query('select status from public.admin_tasks')).rows[0].status,'cancelled');

 // Isolation.
 await as(other);assert.equal((await rpc('factory_setup_state')).requests.length,0);
 for(const table of['factory_setup_assignments','factory_setup_requests'])assert.equal((await db.query('select * from public.'+table)).rows.length,0,table+' is private to the factory');
 await assert.rejects(rpc('factory_setup_request_cancel',state.requests[0].id),/not found/);
 for(const id of[buyer,staff]){await as(id);await assert.rejects(rpc('factory_setup_state'),/permission required/);await assert.rejects(rpc('factory_setup_matches'),/permission required/);}
 await as(factory);await assert.rejects(db.query("insert into public.factory_setup_requests(manufacturer_id,kind) values($1,'help')",[factory]),/row-level security/);
 await as(admin);assert.equal((await db.query('select * from public.factory_setup_requests')).rows.length,1);assert.equal((await db.query('select * from public.factory_setup_assignments')).rows.length,1);
 await db.exec('reset role;set role anon');await assert.rejects(rpc('factory_setup_state'),/permission denied/);await db.exec('reset role');

 // Setup answers: saved with the profile, kept when an older client leaves them out, and validated.
 await as(factory);
 const profile={factoryName:'Atlas Knit',contactName:'A',contactEmail:'a@b.co',contactPhone:'1',country:'Türkiye',city:'Izmir',manufacturerTypes:['Cut-and-sew factory'],garments:['Hoodies','Bombers'],
  garmentDetails:{Hoodies:{confirmed:true,materials:['Brushed Fleece'],minGsm:280,maxGsm:450},Bombers:{confirmed:true,materials:['Nylon']}},capabilitiesMap:{},capabilityAnswers:{'Screen printing':'ask','Foil printing':'no'},
  shippingMethods:['Courier shipping'],shippingDestinations:['UK'],generalMoq:50,monthlyCapacity:1000,sampleLeadTimeMinDays:5,sampleLeadTimeMaxDays:10,bulkLeadTimeMinDays:20,bulkLeadTimeMaxDays:30,
  factorySetup:{version:3,done:['factory'],values:{legalName:'Atlas Ltd'}}};
 const save=(p,complete=false)=>rpc('save_manufacturer_profile',JSON.stringify(p),complete);
 const details=async()=>(await rpc('factory_workspace_profile')).profile_details;
 await assert.rejects(save({...profile,capabilityAnswers:{}},true),/capabilities/);
 await save(profile,true);assert.equal((await details()).factorySetup.values.legalName,'Atlas Ltd','Asking about every decoration is a complete answer');
 const{factorySetup,capabilityAnswers,...old}=profile;await save(old);assert.equal((await details()).factorySetup.values.legalName,'Atlas Ltd');assert.equal((await details()).capabilityAnswers['Screen printing'],'ask');
 for(const bad of[{factorySetup:{version:2,done:[]}},{factorySetup:{version:3,done:'x'}},{capabilityAnswers:{a:'yes'}},{factorySetup:{version:3,done:[],documents:[{path:other+'/onboarding/a.pdf',name:'a'}]}}])await assert.rejects(save({...profile,...bad}),/Invalid|belonging/);
 const path=factory+'/onboarding/x/reg.pdf';await db.exec('reset role');await db.query("insert into storage.objects(bucket_id,name,owner,metadata) values('manufacturer-assets',$1,$2,'{\"mimetype\":\"application/pdf\"}')",[path,factory]);
 await as(factory);await save({...profile,factorySetup:{...factorySetup,documents:[{path,name:'reg.pdf',kind:'registration'}]}});
 assert.equal(await rpc('factory_onboarding_evidence_unused',path),false);
 await as(sam);assert.equal(await rpc('factory_asset_can_read',path,factory),true);await as(staff);assert.equal(await rpc('factory_asset_can_read',path,factory),false);

 // Matching: ask is a question, no is a failure. Totals never carry one customer's wording.
 await as(factory);const settings={version:1,capabilitiesMap:{},capabilityAnswers,customCapabilities:[],capabilityCatalog:[],customMethodMoqs:[],garmentDetails:profile.garmentDetails,generalMoq:50,shippingDestinations:['UK']};
 await rpc('save_factory_operational_settings',JSON.stringify(settings));
 await db.exec('reset role;set session_replication_role=replica'); // Fixture orders skip the order workflow triggers.
 const order=async(user,caps,garment='hoodie',country='GB')=>(await db.query(`insert into public.orders(user_id,kind,product_name,garment_type,status,status_label,specifications,order_quantities,delivery_address)
   values($1,'production','Secret brand',$2,'submitted','x',$3,'{"bulkRuns":[{"kind":"bulk","targetTotal":100}]}',$4) returning id`,[user,garment,JSON.stringify({requiredCapabilities:caps}),JSON.stringify({country})])).rows[0].id;
 const requirement=async id=>(await db.query("select public.matching_requirements(o,m,s.settings) r from public.orders o,public.manufacturer_profiles m join public.manufacturer_customisation_settings s on s.user_id=m.user_id where o.id=$1 and m.user_id=$2",[id,factory])).rows[0].r;
 const asked=await requirement(await order(buyer,['Screen printing']));assert.equal(asked.eligible,true,JSON.stringify(asked));assert.ok(asked.warnings.includes('Ask the factory: Screen printing'));
 const refused=await requirement(await order(buyer,['Foil printing']));assert.deepEqual(refused.failures,['Decoration not offered: Foil printing']);
 await order(buyer2,['Foil printing']);await order(buyer,['Acme secret weave']);await order(buyer,[],'hoodie','US');
 await db.exec('set session_replication_role=origin');
 await as(factory);const matches=await rpc('factory_setup_matches');
 assert.equal(matches.orders,5);assert.equal(matches.fit,1);assert.deepEqual(matches.gains,[{kind:'decoration',count:2,detail:'Foil printing'},{kind:'decoration',count:1,detail:''},{kind:'region',count:1,detail:''}]);
 assert.ok(!JSON.stringify(matches).includes('Acme'));assert.ok(!JSON.stringify(matches).includes('Secret'));
 await as(other);assert.equal((await rpc('factory_setup_matches')).fit,0,'A factory with no answers fits nothing');
 await db.exec('reset role');assert.equal((await db.query("select public.calendar_garment_key('Dresses')=public.calendar_garment_key('dress') same")).rows[0].same,true);

 // Verified: the last finished review, and a small ranking boost.
 const verified=async()=>(await db.query('select public.factory_is_verified($1) v',[factory])).rows[0].v;
 assert.equal(await verified(),false);
 const submit=(version,status)=>db.query("insert into public.manufacturer_verification_submissions(manufacturer_id,version,registration_number,registered_address,document_paths,status) values($1,$2,'1','a','{x}',$3)",[factory,version,status]);
 await submit(1,'verified');await submit(2,'pending_review');assert.equal(await verified(),true,'A renewal in review keeps the badge');
 await submit(3,'changes_required');assert.equal(await verified(),false);
 assert.match((await db.query("select pg_get_functiondef('public.rank_manufacturers_for_order(uuid,date)'::regprocedure) d")).rows[0].d,/factory_is_verified\(id\) then 2/);

 // Superadmin sees the answers.
 await as(admin);const list=await rpc('factory_onboarding_checklist',factory);assert.equal(list.setup.values.legalName,'Atlas Ltd');assert.equal(list.capabilities['Foil printing'],'no');assert.equal(list.requests.length,1);assert.equal(list.requests[0].status,'cancelled');assert.ok(list.members.length>=1&&list.members.every(m=>m.id&&m.name));assert.equal(list.setup_complete,true);
 await as(factory);await assert.rejects(rpc('factory_onboarding_checklist',factory),/Superadmin/);
 console.log('PASS factory setup: repeatable migration, assignments and reminders, help requests as admin tasks, answer validation and retention, private documents, ask-per-order matching, anonymous match totals, verified boost and isolation.');
}finally{await db.close();}
