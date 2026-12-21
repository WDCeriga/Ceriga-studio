import { useState } from 'react';
import { addDays, addMonths, count, dayShort, isoWeekday, lineMonthly, monthEnd, monthLabel, monthStart, overlaps, s, toDay, unitsBetween, weekLoad, workingWeek, type FactoryFacts, type Line, type Plan, type PlannedOrder } from '../../lib/schedule';
import { Btn, Heat, weeksFrom, type HeatRow } from './scheduleParts';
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
  const months = Array.from({ length: 6 }, (_, index) => addMonths(today, index)).map(month => ({ month, ...unitsBetween(facts, plan, monthStart(month), monthEnd(month)) })), top = Math.max(1, ...months.map(item => Math.max(item.possible, item.booked)));
  const overtime = facts.events.filter(item => item.kind === 'overtime' && item.on.slice(0, 7) === today.slice(0, 7)).length, maintenance = facts.events.filter(item => item.kind === 'maintenance' && (item.until ?? item.on) >= today);
  let saturday = addDays(today, 1); while (isoWeekday(toDay(saturday)) !== 6 || facts.events.some(item => item.kind === 'overtime' && item.on === saturday) || facts.closures.some(item => saturday >= item.start && saturday <= item.end)) saturday = addDays(saturday, 1);
  const overtimeOpen = !workingWeek(facts).includes(6) && facts.events.filter(item => item.kind === 'overtime' && item.on.slice(0, 7) === saturday.slice(0, 7)).length < rules.overtime;
  const pencil = async (input: FitInput, order: PlannedOrder) => {
    const title = s('pencilTitle', { units: count(Number(input.units)), garment: input.garment });
    return !await save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'pencil', on: order.start! < today ? today : order.start, title, details: { garment: input.garment, units: Number(input.units), decoration: input.decoration ? [DECORATION_WORDS[input.decoration]] : [] } } }, s('pencilSaved'));
  };
  return <>
    <section className="st2-card sc-gap"><header><div><h2>{s('heatTitle')}</h2><p>{s(rules.method === 'lines' ? 'heatHelp' : 'heatHelpMonthly')}</p></div></header>
      <Heat weeks={list} rows={facts.monthly || rules.method === 'lines' ? rows : []} label={s('heatTitle')} empty={s('noCapacity')} />
      {peaks.length > 0 ? <p className="sc-bottleneck">{s('bottleneck', { line: rows.find(row => row.key === peaks[0].row.key)!.name, date: dayShort(peaks[0].week), value: peaks[0].value })}</p> : (facts.monthly > 0 || rules.method === 'lines') && <p className="st2-foot">{s('noBottleneck', { value: rules.warnOver })}</p>}
    </section>
    <div className="st2-grid st2-grid-wide sc-below"><FitCheck facts={facts} canQuote={canQuote} onPencil={pencil} /><div className="sc-stack">
      <section className="st2-card"><header><div><h2>{s('monthlyUnits')}</h2><p>{s('monthlyUnitsHelp')}</p></div></header><ul className="sc-months">{months.map(item => <li key={item.month}><span>{monthLabel(item.month)}</span><div aria-hidden><i style={{ width: item.possible / top * 100 + '%' }} /><b style={{ width: item.booked / top * 100 + '%' }} className={item.booked > item.possible ? 'is-over' : ''} /></div><small>{count(item.booked)} / {count(item.possible)}</small></li>)}</ul></section>
      <section className="st2-card"><header><div><h2>{s('extraCapacity')}</h2></div></header><dl className="st2-rows">
        <div><dt>{s('saturdayOvertime')}</dt><dd>{overtimeOpen && <Btn disabled={busy} onClick={async () => { setBusy(true); await save('factory_schedule_event_save', { p_id: null, p_event: { kind: 'overtime', on: saturday, title: s('overtime') } }, s('overtimeAdded', { date: dayShort(saturday) })); setBusy(false); }}>{s('addDate', { date: dayShort(saturday) })}</Btn>}{rules.overtime ? s('usedOf', { used: overtime, total: rules.overtime }) : s('overtimeOff')}</dd></div>
        {facts.partners.map(item => <div key={item.id}><dt>{item.name}</dt><dd>{s('partnerDays', { service: s('service_' + item.service), count: item.days })}</dd></div>)}
        {maintenance.map(item => <div key={item.id}><dt>{item.title}</dt><dd>{facts.lines.find(line => line.id === item.lineId)?.name && <small>{facts.lines.find(line => line.id === item.lineId)!.name}</small>}{dayShort(item.on)}{item.halfDay && ' · ' + s('halfDay')}</dd></div>)}
        {rules.method === 'lines' && facts.lines.filter(line => line.area === 'sewing').map(line => <div key={line.id}><dt>{line.name}</dt><dd>{s('perMonth', { value: count(lineMonthly(line, facts)) })}</dd></div>)}</dl></section>
    </div></div></>;
}
