import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { activeLocale, translateInterface as t, translateInterfaceLabel as cerigaTranslateLabel } from '../../i18n/i18n';
import { STATUS_LABELS, type OrderStatus } from '../../data/superadminMock';
import { addProfileNote, type ProfileInsights, type UserBilling, type UserPlan, type UserRecord } from '../../lib/adminUsers';
import { joinedLabel, lastActiveLabel, statusLabel } from './SuperAdminUsers';

export const orderRef = (id: string) => 'ORD-' + id.slice(0, 8).toUpperCase();
export const orderStatusLabel = (status: string, label: string | null) => cerigaTranslateLabel(STATUS_LABELS[status as OrderStatus] || label || status);


type Props = {record:UserRecord; data:ProfileInsights|null};
type Action = () => void;
const p = (key:string) => t('adminProfile.'+key);
const u = (key:string) => t('adminUsers.'+key);
const stamp = (iso:string) => new Date(iso).toLocaleString(activeLocale(),{dateStyle:'medium',timeStyle:'short'});
const period = (days:number) => t('adminProfile.period',{days});
const reportingZone = 'UTC';
const money = (cents:number,currency:string) => new Intl.NumberFormat(activeLocale(),{style:'currency',currency}).format(cents/100);
const providers = (data:Props['data']) => data?.providers?.map(v=>v==='email'?u('email'):v.slice(0,1).toUpperCase()+v.slice(1)).join(', ') || '—';
const n = (value:number) => value.toLocaleString(activeLocale());
const planName = (plan?:UserPlan|null) => plan?.name ?? p('noPlan');
const planHint = (plan?:UserPlan|null) => !plan ? undefined : t('adminProfile.planPrice',{price:money(plan.priceCents,plan.currency),credits:n(plan.credits)}) + (plan.test?' · '+p('testMode'):'');
const planState = (plan:UserPlan) => plan.status==='past_due' ? p('pastDue') : !plan.periodEnd ? p('active') : t(plan.cancelAtPeriodEnd?'adminProfile.endsOn':'adminProfile.renewsOn',{date:joinedLabel(plan.periodEnd)});
const aiName = (kind:string) => { const key='saSettings.ai_'+kind, text=t(key); return text===key?kind:text; };
const mfa = (data:Props['data']) => data ? p(data.mfa?'on':'off') : '—';

function Card({title,subtitle,action,children}:{title:string;subtitle?:ReactNode;action?:ReactNode;children:ReactNode}) {
  return <section className="sa-panel up-card">
    <div className="up-card-head"><div><h2>{title}</h2>{subtitle && <small>{subtitle}</small>}</div>{action}</div>
    {children}
  </section>;
}
function Metrics({items}:{items:[string,ReactNode,ReactNode?][]}) {
  return <div className="up-metrics">{items.map(([label,value,hint])=><div key={label} className="sa-panel">
    <small>{label}</small><strong>{value??'—'}</strong>{hint && <small>{hint}</small>}
  </div>)}</div>;
}
function Facts({rows}:{rows:[string,ReactNode][]}) {
  return <dl className="up-facts">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??'—'}</dd></div>)}</dl>;
}
function Empty({data}:{data:Props['data']}) {
  return <p className="up-empty">{data?p('empty'):'—'}</p>;
}
function Head({labels}:{labels:string[]}) {
  return <thead><tr>{labels.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>;
}
export function ExportRows({name,headings,rows}:{name:string;headings:string[];rows:(string|number)[][]}) {
  if (!rows.length) return null;
  function download() {
    const cell = (value:string|number) => {
      const prefix = typeof value==='string' && /^\s*[=+@-]/.test(value) ? "'" : '';
      return '"' + prefix + String(value).replaceAll('"','""') + '"';
    };
    const csv = [headings,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
    const href = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href=href; a.download=name+'.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  }
  return <button className="up-link up-export" title={p('exportPage')} onClick={download}>{p('csv')}</button>;
}

function Notes({record,data,onNote}:Props & {onNote:Action}) {
  const [open,setOpen]=useState(false);
  const [text,setText]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function save(){
    if (busy || text.trim().length<3) return;
    setBusy(true);setError('');
    try { await addProfileNote(record.id,text.trim()); setText('');setOpen(false);onNote(); }
    catch (e) { setError((e as Error).message||u('genericError')); }
    finally { setBusy(false); }
  }
  return <Card title={p('notes')} subtitle={p('private')} action={!open && <button className="sa-btn sa-btn-outline" onClick={()=>setOpen(true)}>+ {p('add')}</button>}>
    {open && <form className="up-stack" onSubmit={e=>{ e.preventDefault(); void save(); }}>
      <textarea className="sa-input" autoFocus aria-label={p('notes')} minLength={3} maxLength={2000} rows={3} value={text} disabled={busy} onChange={e=>setText(e.target.value)}/>
      {error && <p className="us-alert" role="alert">{cerigaTranslateLabel(error)}</p>}
      <div className="up-actions"><button type="button" className="sa-btn sa-btn-outline" disabled={busy} onClick={()=>{setOpen(false);setText('');setError('');}}>{u('cancel')}</button>
        <button className="sa-btn sa-btn-primary" disabled={busy||text.trim().length<3}>{busy?u('saving'):p('add')}</button></div>
    </form>}
    {data?.notes.length ? data.notes.map(note=><div key={note.id} className="up-note">{note.reason}<small>{note.actor} · {joinedLabel(note.created_at)}</small></div>) : !open && <Empty data={data}/>}
  </Card>;
}

function Orders({record,data}:Props) {
  const navigate = useNavigate();
  const open = !!data?.open;
  const rows = open ? data.orders : record.orders;
  return <Card title={open?p('open'):u('orders')} subtitle={data && !open && record.orders_total>0?p('noOpen'):null}
    action={record.orders_total>0 && <Link className="up-link" to={'/superadmin/orders?q='+encodeURIComponent(record.email)}>{t('adminUsers.viewAllOrders',{count:record.orders_total})}</Link>}>
    {!rows.length ? <p className="us-muted">{u('noOrders')}</p> : <div className="up-scroll"><table>
      <Head labels={[u('order'),...(open?[p('factory')]:[]),u('status'),...(open?[p('paid')]:[]),u('updated')]}/>
      <tbody>{rows.map(order=>{
        const to='/superadmin/orders/'+order.id;
        const extra = open ? data.orders.find(item=>item.id===order.id) : null;
        return <tr key={order.id} tabIndex={0} onClick={()=>void navigate(to)} onKeyDown={e=>{ if(e.key==='Enter' && e.target===e.currentTarget) void navigate(to); }}>
          <th scope="row"><Link onClick={e=>e.stopPropagation()} to={to}>{order.title}<small>{orderRef(order.id)}</small></Link></th>
          {open && <td>{extra?.factory||'—'}</td>}
          <td><span className={'up-tag'+(extra?.overdue?' up-warn':'')}>{orderStatusLabel(order.status,order.status_label)}</span></td>
          {open && <td>{extra?.cents!=null && extra.currency ? money(extra.cents,extra.currency) : '—'}</td>}
          <td>{lastActiveLabel(order.updated_at)}</td>
        </tr>;
      })}</tbody></table></div>}
  </Card>;
}

export function Overview({record:r,data:d,onEdit,more,onNote,activity}:Props & {onEdit:Action;more:Action;onNote:Action;activity:ReactNode}) {
  const stages = [[p('drafts'),d?.drafts],[p('packs'),d?.techPacks],[p('quotes'),d?.quotes],[p('samples'),d?.samples],[u('orders'),r.orders_total],[p('delivered'),d?.delivered]];
  const active = d?.lastActive??r.last_sign_in;
  return <div className="up-stack">
    <Metrics items={[
      [p('plan'),planName(r.plan),planHint(r.plan)],[p('balance'),n(r.credits)],
      [p('spend'),d?.totals.length?d.totals.map(item=><span key={item.currency}>{money(item.cents,item.currency)}</span>):'—',p('payments')],
      [p('open'),d?.open,d && p('overdue')+' · '+d.overdue],[p('drafts'),d?.drafts,d && p('stale')+' · '+d.stale],
      [u('lastActive'),lastActiveLabel(active),active && stamp(active)]
    ]}/>
    <div className="up-grid up-overview">
      <div className="up-stack">
        <Card title={u('account')} action={<button className="sa-btn sa-btn-outline" onClick={onEdit}>{u('editProfile')}</button>}>
          <Facts rows={[
            [u('email'),<a href={'mailto:'+r.email}>{r.email}</a>],
            [t('interface.text_7140f4f19dec5259'),<span className={'up-tag '+(r.email_verified?'up-ok':'up-warn')}>{u(r.email_verified?'emailVerified':'emailNotVerified')}</span>],
            [u('brand'),r.brand],[u('platformRole'),u('role_'+r.role)],[u('country'),r.country],[p('timezone'),d?.timezone],
            [p('provider'),providers(d)],[p('mfa'),mfa(d)],[u('lastSignIn'),r.last_sign_in?stamp(r.last_sign_in):u('neverSignedIn')]
          ]}/>
          {r.status==='suspended' && <p className="us-suspension">{t('adminUsers.suspendedBy',{name:r.suspended_by||'—',date:r.suspended_at?joinedLabel(r.suspended_at):''})}{r.suspension_reason && <><br/><q>{r.suspension_reason}</q></>}</p>}
        </Card>
        <Card title={p('health')}>
          <ul className="up-signals">{[[statusLabel(r.status),r.status!=='active'],[p('stale')+' · '+(d?.stale??'—'),d?.stale],[p('overdue')+' · '+(d?.overdue??'—'),d?.overdue]].map(([label,warning])=>
            <li key={String(label)} className={warning?'up-attention':d?'up-good':''}>{label}</li>)}</ul>
        </Card>
        <Notes record={r} data={d} onNote={onNote}/>
      </div>
      <div className="up-stack">
        <Card title={p('pipeline')} action={<Link className="up-link" to={'/superadmin/orders?q='+encodeURIComponent(r.email)}>{u('orders')} →</Link>}>
          <div className="up-pipeline">{stages.map(([label,value],i)=><div key={label} className={i===4?'up-current':''}><small>{label}</small><strong>{value??'—'}</strong></div>)}</div>
          <div className="up-summary">
            <div><small>{p('firstDesign')}</small>{d?.firstDesign?joinedLabel(d.firstDesign):'—'}</div>
            <div><small>{p('firstOrder')}</small>{d?.firstOrder?joinedLabel(d.firstOrder):'—'}</div>
            <div><small>{p('avg')}</small>{d?.totals.length?d.totals.map(item=>money(item.cents/item.orders,item.currency)).join(' · '):'—'}</div>
          </div>
        </Card>
        <Orders record={r} data={d}/>
        <div className="up-grid">
          <Card title={p('usage')} subtitle={period(30)}>
            <Facts rows={[[p('balance'),n(r.credits)],[p('sessions'),d?.sessions],[p('exports'),d?.exports]]}/>
            <small><Link className="up-link" to="/superadmin/statistics">{u('openStatistics')}</Link></small>
          </Card>
          <Card title={p('recent')} action={<button className="up-link" onClick={more}>{p('all')} →</button>}>{activity}</Card>
        </div>
        <Card title={p('support')} action={<Link className="up-link" to="/superadmin/messages">{p('inbox')} →</Link>}>
          <div className="up-summary"><div><small>{p('unread')}</small>{d?.unread??'—'}</div><div><small>{p('feedback')}</small>{d?.feedback??'—'}</div></div>
        </Card>
      </div>
    </div>
  </div>;
}

export function Billing({record:r,data:d,billing:b,children}:Props & {billing:UserBilling|null;children:ReactNode}) {
  const headers = [u('date'),p('change'),p('balanceLabel'),u('actor')];
  const adjustments = d?.credits??[];
  const totals = d?.totals??[];
  const paid = totals.reduce((sum,item)=>sum+item.orders,0);
  return <div className="up-stack">
    <Metrics items={[[p('plan'),planName(r.plan),planHint(r.plan)],[p('payments'),d?paid:null],
      [p('spend'),paid?totals.map(item=><span key={item.currency}>{money(item.cents,item.currency)}</span>):null],
      [p('balance'),n(r.credits),b && b.reserved>0 ? t('adminProfile.held',{credits:n(b.reserved)}) : undefined],
      [p('usedMonth'),b?n(b.usedThisMonth):null,b?.mode==='preview'?p('aiFree'):undefined],
      [p('nextExpiry'),b?.nextExpiry?n(b.nextExpiry.credits):null,b?.nextExpiry?joinedLabel(b.nextExpiry.at):undefined]]}/>
    <div className="up-grid">
      <Card title={p('plan')} subtitle={r.plan?.test?p('testMode'):undefined}>
        <Facts rows={[[p('plan'),planName(r.plan)],...(r.plan?[[p('price'),planHint({...r.plan,test:false})],[u('status'),planState(r.plan)]] as [string,ReactNode][]:[]),[u('brand'),r.brand],[p('balance'),n(r.credits)]]}/>
      </Card>
      <Card title={p('payments')}>
        {!d?.payments.length?<Empty data={d}/>:<div className="up-scroll"><table>
          <Head labels={[u('order'),u('date'),p('paid')]}/><tbody>
            {d.payments.map(row=><tr key={row.id}><th scope="row"><Link to={'/superadmin/orders/'+row.id}>{row.title}<small>{orderRef(row.id)}</small></Link></th>
              <td>{joinedLabel(row.paid)}</td><td>{money(row.cents,row.currency)}</td></tr>)}
          </tbody></table></div>}
      </Card>
    </div>
    <div className="up-grid up-wide">
      <Card title={p('history')} subtitle={p('creditsHelp')} action={<ExportRows name="credits" headings={[...headers,t('interface.text_f81ab834de5f8491')]}
        rows={adjustments.map(a=>[a.created_at,a.details.to-a.details.from,a.details.to,a.actor??'',a.details.reason??''])}/>}>
        {!adjustments.length?<Empty data={d}/>:<div className="up-scroll"><table><Head labels={headers}/><tbody>
          {adjustments.map(({id,created_at,details,actor})=><tr key={id}><th scope="row">{stamp(created_at)}</th>
            <td><span className={'up-tag '+(details.to>details.from?'up-ok':'up-warn')}>{details.to>details.from?'+':''}{details.to-details.from}</span></td>
            <td>{details.to}</td><td>{actor}{details.reason && <small>{details.reason}</small>}</td></tr>)}
        </tbody></table></div>}
      </Card>
      {children}
    </div>
    <div className="up-grid">
      <Card title={p('aiRequests')}>
        {!b?.requests.length?(b?<p className="up-empty">{p('empty')}</p>:<Empty data={null}/>):<div className="up-scroll"><table><Head labels={[p('feature'),u('date'),u('status'),p('creditsCol')]}/><tbody>
          {b.requests.slice(0,10).map(row=><tr key={row.id}><th scope="row">{aiName(row.kind)}</th><td>{stamp(row.createdAt)}</td>
            <td><span className={'up-tag'+(row.status==='succeeded'?' up-ok':'')}>{p('ai_'+row.status)}</span></td><td>{row.charged?n(row.credits):'—'}</td></tr>)}
        </tbody></table></div>}
      </Card>
      <Card title={p('creditsAdded')}>
        {!b?.grants.length?(b?<p className="up-empty">{p('empty')}</p>:<Empty data={null}/>):<div className="up-scroll"><table><Head labels={[p('source'),p('creditsCol'),u('date'),p('expires')]}/><tbody>
          {b.grants.slice(0,10).map((row,i)=><tr key={i}><th scope="row">{p('grant_'+row.kind)}</th><td>{n(row.credits)}</td><td>{joinedLabel(row.createdAt)}</td><td>{joinedLabel(row.expiresAt)}</td></tr>)}
        </tbody></table></div>}
      </Card>
    </div>
  </div>;
}

export function Usage({record:r,data:d,days,setDays}:Props & {days:number;setDays:(days:number)=>void}) {
  const [filter,setFilter]=useState('');
  const features = [...new Set(d?.daily.map(row=>row.feature))];
  const feature = features.includes(filter)?filter:'';
  const byDay = new Map<string,number>(), byFeature = new Map<string,number>();
  for (const row of d?.daily??[]) {
    if (feature && row.feature!==feature) continue;
    byDay.set(row.day,(byDay.get(row.day)??0)+row.calls);
    byFeature.set(row.feature,(byFeature.get(row.feature)??0)+row.calls);
  }
  const total = [...byDay.values()].reduce((a,b)=>a+b,0);
  const max = Math.max(1,...byDay.values());
  const recent = (d?.calls??[]).filter(row=>!feature || row.feature===feature).slice(0,10);
  const headings = [u('date'),p('feature'),u('status')];
  const date = (index:number)=>new Date(Date.parse(d!.since)+index*86400000).toISOString().slice(0,10);
  return <div className="up-stack">
    <div className="up-actions up-filters">
      <select className="sa-input sa-select" aria-label={p('periodLabel')} value={days} onChange={e=>{setDays(Number(e.target.value));setFilter('');}}>
        {[7,30,90].map(value=><option key={value} value={value}>{period(value)}</option>)}
      </select>
      <select className="sa-input sa-select" aria-label={p('feature')} value={feature} onChange={e=>setFilter(e.target.value)}>
        <option value="">{p('features')}</option>{features.map(value=><option key={value} value={value}>{cerigaTranslateLabel(value)}</option>)}
      </select>
      <small>{p('coverage')}</small>
    </div>
    <Metrics items={[[p('calls'),d?total:null],[p('sessions'),d?.sessions],[p('time'),d?new Intl.NumberFormat(activeLocale(),{style:'unit',unit:'minute'}).format(Math.round(d.seconds/60)):null],[p('exports'),d?.exports]]}/>
    <div className="up-grid up-usage">
      <Card title={p('daily')} subtitle={period(days)+' · '+reportingZone}>
        {total && d ? <><div className="up-chart" role="img" aria-label={[...byDay].map(([day,count])=>day+' · '+count).join(', ')}>
          {Array.from({length:days},(_,i)=>{const day=date(i), count=byDay.get(day)??0;
            return <span key={day} title={day+' · '+count} style={{height:count/max*100+'%'}}/>;})}
        </div><div className="up-axis"><small>{date(0)}</small><small>{date(days-1)}</small></div></>:<Empty data={d}/>}
      </Card>
      <Card title={p('feature')}>
        {total ? [...byFeature].sort((a,b)=>b[1]-a[1]).map(([name,value])=><div key={name} className="up-bar">
          <div>{cerigaTranslateLabel(name)}<strong>{value}</strong></div><progress max={total} value={value} aria-label={cerigaTranslateLabel(name)}/></div>):<Empty data={d}/>}
      </Card>
    </div>
    <div className="up-grid">
      <Card title={u('builderActivity')} action={<Link className="up-link" to="/superadmin/statistics">{u('openStatistics')}</Link>}>
        <small>{t('adminUsers.builderHelp',{code:r.code})}</small>
        <Facts rows={[[p('drafts'),d?.drafts],[p('packs'),d?.techPacks],[p('quotes'),d?.quotes]]}/>
      </Card>
      <Card title={p('milestones')}><Facts rows={[[u('joined'),joinedLabel(r.joined)],[p('firstDesign'),d?.firstDesign?joinedLabel(d.firstDesign):null],[p('firstOrder'),d?.firstOrder?joinedLabel(d.firstOrder):null]]}/></Card>
    </div>
    <Card title={p('recentCalls')} action={<ExportRows name="ai-calls" headings={headings} rows={recent.map(row=>[row.created_at,row.feature,row.result_code??''])}/>}>
      {recent.length?<div className="up-scroll"><table><Head labels={headings}/><tbody>
        {recent.map((row,i)=><tr key={i}><th scope="row">{stamp(row.created_at)}</th><td>{cerigaTranslateLabel(row.feature)}</td>
          <td><span className={'up-tag'+(row.result_code==='completed'?' up-ok':'')}>{cerigaTranslateLabel(row.result_code||'—')}</span></td></tr>)}
      </tbody></table></div>:<Empty data={d}/>}
    </Card>
  </div>;
}

export function Team({record:r,data:d}:Props) {
  return <div className="up-stack">
    <p className="up-info"><strong>{r.brand||r.name}</strong> {p('teamsHelp')}</p>
    <div className="up-grid up-wide">
      <Card title={p('members')} subtitle={r.brand}><div className="up-scroll"><table>
        <Head labels={[u('user'),u('platformRole'),u('lastActive'),p('drafts'),p('balance'),u('status')]}/>
        <tbody><tr><th scope="row">{r.name}<small>{r.email}</small></th><td>{t('adminUsers.role_'+r.role)}</td>
          <td>{lastActiveLabel(d?.lastActive??r.last_sign_in)}</td><td>{d?.drafts??'—'}</td><td>{n(r.credits)}</td>
          <td><span className={'us-status us-status-'+r.status}>{statusLabel(r.status)}</span></td></tr></tbody>
      </table></div></Card>
      <Card title={u('account')}><Facts rows={[[u('brand'),r.brand],[u('country'),r.country],[u('joined'),joinedLabel(r.joined)]]}/></Card>
    </div>
  </div>;
}

export function Security({record:r,data:d,manage,edit,children}:Props & {manage:Action;edit:Action;children:ReactNode}) {
  const protectedAccount=r.is_superadmin||r.is_you;
  return <div className="up-stack">
    <Metrics items={[[p('provider'),providers(d)],[p('mfa'),mfa(d)],[u('lastSignIn'),lastActiveLabel(r.last_sign_in),r.last_sign_in?stamp(r.last_sign_in):u('neverSignedIn')],[p('admins'),d?.adminActions]]}/>
    <div className="up-grid up-wide">
      <Card title={p('signIns')} subtitle={period(30)}>
        {d?.signIns.length?<ul className="up-logins">{d.signIns.map((at,i)=><li key={i}><time dateTime={at}>{stamp(at)}</time><span className="up-tag up-ok">{u('event_signed_in')}</span></li>)}</ul>:<Empty data={d}/>}
      </Card>
      <Card title={p('actions')}>
        <div className="up-actions">
          <button className="sa-btn sa-btn-outline" onClick={edit}>{u('editProfile')}</button>
          <button className="sa-btn sa-btn-outline" onClick={manage}>{u('manageAccess')}</button>
        </div>
        {!protectedAccount && <div className="up-danger"><h3>{p('danger')}</h3>
          <button className="up-link" onClick={manage}>{t(r.status==='suspended'?'adminUsers.reactivateAccess':'adminUsers.suspendAccess')} · {u('deleteAccount')} →</button>
        </div>}
      </Card>
    </div>
    <Card title={u('accountActivity')}>{children}</Card>
  </div>;
}
