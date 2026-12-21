import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Switch } from '../../../components/ui/switch';
import { activeLocale, translateInterface, translateInterfaceLabel } from '../../../i18n/i18n';

/** Shared pieces of the redesigned superadmin Settings (Figma "redesigned pages" → Settings · SA). */
export const ss = (key: string, values?: Record<string, unknown>) => translateInterface('saSettings.' + key, values);
export const errorText = (cause: unknown) => translateInterfaceLabel((cause as { message?: string } | null)?.message || ss('genericError'));
export const dateLabel = (iso?: string | null, withTime = false) => !iso ? '' : new Date(iso).toLocaleString(activeLocale(), withTime
  ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
export const money = (cents: number, currency = 'GBP') => new Intl.NumberFormat(activeLocale(), { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/* ---------- "All changes saved" status, shared by every section ---------- */
type Status = { state: 'idle' | 'saving' | 'saved' | 'error'; message: string };
type Saver = <T>(work: () => Promise<T>) => Promise<T | undefined>;
const SaveContext = createContext<{ status: Status; save: Saver }>({ status: { state: 'idle', message: '' }, save: async work => work() });
export function SaveProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>({ state: 'idle', message: '' });
  const pending = useRef(0);
  const save = useCallback<Saver>(async work => {
    pending.current++; setStatus({ state: 'saving', message: '' });
    try { const result = await work(); pending.current--; if (!pending.current) setStatus({ state: 'saved', message: '' }); return result; }
    catch (cause) { pending.current--; setStatus({ state: 'error', message: errorText(cause) }); return undefined; }
  }, []);
  return <SaveContext.Provider value={{ status, save }}>{children}</SaveContext.Provider>;
}
export const useSave = () => useContext(SaveContext).save;
export function SaveStatus() {
  const { status } = useContext(SaveContext);
  if (status.state === 'saving') return <p className="ss-status" role="status">{ss('saving')}</p>;
  if (status.state === 'error') return <p className="ss-status ss-status-error" role="alert">{status.message}</p>;
  return <p className="ss-status ss-status-ok" role="status"><Check size={13} aria-hidden />{ss('allSaved')}</p>;
}

/* ---------- layout ---------- */
export function Head({ title, sub }: { title: string; sub: string }) {
  return <header className="ss-head">
    <div><p className="ss-crumb">{ss('settings')}</p><h1>{title}</h1><p className="ss-sub">{sub}</p></div>
    <SaveStatus />
  </header>;
}
export function Card({ title, help, action, badge, children, className = '' }: { title: string; help?: string; action?: ReactNode; badge?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'ss-card ' + className}>
    <div className="ss-card-head"><div><h2>{title}{badge}</h2>{help && <p className="ss-help">{help}</p>}</div>{action}</div>
    {children}
  </section>;
}
export function Row({ label, help, children }: { label: ReactNode; help?: ReactNode; children?: ReactNode }) {
  return <div className="ss-row"><div className="ss-row-text"><strong>{label}</strong>{help && <small>{help}</small>}</div>{children != null && <div className="ss-row-control">{children}</div>}</div>;
}
export function Pill({ tone = 'neutral', children }: { tone?: 'good' | 'warn' | 'neutral' | 'bad'; children: ReactNode }) {
  return <span className={'ss-pill ss-pill-' + tone}>{children}</span>;
}
export function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="ss-alert"><span>{message}</span>{onRetry && <button type="button" className="ss-btn" onClick={onRetry}>{ss('retry')}</button>}</div>;
}
export const Loading = () => <p role="status" className="ss-muted">{ss('loading')}</p>;

/* ---------- controls ---------- */
export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (next: T) => void; disabled?: boolean }) {
  return <div className="ss-seg" role="group" aria-label={label}>
    {options.map(([id, text]) => <button key={String(id)} type="button" aria-pressed={value === id} disabled={disabled} onClick={() => value !== id && onChange(id)}>{text}</button>)}
  </div>;
}
export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <Switch className="ss-switch" aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />;
}
/** A text field that saves when it loses focus (or on Enter) and only if the value changed. */
export function AutoField({ label, value, onSave, type = 'text', suffix, readOnly, note, maxLength = 120, inputMode, placeholder }: {
  label: string; value: string; onSave?: (next: string) => Promise<unknown>; type?: string; suffix?: string; readOnly?: boolean; note?: ReactNode; maxLength?: number;
  inputMode?: 'numeric' | 'text' | 'email' | 'tel'; placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  useEffect(() => setDraft(value), [value]);
  async function commit() {
    if (readOnly || !onSave || draft === value) return;
    setError('');
    try { await onSave(draft); } catch (cause) { setError(errorText(cause)); }
  }
  return <label className="ss-field">
    <span>{label}</span>
    <span className={'ss-input-wrap' + (readOnly ? ' ss-readonly' : '')}>
      <input className="ss-input" type={type} value={draft} readOnly={readOnly} aria-readonly={readOnly || undefined} maxLength={maxLength} inputMode={inputMode} placeholder={placeholder}
        aria-invalid={error ? true : undefined} onChange={event => setDraft(event.target.value)} onBlur={() => void commit()}
        onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') setDraft(value); }} />
      {(suffix || note) && <em>{note ?? suffix}</em>}
    </span>
    {error && <small className="ss-field-error" role="alert">{error}</small>}
  </label>;
}
/** Throws so AutoField can show the problem next to the field while the page keeps the old value. */
export async function saveOrThrow<T>(save: Saver, work: () => Promise<T>): Promise<T> {
  let failure: unknown = null;
  const result = await save(async () => { try { return await work(); } catch (cause) { failure = cause; throw cause; } });
  if (failure) throw failure;
  return result as T;
}
