import {DOMMatrix,DOMPoint} from '@napi-rs/canvas';
globalThis.DOMMatrix=DOMMatrix;globalThis.DOMPoint=DOMPoint;
import assert from 'node:assert/strict';
import {surfaceRuntime} from './surface-test-runtime.mjs';
const {api}=await surfaceRuntime(`export {zipEdgeFit,moveZipPoint,addZipPoint,removeZipPoint,createOpening,shapeOpening} from './src/app/data/garmentOpenings';export {zipClearance,zipPathPoints,zipShapeOf} from './src/app/lib/zipCurve';`);
// A body with sloping shoulders and a V neck; the neck hole is an aperture over the body.
const body=[[[[400,300],[800,100],[1200,100],[1600,300],[1600,1900],[400,1900],[400,300]]]];
const hole=[[[[850,100],[1150,100],[1000,450],[850,100]]]];
const geometry={version:1,fabric:body,panels:[{id:'base',role:'body',polygons:body}],aperture:hole};
const bounds={minX:100,maxX:1600,minY:100,maxY:1900,necklineY:450,tshirtFront:true,frontNeckCenterX:1000,openingGeometry:geometry};
const zip={id:'zip',type:'zip',variant:'zip-01',fill:'#888888',x:.5,y:.5,scale:1,zipSliderPosition:.5};
const within=(polygons,x,y)=>polygons.some(p=>p.reduce((n,r)=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return n!==yes;},false));
for(const place of ['shoulder','side-seam','hem','neckline','full-front'])for(const shape of ['straight','arc-left','arc-right','s-curve']){
  const detail=api.shapeOpening(api.createOpening(zip,bounds,place),bounds,shape),fit=api.zipEdgeFit(detail,bounds);
  if(shape==='straight'&&['neckline','full-front'].includes(place)){assert.equal(fit,undefined,'Straight centre-front zips keep their own join');continue;}
  assert(fit?.footprint.length,`${place} ${shape} is joined`);
  for(const [x,y] of fit.footprint.flat(2)){
    assert(x>=399&&x<=1601&&y>=99&&y<=1901,`${place} ${shape} stays on the garment`);
    assert(!within(hole,x,y-3)||!within(hole,x,y+3)||!within(hole,x-3,y)||!within(hole,x+3,y),`${place} ${shape} stays out of the neck hole`);
  }
}
console.log('PASS zips join the shoulder, side, hem and neck on every path and never cross the neck hole.');

const long=api.shapeOpening(api.createOpening(zip,bounds,'full-front'),bounds,'custom'),half=long.opening.width*.9;
const clear=d=>api.zipClearance(d.opening,half);
let worst=Infinity;
for(let i=0;i<60;i++){
  const angle=i*2.4,reach=80+i*9,index=1+i%2,from=api.zipPathPoints(long.opening)[index];
  const moved=api.moveZipPoint(long,bounds,index,{x:from.x+Math.cos(angle)*reach,y:from.y+Math.sin(angle)*reach});
  worst=Math.min(worst,clear(moved));
}
assert(worst>=half-1,`A dragged zip never folds (tightest ${worst.toFixed(1)}, needs ${half.toFixed(1)})`);
const added=api.addZipPoint(long,bounds,1);assert.equal(added.opening.curve.length,5);
assert.equal(api.removeZipPoint(added,bounds,2).opening.curve.length,4);
assert.equal(api.zipShapeOf(added.opening),'custom');
const start=api.moveZipPoint(long,bounds,0,{x:700,y:160});
assert(Math.abs(start.opening.start.y-150)<12&&Math.abs(start.opening.start.x-700)<12,'A dragged start catches the shoulder');
assert.deepEqual(start.opening.start,{x:start.opening.curve[0].x,y:start.opening.curve[0].y});
assert.equal(api.moveZipPoint(long,bounds,1,{x:NaN,y:0}),long);
console.log('PASS custom points move, add and remove; the zip never folds and its start stays sewn to an edge.');
