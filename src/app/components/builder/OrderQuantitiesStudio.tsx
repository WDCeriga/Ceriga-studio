import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, Check, Minus, Plus, Trash2 } from 'lucide-react';
import { ORDER_SIZE_KEYS, type OrderSizeKey } from '../../data/builderSteps';
import { emptySizeBreakdown,quantityLineWithTotal,quantityLineWithSize,quantityLineWithDistribution,applySizeChange, distributeQuantity, isSampleQuantityValid, maxBulkRuns, newBulkRun, setOrderMode, sumBreakdown, type OrderQuantityPlan, type OrderQuantityLine } from '../../data/orderQuantities';
import { BuilderSelect } from './shell/BuilderSelect';
import './order-quantities-studio.css';

type Props = { /** Hats, bags and scarves are ordered by quantity alone. */ oneSize?: boolean; plan: OrderQuantityPlan; onChange: (plan: OrderQuantityPlan) => void; selectedRunId?: string; onRunChange?: (id: string) => void };
function activeRun(plan: OrderQuantityPlan, id?: string) { return plan.bulkRuns.find(run => run.id === id) ?? plan.sample; }

export function OrderQuantitiesStudio({ oneSize, plan, garment, name, colour = '#262626', selectedRunId, garmentScale=1, garmentFrame }: Props & { garment: ReactNode; name: string; colour?: string; garmentScale?: number; garmentFrame?:CSSProperties }) {
  const line = activeRun(plan, selectedRunId);
  const total = sumBreakdown(line.bySize);
  const maximum = Math.max(1, ...Object.values(line.bySize));
  const points = ORDER_SIZE_KEYS.map((size, index) => ({ x: 30 + index * 80, y: 146 - line.bySize[size] / maximum * 96, size }));
  const curve = points.reduce((path, point, index) => index === 0
    ? `M ${point.x} ${point.y}`
    : `${path} C ${points[index - 1].x + 40} ${points[index - 1].y}, ${point.x - 40} ${point.y}, ${point.x} ${point.y}`, '');
  return <div className="order-studio">
        <div className="order-production-layout">
      <div className="order-garment-art" style={garmentFrame?{containerType:'size'}:undefined}><div style={garmentFrame?{...garmentFrame,position:'absolute',left:'50%',top:'50%'}:{transform:`scale(${garmentScale})`,transformOrigin:'center'}}>{garment}</div></div>
      <section className="order-canvas-breakdown" aria-label="Size breakdown">
        <span className="order-run-caption">{line.kind === 'sample' ? 'Samples' : `Bulk quote ${plan.bulkRuns.findIndex(run => run.id === line.id)+1}`}</span>
        <div className="order-total"><strong>{total.toLocaleString()} <small>{total === 1 ? 'unit' : 'units'}</small></strong></div>
        {oneSize?<p className="order-one-size">One size</p>:<div className="order-curve">
          <svg viewBox="0 0 460 190" role="group" aria-label="Quantity by size">
            <line x1="30" x2="430" y1="146" y2="146" stroke="#e8e8e8" />
            <path d={curve} fill="none" stroke="#737373" strokeWidth="2" strokeLinecap="round" />
            {points.map(({ x, y, size }) => {
              const count = line.bySize[size];
              return <g key={size} className="order-chart-point" tabIndex={0} role="img"
                aria-label={size.toUpperCase() + ': ' + count + (count === 1 ? ' unit' : ' units')}>
                <circle cx={x} cy={y} r="14" fill="transparent" />
                <circle className="order-chart-halo" cx={x} cy={y} r="8" fill="#262626" />
                {count > 0 && <circle cx={x} cy={y} r="7" fill="#ededed" />}
                <circle className="order-chart-dot" cx={x} cy={y} r={count > 0 ? 5 : 3.5} fill={count > 0 ? '#262626' : '#8c8c8c'} stroke="white" strokeWidth="2" />
                <g className="order-chart-count">
                  {count > 0 && <rect x={x - Math.max(13, String(count).length * 3.5 + 7)} y={y - 34} width={Math.max(26, String(count).length * 7 + 14)} height="22" rx="11" fill="#262626" />}
                  <text x={x} y={y - 19} textAnchor="middle" fill={count > 0 ? 'white' : '#999'} fontSize="11" fontWeight={count > 0 ? 500 : 400}>{count}</text>
                </g>
                <rect className="order-chart-size-pill" x={x - 19} y="163" width="38" height="24" rx="12" fill="#f0f0f0" />
                <text x={x} y="178" textAnchor="middle" fill={count > 0 ? '#404040' : '#888'} fontSize="10" fontWeight={count > 0 ? 500 : 400}>{size.toUpperCase()}</text>
              </g>;
            })}
          </svg>
        </div>}
      </section>
    </div>
  </div>;
}

export function OrderRequestInspector({ oneSize, plan, onChange, onContinue, selectedRunId, onRunChange }: Props & { onContinue: () => void }) {
  const [localRun,setLocalRun] = useState('sample');
  const [distribution,setDistribution] = useState('custom');
  const line = activeRun(plan,selectedRunId ?? localRun);
  const sample = line.kind === 'sample';
  const total = sumBreakdown(line.bySize);
  const amount = line.targetTotal ?? total;
  const valid = isSampleQuantityValid(plan);
  const quotesValid = plan.bulkRuns.every(run => run.targetTotal == null || run.targetTotal === sumBreakdown(run.bySize));
  const selectRun = (id:string) => { setLocalRun(id);onRunChange?.(id);setDistribution('custom'); };
  const update = (next:OrderQuantityLine) => onChange(sample ? {...plan,sample:next} : {...plan,bulkRuns:plan.bulkRuns.map(run=>run.id===line.id?next:run)});
  const setQuantity = (quantity:number) => {
    // Everything is counted under one key when the product has a single size.
    const amounts = quantityLineWithTotal(line,quantity);
    update(oneSize ? {...amounts,bySize:{...emptySizeBreakdown(),m:sumBreakdown(amounts.bySize)}} : amounts);
    setDistribution('balanced');
  };
  const setSize = (size:OrderSizeKey,value:number) => {
    update(quantityLineWithSize(line,size,value));
    setDistribution('custom');
  };
  const distribute = (method:string) => {
    setDistribution(method);
    if(method==='custom')return;
    update(quantityLineWithDistribution(line,method as 'balanced'|'even')); 
  };
  return <div className="order-request">
    <div className="order-editor-scroll">
      <header className="materials-heading order-heading"><h2>Quantities & quote</h2></header>
      <div className="order-run-picker"><BuilderSelect label="Sample or production run" value={line.id} onChange={selectRun} options={[{value:'sample',label:'Samples'},...plan.bulkRuns.map((run,index)=>({value:run.id,label:`Bulk quote ${index+1}`}))]}/>
        {plan.bulkRuns.length < maxBulkRuns(plan.mode)&&<button className="order-icon-button" aria-label="Add another quantity" title="Add another quantity" onClick={()=>{const run=newBulkRun();onChange({...plan,bulkRuns:[...plan.bulkRuns,run]});selectRun(run.id);}}><Plus size={17}/></button>}
        {!sample&&plan.mode==='custom_clothing'&&<button className="order-icon-button" aria-label="Remove this quantity" onClick={()=>{onChange({...plan,bulkRuns:plan.bulkRuns.filter(run=>run.id!==line.id)});selectRun('sample');}}><Trash2 size={16}/></button>}
      </div>
      <section className="order-editor-section"><label htmlFor="order-quantity">{sample?'Sample quantity':'Production quantity'}</label><div className="order-quantity-stepper"><button aria-label="Decrease total quantity" disabled={amount<=(sample?1:0)} onClick={()=>setQuantity(amount-1)}><Minus size={16}/></button><input id="order-quantity" aria-label={sample?'Sample quantity':'Production quote quantity'} type="number" inputMode="numeric" min={sample?1:0} step="1" value={amount} onChange={event=>setQuantity(Number(event.target.value))}/><span>{amount===1?'unit':'units'}</span><button aria-label="Increase total quantity" onClick={()=>setQuantity(amount+1)}><Plus size={16}/></button></div><p>{sample?oneSize?'Order from one sample.':'Order from one sample, in any size.':'Each quantity you add gets its own price in your quote.'}</p></section>
      {oneSize?<section className="order-editor-section"><label>Sizes</label><p className="order-one-size">One size</p></section>:<><section className="order-editor-section"><label>Sizes</label><div className="order-size-grid">{ORDER_SIZE_KEYS.map(size=><label key={size}><span>{size.toUpperCase()}</span><input aria-label={`${size.toUpperCase()} quantity`} type="number" inputMode="numeric" min="0" step="1" value={line.bySize[size]} onChange={event=>setSize(size,Number(event.target.value))}/></label>)}</div><div className="order-allocation-status">{sample?`${total} ${total===1?'sample':'samples'}`:total===amount?<><Check size={12}/>All units allocated</>:total<amount?`${amount-total} left to allocate`:`${total-amount} above quantity`}</div></section>
      <section className="order-editor-section"><span className="order-section-label">Size split</span><div className="order-split" role="group" aria-label="Size split">{([['balanced','Balanced'],['even','Even'],['custom','Custom']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={distribution===value} onClick={()=>distribute(value)}>{label}</button>)}</div></section></>}
      <details className="order-settings"><summary>Order type<span>{plan.mode==='custom_clothing'?'Custom clothing':'Tech pack'}</span></summary><BuilderSelect label="Order type" value={plan.mode} onChange={value=>onChange(setOrderMode(plan,value as OrderQuantityPlan['mode']))} options={[{value:'custom_clothing',label:'Custom clothing'},{value:'techpack',label:'Tech pack'}]}/></details>
      {!valid&&<p className="order-validation" role="status">{oneSize?'Choose at least one sample to continue.':'Choose at least one sample in any size to continue.'}</p>}
      {!quotesValid&&<p className="order-validation" role="status">The sizes must add up to the quantity before you can request a quote.</p>}
    </div>
    <footer className="order-request-footer"><button className="order-continue" disabled={!valid||!quotesValid} onClick={onContinue}>Continue to delivery<ArrowRight size={17}/></button><p>Pricing follows manufacturer review.</p></footer>
  </div>;
}
