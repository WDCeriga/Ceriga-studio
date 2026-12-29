import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarSync, HelpCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterfaceLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { addDays, addMonths, monthLabel, monthStart, planFactory, rangeLabel, s, weekStart, type FactoryFacts, type ScheduleEvent } from '../../lib/schedule';
import { CalendarSyncDialog } from '../../components/schedule/CalendarSyncPanel';
import { FactoryCapacity } from '../../components/schedule/FactoryCapacity';
import { EntryDialog, FactoryMonth } from '../../components/schedule/FactoryMonth';
import { FactoryTimeline } from '../../components/schedule/FactoryTimeline';
import { FactoryToday } from '../../components/schedule/FactoryToday';
import { FinishDate, MoveOrder, OrderDetails, type MoveDraft, type Save } from '../../components/schedule/MoveOrder';
import { Btn, Loading, Stepper, Views } from '../../components/schedule/scheduleParts';

/** Factory Schedule (Figma "MF · 01–05"). The facts come from factory_schedule(); every date is worked out by the shared planner. */
const VIEWS = ['timeline', 'capacity', 'month', 'today'] as const;
type View = typeof VIEWS[number];
type Open = { kind: 'details' | 'finish'; key: string } | { kind: 'move'; draft: MoveDraft } | { kind: 'entry'; day?: string; entry?: ScheduleEvent } | { kind: 'sync' };
const EVENTS = ['focus', 'ceriga-orders-updated', 'ceriga-qc-updated', 'ceriga-manufacturer-data-updated'], WEEKS = 8;
const isFacts = (value: unknown): value is FactoryFacts => { const facts = value as FactoryFacts | null; return !!facts?.id && !!facts.today && !!facts.rules && [facts.orders, facts.lines, facts.events, facts.closures, facts.log, facts.minutes, facts.partners].every(Array.isArray); };

export function ManufacturerSchedule() {
  useCerigaTranslation();
  const { user, authReady } = useAuth(), { access, ready } = useFactoryAccess(), [params, setParams] = useSearchParams();
  const view = (VIEWS as readonly string[]).includes(params.get('view') ?? '') ? params.get('view') as View : 'timeline';
  const [snapshot, setSnapshot] = useState<{ key: string; facts: FactoryFacts } | null>(null), [error, setError] = useState(''), [from, setFrom] = useState(''), [month, setMonth] = useState(''), [day, setDay] = useState('');
  const [dialog, setDialog] = useState<Open | null>(null), [floor, setFloor] = useState(false);
  const permissions = access?.permissions ?? [], allowed = permissions.includes('calendar');
  // A schedule belongs to one account, factory and permission set; anything else is never shown.
  const key = JSON.stringify([user?.id, access?.factoryId, permissions]), identity = useRef(key), version = useRef(0);
  identity.current = key;
  const accept = useCallback((facts: FactoryFacts) => { version.current++; setSnapshot({ key: identity.current, facts }); setError(''); }, []);
  const load = useCallback(async () => {
    const asked = identity.current, at = version.current;
    const { data, error: failed } = await getSupabase().rpc('factory_schedule');
    // A save that finished in the meantime is newer than this answer.
    if (asked !== identity.current || at !== version.current) return;
    if (failed || !isFacts(data)) setError('failed'); else accept(data);
  }, [accept]);
  useEffect(() => {
    if (!authReady || !ready) return;
    if (!isSupabaseConfigured || !access?.factoryId || !allowed) { setError('access'); return; }
    setError(''); void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    EVENTS.forEach(name => window.addEventListener(name, refresh));
    const timer = setInterval(refresh, 120000);
    return () => { clearInterval(timer); EVENTS.forEach(name => window.removeEventListener(name, refresh)); };
  }, [key, authReady, ready, allowed]); // eslint-disable-line react-hooks/exhaustive-deps

  const facts = allowed && snapshot?.key === key ? snapshot.facts : null, plan = useMemo(() => facts && planFactory(facts), [facts]);
  /** Saves, then shows the database's own answer. Returns the reason when it did not work, or an empty text. */
  const save: Save = useCallback(async (name, args, done) => {
    const asked = identity.current, { data, error: failed } = await getSupabase().rpc(name, args);
    if (failed) { toast.error(translateInterfaceLabel(failed.message)); return failed.message; }
    if (asked === identity.current) { if (isFacts(data)) accept(data); else { version.current++; await load(); } }
    toast.success(done); return '';
  }, [accept, load]);
  const show = (next: View) => { setFloor(false); setParams(current => { const copy = new URLSearchParams(current); copy.set('view', next); return copy; }, { replace: true }); };
  const openFit = () => {
    setFloor(false); setParams(current => { const copy = new URLSearchParams(current); copy.set('view', 'capacity'); copy.delete('fit'); return copy; }, { replace: true });
    setTimeout(() => { const card = document.getElementById('fit-check'); card?.scrollIntoView({ behavior: 'smooth', block: 'center' }); card?.querySelector('input')?.focus({ preventScroll: true }); }, 60);
  };
  // "Can I fit it?" on the dashboard opens the check straight away.
  const wantsFit = params.get('fit') === '1' && !!facts;
  useEffect(() => { if (wantsFit) openFit(); }, [wantsFit]); // eslint-disable-line react-hooks/exhaustive-deps
  const confirm = async () => {
    const { error: failed } = await getSupabase().rpc('factory_planning_save', { p_rules: {} });
    if (failed) toast.error(translateInterfaceLabel(failed.message)); else { toast.success(s('capacityConfirmed')); await load(); }
  };
  const start = from || (facts ? weekStart(facts.today) : ''), shownMonth = month || (facts ? monthStart(facts.today) : ''), shownDay = day || facts?.today || '', canEdit = permissions.includes('settings');
  const orderKey = !dialog ? '' : dialog.kind === 'move' ? dialog.draft.key : dialog.kind === 'details' || dialog.kind === 'finish' ? dialog.key : '', order = plan?.orders.find(item => item.key === orderKey), close = () => setDialog(null);
  return <div className="sa-portal admin-statistics st2 mf-stats sc-page" aria-busy={!facts && !error}>
    <p className="sa-crumb">{s('workspace')}<span aria-hidden> / </span>{s('title')}</p>
    <header className="sa-page-head"><div><h1>{s('title')}</h1><p className="sa-page-sub">{s('subtitle')}</p></div>{facts && <div className="sa-page-actions">
      {view === 'today' ? <Btn onClick={() => setFloor(true)}>{s('floorMode')}</Btn> : view === 'month' ? <Btn onClick={() => setDialog({ kind: 'entry' })}><Plus size={14} aria-hidden />{s('addClosure')}</Btn> : <Btn onClick={openFit}><HelpCircle size={14} aria-hidden />{s('fitTitle')}</Btn>}
      {view === 'capacity' && canEdit ? <Link className="sa-btn sa-btn-outline" to="/manufacturer/settings/lines">{s('editLines')}</Link> : <Btn onClick={() => setDialog({ kind: 'sync' })}><CalendarSync size={14} aria-hidden />{s('syncCalendar')}</Btn>}</div>}</header>
    {error && <div className="st-error" role="alert"><span>{s(error === 'access' ? 'noAccess' : 'loadFailed')}</span>{error !== 'access' && <button type="button" onClick={() => void load()}>{s('retry')}</button>}</div>}
    {!facts || !plan ? !error && <Loading /> : <>
      <Views views={VIEWS} value={view} onChange={show}>
        {(view === 'timeline' || view === 'capacity') && <Stepper text={rangeLabel(start, addDays(start, WEEKS * 7 - 1))} back={s('previousWeeks')} next={s('nextWeeks')} onBack={() => setFrom(addDays(start, -28))} onNext={() => setFrom(addDays(start, 28))} onToday={() => setFrom('')} />}
        {view === 'month' && <Stepper text={monthLabel(shownMonth, true)} back={s('previousMonth')} next={s('nextMonth')} onBack={() => setMonth(addMonths(shownMonth, -1))} onNext={() => setMonth(addMonths(shownMonth, 1))} onToday={() => setMonth('')} />}
      </Views>
      {facts.rules.askedAt && <div className="sc-info sc-ask"><span>{s('askedCapacity')}</span><Btn onClick={() => void confirm()}>{s('confirmCapacity')}</Btn>{canEdit && <Link className="st2-link" to="/manufacturer/settings/lines">{s('editLines')}</Link>}</div>}
      {!facts.monthly && facts.rules.method !== 'lines' && <div className="sc-info sc-ask"><span>{s('capacityMissing')}</span>{canEdit && <Link className="st2-link" to="/manufacturer/settings/lines">{s('editLines')}</Link>}</div>}
      {view === 'timeline' && <FactoryTimeline facts={facts} plan={plan} from={start} weeks={WEEKS} save={save} onOpen={id => setDialog({ kind: 'details', key: id })} onMove={draft => setDialog({ kind: 'move', draft })} onFinish={id => setDialog({ kind: 'finish', key: id })} />}
      {view === 'capacity' && <FactoryCapacity facts={facts} plan={plan} from={start} weeks={WEEKS} canQuote={permissions.includes('quote')} save={save} />}
      {view === 'month' && <FactoryMonth facts={facts} plan={plan} month={shownMonth} save={save} onAdd={(on, entry) => setDialog({ kind: 'entry', day: on, entry })} onOpen={id => setDialog({ kind: 'details', key: id })} />}
      {view === 'today' && <FactoryToday facts={facts} plan={plan} day={shownDay} floor={floor} save={save} canOpen={permissions.includes('view_orders')} onDay={setDay} onMove={draft => setDialog({ kind: 'move', draft })} onLeaveFloor={() => setFloor(false)} />}
      {dialog?.kind === 'details' && order && <OrderDetails facts={facts} plan={plan} orderKey={order.key} canOpen={permissions.includes('view_orders')} onMove={() => setDialog({ kind: 'move', draft: { key: order.key } })} onFinish={order.tentative ? undefined : () => setDialog({ kind: 'finish', key: order.key })} onClose={close} />}
      {dialog?.kind === 'move' && order?.movable && <MoveOrder key={order.key} facts={facts} plan={plan} draft={dialog.draft} save={save} onClose={close} />}
      {dialog?.kind === 'finish' && order && <FinishDate facts={facts} plan={plan} orderKey={order.key} save={save} onClose={close} />}
      {dialog?.kind === 'entry' && <EntryDialog facts={facts} plan={plan} day={dialog.day} entry={dialog.entry} save={save} onClose={close} />}
      {dialog?.kind === 'sync' && <CalendarSyncDialog onClose={close} />}
    </>}
  </div>;
}
