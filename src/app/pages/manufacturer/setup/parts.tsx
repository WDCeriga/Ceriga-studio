import { createContext, useContext, useId, useState, type MutableRefObject, type ReactNode } from 'react';
import { Check, Plus } from 'lucide-react';
import { useCerigaTranslation } from '../../../i18n/i18n';
import type { CompleteManufacturerProfile } from '../../../data/manufacturerOnboardingTypes';
import { answersPatch, capabilityAnswer, methodMoq, methodMoqPatch, type Answer, type CapabilityGroup, type FactorySetup, type ScreenId, type StepId, type YesNoAsk } from '../../../data/factorySetup';

export type SetupRequest = { id: string; kind: 'call' | 'help' | 'video_tour'; language: string; preferredAt: string | null; message: string; at: string; status: 'open' | 'in_progress' | 'done' | 'cancelled' };
export type SetupState = {
  members: { id: string; name: string; role: string; canEdit: boolean }[];
  assignments: { section: StepId; member: string; at: string; remindedAt: string | null }[];
  requests: SetupRequest[];
  calendar: { workdays: number[] | null; timezone: string; revision: number } | null;
  verification: { status: 'not_submitted' | 'pending_review' | 'verified' | 'changes_required'; submittedAt?: string; feedback?: string | null };
  verified: boolean; portfolio: number;
};
export type SetupMatches = { orders: number; fit: number; gains: { kind: string; detail: string; count: number }[] };
export type SetupContextValue = {
  profile: CompleteManufacturerProfile; setup: FactorySetup; errors: Record<string, string>; state: SetupState | null; matches: SetupMatches | null;
  change: (patch: Partial<CompleteManufacturerProfile>) => void; save: (patch: Partial<FactorySetup>) => void; go: (screen: ScreenId) => void;
  run: (name: string, args: Record<string, unknown>) => Promise<boolean>; reload: () => Promise<SetupState | null>; factoryId?: string; can: (permission: string) => boolean; busy: boolean;
  /** A screen with its own database record (such as the calendar) saves it here before the step is finished. */
  beforeNext: MutableRefObject<(() => Promise<void>) | null>;
};
export const SetupContext = createContext<SetupContextValue | null>(null);
export const useSetup = () => { const value = useContext(SetupContext); if (!value) throw new Error('Setup screens need their provider'); return value; };
export function useText() {
  const { t, label } = useCerigaTranslation();
  return { say: (key: string, values?: Record<string, unknown>) => String(t('factorySetup.' + key as never, values as never)), l: label };
}

export function Card({ title, hint, action, children, tone }: { title?: ReactNode; hint?: ReactNode; action?: ReactNode; children?: ReactNode; tone?: 'good' | 'warn' }) {
  return <section className={'fs-card' + (tone ? ' is-' + tone : '')}>{(title || action) && <header><div>{title && <h2>{title}</h2>}{hint && <p>{hint}</p>}</div>{action}</header>}{children}</section>;
}
export function ErrorText({ name }: { name: string }) {
  const { errors } = useSetup(), { say } = useText();
  return errors[name] ? <small className="fs-error" id={'fs-error-' + name}>{say(errors[name])}</small> : null;
}
export function Field({ label, name, value, onChange, type = 'text', hint, suffix, required, wide, list, placeholder, disabled }: {
  label: string; name?: string; value: string; onChange: (value: string) => void; type?: string; hint?: string; suffix?: string; required?: boolean; wide?: boolean; list?: string[]; placeholder?: string; disabled?: boolean;
}) {
  const { errors } = useSetup(), { say, l } = useText(), id = useId(), bad = !!name && !!errors[name];
  const common = { id, value, disabled, required, placeholder, 'aria-invalid': bad || undefined, 'aria-describedby': bad ? 'fs-error-' + name : undefined };
  return <div className={'fs-field' + (wide ? ' is-wide' : '')}>
    <label htmlFor={id}>{label}{!required && type !== 'select' && hint === undefined ? null : required ? <em aria-hidden> *</em> : null}</label>
    {type === 'textarea' ? <textarea rows={3} maxLength={1000} {...common} onChange={event => onChange(event.target.value)} />
      : type === 'select' ? <select {...common} onChange={event => onChange(event.target.value)}><option value="">{say('choose')}</option>{list?.map(item => <option key={item} value={item}>{l(item)}</option>)}</select>
      : <span className="fs-input"><input type={type} maxLength={200} {...common} onChange={event => onChange(event.target.value)} />{suffix && <i>{suffix}</i>}</span>}
    {hint && <small>{hint}</small>}{name && <ErrorText name={name} />}
  </div>;
}
/** Whole numbers only. An empty field stays empty instead of turning into zero. */
export function NumberField({ value, onChange, ...props }: { label: string; name?: string; value?: number; onChange: (value: number | undefined) => void; hint?: string; suffix?: string; required?: boolean; disabled?: boolean }) {
  return <Field {...props} type="text" value={value ? String(value) : ''} onChange={text => { const digits = text.replace(/\D/g, '').slice(0, 9); onChange(digits ? Number(digits) : undefined); }} />;
}
export function Segmented<T extends string>({ label, value, options, onChange, compact, disabled }: { label: string; value?: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; compact?: boolean; disabled?: boolean }) {
  return <div className={'fs-seg' + (compact ? ' is-compact' : '')} role="group" aria-label={label}>{options.map(([id, text]) =>
    <button type="button" key={id} data-value={id} disabled={disabled} aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}</div>;
}
export function Chips({ label, options, value, onChange, tag, custom, max = 60 }: { label: string; options: readonly string[]; value: readonly string[]; onChange: (value: string[]) => void; tag?: (name: string) => string | undefined; custom?: string; max?: number }) {
  const { say, l } = useText(), [adding, setAdding] = useState(''), all = [...options, ...value.filter(item => !options.includes(item))];
  const toggle = (name: string) => onChange(value.includes(name) ? value.filter(item => item !== name) : [...value, name]);
  const add = () => { const name = adding.trim().slice(0, 80); if (!name) return; if (!value.some(item => item.toLowerCase() === name.toLowerCase()) && value.length < max) onChange([...value, options.find(item => item.toLowerCase() === name.toLowerCase()) ?? name]); setAdding(''); };
  return <div className="fs-chips" role="group" aria-label={label}>
    {all.map(name => <button type="button" key={name} aria-pressed={value.includes(name)} onClick={() => toggle(name)}>{value.includes(name) && <Check size={13} aria-hidden />}{l(name)}{tag?.(name) && <i>{tag(name)}</i>}</button>)}
    {custom && <span className="fs-chip-add"><input aria-label={custom} placeholder={custom} value={adding} maxLength={80} onChange={event => setAdding(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /><button type="button" onClick={add} disabled={!adding.trim()} aria-label={say('add')}><Plus size={13} aria-hidden /></button></span>}
  </div>;
}
export function YesNo({ rows, ask = true }: { rows: readonly (readonly [string, string])[]; ask?: boolean }) {
  const { setup, save } = useSetup(), { say, l } = useText();
  const options = [['yes', say('yes')], ['no', say('no')], ...(ask ? [['ask', say('ask')]] : [])] as [YesNoAsk, string][];
  return <div className="fs-rows">{rows.map(([key, name]) => <div key={key}><span>{l(name)}</span><Segmented compact label={l(name)} value={setup.answers[key]} options={options} onChange={answer => save({ answers: { ...setup.answers, [key]: answer } })} /></div>)}</div>;
}
/** In-house / Outsourced / No / Ask per order, with "set all" for each group. */
export function CapabilityGroups({ groups, minimums }: { groups: CapabilityGroup[]; minimums?: boolean }) {
  const { profile, change } = useSetup(), { say, l } = useText();
  const options = [['in_house', say('inHouse')], ['outsourced', say('outsourced')], ['no', say('no')], ['ask', say('ask')]] as [Answer, string][];
  const set = (names: string[], answer: Answer) => change(answersPatch(profile, names, answer));
  return <>{groups.map(group => {
    const answers = group.items.map(name => capabilityAnswer(profile, name)), count = answers.filter(Boolean).length, all = answers.every(answer => answer && answer === answers[0]) ? answers[0] : undefined;
    return <details className="fs-card fs-group" key={group.title} open={group.open || undefined}>
      <summary><span><b>{l(group.title)}</b><small>{all ? say('allSet', { answer: options.find(([id]) => id === all)![1] }) : say('answered', { done: count, total: group.items.length })}</small></span></summary>
      <div className="fs-all"><span>{say('setAll')}</span><Segmented compact label={say('setAllFor', { group: l(group.title) })} value={all} options={options} onChange={answer => set(group.items, answer)} /></div>
      <div className="fs-rows">{group.items.map((name, index) => <div key={name}><span>{l(name)}</span>
        {minimums && (answers[index] === 'in_house' || answers[index] === 'outsourced') && <label className="fs-min">{say('minShort')}<input inputMode="numeric" aria-label={say('minimumFor', { name: l(name) })} value={methodMoq(profile, name) ?? ''} onChange={event => change(methodMoqPatch(profile, name, Number(event.target.value.replace(/\D/g, '').slice(0, 7)) || undefined))} /></label>}
        <Segmented compact label={l(name)} value={answers[index]} options={options} onChange={answer => set([name], answer)} /></div>)}</div>
    </details>;
  })}</>;
}

/** Below this many recent orders a percentage would mislead. */
export const MATCH_MINIMUM = 10;
export function MatchCard() {
  const { matches } = useSetup(), { say, l } = useText();
  if (!matches) return null;
  const share = (count: number) => Math.round(count / matches.orders * 100);
  return <Card title={say('matchTitle')}>{matches.orders < MATCH_MINIMUM ? <p className="fs-muted">{say('matchThin', { count: matches.orders, min: MATCH_MINIMUM })}</p> : <>
    <p className="fs-big"><strong>{share(matches.fit)}%</strong> {say('matchShare', { count: matches.orders })}</p><div className="fs-bar" aria-hidden><i style={{ width: share(matches.fit) + '%' }} /></div>
    {matches.gains.length > 0 && <><h3>{say('matchMore')}</h3><ul className="fs-gains">{matches.gains.map(gain => <li key={gain.kind + gain.detail}><span>{say('gain_' + gain.kind)}{gain.detail ? ': ' + l(gain.detail) : ''}</span><b>+{Math.max(1, share(gain.count))}%</b></li>)}</ul></>}</>}
  </Card>;
}
export function AssignCard({ step }: { step: StepId }) {
  const { state, run, busy } = useSetup(), { say } = useText();
  if (!state || state.members.length < 2) return null;
  const current = state.assignments.find(item => item.section === step), reminded = !!current?.remindedAt && Date.now() - Date.parse(current.remindedAt) < 12 * 36e5;
  return <Card title={say('assignTitle')} hint={say('assignHint')}>
    <select className="fs-select" aria-label={say('assignTitle')} disabled={busy} value={current?.member ?? ''} onChange={event => void run('factory_setup_assign', { p_section: step, p_member: event.target.value || null })}>
      <option value="">{say('assignNobody')}</option>{state.members.map(member => <option key={member.id} value={member.id} disabled={!member.canEdit}>{member.canEdit ? member.name : say('assignNoAccess', { name: member.name })}</option>)}
    </select>
    {current && <button type="button" className="fs-button" disabled={busy || reminded} onClick={() => void run('factory_setup_remind', { p_section: step })}>{reminded ? say('reminded') : say('remind')}</button>}
  </Card>;
}
export function Aside({ step, title, text, match, children }: { step?: StepId; title?: string; text?: string; match?: boolean; children?: ReactNode }) {
  return <aside className="fs-aside">{match && <MatchCard />}{children}{title && <Card title={title}><p className="fs-muted">{text}</p></Card>}{step && <AssignCard step={step} />}</aside>;
}
export const Head = ({ title, text }: { title: string; text: string }) => <header className="fs-head"><h1 tabIndex={-1}>{title}</h1><p>{text}</p></header>;
