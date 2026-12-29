import type { CSSProperties } from 'react';
import { activeLocale } from '../../../i18n/i18n';
import { garmentType } from '../../../lib/ordersBoard';
import { GarmentArt } from '../../orders/board/parts';
import './stats-art.css';

const iso = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
/** The last sixteen weeks as a patchwork: one patch per day, stitched darker the more happened. */
export function Patchwork({ events, to, label }: { events: string[]; to: number; label: (count: number) => string }) {
  const counts = new Map<string, number>(); for (const at of events) { const time = Date.parse(at); if (Number.isFinite(time)) { const key = iso(new Date(time)); counts.set(key, (counts.get(key) ?? 0) + 1); } }
  const end = new Date(to), first = new Date(end.getFullYear(), end.getMonth(), end.getDate() - ((end.getDay() + 6) % 7) - 15 * 7), top = Math.max(1, ...counts.values());
  const weeks = Array.from({ length: 16 }, (_, week) => Array.from({ length: 7 }, (_, day) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + week * 7 + day)));
  return <div className="sa-patch">{weeks.map((days, index) => <div key={index}><small>{index === 0 || days[0]!.getMonth() !== weeks[index - 1]![0]!.getMonth() ? days[0]!.toLocaleDateString(activeLocale(), { month: 'short' }) : ''}</small>{days.map(day => { const count = counts.get(iso(day)) ?? 0, later = day.getTime() > to;
    return <i key={day.getTime()} data-later={later || undefined} data-level={count ? Math.max(1, Math.ceil(count / top * 4)) : undefined} data-tip={later ? undefined : day.toLocaleDateString(activeLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) + '\n' + label(count)} />; })}</div>)}</div>;
}
/** Garments drawn as big as their share of the work. */
export function GarmentMix({ items }: { items: { key: string; name: string; share: number }[] }) {
  const top = Math.max(1, ...items.map(item => item.share));
  return <ul className="sa-mix">{items.map(item => <li key={item.key}><span style={{ '--size': 54 + Math.sqrt(item.share / top) * 92 + 'px' } as CSSProperties}><GarmentArt order={{ garmentType: garmentType({ garment: item.key, title: item.key }), tint: null }} /></span><b>{Math.round(item.share)}%</b><small>{item.name}</small></li>)}</ul>;
}
/** Recent inspections laid out on the table: green passed, amber came back, plain is waiting. */
export function Inspected({ items }: { items: { key: string; garment: string; state: 'approved' | 'changes_required' | string; tip: string }[] }) {
  return <ul className="sa-inspected">{items.map(item => <li key={item.key} data-state={item.state} data-tip={item.tip}><GarmentArt order={{ garmentType: garmentType({ garment: item.garment, title: item.garment }), tint: null }} /></li>)}</ul>;
}

