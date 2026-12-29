import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link } from 'react-router';
import { orderLink } from '../../lib/factoryOrderHistory';
import { addDays, count, dayLong, dayShort, isoWeekday, lateLabel, orderName, orderRef, overlaps, s, stageLabel, toDay, weekday, weekLoad, weekStart, workingWeek, type FactoryFacts, type Plan, type PlannedOrder, type PlannedStage, type StageKey } from '../../lib/schedule';
import { STAGE_COLORS } from '../../lib/schedule';
import { Btn, Stepper } from './scheduleParts';
import { PlanArt } from './PlanArt';
import './floor-views.css';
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
    <div className="fv-days">{Array.from({ length: 7 }, (_, index) => addDays(weekStart(day), index)).map(date => <button type="button" key={date} aria-pressed={date === day} aria-label={dayLong(date)} data-off={!week.includes(isoWeekday(toDay(date))) || facts.closures.some(item => date >= item.start && date <= item.end) || undefined} onClick={() => onDay(date)}>{weekday(date)}<b>{Number(date.slice(8))}</b>{date === facts.today && <u />}</button>)}</div>
    {closed && <p className="sc-info">{s('closedToday')}</p>}
    <div className="sc-floor fv-stations">
      {sewing.map(item => { const list = onLine(item.id), load = weekLoad(plan, item.id, weekStart(day)), suggestion = !list.length && !closed ? next(item.id) : undefined;
        return <section className="fv-station" key={item.id} style={{ '--stage': STAGE_COLORS.sewing } as CSSProperties}><header><h2>{item.line?.name ?? s('sewingAll')}</h2><small>{load !== null ? s('bookedWeek', { value: load }) : ''}</small></header>
          {list.map(job => <JobRow key={job.order.key + job.stage.key} job={job} day={day} facts={facts} save={save} canOpen={canOpen} />)}
          {!list.length && <div className="sc-free"><b>{s(closed ? 'closed' : 'nothingScheduled')}</b>{suggestion && <><p>{s('pullForwardHelp', { name: orderName(suggestion), date: dayShort(suggestion.movable!.start) })}</p><Btn onClick={() => onMove({ key: suggestion.key, startOn: day < facts.today ? facts.today : day })}>{s('pullForward')}</Btn></>}</div>}</section>; })}
      {stages.map(key => <section className="fv-station" key={key} style={{ '--stage': STAGE_COLORS[key] } as CSSProperties}><header><h2>{stageLabel(key)}</h2></header>{others.filter(job => job.stage.key === key).map(job => <JobRow key={job.order.key} job={job} day={day} facts={facts} save={save} canOpen={canOpen} />)}</section>)}
    </div>
    <h2 className="fv-title fv-section">{s('dueThisWeek')}</h2>
    {!soon.length ? <p className="fv-help">{s('nothingDue')}</p> : <ul className="fv-soon">{soon.map((item, index) => <li key={index}><PlanArt order={item.order} /><span><b>{item.what}</b><small>{weekday(item.on)} {dayShort(item.on)}{item.order.risk && <> · <em>{item.order.risk === 'blocked' ? s('blocked') : lateLabel(item.order.late)}</em></>}</small></span></li>)}</ul>}
    {deliveries.length > 0 && <><h2 className="fv-title fv-section">{s('deliveriesIn')}</h2><ul className="fv-soon">{deliveries.map(item => <li key={item.id}><time dateTime={item.on}>{weekday(item.on)}<b>{Number(item.on.slice(8))}</b></time><span><b>{item.title}</b><small>{[plan.orders.find(order => order.id === item.orderId)?.fact.name, item.note].filter(Boolean).join(' · ')}</small></span></li>)}</ul></>}
  </div>;
}
function JobRow({ job: { order, stage, target, done }, day, facts, save, canOpen }: { job: Job; day: string; facts: FactoryFacts; save: Save; canOpen: boolean }) {
  const [editing, setEditing] = useState(false), [value, setValue] = useState(''), [busy, setBusy] = useState(false), counts = stage.key !== 'materials', canUpdate = counts && !!order.id && order.fact.state === 'active' && day <= facts.today && day >= addDays(facts.today, -31);
  const submit = async (event: FormEvent) => { event.preventDefault(); setBusy(true); const failed = await save('factory_schedule_progress_save', { p_order: order.id, p_stage: stage.key, p_day: day, p_done: Number(value) }, s('progressSaved')); setBusy(false); if (!failed) setEditing(false); };
  const counted = counts && target > 0 && !stage.partnerId;
  return <article className="fv-job sc-job"><div className="fv-job-top"><PlanArt order={order} />{order.risk === 'late' && <em>{s('late')}</em>}</div><div className="fv-job-in"><b>{orderName(order)}</b><small>{[orderRef(order), stage.partnerId && facts.partners.find(item => item.id === stage.partnerId)?.name].filter(Boolean).join(' · ')}</small>
    {counted && <><p className="fv-count" aria-hidden><strong>{count(done)}</strong>/ {count(target)} · {s('today').toLowerCase()}</p><div className="fv-seam" style={{ '--done': Math.min(100, done / target * 100) + '%' } as CSSProperties}><i /></div><small className="sr-only">{s('piecesToday', { done: count(done), total: count(target) })}</small></>}
    {editing ? <form className="sc-update" onSubmit={submit}><label><span className="sr-only">{s('piecesDone')}</span><input className="sa-input" autoFocus required inputMode="numeric" pattern="[0-9]{1,7}" placeholder={s('piecesDone')} value={value} onChange={event => setValue(event.target.value.replace(/\D/g, '').slice(0, 7))} /></label><button className="sa-btn sa-btn-primary" disabled={busy || !value}>{s('save')}</button><Btn onClick={() => setEditing(false)}>{s('cancel')}</Btn></form>
      : order.id && <div className="sc-actions">{canUpdate && <Btn onClick={() => { setValue(done ? String(done) : ''); setEditing(true); }}>{s('update')}</Btn>}{canOpen && <Link className="sa-btn sa-btn-outline" to={orderLink(order.id)}>{s('photo')}</Link>}</div>}</div></article>;
}
