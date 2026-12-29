import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Star } from 'lucide-react';
import { activeLocale, translateInterface, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';
import { useCover } from '../../manufacturer/floor/FloorProvider';
import { orderCode, orderHref, TINTS, type BoardOrder, type BoardRole, type GarmentType, type Health, type Owner, type Stage } from '../../../lib/ordersBoard';

/** Text of the Orders pages. Keys live in the `ordersBoard` section of every language file. */
export const boardText = (key: string, options?: Record<string, unknown>) => translateInterface(('ordersBoard.' + key) as TranslationKey, options);
export function useBoardText() { useCerigaTranslation(); return boardText; }

export function shortDate(value: string | null | undefined, year = false) {
  const time = value ? Date.parse(value.length === 10 ? value + 'T12:00:00' : value) : NaN;
  return Number.isFinite(time) ? new Date(time).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) }) : '—';
}
export function ago(value: string | null | undefined, now = Date.now()) {
  const time = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return '—';
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  const format = new Intl.RelativeTimeFormat(activeLocale(), { numeric: 'auto', style: 'short' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / 1440), 'day');
}
export function dueText(order: BoardOrder) {
  if (order.days === null) return boardText('noDate');
  if (order.days < 0) return boardText('overdueBy', { count: -order.days });
  if (order.days === 0) return boardText('dueToday');
  if (order.days === 1) return boardText('dueTomorrow');
  return boardText('dueOn', { date: order.days < 7 ? new Date(order.due + (order.due!.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(activeLocale(), { weekday: 'short' }) : shortDate(order.due) });
}
export const unitsText = (order: BoardOrder) => order.units && Number(order.units) > 0 ? boardText('units', { count: Number(order.units) }) : '';
export const joined = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

const SHAPES: Record<GarmentType, ReactNode> = {
  tee: <path d="M12 5 5 8l-3 7 5 2 1-2v13h16V15l1 2 5-2-3-7-7-3c-1 2-7 2-8 0Z" />,
  hoodie: <><path d="M11 6 6 9 3 24l5 1 1-8v11h14V17l1 8 5-1-3-15-5-3c-2-3-8-3-10 0Z" /><path className="ob-garment-line" d="M11 6c1 5 9 5 10 0M12 22h8" /></>,
  jacket: <><path d="M11 5 6 8 3 24l5 1 1-8v11h14V17l1 8 5-1-3-16-5-3-5 3Z" /><path className="ob-garment-line" d="M16 8v20M11 5l5 5 5-5" /></>,
  cap: <><path d="M5 20C5 8 24 7 25 19l5 3c-6 2-17 2-25 0Z" /><path className="ob-garment-line" d="M5 20c6-2 14-2 20-1" /></>,
  joggers: <><path d="M9 4h14l1 24h-6l-2-15-2 15H8Z" /><path className="ob-garment-line" d="M9 8h14" /></>,
  shorts: <><path d="M8 7h16l2 17h-8l-2-9-2 9H6Z" /><path className="ob-garment-line" d="M8 11h16" /></>,
};
/** The order's own front picture on factory pages, once it has loaded; a drawing in the garment's colour until then and everywhere else. */
export function GarmentArt({ order, large = false }: { order: Pick<BoardOrder, 'garmentType' | 'tint'> & { id?: string }; large?: boolean }) {
  const tile = useRef<HTMLSpanElement>(null), picture = useCover(order.id, tile);
  if (picture) return <span ref={tile} className={'ob-garment ob-garment-photo' + (picture.artwork ? ' ob-garment-print' : '') + (large ? ' ob-garment-large' : '')} aria-hidden><img src={picture.url} alt="" draggable={false} /></span>;
  return <span ref={tile} className={'ob-garment' + (large ? ' ob-garment-large' : '')} aria-hidden>
    <svg viewBox="0 0 32 32" fill={TINTS.find(([name]) => name === order.tint)?.[2] ?? '#a3a6ad'}>{SHAPES[order.garmentType]}</svg>
  </span>;
}

export function HealthPill({ health }: { health: Health }) { const b = useBoardText(); return <span className={'ob-pill ob-' + health}><i aria-hidden />{b('health_' + health)}</span>; }
export function StageChip({ stage }: { stage: Stage }) { const b = useBoardText(); return <span className="ob-chip">{b('stage_' + stage)}</span>; }
export function OwnerPill({ owner, role, you = false }: { owner: Owner; role: BoardRole; you?: boolean }) {
  const b = useBoardText();
  if (owner === 'none') return <span className="ob-muted">—</span>;
  return <span className={'ob-tag ob-to-' + owner}>{b(you && (role === 'admin' ? owner === 'ceriga' : owner === 'factory') ? 'owner_you' : 'owner_' + owner)}</span>;
}

export function OrderTitle({ order, role, sub, onVisit }: { order: BoardOrder; role: BoardRole; sub?: string; onVisit: (id: string) => void }) {
  return <div className="ob-order"><GarmentArt order={order} /><span>
    <Link to={orderHref(order, role)} onClick={() => onVisit(order.id)} title={order.title}>{order.title || boardText('untitled')}</Link>
    <small>{sub ?? (role === 'admin' ? joined(order.brand, unitsText(order), orderCode(order.id, role))
      : joined(order.ref && boardText('refCode', { ref: order.ref }), orderCode(order.id, role)))}</small>
  </span></div>;
}

export function StarButton({ order, onStar }: { order: BoardOrder; onStar: (order: BoardOrder) => void }) {
  const b = useBoardText();
  return <button type="button" className="ob-star" aria-pressed={order.starred} aria-label={b(order.starred ? 'unstar' : 'star', { title: order.title })} onClick={() => onStar(order)}><Star aria-hidden /></button>;
}

export function StatCard({ label, value, tone, active, onClick, note }: { label: string; value: ReactNode; tone?: 'late' | 'risk'; active?: boolean; onClick?: () => void; note?: string }) {
  const empty = value === 0 || value === '—';
  const body = <><span>{label}</span><strong className={empty ? 'ob-zero' : tone ? 'ob-text-' + tone : undefined}>{value}</strong>{note && <small>{note}</small>}
    {(onClick || tone) && <em aria-hidden>{tone && !empty && <AlertTriangle className={'ob-text-' + tone} />}{onClick && <ChevronRight />}</em>}</>;
  return onClick ? <button type="button" className="ob-stat" aria-pressed={active} onClick={onClick}>{body}</button> : <div className="ob-stat">{body}</div>;
}

export function Segments<T extends string>({ value, options, onChange, label }: { value: T; label: string; onChange: (value: T) => void; options: { value: T; label: ReactNode; count?: number }[] }) {
  return <div className="ob-segments" role="group" aria-label={label}>{options.map(option =>
    <button type="button" key={option.value} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}{option.count !== undefined && <b>{option.count}</b>}</button>)}</div>;
}

/** Filter control: a native select styled as the chip in the design, so it works with keyboard and screen readers. */
export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <label className="ob-filter" data-set={value ? '' : undefined}><span aria-hidden>{value ? options.find(option => option.value === value)?.label ?? value : label}</span><ChevronDown aria-hidden />
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}><option value="">{boardText('anyOption', { label })}</option>
      {options.map(option => <option key={option.value} value={option.value}>{String(option.label)}</option>)}</select></label>;
}

/** Shows a few rows first and the rest on request, as the groups in the design do. */
export function useShowMore(total: number, first: number, step = 25) {
  const [limit, setLimit] = useState(first);
  return { limit, left: Math.max(0, total - limit), more: () => setLimit(value => value + step) };
}
export function Empty({ title, text, children, done = false }: { title: string; text?: string; children?: ReactNode; done?: boolean }) {
  return <div className="ob-empty">{done && <span className="ob-empty-check" aria-hidden><Check /></span>}<h2>{title}</h2>{text && <p>{text}</p>}{children && <div className="ob-empty-actions">{children}</div>}</div>;
}
export function GroupToggle({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return <button type="button" className="ob-group-toggle" aria-expanded={open} onClick={onToggle}>{open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}{children}</button>;
}
