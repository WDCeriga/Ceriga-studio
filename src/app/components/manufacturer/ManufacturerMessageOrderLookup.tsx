import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { getSupabase } from '../../lib/supabaseClient';
import { translateInterface as t, translateInterfaceLabel, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { parseMessageOrders, messageOrderDestination, type MessageOrderPage } from '../../lib/manufacturerMessageOrders';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
const text = (key: string, values?: Record<string, unknown>) => t('manufacturerMessages.' + key as TranslationKey, values);
const reference = (id: string) => `ORD-${id.slice(0, 8).toUpperCase()}`;
export function ManufacturerMessageOrderLookup({
  open,
  onClose,
  onSelect
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (href: string) => void;
}) {
  useCerigaTranslation();
  const {
      user
    } = useAuth(),
    {
      access
    } = useFactoryAccess();
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [snapshot, setSnapshot] = useState<{
      key: string;
      data: MessageOrderPage;
    } | null>(null),
    [error, setError] = useState(false),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0);
  const key = JSON.stringify([user?.id, access?.factoryId, access?.permissions, search, page]),
    identity = useRef(key);
  identity.current = key;
  const allowed = !!access?.permissions.includes('view_orders') && !!access?.permissions.includes('messages'),
    data = snapshot?.key === key && allowed ? snapshot.data : null;
  useEffect(() => {
    if (!open) {
      setSearch('');
      setPage(1);
      setSnapshot(null);
      setError(false);
    }
  }, [open]);
  useEffect(() => {
    if (!open || !allowed || !user || !access?.factoryId) return;
    let active = true;
    const abort = new AbortController();
    setBusy(true);
    setError(false);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = await getSupabase().rpc('factory_message_order_lookup', {
            p_search: search,
            p_page: page
          }).abortSignal(abort.signal);
          if (result.error) throw result.error;
          const next = parseMessageOrders(result.data);
          if (active && identity.current === key) setSnapshot({
            key,
            data: next
          });
        } catch {
          if (active && identity.current === key) setError(true);
        } finally {
          if (active && identity.current === key) setBusy(false);
        }
      })();
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [open, allowed, key, tick]);
  return <Dialog open={open} onOpenChange={v => {
    if (!v) onClose();
  }}><DialogContent className="messages-dialog messages-order-dialog"><DialogHeader><DialogTitle>{text('findOrder')}</DialogTitle><DialogDescription>{text('orderHelp')}</DialogDescription></DialogHeader>
 <label className="messages-order-search"><span className="sr-only">{text('searchOrders')}</span><input type="search" maxLength={150} placeholder={text('searchOrders')} value={search} onChange={e => {
          setSearch(e.target.value);
          setPage(1);
        }} autoComplete="off" /></label>
 {!allowed ? <p role="alert" className="messages-list-note">{text('orderPermission')}</p> : error ? <div className="messages-history-error" role="alert"><span>{text('orderError')}</span><button onClick={() => setTick(v => v + 1)} disabled={busy}>{text('retry')}</button></div> : !data ? <p role="status" className="messages-lookup-empty">{text('loadingOrders')}</p> : data.rows.length ? <ul className="messages-order-results">{data.rows.map(order => <li key={order.id}><div><strong>{order.title}</strong><p>{reference(order.id)} · {translateInterfaceLabel(order.garment)} · {text(order.phase)}</p></div><button type="button" onClick={() => onSelect(messageOrderDestination(order))}>{text('openRequests')}</button></li>)}</ul> : <p className="messages-lookup-empty">{text('noOrders')}</p>}
 {data && data.total > data.pageSize && <div className="messages-order-pages"><button type="button" disabled={busy || page === 1} onClick={() => setPage(v => v - 1)}>{text('previous')}</button><span>{text('page', {
            current: page,
            total: Math.ceil(data.total / data.pageSize)
          })}</span><button type="button" disabled={busy || page * data.pageSize >= data.total} onClick={() => setPage(v => v + 1)}>{text('next')}</button></div>}
 </DialogContent></Dialog>;
}
