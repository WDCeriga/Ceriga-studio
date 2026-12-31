import { backButtonMock } from './support/backButtonMock.mjs';
import { ordersLinks } from './support/ordersLinks.mjs';
import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {transformWithEsbuild} from 'vite';import * as React from 'react';import * as Icons from 'lucide-react';import {renderToStaticMarkup} from 'react-dom/server';
const i18n=((original)=>specifier=>{if(/ui\/BackButton$/.test(specifier))return backButtonMock;if(/\/i18n\/i18n$/.test(specifier)){let actual;try{actual=original(specifier)}catch{}if(!actual)return localeMocks['../../i18n/i18n'];for(const [key,value]of Object.entries(localeMocks['../../i18n/i18n']))if(!(key in actual))actual[key]=value;return actual}return original(specifier)});
const load=async(file,resolve)=>{const mod={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile(file,'utf8'),file.split('/').pop(),{format:'cjs'})).code)(React,i18n(resolve),mod,mod.exports);return mod.exports;};
const report={admin:true,orders:12,production:5,completed:3,quotesSubmitted:6,quoteDeadlineSamples:4,quotesOnTime:3,awaitingAssignment:2,pendingQc:1,changesRequired:1,users:4,manufacturers:8,unreadNotifications:2,pipeline:[{status:'processing',n:5},{status:'completed',n:3}],monthlyOrders:[{month:'2026-09',orders:5},{month:'2026-10',orders:7}],verifiedRevenue:[{currency:'USD',cents:'10000',payments:1}],generatedAt:'2026-10-30T12:00:00Z',grain:'day',comparison:{orders:8,completed:2,quoteDeadlineSamples:2,quotesOnTime:1,verifiedRevenue:[]},trend:[{date:'2026-10-30',orders:12,previousOrders:8,quotes:6,previousQuotes:3,completed:3,previousCompleted:2}]};
const refined={days:30,generatedAt:'2026-12-08T12:00:00Z',builder:{users:8,designsSaved:20,ordersSubmitted:3,orderingUsers:2,returnedDesigns:5,medianHoursToOrder:286.3,funnel:{saved:8,progressed:7,completed:4,ordered:2},
 stops:[{step:1,drafts:6,median_days_idle:4.2},{step:12,drafts:2,median_days_idle:10},{step:9,drafts:1,median_days_idle:null},{step:4,drafts:1,median_days_idle:2}],
 garments:[{garment:'tshirt',users:8,designs:15,completed:3},{garment:'hoodie',users:3,designs:5,completed:1},{garment:'mystery',users:1,designs:1,completed:0}]},
 financial:{payments:[{kind:'deposit',currency:'EUR',count:2,cents:9800},{kind:'paid_in_full',currency:'GBP',count:1,cents:50000}],balances:[{bucket:'not_due',currency:'EUR',count:1,cents:4000},{bucket:'overdue_31_plus',currency:'EUR',count:1,cents:1000}],payoutsReceived:[],payoutsPending:[{currency:'EUR',count:1,cents:3000}],adjustments:[{kind:'refund',currency:'GBP',count:1,cents:2000}]}};
const currency={useCurrency:()=>{},sumConvertedMinor:rows=>rows.reduce((s,r)=>s+r.cents,0),formatAccountTotal:n=>n===undefined?'Conversion unavailable':'EUR '+(n/100).toFixed(2),displayMoney:()=>{throw Error('Original currency must use original formatter');}};
const imports={react:{...React,useState:i=>[typeof i==='function'?i():i,()=>{}]},'react-router':{Link:({to,children,...p})=>React.createElement('a',{href:to,...p},children)},'lucide-react':Icons,'../../lib/ordersLinks':ordersLinks,'../../lib/accountCurrency':currency,'../../lib/currency':{formatMoney:(n,c)=>c+' '+(n/100).toFixed(2)},'../../data/builderSteps':{builderSteps:[{id:1,title:'Measurement'},{id:4,title:'Sleeves'},{id:9,title:'Upload references'},{id:12,title:'Labels'}]}};
const viewExports=await load('src/app/components/dashboard/SuperAdminStatisticsView.tsx',n=>n.endsWith('.css')?{}:imports[n]);const view={exports:viewExports};
const changes=[];const props={report,refined,days:30,loading:false,error:'',onDays:n=>changes.push(['days',n]),onRefresh:()=>changes.push(['refresh']),onTab:t=>changes.push(['tab',t])};
const render=p=>renderToStaticMarkup(React.createElement(viewExports.SuperAdminStatisticsView,p));
let html=render({...props,tab:'overview'});
assert.match(html,/Workspace<span aria-hidden="true"> \/ <\/span>Statistics/);
assert.match(html,/See how designs turn into orders and where users lose momentum\./);
for(const tab of ['Overview','Builder','Users','Operations','Financial'])assert.match(html,new RegExp('aria-pressed="(true|false)">'+tab+'</button>'));
assert.match(html,/Last 30 days/);assert.doesNotMatch(html,/Sample data/,'Real data is not labelled as sample data');
assert.match(html,/Builder users<\/span><strong>8/);assert.match(html,/12 days/,'Median time to order shows days beyond 48 hours');
assert.match(html,/Designs saved<\/span><strong>20/);assert.match(html,/25% of builder users ordered/);
assert.match(html,/Saved a design<\/span><strong>8 · 100%/);assert.match(html,/Moved past the first step<\/span><strong>7 · 88%/);assert.match(html,/Completed a design<\/span><strong>4 · 50%/);assert.match(html,/Submitted an order<\/span><strong>2 · 25%/);
assert.match(html,/Session tracking is on/,'Before tracking data exists the page says so instead of inventing figures');assert.doesNotMatch(html,/Opened builder/);
assert.match(html,/Fit &amp; measurements<\/dt><dd>60%/);assert.match(html,/Order &amp; quantities<\/dt><dd>20%/);assert.match(html,/Artwork<\/dt><dd>10%/);assert.match(html,/Other steps<\/dt><dd>10%/);
assert.match(html,/25% of new designs were edited again/);assert.match(html,/statistics\?tab=users&amp;view=individual/);
const empty={...refined,builder:{...refined.builder,users:0,designsSaved:0,ordersSubmitted:0,orderingUsers:0,returnedDesigns:0,medianHoursToOrder:null,funnel:{saved:0,progressed:0,completed:0,ordered:0},stops:[],garments:[]}};
html=render({...props,refined:empty,tab:'overview'});assert.match(html,/No builder activity in this period/);assert.match(html,/No unfinished drafts/);assert.match(html,/No data/);assert.match(html,/0% of builder users ordered/);
console.log('PASS statistics overview: breadcrumb, five tabs, real KPIs, funnel shares, where-users-stop shares with other steps, draft return, journey link, untracked notice and empty period.');
html=render({...props,tab:'builder'});
assert.match(html,/Most designed garment<\/span><strong>T-shirt/);assert.match(html,/8 users · 100% adoption/);assert.match(html,/Draft return<\/span><strong>25%/);assert.match(html,/Completion rate<\/span><strong>19%/);
assert.match(html,/<th scope="row">Hoodie<\/th><td>3<\/td><td>38%<\/td><td>5<\/td><td>20%<\/td>/);assert.match(html,/<th scope="row">mystery<\/th>/,'Unknown garments show the stored value');
assert.match(html,/Session tracking is on/);assert.doesNotMatch(html,/Feature adoption/);
assert.match(render({...props,refined:empty,tab:'builder'}),/No builder activity in this period/);
console.log('PASS statistics builder: top garment, draft return, completion rate, garment adoption table, unknown garments and empty state.');
html=render({...props,tab:'users'});
assert.match(html,/Unique builder users<\/span><strong>8/);assert.match(html,/2\.5 designs per user/);assert.match(html,/Users who ordered<\/span><strong>2/);
assert.match(html,/Last saved step in 10 unfinished drafts without an order/);assert.match(html,/<th scope="row">Fit &amp; measurements<\/th><td>6<\/td><td>60%<\/td><td>4 days<\/td>/);assert.match(html,/<th scope="row">Artwork<\/th><td>1<\/td><td>10%<\/td><td>—<\/td>/);
assert.match(html,/View individual users/);
const usersView=React.createElement('p',null,'Drill-down here');assert.match(render({...props,tab:'users',usersView}),/Drill-down here/);
console.log('PASS statistics users totals: KPIs, where-drafts-stop table with idle time, outcomes and drill-down slot.');
html=render({...props,tab:'operations',report:{...report,operations:{active:20,assignment:9,production:4,qcPending:2,quoteReview:7,qcChangesRequired:5,delayed:0,dispatch:0},pendingRequests:6}});
assert.match(html,/Awaiting assignment<\/a><\/dt><dd>9/);assert.match(html,/QC changes required<\/a><\/dt><dd>5/);assert.match(html,/Customer requests<\/a><\/dt><dd>6/);assert.match(html,/Quotes to review<\/a><\/dt><dd>7/);
assert.match(html,/href="\/superadmin\/orders\?view=quality"/);assert.match(html,/href="\/superadmin\/orders\/communication"/);assert.match(html,/75%/);assert.match(html,/3 of 4 quotations with a deadline arrived on time/);assert.match(html,/Recorded responses<\/dt><dd>6/);assert.match(html,/How these metrics are calculated/);
assert.match(render({...props,tab:'operations',report:{...report,quoteDeadlineSamples:0}}),/No quotations with a deadline/);
console.log('PASS statistics operations: live queues with links, on-time quotation rate, recorded responses, method notes and no-deadline state.');
html=render({...props,tab:'financial'});
assert.match(html,/Customer payments<\/span><strong>EUR 598.00/);assert.match(html,/Customer balances due<\/span><strong>EUR 50.00/);assert.match(html,/Manufacturer payouts<\/span><strong>EUR 0.00/);
assert.match(html,/Net collections<\/span><strong>EUR 578.00/,'Net collections subtract refunds');assert.match(html,/3 verified payments/);assert.match(html,/EUR 10.00 overdue/);
assert.match(html,/Deposits<\/dt><dd>EUR 98.00/);assert.match(html,/Final balances<\/dt><dd>EUR 0.00/);assert.match(html,/Paid in full<\/dt><dd>EUR 500.00/);
assert.match(html,/Not yet due<\/dt><dd>EUR 40.00/);assert.match(html,/Overdue 1–30 days<\/dt><dd>EUR 0.00/);assert.match(html,/Overdue 31\+ days<\/dt><dd>EUR 10.00/);assert.doesNotMatch(html,/No due date set/);
assert.match(html,/<th scope="row">GBP<\/th><td>1<\/td><td>GBP 500.00<\/td><td>GBP 480.00<\/td>/,'Gross and net receipts keep the original currency');
assert.match(html,/Refunds &amp; chargebacks<\/dt><dd>EUR 20.00/);
html=render({...props,tab:'financial',refined:{...refined,financial:{...refined.financial,adjustments:[],balances:[{bucket:'no_due_date',currency:'EUR',count:1,cents:700}]}}});
assert.match(html,/Refunds &amp; chargebacks<\/dt><dd>None recorded/,'Refunds are not invented');assert.match(html,/No due date set<\/dt><dd>EUR 7.00/,'Balances without a due date are shown, not hidden');
html=render({...props,tab:'financial',refined:{...refined,financial:{payments:[],balances:[],payoutsReceived:[],payoutsPending:[]}}});assert.match(html,/No verified payments in this period/);assert.match(html,/No outstanding balances/);
console.log('PASS statistics financial: converted KPIs, collections by type, balance ageing, receipts in original currency, refunds not invented, empty ledger.');
assert.match(render({...props,refined:null,loading:true,tab:'overview'}),/role="status"/);
html=render({...props,refined:null,error:'Database unavailable',tab:'overview'});assert.match(html,/role="alert"/);assert.doesNotMatch(html,/role="status"/);
assert.match(render({...props,refined:undefined}),/Operational follow-up/,'Callers with only the operations report open on Operations');
const flatten=n=>!n||typeof n!=='object'?[]:[n,...React.Children.toArray(n.props?.children).flatMap(flatten)];
const nodes=flatten(viewExports.SuperAdminStatisticsView({...props,tab:'overview'}));
nodes.find(n=>n.props?.['aria-label']==='Reporting period').props.onChange({target:{value:'90'}});nodes.find(n=>n.props?.['aria-label']==='Refresh statistics').props.onClick();nodes.find(n=>n.type==='button'&&n.props.children==='Financial').props.onClick();
assert.deepEqual(changes,[['days',90],['refresh'],['tab','financial']]);
console.log('PASS statistics states and controls: loading, error, operations-only callers, period, refresh and tab handlers.');
// Tracked builder sessions.
const sessions={trackingSince:'2026-12-01T09:00:00Z',sessions:40,users:10,totalActiveSeconds:36000,medianActiveSeconds:754,medianSecondsToFirstEdit:42,returnedWithin7Days:4,
 funnel:{opened:40,edited:30,saved:20,exported:8,ordered:4},outcomes:{left:20,saved:8,exported:8,ordered:4},
 ends:[{step:1,sessions:12,median_active:95},{step:9,sessions:8,median_active:610}],
 features:[{feature:'fabrics',users:9,uses:120,repeat_users:6},{feature:'artwork',users:5,uses:14,repeat_users:2},{feature:'mystery',users:1,uses:1,repeat_users:0}],uploads:{attempts:20,failed:3},devices:[]};
const trackedRefined={...refined,sessions};
html=render({...props,refined:trackedRefined,tab:'overview'});
for(const [label,value] of [['Opened builder','40 · 100%'],['Made first edit','30 · 75%'],['Saved a design','20 · 50%'],['Exported tech pack','8 · 20%'],['Submitted an order','4 · 10%']])assert.match(html,new RegExp(label+'</span><strong>'+value),label);
assert.match(html,/Median active session<\/span><strong>12m 34s/);assert.match(html,/Session tracking started on/);assert.doesNotMatch(html,/Session tracking is on/);
html=render({...props,refined:trackedRefined,tab:'builder'});
assert.match(html,/Feature adoption/);assert.match(html,/<th scope="row">Fabrics &amp; colours<\/th>/);assert.match(html,/<th scope="row">mystery<\/th>/,'Unknown features show the stored value');
assert.match(html,/Most used feature<\/span><strong>Fabrics &amp; colours/);assert.match(html,/Time to first edit<\/span><strong>0m 42s/);
assert.match(html,/Upload failure rate<\/span><strong>15%/);assert.match(html,/3 of 20 artwork uploads failed/);assert.match(html,/7-day draft return/);
html=render({...props,refined:trackedRefined,tab:'users'});
assert.match(html,/Sessions<\/span><strong>40/);assert.match(html,/4\.0 per active user|4 per active user/);assert.match(html,/Total active time<\/span><strong>10h 00m/);
assert.match(html,/Where sessions end/);assert.match(html,/20 sessions ended without saving/);assert.match(html,/<th scope="row">Fit &amp; measurements<\/th><td>12<\/td>/);
assert.match(html,/Session outcomes/);assert.match(html,/Left without saving/);assert.match(html,/Exported a tech pack/);
const quiet={...sessions,sessions:0,users:0,trackingSince:'2026-12-01T09:00:00Z'};html=render({...props,refined:{...refined,sessions:quiet},tab:'overview'});assert.match(html,/Session tracking started on/,'A period without sessions falls back to saved-design figures');assert.doesNotMatch(html,/Opened builder/);
console.log('PASS statistics tracked sessions: five-step funnel, median session, feature adoption with repeat use, upload failures, time to first edit, sessions, where sessions end, outcomes and quiet periods.');
// Users drill-down (hook order: 0 search, 1 query, 2 outcome, 3 page, 4 list, 5 error, 6 loading, 7 selected, 8 detail, 9 detailError).
let uHook=0,uOverrides={},uUpdates=[],uEffects=[],rpcCalls=[],rpcMode='ok',tableCalls=[];
const journeys={total:12,rows:[{userId:'aaaaaaaa-1111',name:'Ada Brand',email:'ada@example.test',designs:3,orders:1,lastActive:'2026-12-04T10:00:00Z',lastStep:12,lastGarment:'tshirt',outcome:'ordered'},{userId:'bbbbbbbb-2222',name:null,email:null,designs:1,orders:0,lastActive:'2026-12-01T10:00:00Z',lastStep:4,lastGarment:'hoodie',outcome:'draft'}]};
const userDetail={designs:[{id:'p1',name:'Summer tee',garment_type:'tshirt',current_step:12,progress:80,created_at:'2026-12-01T09:00:00Z',updated_at:'2026-12-04T10:00:00Z'}],orders:[{id:'order-123456789',status:'submitted',created_at:'2026-12-04T11:00:00Z',product_name:'Summer tee'}],sessions:0,activeSeconds:0,latestSession:null};
const query=()=>{throw Error('The drill-down must not read tables directly');};
const usersImports={react:{...React,useState:initial=>{const i=uHook++;return[i in uOverrides?uOverrides[i]:typeof initial==='function'?initial():initial,v=>uUpdates.push([i,v])];},useEffect:f=>uEffects.push(f)},'react-router':imports['react-router'],'lucide-react':Icons,'./SuperAdminStatisticsView':viewExports,
 '../../lib/supabaseClient':{getSupabase:()=>({rpc:async(n,p)=>{rpcCalls.push([n,p]);if(rpcMode==='error')return {error:{message:'Access denied'}};if(n==='admin_statistics_builder_user'){if(rpcMode==='detailError')return {error:{message:'Orders unavailable'}};if(rpcMode==='detailInvalid')return {data:{designs:'x'}};return {data:userDetail};}if(rpcMode==='invalid')return {data:{total:'x'}};return {data:journeys};},from:query})}};
const users=await load('src/app/components/dashboard/SuperAdminStatisticsUsers.tsx',n=>usersImports[n]);
const uTree=()=>{uHook=0;uEffects=[];return users.SuperAdminStatisticsUsers({days:30,revision:0});};
const uSettle=()=>new Promise(r=>setImmediate(r));
uTree();uUpdates=[];uEffects[1]();await uSettle();
assert.deepEqual(rpcCalls.at(-1),['admin_statistics_builder_users',{p_days:30,p_search:'',p_outcome:'all',p_limit:10,p_offset:0}]);
assert.ok(uUpdates.some(([i,v])=>i===4&&v===journeys));
const selectFn=uUpdates.find(([i])=>i===7)[1];assert.equal(selectFn(null),'aaaaaaaa-1111','First user is selected by default');assert.equal(selectFn('bbbbbbbb-2222'),'bbbbbbbb-2222','A visible selection is kept');
uOverrides={1:'ada',2:'ordered',3:2};uTree();uEffects[1]();await uSettle();assert.deepEqual(rpcCalls.at(-1)[1],{p_days:30,p_search:'ada',p_outcome:'ordered',p_limit:10,p_offset:20});
for(const [mode,msg] of [['error','Access denied'],['invalid','User activity was not returned']]){rpcMode=mode;uOverrides={};uTree();uUpdates=[];uEffects[1]();await uSettle();assert.ok(uUpdates.some(([i,v])=>i===5&&v===msg),mode);}
rpcMode='ok';uOverrides={4:journeys,7:'aaaaaaaa-1111'};uTree();uUpdates=[];uEffects[2]();await uSettle();
assert.deepEqual(rpcCalls.at(-1),['admin_statistics_builder_user',{p_user:'aaaaaaaa-1111',p_days:30}]);const detail=uUpdates.findLast(([i,v])=>i===8&&v)[1];assert.equal(detail.designs.length,1);assert.equal(detail.orders.length,1);
rpcMode='detailError';uUpdates=[];uTree();uEffects[2]();await uSettle();assert.ok(uUpdates.some(([i,v])=>i===9&&v==='Orders unavailable'));rpcMode='detailInvalid';uUpdates=[];uTree();uEffects[2]();await uSettle();assert.ok(uUpdates.some(([i,v])=>i===9&&v==='Activity could not be loaded'));rpcMode='ok';
uOverrides={4:journeys,7:'aaaaaaaa-1111',8:detail};let uHtml=renderToStaticMarkup(uTree());
assert.match(uHtml,/Back to totals/);assert.match(uHtml,/User journeys/);assert.match(uHtml,/>Ada Brand<\/button>/);assert.match(uHtml,/>U-BBBBBB<\/button>/,'Users without a name get a short ID');
assert.match(uHtml,/<td>Order &amp; quantities<\/td>/);assert.match(uHtml,/>Ordered<\/span>/);assert.match(uHtml,/>Draft only<\/span>/);assert.match(uHtml,/1–10 of 12 users/);
assert.match(uHtml,/3 designs · 1 orders in this period/);assert.match(uHtml,/Submitted order #order-12 Summer tee/);assert.match(uHtml,/Saved “Summer tee” at Order &amp; quantities · 80%/);assert.match(uHtml,/Created “Summer tee” \(T-shirt\)/);
assert.doesNotMatch(uHtml,/Possible exit point/,'Ordered users have no exit point');
uOverrides={4:journeys,7:'bbbbbbbb-2222',8:{designs:[],orders:[]}};uHtml=renderToStaticMarkup(uTree());assert.match(uHtml,/Possible exit point/);assert.match(uHtml,/Construction was the last saved step/);assert.match(uHtml,/No recorded activity/);
// Tracked user: active time column and latest session timeline.
const trackedJourneys={total:1,rows:[{...journeys.rows[1],sessions:3,activeSeconds:1500,device:'mobile'}]};
const latestSession={id:'s1',startedAt:'2026-12-05T09:00:00Z',device:'mobile',activeSeconds:610,lastStep:9,saved:true,exported:false,events:[{type:'step_viewed',step:4,feature:null,quantity:1,at:'2026-12-05T09:00:00Z'},{type:'first_edit',step:4,feature:'construction',quantity:1,at:'2026-12-05T09:01:00Z'},{type:'feature_used',step:null,feature:'fabrics',quantity:3,at:'2026-12-05T09:03:00Z'},{type:'artwork_uploaded',step:9,feature:'artwork',quantity:2,at:'2026-12-05T09:05:00Z'},{type:'design_saved',step:9,feature:null,quantity:1,at:'2026-12-05T09:06:00Z'},{type:'session_ended',step:9,feature:null,quantity:1,at:'2026-12-05T09:10:00Z'}]};
uOverrides={4:trackedJourneys,7:'bbbbbbbb-2222',8:{designs:[],orders:[],sessions:3,activeSeconds:1500,latestSession}};uHtml=renderToStaticMarkup(uTree());
assert.match(uHtml,/<td>25m 00s<\/td><td>3<\/td>/);assert.match(uHtml,/3 sessions · 25m 00s active in this period/);assert.match(uHtml,/Latest session/);assert.match(uHtml,/Mobile · 10m 10s active/);
for(const text of ['Opened Construction','First change at Construction','Changed Fabrics &amp; colours \\(3 edits\\)','Uploaded 2 artwork files','Saved draft','Last action · left at Artwork'])assert.match(uHtml,new RegExp(text),text);
assert.match(uHtml,/class="st-last"/);assert.match(uHtml,/Artwork was the last saved step/);
assert.equal(users.eventText({type:'artwork_upload_failed',step:9,feature:'artwork',quantity:1,at:''}),'Artwork upload failed (1 file)');assert.equal(users.eventText({type:'unknown_type',step:null,feature:null,quantity:1,at:''}),'unknown_type');
assert.equal(users.validDetail({designs:[],orders:[],latestSession:{startedAt:1,events:[]}}),false);assert.equal(users.validDetail({designs:[],orders:[]}),true);
uOverrides={4:{total:0,rows:[]},1:'zzz'};uHtml=renderToStaticMarkup(uTree());assert.match(uHtml,/No users match these filters/);assert.match(uHtml,/Select a user/);
uOverrides={4:{total:0,rows:[]}};assert.match(renderToStaticMarkup(uTree()),/No builder activity in this period/);
uOverrides={5:'Access denied'};assert.match(renderToStaticMarkup(uTree()),/role="alert"/);
console.log('PASS statistics users drill-down: RPC filters and paging, default selection, RPC/invalid/detail errors, journeys table, short IDs, outcomes, timeline, exit point, tracked active time and latest session events, detail RPC validation, empty and filtered states.');
// Legacy PortalReport admin loader (still exported).
let hook=0,effects=[],updates=[],user='admin',mode='success',calls=[];const mods={react:{...React,useState:initial=>{const i=hook++;return [initial,v=>updates.push([i,v])];},useEffect:f=>effects.push(f)},'./dashboard/SuperAdminStatisticsView':view.exports,'../contexts/AuthContext':{useAuth:()=>({user:{id:user},authReady:true})},'react-router':imports['react-router'],'../lib/accountCurrency':currency,'../lib/supabaseClient':{isSupabaseConfigured:true,getSupabase:()=>({rpc:async(n,p)=>{calls.push([n,p]);if(mode==='throw')throw Error('Network unavailable');if(mode==='error')return {error:{message:'Database unavailable'}};return {data:mode==='wrong'?{...report,admin:false}:report};}})}};const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/components/PortalReport.tsx','utf8'),'report.tsx',{format:'cjs'})).code)(React,((original)=>specifier=>{if(/ui\/BackButton$/.test(specifier))return backButtonMock;if(/\/i18n\/i18n$/.test(specifier)){let actual;try{actual=original(specifier)}catch{}if(!actual)return localeMocks['../../i18n/i18n'];for(const [key,value]of Object.entries(localeMocks['../../i18n/i18n']))if(!(key in actual))actual[key]=value;return actual}return original(specifier)})(n=>mods[n]),m,m.exports);const run=()=>{hook=0;effects=[];updates=[];m.exports.PortalReport({admin:true});return effects[0]();};const settle=()=>new Promise(r=>setImmediate(r));let cleanup=run();await settle();assert.deepEqual(calls.at(-1),['admin_statistics_insights',{p_days:30}]);assert.ok(updates.some(([i,v])=>i===1&&v?.report===report));cleanup();mode='throw';cleanup=run();await settle();assert.ok(updates.some(([i,v])=>i===2&&v==='Network unavailable'));cleanup();mode='error';cleanup=run();await settle();assert.ok(updates.some(([i,v])=>i===2&&v==='Database unavailable'));cleanup();mode='wrong';cleanup=run();await settle();assert.ok(updates.some(([i,v])=>i===2&&v.includes('access does not match')));cleanup();mode='success';cleanup=run();cleanup();await settle();assert.ok(!updates.some(([i,v])=>i===1&&v?.report));
console.log('PASS legacy PortalReport admin loader: report RPC parameters, thrown/database errors, role mismatch and stale-request cancellation.');
