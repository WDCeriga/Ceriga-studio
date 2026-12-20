import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { validFactoryReport, type FactoryReport } from '../../lib/factoryStatisticsV2';
import { ManufacturerStatisticsV2, type FactoryTab } from '../../components/manufacturer/ManufacturerStatisticsV2';

const EVENTS = ['focus', 'ceriga-orders-updated', 'ceriga-qc-updated', 'ceriga-manufacturer-data-updated'];
export function ManufacturerStatistics() {
  const { user, authReady } = useAuth(), { access, ready } = useFactoryAccess();
  const [days, setDays] = useState(30), [tab, setTab] = useState<FactoryTab>('overview'), [tick, setTick] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; report: FactoryReport } | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const canRead = !!access?.permissions.includes('analytics');
  // A report belongs to one account, factory, permission set and period; anything else is never shown.
  const key = JSON.stringify([user?.id, access?.factoryId, access?.permissions, days]), identity = useRef(key);
  identity.current = key;
  useEffect(() => {
    let active = true, busy = false;
    const abort = new AbortController();
    setError('');
    if (!authReady || !ready) { setLoading(true); return; }
    if (!isSupabaseConfigured || !user || !access?.factoryId || !canRead) { setError('access'); setLoading(false); return; }
    const load = async () => {
      if (busy) return;
      busy = true; setLoading(true);
      try {
        const result = await getSupabase().rpc('factory_statistics_v2', { p_days: days }).abortSignal(abort.signal);
        if (result.error) throw result.error;
        if (!validFactoryReport(result.data)) throw new Error('Invalid statistics response');
        if (active && identity.current === key) { setSnapshot({ key, report: result.data }); setError(''); }
      } catch { if (active && identity.current === key) setError('failed'); }
      finally { busy = false; if (active && identity.current === key) setLoading(false); }
    };
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    EVENTS.forEach(name => window.addEventListener(name, refresh));
    const timer = setInterval(refresh, 120000);
    return () => { active = false; abort.abort(); clearInterval(timer); EVENTS.forEach(name => window.removeEventListener(name, refresh)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, authReady, ready, canRead, tick]);
  return <ManufacturerStatisticsV2 report={canRead && snapshot?.key === key ? snapshot.report : null} days={days} loading={loading} error={error} tab={tab}
    canOpenOrders={!!access?.permissions.includes('view_orders')} onTab={setTab} onDays={setDays} onRefresh={() => setTick(v => v + 1)} />;
}
