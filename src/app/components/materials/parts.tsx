import { useState, type ReactNode } from 'react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { amount, m, readNumber, type Material, type Unit } from '../../lib/materials';
import type { StockApi } from './useStock';
import '../superadmin/superadmin-refined.css';
import '../dashboard/superadmin-statistics.css';
import '../schedule/schedule.css';
import './materials.css';

/** Building blocks of Materials & stock (Figma "Materials · Redesign"). Tokens come from .sa-portal. */
export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'plain';
export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={'mt-chip is-' + tone}>{children}</span>;
export const Swatch = ({ hex }: { hex: string | null }) => <i className={'mt-swatch' + (hex ? '' : ' is-empty')} style={hex ? { backgroundColor: hex } : undefined} aria-hidden />;
export function Card({ title, hint, action, children, className = '' }: { title: ReactNode; hint?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) {
  return <section className={'st2-card ' + className}><header><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>{action}</header>{children}</section>;
}
export function Kpis({ items }: { items: { label: string; value: ReactNode; note?: ReactNode; bad?: boolean }[] }) {
  return <div className="st2-kpis mt-kpis" data-count={items.length}>{items.map(item => <div className="st2-kpi" key={item.label}><span>{item.label}</span><strong>{item.value}</strong>{item.note && <small className={item.bad ? 'st2-bad' : ''}>{item.note}</small>}</div>)}</div>;
}
export const Failure = ({ message, retry }: { message: string; retry: () => void }) => <div className="st-error" role="alert"><span>{translateInterfaceLabel(message)}</span><button type="button" onClick={retry}>{m('retry')}</button></div>;
/** A number box that accepts a comma or a point, with its unit inside. */
export function NumberInput({ value, onChange, unit, suffix, ...props }: { value: string; onChange: (value: string) => void; unit?: Unit; suffix?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const wrong = value.trim() !== '' && readNumber(value) === null, tail = suffix ?? (unit && m('unit_' + unit));
  return <span className={'sc-suffix' + (tail ? '' : ' is-bare')}><input className="sa-input" inputMode="decimal" autoComplete="off" maxLength={16} {...props} value={value} aria-invalid={wrong || undefined} onChange={event => onChange(event.target.value)} />{tail && <em>{tail}</em>}</span>;
}
/** The amount to send, or null when the box holds something that is not a number. Empty is allowed when `optional`. */
export const sendNumber = (text: string, optional = true): string | null => text.trim() === '' ? optional ? '' : null : (value => value === null ? null : String(value))(readNumber(text));
/** Runs a save from a dialog: keeps it open and shows the reason when it fails. */
export function useSaving(api: Pick<StockApi, 'save'>, done: () => void) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (name: string, args: Record<string, unknown>) => { setBusy(true); setError(''); const failed = await api.save(name, args).catch(cause => cause instanceof Error ? cause.message : m('saveFailed')); setBusy(false); if (failed) setError(failed); else done(); return !failed; };
  return { busy, error, setError, run };
}
export const minus = (value: number, unit: Unit) => (value > 0 ? '+' : value < 0 ? '−' : '') + amount(Math.abs(value), unit);
export const kindLabel = (item: Pick<Material, 'kind'>) => m('kind_' + item.kind);
