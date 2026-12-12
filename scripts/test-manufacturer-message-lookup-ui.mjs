import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {localeMocks} from './support/localeMocks.mjs';
const load=async(path,imports)=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await fs.readFile(path,'utf8'),path,{format:'cjs'})).code)(React,n=>imports[n]??localeMocks[n]??(()=>{throw Error(n)})(),m,m.exports);return m.exports;};
const lib=await load('src/app/lib/manufacturerMessageOrders.ts',{});
const order={id:'11111111-1111-4111-8111-111111111111',title:'Recorded garment',garment:'T-shirt',phase:'quotation'},data={rows:[order],total:21,page:1,pageSize:20};
assert.equal(lib.messageOrderDestination(order),'/manufacturer/quotations/'+order.id+'?section=requests');assert.equal(lib.messageOrderDestination({...order,phase:'production'}),'/manufacturer/orders/'+order.id+'?section=requests');assert.deepEqual(lib.parseMessageOrders(data),data);for(const bad of[null,{}, {...data,page:0},{...data,rows:[{...order,phase:'other'}]},{...data,pageSize:50}])assert.throws(()=>lib.parseMessageOrders(bad));
let state={},changes=[],effects=[],hook=0,permissions=['view_orders','messages'],rpcCalls=[],fail=false,selected='';
const box=({children,...props})=>React.createElement('div',props,children);
const {ManufacturerMessageOrderLookup:View}=await load('src/app/components/manufacturer/ManufacturerMessageOrderLookup.tsx',{
 react:{...React,useRef:v=>({current:v}),useEffect:f=>effects.push(f),useState:v=>{const i=hook++;return[i in state?state[i]:v,n=>changes.push([i,n])];}},
 '../../contexts/AuthContext':{useAuth:()=>({user:{id:'owner'}})},'../../contexts/FactoryAccessContext':{useFactoryAccess:()=>({access:{factoryId:'factory',permissions}})},
 '../../lib/manufacturerMessageOrders':lib,'../../lib/supabaseClient':{getSupabase:()=>({rpc:(name,args)=>({abortSignal:async()=>{rpcCalls.push([name,args]);return fail?{error:{message:'Offline'}}:{data};}})})},
 '../ui/dialog':{Dialog:({open,children})=>open?React.createElement('div',null,children):null,DialogContent:box,DialogHeader:box,DialogTitle:box,DialogDescription:box},
 });
const key=(search='',page=1)=>JSON.stringify(['owner','factory',permissions,search,page]);
const tree=()=>{hook=0;effects=[];return View({open:true,onClose(){},onSelect:href=>selected=href});},html=()=>renderToStaticMarkup(tree()),flat=n=>!n||typeof n!=='object'?[]:[n,...React.Children.toArray(n.props?.children).flatMap(flat)];
assert.match(html(),/Loading assigned orders/);state={2:{key:key(),data}};assert.match(html(),/Recorded garment/);let nodes=flat(tree());nodes.find(n=>n.type==='button'&&n.props.children==='Open Questions & Requests').props.onClick();assert.equal(selected,lib.messageOrderDestination(order));assert.equal(nodes.find(n=>n.type==='button'&&n.props.children==='Previous').props.disabled,true);assert.equal(nodes.find(n=>n.type==='button'&&n.props.children==='Next').props.disabled,false);
changes=[];nodes.find(n=>n.type==='input').props.onChange({target:{value:'new search'}});assert.deepEqual(changes,[[0,'new search'],[1,1]]);
state={0:'new search',2:{key:key(),data}};assert.doesNotMatch(html(),/Recorded garment/,'Stale search results must disappear');state={2:{key:key(),data:{...data,rows:[],total:0}}};assert.match(html(),/No assigned orders/);state={3:true};assert.match(html(),/Could not load/);assert.match(html(),/Try again/);
permissions=['messages'];state={};assert.match(html(),/permissions are required/);tree();for(const effect of effects)effect();await new Promise(r=>setTimeout(r,200));assert.equal(rpcCalls.length,0);
permissions=['view_orders','messages'];state={0:'T-shirt',1:2};tree();let cleanup;for(const effect of effects){const c=effect();if(c)cleanup=c;}await new Promise(r=>setTimeout(r,220));assert.deepEqual(rpcCalls,[['factory_message_order_lookup',{p_search:'T-shirt',p_page:2}]]);assert.ok(changes.some(([i,v])=>i===2&&v.data===data));cleanup();
state={};fail=true;changes=[];tree();for(const effect of effects)effect();await new Promise(r=>setTimeout(r,220));assert.ok(changes.some(([i,v])=>i===3&&v===true));assert.ok(!changes.some(([i])=>i===2));
console.log('PASS Messages order finder UI: real RPC arguments, paging, error/retry states, permission denial without request, stale-result suppression, safe route selection and response validation.');
