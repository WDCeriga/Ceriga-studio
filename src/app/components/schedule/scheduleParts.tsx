import { garmentType } from '../../lib/ordersBoard';
import { GarmentArt } from '../orders/board/parts';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { activeLocale, translateInterfaceLabel } from '../../i18n/i18n';
import { addDays, count, daysBetween, dayShort, heatBand, lateLabel, monthLabel, orderName, orderRef, overlaps, rangeLabel, s, span, STAGE_COLORS, stageLabel, type FactoryFacts, type LogEntry, type PlannedOrder, type StageKey } from '../../lib/schedule';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import '../superadmin/superadmin-refined.css';
import '../dashboard/superadmin-statistics.css';
import './schedule.css';

/** Building blocks shared by the factory and superadmin Schedule (styles: schedule.css, tokens from .sa-portal). */
export const Btn = ({ kind = 'outline', ...props }: { kind?: 'outline' | 'primary' | 'secondary' } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...props} className={'sa-btn sa-btn-' + kind + ' ' + (props.className ?? '')} />;
export const Loading = () => <p className="st-loading" role="status">{s('loading')}</p>;
export function Views<T extends string>({ views, value, onChange, children }: { views: readonly T[]; value: T; onChange: (view: T) => void; children?: ReactNode }) {
  return <div className="sc-bar"><nav className="sc-views" aria-label={s('views')}>{views.map(id => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{s('view_' + id)}</button>)}</nav>{children}</div>;
}
export function Stepper({ text, onBack, onNext, onToday, back, next }: { text: string; onBack: () => void; onNext: () => void; onToday?: () => void; back: string; next: string }) {
  return <div className="sc-stepper"><button type="button" aria-label={back} onClick={onBack}><ChevronLeft size={15} aria-hidden /></button><span aria-live="polite">{text}</span><button type="button" aria-label={next} onClick={onNext}><ChevronRight size={15} aria-hidden /></button>{onToday && <Btn onClick={onToday}>{s('today')}</Btn>}</div>;
}
export function Modal({ title, help, busy, error, wide, submit, disabled, hint, onClose, onSubmit, children }: { title: string; help?: string; busy?: boolean; error?: string; wide?: boolean; submit?: string; disabled?: boolean; hint?: string; onClose: () => void; onSubmit?: () => void; children?: ReactNode }) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className={'sa-portal sc-dialog' + (wide ? ' is-wide' : '')} {...(help ? {} : { 'aria-describedby': undefined })}>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (!busy && !disabled) onSubmit?.(); }}>
      <DialogHeader><DialogTitle>{title}</DialogTitle>{help && <DialogDescription>{help}</DialogDescription>}</DialogHeader>
      <div className="sc-dialog-body">{children}{error && <p role="alert" className="sc-alert">{translateInterfaceLabel(error)}</p>}</div>
      <DialogFooter>{hint && <p className="sc-hint" role="status">{hint}</p>}<Btn kind="secondary" disabled={busy} onClick={onClose}>{s(onSubmit ? 'cancel' : 'close')}</Btn>{onSubmit && <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || disabled}>{busy ? s('saving') : submit}</button>}</DialogFooter>
    </form></DialogContent></Dialog>;
}
export function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) { return <label className="sc-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }

export type Row = { order: PlannedOrder; line?: string; facts: FactoryFacts };
export type RowGroup = { key: string; title?: ReactNode; extra?: ReactNode; rows: Row[] };
const LEGEND: StageKey[] = ['materials', 'cutting', 'sewing', 'finishing', 'qc', 'pack', 'printing'];
export function StageLegend() {
  return <ul className="sc-legend">{LEGEND.map(stage => <li key={stage}><i style={{ background: STAGE_COLORS[stage] }} />{stage === 'printing' ? s('legendDecoration') : stageLabel(stage)}</li>)}
    <li><i className="sc-key-quote" />{s('legendQuote')}</li><li><b className="sc-key-due" aria-hidden>◆</b>{s('legendDue')}</li><li><i className="sc-key-today" />{s('today')}</li></ul>;
}
/** One order's steps in words: colour, name and dates, so even a one-day step on the chart has a label. */
export function StageList({ order, facts }: { order: PlannedOrder; facts: FactoryFacts }) {
  return <ol className="sc-steps">{order.stages.map((stage, index) => <li key={index} className={stage.done ? 'is-done' : ''}><i style={{ background: STAGE_COLORS[stage.key] }} aria-hidden /><b>{stageLabel(stage.key)}</b><small>{[rangeLabel(stage.start, stage.end), stage.done && s('done'), stage.partnerId && facts.partners.find(item => item.id === stage.partnerId)?.name].filter(Boolean).join(' · ')}</small></li>)}</ol>;
}
/** Dark text on the light bars, white on the others. */
const LIGHT: StageKey[] = ['materials', 'sewing', 'qc'];
/** Rough width of an 11px label. Chinese characters are about twice as wide. */
const textWidth = (text: string) => [...text].reduce((sum, letter) => sum + (letter > '\u2e7f' ? 11.5 : 6.3), 10);
/** Weekly Gantt. With `onMove`, the part of a bar that has not started can be dragged; the click dialog does the same by keyboard. */
export function Gantt({ groups, from, weeks, today, onOpen, onMove, only, empty }: { groups: RowGroup[]; from: string; weeks: number; today: string; onOpen?: (row: Row) => void; onMove?: (row: Row, days: number) => void; /** Only this order can be dragged. */ only?: string; empty: string }) {
  const days = weeks * 7, to = addDays(from, days - 1), left = (date: string) => daysBetween(from, date) / days * 100;
  const [drag, setDrag] = useState<{ key: string; days: number } | null>(null), start = useRef<{ x: number; width: number; key: string } | null>(null), moved = useRef(false), root = useRef<HTMLDivElement>(null), [track, setTrack] = useState(0), filled = groups.some(group => group.rows.length);
  useEffect(() => {
    const target = root.current?.querySelector('.sc-track'); if (!target) return;
    const watch = new ResizeObserver(() => setTrack(target.clientWidth)); watch.observe(target); return () => watch.disconnect();
  }, [filled]);
  const place = (begin: string, end: string) => { const a = begin < from ? from : begin, b = end > to ? to : end; return { left: left(a) + '%', width: span(a, b) / days * 100 + '%' }; };
  const months = Array.from({ length: weeks }, (_, index) => addDays(from, index * 7));
  const down = (event: PointerEvent<HTMLElement>, row: Row) => {
    moved.current = false;
    if (!onMove || !row.order.id || !row.order.movable || only && only !== row.order.key || event.button !== 0) return;
    start.current = { x: event.clientX, width: event.currentTarget.closest('.sc-track')!.getBoundingClientRect().width, key: row.order.key };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const shift = (event: PointerEvent) => start.current ? Math.round((event.clientX - start.current.x) / start.current.width * days) : 0;
  if (!filled) return <p className="st-empty">{empty}</p>;
  return <div ref={root} className="sc-gantt" style={{ '--sc-weeks': weeks } as React.CSSProperties}><div className="sc-gantt-in">
    <div className="sc-row sc-head" aria-hidden><span /><div className="sc-track">{months.map((week, index) => <span key={week} style={{ left: index / weeks * 100 + '%', width: 100 / weeks + '%' }} className={week <= today && today <= addDays(week, 6) ? 'is-now' : ''}>{index === 0 || week.slice(0, 7) !== months[index - 1].slice(0, 7) ? dayShort(week) : week.slice(8).replace(/^0/, '')}</span>)}</div></div>
    {groups.map(group => <section key={group.key}>{group.title && <div className="sc-group"><b>{group.title}</b><span>{group.extra}</span></div>}
      {group.rows.map(row => { const { order } = row, moving = drag?.key === order.key ? drag.days : 0, late = order.late !== null && order.late > 0, name = orderName(order);
        const visible = order.stages.filter(stage => overlaps(stage.start, stage.end, from, to)), firstMovable = order.movable ? order.stages.findIndex(stage => stage.key === order.movable!.stage) : Infinity;
        return <div className={'sc-row' + (order.tentative ? ' is-quote' : '')} key={order.key}>
          <div className="sc-name">{row.facts && <GarmentArt order={{ id: order.id ?? undefined, garmentType: garmentType({ garment: order.fact.garment, title: name }), tint: null }} />}{order.id && onOpen ? <button type="button" onClick={() => onOpen(row)}>{name}</button> : <span>{name}</span>}
            <small>{[orderRef(order), order.fact.units ? s('units', { count: order.fact.units, value: count(order.fact.units) }) : s('noUnits'), row.line].filter(Boolean).join(' · ')}</small>
            {order.risk && <small className={'sc-risk is-' + order.risk}>{order.risk === 'blocked' ? s('blocked') : lateLabel(order.late)}</small>}{order.tentative && <small>{s(order.id ? 'quoted' : 'pencilled')}</small>}</div>
          <div className="sc-track">
            {row.facts.closures.filter(item => overlaps(item.start, item.end, from, to)).map(item => <i key={item.id} className="sc-closed" style={place(item.start, item.end)} title={item.reason} />)}
            {today >= from && today <= to && <i className="sc-today" style={{ left: left(today) + '%' }} />}
            {visible.map(stage => { const index = order.stages.indexOf(stage), days = index >= firstMovable ? moving : 0, name = stageLabel(stage.key), at = place(days ? addDays(stage.start, days) : stage.start, days ? addDays(stage.end, days) : stage.end);
              return <i key={stage.key} className={'sc-bar-stage' + (stage.done ? ' is-done' : '') + (order.risk === 'late' && index === order.stages.length - 1 || order.risk === 'blocked' && !stage.done && index === order.stages.findIndex(item => !item.done) ? ' is-problem' : '') + (onMove && order.id && (!only || only === order.key) && index >= firstMovable ? ' is-movable' : '')}
                style={{ ...at, background: order.tentative ? undefined : STAGE_COLORS[stage.key], color: STAGE_COLORS[stage.key] }}
                title={stageLabel(stage.key) + ' · ' + rangeLabel(stage.start, stage.end)}
                onPointerDown={event => index >= firstMovable ? down(event, row) : undefined}
                onPointerMove={event => { if (!start.current) return; const value = shift(event); if (value) moved.current = true; setDrag({ key: order.key, days: value }); }}
                onPointerCancel={() => { start.current = null; setDrag(null); }}
                onPointerUp={event => { if (!start.current) return; const value = shift(event); start.current = null; setDrag(null); if (value) onMove?.(row, value); }}
                onClick={() => { if (!moved.current && order.id) onOpen?.(row); moved.current = false; }}>{parseFloat(at.width) / 100 * track >= textWidth(name) && <span aria-hidden className={order.tentative || stage.done || LIGHT.includes(stage.key) ? 'is-dark' : ''}>{name}</span>}</i>; })}
            {order.due && order.due >= from && order.due <= to && <b className="sc-due" style={{ left: left(order.due) + 50 / days + '%' }} title={s('dueOn', { date: dayShort(order.due) })}>◆</b>}
            {late && order.finish && order.finish >= from && order.finish < to && <span className="sc-late" style={{ left: left(addDays(order.finish, 1)) + '%' }}>{s('lateShort', { count: order.late! })}</span>}
            <span className="sr-only">{order.stages.map(stage => stageLabel(stage.key) + ' ' + rangeLabel(stage.start, stage.end)).join(', ')}. {order.due ? s('dueOn', { date: dayShort(order.due) }) + '. ' + lateLabel(order.late) : s('noDue')}</span>
          </div></div>; })}</section>)}
  </div></div>;
}

export type HeatRow = { key: string; name: ReactNode; help?: ReactNode; values: { value: number | null; text?: string }[] };
export function Heat({ weeks, rows, label, empty }: { weeks: string[]; rows: HeatRow[]; label: string; empty: string }) {
  if (!rows.length) return <p className="st-empty">{empty}</p>;
  return <><div className="st-table-wrap"><table className="sc-heat"><caption className="sr-only">{label}</caption><thead><tr><th scope="col"><span className="sr-only">{s('line')}</span></th>{weeks.map(week => <th key={week} scope="col">{dayShort(week)}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.key}><th scope="row">{row.name}{row.help && <small>{row.help}</small>}</th>{row.values.map((cell, index) => <td key={weeks[index]}><span className={cell.text ? 'is-text' : 'is-' + heatBand(cell.value)}>{cell.text ?? (cell.value === null ? <><span aria-hidden>—</span><span className="sr-only">{s('closed')}</span></> : cell.value + '%')}</span></td>)}</tr>)}</tbody></table></div>
    <ul className="sc-legend sc-heat-legend">{(['free', 'low', 'mid', 'high', 'full', 'closed'] as const).map(band => <li key={band}><i className={'is-' + band} />{s('heat_' + band)}</li>)}</ul></>;
}
export function DateChanges({ log, factory, empty }: { log: (LogEntry & { factory?: string })[]; factory?: boolean; empty: string }) {
  if (!log.length) return <p className="st-empty">{empty}</p>;
  return <ul className="sc-log">{log.map(item => <li key={item.id}><b>{item.order || s('delivery')}{factory && item.factory ? ' · ' + item.factory : ''}</b><span>{changeText(item)}{item.missesDue && <em>{s('missesDue')}</em>}</span>
    <small>{[item.who, item.reason && '“' + item.reason + '”', new Date(item.at).toLocaleString(activeLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}</small></li>)}</ul>;
}
export const changeText = (item: LogEntry) => item.before && item.after ? s(item.kind === 'delivery' ? 'changedDelivery' : 'changedFinish', { before: dayShort(item.before), after: dayShort(item.after) }) : item.after ? s('setFinish', { date: dayShort(item.after) }) : s('movedDays', { count: Math.abs(item.days ?? 0) });
export const weeksFrom = (from: string, amount: number) => Array.from({ length: amount }, (_, index) => addDays(from, index * 7));
export { monthLabel };
