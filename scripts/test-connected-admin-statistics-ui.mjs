import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
import * as JsxRuntime from 'react/jsx-runtime';
import {report} from './support/statisticsV2Fixture.mjs';
// Hook order in SuperAdminStatistics: 0 days, 1 revision, 2 loaded, 3 error, 4 loading.
let index=0,effects=[],updates=[],calls=[],mode='ok',sessionMode='ok',params=new URLSearchParams(),setParamCalls=[],lastProps=null;
const sessions={trackingSince:'2026-12-08T10:00:00Z',sessions:4,users:2,totalActiveSeconds:900,medianActiveSeconds:200,medianSecondsToFirstEdit:20,returnedWithin7Days:1,funnel:{opened:4,edited:3,saved:2,exported:1,ordered:1},outcomes:{left:2,saved:1,exported:0,ordered:1},ends:[],features:[],uploads:{attempts:2,failed:1},devices:[]};
let subsMode='ok';const subs={mode:'test',plans:[],topups:0,requests:0,creditsUsed:0};
const load=async(file,resolve)=>{const mod={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile(file,'utf8'),file.split('/').pop(),{format:'cjs'})).code)(React,resolve,mod,mod.exports);return mod.exports;};
const lib=await load('src/app/lib/statisticsV2.ts',()=>({}));
const imports={'react/jsx-runtime':JsxRuntime,react:{...React,useState:value=>{const i=index++;return[typeof value==='function'?value():value,next=>updates.push([i,next])];},useEffect:fn=>effects.push(fn)},
 'react-router':{useSearchParams:()=>[params,next=>setParamCalls.push(next)]},
 '../../contexts/AuthContext':{useAuth:()=>({user:{id:'admin'},authReady:true})},
 '../../components/dashboard/SuperAdminStatisticsView':{},
 '../../components/dashboard/SuperAdminStatisticsV2':{SuperAdminStatisticsV2:props=>{lastProps=props;return null;},V2_TABS:['overview','usage','orders','financial','users','team']},
 '../../lib/statisticsV2':lib,
 '../../components/dashboard/SuperAdminStatisticsUsers':{SuperAdminStatisticsUsers:()=>null},
 '../../lib/supabaseClient':{isSupabaseConfigured:true,getSupabase:()=>({rpc:async(name,args)=>{calls.push([name,args]);
  if(name==='admin_subscription_statistics')return subsMode==='error'?{error:{message:'Subscriptions unavailable'}}:{data:subs};
  if(name==='admin_statistics_sessions'){if(sessionMode==='error')return {error:{message:'Session report unavailable'}};return {data:sessionMode==='invalid'?{...sessions,funnel:{...sessions.funnel,opened:-1}}:sessionMode==='empty'?{...sessions,trackingSince:null,sessions:0,users:0,totalActiveSeconds:0,medianActiveSeconds:null,medianSecondsToFirstEdit:null,returnedWithin7Days:0,funnel:{opened:0,edited:0,saved:0,exported:0,ordered:0},outcomes:{left:0,saved:0,exported:0,ordered:0},uploads:{attempts:0,failed:0}}:sessions};}
  if(mode==='throw')throw Error('Network failed');if(mode==='error')return {error:{message:'Database unavailable'}};
  return {data:mode==='invalid'?{days:30}:mode==='partial'?{...report,team:null}:mode==='empty'?{...report,orders:[],users:[],factories:[]}:report};}})},
};
const module={exports:{}};
new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/pages/superadmin/SuperAdminStatistics.tsx','utf8'),'stats.tsx',{format:'cjs'})).code)(React,name=>imports[name],module,module.exports);
globalThis.document={visibilityState:'visible'};globalThis.window={addEventListener(){},removeEventListener(){}};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const render=()=>{index=0;effects=[];const element=module.exports.SuperAdminStatistics();lastProps=element.props;return element;};
const run=()=>{updates=[];render();return effects[0]();};
try{
 let cleanup=run();await settle();
 assert.deepEqual(calls.slice(-3).map(c=>c[0]).sort(),['admin_statistics_sessions','admin_statistics_v2','admin_subscription_statistics']);
 assert.ok(calls.slice(-3).every(([,args])=>args.p_days===30));
 assert.ok(updates.some(([i,value])=>i===2&&value?.report===report&&value?.sessions===sessions&&value?.subscriptions===subs));cleanup();
 subsMode='error';cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===2&&value?.report===report&&value?.subscriptions===null),'The page still loads without subscription figures');cleanup();subsMode='ok';
 mode='empty';cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===2&&value?.report?.orders?.length===0),'An empty period still loads');cleanup();mode='ok';
 sessionMode='empty';cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===2&&value?.sessions?.sessions===0),'An empty tracking period still loads');cleanup();
 for(const [next,error] of [['error','Session report unavailable'],['invalid','Reporting data was not returned']]){sessionMode=next;cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===3&&value===error),'sessions '+next);assert.ok(!updates.some(([i,value])=>i===2&&value?.report));cleanup();}
 sessionMode='ok';
 for(const [next,error] of [['throw','Network failed'],['error','Database unavailable'],['invalid','Reporting data was not returned'],['partial','Reporting data was not returned']]){
  mode=next;cleanup=run();await settle();assert.ok(updates.some(([i,value])=>i===3&&value===error),next);assert.ok(!updates.some(([i,value])=>i===2&&value?.report));cleanup();
 }
 mode='ok';cleanup=run();cleanup();await settle();assert.ok(!updates.some(([i,value])=>i===2&&value?.report),'Responses after unmount never update a different page');
 console.log('PASS connected Statistics loader: v2 report and builder sessions RPCs with the period, saved response, empty periods, network/database/invalid-data errors for each, cleanup and stale response cancellation.');
 params=new URLSearchParams('tab=financial');render();assert.equal(lastProps.tab,'financial');assert.equal(lastProps.usersView,undefined);
 params=new URLSearchParams('tab=bogus');render();assert.equal(lastProps.tab,'overview','Unknown tabs fall back to Overview');
 params=new URLSearchParams('tab=builder');render();assert.equal(lastProps.tab,'usage','Old Builder links open Product usage');
 params=new URLSearchParams('tab=operations');render();assert.equal(lastProps.tab,'orders','Old Operations links open Orders');
 params=new URLSearchParams('tab=users&view=individual');render();assert.equal(lastProps.tab,'users');assert.ok(lastProps.usersView,'Individual drill-down replaces the totals');
 lastProps.onTab('team');assert.deepEqual(setParamCalls.at(-1),{tab:'team'});lastProps.onTab('overview');assert.deepEqual(setParamCalls.at(-1),{});
 console.log('PASS Statistics tabs: URL-driven tab, unknown-tab fallback, old tab names, users drill-down and tab navigation.');
}finally{delete globalThis.window;delete globalThis.document;}
