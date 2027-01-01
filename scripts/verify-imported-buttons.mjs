/** Buttons the AI drew down a front must open it, and the drawing must stay untouched until one is pressed. */
import assert from 'node:assert/strict';
import {surfaceRuntime} from './surface-test-runtime.mjs';
globalThis.window??={innerWidth:1280};
const {api}=await surfaceRuntime(`export {importedOpenings,isSewnZip} from './src/app/data/importedOpenings';export {drawnButtons,withDrawnButtons,isRowAsDrawn,replacedButtons,withoutDrawnButtons} from './src/app/data/importedButtons';export {buttonStops,toggleButton,setButtonCount} from './src/app/data/buttonRow';export {constructOpenings} from './src/app/data/garmentOpenings';`);
const box=(x0,y0,x1,y1)=>`M${x0},${y0}L${x1},${y0}L${x1},${y1}L${x0},${y1}Z`;
const region=(id,label,semanticType,path)=>({id,label,semanticType,view:'front',builderCategory:'custom-details',path,confidence:.9,editableIndependently:true});
const ys=[700,980,1260,1540],button=(y,i,x=1024,label=`Front button ${i+1}`)=>region(`button-${x}-${i}`,label,'button',box(x-15,y-15,x+15,y+15));
const regions=[region('left','Left jacket front','body',box(530,330,985,1670)),region('right','Right jacket front with closure overlap','body',box(981,330,1508,1670)),region('waist','Waistband','waistband',box(590,1672,1440,1800)),region('collar-l','Left collar','collar',box(778,200,940,500)),region('collar-r','Right collar','collar',box(1108,200,1270,500))];
const garment=(hardware,extra=[])=>({parts:[],manifest:{frontView:{constructionRegions:{version:1,status:'reviewed',regions:[...regions,...extra],hardware,closures:[],seams:[]}}}});
const still={isIdentity:true,a:1,b:0,c:0,d:1,e:0,f:0};
const cloth=api.importedOpenings(regions.map((r,i)=>({matrix:still,layer:{id:r.id,displayName:r.label,category:r.semanticType,zIndex:i,kind:'solid',svgRaw:`<svg viewBox="0 0 2048 2048"><path d="${r.path}"/></svg>`,fabricRegion:{}}})),'front');
const bounds={minX:530,maxX:1508,minY:200,maxY:1800,...cloth};
assert(bounds.tshirtFront&&Math.abs(bounds.necklineY-330)<10,'an open collar still says where the front starts');

const jacket=garment(ys.map((y,i)=>button(y,i)),[region('cuff','Left cuff button','button',box(300,1700,330,1730))]);
const found=api.drawnButtons(jacket);
assert.deepEqual(found.stops,ys);assert.equal(found.x,1024);assert.equal(found.over,'right');
assert(!found.parts.includes('cuff'),'a cuff button is not part of the front');
const details=api.withDrawnButtons(jacket,[],bounds,()=>'#AA8844');
assert.equal(details.length,1);
const row=details[0];
assert.equal(row.opening.attachment,'full-front');assert.equal(row.fill,'#AA8844');
assert.deepEqual(api.buttonStops(row).map(y=>Math.round(y+row.opening.start.y)),ys,'every button sits where it was drawn');
assert(api.isRowAsDrawn(row)&&!api.isSewnZip(row),'the drawing is untouched until a button is pressed');
assert.equal(api.replacedButtons(details,'front').size,0);
assert.equal(api.withDrawnButtons(jacket,details,bounds,()=>undefined),details,'nothing is added twice');

const undone={...row,buttonRow:{...row.buttonRow,undone:api.toggleButton([],0)}};
assert(!api.isRowAsDrawn(undone)&&api.isSewnZip(undone),'pressing one cuts the cloth');
assert.equal(api.replacedButtons([undone],'front').size,4);
assert(api.constructOpenings([undone],bounds).removed.length,'the front opens');
assert(api.withoutDrawnButtons('<svg viewBox="0 0 2048 2048"><path d="M0 0"/></svg>',jacket,api.replacedButtons([undone],'front')).includes('<mask'),'the drawn buttons leave the line work');
assert(api.isRowAsDrawn({...undone,buttonRow:{...undone.buttonRow,undone:[]}}),'doing it up again brings the drawing back');
const fewer=api.setButtonCount(row,3);assert.equal(api.buttonStops(fewer).length,3);
assert.equal(api.withDrawnButtons(jacket,[{...row,hidden:true}],bounds,()=>undefined).length,1,'a removed row stays removed');

const half=garment([button(380,0),button(450,1),button(520,2)],[region('placket','Front placket','placket',box(995,330,1053,580))]);
const henley=api.withDrawnButtons(half,[],bounds,()=>undefined)[0];
assert.equal(henley.opening.attachment,'neckline');assert.equal(Math.round(henley.opening.end.y),580);assert.equal(henley.opening.width,58);

assert.equal(api.drawnButtons(garment([...ys.map((y,i)=>button(y,i,960)),...ys.map((y,i)=>button(y,i,1090))])),undefined,'a double-breasted front stays as drawn');
assert.equal(api.drawnButtons(garment([button(700,0)])),undefined,'one button is not a row');
assert.equal(api.withDrawnButtons(garment([button(700,0)]),details,bounds,()=>undefined).length,0,'a new drawing drops the old row');
console.log('PASS drawn buttons: measured, untouched until pressed, open the front, and go back.');
