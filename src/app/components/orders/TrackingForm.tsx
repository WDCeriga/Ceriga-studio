import { useId, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { translateInterface, type TranslationKey } from '../../i18n/i18n';
import { COURIERS, cleanNumber, guessCourier, looksWrong, readTracking, trackingLine } from '../../lib/tracking';
import './tracking-form.css';

const text = (key: string, values?: Record<string, unknown>) => translateInterface(('tracking.' + key) as TranslationKey, values);

/** Courier and tracking number, typed or pasted. A number only one courier uses picks that courier by itself. */
export function TrackingForm({ value, save, busy, onSave, onCancel }: { value?: string | null; save: string; busy: boolean; onSave: (line: string) => void; onCancel?: () => void }) {
  const start = value ? readTracking(value) : null, id = useId();
  const [courier, setCourier] = useState(start?.courier ?? ''), [name, setName] = useState(start?.courier === 'other' ? start.name ?? '' : ''), [number, setNumber] = useState(start?.number ?? '');
  const [chosen, setChosen] = useState(!!start);
  const line = trackingLine(courier, name, number), link = line ? readTracking(line).url : null;
  const type = (next: string) => { setNumber(next); const guess = guessCourier(next); if (guess && !chosen) setCourier(guess); };
  return <form className="tf" onSubmit={event => { event.preventDefault(); if (line && !busy) onSave(line); }}>
    <div className="tf-couriers" role="group" aria-label={text('courier')}>{[...COURIERS, { id: 'other', name: text('other') }].map(item => <button key={item.id} type="button" aria-pressed={courier === item.id} disabled={busy} onClick={() => { setCourier(item.id); setChosen(true); }}>{item.name}</button>)}</div>
    {courier === 'other' && <label htmlFor={id + 'n'}><span>{text('name')}</span><input id={id + 'n'} value={name} maxLength={60} disabled={busy} autoComplete="off" onChange={event => setName(event.target.value)} /></label>}
    <label htmlFor={id}><span>{text(courier === 'other' ? 'numberOptional' : 'number')}</span><input id={id} value={number} maxLength={80} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby={id + 'h'} onChange={event => type(event.target.value)} /></label>
    <p id={id + 'h'} className="tf-help" role="status">{looksWrong(courier, number) && cleanNumber(number).length > 5 ? <span data-warn>{text('check', { courier: COURIERS.find(item => item.id === courier)?.name })}</span>
      : link ? <a href={link} target="_blank" rel="noreferrer noopener">{text('try')}<ArrowUpRight size={12} aria-hidden /></a> : text('help')}</p>
    <div className="tf-actions"><button type="submit" className="tf-save" disabled={busy || !line || line === value}>{busy ? translateInterface('common.saving') : save}</button>{onCancel && <button type="button" disabled={busy} onClick={onCancel}>{translateInterface('common.cancel')}</button>}</div>
  </form>;
}

/** The number as it stands, with the courier's page one press away. */
export function TrackingLine({ value }: { value: string }) {
  const parcel = readTracking(value);
  return <span className="tf-line">{parcel.name && <b>{parcel.name}</b>}{parcel.number && <span>{parcel.number}</span>}{parcel.url && <a href={parcel.url} target="_blank" rel="noreferrer noopener">{text('open')}<ArrowUpRight size={12} aria-hidden /></a>}</span>;
}
