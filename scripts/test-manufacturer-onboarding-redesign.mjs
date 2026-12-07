import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount, issueTestWorkspaceInvitation } from './support/testDatabase.mjs';
const db = await testDatabase();
const [factory, other, staff, customer, admin] = Array.from({ length: 5 }, randomUUID);
const setup = { version: 2, section: 4, visited: [0, 1, 2, 3], values: { tolerances: '± 1 cm', colourMatching: 'Pantone reference; approval required' } };
try {
  for (const id of [factory, other, staff, customer, admin]) await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())', [id, id === admin ? 'owner@ceriga.io' : id + '@example.invalid']);
  for (const id of [factory, other]) {
    await db.query("update profiles set role='manufacturer'where id=$1", [id]);
    await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,profile_details)values($1,'Existing factory','active',true,'{\"companyDescription\":\"Preserve\",\"capabilitiesMap\":{\"Cut and sew\":\"outsourced\"}}')", [id]);
  }
  await asAccount(db, factory);
  const before = (await db.query('select * from manufacturer_profiles where user_id=$1', [factory])).rows[0];
  assert.equal(before.profile_details.onboardingSetup, undefined, 'Migration must not populate existing profiles');
  const payload = { ...before.profile_details, onboardingSetup: setup, factoryName: 'Existing factory', capabilitiesMap: { 'Cut and sew': 'outsourced' } };
  await db.query('select save_manufacturer_profile($1,false)', [payload]);
  let saved = (await db.query('select factory_workspace_profile()r')).rows[0].r;
  assert.deepEqual(saved.profile_details.onboardingSetup, setup);
  assert.equal(saved.onboarding_complete, true);
  assert.equal(saved.profile_details.capabilitiesMap['Cut and sew'], 'outsourced');
  assert.equal(saved.profile_details.companyDescription, 'Preserve');
  await db.query('select save_manufacturer_profile($1,false)', [{ ...payload, onboardingSetup: undefined, companyDescription: 'Older client edit' }]);
  saved = (await db.query('select factory_workspace_profile()r')).rows[0].r;
  assert.deepEqual(saved.profile_details.onboardingSetup, setup, 'Older clients must not erase v2 setup');
  for (const invalid of [{ ...setup, section: 12 }, { ...setup, section: '4' }, { ...setup, version: 3 }, { ...setup, visited: [0, 13] }, { ...setup, visited: ['1'] }, { ...setup, values: { status: 'verified' } }, { ...setup, values: { tolerances: 'x'.repeat(2001) } }, { ...setup, values: { tolerances: true } }, { ...setup, customerId: other }]) {
    await assert.rejects(db.query('select save_manufacturer_profile($1,false)', [{ ...payload, onboardingSetup: invalid }]), /Invalid onboarding/);
  }
  assert.deepEqual((await db.query('select factory_workspace_profile()r')).rows[0].r.profile_details.onboardingSetup, setup, 'Failed writes must retain the saved draft');
  await db.exec('reset role');
  const evidencePath = factory + '/onboarding/qa/evidence.pdf';
  await db.query("insert into storage.objects(bucket_id,name,metadata)values('manufacturer-assets',$1,'{\"mimetype\":\"application/pdf\"}')", [evidencePath]);
  await asAccount(db, factory);
  const withEvidence = { ...setup, evidence: [{ path: evidencePath, name: 'Evidence.pdf', section: 3 }] };
  await db.query('select save_manufacturer_profile($1,false)', [{ ...payload, onboardingSetup: withEvidence }]);
  assert.equal((await db.query('select factory_onboarding_evidence_unused($1)r', [evidencePath])).rows[0].r, false);
  await assert.rejects(db.query('select save_manufacturer_profile($1,false)', [{ ...payload, onboardingSetup: { ...setup, evidence: [{ path: other + '/private.pdf', name: 'Private.pdf', section: 3 }] } }]), /belonging/);
  await db.query('select save_manufacturer_profile($1,false)', [payload]);
  assert.equal((await db.query('select factory_onboarding_evidence_unused($1)r', [evidencePath])).rows[0].r, true);
  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int n from storage.objects where name=$1", [evidencePath])).rows[0].n, 1, 'Removing a reference must not delete evidence');
  await asAccount(db, factory);

  await assert.rejects(db.query('select save_manufacturer_profile($1,true)', [payload]), /Complete|Select|Confirm|MOQ|timeline|lead/i, 'Incomplete setup cannot bypass the production activation gate');
  const invitation = await issueTestWorkspaceInvitation(db, { email: staff + '@example.invalid', role: 'staff' });
  await asAccount(db, staff); await db.query('select accept_factory_invitation($1)', [invitation.token]);
  await assert.rejects(db.query('select save_manufacturer_profile($1,false)', [payload]), /denied|permission/i);
  await db.exec('reset role');await db.query("update manufacturer_team_members set permissions=array['settings']where user_id=$1 and manufacturer_id=$2",[staff,factory]);await asAccount(db,staff);
  const staffFile=factory+'/onboarding/staff/evidence.pdf';
  await db.query("insert into storage.objects(bucket_id,name,owner,metadata)values('manufacturer-assets',$1,$2,'{\"mimetype\":\"application/pdf\"}')",[staffFile,staff]);
  assert.equal((await db.query('select factory_asset_can_read($1,$2)r',[staffFile,staff])).rows[0].r,true);
  assert.equal((await db.query('select count(*)::int n from storage.objects where name=$1',[staffFile])).rows[0].n,1);
  assert.equal((await db.query('select factory_asset_can_read($1,$2)r',[factory+'/verification/private.pdf',factory])).rows[0].r,false);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name,owner)values('manufacturer-assets',$1,$2)",[other+'/onboarding/forbidden.pdf',staff]),/row-level security/);
  await asAccount(db,factory);
  const sharedSetup={...setup,evidence:[{path:staffFile,name:'Staff.pdf',section:3}]};await db.query('select save_manufacturer_profile($1,false)',[{...payload,onboardingSetup:sharedSetup}]);
  assert.equal((await db.query('select factory_asset_can_read($1,$2)r',[staffFile,staff])).rows[0].r,true);
  assert.equal((await db.query('select count(*)::int n from storage.objects where name=$1',[staffFile])).rows[0].n,1);
  await db.query('select save_manufacturer_profile($1,false)',[payload]);

  await asAccount(db, other);
  assert.equal((await db.query('select *from manufacturer_profiles where user_id=$1', [factory])).rows.length, 0);
  assert.equal((await db.query('select factory_workspace_profile()r')).rows[0].r.profile_details.onboardingSetup, undefined);
  await asAccount(db, customer); await assert.rejects(db.query('select factory_onboarding_evidence_unused($1)',[factory+'/private.pdf']),/access denied/); await assert.rejects(db.query('select save_manufacturer_profile($1,false)', [payload]), /manufacturer|denied/i);
  await asAccount(db, admin, 'owner@ceriga.io');
  assert.equal((await db.query('select *from manufacturer_profiles where user_id=$1', [factory])).rows.length, 1);
  await db.exec('reset role');
  const migration = await fs.readFile('supabase/migrations/20261201020000_manufacturer_onboarding_redesign.sql', 'utf8');
  await db.exec(migration); await db.exec(migration);
  assert.deepEqual((await db.query('select profile_details from manufacturer_profiles where user_id=$1', [factory])).rows[0].profile_details.onboardingSetup, setup);
  await db.exec('set role anon'); await assert.rejects(db.query('select validate_factory_onboarding_setup()'), /permission denied/);
  console.log('PASS onboarding metadata persistence, Unicode, legacy saves, repeatable migration, validation, atomic errors, completion gate, factory/team/customer isolation and super admin reads.');
} finally { await db.close(); }
