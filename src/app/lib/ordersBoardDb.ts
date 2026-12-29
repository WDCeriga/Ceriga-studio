import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepAnswer, lastAnswer } from './lastAnswer';
import { getSupabase } from './supabaseClient';
import type { FactoryFacts } from '../../../supabase/functions/_shared/schedulePlanner';
import type { BoardData, BoardRole, BoardView } from './ordersBoard';

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fetchOrdersBoard(role: BoardRole): Promise<BoardData> {
  const data = await rpc<BoardData | null>(role === 'admin' ? 'admin_orders_board' : 'factory_orders_board');
  if (!data || !Array.isArray(data.orders)) throw new Error('The database did not return the orders.');
  return data;
}
/** When each order in production finishes on the factory's own schedule, so every page agrees with it on what is at risk. */
async function fetchFinishes(): Promise<Map<string, string>> {
  const [facts, { planFactory }] = await Promise.all([rpc<FactoryFacts>('factory_schedule'), import('../../../supabase/functions/_shared/schedulePlanner')]);
  if (!Array.isArray(facts?.orders)) throw new Error('The schedule could not be read.');
  return new Map(planFactory(facts).orders.flatMap(order => order.id && order.finish && !order.tentative ? [[order.id, order.finish] as const] : []));
}
/** Records a visit, or sets the star when `starred` is given. Returns the saved star. */
export const markOrder = (id: string, role: BoardRole, starred?: boolean) =>
  rpc<boolean>('mark_order', { p_order: id, p_factory: role === 'factory', p_starred: starred ?? null });
export async function saveOrdersView(role: BoardRole, view: BoardView) {
  if (await rpc<string>('save_orders_view', { p_factory: role === 'factory', p_view: view }) !== view) throw new Error('The default view was not saved.');
}
export const nudgeOrders = (ids: string[]) => rpc<{ sent: number; requested: number }>('admin_nudge_orders', { p_orders: ids });
export const requestOrdersView = () => rpc<boolean>('factory_request_orders_view');

export type TeamView = Exclude<BoardView, 'my' | 'needs'>;
export type MemberView = { userId: string; name: string; role: string; lastActiveAt: string | null; defaultView: BoardView; canSwitch: boolean; counts: Record<TeamView, number> };
export const fetchTeamViews = () => rpc<MemberView[]>('factory_team_orders_views');
export const setMemberView = (user: string, view: BoardView, canSwitch: boolean) =>
  rpc<unknown>('factory_set_orders_view', { p_user: user, p_view: view, p_can_switch: canSwitch });

export type ProductionUpdate = { id: string; stage: string; note: string; expected: string | null; delay: string; version: number };
export const sendProductionUpdate = (update: ProductionUpdate) => rpc<string>('update_order_production', {
  p_order: update.id, p_stage: update.stage, p_note: update.note, p_expected: update.expected, p_delay_reason: update.delay, p_version: update.version,
});

/** Loads the board and keeps it fresh. `scope` is the account or factory, so one workspace never shows another's orders. */
export function useOrdersBoard(role: BoardRole, scope: string | null, schedule = false) {
  const key = scope && role + ':' + scope;
  const [state, setState] = useState<{ scope: string; data: BoardData } | null>(() => { const data = lastAnswer<BoardData>(key); return scope && data ? { scope, data } : null; });
  useEffect(() => { if (key && state?.scope === scope) keepAnswer(key!, state!.data); }, [key, scope, state]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [finishes, setFinishes] = useState<{ scope: string; days: Map<string, string> } | null>(null);
  const request = useRef(0), closed = useRef<string | null>(null);
  const refresh = useCallback(async () => {
    if (!scope) return;
    const current = ++request.current;
    setLoading(true);
    try {
      const data = await fetchOrdersBoard(role);
      if (current === request.current) { setState({ scope, data }); setError(''); }
      // The list never waits for the schedule. Only asked for with `schedule`, for people who may open it.
      if (schedule && closed.current !== scope && data.orders.some(order => order.released && !order.completedAt))
        void fetchFinishes().then(days => { if (current === request.current) setFinishes({ scope, days }); }, cause => { if (/denied|permission/i.test(String((cause as Error)?.message))) closed.current = scope; });
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : 'The orders could not be loaded.');
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [role, scope, schedule]);
  useEffect(() => {
    setError('');
    void refresh();
    const reload = () => void refresh();
    const shown = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('ceriga-orders-updated', reload);
    document.addEventListener('visibilitychange', shown);
    return () => { request.current++; window.removeEventListener('ceriga-orders-updated', reload); document.removeEventListener('visibilitychange', shown); };
  }, [refresh]);
  const setStarred = (id: string, starred: boolean) => setState(previous => previous && {
    ...previous, data: { ...previous.data, orders: previous.data.orders.map(order => order.id === id ? { ...order, starred } : order) },
  });
  const setDefaultView = (view: BoardView) => setState(previous => previous && { ...previous, data: { ...previous.data, view: { ...previous.data.view, defaultView: view } } });
  const data = useMemo(() => {
    if (!state || state.scope !== scope) return null;
    if (finishes?.scope !== scope) return state.data;
    return { ...state.data, orders: state.data.orders.map(order => finishes.days.has(order.id) ? { ...order, finish: finishes.days.get(order.id) } : order) };
  }, [state, finishes, scope]);
  return { data, error, loading, refresh, setStarred, setDefaultView };
}
