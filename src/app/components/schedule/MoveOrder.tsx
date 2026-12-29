import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router';
import { orderLink } from '../../lib/factoryOrderHistory';
import { addDays, daysBetween, dayLong, dayShort, lateLabel, orderName, orderRef, planFactory, rangeLabel, riskReason, s, stageLabel, weekLoad, weekStart, type FactoryFacts, type Plan } from '../../lib/schedule';
import { Btn, Gantt, Labeled, Modal, StageList, type Row } from './scheduleParts';

export type MoveDraft = { key: string; startOn?: string; lineId?: string | null };
export type Save = (name: string, args: Record<string, unknown>, done: string) => Promise<string>;

/** "Moving: …": everything the move would change, before anything is saved. */
export function MoveOrder({ facts, plan, draft, save, onClose }: { facts: FactoryFacts; plan: Plan; draft: MoveDraft; save: Save; onClose: () => void }) {
  const before = plan.orders.find(order => order.key === draft.key)!, lines = facts.lines.filter(line => line.area === 'sewing');
  const [start, setStart] = useState(() => { const wanted = draft.startOn ?? before.movable!.start; return wanted < facts.today ? facts.today : wanted; }), [line, setLine] = useState(draft.lineId === undefined ? before.fact.lineId ?? '' : draft.lineId ?? ''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const next = useMemo(() => planFactory(facts, { changes: { [draft.key]: { startOn: start, lineId: line || null } } }), [facts, draft.key, start, line]);
  const after = next.orders.find(order => order.key === draft.key)!, days = daysBetween(before.movable!.start, after.movable?.start ?? start), changed = days !== 0 || (line || null) !== before.fact.lineId;
  const affected = next.orders.filter(order => order.key !== draft.key).flatMap(order => { const old = plan.orders.find(item => item.key === order.key)!; return old.finish !== order.finish ? [{ old, order }] : []; });
  const lineName = (id: string | null) => facts.lines.find(item => item.id === id)?.name;
  const rows: Row[] = [after, ...affected.map(item => item.order)].slice(0, 6).map(order => ({ order, facts, line: lineName(order.lineId) }));
  const notes: { tone: 'good' | 'bad' | 'plain'; text: string }[] = [];
  const say = (old: typeof before, now: typeof before) => {
    const values = { name: orderName(now), before: dayShort(old.finish), after: dayShort(now.finish), late: lateLabel(now.late) }, wasLate = (old.late ?? 0) > 0, isLate = (now.late ?? 0) > 0;
    notes.push(!now.finish ? { tone: 'bad', text: s('changeNoRoom', values) } : isLate && !wasLate ? { tone: 'bad', text: s('changeNowLate', values) } : wasLate && !isLate ? { tone: 'good', text: s('changeBack', values) } : { tone: isLate ? 'bad' : 'good', text: s(now.late === null ? 'changeFinishOnly' : 'changeFinish', values) });
  };
  if (changed) { say(before, after); affected.slice(0, 6).forEach(item => say(item.old, item.order)); if (affected.length > 6) notes.push({ tone: 'plain', text: s('changeMore', { count: affected.length - 6 }) }); }
  const sewing = after.stages.find(stage => stage.key === 'sewing' && !stage.done), resource = after.lineId ?? 'factory';
  if (changed && sewing) { const week = weekStart(sewing.start), old = weekLoad(plan, resource, week), now = weekLoad(next, resource, week); if (old !== now) notes.push({ tone: (now ?? 0) >= facts.rules.warnOver ? 'bad' : 'plain', text: s('changeLoad', { line: lineName(after.lineId) ?? s('wholeFactory'), week: dayShort(week), before: old ?? 0, after: now ?? 0 }) }); }
  const begins = after.movable?.start, materials = after.stages.find(stage => stage.key === 'materials' && !stage.done), materialsBefore = before.stages.find(stage => stage.key === 'materials' && !stage.done);
  if (changed && materials && materialsBefore && materials.end < materialsBefore.end) notes.unshift({ tone: 'plain', text: s('materialsBy', { date: dayShort(materials.end) }) });
  // Closed days and full lines push the start on. Say so, instead of seeming to ignore the date.
  if (begins && begins > start) notes.unshift({ tone: 'plain', text: s('firstFree', { asked: dayShort(start), date: dayShort(begins) }) });
  const last = addDays(facts.today, 730), pick = (date: string) => setStart(date < facts.today ? facts.today : date > last ? last : date), from = weekStart(facts.today);
  // From the day work really starts, so a step never lands on the same closed day again.
  const step = (by: number) => pick(addDays(by > 0 ? begins && begins > start ? begins : start : start, by));
  const ends = [...rows.flatMap(row => [row.order.finish, row.order.due])].filter((date): date is string => !!date).sort().at(-1) ?? from, weeks = Math.min(8, Math.max(4, Math.ceil((daysBetween(from, ends) + 8) / 7)));
  const submit = async () => {
    setBusy(true); setError('');
    const failed = await save('factory_schedule_move', { p_order: before.id, p_start: start, p_line: line || null, p_reason: reason.trim(), p_before: before.finish, p_after: after.finish, p_days: days, p_revision: before.fact.revision }, s('moved', { name: orderName(before) }));
    if (failed) { setError(failed); setBusy(false); } else onClose();
  };
  return <Modal wide title={s('moving', { name: orderName(before) })} help={s('movePreview')} busy={busy} error={error} submit={s('saveMove')} disabled={!changed || reason.trim().length < 3} hint={!changed ? s('needChange') : reason.trim().length < 3 ? s('needReason') : undefined} onClose={onClose} onSubmit={() => void submit()}>
    <div className="sc-fields"><Labeled label={s('newStart', { stage: stageLabel(before.movable!.stage) })}><input className="sa-input" type="date" required min={facts.today} max={last} value={start} onChange={event => event.target.value && pick(event.target.value)} /></Labeled>
      <div className="sc-nudge"><Btn disabled={start <= facts.today} onClick={() => step(-1)}><ChevronLeft size={14} aria-hidden />{s('dayEarlier')}</Btn><Btn onClick={() => step(1)}>{s('dayLater')}<ChevronRight size={14} aria-hidden /></Btn></div>
      {facts.rules.method === 'lines' && lines.length > 1 && <Labeled label={s('line')}><select className="sa-input sa-select" value={line} onChange={event => setLine(event.target.value)}><option value="">{s('bestLine')}</option>{lines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Labeled>}</div>
    <p className="sc-drag">{s('dragPreview')}</p>
    <Gantt groups={[{ key: 'preview', rows }]} from={from} weeks={weeks} today={facts.today} only={draft.key} onMove={(_, days) => pick(addDays(begins ?? start, days))} empty="" />
    <StageList order={after} facts={facts} />
    <h3 className="st2-sub">{s('whatChanges')}</h3>
    {notes.length ? <ul className="sc-changes" aria-live="polite">{notes.map((note, index) => <li key={index} className={'is-' + note.tone}>{note.text}</li>)}</ul> : <p className="st-muted">{s('nothingChanges')}</p>}
    <Labeled label={s('reasonSaved')}><input className="sa-input" required minLength={3} maxLength={500} value={reason} placeholder={s('reasonExample')} onChange={event => setReason(event.target.value)} /></Labeled>
    <p className="sc-info"><Info size={14} aria-hidden /><span><b>{s('dueStays')}</b> {s('dueStaysHelp')}</span></p>
  </Modal>;
}

export function FinishDate({ facts, plan, orderKey, save, onClose }: { facts: FactoryFacts; plan: Plan; orderKey: string; save: Save; onClose: () => void }) {
  const order = plan.orders.find(item => item.key === orderKey)!, [date, setDate] = useState(order.finish && order.finish > facts.today ? order.finish : facts.today), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async () => {
    setBusy(true); setError('');
    const failed = await save('factory_schedule_finish', { p_order: order.id, p_finish: date, p_reason: reason.trim(), p_before: order.finish }, s('finishLogged', { name: orderName(order) }));
    if (failed) { setError(failed); setBusy(false); } else onClose();
  };
  return <Modal title={s('logDate')} help={s('logDateHelp', { name: orderName(order) })} busy={busy} error={error} submit={s('saveDate')} disabled={reason.trim().length < 3} onClose={onClose} onSubmit={() => void submit()}>
    <Labeled label={s('finishDate')} hint={order.due ? s('dueOn', { date: dayLong(order.due) }) + ' · ' + lateLabel(daysBetween(order.due, date)) : undefined}><input className="sa-input" type="date" required min={facts.today} value={date} onChange={event => setDate(event.target.value)} /></Labeled>
    <Labeled label={s('reasonSaved')}><input className="sa-input" required minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></Labeled>
    <p className="sc-info"><Info size={14} aria-hidden /><span><b>{s('dueStays')}</b> {s('dueStaysHelp')}</span></p>
  </Modal>;
}

/** Click on a bar: dates, risk and what can be done. */
export function OrderDetails({ facts, plan, orderKey, canOpen, onMove, onFinish, onClose }: { facts: FactoryFacts; plan: Plan; orderKey: string; canOpen: boolean; onMove?: () => void; onFinish?: () => void; onClose: () => void }) {
  const order = plan.orders.find(item => item.key === orderKey)!;
  return <Modal title={orderName(order)} help={[orderRef(order), facts.lines.find(line => line.id === order.lineId)?.name].filter(Boolean).join(' · ') || undefined} onClose={onClose}>
    {order.risk && <p className="sc-alert">{order.risk !== 'blocked' && lateLabel(order.late) + ' · '}{riskReason(order, facts)}</p>}
    <dl className="st2-rows">{order.stages.map((stage, index) => <div key={index}><dt>{stageLabel(stage.key)}</dt><dd>{stage.partnerId && <small>{facts.partners.find(item => item.id === stage.partnerId)?.name}</small>}{stage.done && <small>{s('done')}</small>}{rangeLabel(stage.start, stage.end)}</dd></div>)}
      <div><dt>{s('finishes')}</dt><dd>{order.finish ? dayLong(order.finish) : s('unknown')}</dd></div><div><dt>{s('dueDate')}</dt><dd>{order.due ? <><small>{lateLabel(order.late)}</small>{dayLong(order.due)}</> : s('noDue')}</dd></div></dl>
    {order.estimate && <p className="st2-foot">{s('estimateNote')}</p>}
    <div className="sc-actions">{onMove && order.movable && <Btn kind="primary" onClick={onMove}>{s('move')}</Btn>}{onFinish && <Btn onClick={onFinish}>{s('logDate')}</Btn>}{canOpen && order.id && <Link className="sa-btn sa-btn-outline" to={orderLink(order.id)}>{s('openOrder')}</Link>}</div>
  </Modal>;
}
