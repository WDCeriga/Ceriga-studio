import { useState } from 'react';
import { Link } from 'react-router';
import { activeLocale, translateInterface as t, translateInterfaceLabel as label } from '../../i18n/i18n';
import { STATUS_LABELS, type SuperAdminOrder as Order } from '../../data/superadminMock';
import type { ManufacturerListItem as Factory } from '../../lib/superadminDb';
import type { Performance, Rating } from '../../lib/factoryRating';
import { normalizePricing, PRICE_GARMENTS } from '../../data/manufacturerPricingModel';
import { ordersCsv } from '../../lib/ordersBoard';
import { Card, Metrics, f, number } from './FactoryPerformance';

function cash(cents?:number,currency?:string) {
  return cents==null||!currency?'—':(cents/100).toLocaleString(activeLocale(),{style:'currency',currency});
}
function chosen(order:Order) {
  return order.quoteTiers?.find(tier=>tier.id===order.selectedOptionId);
}
function wonTier(order:Order) {
  return order.status==='completed'||order.paymentVerifiedAt ? chosen(order) : undefined;
}
function total(orders:Order[]) {
  const sums=new Map<string,number>();
  for (const o of orders) {
    const tier=chosen(o);
    if(!o.paymentVerifiedAt||!tier?.currency||tier.manufacturerQuoteCents==null) continue;
    sums.set(tier.currency,(sums.get(tier.currency)??0)+tier.manufacturerQuoteCents);
  }
  return [...sums].map(([key,v])=>cash(v,key)).join(' · ')||'—';
}
function exportRows(rows:string[][], fileName='factory-orders.csv') {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',ordersCsv(rows)],{type:'text/csv;charset=utf-8'}));
  a.download=fileName;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const kind=(o:Order)=>chosen(o)?.kind??(o.quoteTiers?.length===1?o.quoteTiers[0].kind:'');
const day=(v:string)=>new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString(activeLocale(),{day:'numeric',month:'short',year:'numeric'});

export function FactoryOrders({orders,info,now,rating}:{orders:Order[];info?:Performance;now:string;rating?:Rating}){
  const [filters,set]=useState<Record<string,string>>({});
  const [page,show]=useState(0);
  const fields=[
    {name:'status',read:(o:Order)=>label(STATUS_LABELS[o.status])},
    {name:'brand',read:(o:Order)=>o.userName},
    {name:'garment',read:(o:Order)=>o.garmentType?label(o.garmentType):''},
    {name:'type',read:(o:Order)=>kind(o)?label(kind(o)):''},
    {name:'month',read:(o:Order)=>o.createdAt.slice(0,7)},
  ];
  const filtered=orders.filter(o=>fields.every(field=>!filters[field.name]||filters[field.name]===field.read(o)));
  const cols=['orderName','brand','status','units','value','due','health'].map(f);
  const row=(o:Order)=>{
    const tier=chosen(o)??(o.quoteTiers?.length===1?o.quoteTiers[0]:undefined);
    const due=o.status==='assigned'&&o.factoryQuoteStatus!=='quoted'?o.dueQuoteBy:undefined;
    const health=o.qcStatus==='changes_required'?f('changes'):due&&due.slice(0,10)<now.slice(0,10)?f('overdue'):'—';
    return [o.productName+' #'+o.id.slice(0,8),o.userName,label(STATUS_LABELS[o.status]),number(tier?.totalUnits),
      cash(tier?.manufacturerQuoteCents,tier?.currency),due?day(due):'—',health];
  };
  const end=new Date(now);
  const series=Array.from({length:6},(_,i)=>{
    const month=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-5+i,1));
    return {name:month.toLocaleDateString(activeLocale(),{month:'short',timeZone:'UTC'}),value:orders.filter(o=>o.createdAt.startsWith(month.toISOString().slice(0,7))).length};
  });
  const max=Math.max(...series.map(m=>m.value),1);
  const brands=new Map<string,Order[]>();
  orders.forEach(o=>{const key=o.userId||o.userName;brands.set(key,[...(brands.get(key)??[]),o]);});
  const units=orders.flatMap(o=>{
    const count=wonTier(o)?.totalUnits;
    return count!=null&&count>0?[count]:[];
  });
  const current=Math.min(page,Math.max(0,Math.ceil(filtered.length/20)-1));
  return <>
    <Metrics items={[[f('active'),number(info?.active)],[f('finished'),number(info?.finished)],[f('lifetimeValue'),total(orders),f('paidOnly')],
      [f('avgSize'),number(units.length?units.reduce((s,n)=>s+n,0)/units.length:null),f('units')],[f('onTime'),number(rating?.onTime,'%')],[f('brands'),brands.size]]}/>
    <div className="fn-filters">{fields.map(({name,read})=><select key={name} className="sa-input sa-select" aria-label={f(name)} value={filters[name]??''} onChange={e=>{set({...filters,[name]:e.target.value});show(0);}}>
      <option value="">{f(name)}</option>{[...new Set(orders.map(read).filter(Boolean))].map(v=><option key={v} value={v}>{label(v)}</option>)}
    </select>)}
    <button className="sa-btn sa-btn-outline" disabled={!filtered.length} onClick={()=>exportRows([cols,...filtered.map(row)])}>{f('export')}</button></div>
    <div className="fn-directory"><Card title={f('orders')} action={<small>{number(filtered.length)}</small>}>
      <div className="fn-scroll"><table><thead><tr>{cols.map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{filtered.slice(current*20,current*20+20).map(o=><tr key={o.id}>{row(o).map((value,i)=><td key={i}>{i===0?<Link to={'/superadmin/orders/'+o.id}><b>{o.productName}</b><small>#{o.id.slice(0,8)}</small></Link>:i===6&&value!=='—'?<span className="fn-tag" data-tone="amber">{value}</span>:value}</td>)}</tr>)}</tbody></table></div>
      {!filtered.length&&<p>{f('empty')}</p>}
      {filtered.length>20&&<div className="fn-line"><button disabled={current===0} onClick={()=>show(current-1)}>{t('adminFactories.previous')}</button>{current+1} / {Math.ceil(filtered.length/20)}<button disabled={(current+1)*20>=filtered.length} onClick={()=>show(current+1)}>{t('adminFactories.next')}</button></div>}
    </Card>
    <aside className="fn-stack"><Card title={f('perMonth')}><div className="fn-chart">{series.map(m=><div key={m.name}><b>{m.value}</b><i style={{height:100*m.value/max+'%'}}/><small>{m.name}</small></div>)}</div></Card>
      <Card title={f('brands')}>{[...brands].map(([key,rows])=><div key={key} className="fn-line"><span>{rows[0].userName}<small>{rows.length} · {f('orders')}</small></span><b>{total(rows)}</b></div>)}{!brands.size&&<small>{f('empty')}</small>}</Card>
    </aside></div>
  </>;
}

export function FactoryPayouts({info,now}:{info:Performance;now:string}) {
  const [status,filter]=useState('');
  const today=now.slice(0,10);
  const pending=info.payments.filter(p=>p.status==='pending');
  const received=info.payments.filter(p=>p.status==='received');
  const expected=pending.flatMap(p=>p.date&&p.date>=today?[p.date]:[]).sort()[0];
  const sum=(rows:Performance['payments'])=>{
    const sums=new Map<string,number>();
    for(const p of rows)sums.set(p.currency,(sums.get(p.currency)??0)+p.cents);
    return [...sums].map(([key,v])=>cash(v,key)).join(' · ')||'—';
  };
  const rows=info.payments.filter(p=>!status||status===p.status);
  const cols=['orderName','payoutDate','amount','status'].map(f);
  const csv=()=>exportRows([cols,...rows.map(p=>[p.order,p.date??'',cash(p.cents,p.currency),f(p.status)])],'factory-payouts.csv');
  return <>
    <Metrics items={[[f('owed'),sum(pending)],[f('nextPayout'),expected?day(expected):'—'],
      [f('receivedYear'),sum(received.filter(p=>p.date?.startsWith(today.slice(0,4))))],
      [f('received'),number(received.length)],[f('pending'),number(pending.length)],
      [f('pastDue'),number(pending.filter(p=>p.date&&p.date<today).length)]]}/>
    <Card title={f('payouts')} action={<div className="fn-chips">
      <select className="sa-input sa-select" aria-label={f('status')} value={status} onChange={e=>filter(e.target.value)}>
        {['','pending','received','cancelled'].map(k=><option key={k} value={k}>{f(k||'all')}</option>)}
      </select>
      <button className="sa-btn sa-btn-outline" disabled={!rows.length} onClick={csv}>{f('export')}</button>
    </div>}>
      {!rows.length?<small>{status?f('empty'):f('noPayments')}</small>:<div className="fn-scroll"><table>
        <thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((p,i)=><tr key={i}>
          <td><Link to={'/superadmin/orders/'+p.order}>#{p.order.slice(0,8)}</Link></td>
          <td>{p.date?day(p.date):'—'}</td><td>{cash(p.cents,p.currency)}</td>
          <td><span className="fn-tag" data-tone={p.status==='received'?'green':p.status==='pending'?'amber':'neutral'}>{f(p.status)}</span></td>
        </tr>)}</tbody>
      </table></div>}
    </Card>
  </>;
}

export function Limits({factory:p}:{factory:Factory}) {
  const setup=p.setup;
  const range=(a?:number,b?:number)=>a==null||b==null?'—':a+'–'+b;
  return <Card title={f('limits')}>{[
    [t('adminFactories.moq'),number(p.moq||null)],[t('adminFactories.capacity'),number(p.capacityUnitsPerMonth||null)],
    [f('sampleDays'),range(setup?.sampleLeadTimeMinDays,setup?.sampleLeadTimeMaxDays)],
    [f('bulkDays'),range(setup?.bulkLeadTimeMinDays,setup?.bulkLeadTimeMaxDays)],
    [f('ships'),setup?.shippingDestinations?.join(', ')||'—'],
  ].map(([k,v])=><div className="fn-line" key={k}>{k}<b>{v}</b></div>)}</Card>;
}

export function FactoryMethods({factory:p,info,rating:r}:{factory:Factory;info:Performance;rating:Rating}){
  const weights=Object.entries(p.setup?.garmentDetails??{}).filter(([k,d])=>d?.minGsm!=null&&d.maxGsm!=null&&p.garmentTypes.includes(d.category||k));
  const groups=new Map<string,string[]>();
  const catalog=Array.isArray(p.setup?.capabilityCatalog)?p.setup.capabilityCatalog:[];
  for(const name of r.methods) {
    const key=catalog.find(c=>c.name.toLowerCase()===name.toLowerCase())?.category||f('method');
    groups.set(key,[...(groups.get(key)??[]),name]);
  }
  return <>
    <Metrics items={[[f('garments'),p.garmentTypes.length],[f('methods'),r.methods.length],[f('inside'),number(r.inHouse,'%')],
      [f('outside'),number(r.inHouse==null?null:100-r.inHouse,'%')],[f('free'),number(info.free)],[t('adminFactories.moq'),number(p.moq||null)]]}/>
    <div className="fn-split"><div className="fn-stack"><Card title={f('garments')}><div className="fn-chips">{p.garmentTypes.map(g=><span className="fn-tag" key={g}>{label(g)}</span>)}</div></Card>
      <Card title={f('methods')}>{[...groups].map(([k,names])=><div key={k} className="fn-line"><b>{label(k)}</b>
        <div className="fn-chips">{names.map(n=><span key={n} className="fn-tag" data-tone={info.capabilities?.[n]==='in_house'?'green':info.capabilities?.[n]==='outsourced'?'blue':'neutral'}>{label(n)}</span>)}</div>
      </div>)}{groups.size?<div className="fn-chips"><span data-tone="green" className="fn-tag">{f('inside')}</span><span className="fn-tag" data-tone="blue">{f('outside')}</span></div>:<small>{f('empty')}</small>}</Card>
    </div><aside className="fn-stack"><Limits factory={p}/><Card title={f('weight')}>{weights.length?weights.map(([k,d])=><div className="fn-line" key={k}>{label(d.category||k)}<b>{d.minGsm}–{d.maxGsm}</b></div>):<small>{f('empty')}</small>}</Card></aside></div>
  </>;
}

export function FactoryPrices({factory:p,orders,rating:r}:{factory:Factory;orders:Order[];rating:Rating}){
  const tiers=orders.flatMap(o=>(o.quoteTiers??[]).map(tier=>({o,tier})));
  const books=normalizePricing(p.pricing).priceBooks??{};
  const guides=Object.entries(books).flatMap(([currency,book])=>Object.entries(book??{}).flatMap(([name,range])=>{
    if(range?.currency!==currency||range.minCents==null||range.maxCents==null||range.minCents<=0||range.maxCents<range.minCents)return [];
    return [{currency,name:PRICE_GARMENTS.find(g=>g.key===name)?.label??name,range}];
  }));
  const won=orders.filter(wonTier);
  const comparable=r.prices.filter(p=>p.peer!=null);
  const index=comparable.length?100*(comparable.reduce((s,p)=>s+p.cents/p.peer!,0)/comparable.length-1):null;
  return <>
    <Metrics items={[[f('quotes'),r.hours.length,f('range')],[f('won'),won.length,f('lifetime')],[f('peerDiff'),number(index,'%')],[f('median'),number(r.median,'h')],[t('adminFactories.moq'),number(p.moq||null)],[f('lifetimeValue'),total(orders),f('paidOnly')]]}/>
    <div className="fn-split"><div className="fn-stack">
      <Card title={f('guides')}>{guides.map(({name,currency,range})=><div key={name+currency} className="fn-line">{label(name)}<b>{cash(range.minCents,currency)}{range.maxCents!==range.minCents&&' – '+cash(range.maxCents,currency)}</b></div>)}
        {!guides.length&&<small>{f('empty')}</small>}</Card>
      <Card title={f('recent')}><div className="fn-scroll"><table><thead><tr>{['orderName','units','value','brandPrice','status'].map(k=><th key={k}>{f(k)}</th>)}</tr></thead>
        <tbody>{tiers.map(({o,tier})=><tr key={o.id+tier.id}><td><Link to={'/superadmin/orders/'+o.id}>{o.productName}<small>{label(tier.kind)} · #{o.id.slice(0,8)}</small></Link></td>
          <td>{number(tier.totalUnits)}</td><td>{cash(tier.manufacturerQuoteCents,tier.currency)}</td><td>{cash(tier.payablePriceCents,tier.payableCurrency)}</td>
          <td>{wonTier(o)===tier?<span className="fn-tag" data-tone="green">{f('won')}</span>:label(STATUS_LABELS[o.status])}</td></tr>)}</tbody></table></div>
        {!tiers.length&&<small>{f('empty')}</small>}</Card>
    </div><Limits factory={p}/></div>
  </>;
}
