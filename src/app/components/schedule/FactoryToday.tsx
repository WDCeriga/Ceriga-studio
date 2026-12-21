import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { orderLink } from '../../lib/factoryOrderHistory';
import { addDays, count, dayLong, dayShort, isoWeekday, lateLabel, orderName, orderRef, overlaps, s, stageLabel, toDay, weekday, weekLoad, weekStart, workingWeek, type FactoryFacts, type Plan, type PlannedOrder, type PlannedStage, type StageKey } from '../../lib/schedule';
import { Meter } from '../dashboard/statisticsParts';
import { Btn, Stepper } from './scheduleParts';
import type { MoveDraft, Save } from './MoveOrder';

const STAGE: StageKey[] = ['materials', 'cutting', 'sewing', 'printing', 'embroidery', 'washes', 'finishing', 'qc', 'pack'];
type Job = { order: PlannedOrder; stage: PlannedStage; target: number; done: number };
export function FactoryToday({ facts, plan, day, floor, save, canOpen, onDay, onMove, onLeaveFloor }: { facts: FactoryFacts; plan: Plan; day: string; floor: boolean; save: Save; canOpen: boolean; onDay: (day: string) => void; onMove: (draft: MoveDraft) => void; onLeaveFloor: () => void }) {
  const root = useRef<HTMLDivElement>(null), week = workingWeek(facts);
  useEffect(() => {
    if (!floor) return;
    // Full screen is a nicety: where the browser refuses it, the larger layout still shows.
    void root.current?.requestFullscreen?.().catch(() => undefined);
    const left = () => { if (!document.fullscreenElement) onLeaveFloor(); };
    document.addEventListener('fullscreenchange', left);
    return () => { document.removeEventListener('fullscreenchange', left); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  }, [floor]); // eslint-disable-line react-hooks/exhaustive-deps
  const closed = facts.closures.some(item => day >= item.start && day <= item.end) || (!week.includes(isoWeekday(toDay(day))) && !facts.events.some(item => item.kind === 'overtime' && item.on === day));
  const jobs: Job[] = plan.orders.filter(order => !order.tentative).flatMap(order => order.stages.filter(stage => !stage.done && overlaps(stage.start, stage.end, day, day)).map(stage => {
    const days = Array.from({ length: Math.max(1, toDay(stage.end) - toDay(stage.start) + 1) }, (_, index) => addDays(stage.start, index)).filter(date => week.includes(isoWeekday(toDay(date)))).length || 1;
    return { order, stage, target: plan.target(order.key, stage.key, day) || Math.ceil((stage.units ?? 0) / days), done: order.fact.progress.find(item => item.stage === stage.key && item.on === day)?.done ?? 0 };
  }));
  const sewing = plan.resources.filter(item => item.area === 'sewing'), others = jobs.filter(job => job.stage.key !== 'sewing'), stages = [...new Set(others.map(job => job.stage.key))].sort((a, b) => STAGE.indexOf(a) - STAGE.indexOf(b));
  const onLine = (id: string) => jobs.filter(job => job.stage.key === 'sewing' && (job.stage.lineId ?? 'factory') === id);
  const next = (id: string) => plan.orders.filter(order => order.id && !order.tentative && order.movable && ['cutting', 'materials', 'sewing'].includes(order.movable.stage) && order.movable.start > day && (order.lineId ?? 'factory') === id).sort((a, b) => a.movable!.start.localeCompare(b.movable!.start))[0];
  const soon = plan.orders.filter(order => !order.tentative).flatMap(order => [...(order.due && order.due >= facts.today && order.due <= addDays(facts.today, 7) ? [{ on: order.due, what: s('dueWhat', { name: orderName(order) }), who: orderRef(order), order }] : []), ...(order.finish && order.finish !== order.due && order.finish >= facts.today && order.finish <= addDays(facts.today, 7) ? [{ on: order.finish, what: s('shipsWhat', { name: orderName(order) }), who: orderRef(order), order }] : [])]).sort((a, b) => a.on.localeCompare(b.on));
  const deliveries = facts.events.filter(item => item.kind === 'delivery' && item.on >= facts.today && item.on <= addDays(facts.today, 21));
  return <div ref={root} className={'sc-today-view' + (floor ? ' sa-portal st2 is-floor' : '')}>
    <div className="sc-day-head"><Stepper text={day === facts.today ? s('todayDate', { date: dayLong(day) }) : dayLong(day)} back={s('previousDay')} next={s('nextDay')} onBack={() => onDay(addDays(day, -1))} onNext={() => onDay(addDays(day, 1))} onToday={day === facts.today ? undefined : () => onDay(facts.today)} />{floor && <Btn onClick={onLeaveFloor}>{s('leaveFloor')}</Btn>}</div>
    {closed && <p className="sc-info">{s('closedToday')}</p>}
    <div className="sc-floor">
      {sewing.map(item => { const list = onLine(item.id), load = weekLoad(plan, item.id, weekStart(day)), suggestion = !list.length && !closed ? next(item.id) : undefined;
        return <section className="st2-card" key={item.id}><header><div><h2>{item.line?.name ?? s('sewingAll')}</h2><p>{[item.line?.lead && s('leadName', { name: item.line.lead }), item.line && s('shiftsCount', { count: item.line.shifts })].filter(Boolean).join(' · ')}</p></div>{load !== null && <span className="sc-load">{s('bookedWeek', { value: load })}</span>}</header>
          {list.map(job => <JobRow key={job.order.key + job.stage.key} job={job} day={day} facts={facts} save={save} canOpen={canOpen} />)}
          {!list.length && <div className="sc-free"><b>{s(closed ? 'closed' : 'nothingScheduled')}</b>{suggestion && <><p>{s('pullForwardHelp', { name: orderName(suggestion), date: dayShort(suggestion.movable!.start) })}</p><Btn onClick={() => onMove({ key: suggestion.key, startOn: day < facts.today ? facts.today : day })}>{s('pullForward')}</Btn></>}</div>}</section>; })}
      {stages.map(key => <section className="st2-card" key={key}><header><div><h2>{stageLabel(key)}</h2></div></header>{others.filter(job => job.stage.key === key).map(job => <JobRow key={job.order.key} job={job} day={day} facts={facts} save={save} canOpen={canOpen} />)}</section>)}
    </div>
    <div className="st2-grid st2-grid-wide sc-below"><section className="st2-card"><header><div><h2>{s('dueThisWeek')}</h2></div></header>{!soon.length ? <p className="st-empty">{s('nothingDue')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr>{['when', 'what', 'who', 'status'].map(key => <th key={key} scope="col">{s('col_' + key)}</th>)}</tr></thead><tbody>{soon.map((item, index) => <tr key={index}><th scope="row">{weekday(item.on)} {dayShort(item.on)}</th><td>{item.what}</td><td>{item.who}</td><td><span className={'st2-tag st2-tag-' + (item.order.risk === 'late' || item.order.risk === 'blocked' ? 'bad' : item.order.risk === 'tight' ? 'warn' : 'good')}>{item.order.risk === 'blocked' ? s('blocked') : item.order.risk ? lateLabel(item.order.late) : s('onTrack')}</span></td></tr>)}</tbody></table></div>}</section>
      <section className="st2-card"><header><div><h2>{s('deliveriesIn')}</h2></div></header>{!deliveries.length ? <p className="st-empty">{s('noDeliveries')}</p> : <ul className="sc-list">{deliveries.map(item => <li key={item.id}><b>{dayShort(item.on)}</b><span>{item.title}<small>{[plan.orders.find(order => order.id === item.orderId)?.fact.name, item.note].filter(Boolean).join(' · ')}</small></span></li>)}</ul>}</section></div>
  </div>;
}
function JobRow({ job: { order, stage, target, done }, day, facts, save, canOpen }: { job: Job; day: string; facts: FactoryFacts; save: Save; canOpen: boolean }) {
  const [editing, setEditing] = useState(false), [value, setValue] = useState(''), [busy, setBusy] = useState(false), counts = stage.key !== 'materials', canUpdate = counts && !!order.id && order.fact.state === 'active' && day <= facts.today && day >= addDays(facts.today, -31);
  const submit = async (event: FormEvent) => { event.preventDefault(); setBusy(true); const failed = await save('factory_schedule_progress_save', { p_order: order.id, p_stage: stage.key, p_day: day, p_done: Number(value) }, s('progressSaved')); setBusy(false); if (!failed) setEditing(false); };
  return <article className="sc-job"><div><b>{orderName(order)}</b>{order.risk === 'late' && <span className="st2-tag st2-tag-bad">{s('late')}</span>}</div><small>{[stageLabel(stage.key), orderRef(order), stage.partnerId && facts.partners.find(item => item.id === stage.partnerId)?.name].filter(Boolean).join(' · ')}</small>
    {counts && target > 0 && !stage.partnerId && <><Meter value={done / target * 100} /><small>{s('piecesToday', { done: count(done), total: count(target) })}</small></>}
    {editing ? <form className="sc-update" onSubmit={submit}><label><span className="sr-only">{s('piecesDone')}</span><input className="sa-input" autoFocus required inputMode="numeric" pattern="[0-9]{1,7}" placeholder={s('piecesDone')} value={value} onChange={event => setValue(event.target.value.replace(/\D/g, '').slice(0, 7))} /></label><button className="sa-btn sa-btn-primary" disabled={busy || !value}>{s('save')}</button><Btn onClick={() => setEditing(false)}>{s('cancel')}</Btn></form>
      : order.id && <div className="sc-actions">{canUpdate && <Btn onClick={() => { setValue(done ? String(done) : ''); setEditing(true); }}>{s('update')}</Btn>}{canOpen && <Link className="sa-btn sa-btn-outline" to={orderLink(order.id)}>{s('photo')}</Link>}</div>}</article>;
}
