import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{transformWithEsbuild}from'vite';
const source=await readFile('src/app/lib/superadminDb.ts','utf8');const start=source.indexOf('async function loadfetchManufacturerList()'),end=source.indexOf('\nexport async function',start);const body=source.slice(start,source.indexOf('\n}',start)+2).replace('async function loadfetchManufacturerList','async function load');
const stamp='2026-11-08T12:00:00Z',profiles=Array.from({length:4},(_,i)=>({id:String(i),role:i===3?'worker':'manufacturer',email:i+'@example.invalid',created_at:stamp,updated_at:stamp})),factories=profiles.map((p,i)=>({user_id:p.id,factory_name:'Factory '+i,status:'active',onboarding_complete:true,updated_at:stamp}));let failure=false,empty=false;
const client={from:table=>{let ids=null;const q={select(){return q},eq(){return q},order:async()=>({data:empty?[]:profiles.filter(p=>p.role==='manufacturer')}),not:async()=>({data:[]}),in:async(_field,value)=>({data:profiles.filter(p=>value.includes(p.id)),error:failure?{message:'Owner read failed'}:null}),then(resolve){return Promise.resolve({data:empty?[]:factories}).then(resolve)}};return q}};
const m={exports:{}};new Function('module','exports','getSupabase','getLocalManufacturerList','isSupabaseConfigured','adminLoadError',(await transformWithEsbuild(body+'\nexport {load};','directory.ts',{format:'cjs'})).code)(m,m.exports,()=>client,()=>[],true,(error,label)=>new Error(error.message));
assert.equal((await m.exports.load()).length,4);assert.equal((await m.exports.load()).find(r=>r.userId==='3').name,'Factory 3');failure=true;await assert.rejects(m.exports.load(),/Owner read failed/);failure=false;empty=true;assert.deepEqual(await m.exports.load(),[]);console.log('PASS manufacturer directory: all four saved factories included despite owner role, checked fallback errors and empty database.');

const patchSource=source.slice(source.indexOf('export async function adminPatchManufacturerProfile('),source.indexOf('export async function getPlatformSetting'));
let mode='ok', invalidations=0;
const writes=[];
const db={
  from(name){assert.equal(name,'manufacturer_profiles');return this;},
  eq(key,value){assert.equal(key,'user_id');assert.equal(value,'3');return this;},
  select(key){assert.equal(key,'user_id');return this;},
  maybeSingle(){return mode==='readError'?{error:Error('read failed')}:{data:{user_id:'3'}};},
  update(payload){writes.push(payload);return this;},
  single(){return mode==='noRow'?{error:Error('no row')}:{data:{user_id:'3'}};},
};
const patches={exports:{}};
new Function('module','exports','getSupabase','requireConfigured','invalidateSuperadminReads',
  (await transformWithEsbuild(patchSource,'patch.ts',{format:'cjs'})).code)(patches,patches.exports,()=>db,()=>{},()=>invalidations++);
const saveNote=()=>patches.exports.adminPatchManufacturerProfile('3',{internalNotes:'Check sample'});
mode='readError';
await assert.rejects(saveNote(),/read failed/);
assert.equal(writes.length,0);
mode='noRow';
await assert.rejects(saveNote(),/no row/);
assert.equal(invalidations,0);
mode='ok';
await saveNote();
assert.equal(invalidations,1);
assert.deepEqual(writes.at(-1),{internal_notes:'Check sample'});
console.log('PASS factory profile note-only update, lookup failure and missing write confirmation');


