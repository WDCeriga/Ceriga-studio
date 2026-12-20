import { useRef, useState } from 'react';
import { Check, FileText, PencilLine, Phone, Upload } from 'lucide-react';
import { Link } from 'react-router';
import { activeLocale } from '../../../i18n/i18n';
import { applySuggestion, factorySetup, LANGUAGES, levelReady, nextStep, SETUP_GROUPS, stepDone, templateItems, TEMPLATES, type ImportItem, type StepId } from '../../../data/factorySetup';
import { findAnswers, IMPORT_TYPES, mergeFinds, readFactoryFile } from '../../../lib/factorySetupImport';
import type { CompleteManufacturerProfile } from '../../../data/manufacturerOnboardingTypes';
import { Card, Field, Head, Segmented, useSetup, useText, type SetupRequest } from './parts';

export const factsOf = (state: ReturnType<typeof useSetup>['state']) => ({ calendarSet: !!state?.calendar?.workdays?.length, documents: state?.verification.status, portfolio: state?.portfolio });

/** Reads files on this device and adds what it finds to the review list. */
export function useImport() {
  const { setup, save, go } = useSetup(), { say, l } = useText(), [reading, setReading] = useState(false), [error, setError] = useState('');
  const read = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 10); if (!files.length) return;
    setReading(true); setError('');
    const problems: string[] = [], names: string[] = [], finds: ReturnType<typeof findAnswers> = [];
    for (const file of files) try {
      const text = await readFactoryFile(file);
      if (text.trim().length < 20) problems.push(say('importNoText', { name: file.name })); else { names.push(file.name); finds.push(...findAnswers(text, file.name)); }
    } catch (cause) { problems.push(file.name + ': ' + l(cause instanceof Error ? cause.message : say('importFailed'))); }
    setReading(false); setError(problems.join(' '));
    if (!names.length) return;
    const waiting = (setup.imports?.items ?? []).flatMap(item => (item.options ?? [item.value]).map(value => ({ target: item.target, value, source: item.source, quote: item.quote, state: item.state === 'clear' ? 'clear' as const : 'look' as const })));
    save({ start: 'upload', imports: { files: [...new Set([...(setup.imports?.files ?? []), ...names])], items: mergeFinds([...waiting, ...finds]) } });
    go('import');
  };
  return { read, reading, error };
}
export function FileButton({ onFiles, accept, multiple, children, primary, disabled }: { onFiles: (files: FileList | null) => void; accept: string; multiple?: boolean; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return <><input ref={input} hidden type="file" accept={accept} multiple={multiple} onChange={event => { onFiles(event.target.files); event.target.value = ''; }} /><button type="button" className={primary ? 'fs-primary' : 'fs-button'} disabled={disabled} onClick={() => input.current?.click()}>{children}</button></>;
}

export function RequestForm({ kind, onDone }: { kind: SetupRequest['kind']; onDone?: () => void }) {
  const { run, busy } = useSetup(), { say } = useText(), [when, setWhen] = useState(''), [language, setLanguage] = useState('English'), [message, setMessage] = useState('');
  const local = (ms: number) => new Date(ms - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  return <form className="fs-form" onSubmit={async event => { event.preventDefault(); if (await run('factory_setup_request', { p_kind: kind, p_language: language, p_preferred: when ? new Date(when).toISOString() : null, p_message: message })) { setMessage(''); setWhen(''); onDone?.(); } }}>
    {kind !== 'help' && <label>{say('requestWhen')}<input type="datetime-local" required min={local(Date.now() + 36e5)} max={local(Date.now() + 89 * 864e5)} value={when} onChange={event => setWhen(event.target.value)} /></label>}
    <label>{say('requestLanguage')}<select value={language} onChange={event => setLanguage(event.target.value)}>{LANGUAGES.map(name => <option key={name}>{String(name)}</option>)}</select></label>
    <label className="is-wide">{say(kind === 'help' ? 'requestQuestion' : 'requestNote')}<textarea rows={3} maxLength={2000} required={kind === 'help'} value={message} onChange={event => setMessage(event.target.value)} /></label>
    <button className="fs-primary" disabled={busy}>{say(kind === 'help' ? 'requestSend' : kind === 'call' ? 'requestCall' : 'requestTour')}</button>
  </form>;
}
export function RequestList({ kinds }: { kinds: SetupRequest['kind'][] }) {
  const { state, run, busy } = useSetup(), { say } = useText(), rows = (state?.requests ?? []).filter(item => kinds.includes(item.kind) && item.status !== 'cancelled').slice(0, 5);
  if (!rows.length) return null;
  return <ul className="fs-requests">{rows.map(item => <li key={item.id}><span><b>{say('request_' + item.kind)}</b><small>{item.preferredAt ? new Date(item.preferredAt).toLocaleString(activeLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : item.message}</small></span><i className={'fs-tag is-' + item.status}>{say('status_' + item.status)}</i>
    {item.status === 'open' && <button type="button" className="fs-link" disabled={busy} onClick={() => void run('factory_setup_request_cancel', { p_id: item.id })}>{say('cancel')}</button>}</li>)}</ul>;
}

export function StartScreen() {
  const { profile, setup, save, go, state } = useSetup(), { say, l } = useText(), [open, setOpen] = useState<'' | 'template' | 'call'>(''), upload = useImport(), facts = factsOf(state);
  const ready = levelReady(profile, facts) && profile.onboardingComplete, next = nextStep(profile, facts);
  const level = (id: string) => { const steps = SETUP_GROUPS.find(group => group.id === id)!.steps as readonly StepId[], done = steps.filter(step => stepDone(step, profile, facts)).length; return { done, total: steps.length }; };
  return <div className="fs-start">
    <Head title={ready ? say('readyTitle') : profile.factoryName ? say('welcome', { name: profile.factoryName }) : say('welcomeNoName')} text={ready ? say('readyText') : say('startText')} />
    {ready && <div className="fs-actions-row"><Link className="fs-primary" to="/manufacturer" state={{ manufacturerOnboardingComplete: true }}>{say('toDashboard')}</Link>{next && <button type="button" className="fs-button" onClick={() => go(next)}>{say('continueSetup')}</button>}</div>}
    <div className="fs-starts">
      <Card title={<><Upload size={16} aria-hidden />{say('uploadTitle')}<i className="fs-tag is-good">{say('fastest')}</i></>}><p>{say('uploadText')}</p><p className="fs-muted">{say('uploadPrivacy')}</p>{upload.error && <p role="alert" className="fs-error">{upload.error}</p>}
        <FileButton primary multiple accept={IMPORT_TYPES} disabled={upload.reading} onFiles={files => void upload.read(files)}>{upload.reading ? say('reading') : say('uploadButton')}</FileButton>{setup.imports && <button type="button" className="fs-link" onClick={() => go('import')}>{say('reviewWaiting', { count: setup.imports.items.length })}</button>}</Card>
      <Card title={<><FileText size={16} aria-hidden />{say('templateTitle')}</>}><p>{say('templateText')}</p>{open === 'template' ? <div className="fs-chips" role="group" aria-label={say('templateTitle')}>{TEMPLATES.map(template => <button type="button" key={template.id} onClick={() => { save({ start: 'template', imports: { files: [], items: templateItems(template) } }); go('import'); }}>{l(template.name)}</button>)}</div>
        : <button type="button" className="fs-button" onClick={() => setOpen('template')}>{say('templateButton')}</button>}</Card>
      <Card title={<><Phone size={16} aria-hidden />{say('callTitle')}</>}><p>{say('callText')}</p><RequestList kinds={['call']} />{open === 'call' ? <RequestForm kind="call" onDone={() => { save({ start: 'ceriga' }); setOpen(''); }} /> : <button type="button" className="fs-button" onClick={() => setOpen('call')}>{say('callButton')}</button>}</Card>
      <Card title={<><PencilLine size={16} aria-hidden />{say('selfTitle')}</>}><p>{say('selfText')}</p><button type="button" className="fs-button" onClick={() => { save({ start: 'self' }); go(next ?? 'factory'); }}>{setup.done.length ? say('continueSetup') : say('selfButton')}</button></Card>
    </div>
    <Card title={say('levelsTitle')}><ol className="fs-levels">{(['ready', 'full', 'verified'] as const).map((id, index) => { const { done, total } = level(id); return <li key={id} data-done={done === total || undefined}><span>{done === total ? <Check size={14} aria-hidden /> : index + 1}</span><div><b>{say('group_' + id)}</b><small>{say('levelTime_' + id)} · {say('answered', { done, total })}</small><p>{say('level_' + id)}</p></div></li>; })}</ol></Card>
  </div>;
}

const NUMBERS = ['generalMoq', 'monthlyCapacity', 'maxSingleOrderQuantity', 'employeeCount', 'value:machines'];
export function ImportScreen() {
  const { profile, setup, change, save, go } = useSetup(), { say, l } = useText(), upload = useImport(), items = setup.imports?.items ?? [], [editing, setEditing] = useState(''), [draft, setDraft] = useState(''), [problem, setProblem] = useState('');
  const methods = [['in_house', say('inHouse')], ['outsourced', say('outsourced')], ['no', say('no')], ['ask', say('ask')]] as const;
  const name = (item: ImportItem) => { const [kind, rest] = item.target.split(/:(.*)/s); return kind === 'field' || kind === 'value' ? say('import_' + rest) : say('importKind_' + kind) + ': ' + l(rest); };
  const value = (item: ImportItem, raw = item.value) => item.target.startsWith('cap:') ? methods.find(([id]) => id === raw)?.[1] ?? raw : NUMBERS.some(key => item.target.endsWith(key)) ? Number(raw).toLocaleString(activeLocale()) : /Lead$/.test(item.target) ? say('days', { count: raw }) : /^(field|value):/.test(item.target) ? raw : say('yes');
  const confirm = (chosen: [ImportItem, string][]) => {
    let next: CompleteManufacturerProfile = profile; const used = new Set<string>();
    for (const [item, raw] of chosen) { const patch = applySuggestion(next, item.target, raw); if (patch) { next = { ...next, ...patch }; used.add(item.id); } }
    setProblem(used.size < chosen.length ? say('importInvalid') : '');
    if (!used.size) return;
    const nextSetup = factorySetup(next), patch = Object.fromEntries(Object.entries(next).filter(([key, v]) => v !== (profile as any)[key]));
    change({ ...patch, factorySetup: { ...nextSetup, imports: { files: setup.imports?.files ?? [], items: items.filter(item => !used.has(item.id)) } } }); setEditing('');
  };
  const skip = (item: ImportItem) => save({ imports: { files: setup.imports?.files ?? [], items: items.filter(other => other.id !== item.id) } });
  const clear = items.filter(item => item.state === 'clear'), look = items.filter(item => item.state !== 'clear');
  const missing = setup.start === 'upload' ? (['monthlyCapacity', 'generalMoq', 'maxSingleOrderQuantity', 'bulkLead', 'workdays'] as const).filter(key => !items.some(item => item.target === 'field:' + key) && !(key === 'bulkLead' ? profile.bulkLeadTimeMinDays : key === 'workdays' ? setup.done.includes('calendar') : profile[key])) : [];
  const row = (item: ImportItem) => <li key={item.id} data-state={item.state}><div><b>{name(item)}</b><small>{say('importFrom', { source: l(item.source) })}{item.quote && item.state !== 'clear' ? ' · “' + item.quote + '”' : ''}</small></div>
    {editing === item.id ? <form onSubmit={event => { event.preventDefault(); confirm([[item, draft]]); }}><input autoFocus aria-label={name(item)} value={draft} maxLength={200} onChange={event => setDraft(event.target.value)} /><button className="fs-button">{say('confirm')}</button></form>
      : item.target.startsWith('cap:') && item.state !== 'clear' ? <Segmented compact label={name(item)} options={methods} onChange={answer => confirm([[item, answer]])} />
      : item.state === 'conflict' ? <div className="fs-actions-row">{item.options!.map(option => <button type="button" key={option} className="fs-button" onClick={() => confirm([[item, option]])}>{say('use', { value: value(item, option) })}</button>)}</div>
      : <div className="fs-actions-row"><span>{value(item)}</span>{/^(field|value):/.test(item.target) && <button type="button" className="fs-link" onClick={() => { setEditing(item.id); setDraft(item.value); }}>{say('edit')}</button>}<button type="button" className="fs-button" onClick={() => confirm([[item, item.value]])}>{say('confirm')}</button></div>}
    <button type="button" className="fs-link" onClick={() => skip(item)} aria-label={say('removeNamed', { name: name(item) })}>{say('remove')}</button></li>;
  return <><Head title={setup.start === 'template' ? say('importTemplateTitle') : say('importTitle')} text={say('importText')} />
    {!!setup.imports?.files.length && <div className="fs-actions-row">{setup.imports.files.map(file => <i className="fs-tag" key={file}>{file}</i>)}<FileButton multiple accept={IMPORT_TYPES} disabled={upload.reading} onFiles={files => void upload.read(files)}>{upload.reading ? say('reading') : say('addFile')}</FileButton></div>}
    {(upload.error || problem) && <p role="alert" className="fs-error">{upload.error || problem}</p>}
    {!items.length && <Card tone="good"><p>{say('importEmpty')}</p><button type="button" className="fs-primary" onClick={() => go('factory')}>{say('continueSetup')}</button></Card>}
    {clear.length > 0 && <Card tone="good" title={say('importClear', { count: clear.length })} action={<button type="button" className="fs-primary" onClick={() => confirm(clear.map(item => [item, item.value]))}>{say('confirmAll')}</button>}><details open={clear.length < 12 || undefined}><summary>{say('seeAnswers')}</summary><ul className="fs-review">{clear.map(row)}</ul></details></Card>}
    {look.length > 0 && <Card title={say('importLook', { count: look.length })} hint={say('importLookHint')}><ul className="fs-review">{look.map(row)}</ul></Card>}
    {missing.length > 0 && <Card title={say('importMissing')} hint={say('importMissingHint')}><div className="fs-chips">{missing.map(key => <button type="button" key={key} onClick={() => go(key === 'workdays' ? 'calendar' : 'capacity')}>{say('import_' + key)}</button>)}</div></Card>}
    <p className="fs-muted">{say('importFoot')}</p></>;
}
