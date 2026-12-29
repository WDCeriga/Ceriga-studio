import assert from 'node:assert/strict';
import {build} from 'esbuild';
await build({entryPoints:['supabase/functions/_shared/schedulePlanner.ts'],outfile:'.tmp-audit-tests/schedulePlanner.mjs',format:'esm',platform:'node'});
const p=await import('../.tmp-audit-tests/schedulePlanner.mjs?'+Date.now());
const rules={method:'lines',shiftHours:8,efficiency:80,bufferDays:3,overtime:2,warnOver:90,pencilQuotes:true,confirmedAt:null,askedAt:null};
const line=(id,more={})=>({id,area:'sewing',name:id,garments:[],machines:10,people:10,shifts:1,lead:'',dailyUnits:null,partnerId:null,...more});
const stages=[{id:'preparation',duration:2,unit:'working_days'},{id:'cutting_sewing',duration:8,unit:'working_days'},{id:'finishing',duration:2,unit:'working_days'}];
const order=(key,more={})=>({...p.virtualOrder({key,garment:'Hoodie',units:300,today:'2026-12-14',state:'active'}),id:key,name:key,stages,releasedOn:'2026-12-14',...more});
const factory=(more={})=>({id:'f',name:'F',city:'',country:'',today:'2026-12-14',monthly:1000,garments:['Hoodie'],workdays:[1,2,3,4,5],timezone:'UTC',revision:1,rules,lines:[line('A')],minutes:[],partners:[],closures:[],events:[],log:[],orders:[],...more});
const stage=(o,key)=>o.stages.find(s=>s.key===key);

// Dates: Monday-based weeks, including days before 1970.
assert.equal(p.weekStart('2026-12-20'),'2026-12-14');assert.equal(p.isoWeekday(p.toDay('2026-12-14')),1);assert.equal(p.isoWeekday(p.toDay('1969-12-28')),7);

// One order on one line: 10 machines × 480 min × 80% = 3840 min a day; 300 hoodies × 22 min = 6600 min = 2 days.
let plan=p.planFactory(factory({orders:[order('one')]})),one=plan.orders[0];
assert.deepEqual(one.stages.map(s=>s.key),['materials','cutting','sewing','finishing','qc','pack']);
assert.deepEqual([stage(one,'materials').start,stage(one,'materials').end],['2026-12-14','2026-12-15']);
assert.deepEqual([stage(one,'sewing').start,stage(one,'sewing').end],['2026-12-18','2026-12-21'],'Two sewing days, Friday and Monday');
const total=plan.load('A','2026-12-14','2027-01-31');assert.equal(Math.round(total.booked),6600,'Every minute is booked once');assert.equal(Math.round(total.units),300);
assert.equal([...Array(40)].reduce((n,_,i)=>n+plan.target('one','sewing',p.addDays('2026-12-14',i)),0),300);
for(const s of one.stages)assert.ok(![6,7].includes(p.isoWeekday(p.toDay(s.end))),s.key+' never ends on a closed day');
for(let i=1;i<one.stages.length;i++)assert.ok(one.stages[i].start>one.stages[i-1].end,'Stages follow each other');

// Two orders never use more than the line has; a second line takes the overflow.
const pair=[order('one',{units:1500}),order('two',{units:1500,releasedOn:'2026-12-15'})];
plan=p.planFactory(factory({orders:pair}));
for(let i=0;i<80;i++){const d=p.addDays('2026-12-14',i),l=plan.load('A',d,d);assert.ok(l.booked<=l.available+1e-6);}
const single=plan.orders[1].finish,wider=p.planFactory(factory({orders:pair,lines:[line('A'),line('B')]}));
assert.ok(wider.orders[1].finish<single);assert.notEqual(wider.orders[0].lineId,wider.orders[1].lineId);
// Lines only get garments they make, unless the order was put there by hand.
assert.equal(p.planFactory(factory({orders:[order('one')],lines:[line('A',{garments:['T-shirts']}),line('B',{garments:['Hoodies']})]})).orders[0].lineId,'B');
assert.equal(p.planFactory(factory({orders:[order('one',{lineId:'A'})],lines:[line('A',{garments:['T-shirts']}),line('B',{garments:['Hoodies']})]})).orders[0].lineId,'A');

// Closures, maintenance and overtime.
const shut=factory({orders:[order('one')],closures:[{id:'c',start:'2026-12-16',end:'2026-12-27',reason:'',revision:1}]});
assert.ok(stage(p.planFactory(shut).orders[0],'cutting').start>='2026-12-28');assert.equal(p.weekLoad(p.planFactory(shut),'A','2026-12-21'),null,'A closed week has no load');
const normal=p.planFactory(factory()).load('A','2026-12-14','2026-12-20').available,event=more=>({id:'e',until:null,title:'x',note:'',orderId:null,lineId:null,halfDay:false,details:{},...more});
assert.equal(p.planFactory(factory({events:[event({kind:'maintenance',on:'2026-12-15',lineId:'A',halfDay:true})]})).load('A','2026-12-14','2026-12-20').available,normal*.9);
assert.equal(Math.round(p.planFactory(factory({events:[event({kind:'overtime',on:'2026-12-19'})]})).load('A','2026-12-14','2026-12-20').available),Math.round(normal*1.2));
// A late delivery holds the order back; other orders are not affected.
assert.equal(stage(p.planFactory(factory({orders:[order('one')],events:[event({kind:'delivery',on:'2026-12-22',orderId:'one'})]})).orders[0],'materials').end,'2026-12-22');

// A started order keeps its history; counted pieces shorten what is left.
const started=order('run',{units:1000,stage:'cutting_sewing',releasedOn:'2026-12-01',stageOn:'2026-12-07',history:[{stage:'preparation',on:'2026-12-01'},{stage:'cutting_sewing',on:'2026-12-07'}],dueOn:'2027-01-01'});
one=p.planFactory(factory({orders:[started]})).orders[0];assert.deepEqual([one.stages[0].key,one.stages[0].done,one.stages[0].end],['materials',true,'2026-12-06']);assert.ok(one.stages.every(s=>s.end>=s.start));
const counted=p.planFactory(factory({orders:[{...started,progress:[{stage:'cutting',on:'2026-12-10',done:1000},{stage:'sewing',on:'2026-12-11',done:900}]}]})).orders[0];assert.ok(counted.finish<one.finish,'Counted pieces bring the finish forward');
assert.equal(one.late,p.daysBetween('2027-01-01',one.finish));

assert.ok(counted.stages.filter(s=>s.key==='cutting').every(s=>s.done));assert.equal(counted.movable.stage,'sewing');
// Sewing already reported today stays on today, even while the rest is still being cut.
const both=p.planFactory(factory({lines:[line('A'),line('C',{area:'cutting',dailyUnits:200})],orders:[{...started,progress:[{stage:'sewing',on:'2026-12-14',done:100}]}]})).orders[0];
assert.equal(both.stages.find(s=>s.key==='sewing').start,'2026-12-14');assert.ok(both.stages.find(s=>s.key==='sewing').end>=both.stages.find(s=>s.key==='cutting').end,'Sewing cannot finish before cutting');
// Work that began last week is planned from last week, not from today.
const midway=p.planFactory(factory({orders:[order('m',{units:300,stage:'cutting_sewing',releasedOn:'2026-12-01',stageOn:'2026-12-07'})]})).orders[0];assert.equal(midway.stages.find(s=>s.key==='cutting').start,'2026-12-07');assert.equal(midway.stages.find(s=>s.key==='sewing').end,'2026-12-14','Still sewing, so not finished before today');
const moved=p.planFactory(factory({orders:[order('one')]}),{changes:{one:{startOn:'2026-12-21'}}}).orders[0];assert.deepEqual(moved.movable,{stage:'cutting',start:'2026-12-21'});assert.equal(moved.stages[0].start,'2026-12-14','Materials are already being prepared');
// Moving earlier works too: the next step may start before the estimate for materials is over, and materials then have to be ready the day before.
const longer=order('up',{stages:[{id:'preparation',duration:5,unit:'working_days'},...stages.slice(1)]}),upFacts=factory({today:'2026-12-15',orders:[longer]}),usual=p.planFactory(upFacts).orders[0],pulled=p.planFactory(upFacts,{changes:{up:{startOn:'2026-12-16'}}}).orders[0];
assert.ok(usual.movable.start>'2026-12-16');assert.deepEqual(pulled.movable,{stage:'cutting',start:'2026-12-16'});assert.equal(stage(pulled,'materials').end,'2026-12-15');assert.ok(pulled.finish<usual.finish,'Starting earlier finishes earlier');
assert.equal(p.planFactory({...upFacts,orders:[{...longer,startOn:'2026-12-16'}]}).orders[0].finish,pulled.finish,'The saved date gives the same plan as the preview');
assert.equal(p.planFactory(upFacts,{changes:{up:{startOn:'2026-12-10'}}}).orders[0].finish,usual.finish,'A start that has passed without the step beginning no longer counts');
assert.equal(p.planFactory({...upFacts,today:'2026-12-19'},{changes:{up:{startOn:'2026-12-20'}}}).orders[0].movable.start,'2026-12-21','A closed day moves on to the next open one');
// Sewing can overlap cutting, but never finishes before it.
const cutting=order('cut',{units:900,stage:'cutting_sewing',releasedOn:'2026-12-10',stageOn:'2026-12-14'}),overlap=p.planFactory(factory({lines:[line('A'),line('C',{area:'cutting',dailyUnits:100})],orders:[cutting]}),{changes:{cut:{startOn:'2026-12-15'}}}).orders[0];
assert.equal(stage(overlap,'sewing').start,'2026-12-15');assert.ok(stage(overlap,'sewing').end>=stage(overlap,'cutting').end);

// Risk and ways out.
const late=factory({orders:[order('big',{units:2500,releasedOn:'2026-12-14',dueOn:'2027-03-30'}),order('hot',{units:900,releasedOn:'2026-12-15',dueOn:'2027-01-05'})]});
plan=p.planFactory(late);const hot=plan.orders.find(o=>o.key==='hot');assert.equal(hot.risk,'late');
const fixes=p.fixesFor(late,plan,'hot');assert.ok(fixes.length,'There is at least one way to win time');for(const fix of fixes){assert.ok(fix.finish<hot.finish);assert.equal(fix.saves,p.daysBetween(fix.finish,hot.finish));}
const move=fixes.find(f=>f.kind==='move');assert.ok(move);assert.ok(p.planFactory(late,{changes:{[move.order]:{startOn:move.startOn}}}).orders.find(o=>o.key==='big').late<=0,'The moved order is still on time');
// A two-week sample is fine with 2 days to spare; a long order keeps the factory's own 3.
for(const [ago,risk] of [[3,null],[60,'tight']]){const plan=dueOn=>p.planFactory(factory({orders:[order('c',{dueOn,releasedOn:p.fromDay(p.toDay(factory({}).today)-ago)})]})).orders[0];const {finish}=plan('2027-12-01');assert.equal(plan(p.fromDay(p.toDay(finish)+2)).risk,risk,finish);}
assert.equal(p.planFactory(factory({orders:[order('b',{problem:'Zips missing',dueOn:'2027-06-01'})]})).orders[0].risk,'blocked');
assert.equal(p.planFactory(factory({orders:[order('b')]})).orders[0].late,null,'Without a due date nothing is called late');
assert.equal(p.planFactory(factory({orders:[order('b',{finishOn:'2027-04-01'})]})).orders[0].finish,'2027-04-01');

// Quotes are pencilled in after real work, never count as booked, and can be switched off.
const quoted=factory({orders:[order('q',{state:'quote',releasedOn:null}),order('one')]});plan=p.planFactory(quoted);assert.equal(plan.orders.find(o=>o.key==='q').tentative,true);assert.equal(Math.round(plan.load('A','2026-12-14','2027-02-28').booked),6600);
assert.equal(p.planFactory({...quoted,rules:{...rules,pencilQuotes:false}}).orders.length,1);

// Monthly units: one shared pool, and "no capacity set" falls back to the factory's own stage lengths.
plan=p.planFactory(factory({rules:{...rules,method:'monthly'},orders:[order('one')]}));assert.equal(plan.resources[0].unit,'pieces');assert.equal(plan.orders[0].estimate,true);assert.ok(Math.abs(plan.load('factory','2026-12-14','2026-12-18').available-1000/(52/12))<1e-6);
assert.ok(p.planFactory(factory({monthly:0,rules:{...rules,method:'monthly'},orders:[order('one')]})).orders[0].finish);
// Decoration: in-house pieces a day, or a partner's calendar days.
const printed=order('one',{decoration:['Screen print','Acid wash']}),deco=p.planFactory(factory({orders:[printed],lines:[line('A'),line('P',{area:'printing',machines:null,people:null,dailyUnits:100})],partners:[{id:'w',name:'W',service:'washes',days:5}]})).orders[0];
assert.ok(p.daysBetween(stage(deco,'printing').start,stage(deco,'printing').end)>=2);assert.equal(stage(deco,'washes').partnerId,'w');assert.ok(p.daysBetween(stage(deco,'washes').start,stage(deco,'washes').end)>=4);
// An impossible order is said to have no finish date instead of a made-up one.
assert.equal(p.planFactory(factory({orders:[order('huge',{units:90000000})]})).orders[0].finish,null);
// Fits check: a new order goes after the work already booked.
const extra=p.virtualOrder({garment:'Hoodie',units:300,today:'2026-12-14',dueOn:'2027-03-01'});assert.ok(p.planFactory(factory({orders:pair}),{extra:[extra]}).orders.find(o=>o.key==='new').finish>p.planFactory(factory(),{extra:[extra]}).orders[0].finish);

// Calendar file.
const ics=p.toIcs('Fábrica, Porto',p.calendarEntries(factory({orders:[order('one',{name:'Très long, nom; de commande avec beaucoup de caractères accentués éèàù'})],closures:shut.closures})),'20261214T000000Z');
assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n')&&ics.endsWith('END:VCALENDAR\r\n'));assert.equal(ics.match(/BEGIN:VEVENT/g).length,2);for(const row of ics.split('\r\n'))assert.ok(Buffer.byteLength(row)<=75);assert.match(ics.replace(/\r\n /g,''),/Fábrica\\, Porto/);assert.match(ics.replace(/\r\n /g,''),/DTEND;VALUE=DATE:20261228/);
console.log('schedule planner: ok');
