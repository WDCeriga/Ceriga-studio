import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {DOMMatrix,DOMPoint} from '@napi-rs/canvas';
import {surfaceRuntime} from './surface-test-runtime.mjs';
globalThis.window={innerWidth:1280};globalThis.DOMMatrix=DOMMatrix;globalThis.DOMPoint=DOMPoint;
const {api}=await surfaceRuntime(`export {GarmentDetailsPanel} from './src/app/components/builder/GarmentDetails';export {createGarmentDetail,GARMENT_DETAIL_OPTIONS} from './src/app/data/garmentDetails';export {constructOpenings,validateOpening} from './src/app/data/garmentOpenings';export * from './src/app/data/buttonRow';export {buttonRowRows} from './src/app/lib/techPack/spec';`);
const originalError=console.error;console.error=(message,...args)=>{if(typeof message==='string'&&message.startsWith('Warning: useLayoutEffect does nothing on the server'))return;originalError(message,...args)};

const box=(x0,y0,x1,y1)=>[[[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]]]];
const garment=(extra={})=>({minX:600,minY:300,maxX:1448,maxY:1800,necklineY:420,tshirtFront:true,openingGeometry:{fabric:box(600,420,1448,1800),panels:[{id:'base',role:'body',polygons:box(600,420,1448,1800)}]},...extra});
const tee=garment(),hood=garment({tshirtFront:false,hoodZipY:420}),polo=garment({polo:true,openingGeometry:{...tee.openingGeometry,poloOpeningY:420}});
const area=polygons=>polygons.reduce((sum,polygon)=>sum+polygon.reduce((part,ring,index)=>{let a=0;for(let i=1;i<ring.length;i++)a+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];return part+(index?-1:1)*Math.abs(a/2)},0),0);
const open=(row,undone)=>({...row,buttonRow:{...row.buttonRow,undone}});

// Only the front of a T-shirt or hoodie can open.
assert(api.canOpenWithButtons(tee)&&api.canOpenWithButtons(hood)&&api.canOpenWithButtons(polo),'tops open');
assert(!api.canOpenWithButtons(tee,'back'),'a back does not open');
assert(!api.canOpenWithButtons(garment({tshirtFront:false})),'caps and other products do not open');
assert(!api.canOpenWithButtons(garment({trousers:true})),'trousers do not open');
console.log('PASS buttons only open the front of T-shirts, polos and hoodies.');

for(const [name,bounds] of Object.entries({tee,hood,polo}))for(const length of ['henley','full']){
 const row=api.createButtonRow([],bounds,length),stops=api.buttonStops(row),label=name+' '+length;
 assert.equal(row.opening.closure,'buttons',label);assert.equal(api.isFullRow(row),length==='full',label);
 assert.notEqual(api.validateOpening(row,bounds).status,'Invalid',label+' is a valid opening');
 assert(stops.length===(length==='full'?7:3)&&stops.every((y,i)=>y>0&&y<api.rowLength(row)&&(!i||y>stops[i-1])),label+' buttons run down the placket in order');
 const cut=undone=>area(api.constructOpenings([open(row,undone)],bounds).removed);
 const all=stops.map((_,i)=>i),shut=cut([]),top=cut([0]),wide=cut(all);
 assert(shut<top&&top<wide,`${label} opens further as more buttons are undone (${shut.toFixed()} ${top.toFixed()} ${wide.toFixed()})`);
 const one=api.buttonGape(open(row,[1]));
 assert(one(stops[0])<.01&&one(stops[2])<.01&&one(stops[1])>1,label+' stays shut at its fastened buttons');
 for(const placket of api.PLACKETS)for(const undone of [[],[0],all]){
  const art=api.drawButtonRow({...open(row,undone),buttonRow:{...row.buttonRow,undone,placket:placket.value}},bounds,'#1F2A44');
  assert(!/NaN|undefined|Infinity/.test(art.art+art.outline),`${label} ${placket.value} draws cleanly`);assert.equal(art.spots.length,stops.length);
 }
 assert.deepEqual(api.toggleButton(api.toggleButton([],1),1),[],'a second press does the button back up');
}
console.log('PASS henleys and full fronts open button by button, in every placket.');

// The collar stays whole: its placket never spreads past the collar points.
const poloRow=api.createButtonRow([],polo,'full'),inside=api.buttonGape(open(poloRow,api.buttonStops(poloRow).map((_,i)=>i)))(0)-poloRow.opening.width/2;
assert(poloRow.buttonRow.collar&&inside<=70.01,'polo neck opens only as far as its collar points');
console.log('PASS a polo collar stays whole while its placket is open.');

// The first button starts right under the neck edge and can be moved, without crowding the rest.
for(const length of ['henley','full']){
 const base=api.createButtonRow([],tee,length),starts=api.firstButtonRange(base),lower=api.setFirstButton(base,starts.max),gap=stops=>stops[1]-stops[0];
 assert(api.buttonStops(base)[0]<base.opening.width*.6,length+' starts just under the neck edge');
 assert(Math.abs(api.buttonStops(lower)[0]-starts.max)<.01&&gap(api.buttonStops(lower))>=base.opening.width*.849,length+' keeps room between buttons');
 assert.equal(api.buttonStops(lower).at(-1),api.buttonStops(base).at(-1),length+' keeps its last button in place');
 assert(Math.abs(api.buttonStops(api.setFirstButton(lower,-999))[0]-starts.min)<.01,length+' never climbs past the neck edge');
}
// Openings without buttons: a loose placket and a plain split.
for(const [name,bounds] of Object.entries({tee,hood,polo}))for(const kind of ['placket','split']){
 const loose=api.createButtonRow([],bounds,kind),label=name+' '+kind;
 assert.equal(api.openingKind(loose),kind,label);assert.deepEqual(loose.buttonRow.undone,[0],label+' starts open');assert.notEqual(api.validateOpening(loose,bounds).status,'Invalid',label);
 const cut=undone=>area(api.constructOpenings([open(loose,undone)],bounds).removed);assert(cut([])<cut([0]),label+' closes again');
 for(const undone of [[],[0]]){const art=api.drawButtonRow(open(loose,undone),bounds,'#1F2A44');assert(!/NaN|undefined|Infinity|data-button-face/.test(art.art+art.outline),label+' draws no buttons');}
 assert(!api.buttonRowRows(loose,52).some(line=>line.label==='Buttons'),label+' orders no buttons');
 const back=api.createButtonRow([],bounds,'henley',loose);assert.equal(api.openingKind(back),'henley');assert.equal(back.buttonRow.placket,'classic');assert.equal(api.buttonStops(back).length,3,label+' can become a henley');
}
{const henley=api.createButtonRow([],tee,'henley');assert.equal(api.openingKind(api.setButtonCount({...henley,buttonRow:{...henley.buttonRow,placket:'hidden'}},0)),'placket','taking every button off leaves an open placket');}
// The placket starts under the neckband.
{const banded=garment({openingGeometry:{...tee.openingGeometry,panels:[...tee.openingGeometry.panels,{id:'neck',role:'neck',polygons:box(850,380,1198,456)}]}}),row=api.createButtonRow([],banded,'henley');
 assert(!row.buttonRow.band||api.buttonStops(row)[0]>row.buttonRow.band,'the first button sits below the neckband');}
console.log('PASS open plackets and split necks open, close and need no buttons.');
console.log('PASS the first button starts high and moves up and down.');
// Drawn and uploaded garments open like Ceriga's own.
{const drawn={...garment({tshirtFront:true}),imported:true,hemY:tee.maxY};assert(api.canOpenWithButtons(drawn),'an uploaded top opens with buttons');
 for(const kind of ['henley','full','placket','split'])assert.notEqual(api.validateOpening(api.createButtonRow([],drawn,kind),drawn).status,'Invalid','uploaded '+kind);
 assert(!api.canOpenWithButtons({...drawn,tshirtFront:undefined}),'an uploaded cap does not');}
console.log('PASS uploaded garments open with buttons too.');
// What Ceriga AI may ask for.
{const zip={...api.createButtonRow([],tee,'full'),id:'zip',type:'zip',buttonRow:undefined},patch={...zip,id:'patch',type:'patch',opening:undefined},ask=(details,request)=>api.editFrontOpening(details,tee,request,'#1F2A44');
 let made=ask([zip,patch],{opening:'henley',buttons:4,placket:'piped',state:'top',button_colour:'#112233'}),now=made.details.find(item=>item.id===made.id);
 assert.deepEqual(made.details.map(item=>item.id),['patch',made.id],'the new opening replaces the front zip and nothing else');
 assert(now.buttonRow.count===4&&now.buttonRow.piping&&now.fill==='#112233'&&now.buttonRow.undone.length===1,'every setting is applied');
 made=ask(made.details,{state:'open'});assert(made.id===now.id&&made.details.at(-1).buttonRow.undone.length===4&&made.details.at(-1).buttonRow.placket==='piped','a change keeps the rest');
 const told=api.describeFrontOpening(made.details.at(-1));assert(told.opening==='henley'&&told.state==='open'&&told.buttons===4,'the AI can read it back');
 made=ask(made.details,{opening:'split'});assert.equal(api.describeFrontOpening(made.details.at(-1)).opening,'split');
 for(const [bad,why] of [[{placket:'ribbed'},'a split has no placket'],[{opening:'henley',button:'nope'},'unknown button'],[{button_colour:'red'},'loose colour']])assert.throws(()=>ask(made.details,bad),undefined,why);
 assert.deepEqual(ask(made.details,{opening:'none'}).details.map(item=>item.id),['patch'],'it can be taken off');
 assert.throws(()=>ask([patch],{opening:'none'}));assert.throws(()=>ask([],{state:'open'}));
 assert.throws(()=>api.editFrontOpening([],garment({trousers:true}),{opening:'henley'},'#000000'),/Only the front/);}
console.log('PASS Ceriga AI can add, change, read and remove a front opening.');
const row=api.createButtonRow([],tee,'henley'),spec=api.buttonRowSpec(row,.06);
assert(spec.count===3&&/cm$/.test(spec.length)&&/mm \(\d+L\)$/.test(spec.button)&&spec.over==='Wearer’s left over right','the factory gets real sizes');
const lines=api.buttonRowRows({...row,buttonRow:{...row.buttonRow,placket:'piped',piping:'#F2EEE3'}},52);if(process.argv.includes('--show'))console.log(lines);
assert.deepEqual(lines.map(line=>line.label),['Placket','Piping','Buttons','Fastening']);assert(lines.every(line=>!/undefined|NaN/.test(line.value))&&/3 buttons per garment · about \d+ mm/.test(lines[2].value),'the tech pack says how to make it');
const saved=JSON.parse(JSON.stringify(open(row,[0,2])));assert.deepEqual(saved.buttonRow.undone,[0,2],'open buttons are saved with the design');
const html=renderToStaticMarkup(React.createElement(api.GarmentDetailsPanel,{details:[row],selectedId:row.id,onSelect(){},onChange(){},color:'#5C7FB6',view:'front',bounds:tee}));
assert(html.includes('aria-label="Placket style"')&&html.includes('aria-label="Open or close the buttons"'),'the panel shows placket choices');
assert.equal((html.match(/aria-label="Detail name"/g)||[]).length,1,'one name field');
console.log('PASS button sizes reach the factory and the panel offers every placket.');
console.error=originalError;
