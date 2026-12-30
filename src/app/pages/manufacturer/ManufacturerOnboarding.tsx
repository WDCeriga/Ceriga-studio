import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router';
import { Check, HelpCircle } from 'lucide-react';
import { ManufacturerLoading } from '../../components/manufacturer/ManufacturerLoading';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { factorySetup, legacyMilestones, levelReady, needsCheck, screenFromParams, SETUP_GROUPS, STEP_ORDER, stepDone, stepErrors, nextStep, type ScreenId, type StepId } from '../../data/factorySetup';
import { completeOnboardingInDb } from '../../data/manufacturerOnboarding';
import { featureAction } from '../../lib/manufacturerFeatures';
import { s as scheduleText } from '../../lib/schedule';
import { useProfileSync } from '../../lib/factorySetupSync';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { CapacityScreen, DecorationScreen, FactoryScreen, GarmentsScreen, MakeScreen, ShippingScreen } from './setup/LevelOneScreens';
import { CalendarScreen, HowScreen, LabelsScreen, QualityScreen } from './setup/LevelTwoScreens';
import { LinesScreen } from './setup/LinesScreen';
import { ProofScreen, TeamScreen, WorkScreen } from './setup/ProofScreens';
import { factsOf, ImportScreen, RequestForm, RequestList, StartScreen } from './setup/StartScreens';
import { Card, SetupContext, useText, type SetupContextValue, type SetupMatches, type SetupState } from './setup/parts';
import './setup/factory-setup.css';
import '../../components/manufacturer/factory-colours.css';
import './setup/setup-look.css';

const SCREENS: Record<ScreenId, () => React.JSX.Element> = {
  start: StartScreen, import: ImportScreen, factory: FactoryScreen, make: MakeScreen, garments: GarmentsScreen, decoration: DecorationScreen, capacity: CapacityScreen, shipping: ShippingScreen,
  how: HowScreen, labels: LabelsScreen, lines: LinesScreen, calendar: CalendarScreen, quality: QualityScreen, proof: ProofScreen, work: WorkScreen, team: TeamScreen,
};
const text = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;

export function ManufacturerOnboarding() {
  const { say, l } = useText(), navigate = useNavigate(), [params, setParams] = useSearchParams(), { access } = useFactoryAccess();
  const can = useCallback((permission: string) => !isSupabaseConfigured || !access?.factoryId || access.permissions.includes(permission), [access]);
  const [state, setState] = useState<SetupState | null>(null), [matches, setMatches] = useState<SetupMatches | null>(null), [errors, setErrors] = useState<Record<string, string>>({}), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [help, setHelp] = useState(false), [slot, setSlot] = useState<HTMLElement | null>(null);
  const alive = useRef(true), lock = useRef(false), beforeNext = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const loadMatches = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    // A missing match preview never blocks setup; the card is simply not shown.
    const { data } = await getSupabase().rpc('factory_setup_matches'); if (alive.current) setMatches(data && typeof data.orders === 'number' ? data : null);
  }, []);
  const reload = useCallback(async () => {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await getSupabase().rpc('factory_setup_state');
    if (error) throw new Error(error.message);
    if (alive.current) setState(data); return data as SetupState;
  }, []);
  const stateRef = useRef(state); stateRef.current = state;
  const sync = useProfileSync(can('view_financial'), () => { void loadMatches(); if (!stateRef.current) void reload().catch(() => undefined); });
  const { profile, current, change, flush } = sync, setup = useMemo(() => factorySetup(profile), [profile]), facts = factsOf(state);
  useEffect(() => {
    // A brand-new account gets its factory record with the first save, so this can fail once.
    if (!sync.ready) return;
    if (access?.factoryId) void reload().catch(cause => setProblem(text(cause, say('loadFailed'))));
    void loadMatches(); setSlot(document.getElementById('factory-setup-topbar'));
  }, [sync.ready, access?.factoryId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = !setup.start && !setup.done.length && !profile.onboardingComplete;
  const screen = screenFromParams(params) ?? (fresh || profile.onboardingComplete ? 'start' : nextStep(profile, facts) ?? 'start');
  const step = (screen === 'garments' ? 'make' : screen) as StepId, isStep = STEP_ORDER.includes(step);
  const go = useCallback((next: ScreenId) => { setErrors({}); setProblem(''); setParams({ step: next }); window.scrollTo({ top: 0 }); requestAnimationFrame(() => document.querySelector<HTMLElement>('.fs-main h1')?.focus({ preventScroll: true })); }, [setParams]);
  const save = useCallback<SetupContextValue['save']>(patch => change({ factorySetup: { ...factorySetup(current.current), ...patch } }), [change, current]);
  const run = useCallback<SetupContextValue['run']>(async (name, args) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setProblem('');
    try { if (!stateRef.current) await flush(); const data = await featureAction(name, args); if (alive.current) setState(data); return true; }
    catch (cause) { if (alive.current) setProblem(text(cause, say('saveFailed'))); return false; }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }, [flush]); // eslint-disable-line react-hooks/exhaustive-deps

  const advance = () => {
    const from = STEP_ORDER.indexOf(step), later = STEP_ORDER.slice(from + 1);
    go(later[0] ?? 'start');
  };
  const next = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErrors({}); setProblem('');
    try {
      let latest = facts;
      if (beforeNext.current) { await beforeNext.current(); latest = factsOf(await reload()); }
      let found = stepErrors(step, current.current, latest);
      if (screen === 'make') { if (!found.garments && Object.keys(found).length) { go('garments'); return; } }
      if (step === 'proof' || step === 'work') found = {};
      if (Object.keys(found).length) { setErrors(found); requestAnimationFrame(() => document.getElementById('fs-problems')?.focus()); return; }
      const done = [...new Set([...factorySetup(current.current).done, step])], marked = { ...current.current, factorySetup: { ...factorySetup(current.current), done } };
      const patch = { factorySetup: marked.factorySetup, completedSteps: legacyMilestones(marked, latest), onboardingStep: Math.max(1, Math.min(6, done.length)) };
      if (!marked.onboardingComplete && levelReady(marked, latest)) {
        // Level 1 is finished only once the database has checked and accepted it.
        await flush(patch);
        await completeOnboardingInDb({ ...current.current, onboardingComplete: true, completedSteps: [0, 1, 2, 3, 4, 5, 6], onboardingStep: 6 });
        change({ onboardingComplete: true, completedSteps: [0, 1, 2, 3, 4, 5, 6], onboardingStep: 6 });
        await flush(); go('start'); return;
      }
      change(patch);
      const missing = step === 'shipping' ? SETUP_GROUPS[0].steps.find(id => !stepDone(id, marked, latest)) : undefined;
      if (missing) { go(missing); setProblem(say('finishFirst', { step: say('step_' + missing) })); } else advance();
    } catch (cause) { if (alive.current) setProblem(text(cause, say('saveFailed'))); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const exit = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setProblem('');
    try { await flush(); navigate(current.current.onboardingComplete ? '/manufacturer' : '/', current.current.onboardingComplete ? { state: { manufacturerOnboardingComplete: true } } : undefined); }
    catch (cause) { setProblem(text(cause, say('saveFailed'))); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };

  if (!sync.ready) return <ManufacturerLoading />;
  const total = STEP_ORDER.length, finished = STEP_ORDER.filter(id => stepDone(id, profile, facts)).length, Screen = SCREENS[screen];
  const initials = (name: string) => name.split(/\s+/).map(word => word[0]).slice(0, 2).join('').toUpperCase();
  const context: SetupContextValue = { profile, setup, errors, state, matches, change, save, go, run, reload, can, busy, beforeNext, factoryId: access?.factoryId ?? undefined };
  const saved = sync.status === 'error' ? say('saveError') : sync.status === 'saving' ? say('saving') : say('allSaved');
  const back = screen === 'garments' ? 'make' : STEP_ORDER[STEP_ORDER.indexOf(step) - 1] ?? 'start';
  return <SetupContext.Provider value={context}><div className="fs-layout">
    {slot && createPortal(<><i className="fs-tag">{profile.factoryName || say('newFactory')}</i><span role="status" data-state={sync.status}>{saved}</span><button type="button" onClick={() => setHelp(!help)} aria-expanded={help}><HelpCircle size={14} aria-hidden />{say('getHelp')}</button><button type="button" className="fs-button" disabled={busy} onClick={() => void exit()}>{say('exit')}</button></>, slot)}
    <nav className="fs-nav" aria-label={say('steps')}>
      <select aria-label={say('steps')} value={isStep ? step : 'start'} onChange={event => go(event.target.value as ScreenId)}><option value="start">{say('step_start')}</option>{STEP_ORDER.map(id => <option key={id} value={id}>{stepDone(id, profile, facts) ? '✓ ' : ''}{say('step_' + id)}</option>)}</select>
      <button type="button" className="fs-nav-start" aria-current={screen === 'start' ? 'step' : undefined} onClick={() => go('start')}>{say('step_start')}</button>
      {SETUP_GROUPS.map(group => { const steps = group.steps as readonly StepId[], done = steps.filter(id => stepDone(id, profile, facts)).length; return <section key={group.id}><h2>{say('group_' + group.id)}<small>{done === steps.length ? say('groupReady') : say('answered', { done, total: steps.length })}</small></h2>
        {steps.map(id => { const complete = stepDone(id, profile, facts), person = state?.assignments.find(item => item.section === id), name = person && state?.members.find(member => member.id === person.member)?.name; return <button type="button" key={id} aria-current={isStep && step === id ? 'step' : undefined} data-done={complete || undefined} onClick={() => go(id)}><i aria-hidden>{complete && <Check size={10} />}</i><span>{say('step_' + id)}</span>
          {complete && <span className="sr-only">{say('done')}</span>}{needsCheck(id, profile) && <em>{say('check')}</em>}{name && <b title={name}>{initials(name)}</b>}</button>; })}</section>; })}
      <div className="fs-progress"><b>{say('progress', { done: finished, total })}</b><div className="fs-bar" aria-hidden><i style={{ width: finished / total * 100 + '%' }} /></div><small>{profile.onboardingComplete ? say('progressReady') : say('progressHint')}</small></div>
    </nav>
    <div className="fs-main">
      {help && <Card title={say('getHelp')} hint={say('helpText')} action={<button type="button" className="fs-link" onClick={() => setHelp(false)}>{say('close')}</button>}><RequestList kinds={['help']} /><RequestForm kind="help" /></Card>}
      {sync.status === 'error' && <div role="alert" className="fs-note is-bad"><p>{l(sync.loadError || say('saveErrorText'))}</p><button type="button" className="fs-button" onClick={sync.retry}>{say('retry')}</button></div>}
      {problem && <div role="alert" className="fs-note is-bad"><p>{l(problem)}</p></div>}
      {Object.keys(errors).length > 0 && <div id="fs-problems" role="alert" tabIndex={-1} className="fs-note is-bad"><p>{say('fixThese')}</p><ul>{Object.entries(errors).map(([field, key]) => <li key={field}>{field.startsWith('garment:') ? l(field.slice(8)) : say('field_' + field)}: {say(key)}</li>)}</ul></div>}
      <Screen key={screen} />
      {isStep && <footer className="fs-footer"><button type="button" className="fs-button" onClick={() => go(back)}>{say('back')}</button><span>{say(profile.onboardingComplete ? 'footerReady' : 'footerNote')}</span>{step !== 'team' && <button type="button" className="fs-link" onClick={advance}>{step === 'lines' ? scheduleText('skipLines') : say('skip')}</button>}
        <button type="button" className="fs-primary" disabled={busy} onClick={() => void next()}>{busy ? say('saving') : step === 'team' ? say('finishSetup') : step === 'shipping' && !profile.onboardingComplete ? say('finishLevel') : say('saveContinue')}</button></footer>}
    </div>
  </div></SetupContext.Provider>;
}
