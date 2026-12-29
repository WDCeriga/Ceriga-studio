import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCerigaTranslation } from '../../i18n/i18n';
import { FactoryHome, fh, type Source } from '../../components/dashboard/FactoryHome';
import { useStock } from '../../components/materials/useStock';
import { useAuth } from '../../contexts/AuthContext';
import { factoryPageAllowed, useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { sumConvertedMinor, useCurrency } from '../../lib/accountCurrency';
import { listChats, type HubList } from '../../lib/chatHub';
import { validFactoryReport, type FactoryReport } from '../../lib/factoryStatisticsV2';
import { describeOrder } from '../../lib/ordersBoard';
import { keepAnswer, lastAnswer } from '../../lib/lastAnswer';
import { useOrdersBoard } from '../../lib/ordersBoardDb';
import { planFactory, type FactoryFacts } from '../../lib/schedule';
import type { Convert } from '../../lib/statisticsV2';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';

const EVENTS = ['focus', 'ceriga-orders-updated', 'ceriga-qc-updated', 'ceriga-production-timeline', 'ceriga-manufacturer-data-updated'];
const isFacts = (value: unknown): value is FactoryFacts => { const facts = value as FactoryFacts | null; return !!facts?.id && !!facts.today && !!facts.rules && [facts.orders, facts.lines, facts.events, facts.closures, facts.log, facts.minutes, facts.partners].every(Array.isArray); };
async function call<T>(name: string, args: Record<string, unknown> | undefined, valid: (value: unknown) => value is T): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  if (!valid(data)) throw new Error('Unexpected answer from ' + name);
  return data;
}
const loadSchedule = () => call('factory_schedule', undefined, isFacts), loadReport = () => call<FactoryReport>('factory_statistics_v2', { p_days: 180 }, validFactoryReport);

/** One part of the page. The answer belongs to one account, factory and permission set; the last good answer stays while it refreshes. */
function useSource<T>(name: string, scope: string, on: boolean, load: () => Promise<T>) {
  const [state, setState] = useState<{ scope: string; data: T | null; error: boolean }>(() => ({ scope, data: lastAnswer<T>(name + scope) ?? null, error: false })), current = useRef(scope), request = useRef(0);
  current.current = scope;
  const refresh = useCallback(async () => {
    if (!on) return;
    const asked = ++request.current;
    try { const data = await load(); if (asked === request.current && current.current === scope) { keepAnswer(name + scope, data); setState({ scope, data, error: false }); } }
    catch { if (asked === request.current && current.current === scope) setState(old => ({ scope, data: old.scope === scope ? old.data : null, error: true })); }
  }, [name, scope, on, load]);
  useEffect(() => { void refresh(); return () => { request.current++; }; }, [refresh]);
  const mine = state.scope === scope;
  return { on, data: mine ? state.data : null, error: mine && state.error, retry: refresh };
}

export function ManufacturerDashboard() {
  useCerigaTranslation();
  const { user, authReady } = useAuth(), { access, ready } = useFactoryAccess(), currency = useCurrency();
  const factory = access?.factoryId ?? null, permissions = useMemo(() => access?.permissions ?? [], [access]), usable = authReady && ready && isSupabaseConfigured && !!factory && !!user, can = (permission: string) => usable && permissions.includes(permission);
  const scope = JSON.stringify([user?.id, factory, permissions]), messages = usable && factoryPageAllowed('/manufacturer/messages', permissions), materials = can('inventory') && factoryPageAllowed('/manufacturer/settings/materials', permissions);
  const board = useOrdersBoard('factory', can('view_orders') ? factory + ':' + user!.id : null), schedule = useSource('home-schedule', scope, can('calendar'), loadSchedule), report = useSource('home-report', scope, can('analytics'), loadReport), chats = useSource<HubList>('home-chats', scope, messages, listChats), stock = useStock(factory ?? undefined, can('inventory'));
  const [now, setNow] = useState(Date.now);
  const refreshAll = useRef(() => {}); refreshAll.current = () => { setNow(Date.now()); void board.refresh(); void schedule.retry(); void report.retry(); void chats.retry(); void stock.load(); };
  useEffect(() => {
    if (!usable) return;
    let last = Date.now();
    // Coming back to the window fires several events at once; one refresh is enough.
    const update = () => { if (document.visibilityState !== 'visible' || Date.now() - last < 2000) return; last = Date.now(); refreshAll.current(); };
    EVENTS.forEach(name => window.addEventListener(name, update)); const timer = setInterval(update, 60000);
    return () => { clearInterval(timer); EVENTS.forEach(name => window.removeEventListener(name, update)); };
  }, [usable, scope]);
  const plan = useMemo(() => schedule.data && { facts: schedule.data, plan: planFactory(schedule.data) }, [schedule.data]), orders = useMemo(() => {
    const ends = new Map(plan?.plan.orders.map(order => [order.id, order.finish]));
    return board.data?.orders.map(order => describeOrder({ ...order, finish: ends.get(order.id) }, 'factory', permissions, now)) ?? null;
  }, [board.data, plan, permissions, now]);
  const convert: Convert = (cents, from) => sumConvertedMinor([{ cents, currency: from }], currency.currency), source = <T,>(on: boolean, data: T | null, error: boolean, retry: () => unknown): Source<T> => ({ on, data, error, retry: () => void retry() });
  if (authReady && ready && !usable) return <p role="alert" className="fh-none">{fh('noFactory')}</p>;
  const first = (user?.name ?? '').trim().split(/\s+/)[0];
  return <FactoryHome key={scope} name={first.includes('@') ? '' : first} permissions={permissions} now={now} currency={currency.currency} convert={convert} pages={{ messages, materials, statistics: can('analytics') }} setup={board.data?.setup ?? null}
    orders={source(can('view_orders'), orders, !!board.error, board.refresh)} schedule={source(schedule.on, plan, schedule.error, schedule.retry)} report={source(report.on, report.data, report.error, report.retry)}
    chats={source(chats.on, chats.data?.threads ?? null, chats.error, chats.retry)} stock={source(can('inventory'), stock.stock && stock.plan ? { stock: stock.stock, plan: stock.plan } : null, !!stock.error, stock.load)} />;
}
