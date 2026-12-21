import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import { matchRoutes, Navigate } from 'react-router';

// Check that static redirects outrank the generic settings/:section? route.
const file = 'src/app/routes.tsx';
const {code} = await transformWithEsbuild(await readFile(file,'utf8'),file,{
  format:'cjs',jsx:'transform',define:{'import.meta.env.DEV':'false'},
});
const stub = () => null;
const router = {
  Navigate,
  createBrowserRouter: routes => ({routes,state:{location:{pathname:'/'}},subscribe:stub}),
};
const m={exports:{}};
new Function('React','require','module','exports','document',code)(
  React,name=>name==='react-router'?router:new Proxy({},{get:()=>stub}),m,m.exports,
  {documentElement:{toggleAttribute:stub}}
);
const match = path => matchRoutes(m.exports.router.routes,'/manufacturer/'+path).at(-1).route;
for(const path of ['portfolio','verification','settings/profile?view=certifications','settings/profile',
  'materials','capacity','settings/products','settings/logistics','settings/production-timeline','settings/shipping']) {
  const {element,lazy} = match(path);
  assert.equal(element?.type,Navigate,path);
  assert.equal(element.props.to,path==='capacity'?'/manufacturer/schedule?view=capacity':path==='materials'?'/manufacturer/settings/materials':'/manufacturer/settings',path);
  assert.equal(element.props.replace,true,path);
  assert.equal(lazy,undefined,path);
}
for(const path of ['settings','settings/identity','settings/setup','settings/preferences','team','onboarding']) {
  assert.equal(typeof match(path).lazy,'function',path);
}
console.log('PASS retired Operations bookmarks redirect and current settings routes remain available');
