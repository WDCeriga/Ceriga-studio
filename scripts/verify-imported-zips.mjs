/** A zip on an uploaded or generated garment must cut the cloth, part the hood and show the inside, like a Builder zip. */
import assert from 'node:assert/strict';
import {surfaceRuntime} from './surface-test-runtime.mjs';
globalThis.window??={innerWidth:1280};
const {api}=await surfaceRuntime(`export {importedOpenings,hoodParting,hoodBack} from './src/app/data/importedOpenings';`);
const still={isIdentity:true,a:1,b:0,c:0,d:1,e:0,f:0};
const part=(id,name,category,zIndex,d,extra={})=>({matrix:still,layer:{id,displayName:name,category,zIndex,kind:'solid',svgRaw:`<svg viewBox="0 0 2048 2048"><path d="${d}"/></svg>`,fabricRegion:{},...extra}});
const body=part('front-body','Front body','body',3,'M700,700L1300,700L1300,1700L700,1700Z');
const inside=(polygons,x,y)=>polygons.some(([outer,...holes])=>{const hit=ring=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const[a,b]=ring[i],[p,q]=ring[j];if((b>y)!==(q>y)&&x<(p-a)*(y-b)/(q-b)+a)c=!c}return c};return hit(outer)&&!holes.some(hit)});
const mouth={left:{x:960,y:700},right:{x:1040,y:700}};

// A hood folded shut below its opening: cloth crosses the middle down to the seam.
const lining=[part('inner-left','Left inner hood centre panel','hood',1,'M850,350L998,350L998,620L850,620Z'),part('inner-right','Right inner hood centre panel','hood',1,'M1002,350L1150,350L1150,620L1002,620Z')];
const folded=api.importedOpenings([body,...lining,part('hood','Outer hood','hood',2,'M750,200L1250,200L1250,700L750,700ZM850,350L850,600L1150,600L1150,350Z')],'front');
assert.equal(Math.round(folded.hoodZipY),700,'the zip starts at the hood seam');
const cut=api.hoodParting(mouth,folded.openingGeometry,folded.hoodLining);
assert(cut,'a folded hood parts');
for(const y of [640,670,695])assert(inside(cut.cut,1000,y),'no cloth is left across the middle at '+y);
assert(!inside(cut.cut,800,650)&&!inside(cut.cut,1200,650),'the sides of the hood stay');
assert.equal(folded.hoodSeams?.length,1,'the seam between the lining halves runs on to the neck');
assert(['inner-left','inner-right'].includes(folded.hoodInsideId),'the hood shows its own lining');

// A hood drawn open to the seam: no cloth at all on the middle line.
const open=api.importedOpenings([body,part('back','Inside of garment','hood',0,'M800,300L1200,300L1000,696Z'),part('left','Left hood panel','hood',1,'M750,200L800,300L996,696L996,700L750,700Z'),part('right','Right hood panel','hood',2,'M1250,200L1200,300L1004,696L1004,700L1250,700Z')],'front');
assert(Math.abs(open.hoodZipY-700)<4,'an open hood still knows its seam');
const wide=api.hoodParting(mouth,open.openingGeometry,open.hoodLining);
assert(wide&&inside(wide.cut,975,694)&&inside(wide.cut,1025,694),'an open hood widens to both tapes');
assert(api.hoodBack(open,wide.cut).shape.length,'the back of the neck is drawn behind it');

// The inside drawn on behind a closed front is not a hole in it.
const behind=api.importedOpenings([part('lining','Inside of garment','body',0,'M700,600L1300,600L1300,1200L700,1200Z'),body],'front');
assert(!inside(behind.openingGeometry.aperture??[],1000,900),'cloth over the inside stays cloth');
console.log('PASS zips on uploaded garments: folded and open hoods part to the tapes, lining and seams carry on, covered insides stay covered.');
