import { useState, type CSSProperties } from 'react';
import { addDays, addMonths, count, dayShort, isoWeekday, monthEnd, monthLabel, monthStart, orderName, overlaps, s, STAGE_COLORS, stageLabel, toDay, unitsBetween, weekLoad, workingWeek, type FactoryFacts, type Line, type Plan, type PlannedOrder } from '../../lib/schedule';
import { Btn, weeksFrom, type HeatRow } from './scheduleParts';
import './floor-views.css';
import './plan-board.css';
import { FitCheck, DECORATION_WORDS, type FitInput } from './FitCheck';
import type { Save } from './MoveOrder';

export const lineHelp = (line: Line, partner?: string) => partner ? s('atPartner', { name: partner }) : [line.machines && s('machinesCount', { count: line.machines }), line.shifts > 0 && line.area === 'sewing' && s('shiftsCount', { count: line.shifts }), line.dailyUnits && s('perDay', { value: count(line.dailyUnits) })].filter(Boolean).join(' · ');
/** One row per line and area. Work at a partner has no percentage: it counts the orders there. */
export function heatRows(facts: FactoryFacts, plan: Plan, weeks: string[]): HeatRow[] {
  return plan.resources.map(item => {
    const partner = facts.partners.find(entry => entry.id === item.line?.partnerId);
    return { key: item.id, name: item.line?.name ?? s('wholeFactory'), help: item.line ? lineHelp(item.line, partner?.name) : s('perMonth', { value: count(facts.monthly) }), values: weeks.map(week => {
      if (!partner) return { value: weekLoad(plan, item.id, week) };
      const orders = plan.orders.filter(order => !order.tentative && order.stages.some(stage => stage.partnerId === partner.id && overlaps(stage.start, stage.end, week, addDays(week, 6)))).length;
      return { value: null, text: orders ? s('ordersCount', { count: orders }) : '·' };
    }) };
  });
}
export function FactoryCapacity({ facts, plan, from, weeks, canQuote, save }: { facts: FactoryFacts; plan: Plan; from: string; weeks: number; canQuote: boolean; save: Save }) {
  const [busy, setBusy] = useState(false), list = weeksFrom(from, weeks), rows = heatRows(facts, plan, list), { today, rules } = facts;
  const peaks = rows.flatMap(row => row.values.map((cell, index) => ({ row, week: list[index], value: cell.value ?? -1 }))).filter(item => item.value >= rules.warnOver).sort((a, b) => b.value - a.value || a.week.localeCompare(b.week));
  const months = Array.from({ length: 6 }, (_, index) => addMonths(today, index)).map(month => ({ month, ...unitsBetween(facts, plan, monthStart(month), monthEnd(month)) }));
  const overtime = facts.events.filter(item => item.kind === 'overtime' && item.on.slice(0, 7) === today.slice(0, 7)).length, maintenance = facts.events.filter(item => item.kind === 'maintenance' && (item.until ?? item.on) >= today);
  let saturday = addDays(today, 1); while (isoWeekday(toDay(saturday)) !== 6 || facts.events.some(item => item.kind === 'overtime' && item.on === saturday) || facts.closures.some(item => saturday >= item.start && saturday <= item.end)) saturday = addDays(saturday, 1);
  const overtimeOpen = !workingWeek(facts).includes(6) && facts.events.filter(item => item.kind === 'overtime' && item.on.slice(0, 7) === saturday.slice(0, 7)).length < rules.overtime;
  const pencil = async (input: FitInput, order: PlannedOrder) => {
    const title = s('pencilTitle', { units: count(Number(input.units)), garment: input.garment });
    return !await save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'pencil', on: order.start! < today ? today : order.start, title, details: { garment: input.garment, units: Number(input.units), decoration: input.decoration ? [DECORATION_WORDS[input.decoration]] : [] } } }, s('pencilSaved'));
  };
  const open = facts.monthly > 0 || rules.method === 'lines', extra = s('overtimeOff');
  /** The orders on one line in one week, with the stage they are in there. */
  const working = (id: string, week: string) => { const line = facts.lines.find(item => item.id === id), area = plan.resources.find(item => item.id === id)?.area;
    return plan.orders.flatMap(order => { const stage = order.tentative ? undefined : order.stages.find(item => !item.done && overlaps(item.start, item.end, week, addDays(week, 6)) && (item.lineId ? item.lineId === id : line?.partnerId ? item.partnerId === line.partnerId : item.key === area && !item.partnerId)); return stage ? [{ order, stage: stage.key }] : []; }); };
  return <>
    <h2 className="fv-title">{s('heatTitle')}</h2><p className="fv-help">{s(rules.method === 'lines' ? 'heatHelp' : 'heatHelpMonthly')}</p>
    {!open || !rows.length ? <p className="st-empty">{s('noCapacity')}</p> : <div className="cb sc-heat" role="table" aria-label={s('heatTitle')} style={{ '--weeks': weeks } as CSSProperties}><div className="cb-in">
      <div className="cb-row cb-weeks" role="row"><span role="columnheader">{s('line')}</span>{list.map(week => <span role="columnheader" key={week} data-now={week <= today && today <= addDays(week, 6) || undefined}>{dayShort(week)}</span>)}</div>
      {rows.map(row => <div className="cb-row" role="row" key={row.key}><header role="rowheader"><h3>{row.name}</h3><small>{row.help}</small></header>
        {row.values.map((cell, index) => { const jobs = working(row.key, list[index]), value = cell.value, label = cell.text ?? (value === null ? s('closed') : value + '%');
          return <div role="cell" key={list[index]} className="cb-cell" data-closed={!cell.text && value === null || undefined} data-load={value === null ? undefined : value >= 95 ? 'full' : value >= 70 ? 'mid' : 'low'} data-tip={[row.name + ' · ' + label, ...jobs.map(job => orderName(job.order) + ' · ' + stageLabel(job.stage))].join('\n')}>
            <small>{label !== '·' && <b>{label}</b>}</small>{value !== null && <i><u style={{ width: Math.min(100, value) + '%' }} /></i>}
            {jobs.slice(0, 2).map(job => <span key={job.order.key} className="cb-job" style={{ '--stage': STAGE_COLORS[job.stage] } as CSSProperties}>{orderName(job.order)}</span>)}{jobs.length > 2 && <small>+{jobs.length - 2}</small>}</div>; })}</div>)}</div></div>}
    {peaks.length > 0 ? <p className="fv-say sc-bottleneck">{s('bottleneck', { line: rows.find(row => row.key === peaks[0].row.key)!.name, date: dayShort(peaks[0].week), value: peaks[0].value })}</p> : open && <p className="fv-say">{s('noBottleneck', { value: rules.warnOver })}</p>}
    <div className="fv-two"><FitCheck facts={facts} canQuote={canQuote} onPencil={pencil} /><div>
      <h2 className="fv-title">{s('monthlyUnits')}</h2><p className="fv-help">{s('monthlyUnitsHelp')}</p>
      <ul className="fv-months">{months.map(item => <li key={item.month} data-tip={monthLabel(item.month) + '\n' + count(item.booked) + ' / ' + count(item.possible)}><div aria-hidden><i style={{ height: Math.min(100, item.booked / Math.max(1, item.possible) * 100) + '%' }} className={item.booked > item.possible ? 'is-over' : ''} /></div><b>{monthLabel(item.month)}</b><small>{count(item.booked)}<br />/ {count(item.possible)}</small></li>)}</ul>
      <h2 className="fv-title fv-section">{s('extraCapacity')}</h2><dl className="fv-extra">
        <div><dt>{s('saturdayOvertime')}</dt><dd>{overtimeOpen && <Btn disabled={busy} onClick={async () => { setBusy(true); await save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'overtime', on: saturday, title: s('overtime') } }, s('overtimeAdded', { date: dayShort(saturday) })); setBusy(false); }}>{s('addDate', { date: dayShort(saturday) })}</Btn>}{rules.overtime ? s('usedOf', { used: overtime, total: rules.overtime }) : extra}</dd></div>
        {facts.partners.map(item => <div key={item.id}><dt>{item.name}</dt><dd>{s('partnerDays', { service: s('service_' + item.service), count: item.days })}</dd></div>)}
        {maintenance.map(item => <div key={item.id}><dt>{item.title}</dt><dd>{facts.lines.find(line => line.id === item.lineId)?.name && <small>{facts.lines.find(line => line.id === item.lineId)!.name}</small>}{dayShort(item.on)}{item.halfDay && ' · ' + s('halfDay')}</dd></div>)}</dl>
    </div></div></>;
}
