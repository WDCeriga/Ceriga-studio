import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {localeMocks} from './support/localeMocks.mjs';

const load=async(path,imports={})=>{
  const module={exports:{}};
  const source=await transformWithEsbuild(await readFile('src/app/'+path,'utf8'),path,{format:'cjs',jsx:'transform'});
  new Function('React','module','exports','require',source.code)(React,module,module.exports,key=>{
    if(key in imports)return imports[key];
    if(key in localeMocks)return localeMocks[key];
    throw Error('Unexpected dependency '+key);
  });
  return module.exports;
};
const {unitHint}=await load('lib/specificationUnits.ts');
assert.equal(unitHint(2.54,'cm','in','en'),' · ≈1 in');
assert.equal(unitHint('1','in','cm','en'),' · ≈2.54 cm');
assert.equal(unitHint(236,'gsm','oz','en'),' · ≈6.96 oz/yd²');
for(const raw of ['','9 ± 1','20cm',null,undefined])assert.equal(unitHint(raw,'cm','in'),'');
assert.equal(unitHint(1,'mm','cm'),'');
let states=[],cursor=0,refs=[],index=0,effects=[],calls=[],fail=false,dirty=false;
const hooks={...React,useState(initial){
  const n=cursor++;
  if(!(n in states))states[n]=initial;
  return [states[n],value=>states[n]=typeof value==='function'?value(states[n]):value];
},useRef(initial){return refs[index++]??={current:initial};},useEffect(effect){effects.push(effect);}};
const controls=await load('components/manufacturer/SettingsControls.tsx',{
  react:hooks,'../../contexts/FactoryAccessContext':{useFactoryAccess:()=>({access:{factoryId:'a'}})},
  './ManufacturerSettingsShell':{useSettingsDirty:(_,changed)=>dirty=changed},
  '../../lib/supabaseClient':{getSupabase:()=>({rpc:async(name,args)=>{
    assert.equal(name,'factory_settings_hub');
    calls.push(args);
    return fail?{error:{message:'Database unavailable'}}:{data:{data:args.p_data??{length:'cm'},revision:args.p_data?5:4}};
  }})},
});
const render=()=>{
  cursor=index=0;effects=[];
  return controls.PreferencesForm({section:'units',defaults:{weight:'gsm'},children:(values,set)=>React.createElement(controls.Choice,{
    choices:[['cm','cm'],['in','in']],title:'Measurements',value:values.length,select:v=>set('length',v)
  })});
};
const text=()=>renderToStaticMarkup(render());
assert.match(text(),/Loading/);
await Promise.all(effects.map(fn=>fn()));
await new Promise(setImmediate);
assert.equal(calls[0].p_factory,'a');
assert.equal(calls[0].p_data,null);
assert.match(text(),/aria-pressed="true">cm/);
render().props.children[0].props.children.props.select('in');
assert.match(text(),/aria-pressed="true">in/);
assert.ok(dirty);
const submit=()=>render().props.onSubmit({preventDefault(){}});
fail=true;submit();submit();await new Promise(setImmediate);
assert.equal(calls.length,2);
assert.match(text(),/Database unavailable/);
assert.ok(dirty);
fail=false;submit();await new Promise(setImmediate);
assert.deepEqual(calls.at(-1),{p_factory:'a',p_section:'units',p_data:{weight:'gsm',length:'in'},p_expected:4});
assert.match(text(),/All changes saved/);
assert.equal(dirty,false);
console.log('PASS settings controls, saved values, failed and duplicate writes, unit conversions');
