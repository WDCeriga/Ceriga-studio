/** A Statistics v2 report shaped like admin_statistics_v2 output, for UI tests. Dates are relative to generatedAt. */
const now=Date.parse('2026-12-17T12:00:00Z'),day=864e5,iso=ms=>new Date(ms).toISOString();
const brandA='b-aaaa',brandB='b-bbbb',brandC='b-cccc',factoryA='f-atlas',factoryB='f-north';
const order=(id,o)=>({id,name:'Order '+id,created:iso(now-10*day),status:'shipping',type:'custom',garment:'hoodie',factory:factoryA,brand:brandA,country:'UK',currency:'GBP',
 price:100000,ship:10000,fees:0,markup:30000,sample:false,units:150,paid:100000,paidAt:iso(now-5*day),offerAt:iso(now-8*day),expiresAt:null,dueOn:null,dispatchedAt:iso(now-2*day),
 quoteH:48,acceptH:24,prodH:480,qcH:48,shipH:96,leadH:960,onTime:true,qcRounds:1,qcResult:'passed',...o});
export const report={
 days:30,generatedAt:iso(now),since:iso(now-30*day),previousSince:iso(now-60*day),
 orders:[
  order('o1',{}),
  order('o2',{garment:'tshirt',brand:brandB,price:50000,markup:5000,ship:5000,units:60,factory:factoryB,onTime:false,country:'US',currency:'USD'}),
  order('o3',{sample:true,units:1,price:9875,ship:4000,markup:875,leadH:336,brand:brandC,paidAt:iso(now-3*day),qcRounds:2,qcResult:'failed'}),
  order('o4',{type:'techpack',garment:null,price:20000,ship:0,fees:0,markup:20000,units:null,factory:null,dispatchedAt:null,leadH:null,onTime:null,qcRounds:0,qcResult:null}),
  order('o5',{created:iso(now-40*day),paidAt:iso(now-38*day),price:80000,markup:20000}),
  order('o6',{created:iso(now-4*day),paid:0,paidAt:null,dispatchedAt:null,onTime:null,offerAt:iso(now-2*day),dueOn:iso(now-1*day).slice(0,10),brand:brandA,price:60000}),
 ],
 users:[
  {id:brandA,created:iso(now-100*day),lastActive:iso(now-20*day),role:'brand',name:'Fieldwork',country:'United Kingdom',teamSize:1,onboarded:true,steps:{company:true,brandProfile:true,design:true,quote:true}},
  {id:brandB,created:iso(now-10*day),lastActive:iso(now-1*day),role:'brand',name:'Oddly Made',country:'United States',teamSize:1,onboarded:true,steps:{company:true,brandProfile:false,design:true,quote:true}},
  {id:brandC,created:iso(now-5*day),lastActive:iso(now-2*60*60*1000),role:'brand',name:'Kith & Co',country:null,teamSize:1,onboarded:false,steps:{company:false,brandProfile:false,design:true,quote:true}},
  {id:factoryA,created:iso(now-200*day),lastActive:iso(now-40*day),role:'manufacturer',name:'Atlas Apparel',country:'Portugal',teamSize:4,onboarded:true,steps:{profile:true,capabilities:true,certificates:true,verified:true}},
  {id:factoryB,created:iso(now-8*day),lastActive:iso(now-1*day),role:'manufacturer',name:'Northline Mfg',country:'Portugal',teamSize:1,onboarded:false,steps:{profile:true,capabilities:true,certificates:false,verified:false}},
  {id:'w1',created:iso(now-8*day),lastActive:iso(now-1*day),role:'factory_worker',name:'Worker',country:null,teamSize:1,onboarded:false,steps:{}},
  {id:'t1',created:iso(now-300*day),lastActive:iso(now),role:'team',name:'Sam',country:null,teamSize:1,onboarded:true,steps:{}},
 ],
 factories:[
  {id:factoryA,name:'Atlas Apparel',capacity:1000,moq:50,status:'active',replyH:6,requests:5,declined:1},
  {id:factoryB,name:'Northline Mfg',capacity:500,moq:100,status:'active',replyH:3,requests:2,declined:0},
 ],
 money:{adjustments:[{order:'o2',kind:'refund',cents:5000,currency:'USD',on:iso(now-4*day).slice(0,10),reason:'Timeline too long'}],payouts:[{currency:'GBP',cents:40000,status:'received',count:1},{currency:'GBP',cents:20000,status:'pending',count:1}]},
 qc:{defects:[{title:'Fit / measurements',count:3},{title:'Colour mismatch',count:1}],passed:3,failed:1},
 usage:{cur:{users:9,sessions:203,median:24},prev:{users:6,sessions:120,median:20},back:{cur:{users:9,returned:3},prev:{users:6,returned:1}},
  funnel:{cur:{signed:7,onboarded:4,designed:4,quoted:2,checkout:1,paid:1},prev:{signed:5,onboarded:3,designed:3,quoted:2,checkout:1,paid:0}},
  devices:[{device:'desktop',sessions:179,median:29},{device:'tablet',sessions:24,median:14}],
  hours:[3,3,0,0,0,0,1,3,2,3,1,14,10,6,15,32,3,13,8,12,22,31,18,3],
  combos:[{main:'#242B32',second:'#9B9B91',designs:3},{main:'#263450',second:'#EDE8DA',designs:2}],singles:[{colour:'#34363B',designs:4}],designs:10,
  cohorts:[{week:iso(now-14*day),people:4,retained:[100,50,25]},{week:iso(now-7*day),people:6,retained:[100,33]},{week:iso(now),people:2,retained:[100]}],
  failures:{artwork:2,techpack:0}},
 support:{chats:4,firstReplyMin:14,solvedFirst:2,topics:[{topic:'general',count:3},{topic:'Quote pricing',count:1}],response:[{channel:'brand',medianMin:18,slowMin:130,count:3},{channel:'manufacturer',medianMin:90,slowMin:200,count:2}]},
 team:{cur:{done:12,avgCloseDays:2.6},prev:{done:9,avgCloseDays:3},overdue:2,open:9,
  people:[{id:'p1',name:'Sam E.',open:6,done:8,overdue:2,avgClose:2.1},{id:'p2',name:'Maya K.',open:1,done:4,overdue:0,avgClose:3.1},{id:'p3',name:'Aoife B.',open:2,done:0,overdue:0,avgClose:null}],
  weeks:Array.from({length:8},(_,i)=>({week:iso(now-(7-i)*7*day),done:[3,5,2,6,4,7,5,12][i]})),kinds:{orders:6,factories:3,support:2,admin:1},repeating:2,blocked:1,weekdays:[4,6,2,3,1,0,0],
  quoteReview:{medianH:5,slowH:19,count:4},qcReview:{medianH:9,slowH:26,count:3},
  waiting:{quotes:{count:2,oldest:iso(now-28*60*60*1000)},qc:{count:1,oldest:iso(now-6*60*60*1000)},factories:{count:1,oldest:iso(now-80*60*60*1000)},changes:{count:0,oldest:null}}},
};
export const sessions={trackingSince:iso(now-60*day),sessions:203,users:9,totalActiveSeconds:9000,medianActiveSeconds:24,medianSecondsToFirstEdit:8,returnedWithin7Days:3,
 funnel:{opened:9,edited:5,saved:9,exported:1,ordered:2},outcomes:{left:100,saved:90,exported:1,ordered:2},
 ends:[{step:1,sessions:77,median_active:20},{step:9,sessions:10,median_active:60},{step:2,sessions:7,median_active:30},{step:4,sessions:5,median_active:15}],
 features:[{feature:'artwork',users:4,uses:10,repeat_users:2},{feature:'techpack',users:1,uses:1,repeat_users:0}],uploads:{attempts:12,failed:2}};
