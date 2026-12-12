import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {transformWithEsbuild} from 'vite';import * as React from 'react';import * as Icons from 'lucide-react';import {renderToStaticMarkup} from 'react-dom/server';
const load=async(path,imports)=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile(path,'utf8'),path,{format:'cjs',target:'es2022'})).code)(React,n=>n.endsWith('.css')?{}:(n in imports?imports[n]:(()=>{throw Error('Unexpected import '+n);})()),m,m.exports);return m.exports;};
const lib=await load('src/app/lib/productionCalendar.ts',{});
const focus='2026-12-15',range=lib.calendarRange(focus,'month');
const factories=['Original','Four Manufacturing'].map((name,i)=>({id:'f'+i,name,garments:['tshirt'],country:'PT',capacity:100,workdays:i?null:[1,2,3,4,5],timezone:'UTC',revision:1,month_start:'2026-12-01',adjusted_capacity:100,units:10,unscheduled:0,unknown_units:0,blocked:0,utilisation:10,workload:'available',availability:'working',active_orders:1,deadlines:1}));
const days=lib.dateList(range.start,range.end).map(d=>({date_key:d,production:d>='2026-12-01'&&d<='2026-12-23'?1:0,total:2,unavailable:d>='2026-12-24'&&d<='2026-12-27'?1:0,working:d>='2026-12-24'&&d<='2026-12-27'?0:1,unknown:1,busy:0,fully_booked:0,utilisation:null}));
const data={start:range.start,end:range.end,thresholds:{busy:70,full:90,warning:30,critical:60},factories,orders:[{id:'order-0000-1111',manufacturer_id:'f0',product:'Premium Cotton T-Shirt',garment:'tshirt',quantity:100,starts_on:'2026-12-01',due_on:'2026-12-23',stage:'cutting_sewing',status:'processing',delay_reason:null,effort_active:true,at_risk:false}],orderCount:1,blocks:[{id:'b1',manufacturer_id:'f0',starts_on:'2026-12-24',ends_on:'2026-12-27',reason:'Holiday closure',status:'approved',revision:1,timezone:'UTC',updated_at:'2026-12-01',conflicts:[]}],days,risks:[],filterOptions:{factories:factories.map(f=>({id:f.id,name:f.name})),garments:['tshirt'],countries:['PT']}};
let index=0,overrides={},calls=[],mode='data';
const key=()=>JSON.stringify(['admin',lib.calendarRange(overrides[0]??focus,overrides[1]??'month').start,lib.calendarRange(overrides[0]??focus,overrides[1]??'month').end,'','','','all','all','all']);
const imports={...localeMocks,react:{...React,useEffect:fn=>{},useState:init=>{const i=index++;const v=i in overrides?overrides[i]:i===0?focus:i===8?(mode==='data'?{key:key(),data}:null):i===9?mode==='loading':i===10?(mode==='error'?'Database unavailable':''):init;return React.useState(v);}},
 'react-router':{Link:({to,children,...p})=>React.createElement('a',{...p,href:to},children),useSearchParams:()=>[new URLSearchParams()]},'lucide-react':Icons,
 '../../contexts/AuthContext':{useAuth:()=>({user:{id:'admin'},authReady:true})},'../../lib/supabaseClient':{isSupabaseConfigured:true,getSupabase:()=>({rpc:(name,args)=>{calls.push([name,args]);return{abortSignal:async()=>({data,error:null})};}})},
 '../../lib/factoryOrderHistory':{orderReference:id=>'ORD-'+id.slice(0,8).toUpperCase()},'../../lib/productionCalendar':lib};
const {SuperAdminProductionCalendar}=await load('src/app/pages/superadmin/SuperAdminProductionCalendar.tsx',imports);
const html=()=>renderToStaticMarkup(React.createElement(()=>{index=0;return SuperAdminProductionCalendar();}));
let page=html();
assert.match(page,/Production calendar/);assert.match(page,/Operations/);assert.match(page,/All manufacturers/);assert.match(page,/December 2026/);
assert.match(page,/1 in production/);assert.match(page,/Unconfirmed|1 available/);assert.match(page,/data-state="closed"/);assert.match(page,/Coverage gaps/);assert.match(page,/24–27 December/);assert.match(page,/0 of 2 manufacturers available/);
assert.match(page,/1 factory has no saved schedule/);assert.doesNotMatch(page,/role="dialog"/);
overrides={0:'2026-12-24',1:'week'};page=html();assert.match(page,/Original/);assert.match(page,/Four Manufacturing/);assert.match(page,/Holiday closure/);assert.match(page,/ORD-ORDER-00/);assert.match(page,/href="\/superadmin\/orders\/order-0000-1111"/);assert.doesNotMatch(page,/Coverage gaps/);
overrides={12:'2026-12-24'};page=html();assert.match(page,/role="dialog"/);assert.match(page,/No manufacturer available/);assert.match(page,/0 available · 1 unavailable · 1 unknown/);assert.match(page,/Holiday closure/);assert.match(page,/No production scheduled for this day/);assert.match(page,/No deadlines recorded/);
overrides={12:'2026-12-23'};page=html();assert.match(page,/Premium Cotton T-Shirt/);assert.match(page,/Deadlines/);
overrides={};mode='loading';page=html();assert.match(page,/Loading calendar/);
mode='error';page=html();assert.match(page,/role="alert"/);assert.match(page,/Database unavailable/);
const source=await readFile('src/app/pages/superadmin/SuperAdminProductionCalendar.tsx','utf8');assert.match(source,/rpc\('production_calendar', \{ p_start: range\.start, p_end: range\.end, p_admin: true/);
const route=await readFile('src/app/pages/superadmin/SuperAdminTimeOff.tsx','utf8');assert.match(route,/SuperAdminProductionCalendar/);
console.log('PASS superadmin production calendar: month grid, coverage gaps, unknown schedules, week lanes with closures and order links, day panel availability/production/deadlines, loading and error states, admin RPC.');
