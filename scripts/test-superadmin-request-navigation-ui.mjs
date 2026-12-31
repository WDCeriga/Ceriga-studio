import { backButtonMock } from './support/backButtonMock.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import {renderToStaticMarkup} from 'react-dom/server';
import {localeMocks} from './support/localeMocks.mjs';

let state=[], cursor=0, effects=[], params=new URLSearchParams(), calls=[];
let detailResult;
let result={data:{pending:1,total:1,rows:[{id:'request-1',order_id:'00000000-0000-0000-0000-000000000001',category:'general',status:'pending_review',created_at:new Date().toISOString(),product_name:'Original order'}]},error:null};
const imports={...localeMocks,
 react:{...React,useState:initial=>{const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value;}];},useRef:initial=>{const i=cursor++;return state[i]??(state[i]={current:initial});},useEffect:fn=>effects.push(fn),useCallback:fn=>fn},
 'react-router':{Link:({to,children,...props})=>React.createElement('a',{...props,href:to},children),useSearchParams:()=>[params,update=>{params=update(params);}]},
 'lucide-react':Icons,
 '../../components/orders/OrderCommunication':{categories:{general:'General question'},terms:{},OrderCommunication:({orderId})=>React.createElement('div',{'data-conversation':orderId})},
 '../../lib/supabaseClient':{getSupabase:()=>({rpc:async(name,args)=>{calls.push({name,args});return args.p_view==='all'&&detailResult?detailResult:result;}})},
 '../../lib/factoryOrderHistory':{orderReference:id=>'ORD-'+id.slice(0,8).toUpperCase()},
 '../../lib/dashboard':{STAGE_LABELS:{quotation:'Quotation requested'}},
};
const module={exports:{}};
new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/pages/superadmin/SuperAdminOrderCommunication.tsx','utf8'),'requests.tsx',{format:'cjs'})).code)(React,name=>/ui\/BackButton$/.test(name)?backButtonMock:name.endsWith('.css')?{}:imports[name],module,module.exports);
const tree=()=>{cursor=0;effects=[];return module.exports.SuperAdminOrderCommunication();};
const flat=node=>!node||typeof node!=='object'?[]:[node,...React.Children.toArray(node.props?.children).flatMap(flat)];
const html=()=>renderToStaticMarkup(tree());
const load=async()=>{tree();const cleanup=effects.at(-1)();await new Promise(resolve=>setImmediate(resolve));cleanup?.();};
globalThis.window={addEventListener(){},removeEventListener(){}};
globalThis.document={visibilityState:'visible'};

assert.match(html(),/Loading/);
await load();assert.match(html(),/Original order/);
const row=flat(tree()).find(node=>node.type==='tr'&&node.props.onClick);
row.props.onClick();assert.equal(params.get('order'),result.data.rows[0].order_id);
assert.match(html(),/data-conversation/);
const originalResult=result;
detailResult={data:{...result.data,rows:[{...result.data.rows[0],status:'resolved'}]},error:null};
result={data:{pending:0,total:0,rows:[]},error:null};
await flat(tree()).find(node=>node.props?.scope==='admin').props.onChange();
await new Promise(resolve=>setImmediate(resolve));
assert.match(html(),/Resolved/,'Resolved request detail must refresh after leaving Needs review');
result=originalResult;detailResult=undefined;

// Browser Back changes the URL independently of component state.
params=new URLSearchParams();assert.doesNotMatch(html(),/data-conversation/);
params.set('order','00000000-0000-0000-0000-000000000002');
assert.match(html(),/data-conversation="00000000-0000-0000-0000-000000000002"/);
params=new URLSearchParams();
flat(tree()).find(node=>node.props.role==='tab'&&node.props.children==='Resolved').props.onClick();
assert.doesNotMatch(html(),/Original order/,'Old filter rows must not flash in the next tab');
await load();
// Debounced search state is the fourth state; displayed references must work as search input.
state[3]='ORD-ABCDEF12';await load();assert.equal(calls.at(-1).args.p_search,'ABCDEF12');
state[3]='REQ-ABCDEF';await load();assert.equal(calls.at(-1).args.p_search,'ABCDEF');
result={data:null,error:{message:'Database unavailable'}};await load();assert.match(html(),/Database unavailable/);
console.log('PASS customer requests: persisted URL navigation, Back/Forward, no stale filter rows, displayed-reference search and database errors.');
