import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';

const path = 'src/app/pages/manufacturer/ManufacturerFulfilment.tsx';
const { code } = await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs' });
const module = { exports: {} };
let loadingOnly=false,staleQuery=false,stateIndex=0;
const imports = {
  '../../components/manufacturer/ManufacturerLoading': { ManufacturerLoading: () => React.createElement('section', {role:'status',className:'manufacturer-loading'}, 'Loading') },
  react: { ...React, useEffect: () => {}, useState: initial => {
    const slot=stateIndex++;
    return React.useState(slot===0?(loadingOnly?null:{total:0,counts:null,orders:[]}):slot===1?(loadingOnly?'':staleQuery?'old-query':JSON.stringify([null,null,'','active',0])):initial===true?!loadingOnly?false:true:initial);
  } },
  'react-router': { useParams: () => ({}), useSearchParams: () => [new URLSearchParams()] },
  'lucide-react': await import('lucide-react'),
  '../../contexts/FactoryAccessContext': { useFactoryAccess: () => ({ ready: true }) },
};
new Function('React', 'require', 'module', 'exports', code)(
  React, ((original)=>specifier=>{if(/\/i18n\/i18n$/.test(specifier)){let actual;try{actual=original(specifier)}catch{}if(!actual)return localeMocks['../../i18n/i18n'];for(const [key,value]of Object.entries(localeMocks['../../i18n/i18n']))if(!(key in actual))actual[key]=value;return actual}return original(specifier)})(id => imports[id] ?? {}), module, module.exports,
);
const html = renderToStaticMarkup(React.createElement(module.exports.ManufacturerFulfilment));
assert.match(html, /Production<span>0<\/span>/);
assert.match(html, /No orders in this view/);
console.log('PASS: a factory with no paid orders sees zero counts and the empty state.');

loadingOnly=true;stateIndex=0;const pending=renderToStaticMarkup(React.createElement(module.exports.ManufacturerFulfilment));
assert.doesNotMatch(pending,/ful-skeleton-row|class="fh-loading"|No orders in this view|Loading saved fulfilment/);assert.match(pending,/ful-tabs/);assert.match(pending,/ful-search/);
assert.match(pending,/manufacturer-loading/);console.log('PASS initial loading uses the manufacturer loading state alongside normal tabs, without a premature empty state.');

loadingOnly=false;staleQuery=true;stateIndex=0;const stale=renderToStaticMarkup(React.createElement(module.exports.ManufacturerFulfilment));assert.doesNotMatch(stale,/No orders in this view|Production<span>0/);console.log('PASS old-query results are hidden synchronously before effects run.');
