import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';

async function load(path, imports) {
  const m = {exports:{}};
  const source = await fs.readFile(path,'utf8');
  const {code} = await transformWithEsbuild(source,path,{format:'cjs',jsx:'transform',target:'es2022'});
  new Function('React','require','module','exports',code)(React, name=>imports[name] ?? {},m,m.exports);
  return m.exports;
}
const {factoryPageAllowed} = await load('src/app/contexts/FactoryAccessContext.tsx',{react:React});
let section, hash='', permissions=['settings','portfolio'];
const panel = label => () => React.createElement('p',null,label);
const {ManufacturerSettings} = await load('src/app/pages/manufacturer/ManufacturerSettings.tsx',{
  ...localeMocks,
  'react-router': {
    useLocation:()=>({hash}), useParams:()=>({section}),
    Navigate:({to,replace})=>React.createElement('a',{href:to,'data-replace':replace},to),
  },
  '../../contexts/FactoryAccessContext': {factoryPageAllowed,useFactoryAccess:()=>({access:{factoryId:'factory',permissions}})},
  '../../components/manufacturer/FactorySettingsSection': {FactorySettingsSection:({section})=>React.createElement('p',null,'Factory '+section)},
  '../../components/manufacturer/MatchingSettings': {MatchingSettings:panel('Setup overview')},
  '../../components/manufacturer/WorkspacePreferences': {
    AccountSettings:panel('Account preferences'),AlertSettings:panel('Alerts'),BillingSettings:panel('Billing')
  },
});
const render=()=>renderToStaticMarkup(React.createElement(ManufacturerSettings));
assert.match(render(),/Factory identity/);
for (const removed of ['products','logistics','shipping','production-timeline','profile']) {
  section=removed;
  assert.match(render(),/href="\/manufacturer\/settings\/identity" data-replace="true"/);
  section=undefined;
  hash='#'+removed;
  assert.match(render(),/href="\/manufacturer\/settings\/identity"/);
  hash='';
}
section='setup';
assert.match(render(),/Setup overview/);
permissions=['calendar','inventory','portfolio','verification'];
for (section of [undefined,'setup','identity','profile','payouts']) {
  assert.match(render(),/href="\/manufacturer\/settings\/preferences"/);
}
section='notifications';
assert.match(render(),/Alerts/);
for (section of ['security','preferences']) assert.match(render(),/Account preferences/);
section='payouts';
permissions=['analytics','view_financial'];
assert.match(render(),/Billing/);
console.log('PASS settings sections, retired paths, hash bookmarks and limited staff access');
