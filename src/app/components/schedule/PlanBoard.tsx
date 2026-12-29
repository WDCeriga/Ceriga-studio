import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Anchor } from '@radix-ui/react-popover';
import { AlertCircle, ArrowRight, Check, CircleCheck } from 'lucide-react';
import { activeLocale } from '../../i18n/i18n';
import { addDays, count, daysBetween, dayLong, dayShort, isoWeekday, lateLabel, orderName, overlaps, rangeLabel, s, span, STAGE_COLORS, stageLabel, toDay, workingWeek, type FactoryFacts, type PlannedOrder } from '../../lib/schedule';
import { floorText } from '../manufacturer/floor/floorText';
import { Popover, PopoverContent } from '../ui/popover';
import { PlanArt } from './PlanArt';
import './plan-board.css';

export type BoardGroup = { key: string; title?: string; orders: PlannedOrder[] };
type Stage = PlannedOrder['stages'][number];
type Scale = 'days' | 'weeks';
/** The stages people see in the key. Print, embroidery and wash share a colour, so they share a name. */
const KEY = [['materials'], ['cutting'], ['sewing'], ['printing', 'embroidery', 'washes'], ['finishing'], ['qc'], ['pack']] as const;
const initialOf = (date: string) => new Intl.DateTimeFormat(activeLocale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));
const daysText = (days: number) => new Intl.NumberFormat(activeLocale(), { style: 'unit', unit: 'day', unitDisplay: 'narrow' }).format(days);

/** The factory's plan as a board: an order per row, a column per day, a block per stage. A block opens a card, and one that has not started can be dragged. */
export function PlanBoard({ facts, groups, from, weeks, load, late, onLate, onOpen, onMove, fixes, empty }: { facts: FactoryFacts; groups: BoardGroup[]; from: string; weeks: number; load: (start: string, end: string) => number | null;
  /** Orders that need a decision, worst first. */ late: PlannedOrder[]; onLate: () => void; onOpen: (key: string) => void; onMove: (order: PlannedOrder, days: number) => void; fixes: (order: PlannedOrder) => ReactNode; empty: string }) {
  const { today } = facts, days = weeks * 7, to = addDays(from, days - 1), week = workingWeek(facts);
  const [scale, setScale] = useState<Scale>('days'), [drag, setDrag] = useState<{ key: string; days: number } | null>(null), [open, setOpen] = useState<{ order: PlannedOrder; stage: number } | null>(null);
  const start = useRef<{ x: number; width: number } | null>(null), moved = useRef(false), anchor = useRef<{ getBoundingClientRect: () => DOMRect }>(null!);
  const at = (date: string) => Math.max(0, Math.min(100, daysBetween(from, date) / days * 100));
  const place = (begin: string, end: string): CSSProperties => { const a = begin < from ? from : begin, b = end > to ? to : end; return { left: at(a) + '%', width: span(a, b) / days * 100 + '%' }; };
  const dates = Array.from({ length: days }, (_, index) => addDays(from, index)), starts = dates.filter((_, index) => index % 7 === 0), nowSeen = today >= from && today <= to;
  const off = (date: string) => !week.includes(isoWeekday(toDay(date))) && !facts.events.some(item => item.kind === 'overtime' && item.on === date);
  const shift = (event: PointerEvent) => start.current ? Math.round((event.clientX - start.current.x) / start.current.width * days) : 0;
  const total = groups.reduce((sum, group) => sum + group.orders.length, 0), used = new Set(groups.flatMap(group => group.orders.flatMap(order => order.stages.map(stage => stage.key as string))));
  const lineOf = (stage: Stage) => stage.partnerId ? facts.partners.find(item => item.id === stage.partnerId)?.name : facts.lines.find(item => item.id === stage.lineId)?.name;
  if (!total) return <p className="st-empty">{empty}</p>;

  const block = (order: PlannedOrder, stage: Stage, index: number) => {
    const first = order.movable ? order.stages.findIndex(item => item.key === order.movable!.stage) : Infinity, can = Boolean(order.id) && index >= first, by = can && drag?.key === order.key ? drag.days : 0;
    const begin = by ? addDays(stage.start, by) : stage.start, end = by ? addDays(stage.end, by) : stage.end, long = span(begin < from ? from : begin, end > to ? to : end), label = stageLabel(stage.key);
    const state = order.tentative ? 'quote' : stage.done ? 'done' : stage.start <= today && stage.end >= today ? 'now' : 'next', over = !order.tentative && !stage.done && Boolean(order.due) && end > order.due!;
    return <button type="button" key={stage.key + index} className="pb-block" data-state={state} data-over={over || undefined} data-move={can || undefined} data-small={long * (scale === 'days' ? 38 : 16) < 62 || undefined} data-tight={long * (scale === 'days' ? 38 : 16) < 100 || undefined}
      aria-expanded={open?.order.key === order.key && open.stage === index} style={{ ...place(begin, end), width: 'calc(' + place(begin, end).width + ' - 4px)', marginLeft: 2, '--stage': STAGE_COLORS[stage.key] } as CSSProperties} aria-haspopup="dialog" aria-label={orderName(order) + ', ' + label + ', ' + rangeLabel(stage.start, stage.end)}
      onPointerDown={event => { moved.current = false; if (!can || event.button !== 0 || event.pointerType === 'touch') return; start.current = { x: event.clientX, width: event.currentTarget.parentElement!.getBoundingClientRect().width }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { if (!start.current) return; const value = shift(event); if (value) moved.current = true; setDrag({ key: order.key, days: value }); }}
      onPointerCancel={() => { start.current = null; setDrag(null); }}
      onPointerUp={event => { if (!start.current) return; const value = shift(event); start.current = null; setDrag(null); if (value) onMove(order, value); }}
      onClick={event => { if (!moved.current) { const box = event.currentTarget.getBoundingClientRect(), x = event.detail ? event.clientX : box.left + 20; anchor.current = { getBoundingClientRect: () => new DOMRect(x, box.top, 0, box.height) }; setOpen({ order, stage: index }); } moved.current = false; }}>
      <b>{state === 'done' && <Check aria-hidden />}{label}</b><small>{rangeLabel(begin, end)}</small></button>;
  };
  const row = (order: PlannedOrder) => {
    const seen = order.stages.filter(stage => overlaps(stage.start, stage.end, from, to)), overdue = (order.late ?? 0) > 0;
    return <div className="pb-row" key={order.key} data-late={overdue || undefined}>
      <button type="button" className="pb-name" disabled={!order.id} onClick={() => onOpen(order.key)}><PlanArt order={order} />
        <span><b>{orderName(order)}</b><small>{[order.fact.units ? s('units', { count: order.fact.units, value: count(order.fact.units) }) : '', order.tentative ? s(order.id ? 'quoted' : 'pencilled') : order.due ? s('dueOn', { date: dayShort(order.due) }) : ''].filter(Boolean).join(' · ')}</small>
          {order.risk && !order.tentative && <em>{order.risk === 'blocked' ? s('blocked') : lateLabel(order.late)}</em>}</span></button>
      <div className="pb-track">
        {seen.slice(1).map((stage, index) => { const before = seen[index], gap = daysBetween(before.end, stage.start) - 1; return gap > 0 && <i key={stage.key + index} className="pb-gap" style={place(addDays(before.end, 1), addDays(stage.start, -1))}>{(scale === 'days' || gap > 2) && <small>{daysText(gap)}</small>}</i>; })}
        {seen.map(stage => block(order, stage, order.stages.indexOf(stage)))}
        {order.due && order.due >= from && order.due <= to && <i className="pb-due" style={{ left: at(addDays(order.due, 1)) + '%' }} data-tip={s('dueOn', { date: dayLong(order.due) })} />}
      </div></div>;
  };
  const shown = open && open.order.stages[open.stage];
  return <section className="pb" data-scale={scale} style={{ '--days': days, '--weeks': weeks } as CSSProperties} aria-label={floorText('planBoard')}>
    <header className="pb-top"><div className="pb-scale" role="group" aria-label={floorText('planScale')}>{(['days', 'weeks'] as const).map(item => <button type="button" key={item} aria-pressed={scale === item} onClick={() => setScale(item)}>{floorText('plan_' + item)}</button>)}</div>
      <ul className="pb-key">{KEY.filter(keys => keys.some(key => used.has(key))).map(keys => <li key={keys[0]} style={{ '--stage': STAGE_COLORS[keys[0]] } as CSSProperties}>{keys.filter(key => used.has(key)).map(key => stageLabel(key)).join(' / ')}</li>)}</ul></header>
    <div className="pb-scroll"><div className="pb-grid">
      <div className="pb-back" aria-hidden><div>{dates.map((date, index) => (off(date) || index % 7 === 0) && <i key={date} data-off={off(date) || undefined} style={{ left: at(date) + '%', width: 100 / days + '%' }} />)}
        {facts.closures.filter(item => overlaps(item.start, item.end, from, to)).map(item => <i key={item.id} data-off style={place(item.start, item.end)}><small>{item.reason || s('closed')}</small></i>)}
        {nowSeen && <b style={{ left: at(today) + 50 / days + '%' }} />}</div></div>
      <div className="pb-head"><span>{floorText('planOrder')}</span><div>
        <div className="pb-weeks">{starts.map(item => { const value = load(item, addDays(item, 6)); return <span key={item} data-full={(value ?? 0) >= 95 || undefined}><b>{rangeLabel(item, addDays(item, 6))}</b>{value !== null && <small data-tip={floorText('booked', { count: value })}><i><u style={{ width: Math.min(100, value) + '%' }} /></i>{value}%</small>}</span>; })}</div>
        {scale === 'days' && <div className="pb-days">{dates.map(date => <span key={date} data-off={off(date) || undefined} data-now={date === today || undefined}>{initialOf(date)}<b>{Number(date.slice(8))}</b></span>)}</div>}</div></div>
      <div className="pb-row pb-state" data-ok={!late.length || undefined}><div className="pb-name">{late.length ? <AlertCircle aria-hidden /> : <CircleCheck aria-hidden />}<span><b>{late.length ? floorText('planNeeds', { count: late.length }) : floorText('planOk')}</b></span></div>
        <div className="pb-track"><p>{late.length ? <>{late.slice(0, 3).map(order => orderName(order) + ' · ' + (order.risk === 'blocked' ? s('blocked') : lateLabel(order.late))).join('   ')}<button type="button" onClick={onLate}>{floorText('planShow')}<ArrowRight aria-hidden /></button></> : floorText('planOkText')}</p></div></div>
      {groups.map(group => <div key={group.key} className="pb-group">{group.title && <h3><span>{group.title}</span></h3>}{group.orders.map(row)}</div>)}
    </div></div>
    <footer className="pb-foot"><ul>{(['done', 'now', 'next', 'quote'] as const).map(item => <li key={item} data-state={item}>{floorText('planState_' + item)}</li>)}<li data-state="due">{floorText('planState_due')}</li></ul><p>{floorText('planDrag')}</p></footer>
    <Popover open={!!open} onOpenChange={value => { if (!value) setOpen(null); }}><Anchor virtualRef={anchor} />
      {open && shown && <PopoverContent className="pb-card" side="right" align="start" sideOffset={14} collisionPadding={16} aria-label={orderName(open.order)}>
        <header><PlanArt order={open.order} /><div><b>{orderName(open.order)}</b><small>{[open.order.fact.units ? s('units', { count: open.order.fact.units, value: count(open.order.fact.units) }) : '', open.order.due ? s('dueOn', { date: dayShort(open.order.due) }) : s('noDue')].filter(Boolean).join(' · ')}</small></div>
          <em data-late={(open.order.late ?? 0) > 0 || open.order.risk === 'blocked' || undefined}>{open.order.tentative ? floorText('planState_quote') : open.order.risk === 'blocked' ? s('blocked') : open.order.due ? lateLabel(open.order.late) : floorText('planState_next')}</em></header>
        <dl><div><dt>{floorText('planStage')}</dt><dd style={{ '--stage': STAGE_COLORS[shown.key] } as CSSProperties}><i />{stageLabel(shown.key)}</dd></div>
          <div><dt>{floorText('planWhen')}</dt><dd>{rangeLabel(shown.start, shown.end)} · {daysText(span(shown.start, shown.end))}</dd></div>
          {lineOf(shown) && <div><dt>{s('line')}</dt><dd>{lineOf(shown)}</dd></div>}
          <div><dt>{floorText('planState')}</dt><dd>{floorText('planState_' + (open.order.tentative ? 'quote' : shown.done ? 'done' : shown.start <= today && shown.end >= today ? 'now' : 'next'))}</dd></div></dl>
        <div className="pb-fixes" onClick={event => { if ((event.target as Element).closest('button')) setOpen(null); }}>{fixes(open.order)}</div>
        {open.order.id && <button type="button" className="pb-open" onClick={() => { const { key } = open.order; setOpen(null); onOpen(key); }}>{s('openOrder')}<ArrowRight aria-hidden /></button>}
      </PopoverContent>}</Popover>
  </section>;
}
