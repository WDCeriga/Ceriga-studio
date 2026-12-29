import { useState, type CSSProperties } from 'react';
import { garmentType } from '../../lib/ordersBoard';
import { GarmentArt } from '../orders/board/parts';
import { addDays, count, dayLong, isoWeekday, monthEnd, monthLabel, monthStart, orderName, overlaps, rangeLabel, s, stageLabel, STAGE_COLORS, toDay, weekday, weekStart, workingWeek, type FactoryFacts, type Plan, type ScheduleEvent } from '../../lib/schedule';
import { Btn, Labeled, Modal } from './scheduleParts';
import type { Save } from './MoveOrder';

type Chip = { key: string; text: string; color?: string; tone?: string; order?: string; start?: boolean };
/** One ribbon per order in a week: its stages cut to the days of that week, soonest due first. */
export function weekRibbons(plan: Plan, week: string[]) {
  const [from, to] = [week[0]!, week[6]!];
  return plan.orders.filter(order => order.stages.some(stage => overlaps(stage.start, stage.end, from, to))).map(order => ({ order, parts: order.stages.flatMap((stage, index) => !overlaps(stage.start, stage.end, from, to) ? [] : [{ key: stage.key, start: stage.start, end: stage.end,
    from: Math.max(0, week.indexOf(stage.start)), to: stage.end > to ? 6 : week.indexOf(stage.end), opens: index === 0 && stage.start >= from, closes: index === order.stages.length - 1 && stage.end <= to }]) }));
}
export function dayChips(facts: FactoryFacts, plan: Plan, day: string): Chip[] {
  const chips: Chip[] = facts.closures.filter(item => item.start <= day && item.end >= day).map(item => ({ key: item.id, text: item.reason || s('closed'), tone: 'closed' }));
  for (const item of facts.events) if (item.kind !== 'pencil' && item.on <= day && (item.until ?? item.on) >= day) chips.push({ key: item.id, text: s('chip_' + item.kind, { name: item.title }) + (item.halfDay ? ' · ' + s('halfDay') : ''), tone: item.kind, order: item.orderId ?? undefined });
  for (const order of plan.orders) {
    if (order.finish === day) chips.push({ key: order.key + 'ship', text: s(order.late && order.late > 0 ? 'chipShipsLate' : 'chipShips', { name: orderName(order), count: order.late ?? 0 }), color: STAGE_COLORS.pack, tone: order.late && order.late > 0 ? 'late' : order.tentative ? 'quote' : undefined, order: order.key });
    if (!order.tentative) for (const stage of order.stages) if (stage.start === day && ['cutting', 'sewing', 'finishing', 'qc'].includes(stage.key)) chips.push({ key: order.key + stage.key, text: s('chipStarts', { stage: stageLabel(stage.key), name: orderName(order) }), color: STAGE_COLORS[stage.key], order: order.key, start: true });
    if (order.due === day) chips.push({ key: order.key + 'due', text: s('chipDue', { name: orderName(order) }), tone: 'due', order: order.key });
  }
  return chips;
}

type Kind = 'closure' | 'delivery' | 'visit' | 'maintenance' | 'overtime';
export function EntryDialog({ facts, plan, entry, day, save, onClose }: { facts: FactoryFacts; plan: Plan; entry?: ScheduleEvent; day?: string; save: Save; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>(entry ? entry.kind as Kind : 'closure'), [on, setOn] = useState(entry?.on ?? (day && day >= facts.today ? day : facts.today)), [until, setUntil] = useState(entry?.until ?? ''), [title, setTitle] = useState(entry?.title ?? ''), [note, setNote] = useState(entry?.note ?? ''), [order, setOrder] = useState(entry?.orderId ?? ''), [line, setLine] = useState(entry?.lineId ?? ''), [half, setHalf] = useState(entry?.halfDay ?? false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async () => {
    setBusy(true); setError('');
    const failed = kind === 'closure' ? await save('save_calendar_availability', { p_ranges: [{ start: on, end: until || on }], p_reason: title.trim(), p_id: null, p_revision: null, p_remove: false }, s('entrySaved'))
      : await save('factory_schedule_event_save', { p_id: entry?.id ?? null, p_event: { kind, on, until: until && until > on ? until : null, title: title.trim() || s('kind_' + kind), note: note.trim(), orderId: kind === 'delivery' || kind === 'visit' ? order || null : null, lineId: kind === 'maintenance' ? line || null : null, halfDay: kind === 'maintenance' && half } }, s('entrySaved'));
    if (failed) { setError(failed); setBusy(false); } else onClose();
  };
  return <Modal title={s(entry ? 'editEntry' : 'addEntry')} help={s('addEntryHelp')} busy={busy} error={error} submit={s('save')} onClose={onClose} onSubmit={() => void submit()}>
    <div className="sc-fields">{!entry && <Labeled label={s('kind')}><select className="sa-input sa-select" value={kind} onChange={event => setKind(event.target.value as Kind)}>{(['closure', 'delivery', 'visit', 'maintenance', ...(facts.rules.overtime ? ['overtime'] : [])] as Kind[]).map(id => <option key={id} value={id}>{s('kind_' + id)}</option>)}</select></Labeled>}
      <Labeled label={s(kind === 'closure' ? 'reason' : 'what')}><input className="sa-input" required={kind === 'closure' || kind === 'delivery'} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></Labeled>
      <Labeled label={s(kind === 'closure' || kind === 'maintenance' ? 'from' : 'date')}><input className="sa-input" type="date" required min={facts.today} value={on} onChange={event => setOn(event.target.value)} /></Labeled>
      {(kind === 'closure' || kind === 'maintenance') && <Labeled label={s('until')}><input className="sa-input" type="date" min={on} value={until} onChange={event => setUntil(event.target.value)} /></Labeled>}
      {(kind === 'delivery' || kind === 'visit') && <Labeled label={s('forOrder')} hint={kind === 'delivery' ? s('deliveryHint') : undefined}><select className="sa-input sa-select" value={order} onChange={event => setOrder(event.target.value)}><option value="">{s('noOrder')}</option>{plan.orders.filter(item => item.id).map(item => <option key={item.key} value={item.id!}>{orderName(item)}</option>)}</select></Labeled>}
      {kind === 'maintenance' && <><Labeled label={s('line')}><select className="sa-input sa-select" value={line} onChange={event => setLine(event.target.value)}><option value="">{s('wholeFactory')}</option>{facts.lines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Labeled><label className="sc-check"><input type="checkbox" checked={half} onChange={event => setHalf(event.target.checked)} />{s('halfDay')}</label></>}
      {kind !== 'closure' && <Labeled label={s('note')}><input className="sa-input" maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></Labeled>}</div>
  </Modal>;
}

export function FactoryMonth({ facts, plan, month, save, onAdd, onOpen }: { facts: FactoryFacts; plan: Plan; month: string; save: Save; onAdd: (day?: string, entry?: ScheduleEvent) => void; onOpen: (key: string) => void }) {
  const first = weekStart(monthStart(month)), last = addDays(weekStart(monthEnd(month)), 6), days: string[] = [], [open, setOpen] = useState(''), [busy, setBusy] = useState(''), week = workingWeek(facts), from = monthStart(month), to = monthEnd(month);
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  const closed = (day: string) => facts.closures.some(item => day >= item.start && day <= item.end), overtime = (day: string) => facts.events.some(item => item.kind === 'overtime' && item.on === day), working = (day: string) => !closed(day) && (week.includes(isoWeekday(toDay(day))) || overtime(day));
  const inside = days.filter(day => day >= from && day <= to), ships = plan.orders.filter(order => !order.tentative && order.finish && order.finish >= from && order.finish <= to), events = facts.events.filter(item => item.kind !== 'pencil' && overlaps(item.on, item.until ?? item.on, from, addDays(to, 31))), closures = facts.closures.filter(item => overlaps(item.start, item.end, from, addDays(to, 60)));
  const remove = async (key: string, run: () => Promise<string>) => { setBusy(key); await run(); setBusy(''); };
  const chip = (item: Chip) => { const style = { '--sc-chip': item.color } as React.CSSProperties, name = 'sc-chip' + (item.tone ? ' is-' + item.tone : ''); const order = plan.orders.find(entry => entry.key === item.order || entry.id === item.order); return order?.id ? <button type="button" key={item.key} className={name} style={style} title={item.text} onClick={() => { setOpen(''); onOpen(order.key); }}>{item.text}</button> : <span key={item.key} className={name} style={style} title={item.text}>{item.text}</span>; };
  return <div className="sc-month-grid"><section className="st2-card"><div className="sc-calendar" role="table" aria-label={monthLabel(month, true)}><div role="row">{days.slice(0, 7).map(day => <b role="columnheader" key={day}>{weekday(day)}</b>)}</div>
    {Array.from({ length: days.length / 7 }, (_, index) => { const week = days.slice(index * 7, index * 7 + 7), ribbons = weekRibbons(plan, week); return <div className="sc-week" key={index} style={{ '--lanes': ribbons.length } as CSSProperties}><div role="row">{week.map(day => { const chips = dayChips(facts, plan, day).filter(item => !item.start); return <div role="cell" key={day} className={(day < from || day > to ? 'is-outside ' : '') + (working(day) ? '' : 'is-off ') + (day === facts.today ? 'is-today' : '')}>
      <button type="button" className="sc-day" aria-label={dayLong(day) + ', ' + s('entriesCount', { count: chips.length })} onClick={() => setOpen(day)}>{Number(day.slice(8))}</button>{chips.slice(0, 3).map(chip)}{chips.length > 3 && <button type="button" className="sc-more" onClick={() => setOpen(day)}>{s('more', { count: chips.length - 3 })}</button>}</div>; })}</div>
      <div className="sc-ribbons">{ribbons.map(({ order, parts }) => { const name = orderName(order), open = () => { if (order.id) onOpen(order.key); }; return <div key={order.key} className="sc-ribbon" data-late={(order.late ?? 0) > 0 || undefined} data-quote={order.tentative || undefined} onClick={open}>
        {parts.map((part, at) => <i key={part.key + at} data-tip={name + '\n' + stageLabel(part.key) + ' · ' + rangeLabel(part.start, part.end)} data-first={part.opens || undefined} data-last={part.closes || undefined} style={{ gridColumn: part.from + 1 + ' / ' + (part.to + 2), '--stage': STAGE_COLORS[part.key] } as CSSProperties} />)}
        <span style={{ gridColumn: parts[0]!.from + 1 + ' / ' + (parts.at(-1)!.to + 2) }}><GarmentArt order={{ id: order.id ?? undefined, garmentType: garmentType({ garment: order.fact.garment, title: name }), tint: null }} /><b>{name}</b></span></div>; })}</div></div>; })}</div></section>
    <div className="sc-stack"><section className="st2-card"><header><div><h2>{s('closuresTitle')}</h2></div></header>
      {!closures.length && !events.length ? <p className="st-empty">{s('noClosures')}</p> : <ul className="sc-list">
        {closures.map(item => <li key={item.id}><b>{rangeLabel(item.start, item.end)}</b><span>{item.reason || s('closed')}</span>{item.end >= facts.today && <button type="button" className="st2-link" disabled={!!busy} aria-label={s('removeNamed', { name: item.reason || s('closed') })} onClick={() => void remove(item.id, () => save('save_calendar_availability', { p_ranges: [], p_reason: '', p_id: item.id, p_revision: item.revision, p_remove: true }, s('entryRemoved')))}>{s('remove')}</button>}</li>)}
        {events.map(item => <li key={item.id}><b>{rangeLabel(item.on, item.until ?? item.on)}</b><span>{s('chip_' + item.kind, { name: item.title })}{item.halfDay && ' · ' + s('halfDay')}{item.note && <small>{item.note}</small>}</span>{(item.until ?? item.on) >= facts.today && <span className="sc-list-actions"><button type="button" className="st2-link" onClick={() => onAdd(undefined, item)} aria-label={s('editNamed', { name: item.title })}>{s('edit')}</button><button type="button" className="st2-link" disabled={!!busy} aria-label={s('removeNamed', { name: item.title })} onClick={() => void remove(item.id, () => save('factory_schedule_event_save', { p_id: item.id, p_event: null, p_remove: true }, s('entryRemoved')))}>{s('remove')}</button></span>}</li>)}</ul>}</section>
      <section className="st2-card"><header><div><h2>{monthLabel(month, true)}</h2></div></header><dl className="st2-rows">
        <div><dt>{s('ordersShipping')}</dt><dd>{ships.some(order => (order.late ?? 0) > 0) && <small className="st2-bad">{s('lateCount', { count: ships.filter(order => (order.late ?? 0) > 0).length })}</small>}{count(ships.length)}</dd></div>
        <div><dt>{s('deliveries')}</dt><dd>{count(facts.events.filter(item => item.kind === 'delivery' && item.on >= from && item.on <= to).length)}</dd></div>
        <div><dt>{s('visits')}</dt><dd>{count(facts.events.filter(item => item.kind === 'visit' && item.on >= from && item.on <= to).length)}</dd></div>
        <div><dt>{s('workingDays')}</dt><dd>{count(inside.filter(working).length)}</dd></div></dl></section></div>
    {open && <Modal title={dayLong(open)} help={working(open) ? undefined : s('notWorking')} onClose={() => setOpen('')}>{dayChips(facts, plan, open).length ? <div className="sc-day-chips">{dayChips(facts, plan, open).map(chip)}</div> : <p className="st-muted">{s('nothingThatDay')}</p>}{open >= facts.today && <div className="sc-actions"><Btn onClick={() => { const day = open; setOpen(''); onAdd(day); }}>{s('addEntry')}</Btn></div>}</Modal>}
  </div>;
}
