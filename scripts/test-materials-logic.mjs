import assert from 'node:assert/strict';
import {build} from 'esbuild';
// Materials: which stock each order uses, what it is short of, what was learned from cutting, and reading stock sheets and invoices.
await build({entryPoints:['src/app/lib/materialsImport.ts'],outfile:'.tmp-audit-tests/materialsLogic.mjs',bundle:true,format:'esm',platform:'node',loader:{'.json':'json'},define:{'import.meta.env':'{}'},logLevel:'error'});
const lib=await import('../.tmp-audit-tests/materialsLogic.mjs?'+Date.now());
const {draftsFromRows,draftsFromText,csvRows,readUnit}=lib;
const x=await build({stdin:{contents:"export * from './src/app/lib/materials.ts';",resolveDir:process.cwd(),loader:'ts'},outfile:'.tmp-audit-tests/materialsPlan.mjs',bundle:true,format:'esm',platform:'node',loader:{'.json':'json'},define:{'import.meta.env':'{}'},logLevel:'error'});
const m=await import('../.tmp-audit-tests/materialsPlan.mjs?'+Date.now());

const material=(id,more={})=>({id,name:'Brushed fleece',kind:'fabric',colour:'Black',hex:'#111111',gsm:380,unit:'metres',quantity:200,reorderAt:0,supplierId:null,supplier:'',certificate:'',location:'',notes:'',cost:6.4,costCurrency:'EUR',lots:[],estimates:[{garment:'Hoodie',perUnit:1.2,waste:10}],...more});
const order=(key,more={})=>({id:key,key,name:key,garment:'Hoodie',state:'confirmed',cuttable:true,holds:true,cut:false,at:'2026-12-01',dueOn:null,units:100,weighted:100,fabric:{name:'Brushed fleece',gsm:380,colour:'Black',hex:null},lines:[],...more});
const stock=(more={})=>({factoryId:'f',today:'2026-12-21',timezone:'UTC',costs:true,currency:'EUR',garments:['Hoodie'],tracking:true,since:null,stocktakeAt:null,askedAt:null,suppliers:[],materials:[],orders:[],supplies:[],logs:[],...more});
const supply=(id,more={})=>({id,number:1,source:'supplier',supplierId:null,supplier:'Mill',materialId:'fleece',name:'',quantity:100,orderId:null,forOrder:false,orderName:null,orderedOn:'2026-12-10',on:'2026-12-28',firstOn:'2026-12-28',confirmed:true,received:0,receivedOn:null,revision:0,...more});
const log=(at,more={})=>({orderId:null,name:null,garment:'Hoodie',pieces:100,weighted:100,at,photos:[],usage:[{materialId:'fleece',name:'Fleece',kind:'fabric',unit:'metres',lot:'',estimate:132,used:140,waste:{marker:10,faults:4},cost:6,currency:'EUR'}],...more});

// Numbers in the forms people type them.
assert.equal(m.readNumber('1.234,5'),1234.5);assert.equal(m.readNumber('1,234.5'),1234.5);assert.equal(m.readNumber('12,5'),12.5);assert.equal(m.readNumber('1,200'),1200);assert.equal(m.readNumber('-4'),null);assert.equal(m.readNumber(''),null);

// The tech pack's fabric is found in stock by name, weight and colour.
const fleece=material('fleece'),navy=material('navy',{colour:'Navy',hex:'#1B2A4A'}),light=material('light',{gsm:280});
assert.equal(m.matchFabric([navy,light,fleece],{name:'brushed fleece',gsm:380,colour:'black',hex:null})?.id,'fleece');
assert.equal(m.matchFabric([navy],{name:'Brushed fleece',gsm:380,colour:'Black',hex:null}),null,'A different colour is not the same fabric');
assert.equal(m.matchFabric([light],{name:'Brushed fleece',gsm:380,colour:'',hex:null}),null,'A different weight is not the same fabric');
assert.equal(m.matchFabric([fleece],{name:'',gsm:null,colour:'',hex:null}),null);

// Fabric per piece: the order's own figure, else the typed estimate plus waste, until three logged orders teach the real average.
let s=stock({materials:[fleece]});
assert.deepEqual(m.perPiece(s,fleece,'Hoodie',1.5),{value:1.5,from:'order'});
assert.equal(m.perPiece(s,fleece,'Hoodie').from,'estimate');assert.equal(m.round(m.perPiece(s,fleece,'Hoodie').value),1.32);
assert.equal(m.perPiece(s,fleece,'T-shirt'),null,'No estimate and no history: unknown, never guessed');
s=stock({materials:[fleece],logs:[log('2026-12-01'),log('2026-11-20')]});assert.equal(m.perPiece(s,fleece,'Hoodie').from,'estimate','Two orders are not enough to replace the estimate');
s=stock({materials:[fleece],logs:[log('2026-12-01'),log('2026-11-20'),log('2026-11-10')]});assert.deepEqual(m.perPiece(s,fleece,'Hoodie'),{value:1.4,from:'average'});
assert.equal(m.averageUse(s,fleece,'Hoodie').waste,10,'14 of 140 metres wasted');

// Planning: confirmed orders hold stock first come first served; quotes only see what is left.
s=stock({materials:[fleece],orders:[order('a'),order('b'),order('q',{state:'quote',holds:false})]});
let plan=m.planStock(s),need=key=>plan.needs.find(item=>item.order.key===key);
assert.equal(need('a').needed,132);assert.equal(need('a').status,'reserved');assert.equal(need('a').auto,true,'The tech pack fabric joins by itself');
assert.equal(need('b').available,68);assert.equal(need('b').status,'short');assert.equal(need('b').missing,64);
assert.equal(need('q').status,'short','A quote sees only what is left');assert.equal(plan.holdings.get('fleece').reserved,264,'Quotes never reserve');
assert.deepEqual(plan.short.map(item=>item.key),['b']);assert.equal(plan.holdings.get('fleece').status,'short');
// A supplier order on the way covers the gap.
s=stock({materials:[fleece],orders:[order('a'),order('b')],supplies:[supply('s1')]});plan=m.planStock(s);need=key=>plan.needs.find(item=>item.order.key===key);
assert.equal(need('b').status,'onOrder');assert.equal(need('b').arrives.id,'s1');assert.deepEqual(plan.short,[]);
// Ignored and removed lines.
s=stock({materials:[fleece],orders:[order('a',{lines:[{materialId:'fleece',used:false,perUnit:null,lotId:null,ignored:false}]})]});assert.equal(m.planStock(s).needs.length,0,'Taken off the order: nothing needed');
s=stock({materials:[fleece],orders:[order('a'),order('b',{lines:[{materialId:'fleece',used:true,perUnit:null,lotId:null,ignored:true}]})]});assert.deepEqual(m.planStock(s).short,[],'An ignored shortage no longer counts');
// Dye lots: one order is cut from one lot.
const lotted=material('fleece',{lots:[{id:'l1',lot:'A',rolls:2,quantity:100,on:'2026-11-01'},{id:'l2',lot:'B',rolls:2,quantity:100,on:'2026-12-01'}]});
plan=m.planStock(stock({materials:[lotted],orders:[order('a')]}));assert.equal(plan.needs[0].split,true,'132 m fits in no single 100 m lot');
plan=m.planStock(stock({materials:[lotted],orders:[order('a',{units:50,weighted:50})]}));assert.equal(plan.needs[0].lot.id,'l1');assert.equal(plan.needs[0].split,false);
// Trims count pieces, fabric counts size-weighted pieces.
assert.equal(m.piecesFor('fabric',{units:100,weighted:102.5}),102.5);assert.equal(m.piecesFor('trim',{units:100,weighted:102.5}),100);
// Missing fabric and the "start with what my orders need" list.
s=stock({materials:[navy],orders:[order('a'),order('b'),order('c',{cut:true})]});assert.equal(m.wantedFabrics(s).length,1);assert.equal(m.wantedFabrics(s)[0].orders.length,2,'Cut orders are left out');
assert.ok(m.missingFabric(s,s.orders[0]));

// Deliveries.
assert.equal(m.supplyStatus(supply('s'),'2026-12-21'),'confirmed');assert.equal(m.supplyStatus(supply('s',{on:'2027-01-04'}),'2026-12-21'),'delayed');assert.equal(m.supplyStatus(supply('s',{confirmed:false}),'2026-12-21'),'waiting');
assert.equal(m.supplyStatus(supply('s',{receivedOn:'2026-12-20'}),'2026-12-21'),'received');assert.equal(m.supplyRef({number:7}),'SO-007');

// Usage and costs: a missing price is never read as zero.
s=stock({materials:[fleece],logs:[log('2026-12-10'),log('2026-12-01',{usage:[{...log('x').usage[0],cost:null}]}),log('2026-08-01')]});
const report=m.usageReport(s,30);
assert.equal(report.orders,2);assert.equal(report.uncosted,1);assert.deepEqual(report.cost,[{currency:'EUR',total:840}]);assert.equal(report.perUnit.value,8.4);assert.equal(report.waste,10);
assert.equal(m.round(report.versus,1),6.1);assert.deepEqual(report.reasons.map(item=>item.reason),['marker','faults']);
assert.equal(m.logCost(log('x',{usage:[{...log('x').usage[0],currency:'GBP'},{...log('x').usage[0]}]})),null,'Mixed currencies give no total');
assert.deepEqual(m.stockValue(stock({materials:[fleece,material('n',{cost:null})]})),[{currency:'EUR',total:1280}]);
assert.equal(m.runsOut(stock({materials:[fleece]}),fleece),null,'No cutting yet: no run-out date');
assert.ok(m.runsOut(stock({materials:[fleece],logs:[log('2026-12-10')]}),fleece));

// For Ceriga: could this factory start an order now?
assert.equal(m.fabricReady(stock({materials:[fleece]}),{garment:'Hoodie',fabric:order('a').fabric,units:100,weighted:100}),true);
assert.equal(m.fabricReady(stock({materials:[fleece]}),{garment:'Hoodie',fabric:order('a').fabric,units:500,weighted:500}),false);
assert.equal(m.fabricReady(stock({materials:[navy]}),{garment:'Hoodie',fabric:order('a').fabric,units:100,weighted:100}),null);
assert.equal(m.readyFabrics(stock({materials:[fleece]}),m.planStock(stock({materials:[fleece]})))[0].pieces,151);

// Reading stock sheets in several languages, and invoices as text.
let rows=draftsFromRows(csvRows('Stock report\nMaterial,Colour,GSM,Qty (m),Price,Supplier,Dye lot\n"Brushed fleece 380gsm",Black,380,"1,200",€6.40,Tessimax,24-118\nYKK zip 60cm,Olive,,400 pcs,0.35,YKK,\nTotal,,,1600,,,\n'));
assert.equal(rows.length,2,'The title row and the total are left out');
assert.deepEqual([rows[0].name,rows[0].colour,rows[0].gsm,rows[0].quantity,rows[0].unit,rows[0].cost,rows[0].supplier,rows[0].lot,rows[0].kind],['Brushed fleece 380gsm','Black','380','1200','metres','6.4','Tessimax','24-118','fabric']);
assert.deepEqual([rows[1].kind,rows[1].unit,rows[1].quantity],['trim','units','400']);
rows=draftsFromRows(csvRows('Descripción;Color;Cantidad;Unidad;Precio\nFelpa perchada;Negro;85,5;kg;7,10\n'));
assert.deepEqual([rows[0].name,rows[0].colour,rows[0].quantity,rows[0].unit,rows[0].cost],['Felpa perchada','Negro','85.5','kg','7.1']);
assert.deepEqual(draftsFromRows([['nothing','useful']]),[],'No header: nothing invented');
rows=draftsFromText('INVOICE 2231\n1. Brushed fleece 380gsm black 320 m 6.40 lot 24-118\nShipping 40.00\nTotal 2048.00\n');
assert.equal(rows.length,1);assert.deepEqual([rows[0].name,rows[0].gsm,rows[0].quantity,rows[0].unit,rows[0].cost,rows[0].lot],['Brushed fleece 380gsm black','380','320','metres','6.4','24-118']);
assert.equal(readUnit('Mtrs'),'metres');assert.equal(readUnit('yds'),'yards');assert.equal(readUnit('adet'),'units');assert.equal(readUnit('boxes'),null);
console.log('PASS materials logic: fabric matching, per-piece learning, first-come reservations, dye lots, deliveries, usage costs, readiness and stock sheet reading');
