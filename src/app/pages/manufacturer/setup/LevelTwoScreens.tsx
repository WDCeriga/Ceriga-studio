import { useEffect, useMemo, useState } from 'react';
import { activeLocale } from '../../../i18n/i18n';
import { useAuth } from '../../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../../lib/supabaseClient';
import { bookedUnits } from '../../../lib/factoryStatisticsV2';
import { featureAction, useDatabaseRows } from '../../../lib/manufacturerFeatures';
import { BRAND_SUPPLIES, HOW_GROUPS, LABEL_GROUPS, QC_PROOF, QC_WHEN } from '../../../data/factorySetup';
import { Aside, CapabilityGroups, Card, ErrorText, Field, Head, NumberField, Segmented, useSetup, useText, YesNo } from './parts';
import { Legend } from './LevelOneScreens';

function useValues() {
  const { setup, save } = useSetup();
  return {
    text: (key: string) => ({ value: setup.values[key] ?? '', onChange: (text: string) => save({ values: { ...setup.values, [key]: text } }) }),
    number: (key: string) => ({ value: Number(setup.values[key]) || undefined, onChange: (n?: number) => save({ values: { ...setup.values, [key]: n ? String(n) : '' } }) }),
  };
}

export function HowScreen() {
  const { say } = useText(), value = useValues();
  return <><Head title={say('howTitle')} text={say('howText')} /><div className="fs-columns"><div><Legend /><ErrorText name="how" /><CapabilityGroups groups={HOW_GROUPS} />
    <Card title={say('machinesTitle')}><div className="fs-fields is-three"><Field label={say('machineList')} hint={say('machineListHint')} {...value.text('machineList')} /><Field label={say('needles')} {...value.text('needles')} /><Field label={say('tolerance')} suffix="cm" {...value.text('tolerance')} /></div></Card>
  </div><Aside match step="how" title={say('changeLater')} text={say('changeLaterText')} /></div></>;
}

export function LabelsScreen() {
  const { say } = useText(), value = useValues();
  return <><Head title={say('labelsTitle')} text={say('labelsText')} /><div className="fs-columns"><div><Legend /><ErrorText name="labels" /><CapabilityGroups groups={LABEL_GROUPS} />
    <Card title={say('suppliesTitle')}><YesNo rows={BRAND_SUPPLIES} /></Card>
    <Card title={say('packingTitle')}><div className="fs-fields"><Field label={say('packOut')} hint={say('packOutHint')} {...value.text('packOut')} /><NumberField label={say('labelDays')} suffix={say('daysUnit')} {...value.number('labelDays')} /></div></Card>
  </div><Aside match step="labels" title={say('whyAsk')} text={say('labelsWhy')} /></div></>;
}

type Closure = { id: string; starts_on: string; ends_on: string; reason: string; status: string; revision: number };
const day = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export function CalendarScreen() {
  const { profile, setup, save, state, can, beforeNext, reload } = useSetup(), { say, l } = useText(), { user } = useAuth(), value = useValues(), allowed = can('calendar');
  const query = useDatabaseRows<Closure>('manufacturer_availability', user?.id, 'starts_on');
  const [days, setDays] = useState<number[] | null>(null), [zone, setZone] = useState<string | null>(null), [form, setForm] = useState({ open: false, start: '', end: '', kind: 'closure', note: '' }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const current = { days: days ?? state?.calendar?.workdays ?? [1, 2, 3, 4, 5], zone: zone ?? (state?.calendar?.workdays ? state.calendar.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') };
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC']; } }, []);
  useEffect(() => {
    if (!allowed) return;
    beforeNext.current = async () => {
      if (!current.days.length) throw new Error(say('errCalendar'));
      const saved = state?.calendar;
      if (saved?.workdays && saved.timezone === current.zone && JSON.stringify([...saved.workdays].sort()) === JSON.stringify([...current.days].sort())) return;
      await featureAction('save_calendar_schedule', { p_days: [...current.days].sort(), p_timezone: current.zone, p_revision: saved?.revision ?? null });
    };
    return () => { beforeNext.current = null; };
  });
  const change = async (args: Record<string, unknown>) => {
    setBusy(true); setError('');
    try { await featureAction('save_calendar_availability', args); await query.refresh(); await reload(); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : say('saveFailed')); return false; }
    finally { setBusy(false); }
  };
  const closures = query.rows.filter(row => row.status !== 'withdrawn' && row.ends_on >= today()).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const [booked, setBooked] = useState<{ key: string; units: number }[] | null>(null), analytics = can('analytics') && isSupabaseConfigured;
  useEffect(() => {
    let active = true; setBooked(null);
    if (analytics) void getSupabase().rpc('factory_statistics_v2', { p_days: 90 }).then(({ data, error: failed }) => { if (active && !failed && Array.isArray(data?.orders)) setBooked(bookedUnits(data.orders, Date.now(), 6)); });
    return () => { active = false; };
  }, [analytics]);
  const names = Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2024, 0, index + 1)).toLocaleDateString(activeLocale(), { weekday: 'short', timeZone: 'UTC' }));
  return <><Head title={say('calendarTitle')} text={say('calendarText')} /><div className="fs-columns"><div>
    {!allowed && <p className="fs-note">{say('calendarNoAccess')}</p>}
    <Card title={say('workingDays')}><div className="fs-chips" role="group" aria-label={say('workingDays')}>{names.map((name, index) => <button type="button" key={index} disabled={!allowed} aria-pressed={current.days.includes(index + 1)} onClick={() => setDays(current.days.includes(index + 1) ? current.days.filter(item => item !== index + 1) : [...current.days, index + 1])}>{name}</button>)}</div><ErrorText name="calendar" />
      <div className="fs-fields is-three"><Field type="time" label={say('opens')} {...value.text('opens')} /><Field type="time" label={say('closes')} {...value.text('closes')} />
        <div className="fs-field"><label htmlFor="fs-zone">{say('timezone')}</label><select id="fs-zone" disabled={!allowed} value={current.zone} onChange={event => setZone(event.target.value)}>{[...new Set([current.zone, ...zones])].map(name => <option key={name} value={name}>{name.replaceAll('_', ' ')}</option>)}</select></div></div>
      <div className="fs-rows"><div><span>{say('saturday')}</span><Segmented compact label={say('saturday')} value={setup.answers.saturday} options={[['yes', say('yes')], ['no', say('no')], ['ask', say('ask')]]} onChange={saturday => save({ answers: { ...setup.answers, saturday } })} /></div></div></Card>
    <Card title={say('closuresTitle')} hint={say('closuresHint')} action={allowed && !form.open ? <button type="button" className="fs-button" onClick={() => setForm({ ...form, open: true })}>{say('addClosure')}</button> : undefined}>
      {(error || query.error) && <p role="alert" className="fs-error">{l(error || query.error)}</p>}
      {form.open && <form className="fs-form" onSubmit={async event => {
        event.preventDefault();
        if (await change({ p_ranges: [{ start: form.start, end: form.end }], p_reason: [form.kind === 'holiday' ? 'Public holiday' : 'Factory closure', form.note.trim()].filter(Boolean).join(': '), p_id: null, p_revision: null, p_remove: false })) setForm({ open: false, start: '', end: '', kind: 'closure', note: '' });
      }}>
        <label>{say('from')}<input type="date" required min={today()} value={form.start} onChange={event => setForm({ ...form, start: event.target.value, end: form.end < event.target.value ? event.target.value : form.end })} /></label><label>{say('to')}<input type="date" required min={form.start || today()} value={form.end} onChange={event => setForm({ ...form, end: event.target.value })} /></label>
        <label>{say('closureKind')}<select value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value })}><option value="closure">{say('closureFactory')}</option><option value="holiday">{say('closureHoliday')}</option></select></label><label>{say('note')}<input maxLength={200} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} /></label>
        <div className="fs-actions-row is-wide"><button className="fs-primary" disabled={busy}>{say('addClosure')}</button><button type="button" className="fs-link" onClick={() => setForm({ ...form, open: false })}>{say('cancel')}</button></div></form>}
      {closures.length ? <ul className="fs-review">{closures.map(row => <li key={row.id}><div><b>{row.starts_on === row.ends_on ? day(row.starts_on) : day(row.starts_on) + ' – ' + day(row.ends_on)}</b><small>{row.reason.split(': ').map(part => l(part)).join(': ')}</small></div>{row.status === 'pending' && <i className="fs-tag is-warn">{say('waitingApproval')}</i>}
        {allowed && <button type="button" className="fs-link" disabled={busy} aria-label={say('removeNamed', { name: day(row.starts_on) })} onClick={() => void change({ p_ranges: [], p_reason: '', p_id: row.id, p_revision: row.revision, p_remove: true })}>{say('remove')}</button>}</li>)}</ul> : !query.loading && !query.error && <p className="fs-muted">{say('noClosures')}</p>}</Card>
    {booked && <Card title={say('bookedTitle')} hint={say('bookedHint')}><ul className="fs-booked">{booked.map(month => { const share = profile.monthlyCapacity ? Math.round(month.units / profile.monthlyCapacity * 100) : null; return <li key={month.key}><span>{new Date(month.key + '-01T12:00:00Z').toLocaleDateString(activeLocale(), { month: 'short', year: '2-digit', timeZone: 'UTC' })}</span><div className="fs-bar" aria-hidden><i style={{ width: Math.min(100, share ?? 0) + '%' }} /></div><b>{share === null ? say('units', { count: month.units.toLocaleString(activeLocale()) }) : say('bookedShare', { units: month.units.toLocaleString(activeLocale()), share })}</b></li>; })}</ul></Card>}
  </div><Aside step="calendar" title={say('whyAsk')} text={say('calendarWhy')} /></div></>;
}

export function QualityScreen() {
  const { setup, save } = useSetup(), { say } = useText(), value = useValues(), who = setup.values.qcWho;
  return <><Head title={say('qualityTitle')} text={say('qualityText')} /><div className="fs-columns"><div>
    <Card title={say('qcWho')}><Segmented label={say('qcWho')} value={who} options={[['in_house', say('qcInHouse')], ['third_party', say('qcThird')], ['none', say('qcNone')]]} onChange={qcWho => save({ values: { ...setup.values, qcWho } })} /><ErrorText name="qcWho" />
      {who && who !== 'none' && <div className="fs-fields">{who === 'in_house' ? <NumberField label={say('qcPeople')} {...value.number('qcPeople')} /> : <Field label={say('qcPartner')} {...value.text('qcPartner')} />}</div>}</Card>
    <Card title={say('qcWhen')}><YesNo rows={QC_WHEN} /></Card>
    <Card title={say('qcFinalTitle')}><div className="fs-fields is-three"><Field type="select" label={say('aql')} list={['1.5', '2.5', '4.0']} {...value.text('aql')} /><Field label={say('tolerance')} suffix="cm" {...value.text('tolerance')} /><NumberField label={say('piecesPer500')} {...value.number('piecesPer500')} /></div></Card>
    <Card title={say('qcProof')} hint={say('qcProofHint')}><YesNo rows={QC_PROOF} /></Card>
    <Card title={say('qcWrong')}><Segmented label={say('qcWrong')} value={setup.values.qcFix} options={[['rework', say('fixRework')], ['remake', say('fixRemake')], ['credit', say('fixCredit')], ['case', say('fixCase')]]} onChange={qcFix => save({ values: { ...setup.values, qcFix } })} /><div className="fs-fields"><NumberField label={say('reworkDays')} suffix={say('daysUnit')} {...value.number('reworkDays')} /></div></Card>
  </div><Aside step="quality" title={say('whyAsk')} text={say('qualityWhy')} /></div></>;
}
