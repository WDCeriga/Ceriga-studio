import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
await mkdir('node_modules/.cache/ai-eval',{recursive:true});
const out='node_modules/.cache/ai-eval/reflow.cjs';
await build({stdin:{contents:`export * from './src/app/lib/garmentEditReflow';export {artworkBounds} from './src/app/lib/artworkGeometry';`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:out,loader:{'.css':'empty'}});
const a=createRequire(import.meta.url)(resolve(out));
const before={base:{x:200,y:100,width:400,height:500},sleeveLeft:{x:70,y:140,width:130,height:400}},after={base:{x:240,y:100,width:320,height:300},sleeveLeft:{x:100,y:140,width:140,height:260}};
const text={id:'logo',type:'text',content:'BRAND',x:400,y:550,width:300,height:70,rotation:20,opacity:100,side:'front'};
const pocket={id:'pocket',type:'shape',content:'rect',x:400,y:430,width:180,height:110,rotation:0,opacity:100,side:'front'};
const source=[text,pocket,{...text,id:'back',side:'back'},{...text,id:'repeat',type:'pattern',pattern:'plaid'}];
const adapted=a.reflowArtwork(source,'front',before,after);
assert.deepEqual(adapted.map(e=>e.id),source.map(e=>e.id));
for(const e of adapted.slice(0,2)){const r=a.artworkBounds(e);assert(r.x>=after.base.x-.01&&r.x+r.width<=after.base.x+after.base.width+.01);assert(r.y>=after.base.y-.01&&r.y+r.height<=after.base.y+after.base.height+.01);}
assert.equal(adapted[2],source[2]);assert.equal(adapted[3],source[3]);
const seam={id:'side',parentSurfaceId:'base',view:'front',fit:'regular',construction:'standard',finish:'piping',threadColour:'#B5C58E',seamColour:'#B5C58E',anchors:[{id:'a',x:200,y:250,outgoing:{x:260,y:300}},{id:'b',x:300,y:600,incoming:{x:330,y:500}}]};
const ring=[{x:240,y:100},{x:560,y:100},{x:560,y:400},{x:240,y:400}];
const changed=a.reflowPanelSeams([seam],'front','regular','boxy',before,after,{base:[ring]})[0];
assert.equal(changed.fit,'boxy');assert.equal(changed.finish,'piping');assert.equal(changed.threadColour,'#B5C58E');assert.equal(changed.anchors[0].x,240);assert.equal(changed.anchors[1].y,400);assert(changed.anchors[0].outgoing);
assert.equal(a.remapFitAssignments({'front:regular:panel-id':'#abc'},'front','regular','boxy')['front:boxy:panel-id'],'#abc');
const details=a.reflowDetails([{id:'zip',view:'front',type:'zip',x:.5,y:.4,opening:{start:{x:300,y:200},end:{x:400,y:450},width:15}}],'front',before,after);
assert(details[0].opening.end.y<=400);assert.equal(details[0].id,'zip');
const base={fit:'regular',torsoCrop:0,tshirtHemStyles:{editing:{regions:{bodyHem:{construction:'rib'}}}}};
assert.notEqual(a.garmentLayoutKey(base),a.garmentLayoutKey({...base,torsoCrop:25}));
assert.equal(a.garmentLayoutKey(base),a.garmentLayoutKey({...base,tshirtHemStyles:{editing:{regions:{bodyHem:{construction:'rib',edgeWear:[{at:.4}]}}}}}));
console.log('PASS crop/fit keeps artwork in bounds, preserves object IDs and back/repeats, moves panel curves/zip endpoints, keeps piping and panel colours.');
const loops=[
 {id:'left',role:'outer',surfaceId:'base',fit:'regular',view:'front',points:[{x:0,y:0},{x:40,y:0},{x:40,y:100},{x:0,y:100}]},
 {id:'right',role:'outer',surfaceId:'base',fit:'regular',view:'front',points:[{x:60,y:0},{x:100,y:0},{x:100,y:100},{x:60,y:100}]}
];
const newRings=[loops[1].points.map(p=>({x:p.x+10,y:p.y})),loops[0].points.map(p=>({x:p.x+10,y:p.y}))];
const split=a.reflowPanelBoundaries(loops,'front','regular','boxy',{base:{x:0,y:0,width:100,height:100}},{base:{x:10,y:0,width:100,height:100}},{base:newRings},{base:['outer','outer']});
assert.equal(split[0].points[0].x,10);assert.equal(split[1].points[0].x,70);
console.log('PASS separate fabric components keep separate boundaries through a fit change.');
// A traced outline carries tiny stray loops. They must not take the outline of the piece, or its panels cancel out.
const box=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],speck={role:'outer',surfaceId:'base',view:'front',fit:'regular',points:box(50,50,1,1)},whole={...speck,points:box(0,0,100,100)};
const wide=a.reflowPanelBoundaries([speck,whole],'front','regular','regular',{base:{x:0,y:0,width:100,height:100}},{base:{x:-10,y:0,width:120,height:100}},{base:[box(-10,0,120,100)]},{base:['outer']});
assert.equal(wide[1].points[1].x,110,'the piece takes its new outline');assert(wide[0].points[1].x-wide[0].points[0].x<2,'the speck stays a speck');
console.log('PASS a stray speck never takes the outline of the piece.');
const wrapped={...text,id:'sleeve-print',fontSize:40,garmentAnchorPart:'sleeveLeft',garmentAllowEdgeWrap:true,x:180,y:300,width:220,height:50};
const moved=a.reflowArtwork([wrapped],'front',before,after,()=>false)[0];
assert.equal(moved.id,wrapped.id);assert.equal(moved.garmentAnchorPart,'sleeveLeft');assert(moved.width>after.sleeveLeft.width,'intentional wrap is not shrunk to fit a rectangular sleeve frame');assert(Math.abs(moved.fontSize-40*.65)<.001,'actual glyph size follows the fitted artwork');
console.log('PASS intentional sleeve wrap and editable glyph size survive fit changes.');
