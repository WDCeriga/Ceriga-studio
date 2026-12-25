import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
await mkdir('node_modules/.cache/print-checks',{recursive:true});
const outfile='node_modules/.cache/print-checks/shape-studio.mjs';
await build({stdin:{contents:`export * from './src/app/lib/shapeGeometry';export * from './src/app/lib/studioShapePresets';export {SHAPE_ASSETS,LIBRARY_SHAPES} from './src/app/components/builder/printsStudio/studioAssets';export {LIBRARY_SHAPE_IDS,REPLACED_SHAPES} from './src/app/components/builder/artwork-engine/geometry/shapes/registry';export {pathSegmentPoint} from './src/app/lib/shapePathEditing';`,resolveDir:process.cwd()},outfile,bundle:true,platform:'node',format:'esm',logLevel:'silent'});
const {shapeToEditablePath,studioShapeDefaults,SHAPE_ASSETS,LIBRARY_SHAPES,LIBRARY_SHAPE_IDS,REPLACED_SHAPES,shapePathData,pathSegmentPoint}=await import(pathToFileURL(process.cwd()+'/'+outfile));
for(const asset of SHAPE_ASSETS){const element={content:asset.id,...studioShapeDefaults(asset.id)},original=structuredClone(element),path=shapeToEditablePath(element);assert(path.nodes.length,asset.id);assert(!/NaN|Infinity/.test(shapePathData(path)),asset.id);const visit=p=>{p.nodes.slice(0,p.closed?undefined:-1).forEach((a,i)=>{const b=p.nodes[(i+1)%p.nodes.length];for(let j=0;j<=100;j++){const n=pathSegmentPoint(a,b,j/100);assert(n.x>=-1e-6&&n.x<=100+1e-6&&n.y>=-1e-6&&n.y<=100+1e-6,asset.id+' must fit its selection bounds')}});p.subpaths?.forEach(visit)};visit(path);assert.deepEqual(element,original);assert.deepEqual(shapeToEditablePath(element),path)}
assert.equal(shapeToEditablePath({content:'rect',...studioShapeDefaults('rect')}).nodes.length,4,'Rectangles have four editable corners');
assert.equal(shapeToEditablePath({content:'star',...studioShapeDefaults('star')}).nodes.length,10);
assert.equal(shapeToEditablePath({content:'ring',...studioShapeDefaults('ring')}).subpaths.length,1);
assert.equal(shapeToEditablePath({content:'ellipse'}).nodes[0].x,92,'Existing ellipse geometry stays unchanged');
const oldStar=shapeToEditablePath({content:'star'});assert.deepEqual({x:oldStar.nodes[0].x,y:oldStar.nodes[0].y},{x:50,y:8},'Existing hand-drawn star stays unchanged');
const saved={closed:true,nodes:[{x:2,y:4},{x:80,y:5},{x:70,y:95}]};assert.deepEqual(shapeToEditablePath({content:'star',...studioShapeDefaults('star'),shapePath:saved}),saved,'Saved edited paths are preserved');
console.log(`${SHAPE_ASSETS.length} new shape profiles: finite, deterministic, inside bounds and immutable. Legacy shapes, editable corners and saved paths preserved.`);
const liveCircle = {content:'circle', ...studioShapeDefaults('circle')};
const mode = (ellipseMode, extra={}) => shapeToEditablePath(JSON.parse(JSON.stringify({
  ...liveCircle,
  shapeParameters:{...liveCircle.shapeParameters,ellipseMode,startAngle:0,sweep:90,...extra},
})));
const arc = mode('arc'), pie = mode('pie'), inverted = mode('inverse-pie');
assert.equal(arc.closed,false);
assert.equal(pie.closed,true);
assert.deepEqual(pie.nodes.slice(0,-1),arc.nodes);
assert.deepEqual(pie.nodes.at(-1),{x:50,y:50});
assert.deepEqual(inverted.nodes.at(-1),{x:50,y:50});
assert.ok(Math.abs(inverted.nodes[0].x - arc.nodes.at(-1).x)<1e-8);
assert.ok(Math.abs(inverted.nodes[0].y - arc.nodes.at(-1).y)<1e-8);
assert.equal(mode('crescent').closed,true);
assert.notDeepEqual(mode('crescent',{cutOffset:10}),mode('crescent',{cutOffset:70}));
assert.deepEqual(mode('full'),shapeToEditablePath(liveCircle));
console.log('Live ellipse arc, pie, inverted pie and crescent geometry passed after JSON round-trip.');
// The library: every shape on offer exists, older ones are named but not offered, and each has a better one to use instead.
assert(LIBRARY_SHAPES.every(Boolean)&&LIBRARY_SHAPES.length>=120,'Every offered shape is drawn');
for(const [old,next] of Object.entries(REPLACED_SHAPES)){assert(!LIBRARY_SHAPE_IDS.includes(old),old+' is no longer offered');assert(LIBRARY_SHAPE_IDS.includes(next),next+' replaces '+old);assert(shapeToEditablePath({content:old,...studioShapeDefaults(old)}).nodes.length,'Saved designs still draw '+old);}
// Cut-outs run the other way round, so they stay open under either fill rule.
const area=nodes=>nodes.reduce((sum,a,i)=>{const b=nodes[(i+1)%nodes.length];return sum+a.x*b.y-b.x*a.y},0);
for(const id of ['map-pin','warning-sign','peace','globe','skull','button-round']){const path=shapeToEditablePath({content:id,...studioShapeDefaults(id)});assert(path.subpaths.some(part=>Math.sign(area(part.nodes))!==Math.sign(area(path.nodes))),id+' keeps its cut-outs');}
console.log(LIBRARY_SHAPES.length+' library shapes on offer; older shapes kept for saved designs; cut-outs stay open.');
