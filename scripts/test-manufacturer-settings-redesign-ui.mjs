import assert from'node:assert/strict';import fs from'node:fs/promises';import{transformWithEsbuild}from'vite';import*as React from'react';import*as Icons from'lucide-react';import{renderToStaticMarkup}from'react-dom/server';import{localeMocks}from'./support/localeMocks.mjs';
global.window={dispatchEvent(){},addEventListener(){},removeEventListener(){}};
const load=async(path,imports)=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await fs.readFile(path,'utf8'),path,{format:'cjs',jsx:'transform'})).code)(React,n=>n.endsWith('.css')?{}:n in imports?imports[n]:/i18n\/i18n$/.test(n)?localeMocks['../../i18n/i18n']:undefined,m,m.exports);return m.exports;};
const block=tag=>({children,...p})=>React.createElement(tag,p,children),dialogs={Dialog:({open,children})=>open?React.createElement('div',null,children):null,DialogContent:block('div'),DialogHeader:block('header'),DialogTitle:block('h2'),DialogDescription:block('p'),DialogFooter:block('footer')};
const {factoryPageAllowed}=await load('src/app/contexts/FactoryAccessContext.tsx',{react:React});
let permissions=['settings','inventory'],pathname='/manufacturer/settings/identity';const access={useFactoryAccess:()=>({access:{factoryId:'factory',permissions}}),factoryPageAllowed};
const shell=await load('src/app/components/manufacturer/ManufacturerSettingsShell.tsx',{react:React,'react-router':{Link:({to,children,...p})=>React.createElement('a',{href:to,...p},children),useLocation:()=>({pathname,hash:''}),useNavigate:()=>()=>{},useBlocker:()=>({state:'unblocked'})},'lucide-react':Icons,'../../contexts/FactoryAccessContext':access,'../ui/dialog':dialogs});
const markup=()=>renderToStaticMarkup(React.createElement(shell.ManufacturerSettingsShell,null,React.createElement('p',null,'Settings content')));
assert.ok(shell.isManufacturerSettingsPath('/manufacturer/settings/identity'));
assert.equal(shell.isManufacturerSettingsPath('/manufacturer/orders'),false);
permissions=['settings','inventory','calendar','verification','portfolio','team','analytics','view_financial'];
pathname='/manufacturer/settings/setup';
const settingsNav=markup();
assert.doesNotMatch(settingsNav,/Operations|msh-subnav|msh-setup-link/);
for(const page of ['settings/identity','settings/setup','settings/payouts','settings/notifications','settings/preferences']) {
  assert.ok(settingsNav.includes('href="/manufacturer/'+page+'"'),page);
}
assert.equal(settingsNav.match(/aria-current="page"/g)?.length,1);
// Team and Materials have their own rows in the main menu.
assert.doesNotMatch(settingsNav,/manufacturer\/team|settings\/materials/);
for(const page of ['settings/products','settings/logistics','settings/production-timeline','capacity','settings/shipping','materials','settings/profile','portfolio','verification']) {
  assert.ok(!settingsNav.includes('href="/manufacturer/'+page+'"'),page);
  assert.equal(factoryPageAllowed('/manufacturer/'+page,permissions),false,page);
}
permissions=['inventory'];pathname='/manufacturer/settings/preferences';
assert.doesNotMatch(markup(),/settings\/setup|settings\/identity|manufacturer\/materials|manufacturer\/team/);
assert.match(markup(),/settings\/preferences/);
permissions=['settings'];
let state=0,overrides={},changes=[],calls=[],response;const hooks={...React,useEffect(){},useRef:v=>({current:v}),useState:initial=>{const key=state++;return[key in overrides?overrides[key]:typeof initial==='function'?initial():initial,value=>changes.push([key,value])];}};
const view=await load('src/app/components/manufacturer/FactorySettingsSection.tsx',{react:hooks,'react-router':{Link:({to,children})=>React.createElement('a',{href:to},children)},'../../contexts/FactoryAccessContext':access,'../../lib/supabaseClient':{getSupabase:()=>({rpc:async(...args)=>{calls.push(args);return response;}})},'../../data/manufacturerOnboardingTypes':{ALL_MANUFACTURER_TYPES:['Cut-and-sew factory']},'../../lib/manufacturerFeatures':{},'lucide-react':Icons,'./ManufacturerSettingsShell':{useSettingsDirty(){}},'../ui/dialog':dialogs});
const flatten=n=>!n||typeof n!=='object'?[]:[n,...React.Children.toArray(n.props?.children).flatMap(flatten)];const tree=section=>{state=0;return view.FactorySettingsSection({section});};
let html=renderToStaticMarkup(tree('identity'));assert.match(html,/Loading/);assert.doesNotMatch(html,/ms-identity-factoryName/);overrides={2:'Database unavailable'};html=renderToStaticMarkup(tree('identity'));assert.match(html,/role="alert"/);assert.match(html,/Database unavailable/);assert.doesNotMatch(html,/ms-identity-factoryName/);
const saved={revision:3,data:{dispatchOrigin:'London',dispatchInstructions:'Original'}},draft={...saved.data,dispatchInstructions:'Updated'};overrides={0:saved,1:draft};response={data:{revision:4,data:draft}};changes=[];calls=[];let ui=tree('shipping');const form=ui.props;form.onSubmit({preventDefault(){}});form.onSubmit({preventDefault(){}});await new Promise(setImmediate);assert.equal(calls.length,1);assert.deepEqual(calls[0],['factory_settings_section',{p_section:'shipping',p_expected:3,p_data:draft}]);assert.ok(changes.some(([i,value])=>i===0&&value.revision===4));assert.ok(changes.some(([i,value])=>i===4&&value==='Changes saved.'));
response={error:{message:'Settings changed. Reload this section before saving.'}};changes=[];calls=[];ui=tree('shipping');ui.props.onSubmit({preventDefault(){}});await new Promise(setImmediate);assert.ok(changes.some(([i,value])=>i===2&&value.includes('Settings changed')));assert.ok(!changes.some(([i])=>i===0||i===1),'Error must preserve the draft and saved baseline');
overrides={0:{revision:0,data:{moq:1}},1:{moq:2}};calls=[];changes=[];ui=tree('capacity');ui.props.onSubmit({preventDefault(){}});assert.equal(calls.length,0);assert.ok(changes.some(([i,value])=>i===6&&value===true),'Matching changes require confirmation');
overrides={0:{revision:0,data:{}},1:{}};html=renderToStaticMarkup(tree('availability'));assert.match(html,/<option value="" selected="">Unknown/);assert.doesNotMatch(html,/value="100"/);console.log('PASS Settings UI: one permission-filtered navigation, legacy profile links, no Statistics in Settings, honest loading/errors, no placeholder records, revision-based saves, duplicate submission lock, draft retention on conflict, matching confirmation and unknown capacity.');
