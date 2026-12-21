import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {transformWithEsbuild} from 'vite';import * as React from 'react';import * as Icons from 'lucide-react';import {renderToStaticMarkup} from 'react-dom/server';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};let configured=true,rpcMode='ok',rpcCalls=[];const service={exports:{}};const serviceImports={get isSupabaseConfigured(){return configured;},getSupabase:()=>({rpc:async(n,p)=>{rpcCalls.push([n,p]);if(rpcMode==='throw')throw Error('Network unavailable');if(rpcMode==='error')return {error:{message:'Access denied'}};return {data:rpcMode==='empty'?null:'server-token'};}})};new Function('require','module','exports',(await transformWithEsbuild(await readFile('src/app/data/manufacturerInvites.ts','utf8'),'invites.ts',{format:'cjs'})).code)(((original)=>specifier=>{if(/\/i18n\/i18n$/.test(specifier)){let actual;try{actual=original(specifier)}catch{}if(!actual)return localeMocks['../../i18n/i18n'];for(const [key,value]of Object.entries(localeMocks['../../i18n/i18n']))if(!(key in actual))actual[key]=value;return actual}return original(specifier)})(()=>serviceImports),service,service.exports);
assert.equal(await service.exports.createManufacturerInvite(' FACTORY@EXAMPLE.TEST '),'server-token');assert.deepEqual(rpcCalls.at(-1),['create_manufacturer_invite',{p_email:'factory@example.test'}]);const before=store.get('ceriga_manufacturer_invites_store');for(const mode of ['throw','error','empty']){rpcMode=mode;await assert.rejects(()=>service.exports.createManufacturerInvite('other@example.test'));assert.equal(store.get('ceriga_manufacturer_invites_store'),before);}configured=false;await assert.rejects(()=>service.exports.createManufacturerInvite('other@example.test'),/Connect the database/);assert.equal(store.get('ceriga_manufacturer_invites_store'),before);await assert.rejects(()=>service.exports.createManufacturerInvite('invalid'),/valid email/);

// Directory (hook order: 0 tab, 1 search, 2 garment, 3 status, 4 sort, 5 page, 6 inviting).
let hook=0,overrides={},changes=[],loading=false,error='',calls=0,resolveInvite,invMode='ok',messages=[],stored=[];
const factories=Array.from({length:25},(_,i)=>({userId:'factory-'+i,name:'Factory '+String(i).padStart(2,'0'),email:'factory'+i+'@example.test',location:i===3?'—':'Porto',country:i===3?'':'Portugal',status:i%2?'paused':'active',onboardingComplete:true,garmentTypes:i===4?['Hoodies','T-shirts','Shorts','Jackets']:i%2?['Hoodies']:['T-shirts'],specialties:i===5?['Embroidery']:undefined,moq:0,leadTimeDays:0,assignedOrders:i,capacityUnitsPerMonth:i*100}));
const sheet={Sheet:({open,children})=>open?React.createElement('div',{'data-sheet':true},children):null,SheetContent:({children,className})=>React.createElement('div',{className},children),SheetTitle:({children})=>React.createElement('h2',null,children),SheetDescription:({children})=>React.createElement('p',null,children)};
const ui={react:{...React,useMemo:fn=>fn(),useRef:()=>({current:false}),useState:initial=>{const i=hook++;return[i in overrides?overrides[i]:typeof initial==='function'?initial():initial,v=>changes.push([i,v])];}},'react-router':{Link:({to,children,...p})=>React.createElement('a',{...p,href:to},children)},'lucide-react':Icons,sonner:{toast:{success:v=>messages.push(['success',v]),error:v=>messages.push(['error',v])}},'../../hooks/useSuperadminData':{useSuperadminData:()=>({manufacturerList:factories,loading,error,refresh:async()=>{calls++;},deleteAccount:async()=>{}})},'../../components/DeleteRecordButton':{DeleteRecordButton:()=>null},'../../components/ui/sheet':sheet,'../../data/manufacturerInvites':{getStoredInvites:()=>stored,deleteStoredInvite:()=>{},createManufacturerInvite:async()=>{calls++;if(invMode==='wait')return new Promise(r=>{resolveInvite=r;});if(invMode==='error')throw Error('Invitation write failed');return 'saved-token';}}};
ui['react/jsx-runtime']=await import('react/jsx-runtime');
ui['react-router'].useSearchParams=()=>[new URLSearchParams(),()=>{}];
async function component(path) {
  const mod={exports:{}};
  const source=await readFile('src/app/'+path,'utf8');
  new Function('React','require','module','exports',(await transformWithEsbuild(source,path,{format:'cjs'})).code)(React,n=>ui[n]??localeMocks[n]??{},mod,mod.exports);
  return mod.exports;
}
ui['../../lib/factoryRating']=await component('lib/factoryRating.ts');
ui['./FactoryPerformance']={...await component('pages/superadmin/FactoryPerformance.tsx'),usePerformance:()=>({})};
const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/pages/superadmin/SuperAdminManufacturers.tsx','utf8'),'manufacturers.tsx',{format:'cjs'})).code)(React,((original)=>specifier=>{if(/\/i18n\/i18n$/.test(specifier)){let actual;try{actual=original(specifier)}catch{}if(!actual)return localeMocks['../../i18n/i18n'];for(const [key,value]of Object.entries(localeMocks['../../i18n/i18n']))if(!(key in actual))actual[key]=value;return actual}return original(specifier)})(n=>n.endsWith('.css')?{}:ui[n]),m,m.exports);
const tree=()=>{hook=0;return m.exports.SuperAdminManufacturers();},render=()=>renderToStaticMarkup(tree()),flat=n=>!n||typeof n!=='object'?[]:[n,...React.Children.toArray(n.props?.children).flatMap(flat)];
let html=render();
assert.match(html,/Operations<span aria-hidden="true"> \/ <\/span>Manufacturers/);
assert.match(html,/href="\/superadmin\/manufacturers\/submissions"[^>]*>Review submissions/);
assert.match(html,/Invite factory/);
for(const label of ['All factories','Onboarding complete','Onboarding','Paused','Rating settings','Builder &amp; tech pack gaps','Assisted setups'])assert.ok(html.includes(label),label);
for(const col of ['Factory','Rating','In-house','Active','Free 30d','On-time','Quote','Setup level'])assert.ok(html.includes('>'+col+'</th>'),col);
assert.match(html,/1–20 of 25 factories/);
assert.match(html,/Hoodies · T-shirts \+2/,'Garment coverage shows two garments and a remainder');
assert.match(html,/Location not recorded/);
assert.match(html,/href="\/superadmin\/manufacturers\/factory-0"/);
assert.match(html,/Actions · Factory 00/);
overrides={5:2};assert.match(render(),/21–25 of 25 factories/);
overrides={3:'active'};assert.match(render(),/1–13 of 13 factories/);
overrides={2:'Hoodies'};assert.match(render(),/1–13 of 13 factories/);
overrides={1:'embroidery'};assert.match(render(),/1–1 of 1 factory/,'Search includes specialties');
overrides={0:'paused'};assert.match(render(),/1–12 of 12 factories/);
overrides={0:'complete'};assert.match(render(),/1–13 of 13 factories/);
factories[0].onboardingComplete=false;overrides={0:'onboarding'};assert.match(render(),/1–1 of 1 factory/,'Incomplete onboarding stays discoverable');factories[0].onboardingComplete=true;
overrides={4:'capacity'};assert.equal(React.Children.toArray(flat(tree()).find(n=>n.props?.className==='am-factories').props.children)[0].key,'.$factory-24');
overrides={1:'nothing-matches'};assert.match(render(),/1–0 of 0|0 factories|No/);
overrides={};changes=[];flat(tree()).find(n=>n.type==='button'&&/Invite factory/.test(renderToStaticMarkup(n))).props.onClick();assert.deepEqual(changes.at(-1),[6,true]);
loading=true;assert.match(render(),/aria-busy="true"/);loading=false;
error='Directory unavailable';assert.match(render(),/role="alert"/);error='';
console.log('PASS refined manufacturer directory: breadcrumb, review-submissions link, rating controls, eight performance columns, garment coverage, location fallback, tab/status/garment/specialty filters, capacity sort, paging, invite drawer opener, loading and error states.');

// Invite drawer (hook order: 0 email, 1 link, 2 busy, 3 error, 4 copied, 5 invites).
const drawer=props=>{hook=0;return m.exports.InviteDrawer({open:true,onClose:()=>changes.push(['closed']),...props});};
globalThis.window={location:{origin:'https://ceriga.example'}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async()=>{throw Error('Clipboard denied');}}}});
html=renderToStaticMarkup(drawer());
assert.match(html,/Create a single-use link and share it privately\./);assert.match(html,/Factory contact email/);assert.match(html,/Expires in 7 days/);assert.match(html,/<button type="submit"[^>]*disabled=""/);
overrides={0:'invite@example.test'};changes=[];messages=[];calls=0;invMode='wait';
const issue=flat(drawer()).find(n=>n.type==='form').props.onSubmit;issue({preventDefault:()=>{}});issue({preventDefault:()=>{}});
assert.equal(calls,1,'Double submit creates one invitation');assert.equal(messages.length,0);
resolveInvite('saved-token');await new Promise(r=>setImmediate(r));
assert.ok(changes.some(([i,v])=>i===1&&v==='https://ceriga.example/manufacturer/signup?invite=saved-token'));assert.equal(messages.at(-1)[0],'success');
invMode='error';changes=[];messages=[];flat(drawer()).find(n=>n.type==='form').props.onSubmit({preventDefault:()=>{}});await new Promise(r=>setImmediate(r));
assert.ok(changes.some(([i,v])=>i===3&&v==='Invitation write failed'));assert.equal(messages.length,0);
overrides={0:'invite@example.test',1:'https://ceriga.example/manufacturer/signup?invite=saved-token'};html=renderToStaticMarkup(drawer());assert.match(html,/invite=saved-token/);
changes=[];messages=[];flat(drawer()).find(n=>n.type==='button'&&n.props.className==='sa-btn sa-btn-outline'&&n.props.onClick&&!n.props.disabled&&renderToStaticMarkup(n).includes('svg')).props.onClick();await new Promise(r=>setImmediate(r));
assert.ok(changes.some(([i,v])=>i===3&&/could not be copied/.test(v)),'Copy failure is explained');
stored=[{token:'old',email:'old@example.test',expiresAt:Date.now()+1e6}];overrides={};assert.match(renderToStaticMarkup(drawer()),/old@example\.test/,'Local invites live inside the drawer');stored=[];
overrides={2:true};changes=[];flat(drawer()).find(n=>n.type==='button'&&n.props.type==='button'&&/Cancel/.test(renderToStaticMarkup(n))).props.onClick();assert.ok(!changes.some(c=>c[0]==='closed'),'Cannot close while creating');
overrides={};changes=[];flat(drawer()).find(n=>n.type==='button'&&/Cancel/.test(renderToStaticMarkup(n))).props.onClick();assert.ok(changes.some(c=>c[0]==='closed'));
console.log('PASS invite drawer: copy, single write, persisted link only after the server confirms, write and clipboard errors, local invites, close guard while busy.');

ui['../../data/superadminMock']={STATUS_LABELS:{completed:'Completed'}};
ui['../lib/currency']={isCurrency:s=>['EUR','USD','GBP'].includes(s)};
ui['../../data/manufacturerPricingModel']=await component('data/manufacturerPricingModel.ts');
const ops=await component('pages/superadmin/FactoryOperations.tsx');
const now='2026-12-20T14:00:00Z';
const tier={id:'a',kind:'sample',totalUnits:3,currency:'EUR',manufacturerQuoteCents:5000};
const order={id:'order1234',productName:'Classic',userName:'Brand',status:'completed',createdAt:now,selectedOptionId:'a',quoteTiers:[tier]};
const props={now,orders:[order],factory:{...factories[0],pricing:{priceBooks:{EUR:{
  hoodie:{currency:'EUR',minCents:0},tshirt:{currency:'EUR',minCents:2700,maxCents:2700}
}}}},rating:{hours:[],prices:[]}};
const tabHtml=(tab,values)=>{hook=0;return renderToStaticMarkup(React.createElement(ops[tab],values));};
const prices=tabHtml('FactoryPrices',props);
assert.match(prices,/Won<\/span><strong>1/);
assert.match(prices,/Lifetime value<\/span><strong>—/);
assert.equal(prices.match(/€27\.00/g)?.length,1);
assert.doesNotMatch(prices,/€0\.00/);
const orderTab=tabHtml('FactoryOrders',props);
assert.match(orderTab,/Avg\. order size<\/span><strong>3/);
assert.match(orderTab,/href="\/superadmin\/orders\/order1234"/);
order.paymentVerifiedAt=now;
assert.match(tabHtml('FactoryOrders',props),/Lifetime value<\/span><strong>€50\.00/);
const ledger={now,info:{payments:[]}};
assert.match(tabHtml('FactoryPayouts',ledger),/No factory payouts recorded/);
ledger.info.payments=[
  {order:order.id,date:'2026-12-18',currency:'EUR',cents:1000,status:'pending'},
  {order:order.id,date:'2026-12-21',currency:'USD',cents:1500,status:'pending'},
  {order:order.id,date:'2026-12-05',currency:'EUR',cents:5000,status:'received'},
];
const payouts=tabHtml('FactoryPayouts',ledger);
assert.match(payouts,/Past due<\/span><strong>1/);
assert.match(payouts,/Owed to factory<\/span><strong>€10\.00 · (?:US)?\$15\.00/);
assert.match(payouts,/Next expected payout<\/span><strong>21 Dec 2026/);
assert.match(payouts,/Received this year<\/span><strong>€50\.00/);
console.log('PASS completed order size, won quotes, verified revenue, guide ranges, order links and payout dates by currency');
