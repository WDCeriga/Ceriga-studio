import { backButtonMock } from './support/backButtonMock.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';
const load = async (path, imports = {}) => {
  const module = { exports: {} };
  new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await fs.readFile(path,'utf8'),path,{format:'cjs',jsx:'transform'})).code)(React, name => {
    if (/ui\/BackButton$/.test(name)) return backButtonMock;
    if (name.endsWith('.css')) return {};
    if (name in imports) return imports[name];
    if (name in localeMocks) return localeMocks[name];
    throw Error('Unmocked dependency ' + name);
  }, module, module.exports);
  return module.exports;
};
const { manufacturerOrderDestination: destination } = await load('src/app/lib/manufacturerOrderDetails.ts');
const base = {id:'order-a',kind:'production',status:'submitted',factoryStatus:'new',productName:'Actual uploaded garment',garmentType:'T-shirt',specifications:{fit:'Unapproved live fit'},quoteRequest:{quantity:'1 unit'}};
assert.equal(destination(base,['quote']).href,'/manufacturer/orders/order-a?tab=quote');
assert.equal(destination({...base,factoryStatus:'clarifying'},['quote']).kind,'quote');
assert.equal(destination({...base,status:'paid'},['view_orders','quote']),null);
assert.equal(destination({...base,status:'processing'},['view_orders']),null);
assert.equal(destination({...base,status:'priced'},['view_orders','quote']),null);
assert.equal(destination({...base,status:'processing',productionReleasedAt:'2026-11-20'},['view_orders']).href,'/manufacturer/orders/order-a');
assert.equal(destination({...base,status:'shipping',productionReleasedAt:'2026-11-20'},['view_orders']).kind,'fulfilment');
assert.equal(destination({...base,factoryStatus:'rejected'},['quote']),null);
assert.equal(destination(base,['view_orders']),null);
const builderOptions=await load('src/app/data/builderSteps.ts');
const specDetails=await load('src/app/components/manufacturer/OrderSpecificationDetails.tsx',{'../../lib/specificationUnits':await load('src/app/lib/specificationUnits.ts'),'../../data/builderSteps':builderOptions,'../../lib/techPackLabels':await load('src/app/lib/techPackLabels.ts')});
const helpers = await load('src/app/lib/manufacturerOrderView.ts');
let states = [], index = 0, calls = [], assets = [], assetsError, historyError;
const hooks = {...React,useEffect:()=>{},useRef:()=>({current:null}),useState:initial=>{
  const slot=index++;if(!(slot in states))states[slot]=initial;
  return [states[slot],next=>{states[slot]=typeof next==='function'?next(states[slot]):next;}];
}};
const history = {order:{customer_code:'C-ANONYMOUS',run_type:'sample',units:'1',due_date:'2026-12-11'},version:2,specification:{fit:'Recorded fit',measurements:{sleeve:{m:'64 cm'}},fabric:'Cotton',decoration:[{type:'Embroidery'}]},versions:[],timeline:[],productionNotes:[],quality:[]};
const stub = label => () => React.createElement('p',null,label);
const {ManufacturerOrderDetailsView:View} = await load('src/app/components/manufacturer/ManufacturerOrderDetailsView.tsx',{
  './OrderSpecificationDetails':specDetails,react:hooks,'react-router':{Link:({to,children,...props})=>React.createElement('a',{href:to,...props},children)},'lucide-react':Icons,
  '../../data/builderSteps':{ORDER_SIZE_KEYS:['s','m','l']},'../../lib/supabaseClient':{getSupabase:()=>({})},
  '../../lib/manufacturerOrderView':helpers,'../../lib/manufacturerOrderDetails':{manufacturerOrderDestination:destination},
  '../../lib/factoryOrderHistory':{runLabels:{sample:'Sample'},stageLabels:{preparation:'Preparations'},orderReference:id=>'ORD-'+id,displaySpecification:value=>typeof value==='object'?JSON.stringify(value):String(value),useFactoryHistory:(name,args,scope)=>{
    calls.push({name,args,scope});if(name==="factory_settings_hub")return {data:{data:{length:"cm",weight:"gsm"}}};return name==='factory_order_detail_assets'?{data:assets,error:assetsError,refresh(){}}:{data:historyError?undefined:history,error:historyError,refresh(){}};
  }},'./FactoryOrderHistoryPanel':{FactoryOrderHistoryPanel:stub('Preserved client history and nickname editing')},
  './FactoryOrderDocuments':{FactoryOrderDocuments:stub('Approved documents')},'../orders/OrderCommunication':{OrderCommunication:stub('Ceriga reviewed conversation')},
});
const props={order:base,factoryId:'factory-a',permissions:['view_orders','quote','messages']};
const tree=()=>{index=0;return View(props);};
const render=()=>renderToStaticMarkup(tree());
const flatten=node=>!node||typeof node!=='object'?[]:[node,...React.Children.toArray(node.props?.children).flatMap(flatten)];
let html=render();
assert.match(html,/Open quote/);assert.match(html,/manufacturer\/orders\/order-a\?tab=quote/);assert.match(html,/C-ANONYMOUS/);assert.match(html,/Front view not provided/);assert.match(html,/Preserved client history/);
assert.doesNotMatch(html,/View specification PDF|Ceriga reviewed conversation|Approved documents|Start production/);
assert.ok(calls.every(call=>call.scope==='factory-a'&&(call.name==='factory_settings_hub'?call.args.p_factory==='factory-a'&&call.args.p_section==='units':call.args.p_order==='order-a')));
let ui=tree();flatten(ui).find(node=>node.props?.['data-tab']==='measurements').props.onClick();
ui=tree();assert.equal(flatten(ui).find(node=>node.props?.id==='mod-panel-measurements').props.hidden,false);
assert.equal(flatten(ui).find(node=>node.props?.id==='mod-panel-overview').props.hidden,true);
assert.match(render(),/64 cm/);
flatten(tree()).find(node=>node.props?.['data-tab']==='files').props.onClick();html=render();assert.match(html,/Approved documents|Ceriga reviewed conversation/);
flatten(tree()).find(node=>node.props?.['data-tab']==='overview').props.onClick();assert.match(render(),/Ceriga reviewed conversation/); // hidden, retained composer state
props.permissions=['view_orders'];states=[];html=render();assert.doesNotMatch(html,/Open quote|Ceriga reviewed conversation/);
assets=[{id:'approved-pdf',type:'application/pdf'}];html=render();assert.match(html,/View specification PDF/);
assets=[];assetsError='Database unavailable';html=render();assert.match(html,/role="alert"/);assert.match(html,/Approved previews are unavailable/);assert.doesNotMatch(html,/Front view not provided/);
assetsError=undefined;historyError='Database unavailable';html=render();assert.match(html,/Order history could not be loaded/);assert.doesNotMatch(html,/Unapproved live fit/);
props.permissions=['view_orders','quote','messages'];props.embedded=true;states=[];historyError=undefined;assets=[];html=render();assert.doesNotMatch(html,/mod-back|<h1|Open quote|Open fulfilment|New request|Preserved client history/);assert.match(html,/role="tablist"/);assert.match(html,/Measurements/);flatten(tree()).find(node=>node.props?.['data-tab']==='files').props.onClick();html=render();assert.match(html,/Approved documents/);assert.doesNotMatch(html,/Ceriga reviewed conversation/);props.quotationComparison=true;states=[];html=render();assert.match(html,/Unapproved live fit/);assert.equal(calls.filter(call=>call.name==='factory_order_history_detail').at(-1).scope,undefined); // server-sanitized quotation-request snapshot, no assigned-order history query
props.embedded=false;props.quotationComparison=false;props.focusRequests=true;states=[];html=render();assert.match(html,/Ceriga reviewed conversation/);assert.equal(flatten(tree()).find(n=>n.props?.id==='mod-panel-files').props.hidden,false);props.permissions=['view_orders'];states=[];html=render();assert.doesNotMatch(html,/Ceriga reviewed conversation/);assert.equal(flatten(tree()).find(n=>n.props?.id==='mod-panel-overview').props.hidden,false);
const css=await fs.readFile('src/app/components/manufacturer/manufacturer-order-details.css','utf8');assert.match(css,/tabpanel\]\[hidden\]/);assert.match(css,/@media\(max-width:700px\)/);
console.log('PASS stage-safe quote/fulfilment routes, payment-release and permission gates, approved PDF visibility, honest asset/history errors, keyboard tab semantics, recorded measurements, preserved conversation state and scoped factory reads.');

props.embedded=false;props.quotationComparison=false;states=[];assetsError=undefined;
assets=[{id:'front',role:'mockup',view:'front',type:'image/png'},{id:'back',role:'mockup',view:'back',type:'image/png'},{id:'screenshot',role:'reference',type:'image/png'}];
let pair=flatten(tree()).filter(node=>typeof node.type==='function'&&node.type.name==='ApprovedImage');assert.deepEqual(pair.map(node=>node.props.asset.id),['front','back']);
assets=[{id:'front',role:'mockup',type:'image/png'},{id:'screenshot',role:'reference',type:'image/png'}];pair=flatten(tree()).filter(node=>typeof node.type==='function'&&node.type.name==='ApprovedImage');assert.deepEqual(pair.map(node=>node.props.asset.id),['front']);assert.match(render(),/Back view not provided/);
console.log('PASS labelled front/back garment slots exclude unrelated attachments and never invent a missing back view.');
