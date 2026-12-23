import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import * as Icons from 'lucide-react';

// Route error screen: stale lazy page files (dev rebuilds, new deploys) reload once; other errors show a recoverable screen.
let routeError = null;
const imports = { ...localeMocks, '../i18n/i18n': localeMocks['../../i18n/i18n'], react: React, 'react-router': { useRouteError: () => routeError, isRouteErrorResponse: e => !!e && typeof e.status === 'number' && 'statusText' in e } };
const recovery={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await readFile('src/app/components/RecoveryScreen.tsx','utf8'),'recovery.tsx',{format:'cjs',target:'es2022',jsx:'transform'})).code)(React,n=>n==='lucide-react'?Icons:imports[n],recovery,recovery.exports);imports['./RecoveryScreen']=recovery.exports;
const path = 'src/app/components/RouteError.tsx', m = { exports: {} };
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs', target: 'es2022',jsx:'transform' })).code)(React, n => n in imports ? imports[n] : (() => { throw Error('Unexpected import ' + n); })(), m, m.exports);
const { isChunkLoadError, shouldReloadForChunk, reloadCurrentPage, RouteError } = m.exports;

for (const message of ['Failed to fetch dynamically imported module: http://localhost:5173/src/app/pages/superadmin/SuperAdminOrderDetail.tsx', 'error loading dynamically imported module', 'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css', 'Loading chunk 42 failed.'])
  assert.equal(isChunkLoadError(new TypeError(message)), true, message);
assert.equal(isChunkLoadError(new Error('Cannot read properties of undefined')), false);
assert.equal(isChunkLoadError(null), false);

const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
assert.equal(shouldReloadForChunk('/superadmin/orders/1', 1000, storage), true, 'first failure reloads');
assert.equal(shouldReloadForChunk('/superadmin/orders/1', 5000, storage), false, 'no reload loop within 30 seconds');
assert.equal(shouldReloadForChunk('/superadmin/orders/2', 6000, storage), true, 'another page may reload');
assert.equal(shouldReloadForChunk('/superadmin/orders/1', 50000, storage), true, 'later failures may retry');
assert.equal(shouldReloadForChunk('/x', 1, { getItem: () => '{bad json', setItem() {} }), false, 'corrupt storage never loops');
assert.equal(shouldReloadForChunk('/x', 1, null), false);

let replaced='';globalThis.window={location:{href:'https://example.invalid/builder/hd-001?projectId=local-1&section=artwork#canvas',replace:url=>replaced=url}};reloadCurrentPage();const fresh=new URL(replaced);assert.equal(fresh.searchParams.get('projectId'),'local-1');assert.equal(fresh.hash,'#canvas');assert(fresh.searchParams.has('_ceriga_refresh'));delete globalThis.window;
routeError = new Error('Order view crashed'); let html = renderToStaticMarkup(React.createElement(RouteError));
assert.match(html, /role="alert"/); assert.match(html, /Order view crashed/);assert.match(html,/ceriga-recovery/);assert.doesNotMatch(html,/bg-\[#09090B\]|Your work is saved on our servers/); assert.match(html, /<button type="button"/); assert.doesNotMatch(html, /Hey developer/);
routeError = { status: 404, statusText: 'Not Found', data: null }; html = renderToStaticMarkup(React.createElement(RouteError)); assert.match(html, /404 Not Found/);

const routes = await readFile('src/app/routes.tsx', 'utf8');
assert.match(routes, /createBrowserRouter\((behindSignIn\()?withRouteErrors\((withLoader\()?\[/); assert.match(routes, /errorElement: <RouteError \/>/);
console.log('PASS route errors: stale page files reload once without loops, other errors show a recoverable screen on every route.');
