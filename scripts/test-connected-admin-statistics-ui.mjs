import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
// Hook order in SuperAdminStatistics: 0 days, 1 revision, 2 loaded, 3 error, 4 loading.
let index=0,effects=[],updates=[],calls=[],mode='ok',refinedMode='ok',sessionMode='ok',params=new URLSearchParams(),setParamCalls=[],lastProps=null;
const report={admin:true,operations:{active:1,assignment:0,production:0,quoteReview:0,qcPending:0,qcChangesRequired:0,delayed:0,dispatch:0},pendingRequests:0,orders:0,production:0,completed:0,quotesSubmitted:0,quoteDeadlineSamples:0,quotesOnTime:0,awaitingAssignment:0,pendingQc:0,changesRequired:0,users:0,manufacturers:0,unreadNotifications:0,verifiedRevenue:[],pipeline:[],monthlyOrders:[],trend:[],generatedAt:new Date().toISOString()};
const refined={days:30,generatedAt:new Date().toISOString(),builder:{users:0,designsSaved:0,ordersSubmitted:0,orderingUsers:0,returnedDesigns:0,medianHoursToOrder:null,funnel:{saved:0,progressed:0,completed:0,ordered:0},stops:[],garments:[]},financial:{payments:[],balances:[],payoutsReceived:[],payoutsPending:[{currency:'EUR',cents:'1200',count:1}]}};
const sessions={trackingSince:'2026-12-08T10:00:00Z',sessions:4,users:2,totalActiveSeconds:900,medianActiveSeconds:200,medianSecondsToFirstEdit:20,returnedWithin7Days:1,funnel:{opened:4,edited:3,saved:2,exported:1,ordered:1},outcomes:{left:2,saved:1,exported:0,ordered:1},ends:[],features:[],uploads:{attempts:2,failed:1},devices:[]};
const imports={react:{...React,useState:value=>{const i=index++;return[typeof value==='function'?value():value,next=>updates.push([i,next])];},useEffect:fn=>effects.push(fn)},
 'react-router':{useSearchParams:()=>[params,next=>setParamCalls.push(next)]},
 '../../contexts/AuthContext':{useAuth:()=>({user:{id:'admin'},authReady:true})},
 '../../components/dashboard/SuperAdminStatisticsView':{SuperAdminStatisticsView:props=>{lastProps=props;return null;},STATS_TABS:['overview','builder','users','operations','financial']},
 '../../components/dashboard/SuperAdminStatisticsUsers':{SuperAdminStatisticsUsers:()=>null},
 '../../lib/supabaseClient':{isSupabaseConfigured:true,getSupabase:()=>({rpc:async(name,args)=>{calls.push([name,args]);
  if(name==='admin_statistics_sessions'){if(sessionMode==='error')return {error:{message:'Session report unavailable'}};return {data:sessionMode==='invalid'?{...sessions,funnel:{...sessions.funnel,opened:-1}}:sessionMode==='empty'?{...sessions,trackingSince:null,sessions:0,users:0,totalActiveSeconds:0,medianActiveSeconds:null,medianSecondsToFirstEdit:null,returnedWithin7Days:0,funnel:{opened:0,edited:0,saved:0,exported:0,ordered:0},outcomes:{left:0,saved:0,exported:0,ordered:0},uploads:{attempts:0,failed:0}}:sessions};}
  if(name==='admin_statistics_refined'){if(refinedMode==='error')return {error:{message:'Builder report unavailable'}};return {data:refinedMode==='invalid'?{...refined,builder:{...refined.builder,users:-1}}:refinedMode==='badCurrency'?{...refined,financial:{...refined.financial,payments:[{currency:'JPY',cents:1,count:1}]}}:refined};}
  if(mode==='throw')throw Error('Network failed');if(mode==='error')return {error:{message:'Database unavailable'}};return {data:mode==='invalid'?{admin:false}:mode==='partial'?{...report,operations:{}}:mode==='negative'?{...report,pendingRequests:-1}:report};}})},
};
const module={exports:{}};
new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/pages/superadmin/SuperAdminStatistics.tsx','utf8'),'stats.tsx',{format:'cjs'})).code)(React,name=>imports[name],module,module.exports);
globalThis.document={visibilityState:'visible'};globalThis.window={addEventListener(){},removeEventListener(){}};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const render=()=>{index=0;effects=[];const element=module.exports.SuperAdminStatistics();lastProps=element.props;return element;};
const run=()=>{updates=[];render();return effects[0]();};
try{
 let cleanup=run();await settle();
 assert.deepEqual(calls.slice(-3).map(c=>c[0]).sort(),['admin_statistics_connected','admin_statistics_refined','admin_statistics_sessions']);
 assert.ok(calls.slice(-3).every(([,args])=>args.p_days===30));
 assert.ok(updates.some(([i,value])=>i===2&&value?.report===report&&value?.refined?.builder===refined.builder&&value?.refined?.sessions===sessions));cleanup();
 sessionMode='empty';cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===2&&value?.refined?.sessions?.sessions===0),'An empty tracking period still loads');cleanup();
 for(const [next,error] of [['error','Session report unavailable'],['invalid','Reporting data was not returned']]){sessionMode=next;cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===3&&value===error),'sessions '+next);assert.ok(!updates.some(([i,value])=>i===2&&value?.report));cleanup();}
 sessionMode='ok';
 for(const [next,error] of [['throw','Network failed'],['error','Database unavailable'],['invalid','Reporting data was not returned'],['partial','Reporting data was not returned'],['negative','Reporting data was not returned']]){
  mode=next;cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===3&&value===error),next);assert.ok(!updates.some(([i,value])=>i===2&&value?.report));cleanup();
 }
 mode='ok';
 for(const [next,error] of [['error','Builder report unavailable'],['invalid','Reporting data was not returned'],['badCurrency','Reporting data was not returned']]){
  refinedMode=next;cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===3&&value===error),next);assert.ok(!updates.some(([i,value])=>i===2&&value?.report));cleanup();
 }
 refinedMode='ok';cleanup=run();cleanup();await settle();assert.ok(!updates.some(([i,value])=>i===2&&value?.report),'Responses after unmount never update a different page');
 console.log('PASS connected Statistics loader: all three reporting RPCs (including builder sessions) with the period, saved response, network/database/invalid-data errors for each, cleanup and stale response cancellation.');
 params=new URLSearchParams('tab=financial');render();assert.equal(lastProps.tab,'financial');assert.equal(lastProps.usersView,undefined);
 params=new URLSearchParams('tab=bogus');render();assert.equal(lastProps.tab,'overview','Unknown tabs fall back to Overview');
 params=new URLSearchParams('tab=users&view=individual');render();assert.equal(lastProps.tab,'users');assert.ok(lastProps.usersView,'Individual drill-down replaces the totals');
 lastProps.onTab('builder');assert.deepEqual(setParamCalls.at(-1),{tab:'builder'});lastProps.onTab('overview');assert.deepEqual(setParamCalls.at(-1),{});
 console.log('PASS Statistics tabs: URL-driven tab, unknown-tab fallback, users drill-down and tab navigation.');
}finally{delete globalThis.window;delete globalThis.document;}
