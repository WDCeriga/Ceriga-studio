import { useMemo, useState } from 'react';
import { count, dayShort, factoryLoad, addDays, fixesFor, garmentKey, garmentLabel, lateLabel, monthEnd, monthLabel, monthStart, orderName, rangeLabel, riskReason, s, type FactoryFacts, type Plan, type PlannedOrder } from '../../lib/schedule';
import { ChevronRight } from 'lucide-react';
import { floorText } from '../manufacturer/floor/floorText';
import { PlanBoard, type BoardGroup } from './PlanBoard';
import { Btn, DateChanges } from './scheduleParts';
import type { MoveDraft, Save } from './MoveOrder';

export function FactoryTimeline({ facts, plan, from, weeks, save, onOpen, onMove, onFinish }: { facts: FactoryFacts; plan: Plan; from: string; weeks: number; save: Save; onOpen: (key: string) => void; onMove: (draft: MoveDraft) => void; onFinish: (key: string) => void }) {
  const [line, setLine] = useState(''), [garment, setGarment] = useState(''), [group, setGroup] = useState<'order' | 'line' | 'garment'>('order'), [show, setShow] = useState<'all' | 'late' | 'quotes'>('all'), [busy, setBusy] = useState('');
  const { today } = facts, running = plan.orders.filter(order => order.fact.state !== 'quote'), sewingLines = facts.lines.filter(item => item.area === 'sewing');
  const lineName = (order: PlannedOrder) => facts.lines.find(item => item.id === order.lineId)?.name;
  const risky = running.filter(order => order.risk).sort((a, b) => (b.late ?? 0) - (a.late ?? 0));
  // Every suggestion plans the whole factory again, so only the first few late orders get them.
  const fixes = useMemo(() => new Map(plan.orders.filter(order => order.risk === 'late' && order.id).slice(0, 5).map(order => [order.key, fixesFor(facts, plan, order.key)])), [facts, plan]);
  const quotes = plan.orders.filter(order => order.fact.state === 'quote').length;
  const shown = plan.orders.filter(order => (!line || order.lineId === line) && (!garment || garmentKey(order.fact.garment) === garment) && (show === 'all' || (show === 'late' ? Boolean(order.risk) && order.fact.state !== 'quote' : order.fact.state === 'quote'))).sort((a, b) => Number(a.tentative) - Number(b.tentative) || (a.due ?? a.finish ?? '9').localeCompare(b.due ?? b.finish ?? '9'));
  const keyOf = (order: PlannedOrder) => group === 'line' ? lineName(order) ?? s('wholeFactory') : garmentLabel(order.fact.garment) || s('unknown');
  const groups: BoardGroup[] = group === 'order' ? [{ key: 'all', orders: shown }] : [...new Set(shown.map(keyOf))].map(key => ({ key, title: key, orders: shown.filter(order => keyOf(order) === key) }));
  const garments = [...new Map(plan.orders.filter(order => order.fact.garment).map(order => [garmentKey(order.fact.garment), order.fact.garment])).entries()];
  const act = async (key: string, run: () => Promise<string>) => { setBusy(key); await run(); setBusy(''); };
  const below = (order: PlannedOrder) => order.risk && order.fact.state !== 'quote' && <><p>{riskReason(order, facts)}</p>{order.id && <>{(fixes.get(order.key) ?? []).map(fix => fix.kind === 'overtime'
            ? <Btn key="overtime" disabled={!!busy} onClick={() => void act(order.key, () => save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'overtime', on: fix.day, title: s('overtime') } }, s('overtimeAdded', { date: dayShort(fix.day) })))}>{s('fixOvertime', { date: dayShort(fix.day), count: fix.saves })}</Btn>
            : <Btn key="move" onClick={() => onMove({ key: fix.order, startOn: fix.startOn })}>{s('fixMove', { name: orderName(plan.orders.find(item => item.key === fix.order)!), days: fix.days, count: fix.saves })}</Btn>)}
            {order.risk === 'late' && order.id && !(fixes.get(order.key) ?? []).length && order.movable && <Btn onClick={() => onMove({ key: order.key })}>{s('move')}</Btn>}
            <Btn onClick={() => onFinish(order.key)}>{s('logDate')}</Btn></>}</>;
  return <>
    <div className="or-bar"><div className="or-pills">{([['all', 'planAll', plan.orders.length], ['late', 'planLate', risky.length], ['quotes', 'planQuotes', quotes]] as const).map(([id, label, total]) => <button type="button" key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{floorText(label)}<b>{total}</b></button>)}</div><div className="sc-filters">
      {facts.rules.method === 'lines' && sewingLines.length > 1 && <select className="sa-input sa-select" aria-label={s('line')} value={line} onChange={event => setLine(event.target.value)}><option value="">{s('allLines')}</option>{sewingLines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
      <select className="sa-input sa-select" aria-label={s('garment')} value={garment} onChange={event => setGarment(event.target.value)}><option value="">{s('allGarments')}</option>{garments.map(([key, name]) => <option key={key} value={key}>{garmentLabel(name)}</option>)}</select>
      <select className="sa-input sa-select" aria-label={s('groupBy')} value={group} onChange={event => setGroup(event.target.value as 'order')}>{(['order', 'line', 'garment'] as const).map(id => <option key={id} value={id}>{s('group_' + id)}</option>)}</select></div></div>
    <PlanBoard facts={facts} late={risky} onLate={() => setShow('late')} groups={groups} from={from} weeks={weeks} load={(start, end) => factoryLoad(plan, start, end)} onOpen={onOpen} onMove={(order, days) => onMove({ key: order.key, startOn: addDays(order.movable!.start, days) })} fixes={below} empty={s(plan.orders.length ? 'noOrdersFilter' : 'noOrders')} />
    <details className="or-log"><summary><ChevronRight aria-hidden />{s('dateChanges')}</summary><DateChanges log={facts.log.slice(0, 12)} empty={s('noChanges')} /></details></>;
}
