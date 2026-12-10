import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {transformWithEsbuild} from 'vite';import * as React from 'react';import * as Icons from 'lucide-react';import {renderToStaticMarkup} from 'react-dom/server';
const load=async(path,imports)=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile(path,'utf8'),path,{format:'cjs',target:'es2022'})).code)(React,n=>n.endsWith('.css')?{}:(n in imports?imports[n]:(()=>{throw Error('Unexpected import '+n);})()),m,m.exports);return m.exports;};
let calls=[];const lib=await load('src/app/lib/adminTasks.ts',{'./supabaseClient':{getSupabase:()=>({rpc:async(name,args)=>{calls.push([name,args]);return{data:{ok:true},error:null};}})}});
assert.equal(lib.deadlineGroup({dueOn:'2026-12-01',status:'todo'},'2026-12-07'),'overdue');assert.equal(lib.deadlineGroup({dueOn:'2026-12-07',status:'todo'},'2026-12-07'),'today');assert.equal(lib.deadlineGroup({dueOn:null,status:'in_review'},'2026-12-07'),'none');assert.equal(lib.deadlineGroup({dueOn:'2026-12-01',status:'done'},'2026-12-07'),'closed');
await lib.loadTaskBoard({view:'mine',search:'qc',assignee:'',priority:'all',status:'open',deadline:'any'});assert.deepEqual(calls.at(-1),['admin_task_board',{p_view:'mine',p_search:'qc',p_assignee:null,p_priority:'all',p_status:'open',p_deadline:'any'}]);
assert.equal(lib.attachmentProblem({size:11*1024*1024,type:'application/pdf'}),'tooLarge');assert.equal(lib.attachmentProblem({size:10,type:'application/x-msdownload'}),'badType');assert.equal(lib.attachmentProblem({size:10,type:'image/png'}),null);
await lib.taskAction('t1','comment',{body:'Hi'});assert.deepEqual(calls.at(-1),['admin_task_action',{p_task:'t1',p_action:'comment',p_payload:{body:'Hi'}}]);
const links={order:{id:'o1',label:'ORD-3570F239 · Premium Cotton T-Shirt'},manufacturer:null,customer:{id:'c1',label:'Northline Studio'}};
const row=(id,title,dueOn,status='todo',extra={})=>({id,number:100,reference:'TSK-'+id,title,status,priority:'urgent',startOn:null,dueOn,completedAt:null,updatedAt:'2026-12-07T10:00:00Z',links,blocked:false,waitingOn:null,assignees:[{id:'a',name:'Sam Eboda'},{id:'b',name:'Maya Chen'}],...extra});
const board={today:'2026-12-07',counts:{overdue:1,dueSoon:2,outstanding:3,completed30:4},rows:[row('104','Review hoodie sample QC','2026-12-04','in_review',{blocked:true,waitingOn:['TSK-101']}),row('105','Confirm revised shipping quote','2026-12-07','in_progress'),row('106','Update supplier reference notes',null)]};
const detail={...row('104','Review hoodie sample QC','2026-12-04','in_review',{blocked:true}),description:'Compare the new sample with the approved spec.',revision:3,repeatUnit:'week',repeatEvery:2,remindBeforeDays:1,remindOverdue:true,nextTask:{id:'120',reference:'TSK-120'},
 attachments:[{id:'f1',path:'104/x-sample-qc-report.pdf',name:'sample-qc-report.pdf',mimeType:'application/pdf',size:204800,uploadedBy:'Sam Eboda',createdAt:'2026-12-05T09:00:00Z'}],
 reminders:[{kind:'due_soon',dueOn:'2026-12-04',status:'sent',recipient:'Maya Chen',sentAt:'2026-12-03T08:05:00Z',error:null},{kind:'overdue',dueOn:'2026-12-04',status:'failed',recipient:'Sam Eboda',sentAt:null,error:'Email delivery is not configured'}],createdAt:'2026-12-01T10:00:00Z',createdBy:'Sam Eboda',subtasks:[{id:'s1',title:'Confirm sample measurements',done:true},{id:'s2',title:'Review stitching photos',done:false}],comments:[{id:'c',author:'Aoife Byrne',body:'Measurements match.',createdAt:'2026-12-05T10:12:00Z'}],events:[{id:2,actor:'Sam Eboda',action:'status_changed',detail:{to:'in_review'},createdAt:'2026-12-05T11:00:00Z'},{id:1,actor:'Sam Eboda',action:'created',detail:{},createdAt:'2026-12-01T10:00:00Z'}],dependsOn:[{id:'101',reference:'TSK-101',title:'Approve fabric swatch',status:'in_progress'}],blocks:[{id:'110',reference:'TSK-110',title:'Release sample',status:'todo'}]};
let index=0,overrides={},params={};
const imports={...localeMocks,react:{...React,useEffect:()=>{},useState:init=>{const i=index++;return React.useState(i in overrides?overrides[i]:init);}},'lucide-react':Icons,
 'react-router':{Link:({to,children,...p})=>React.createElement('a',{...p,href:to},children),useNavigate:()=>()=>{},useParams:()=>params,useSearchParams:()=>[new URLSearchParams(params.search||''),()=>{}]},'../../lib/adminTasks':lib};
const view=await load('src/app/pages/superadmin/SuperAdminTasks.tsx',imports);
const render=(C)=>renderToStaticMarkup(React.createElement(()=>{index=0;return C();}));
// List
overrides={7:board,9:false};let html=render(view.SuperAdminTasks);
assert.match(html,/Tasks/);assert.match(html,/See what needs attention/);assert.match(html,/href="\/superadmin\/tasks\/new"/);assert.match(html,/All tasks/);assert.match(html,/My tasks/);
assert.match(html,/Overdue/);assert.match(html,/Due in 7 days/);assert.match(html,/Completed · 30 days/);assert.match(html,/is-alert">1</);
assert.match(html,/data-group="overdue"/);assert.match(html,/Due today/);assert.match(html,/No deadline/);assert.match(html,/Sam E\. \+1/);assert.match(html,/In review/);assert.match(html,/is-overdue/);assert.match(html,/Waiting on TSK-101/);assert.match(html,/ORD-3570F239/);assert.match(html,/View completed tasks/);
overrides={7:{...board,rows:[]},9:false};assert.match(render(view.SuperAdminTasks),/No open tasks/);
overrides={7:{...board,rows:[]},9:false,1:'zzz'};assert.match(render(view.SuperAdminTasks),/No matching tasks/);
overrides={7:null,9:true};assert.match(render(view.SuperAdminTasks),/Loading tasks/);
overrides={7:null,9:false,10:'Task access denied'};assert.match(render(view.SuperAdminTasks),/role="alert"/);
params={search:'view=mine'};overrides={7:board,9:false};assert.match(render(view.SuperAdminTasks),/Your open work, sorted by deadline/);
// Detail
params={taskId:'104'};overrides={0:detail};html=render(view.SuperAdminTaskDetail);
assert.match(html,/Review hoodie sample QC/);assert.match(html,/TSK-104 · Compare the new sample/);assert.match(html,/href="\/superadmin\/tasks\/104\/edit"/);assert.match(html,/1 of 2 done/);assert.match(html,/is-done/);
assert.match(html,/Aoife Byrne/);assert.match(html,/Measurements match/);assert.match(html,/Post comment/);assert.match(html,/Blocked/);assert.match(html,/TSK-101/);assert.match(html,/TSK-110/);assert.match(html,/Northline Studio/);assert.match(html,/href="\/superadmin\/orders\/o1"/);assert.match(html,/Overdue/);
assert.ok(html.includes('sample-qc-report.pdf'));assert.match(html,/200 KB/);assert.match(html,/Upload files/);assert.match(html,/Every 2 weeks/);assert.match(html,/TSK-120/);
assert.match(html,/Enabled · 1 day before the deadline · When overdue/);assert.match(html,/Sent to every current assignee/);assert.match(html,/Due 4 Dec reminder · Maya Chen · <span>sent/);assert.ok(html.includes('not sent</span> (Email delivery is not configured)'));
overrides={0:{...detail,repeatUnit:null,remindBeforeDays:null,remindOverdue:false,nextTask:null,attachments:[],reminders:[]}};html=render(view.SuperAdminTaskDetail);assert.match(html,/Does not repeat/);assert.match(html,/>Off</);assert.match(html,/No files attached/);
overrides={0:detail,3:'activity'};html=render(view.SuperAdminTaskDetail);assert.match(html,/Status changed to In review/);assert.match(html,/Created task/);
overrides={0:null,1:'Task not found'};assert.match(render(view.SuperAdminTaskDetail),/Task not found/);
// Editor
params={};overrides={2:[{id:'a',name:'Sam Eboda',email:'s@x'}]};html=render(view.SuperAdminTaskEditor);
assert.match(html,/New task/);assert.match(html,/Title/);assert.match(html,/Add super admin member/);assert.match(html,/Subtasks/);assert.match(html,/Schedule &amp; links/);assert.match(html,/Search orders, manufacturers or customers/);assert.match(html,/Select prerequisite tasks/);assert.match(html,/Create task/);assert.match(html,/Custom…/);assert.match(html,/Before the deadline/);assert.match(html,/When overdue/);assert.match(html,/up to 10 MB each/);
overrides={0:{title:'x',description:'',status:'todo',priority:'medium',startOn:'',dueOn:'2026-12-10',orderId:'',manufacturerId:'',customerId:'',assignees:[],subtasks:[],dependsOn:[],repeatUnit:'week',repeatEvery:3,remindBeforeDays:2,remindOverdue:true}};html=render(view.SuperAdminTaskEditor);
assert.match(html,/value="3"/);assert.match(html,/2 days before the deadline/);
params={taskId:'104'};overrides={11:true,1:3};html=render(view.SuperAdminTaskEditor);assert.match(html,/Edit task/);assert.match(html,/Save changes/);assert.doesNotMatch(html,/Add checklist item/);
const routes=await readFile('src/app/routes.tsx','utf8');for(const p of['/superadmin/tasks','/superadmin/tasks/new','/superadmin/tasks/:taskId','/superadmin/tasks/:taskId/edit'])assert.ok(routes.includes(`path: "${p}"`));
assert.match(await readFile('src/app/components/superadmin/SuperAdminLayout.tsx','utf8'),/superadmin\/tasks/);
console.log('PASS superadmin tasks UI: RPC wrappers, deadline groups, list KPIs/groups/filters/empty/loading/error, My tasks, detail checklist/comments/activity/dependencies/links, editor create and edit, routes and sidebar.');
