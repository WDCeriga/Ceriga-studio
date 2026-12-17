import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabaseClient';

export type OrderThread = { id: string; status: string; events: { id: string; action: string; body: string; at: string; reviewer?: string }[] };
/** The conversations on an order, for counts and side cards. The Messages tab loads its own copy and shows its own errors. */
export function useOrderThreads(id: string, scope: 'admin' | 'manufacturer', account: string | undefined, allowed: boolean): OrderThread[] {
  const [state, setState] = useState<{ key: string; threads: OrderThread[] } | null>(null);
  const key = id + ':' + account;
  useEffect(() => {
    if (!allowed || !account) return;
    let current = true;
    const load = () => void getSupabase().rpc('order_communication_history', { p_order: id, p_scope: scope }).then(({ data, error }) => {
      if (current) setState({ key, threads: error || !Array.isArray(data) ? [] : data });
    });
    load();
    window.addEventListener('ceriga-orders-updated', load);
    return () => { current = false; window.removeEventListener('ceriga-orders-updated', load); };
  }, [id, scope, account, allowed, key]);
  return state?.key === key ? state.threads : [];
}
