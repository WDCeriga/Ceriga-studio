import { useMemo, useState } from 'react';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { translateInterfaceLabel, useCerigaTranslation } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { count, fromDay, s, weekday, workingWeek, type Capacity } from '../../lib/schedule';
import { CalendarSyncPanel } from '../../components/schedule/CalendarSyncPanel';
import { AreasTable, LinesTable, MinutesTable, PartnersTable, RuleField, useCapacity, WorkingTime, type CardProps } from '../../components/schedule/CapacityEditor';
import { Btn, Labeled, Loading } from '../../components/schedule/scheduleParts';

/** Settings → Capacity & lines (Figma "MF · 07"). Every change is saved on its own. */
export const SettingsCard = ({ title, hint, action, children }: CardProps) => <section className="st2-card"><header><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>{action}</header>{children}</section>;
type Api = ReturnType<typeof useCapacity>;

export function CapacityLinesSettings() {
  useCerigaTranslation();
  const api = useCapacity(), { capacity, error, state } = api, { access } = useFactoryAccess(), calendar = !!access?.permissions.includes('calendar');
  return <div className="sa-portal admin-statistics st2 mf-stats sc-page sc-settings">
    <header className="sa-page-head"><div><h1>{s('settingsTitle')}</h1><p className="sa-page-sub">{s('settingsHelp')}</p></div>{capacity && <span className="sc-saved" role="status">{s(state === 'saving' ? 'saving' : state === 'error' ? 'notSaved' : 'allSaved')}</span>}</header>
    {error && <div className="st-error" role="alert"><span>{translateInterfaceLabel(error)}</span><button type="button" onClick={() => void api.load()}>{s('retry')}</button></div>}
    {!capacity ? !error && <Loading /> : <div className="sc-stack">
      <Method api={api} capacity={capacity} />
      <LinesTable api={api} capacity={capacity} Card={SettingsCard} />
      <AreasTable api={api} capacity={capacity} Card={SettingsCard} />
      <MinutesTable api={api} capacity={capacity} Card={SettingsCard} full />
      <WorkingTime api={api} capacity={capacity} Card={SettingsCard} />
      {calendar && <WorkingDays capacity={capacity} onSaved={api.load} />}
      <Rules api={api} capacity={capacity} />
      <PartnersTable api={api} capacity={capacity} Card={SettingsCard} />
      {calendar && <SettingsCard title={s('calendarSync')} hint={s('syncIntro')}><CalendarSyncPanel /></SettingsCard>}
    </div>}
  </div>;
}
function Method({ api, capacity }: { api: Api; capacity: Capacity }) {
  const { method } = capacity.rules, ready = capacity.lines.some(line => line.area === 'sewing');
  return <SettingsCard title={s('methodTitle')} hint={s('methodHelp')}><div className="sc-choice" role="group" aria-label={s('methodTitle')}>
    {(['monthly', 'lines'] as const).map(id => <button type="button" key={id} aria-pressed={method === id} disabled={id === 'lines' && !ready} onClick={() => { if (method !== id) void api.save('factory_planning_save', { p_rules: { method: id } }); }}><b>{s('method_' + id)}</b><small>{id === 'monthly' ? s('method_monthlyHelp', { value: count(capacity.monthly) }) : s(ready ? 'method_linesHelp' : 'method_linesFirst')}</small></button>)}</div></SettingsCard>;
}
function Switch({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled?: boolean; onChange?: (value: boolean) => void }) {
  return <div className="sc-switch"><div><b>{label}</b><small>{help}</small></div><label className="st2-toggle"><input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange?.(event.target.checked)} /><span aria-hidden /></label></div>;
}
function Rules({ api, capacity: { rules } }: { api: Api; capacity: Capacity }) {
  return <SettingsCard title={s('rulesTitle')} hint={s('rulesHelp')}><div className="sc-fields"><RuleField api={api} rules={rules} name="bufferDays" label={s('buffer')} hint={s('bufferHint')} suffix={s('days')} min={0} max={60} /><RuleField api={api} rules={rules} name="warnOver" label={s('warnOver')} suffix="%" min={50} max={100} /></div>
    <Switch label={s('pencilQuotes')} help={s('pencilQuotesHelp')} checked={rules.pencilQuotes} onChange={pencilQuotes => void api.save('factory_planning_save', { p_rules: { pencilQuotes } })} />
    <Switch label={s('dailyPlan')} help={s('dailyPlanHelp')} checked={false} disabled /></SettingsCard>;
}
/** Working days and time zone: the same setting as before, saved by the calendar's own function. */
function WorkingDays({ capacity, onSaved }: { capacity: Capacity; onSaved: () => Promise<void> }) {
  const saved = workingWeek(capacity), [days, setDays] = useState(saved), [zone, setZone] = useState(capacity.timezone), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC']; } }, []);
  const changed = !capacity.workdays || zone !== capacity.timezone || [...days].sort().join() !== [...saved].sort().join();
  const submit = async () => {
    setBusy(true); setError('');
    const { error: failed } = await getSupabase().rpc('save_calendar_schedule', { p_days: [...days].sort(), p_timezone: zone, p_revision: capacity.revision });
    if (failed) setError(failed.message); else await onSaved();
    setBusy(false);
  };
  // 4 January 1970 was a Sunday, so day 4 is the first Monday counted from the epoch.
  return <SettingsCard title={s('workingDays')} hint={s('workingDaysHelp')} action={<Btn kind="primary" disabled={busy || !changed || !days.length} onClick={() => void submit()}>{busy ? s('saving') : s('save')}</Btn>}>
    <div className="sc-chips" role="group" aria-label={s('workingDays')}>{[1, 2, 3, 4, 5, 6, 7].map(day => <button type="button" key={day} aria-pressed={days.includes(day)} onClick={() => setDays(days.includes(day) ? days.filter(item => item !== day) : [...days, day])}>{weekday(fromDay(day + 3))}</button>)}</div>
    <Labeled label={s('timezone')}><select className="sa-input sa-select" value={zone} onChange={event => setZone(event.target.value)}>{[...new Set([zone, ...zones])].map(name => <option key={name} value={name}>{name.replaceAll('_', ' ')}</option>)}</select></Labeled>
    {error && <p role="alert" className="sc-alert">{translateInterfaceLabel(error)}</p>}</SettingsCard>;
}
