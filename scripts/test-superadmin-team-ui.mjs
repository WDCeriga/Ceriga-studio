import assert from 'node:assert/strict';import { localeMocks } from './support/localeMocks.mjs';import {readFile} from 'node:fs/promises';import {transformWithEsbuild} from 'vite';import * as React from 'react';import * as Icons from 'lucide-react';import {renderToStaticMarkup} from 'react-dom/server';
const load=async(path,imports)=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile(path,'utf8'),path,{format:'cjs',target:'es2022'})).code)(React,n=>n.endsWith('.css')?{}:(n in imports?imports[n]:(()=>{throw Error('Unexpected import '+n);})()),m,m.exports);return m.exports;};
const catalog=await load('src/app/lib/platformWorkerCatalog.ts',{});
const authority=Object.fromEntries(catalog.workerFeatures.flatMap(f=>f.actions.map(a=>[f.id+'.'+a,'all'])));
let index=0,overrides={},search='',ctx;
const perms=(list)=>Object.fromEntries(list.map(k=>k.split('=')).map(([k,v])=>[k,v||'all']));
const roles=[
 {id:'ops',name:'Operations admin',description:'',permissions:perms(['orders.view','orders.edit','orders.assign','orders.export','quality.view','quality.edit','manufacturers.view','shipping.view','shipping.edit','communication.view','communication.edit','workers.view']),revision:1,is_default:false,assignable:true,worker_count:1},
 {id:'rev',name:'Production reviewer',description:'',permissions:perms(['orders.view=assigned','quality.view=assigned','quality.edit=assigned']),revision:1,is_default:true,assignable:true,worker_count:1},
 {id:'fin',name:'Finance',description:'',permissions:perms(['orders.view','reports.view','reports.export','quotations.view']),revision:1,is_default:false,assignable:true,worker_count:1}];
const workers=[
 {user_id:'w1',name:'Aoife Byrne',email:'aoife@example.com',role_id:'ops',role_name:'Operations admin',status:'active',revision:2,joined_at:'2026-11-18',last_active_at:new Date().toISOString()},
 {user_id:'w2',name:'Jamie Walsh',email:'jamie@example.com',role_id:'rev',role_name:'Production reviewer',status:'active',revision:1,joined_at:'2026-11-10',last_active_at:new Date(Date.now()-86400000).toISOString()},
 {user_id:'w3',name:'Alex Morgan',email:'alex@example.com',role_id:'fin',role_name:'Finance',status:'suspended',revision:1,joined_at:'2026-11-17',last_active_at:'2026-12-02T10:00:00Z'}];
const invitations=[
 {id:'i1',email:'ops@example.com',role_id:'ops',role_name:'Operations admin',state:'Invited',revision:1,created_at:'2026-12-04T10:00:00Z',expires_at:'2026-12-11T10:00:00Z',delivery_status:'sent'},
 {id:'i2',email:'review@example.com',role_id:'rev',role_name:'Production reviewer',state:'Invited',revision:1,created_at:'2026-12-02T10:00:00Z',expires_at:'2026-12-09T10:00:00Z',delivery_status:'failed'},
 {id:'i3',email:'finance@example.com',role_id:'fin',role_name:'Finance',state:'Expired',revision:1,created_at:'2026-11-20T10:00:00Z',expires_at:'2026-11-27T10:00:00Z'},
 {id:'i4',email:'alex@example.com',role_id:'fin',role_name:'Finance',state:'Accepted',revision:1,created_at:'2026-11-17T10:00:00Z',expires_at:'2026-11-24T10:00:00Z'}];
const data={roles,workers,invitations},owners=[{user_id:'o',name:'Sam Eboda',email:'sam@ceriga.co',last_active_at:new Date().toISOString(),is_you:true}];
ctx=authority;const imports={...localeMocks,react:{...React,useEffect:()=>{},useRef:v=>({current:v}),useState:init=>{const i=index++;return React.useState(i in overrides?overrides[i]:init);}},'lucide-react':Icons,
 'react-router':{Link:({to,children,...p})=>React.createElement('a',{...p,href:to},children),useSearchParams:()=>[new URLSearchParams(search),()=>{}]},
 '../../lib/platformWorkers':{workerRpc:async()=>null,useWorkerContext:()=>({context:{permissions:ctx}}),workerChanged:()=>{}},
 '../../lib/platformWorkerCatalog':catalog,'../../lib/workspaceInvitations':{sendWorkspaceInvitation:async()=>''},'../../components/ConfirmDialog':{ConfirmDialog:()=>null}};
const view=await load('src/app/pages/superadmin/SuperAdminTeam.tsx',imports);
const render=(props={})=>renderToStaticMarkup(React.createElement(()=>{index=0;return React.createElement(view.SuperAdminTeam,props);}));
const base={0:data,1:owners};
let html;overrides={...base};html=render();
assert.match(html,/Team &amp; roles/);assert.match(html,/aria-current="page"[^>]*>Members/);assert.match(html,/Sam Eboda/);assert.match(html,/Owner access/);
assert.equal((html.match(/Manage access for/g)||[]).length,3);assert.match(html,/4 members · 2 pending invitations/);assert.match(html,/Invite member/);assert.match(html,/Suspended/);assert.match(html,/Today/);assert.match(html,/Yesterday/);
search='tab=invitations';html=render();search='';
assert.match(html,/aria-current="page"[^>]*>Invitations/);assert.equal((html.match(/>Resend</g)||[]).length,2);assert.equal((html.match(/>Revoke</g)||[]).length,2);assert.match(html,/Send new invite/);assert.match(html,/View member/);assert.match(html,/Email not delivered/);assert.doesNotMatch(html,/Copy link/);
html=render({rolesView:true});assert.match(html,/Permission overview/);assert.match(html,/Create role/);assert.match(html,/View · assigned/);assert.match(html,/Manage · assigned/);assert.match(html,/Edit role Finance/);
overrides={...base,8:{kind:'invite'},12:'rev'};html=render();assert.match(html,/Invite a team member/);assert.match(html,/This role can/);assert.match(html,/Quality control: Manage · assigned/);assert.match(html,/Invitation expires after 7 days/);assert.doesNotMatch(html,/Copy link|shareable/i);assert.match(html,/Create a new role/);
assert.match(html,/<button type="submit"[^>]*disabled=""[^>]*>Send invitation/,'name is required');
overrides={...base,8:{kind:'role',role:roles[2]}};html=render({rolesView:true});assert.match(html,/Edit role/);assert.match(html,/1 member has this role/);assert.match(html,/Delete role/);assert.match(html,/Fine-tune individual actions/);
overrides={...base,8:{kind:'member',worker:workers[2]},12:[]};html=render();assert.match(html,/Manage member access/);assert.match(html,/Remove from team/);assert.match(html,/No access changes recorded yet/);
overrides={...base,8:{kind:'member',worker:workers[0]},12:[{action:'change_role',created_at:'2026-11-21T10:00:00Z',actor_name:'Sam Eboda',role_name:'Operations admin'}]};html=render();assert.match(html,/Role changed to Operations admin by Sam Eboda/);assert.doesNotMatch(html,/Remove from team/);
overrides={...base,8:{kind:'member',worker:workers[0]},13:'Worker management access denied'};html=render();assert.match(html,/role="alert"[^>]*>Worker management access denied/);
overrides={};html=render();assert.match(html,/Loading team and roles/);
overrides={2:'Super admin access required'};html=render();assert.match(html,/role="alert"/);assert.match(html,/Try again/);assert.doesNotMatch(html,/Loading team/);
overrides={0:{roles:[],workers:[],invitations:[]},1:[]};html=render();assert.match(html,/No team members yet/);assert.match(html,/0 members · 0 pending invitations/);
search='tab=invitations';html=render();search='';assert.match(html,/No invitations yet/);
html=render({rolesView:true});assert.match(html,/No roles yet/);
overrides={...base,5:'nobody'};html=render();assert.match(html,/Nothing matches these filters/);assert.match(html,/Clear filters/);
// Limited authority: no invite, no manage, read-only matrix.
ctx={'workers.view':'all','roles.view':'all'};overrides={...base};html=render();ctx=authority;assert.doesNotMatch(html,/Invite member/);assert.match(html,/Manage access for/);
ctx={'roles.view':'all'};html=render({rolesView:true});ctx=authority;assert.doesNotMatch(html,/Edit role Finance/);assert.doesNotMatch(html,/>Create role</);
// Permission levels.
const orders=catalog.workerFeatures.find(f=>f.id==='orders'),workersF=catalog.workerFeatures.find(f=>f.id==='workers');
assert.equal(view.featureLevel({},orders),'none');assert.equal(view.featureLevel({'orders.view':'assigned'},orders),'view:assigned');assert.equal(view.featureLevel({'orders.view':'all','orders.edit':'all'},orders),'custom');
let p=view.setFeatureLevel({},authority,orders,'manage:assigned');assert.deepEqual(Object.keys(p).filter(k=>k.startsWith('orders.')).sort(),['orders.assign','orders.edit','orders.export','orders.view']);assert.equal(view.featureLevel(p,orders),'manage:assigned');assert.equal(p['workers.view'],'all','assign needs the staff list');
p=view.setFeatureLevel(p,authority,orders,'view:all');assert.equal(view.featureLevel(p,orders),'view:all');p=view.setFeatureLevel(p,authority,orders,'none');assert.equal(p['orders.view'],undefined);
assert.equal(view.setFeatureLevel({'workers.view':'all'},authority,workersF,'custom')['workers.view'],'all');
assert.throws(()=>view.setFeatureLevel({},{'orders.view':'assigned'},orders,'view:all'),/cannot grant/);
const portal=await readFile('src/app/components/WorkersArea.tsx','utf8');assert.match(portal,/export function WorkersArea/);
console.log('PASS superadmin Team & roles: members/owners, invitations actions, role matrix, invite/role/access drawers, loading/error/empty states, limited authority and permission levels');
