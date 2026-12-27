// Numbers that shape the garment, own measurements, size chart import and what reaches the order.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
const out=resolve('node_modules/.cache/measurements-rework.mjs');
// Real browser DOM classes come from xmldom, as in the other drawing checks.
globalThis.DOMParser=DOMParser;globalThis.XMLSerializer=XMLSerializer;
await build({stdin:{resolveDir:resolve('.'),loader:'ts',contents:`
export * from './src/app/data/measuredShape';
export * from './src/app/data/tshirtMeasurements';
export * from './src/app/lib/customMeasurements';
export * from './src/app/lib/measurementImport';
export * from './src/app/lib/measurementLabels';
export {editMeasurement,regradeForFit} from './src/app/lib/measurementGrading';`},outfile:out,bundle:true,format:'esm',platform:'node',define:{'import.meta.env':'{}'},
 loader:{'.svg':'text','.png':'dataurl','.jpg':'dataurl','.webp':'dataurl'},logLevel:'error',
 banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);import.meta.glob=()=>({});"},
 plugins:[{name:'assets',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}))}}]});
const m=await import(pathToFileURL(out));let checks=0;
const check=(name,run)=>{run();checks++;console.log('PASS '+name)};
const sizes=['xs','s','m','l','xl','xxl'];
const presets=m.tshirtMeasurementPresets({},'regular'),empty={measurements:{}};

check('Every fit gives a number for every size',()=>{for(const fit of['slim','regular','boxy','oversized'])for(const[id,row]of Object.entries(m.tshirtMeasurementPresets({},fit)))for(const size of sizes)assert.ok(Number(row[size])>0,fit+' '+id+' '+size)});
check('An untouched or older design keeps its original drawing',()=>{
 assert.deepEqual(m.measuredShape(empty,presets),m.ORIGINAL_SHAPE);
 assert.deepEqual(m.measuredShape({measurements:{chestWidth:{m:'70'}}},presets),m.ORIGINAL_SHAPE)});
const base=Number(presets.halfLength.m),longer=m.editMeasurement(empty,presets,'halfLength','m',String(base*1.1));
check('A longer body length lengthens the drawing by the same amount',()=>assert.ok(Math.abs(m.measuredShape(longer,presets).length-1.1)<.01));
check('Changing the base size carries the other sizes with it',()=>{for(const size of sizes)assert.ok(Math.abs(Number(longer.measurements.halfLength[size])-Number(presets.halfLength[size])-base*.1)<.11,size)});
check('Changing another size leaves the drawing and the base alone',()=>{const next=m.editMeasurement(empty,presets,'halfLength','xl','90');assert.equal(m.measuredShape(next,presets).length,1);assert.equal(next.measurements.halfLength.m??presets.halfLength.m,presets.halfLength.m)});
check('Extreme numbers never break the drawing',()=>{for(const value of['1','400'])for(const id of m.SHAPING_MEASUREMENTS){const shape=m.measuredShape(m.editMeasurement(empty,presets,id,'m',value),presets);for(const[key,[low,high]]of Object.entries(m.SHAPE_LIMITS))assert.ok(shape[key]>=low-1e-9&&shape[key]<=high+1e-9,id+value+key)}});

check('A hoodie can be longer as well as shorter',()=>{assert.equal(m.measuredCrop({torsoCrop:-12},{}),-12);assert.ok(m.measuredCrop(longer,presets)<0)});

check('Changing the sleeve starts its numbers fresh and keeps the rest',()=>{
 const edited=m.editMeasurement(m.editMeasurement(empty,presets,'sleeveLength','m','28'),presets,'chestWidth','m','60'),before={...edited,tshirtAssetSelection:{}},after={...before,tshirtAssetSelection:{hoodieSleeve:'raglan'}};
 const next=m.withoutStaleMeasurements(before,after);assert.equal(next.measurements.sleeveLength,undefined);assert.equal(next.measurements.chestWidth.m,'60');assert.equal(next.measurementGrading.rows.sleeveLength,undefined);
 assert.equal(m.withoutStaleMeasurements(before,before),before)});
const own=m.addCustomMeasurement(longer,{name:'Pocket height',view:'front',line:{x1:.2,y1:.5,x2:.8,y2:.5},cm:'14'}),list=own.state.customMeasurements;
check('An own measurement joins the list under its own name',()=>{const labels=m.measurementLabelsForPresets({...presets,...m.customMeasurementPresets(list)},list);assert.ok(labels.some(l=>l.id===own.id&&l.label.includes('Pocket height')));assert.equal(new Set(labels.map(l=>m.labelLetter(l.label))).size,labels.length)});
check('A new fit never blanks it',()=>{const all={...presets,...m.customMeasurementPresets(list)},edited=m.editMeasurement(own.state,all,own.id,'xl','19'),next=m.regradeForFit(edited,m.tshirtMeasurementPresets({},'slim'));assert.deepEqual(next.measurements[own.id],edited.measurements[own.id])});
check('Removing it leaves nothing behind',()=>{const edited=m.editMeasurement(own.state,{...presets,...m.customMeasurementPresets(list)},own.id,'m','15');assert.ok(!JSON.stringify(m.removeCustomMeasurement(edited,own.id)).includes(own.id))});

const ids=Object.keys(presets),names=Object.fromEntries(m.measurementLabelsForPresets(presets).map(l=>[l.id,m.labelName(l.label)]));
const read=text=>m.readSizeChart(m.splitTable(text),ids,names,presets);
const chart=read('Size chart (cm)\nMeasurement\tS\tM\tL\tTol\nChest width\t51\t54\t57\t1\nBody length\t68\t71\t74\t1\nPocket height\t13\t14\t15\t');
check('A pasted chart is read and matched',()=>{assert.equal(chart.unit,'cm');assert.deepEqual(chart.sizes,['s','m','l']);assert.deepEqual(chart.rows.map(r=>r.match),['chestWidth','halfLength',undefined])});
const applied=m.applySizeChart(empty,presets,chart.rows.map(row=>({row,target:row.match??'new'})),'cm');
check('Applying it sets the values, fills missing sizes and shapes the garment',()=>{assert.equal(applied.measurements.chestWidth.m,'54');for(const size of sizes)assert.ok(Number(applied.measurements.chestWidth[size])>0);assert.ok(Number(applied.measurements.chestWidth.xl)>57&&Number(applied.measurements.chestWidth.xs)<51);assert.ok(m.measuredShape(applied,presets).width>1);assert.equal(applied.customMeasurements[0].name,'Pocket height');assert.equal(applied.measurements[applied.customMeasurements[0].id].l,'15');assert.equal(applied.measurementTolerances.chestWidth.default,'1')});
check('A base-size edit after an import keeps the chart’s own steps',()=>{const next=m.editMeasurement(applied,presets,'chestWidth','m','55');assert.equal(next.measurements.chestWidth.l,'58')});
check('Inches and commas are understood',()=>{const inch=read('Measurement (in),S,M,L\nChest width,20,21 1/2,23');assert.equal(inch.unit,'in');assert.ok(Math.abs(Number(m.chartValueCm(inch.rows[0],'m','in'))-54.61)<.1)});
check('A chart with sizes down the side is read too',()=>{const side=read('Size\tChest width\tBody length\nS\t51\t68\nM\t54\t71\nL\t57\t74');assert.deepEqual(side.rows.map(r=>[r.match,r.values.m]),[['chestWidth',54],['halfLength',71]])});
check('Trouser legs are stored the full way round, whichever way the chart gives them',()=>{
 const legs={knee:Object.fromEntries(sizes.map(s=>[s,'51'])),legOpening:Object.fromEntries(sizes.map(s=>[s,'52']))},table=text=>m.readSizeChart(m.splitTable(text),Object.keys(legs),{},legs).rows;
 assert.equal(m.chartValueCm(table('POM (cm)\tS\tM\nKnee\t24\t25')[0],'m','cm'),'50');
 assert.equal(m.chartValueCm(table('POM (cm)\tS\tM\nLeg opening\t50\t52')[0],'m','cm'),'52')});
check('Text with no sizes gives no rows',()=>assert.equal(read('hello\nthere').rows.length,0));
console.log(checks+' checks passed');
