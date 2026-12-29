import { activeLocale, translateInterface as t, translateInterfaceLabel as label, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useRef, useState } from 'react';
import { Bell, MoreHorizontal } from 'lucide-react';
import { GarmentArt } from '../../components/orders/board/parts';
import { garmentType } from '../../lib/ordersBoard';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { useManufacturerNotifications } from '../../hooks/useManufacturerNotifications';
import { notificationDestination, type ManufacturerNotification } from '../../lib/manufacturerNotifications';
import { PORTAL_NOTIFICATION_CATEGORY_LABEL } from '../../data/portalNotifications';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import '../../components/dashboard/manufacturer-dashboard.css';
import '../../components/manufacturer/manufacturer-notifications.css';
import '../../components/manufacturer/manufacturer-notifications-redesign.css';
const text = (key: string, values?: Record<string, unknown>) => t('manufacturerNotifications.' + key, values);
const taskLabel = (key: string) => text('task_' + key);
const reference = (id: string) => 'ORD-' + id.slice(0, 8).toUpperCase();
const when = (value: string) => new Date(value).toLocaleString(activeLocale(), {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit'
});
const fullDate = (value: string) => new Date(value).toLocaleString(activeLocale(), {
  dateStyle: 'long',
  timeStyle: 'short'
});
export function ManufacturerNotifications() {
  const {
      user,
      authReady,
      isAuthenticated
    } = useAuth(),
    {
      access,
      ready
    } = useFactoryAccess(),
    enabled = !!(isSupabaseConfigured && authReady && ready && isAuthenticated && access?.factoryId && access.permissions.includes('view_orders')),
    scope = JSON.stringify([user?.id, access?.factoryId, access?.permissions]);
  return <ManufacturerNotificationsInbox key={scope + enabled} scope={scope} enabled={enabled} waiting={!authReady || !ready} />;
}
export function ManufacturerNotificationsInbox({
  enabled,
  waiting = false,
  scope = ''
}: {
  enabled: boolean;
  waiting?: boolean;
  scope?: string;
}) {
  useCerigaTranslation();
  const [view, setView] = useState<'all' | 'unread' | 'action'>('all'),
    [category, setCategory] = useState('all'),
    [search, setSearch] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [confirmation, setConfirmation] = useState<ManufacturerNotification | 'all' | null>(null);
  const query = useManufacturerNotifications(enabled, scope, {
      view,
      category,
      search
    }),
    navigate = useNavigate(),
    lock = useRef(false),
    identity = useRef(scope);
  identity.current = scope;
  const mounted = useRef(true), returnFocus = useRef<HTMLElement|null>(null), pageHeading = useRef<HTMLHeadingElement|null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const items = enabled ? query.items : [],
    filtered = !!search.trim() || category !== 'all' || view !== 'all';
  const groups = view === 'action' ? [{
    key: 'openTasks',
    items
  }] : [{
    key: 'needsAction',
    items: items.filter(n => !!n.task)
  }, {
    key: 'earlier',
    items: items.filter(n => !n.task)
  }];
  async function run(id: string, action: () => Promise<unknown>, message?: string) {
    if (lock.current || !enabled) return false;
    lock.current = true;
    setBusy(id);
    setError('');
    const requested = scope;
    try {
      const result = await action();
      if (result === false) throw Error('The change could not be saved. Please retry.');
      if (!mounted.current || identity.current !== requested) return false;
      if (message) toast.success(label(message));
      return true;
    } catch (cause) {
      if (mounted.current && identity.current === requested) setError((cause as {
        message?: string;
      }).message || text('changeError'));
      return false;
    } finally {
      lock.current = false;
      if (mounted.current && identity.current === requested) setBusy('');
    }
  }
  async function open(item: ManufacturerNotification) {
    if (lock.current) return;
    const to = notificationDestination(item.href);
    if (!item.read && !(await run(item.id, () => query.markRead(item.groupKey)))) return;
    if (to) navigate(to);
  }
  const reset = () => {
    setView('all');
    setCategory('all');
    setSearch('');
  };
  return <section className="factory-home factory-notifications notifications-figma">
 <header className="notifications-heading"><div><p className="fh-eyebrow">{text('breadcrumb')}</p><h1 ref={pageHeading} tabIndex={-1}>{t('nav.notifications')}</h1></div><div className="notifications-heading-actions"><button className="nf-button" aria-label={text('refreshLabel')} disabled={!enabled || !!busy || query.loading} onClick={() => void query.refresh()}>{text('refresh')}</button><button className="nf-button" disabled={!enabled || !!busy || query.loading || !query.unread} onClick={() => void run('read-all', () => query.markAllRead(), text('markedAll'))}>{busy === 'read-all' ? t('common.saving') : text('markAll')}</button></div></header>
 {(error || query.error) && <div role="alert" className="notifications-error"><span>{label(error || query.error)}</span><button disabled={!!busy} onClick={() => {
        setError('');
        void query.refresh();
      }}>{text('retry')}</button></div>}
 {waiting ? <div role="status" className="notifications-empty">{text('loading')}</div> : !enabled ? <div className="notifications-empty"><h2>{text('unavailable')}</h2><p>{text('access')}</p></div> : <>
 <div className="notifications-tabs" aria-label={text('views')}>{(['all', 'unread', 'action'] as const).map(value => <button type="button" key={value} aria-pressed={view === value} disabled={!!busy} onClick={() => setView(value)}>{text(value)}{value === 'unread' && query.unread > 0 && <span>{query.unread.toLocaleString(activeLocale())}</span>}</button>)}</div>
 <div className="notifications-toolbar"><label className="notifications-search"><input type="search" aria-label={text('search')} placeholder={text('search')} maxLength={150} value={search} disabled={!!busy} onChange={e => setSearch(e.target.value)} /></label><select aria-label={text('category')} value={category} disabled={!!busy} onChange={e => setCategory(e.target.value)}><option value="all">{text('allCategories')}</option>{Object.entries({
            ...PORTAL_NOTIFICATION_CATEGORY_LABEL,
            production: 'Production'
          }).map(([id, name]) => <option value={id} key={id}>{label(name)}</option>)}</select><button type="button" className="nf-button" disabled={!!busy || query.loading || !query.items.length && !query.unread} onClick={event => {
          returnFocus.current = event.currentTarget;
          setError('');
          setConfirmation('all');
        }}>{text('clear')}</button></div>
 {query.loading && !items.length ? <div role="status" className="notifications-empty"><h2>{text('loading')}</h2><p>{text('loadHelp')}</p></div> : !items.length && query.error ? <div className="notifications-empty"><h2>{text('loadError')}</h2><p>{text('retryHelp')}</p></div> : !items.length ? <div className="notifications-empty"><h2>{view === 'unread' && !search.trim() && category === 'all' ? query.unread > 0 ? text('unreadNotLoaded') : text('caughtUp') : view === 'action' && !search.trim() && category === 'all' ? text('noTasks') : filtered ? text('noMatch') : text('empty')}</h2><p>{view === 'unread' && !search.trim() && category === 'all' ? text('unreadHelp') : view === 'action' && !search.trim() && category === 'all' ? text('noTasksHelp') : filtered ? text('searchHelp') : text('emptyHelp')}</p>{filtered && <button type="button" onClick={reset}>{text('viewAll')}</button>}</div> : <div className="notifications-groups">{groups.filter(g => g.items.length).map(group => <section className="notifications-group" data-group={group.key} key={group.key}><h2>{text(group.key)}</h2><ul>{group.items.map(item => {
              const to = notificationDestination(item.href);
              return <li className={'notification-row ' + (item.read ? 'notification-read' : 'notification-unread')} key={item.groupKey}><div className="nf-art">{item.orderId ? <GarmentArt order={{ id: item.orderId, garmentType: garmentType({ garment: item.product ?? '', title: item.product ?? '' }), tint: null }} /> : <i><Bell aria-hidden /></i>}<span className={'nf-dot ' + (item.read ? 'nf-dot-read' : '')} aria-label={item.read ? text('read') : text('unread')} /></div><div className="notification-content"><span className="nf-category">{label(({
                      production: 'Production',
                      ...PORTAL_NOTIFICATION_CATEGORY_LABEL
                    } as Record<string, string>)[item.category] || item.category)}</span><button type="button" className="notification-open" disabled={!!busy || !to} onClick={() => void open(item)}><strong>{label(item.title)}</strong></button><p className="nf-description">{item.orderId ? <>{reference(item.orderId)}{item.product && !item.body.includes(item.product) && <> · {label(item.product)}</>}{item.body && <> · {label(item.body)}</>}</> : label(item.body)}{item.repeats > 1 && <> · {text('reminders', {
                        count: item.repeats
                      })}</>}</p></div><div className="nf-row-right"><time dateTime={item.at} title={fullDate(item.at)}>{when(item.at)}</time><div className="notification-actions">{to && <button type="button" className={'nf-button nf-open' + (item.task ? ' nf-primary' : '')} disabled={!!busy} onClick={() => void open(item)}>{item.task ? taskLabel(item.task) : text('viewOrder')} ↗</button>}{!item.read && <button type="button" className="nf-button" aria-label={text('markNamed', {
                      title: label(item.title)
                    })} disabled={!!busy} onClick={() => void run(item.id, () => query.markRead(item.groupKey))}>{busy === item.id ? t('common.saving') : text('markRead')}</button>}<details className="nf-more" onKeyDown={e => {
                      if (e.key === 'Escape') {
                        e.currentTarget.open = false;
                        e.currentTarget.querySelector('summary')?.focus();
                      }
                    }} onBlur={e => {
                      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false;
                    }}><summary aria-label={text('moreNamed', {
                        title: label(item.title)
                      })}><MoreHorizontal aria-hidden /></summary><div><button type="button" aria-label={text('deleteNamed', {
                          title: label(item.title)
                        })} disabled={!!busy} onClick={e => {
                          const disclosure=e.currentTarget.closest('details');returnFocus.current=disclosure?.querySelector('summary')??null;disclosure?.removeAttribute('open');
                          setError('');
                          setConfirmation(item);
                        }}>{text('delete')}</button></div></details></div></div></li>;
            })}</ul></section>)}</div>}
 {view === 'action' && !!items.length && <p className="nf-note">{text('taskHelp')}</p>}
 {query.hasMore && <div className="notifications-more"><button type="button" disabled={query.loading || !!busy} onClick={query.loadMore}>{query.loading ? t('common.loading') : text('loadMore')}</button></div>}
 </>}
 <Dialog open={!!confirmation} onOpenChange={v => {
      if (!v && !lock.current) setConfirmation(null);
    }}><DialogContent className="notifications-dialog nf-dialog sm:max-w-md" onCloseAutoFocus={event=>{if(!mounted.current)return;event.preventDefault();if(returnFocus.current?.isConnected)returnFocus.current.focus();else pageHeading.current?.focus();returnFocus.current=null;}}><DialogHeader><DialogTitle>{confirmation === 'all' ? text('clearTitle') : text('deleteTitle')}</DialogTitle><DialogDescription>{confirmation === 'all' ? text('clearHelp') : text('deleteHelp')}{confirmation&&confirmation!=='all'&&<strong className="nf-confirm-target">{label(confirmation.title)}</strong>}</DialogDescription></DialogHeader>{error && <p role="alert">{label(error)}</p>}<DialogFooter><button disabled={!!busy} onClick={() => setConfirmation(null)}>{text('cancel')}</button><button className="notifications-danger" disabled={!!busy} onClick={() => {
            const item = confirmation;
            if (!item) return;
            void run('delete', () => item === 'all' ? query.clearAll() : query.remove(item.groupKey), text(item === 'all' ? 'cleared' : 'deleted')).then(ok => {
              if (ok) setConfirmation(null);
            });
          }}>{busy === 'delete' ? t('common.deleting') : confirmation === 'all' ? text('clear') : text('delete')}</button></DialogFooter></DialogContent></Dialog>
 </section>;
}
