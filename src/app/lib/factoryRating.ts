export const factors = ['quality','delivery','reviews','speed','price','communication','variety','production','reliability','verification'] as const;
export type Factor = typeof factors[number];
export type Weights = Record<Factor,number>;
type Dated = { date:string };
type Review = Dated & { id:string; stars:number|null; feedback:string|null; promised:string|null; delivered:string|null };
export type Performance = {
  capabilities:Record<string,string>|null; methods:string[]; free:number|null; team:number; verification:string|null;
  active:number; repeat:number; finished:number; completions:string[];
  jobs:(Dated & { id:string; name:string })[]; reviews:Review[];
  qc:(Dated & { pass:boolean })[]; replies:(Dated & { hours:number })[];
  quotes:{date:string|null; due:string|null; status:string; hours:number|null}[];
  prices:(Dated & {garment:string; currency:string; units:string|null; cents:number; peer:number|null})[];
  payments:{order:string; currency:string; cents:number; date:string|null; status:string}[];
};
export type Report = {now:string; weights:Weights; factories:Record<string,Performance>; gaps:{name:string; count:number}[]};
const day=86400000;
export function median(values:number[]) {
  const sorted=[...values].sort((a,b)=>a-b), mid=Math.floor(sorted.length/2);
  return !sorted.length ? null : sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}
export function weightedScore(scores:Record<Factor,number|null>, weights:Weights) {
  let total=0, coverage=0;
  for(const key of factors) {
    const score=scores[key];
    if(score==null) continue;
    total+=weights[key]*score;
    coverage+=weights[key];
  }
  return {score:coverage ? Math.round(total/coverage) : null, coverage};
}
export function capabilities(info:Performance) {
  const sources=Object.entries(info.capabilities??{}).filter(([,v])=>v==='in_house'||v==='outsourced');
  const inside=sources.filter(([,v])=>v==='in_house').map(([k])=>k);
  return {inside, methods:sources.length?sources.map(([k])=>k):info.methods,
    inHouse:sources.length ? Math.round(100*inside.length/sources.length) : null};
}
export function rate(info:Performance, garments:number, weights:Weights, now:number, historical=false) {
  const from=new Date(now);
  from.setUTCFullYear(from.getUTCFullYear()-1);
  const recent=(date:string|null)=>!!date && Date.parse(date)>=from.getTime() && Date.parse(date)<=now;
  const average=(pairs:[string,number][])=>{
    let total=0, count=0;
    for(const [date,value] of pairs) {
      if(!recent(date)) continue;
      const weight=now-Date.parse(date)<=90*day?1.5:1;
      total+=value*weight; count+=weight;
    }
    return count ? Math.round(total/count) : null;
  };
  const {methods, inHouse}=capabilities(info);
  const reviews=info.reviews.filter(r=>r.stars!=null && recent(r.date));
  const qc=info.qc.filter(r=>recent(r.date));
  const shipments=info.reviews.filter(r=>recent(r.delivered));
  const quoted=info.quotes.filter(q=>recent(q.date)&&q.hours!=null);
  const hours=quoted.map(q=>q.hours!);
  const replies=info.replies.filter(r=>recent(r.date));
  const prices=info.prices.filter(p=>recent(p.date));
  const comparable=prices.filter(p=>p.peer!=null);
  const overdue=info.quotes.filter(q=>q.status==='pending'&&q.due&&q.due<new Date(now).toISOString().slice(0,10));
  const due=info.quotes.filter(q=>recent(q.due)&&q.due!<new Date(now).toISOString().slice(0,10)&&q.status!=='closed');
  const punctual=shipments.filter(r=>r.delivered!<=r.promised!).length;
  const scores:Record<Factor,number|null>={
    quality:average(qc.map(r=>[r.date,r.pass?100:0])),
    delivery:average(shipments.map(r=>[r.delivered!,r.delivered!<=r.promised!?100:0])),
    reviews:average(reviews.map(r=>[r.date,r.stars!*20])),
    speed:average(quoted.map(q=>[q.date!,q.hours!<4?100:q.hours!<12?85:q.hours!<=24?65:35])),
    price:average(comparable.map(p=>[p.date,Math.min(100,100*p.peer!/p.cents)])),
    communication:average(replies.map(r=>[r.date,r.hours<=24?100:0])),
    variety:!historical && (garments||methods.length)?Math.min(100,5*(garments+methods.length)):null,
    production:historical?null:inHouse,
    reliability:average(due.map(q=>[q.due!,q.date && q.date.slice(0,10)<=q.due!?100:0])),
    verification:historical?null:info.verification==='verified'?100:info.verification==='changes_required'?0:null,
  };
  const finished=historical?info.completions.filter(d=>Date.parse(d)<=now).length:info.finished;
  const {score,coverage}=weightedScore(scores,weights);
  return {scores,score:finished>=3?score:null,coverage,finished,methods,inHouse,hours,prices,overdue:overdue.length,
    stars:reviews.length?reviews.reduce((s,r)=>s+r.stars!,0)/reviews.length:null,reviews,
    onTime:shipments.length?Math.round(punctual*100/shipments.length):null,median:median(hours),
    counts:{quality:qc.length,delivery:shipments.length,reviews:reviews.length,speed:quoted.length,price:comparable.length,
      communication:replies.length,variety:garments+methods.length,production:methods.length,reliability:due.length,verification:null},
    failures:qc.filter(r=>!r.pass && now-Date.parse(r.date)<30*day).length};
}
export type Rating = ReturnType<typeof rate>;
