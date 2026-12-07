import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {transformWithEsbuild} from 'vite';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
async function load(path,imports={}) {const m={exports:{}};new Function('require','module','exports',(await transformWithEsbuild(await readFile(path,'utf8'),path,{format:'cjs'})).code)(name=>{if(!(name in imports))throw Error(name);return imports[name]},m,m.exports);return m.exports;}
const builder=await load('src/app/data/manufacturerBuilderCapabilities.ts');
const types=await load('src/app/data/manufacturerOnboardingTypes.ts',{'./manufacturerBuilderCapabilities':builder});
const methods=await load('src/app/data/manufacturerMethodConstraints.ts',{'./manufacturerOnboardingTypes':types});
const setup=await load('src/app/data/manufacturerOnboardingSetup.ts');
assert.equal(setup.simpleOnboardingSteps.length,6);
for(let i=0;i<12;i++) assert.ok([0,1,4,7,9,11].includes(setup.simpleOnboardingSection(i)));
const historical={onboardingSetup:{version:2,section:8,visited:[0,1,2,3,4,5,6,7],values:{tolerances:'± 1 cm'}}};
assert.equal(setup.simpleOnboardingSection(setup.onboardingSetup(historical).section),7);assert.equal(historical.onboardingSetup.section,8);
const legacy={capabilitiesMap:{Coverstitch:'outsourced'},customCapabilities:['Coverstitch'],capabilityCatalog:[{id:'custom:existing-coverstitch',name:'Coverstitch',category:'construction',custom:true}],customMethodMoqs:[{capabilityId:'custom:existing-coverstitch',method:'Coverstitch',moq:80}]};
assert.equal(methods.getSelectedMethods(legacy)[0].id,'custom:existing-coverstitch');assert.equal(methods.getActiveMethodConstraints(legacy)[0].moq,80);
const db=await testDatabase();const [factory,other]=[randomUUID(),randomUUID()];
try {
 const migration=await readFile('supabase/migrations/20261202020000_simplify_manufacturer_onboarding.sql','utf8');await db.exec(migration);await db.exec(migration);
 for(const id of [factory,other]) {await db.query('insert into auth.users(id,email)values($1,$2)',[id,id+'@example.invalid']);await db.query("update profiles set role='manufacturer'where id=$1",[id]);}
 await asAccount(db,factory);
 const payload={factoryName:'Unchanged factory',website:'https://example.invalid',yearsInOperation:17,companyDescription:'Original factory description',supportedLanguages:['Turkish'],garments:['T-shirts'],capabilitiesMap:{Coverstitch:'outsourced',Overdyeing:'in_house'},onboardingSetup:historical.onboardingSetup};
 await db.query('select save_manufacturer_profile($1,false)',[payload]);
 await db.query('select save_manufacturer_profile($1,false)',[{factoryName:'Updated contact',garments:['T-shirts'],capabilitiesMap:payload.capabilitiesMap}]);
 const saved=(await db.query('select factory_workspace_profile() v')).rows[0].v;
 assert.equal(saved.website,payload.website);assert.equal(saved.profile_details.yearsInOperation,17);assert.equal(saved.profile_details.companyDescription,payload.companyDescription);assert.deepEqual(saved.profile_details.onboardingSetup,historical.onboardingSetup);
 const operational={version:1,capabilitiesMap:payload.capabilitiesMap,customCapabilities:[],capabilityCatalog:methods.getCapabilityCatalog({...legacy,capabilitiesMap:payload.capabilitiesMap}),customMethodMoqs:legacy.customMethodMoqs};
 await db.query('select save_factory_operational_settings($1)',[operational]);
 const reloaded=(await db.query('select factory_operational_settings() v')).rows[0].v;assert.equal(reloaded.capabilitiesMap.Coverstitch,'outsourced');assert.equal(reloaded.capabilitiesMap.Overdyeing,'in_house');assert.ok(reloaded.capabilityCatalog.some(item=>item.id==='custom:existing-coverstitch'));
 await assert.rejects(db.query('select save_manufacturer_profile($1,true)',[{factoryName:'Incomplete'}]),/Complete|Select/);
 assert.equal((await db.query('select factory_workspace_profile()v')).rows[0].v.factory_name,'Updated contact');
 await asAccount(db,other);assert.equal((await db.query('select * from manufacturer_profiles where user_id=$1',[factory])).rows.length,0);
 console.log('PASS six display steps, all legacy resume IDs, preserved custom method IDs/MOQs, selected source persistence, preserved hidden fields and progress, atomic completion errors, repeatable migration and cross-factory isolation.');
} finally {await db.close();}
