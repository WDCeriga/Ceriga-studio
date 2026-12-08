import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {surfaceRuntime} from './surface-test-runtime.mjs';
globalThis.window={innerWidth:1280};
const {api}=await surfaceRuntime(`export {GarmentDetailsPanel} from './src/app/components/builder/GarmentDetails';export {createGarmentDetail,GARMENT_DETAIL_OPTIONS,detailPlacement,setDetailTransform,detailGesture} from './src/app/data/garmentDetails';`);
const originalError=console.error;console.error=(message,...args)=>{if(typeof message==='string'&&message.startsWith('Warning: useLayoutEffect does nothing on the server'))return;originalError(message,...args)};
for(const variant of api.GARMENT_DETAIL_OPTIONS.zip){
 const zip=api.createGarmentDetail('zip',[],'#5C7FB6',variant.id);
 const html=renderToStaticMarkup(React.createElement(api.GarmentDetailsPanel,{details:[zip],selectedId:zip.id,onSelect(){},onChange(){},color:'#5C7FB6',view:'front'}));
 assert(html.includes('aria-label="Detail name"'),variant.id+' renders zip name control');
 assert(!html.includes('aria-label="Patch name"'),variant.id+' does not render a stray patch field');
}

console.log(`PASS all ${api.GARMENT_DETAIL_OPTIONS.zip.length} selected zip variants render without undefined detail references.`);

for(const type of ['pocket','zip','button','patch']){
 const detail={...api.createGarmentDetail(type,[],'#5C7FB6'),name:'Custom '+type};
 const html=renderToStaticMarkup(React.createElement(api.GarmentDetailsPanel,{details:[detail],selectedId:detail.id,onSelect(){},onChange(){},color:'#5C7FB6',view:'front'}));
 assert.equal((html.match(/aria-label="Detail name"/g)||[]).length,1,type+' has one name editor');
 assert(html.includes('value="Custom '+type+'"'),type+' displays its saved custom name');
}
console.log('PASS pockets, zips, buttons and patches each expose one shared rename field.');

console.error=originalError;

// Free zipper trims can reach the hood and sleeves; ordinary pockets retain body bounds.
const bounds={minX:600,minY:700,maxX:1450,maxY:1780};
const zip=api.createGarmentDetail('zip',[],'#171717','zip-01');
for(const target of [{x:.5,y:-.3},{x:1.15,y:.4},{x:-.15,y:.4}]){
 const moved=api.setDetailTransform(zip,bounds,target),placed=api.detailPlacement(moved,bounds);
 assert(Math.abs(placed.x-target.x)<.001,'zip x stays on requested hood/sleeve position');
 assert(Math.abs(placed.y-target.y)<.001,'zip y stays on requested hood/sleeve position');
}
const dragged=api.detailGesture(zip,bounds,[],0,-450,undefined,0).detail;
// Numerical placement and pointer movement both use the same native transform.
assert(api.detailPlacement(dragged,bounds).y<0,'pointer drag reaches above the body onto the hood');
const pocket=api.createGarmentDetail('pocket',[],'#171717');
assert(api.detailPlacement(api.setDetailTransform(pocket,bounds,{y:-.3}),bounds).y>=0,'pocket remains on body');
console.log('PASS zipper hood/sleeve reach and unchanged pocket bounds.');
