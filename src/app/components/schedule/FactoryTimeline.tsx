import { useMemo, useState } from 'react';
import { count, dayShort, factoryLoad, addDays, fixesFor, garmentKey, garmentLabel, lateLabel, monthEnd, monthLabel, monthStart, orderName, rangeLabel, riskReason, s, type FactoryFacts, type Plan, type PlannedOrder } from '../../lib/schedule';
import { Kpi } from '../dashboard/statisticsParts';
import { Btn, DateChanges, Gantt, StageLegend, type Row, type RowGroup } from './scheduleParts';
import type { MoveDraft, Save } from './MoveOrder';

export function FactoryTimeline({ facts, plan, from, weeks, save, onOpen, onMove, onFinish }: { facts: FactoryFacts; plan: Plan; from: string; weeks: number; save: Save; onOpen: (key: string) => void; onMove: (draft: MoveDraft) => void; onFinish: (key: string) => void }) {
  const [line, setLine] = useState(''), [garment, setGarment] = useState(''), [group, setGroup] = useState<'order' | 'line' | 'garment'>('order'), [busy, setBusy] = useState('');
  const { today } = facts, running = plan.orders.filter(order => order.fact.state !== 'quote'), sewingLines = facts.lines.filter(item => item.area === 'sewing');
  const lineName = (order: PlannedOrder) => facts.lines.find(item => item.id === order.lineId)?.name;
  const risky = running.filter(order => order.risk).sort((a, b) => (b.late ?? 0) - (a.late ?? 0)), late = risky.filter(order => order.risk === 'late');
  // Every suggestion plans the whole factory again, so only the first few late orders get them.
  const fixes = useMemo(() => new Map(plan.orders.filter(order => order.risk === 'late' && order.id).slice(0, 5).map(order => [order.key, fixesFor(facts, plan, order.key)])), [facts, plan]);
  const loadMonth = addDays(today, 21), load = factoryLoad(plan, monthStart(loadMonth), monthEnd(loadMonth)), closure = facts.closures.find(item => item.end >= today), finishing = running.filter(order => order.finish && order.finish <= addDays(today, 30)).length;
  const shown: Row[] = plan.orders.filter(order => (!line || order.lineId === line) && (!garment || garmentKey(order.fact.garment) === garment)).sort((a, b) => Number(a.tentative) - Number(b.tentative) || (a.due ?? a.finish ?? '9').localeCompare(b.due ?? b.finish ?? '9')).map(order => ({ order, facts, line: lineName(order) }));
  const keyOf = (row: Row) => group === 'line' ? row.line ?? s('wholeFactory') : garmentLabel(row.order.fact.garment) || s('unknown');
  const groups: RowGroup[] = group === 'order' ? [{ key: 'all', rows: shown }] : [...new Set(shown.map(keyOf))].map(key => ({ key, title: key, rows: shown.filter(row => keyOf(row) === key) }));
  const garments = [...new Map(plan.orders.filter(order => order.fact.garment).map(order => [garmentKey(order.fact.garment), order.fact.garment])).entries()];
  const act = async (key: string, run: () => Promise<string>) => { setBusy(key); await run(); setBusy(''); };
  return <>
    <div className="st2-kpis sc-kpis">
      <Kpi label={s('kpiOrders')} value={count(running.length)} help={s('units', { count: running.reduce((n, order) => n + (order.fact.units ?? 0), 0), value: count(running.reduce((n, order) => n + (order.fact.units ?? 0), 0)) })} />
      <Kpi label={s('kpiFinishing')} value={count(finishing)} />
      <Kpi label={s('kpiRisk')} value={<span className={risky.length ? 'st2-bad' : ''}>{count(risky.length)}</span>} help={risky.length ? s('seeBelow') : s('allOnTrack')} />
      <Kpi label={s('kpiSewing', { month: monthLabel(loadMonth) })} value={load === null ? '—' : load + '%'} help={sewingLines.length && facts.rules.method === 'lines' ? s('ofLines', { count: sewingLines.length }) : s('monthlyBasis')} />
      <Kpi label={s('kpiClosed')} value={closure ? rangeLabel(closure.start, closure.end) : s('none')} help={closure?.reason} />
    </div>
    <section className="st2-card"><header><div><h2>{s('orders')}</h2><p>{s('dragHelp')}</p></div><div className="sc-filters">
      {facts.rules.method === 'lines' && sewingLines.length > 1 && <select className="sa-input sa-select" aria-label={s('line')} value={line} onChange={event => setLine(event.target.value)}><option value="">{s('allLines')}</option>{sewingLines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
      <select className="sa-input sa-select" aria-label={s('garment')} value={garment} onChange={event => setGarment(event.target.value)}><option value="">{s('allGarments')}</option>{garments.map(([key, name]) => <option key={key} value={key}>{garmentLabel(name)}</option>)}</select>
      <select className="sa-input sa-select" aria-label={s('groupBy')} value={group} onChange={event => setGroup(event.target.value as 'order')}>{(['order', 'line', 'garment'] as const).map(id => <option key={id} value={id}>{s('group_' + id)}</option>)}</select></div></header>
      <StageLegend /><Gantt groups={groups} from={from} weeks={weeks} today={today} onOpen={row => onOpen(row.order.key)} onMove={(row, days) => onMove({ key: row.order.key, startOn: addDays(row.order.movable!.start, days) })} empty={s(plan.orders.length ? 'noOrdersFilter' : 'noOrders')} />
    </section>
    <div className="st2-grid st2-grid-wide sc-below">
      <section className="st2-card"><header><div><h2>{s('atRisk')}{risky.length > 0 && <b className="sc-count">{risky.length}</b>}</h2></div></header>
        {!risky.length ? <p className="st-empty">{s('nothingAtRisk')}</p> : <div className="sc-risks">{risky.map(order => <article key={order.key} className={'is-' + order.risk}><h3>{orderName(order)}{order.late !== null && ' · ' + lateLabel(order.late)}</h3><p>{riskReason(order, facts)}</p>
          {order.id && <div className="sc-actions">{(fixes.get(order.key) ?? []).map(fix => fix.kind === 'overtime'
            ? <Btn key="overtime" disabled={!!busy} onClick={() => void act(order.key, () => save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'overtime', on: fix.day, title: s('overtime') } }, s('overtimeAdded', { date: dayShort(fix.day) })))}>{s('fixOvertime', { date: dayShort(fix.day), count: fix.saves })}</Btn>
            : <Btn key="move" onClick={() => onMove({ key: fix.order, startOn: fix.startOn })}>{s('fixMove', { name: orderName(plan.orders.find(item => item.key === fix.order)!), days: fix.days, count: fix.saves })}</Btn>)}
            {order.risk === 'late' && order.id && !(fixes.get(order.key) ?? []).length && order.movable && <Btn onClick={() => onMove({ key: order.key })}>{s('move')}</Btn>}
            <Btn onClick={() => onFinish(order.key)}>{s('logDate')}</Btn></div>}</article>)}</div>}
        {late.length > 0 && <p className="st2-foot">{s('riskFoot')}</p>}</section>
      <section className="st2-card"><header><div><h2>{s('dateChanges')}</h2><p>{s('dateChangesHelp')}</p></div></header><DateChanges log={facts.log.slice(0, 12)} empty={s('noChanges')} /></section>
    </div></>;
}
