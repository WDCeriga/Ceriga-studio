import assert from 'node:assert/strict';
import {build} from 'esbuild';
await build({entryPoints:['src/app/lib/builderStateSnapshot.ts'],outfile:'node_modules/.cache/import-snapshot-test.mjs',bundle:true,format:'esm',platform:'node',logLevel:'silent'});
const {snapshotBuilderState}=await import('../node_modules/.cache/import-snapshot-test.mjs');
const garment=Object.freeze({parts:Object.freeze([{id:'body',svg:'<svg>'+('M0 0L1 1 '.repeat(100000))+'</svg>'}]),sourceImage:'data:image/png;base64,'+'a'.repeat(2_000_000)});
const state={importedGarment:garment,partColors:{body:'#223344'},measurements:{chest:{m:'50'}},studioArtwork:[{id:'logo',x:10}]};
const snapshots=Array.from({length:60},()=>snapshotBuilderState(state));
assert.ok(snapshots.every(s=>s.importedGarment===garment),'unchanged imported geometry must stay shared across undo/version snapshots');
state.partColors.body='#aa1122';state.measurements.chest.m='55';state.studioArtwork[0].x=40;
assert.equal(snapshots[0].partColors.body,'#223344');assert.equal(snapshots[0].measurements.chest.m,'50');assert.equal(snapshots[0].studioArtwork[0].x,10);
const next={...state,importedGarment:{...garment,parts:[{...garment.parts[0],svg:'new shape'}]}};
assert.notEqual(snapshotBuilderState(next).importedGarment,snapshots[0].importedGarment);
assert.equal(snapshots[0].importedGarment.parts[0].svg,garment.parts[0].svg);
console.log('PASS imported-design snapshots: 60 edits share source geometry; colour, artwork, measurements and replacement shapes preserve independent undo states.');

await build({entryPoints:['src/app/data/importedOutline.ts'],outfile:'node_modules/.cache/import-outline-test.mjs',bundle:true,format:'esm',platform:'node',logLevel:'silent'});
const {validImportedOutline}=await import('../node_modules/.cache/import-outline-test.mjs');
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const brute=points=>{for(let i=0;i<points.length;i++)for(let j=i+2;j<points.length;j++){if(i===0&&j===points.length-1)continue;const a=points[i],b=points[(i+1)%points.length],c=points[j],d=points[(j+1)%points.length];if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return false}return true};
let seed=17;const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let n=0;n<200;n++){const outline=Array.from({length:3+n%25},()=>[random(),random()]);assert.equal(validImportedOutline({outline}),brute(outline),'spatial validation must retain crossing rejection');}
const dense=Array.from({length:5000},(_,i)=>[.5+.4*Math.cos(i/5000*Math.PI*2),.5+.4*Math.sin(i/5000*Math.PI*2)]);let visits=0;
const outline=new Proxy(dense,{get(target,key){if(/^\d+$/.test(String(key)))visits++;return Reflect.get(target,key)}});const part={outline};assert.equal(validImportedOutline(part),true);visits=0;
for(let i=0;i<100;i++)assert.equal(validImportedOutline(part),true);assert.equal(visits,0,'colour edits must reuse validation of unchanged outlines');
assert.equal(validImportedOutline({...part,transform:{x:1,y:0,scale:1,rotation:0}}),false,'transform constraints must still be checked after caching');
assert.equal(validImportedOutline({outline:[[0,0],[1,1],[0,1],[1,0]]}),false);
console.log('PASS imported outlines: 200 crossing comparisons; a 5,000-point trace validates once and is reused for 100 edits.');
