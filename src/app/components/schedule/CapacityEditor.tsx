import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { count, garmentKey, garmentLabel, lineMinutes, lineMonthly, minutesFor, s, stageLabel, typicalMinutes, type Area, type Capacity, type Line, type Partner, type Rules, type StageKey } from '../../lib/schedule';
import { getSupabase } from '../../lib/supabaseClient';
import { distinctGarments } from './FitCheck';
import { lineHelp } from './FactoryCapacity';
import { Btn, Labeled, Modal } from './scheduleParts';

/** Lines, minutes, partners and planning rules. Used by Settings → Capacity & lines and by the setup step "Production lines". */
export function useCapacity() {
  const [capacity, setCapacity] = useState<Capacity | null>(null), [error, setError] = useState(''), [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const alive = useRef(true), queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const accept = (data: unknown) => { const value = data as Capacity | null; if (value?.rules && Array.isArray(value.lines)) setCapacity(value); };
  const load = useCallback(async () => {
    const { data, error: failed } = await getSupabase().rpc('factory_capacity');
    if (!alive.current) return;
    if (failed) setError(failed.message); else { setError(''); accept(data); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  /** Saves one after another, so quick changes never overtake each other. Returns the reason when it failed. */
  const save = useCallback((name: string, args: Record<string, unknown>): Promise<string> => {
    const next = queue.current.then(async () => {
      if (alive.current) setState('saving');
      const { data, error: failed } = await getSupabase().rpc(name, args);
      if (!alive.current) return failed?.message ?? '';
      if (failed) { setState('error'); setError(failed.message); return failed.message; }
      accept(data); setState('saved'); setError(''); return '';
    });
    queue.current = next; return next;
  }, []);
  return { capacity, error, state, load, save };
}
type Api = ReturnType<typeof useCapacity>;
export type CardProps = { title: string; hint?: string; action?: ReactNode; children?: ReactNode };
export type EditorProps = { api: Api; capacity: Capacity; Card: (props: CardProps) => ReactNode };
const AREAS: Area[] = ['cutting', 'printing', 'embroidery', 'washes'], SERVICES = ['sewing', 'printing', 'embroidery', 'washes', 'labels', 'other'];
const sewingLines = (capacity: Capacity) => capacity.lines.filter(line => line.area === 'sewing');
const EditLink = ({ name, text, onClick }: { name: string; text: string; onClick: () => void }) => <button type="button" className="st2-link" aria-label={s('editNamed', { name })} onClick={onClick}>{text}</button>;

export function LinesTable({ api, capacity, Card }: EditorProps) {
  const [edit, setEdit] = useState<Line | 'new' | null>(null), lines = sewingLines(capacity);
  return <Card title={s('yourLines')} hint={s('yourLinesHelp')} action={<Btn onClick={() => setEdit('new')}>{s('addLine')}</Btn>}>
    {!lines.length ? <p className="st-empty">{s('noLines')}</p> : <div className="st-table-wrap"><table className="st2-table">
      <thead><tr>{['line', 'makes', 'machines', 'people', 'shifts', 'perMonthShort'].map(key => <th key={key} scope="col">{s(key)}</th>)}<th scope="col"><span className="sr-only">{s('edit')}</span></th></tr></thead>
      <tbody>{lines.map(line => <tr key={line.id}><th scope="row">{line.name}{line.lead && <small className="sc-sub">{s('leadName', { name: line.lead })}</small>}</th><td>{line.garments.length ? line.garments.map(garmentLabel).join(', ') : s('anything')}</td><td>{line.machines ?? '—'}</td><td>{line.people ?? '—'}</td><td>{line.shifts}</td>
        <td>{s('about', { value: count(lineMonthly(line, capacity)) })}</td><td><EditLink name={line.name} text={s('edit')} onClick={() => setEdit(line)} /></td></tr>)}</tbody></table></div>}
    {edit && <LineDialog api={api} capacity={capacity} line={edit === 'new' ? null : edit} area="sewing" onClose={() => setEdit(null)} />}</Card>;
}

function LineDialog({ api, capacity, line, area, onClose }: { api: Api; capacity: Capacity; line: Line | null; area: Area; onClose: () => void }) {
  const sewing = area === 'sewing', areaName = stageLabel(area as StageKey);
  const [value, setValue] = useState({ name: line?.name ?? (sewing ? s('lineNumber', { number: sewingLines(capacity).length + 1 }) : areaName), garments: line?.garments ?? [], machines: String(line?.machines ?? ''), people: String(line?.people ?? ''), shifts: String(line?.shifts ?? 1), lead: line?.lead ?? '', dailyUnits: String(line?.dailyUnits ?? ''), partnerId: line?.partnerId ?? '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const out = !sewing && !!value.partnerId, partners = capacity.partners.filter(item => item.service === area || item.id === value.partnerId);
  const run = async (args: Record<string, unknown>) => { setBusy(true); setError(''); const failed = await api.save('factory_line_save', args); setBusy(false); if (failed) setError(failed); else onClose(); };
  const digits = (key: 'machines' | 'people' | 'shifts' | 'dailyUnits') => ({ className: 'sa-input', inputMode: 'numeric' as const, value: value[key], onChange: (event: { target: { value: string } }) => setValue({ ...value, [key]: event.target.value.replace(/\D/g, '').slice(0, 6) }) });
  const has = (name: string) => value.garments.some(item => garmentKey(item) === garmentKey(name));
  return <Modal title={line ? s('editNamed', { name: line.name }) : sewing ? s('addLine') : s('addArea', { name: areaName })} busy={busy} error={error} submit={s('save')} onClose={onClose}
    onSubmit={() => void run({ p_id: line?.id ?? null, p_line: { area, ...value, dailyUnits: out ? '' : value.dailyUnits } })}>
    <div className="sc-fields"><Labeled label={s('name')}><input className="sa-input" required maxLength={80} value={value.name} onChange={event => setValue({ ...value, name: event.target.value })} /></Labeled>
      {sewing ? <><Labeled label={s('machines')}><input {...digits('machines')} /></Labeled><Labeled label={s('people')} hint={s('peopleHint')}><input {...digits('people')} /></Labeled><Labeled label={s('shifts')}><input {...digits('shifts')} required pattern="[1-4]" /></Labeled>
        <Labeled label={s('lead')}><input className="sa-input" maxLength={80} value={value.lead} onChange={event => setValue({ ...value, lead: event.target.value })} /></Labeled></>
        : <><Labeled label={s('where')}><select className="sa-input sa-select" value={value.partnerId} onChange={event => setValue({ ...value, partnerId: event.target.value })}><option value="">{s('inHouse')}</option>{partners.map(item => <option key={item.id} value={item.id}>{s('atPartner', { name: item.name })}</option>)}</select></Labeled>
          {!out && <Labeled label={s('piecesPerDay')}><input {...digits('dailyUnits')} required /></Labeled>}</>}</div>
    {sewing && capacity.garments.length > 0 && <fieldset className="sc-chips"><legend>{s('makes')}</legend><p className="st-muted">{s('makesHint')}</p>
      {distinctGarments([...capacity.garments, ...value.garments]).map(name => <button type="button" key={name} aria-pressed={has(name)} onClick={() => setValue({ ...value, garments: has(name) ? value.garments.filter(item => garmentKey(item) !== garmentKey(name)) : [...value.garments, name] })}>{garmentLabel(name)}</button>)}</fieldset>}
    {!sewing && !partners.length && <p className="st2-foot">{s('partnerFirst')}</p>}
    {line && <div className="sc-actions">{sure ? <><span className="st-muted">{s('removeLineHelp')}</span><Btn disabled={busy} onClick={() => void run({ p_id: line.id, p_line: null, p_remove: true })}>{s('removeSure')}</Btn></> : <button type="button" className="st2-link" onClick={() => setSure(true)}>{s('remove')}</button>}</div>}
  </Modal>;
}

export function AreasTable({ api, capacity, Card }: EditorProps) {
  const [edit, setEdit] = useState<{ area: Area; line: Line | null } | null>(null);
  return <Card title={s('otherAreas')} hint={s('otherAreasHelp')}><dl className="st2-rows">{AREAS.map(area => {
    const line = capacity.lines.find(item => item.area === area) ?? null, partner = capacity.partners.find(item => item.id === line?.partnerId), name = line?.name ?? stageLabel(area as StageKey);
    return <div key={area}><dt>{name}</dt><dd>{line ? <><small>{partner ? s('partnerDays', { service: partner.name, count: partner.days }) : lineHelp(line)}</small><span className="st-outcome">{s(partner ? 'outsourced' : 'inHouse')}</span></> : <small>{s('notSet')}</small>}<EditLink name={name} text={s(line ? 'edit' : 'add')} onClick={() => setEdit({ area, line })} /></dd></div>;
  })}</dl>{edit && <LineDialog api={api} capacity={capacity} line={edit.line} area={edit.area} onClose={() => setEdit(null)} />}</Card>;
}

type MinutesPatch = { sewing?: string; finishing?: string; lineId?: string };
export function MinutesTable({ api, capacity, Card, full }: EditorProps & { full?: boolean }) {
  const [all, setAll] = useState(false), names = distinctGarments([...capacity.garments, ...capacity.minutes.map(item => item.garment)]), shown = all ? names : names.slice(0, 6);
  const change = (garment: string, patch: MinutesPatch) => {
    const old = minutesFor(capacity, garment), row = { garment: old?.garment ?? garment, sewing: String(old?.sewing ?? ''), finishing: String(old?.finishing ?? ''), lineId: old?.lineId ?? '', ...patch };
    // A finishing time or a line needs a sewing time next to it: the typical one, until the factory enters its own.
    if (!row.sewing && patch.sewing === undefined) row.sewing = String(typicalMinutes(garment));
    void api.save('factory_minutes_save', { p_rows: [row] });
  };
  return <Card title={s('minutesTitle')} hint={s('minutesHelp')}>{!names.length ? <p className="st-empty">{s('noGarments')}</p> : <div className="st-table-wrap"><table className="st2-table sc-minutes">
    <thead><tr><th scope="col">{s('garment')}</th><th scope="col">{s('typical')}</th><th scope="col">{s('yours')}</th>{full && <><th scope="col">{stageLabel('finishing')}</th><th scope="col">{s('line')}</th></>}</tr></thead>
    <tbody>{shown.map(name => { const own = minutesFor(capacity, name), label = garmentLabel(name); return <tr key={name}><th scope="row">{label}</th><td>{s('minutesShort', { value: typicalMinutes(name) })}</td>
      <td><MinuteInput key={'s' + own?.sewing} label={s('sewingFor', { name: label })} value={own?.sewing} placeholder={String(typicalMinutes(name))} onSave={sewing => change(name, { sewing })} />{!own && <span className="st-outcome">{s('preset')}</span>}</td>
      {full && <><td><MinuteInput key={'f' + own?.finishing} label={s('finishingFor', { name: label })} value={own?.finishing ?? undefined} placeholder="—" onSave={finishing => change(name, { finishing })} /></td>
        <td><select className="sa-input sa-select" aria-label={s('lineFor', { name: label })} value={own?.lineId ?? ''} onChange={event => change(name, { lineId: event.target.value })}><option value="">{s('bestLine')}</option>{sewingLines(capacity).map(line => <option key={line.id} value={line.id}>{line.name}</option>)}</select></td></>}</tr>; })}</tbody></table></div>}
    {names.length > 6 && <button type="button" className="st2-link" onClick={() => setAll(!all)}>{all ? s('showLess') : s('moreGarments', { count: names.length - 6 })}</button>}</Card>;
}
function MinuteInput({ label, value, placeholder, onSave }: { label: string; value?: number; placeholder: string; onSave: (value: string) => void }) {
  const saved = value === undefined ? '' : String(value), [text, setText] = useState(saved);
  const commit = () => { const clean = text.replace(',', '.').trim(); if (clean !== saved && (clean === '' || Number(clean) >= 0)) onSave(clean); };
  return <input className="sa-input sc-small" inputMode="decimal" aria-label={label} placeholder={placeholder} value={text} onChange={event => setText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />;
}

/** A number that saves when the person leaves the field. */
export function RuleField({ api, rules, name, label, hint, suffix, min, max }: { api: Api; rules: Rules; name: keyof Rules; label: string; hint?: string; suffix?: string; min: number; max: number }) {
  const saved = String(rules[name]), [text, setText] = useState(saved), [bad, setBad] = useState(false);
  useEffect(() => { setText(saved); setBad(false); }, [saved]);
  const commit = () => {
    const value = Number(text.replace(',', '.')), wrong = !text || !(value >= min && value <= max) || (name !== 'shiftHours' && !Number.isInteger(value));
    setBad(wrong); if (!wrong && String(value) !== saved) void api.save('factory_planning_save', { p_rules: { [name]: value } });
  };
  return <Labeled label={label} hint={bad ? s('between', { min, max }) : hint}><span className="sc-suffix"><input className="sa-input" inputMode="decimal" aria-invalid={bad} value={text} onChange={event => setText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 4))} onBlur={commit} />{suffix && <em>{suffix}</em>}</span></Labeled>;
}
export function WorkingTime({ api, capacity: { rules }, Card }: EditorProps) {
  return <Card title={s('workingTime')} hint={s('workingTimeHelp')}><div className="sc-fields is-three"><RuleField api={api} rules={rules} name="shiftHours" label={s('shiftLength')} suffix={s('hours')} min={1} max={24} />
    <RuleField api={api} rules={rules} name="efficiency" label={s('efficiency')} hint={s('efficiencyHint')} suffix="%" min={10} max={100} /><RuleField api={api} rules={rules} name="overtime" label={s('saturdayOvertime')} hint={s('overtimeHint')} suffix={s('aMonth')} min={0} max={5} /></div></Card>;
}

export function PartnersTable({ api, capacity, Card }: EditorProps) {
  const [edit, setEdit] = useState<Partner | 'new' | null>(null);
  return <Card title={s('partners')} hint={s('partnersHelp')} action={<Btn onClick={() => setEdit('new')}>{s('addPartner')}</Btn>}>
    {!capacity.partners.length ? <p className="st-empty">{s('noPartners')}</p> : <dl className="st2-rows">{capacity.partners.map(item => <div key={item.id}><dt>{item.name}</dt><dd><small>{s('partnerDays', { service: s('service_' + item.service), count: item.days })}</small><EditLink name={item.name} text={s('edit')} onClick={() => setEdit(item)} /></dd></div>)}</dl>}
    {edit && <PartnerDialog api={api} partner={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}</Card>;
}
function PartnerDialog({ api, partner, onClose }: { api: Api; partner: Partner | null; onClose: () => void }) {
  const [value, setValue] = useState({ name: partner?.name ?? '', service: partner?.service ?? 'washes', days: String(partner?.days ?? '') }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (args: Record<string, unknown>) => { setBusy(true); setError(''); const failed = await api.save('factory_partner_save', args); setBusy(false); if (failed) setError(failed); else onClose(); };
  return <Modal title={partner ? s('editNamed', { name: partner.name }) : s('addPartner')} busy={busy} error={error} submit={s('save')} onClose={onClose} onSubmit={() => void run({ p_id: partner?.id ?? null, p_partner: value })}>
    <div className="sc-fields"><Labeled label={s('name')}><input className="sa-input" required maxLength={120} value={value.name} onChange={event => setValue({ ...value, name: event.target.value })} /></Labeled>
      <Labeled label={s('service')}><select className="sa-input sa-select" value={value.service} onChange={event => setValue({ ...value, service: event.target.value })}>{SERVICES.map(id => <option key={id} value={id}>{s('service_' + id)}</option>)}</select></Labeled>
      <Labeled label={s('daysAway')} hint={s('daysAwayHint')}><input className="sa-input" required inputMode="numeric" value={value.days} onChange={event => setValue({ ...value, days: event.target.value.replace(/\D/g, '').slice(0, 3) })} /></Labeled></div>
    {partner && <div className="sc-actions"><button type="button" className="st2-link" disabled={busy} onClick={() => void run({ p_id: partner.id, p_partner: null, p_remove: true })}>{s('remove')}</button></div>}
  </Modal>;
}

/** "Your capacity": what the lines add up to. */
export function CapacitySummary({ capacity }: { capacity: Capacity }) {
  const lines = sewingLines(capacity), total = lines.reduce((sum, line) => sum + lineMonthly(line, capacity), 0);
  if (!lines.length) return <p className="st-muted">{s('capacityLater')}</p>;
  return <><p className="sc-total"><strong>{s('about', { value: count(total) })}</strong> <span>{s('unitsMonth')}</span></p>
    <dl className="st2-rows">{lines.map(line => <div key={line.id}><dt>{line.name}</dt><dd><small>{s('minutesDay', { value: count(Math.round(lineMinutes(line, capacity.rules))) })}</small>{s('about', { value: count(lineMonthly(line, capacity)) })}</dd></div>)}</dl></>;
}
