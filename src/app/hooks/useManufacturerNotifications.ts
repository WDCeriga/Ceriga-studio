import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabaseClient';
import { parseManufacturerNotifications, type ManufacturerNotificationPage } from '../lib/manufacturerNotifications';
export function useManufacturerNotifications(enabled: boolean, scope: string, filters: {
  view: string;
  category: string;
  search: string;
}) {
  const [limit, setLimit] = useState(50),
    [snapshot, setSnapshot] = useState<{
      key: string;
      scope: string;
      data: ManufacturerNotificationPage;
    } | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(enabled),
    [tick, setTick] = useState(0);
  const key = JSON.stringify([scope, enabled, filters, limit]),
    identity = useRef(key);
  identity.current = key;
  const generation = useRef(0), loadedKey = useRef('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const data = enabled && snapshot?.key === key ? snapshot.data : null;
  useEffect(() => {
    setLimit(50);
  }, [scope, filters.view, filters.category, filters.search]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const abort = new AbortController();
    let inFlight = false;
    async function load() {
      if (inFlight || !active) return;
      inFlight = true;
      const request = ++generation.current;
      if (loadedKey.current !== key) setLoading(true);
      try {
        const r = await getSupabase().rpc('factory_notifications_inbox', {
          p_view: filters.view,
          p_category: filters.category,
          p_search: filters.search,
          p_limit: limit
        }).abortSignal(abort.signal);
        if (r.error) throw r.error;
        const next = parseManufacturerNotifications(r.data);
        if (active && identity.current === key && request === generation.current) {
          loadedKey.current = key;
          setSnapshot({
            key,
            scope,
            data: next
          });
          setError('');
        }
      } catch (e) {
        if (active && identity.current === key) setError((e as {
          message?: string;
        }).message || 'Could not load notifications');
      } finally {
        inFlight = false;
        if (active && identity.current === key) setLoading(false);
      }
    }
    const first = window.setTimeout(() => void load(), 180),
      update = () => {
        if (document.visibilityState === 'visible') void load();
      },
      timer = window.setInterval(update, 30000);
    window.addEventListener('focus', update);
    window.addEventListener('ceriga-portal-notifications-updated', update);
    return () => {
      active = false;
      abort.abort();
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('ceriga-portal-notifications-updated', update);
    };
  }, [key, tick]);
  async function mutate(action: string, group: string | null = null) {
    if (!enabled || !data) throw Error('Load the inbox before making changes.');
    const before = data.generatedAt,
      r = await getSupabase().rpc('factory_notifications_update', {
        p_action: action,
        p_group: group,
        p_before: before
      });
    if (r.error) throw r.error;
    if (!Number.isInteger(r.data) || r.data < 0) throw Error('The notification change was not confirmed.');
    if (action === 'dismiss' && r.data === 0) throw Error('Notification was not removed. Refresh and try again.');
    if (mounted.current && identity.current === key) {
      setTick(v => v + 1);
      window.dispatchEvent(new Event('ceriga-portal-notifications-updated'));
    }
    return true;
  }
  return {
    items: data?.rows ?? [],
    unread: enabled && snapshot?.scope === scope ? snapshot.data.unread : 0,
    total: data?.total ?? 0,
    loading: enabled && (loading || !data && !error),
    error: enabled ? error : '',
    ready: !!data,
    hasMore: !!data && data.rows.length < data.total,
    refresh: async () => {setLoading(true);setTick(v => v + 1);},
    loadMore: () => setLimit(v => v + 50),
    markRead: (group: string) => mutate('read', group),
    markAllRead: () => mutate('read_all'),
    remove: (group: string) => mutate('dismiss', group),
    clearAll: () => mutate('clear')
  };
}
