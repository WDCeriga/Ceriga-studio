import assert from 'node:assert/strict';
import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {surfaceRuntime} from './surface-test-runtime.mjs';
const {api}=await surfaceRuntime(`export * from './src/app/data/garmentLabels';export * from './src/app/data/labelCapabilities';export * from './src/app/lib/surfaceMigration';export * from './src/app/lib/surfaceDocumentEditing';export {LabelArtwork} from './src/app/components/builder/LabelArtwork';export * from './src/app/lib/shapeGeometry';`);
let count=0;
for(const category of ['neck','care','tag','hand']){
 let source=api.createGarmentLabel(category);let value=api.readLabelSurface(source);const native={id:'native-word',type:'text',content:'STUDIO',x:source.widthMm/2,y:source.heightMm/2,width:source.widthMm*.55,height:source.heightMm*.15,rotation:0,color:'#D51F30',fontFamily:'Arial',fontSize:3,side:'front',autoWidth:false,autoHeight:false,textScaleY:100};
 source=api.saveLabelSurface(source,{...value,document:api.editSurfaceDocument(value,[...value.document.elements,native])});
 for(const shape of ['oval','circle','rectangle','square','rounded','horizontal','vertical','custom','oval']){
  const previous=api.readLabelSurface(source),before=previous.document.elements.find(e=>e.id===native.id);const changed=api.applyLabelShape(source,shape);const current=api.readLabelSurface(changed),word=current.document.elements.find(e=>e.id===native.id);assert(word&&word.content==='STUDIO');assert(Math.abs(word.width/word.height-before.width/before.height)<1e-8,'Shape changes must preserve glyph aspect ratio');assert.equal(word.textScaleY,100);assert.equal(current.surface.width,changed.widthMm);assert.equal(current.surface.height,changed.heightMm);
  const fabric=current.document.elements.filter(e=>e.svgPrecision?.parents.some(p=>'data-label-fabric' in p.attrs)&&!e.svgPrecision.parents.some(p=>'opacity' in p.attrs)&&!e.svgPrecision.node.attrs.fill?.startsWith('url('));assert(fabric.every(e=>current.document.elements.indexOf(e)<current.document.elements.indexOf(word)),'Fabric must stay below text');
  if(shape==='oval'||shape==='circle')assert(fabric.some(e=>e.svgPrecision.node.tag==='ellipse'),'Curved labels need ellipse substrate');
  const svg=renderToStaticMarkup(createElement('svg',{xmlns:'http://www.w3.org/2000/svg'},createElement(api.LabelArtwork,{label:changed})));assert(svg.includes('STUDIO'));if(shape==='oval')assert(svg.includes('ellipse'),'Saved preview must show the new oval without explicit reconciliation');assert(!svg.includes('scale(1 3.4)'),'Preview must not stretch saved artwork');
  source=JSON.parse(JSON.stringify(api.saveLabelSurface(changed,current)));count++;
 }
 const restored=api.readLabelSurface({...source,shape:'rectangle',widthMm:value.surface.width,heightMm:value.surface.height,customOutline:undefined}),restoredWord=restored.document.elements.find(e=>e.id===native.id);assert(Math.abs(restoredWord.width-native.width)<1e-8,'Switching back must restore original artwork size');assert(Math.abs(restoredWord.fontSize-native.fontSize)<1e-8);const moved=api.editSurfaceDocument(restored,restored.document.elements.map(e=>e.id===native.id?{...e,x:e.x+1}:e));assert(!moved.elements.find(e=>e.id===native.id).surfaceResizeAnchor,'Manual edits reset auto-fit intent');
}
console.log('PASS '+count+' category/shape transitions: current outline, visible text above substrate, fixed aspect ratio, stable IDs and saved round trips.');

for(const fold of ['end','centre','loop','mitre','manhattan']){const label={...api.createGarmentLabel('neck'),fold};const svg=renderToStaticMarkup(createElement('svg',null,createElement(api.LabelArtwork,{label})));assert(svg.includes('data-label-fold-finish="'+fold+'"'),fold+' must have a visible finished fold');}console.log('PASS all five sewn fold finishes render.');
