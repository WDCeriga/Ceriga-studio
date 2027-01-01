/** A flap the AI drew with one snap or button must undo, do up again, and take another fastener. */
import assert from 'node:assert/strict';
import {surfaceRuntime} from './surface-test-runtime.mjs';
globalThis.window??={innerWidth:1280};
const {api}=await surfaceRuntime(`export {drawnFlaps,workingFlaps,toggleFlap,styleFlap,flapFastener} from './src/app/data/importedFlaps';`);
const box=(x0,y0,x1,y1)=>`M${x0},${y0}L${x1},${y0}L${x1},${y1}L${x0},${y1}Z`;
const region=(id,label,semanticType,path)=>({id,label,semanticType,view:'front',builderCategory:'custom-details',path,confidence:.9,editableIndependently:true});
const snap=(x,y,label='Snap')=>region(`snap-${x}`,label,'decoration',box(x-15,y-15,x+15,y+15));
const garment=(hardware,flap='hood')=>({parts:[],manifest:{frontView:{constructionRegions:{version:1,status:'reviewed',regions:[
  region('under','Hood under front','hood',box(600,400,896,520)),region('over','Overlapping front',flap,box(900,400,1400,640)),region('yoke','Chest yoke','body',box(600,524,896,900)),region('front','Front body','body',box(900,644,1400,1600))],hardware,closures:[],seams:[]}}}});

const hoodie=garment([snap(940,480)]),flaps=api.drawnFlaps(hoodie,'front');
assert.equal(flaps.length,1);
const [flap]=flaps;
assert.equal(flap.part,'over');assert(!flap.button,'a snap is read as a snap');
assert(flap.turnedAt.x>flap.at.x+40,'the loose end folds back over the piece it belongs to');
assert([...flap.under.keys()].every(id=>['under','yoke','front',''].includes(id))&&flap.under.size>1,'the pieces beside it carry on underneath');
assert.equal(api.drawnFlaps(hoodie,'front'),flaps,'measured once');

const path=box(900,400,1400,640),shut=api.workingFlaps(hoodie,'front');
assert(shut.hidden.has(flap.id)&&!shut.isOpen('over'));assert.equal(shut.panel('under',box(600,400,896,520)),box(600,400,896,520),'done up, other pieces are untouched');
const undone=api.toggleFlap(hoodie,flap.id),open=api.workingFlaps(undone,'front');
assert(open.isOpen('over'));assert.notEqual(open.panel('over',path),path);assert.notEqual(open.panel('under',box(600,400,896,520)),box(600,400,896,520));
assert(open.lines('<svg viewBox="0 0 2048 2048"><path d="M0 0"/></svg>').includes('<mask'),'the lines under the folded end are left out');
assert.deepEqual(api.toggleFlap(undone,flap.id).openFlaps,[],'it does up again');

assert.equal(api.flapFastener(hoodie,flap).name,'Snap');
const button=api.styleFlap(hoodie,flap.id,{variant:'button-02',size:1.4});
assert.deepEqual([api.flapFastener(button,flap).name,api.flapFastener(button,flap).size],['Button',1.4]);
assert.equal(api.flapFastener(button,flap,{[flap.id]:'#112233'}).colour,'#112233');
assert.notEqual(api.workingFlaps(button,'front').pieces[0].ink,shut.pieces[0].ink);
assert.equal(api.workingFlaps({...hoodie,removedRegions:['over']},'front'),null,'a removed flap has nothing to undo');
assert(api.drawnFlaps(garment([snap(940,480,'Snap button')]),'front').length===1);

assert.equal(api.drawnFlaps(garment([snap(1150,480)]),'front').length,0,'a snap in the middle of a piece is not a flap');
assert.equal(api.drawnFlaps(garment([]),'front').length,0);assert.equal(api.drawnFlaps(hoodie,'back').length,0);
console.log('PASS drawn flaps: undo, do up again, other fasteners, and nothing else moves.');
