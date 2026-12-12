import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ExternalLink, FileText, ImageOff } from 'lucide-react';
import { activeLocale, useCerigaTranslation } from '../../i18n/i18n';
import { ORDER_SIZE_KEYS } from '../../data/builderSteps';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { createUploadSignedUrls } from '../../lib/ordersDb';
import { OrderSpecificationDetails } from '../manufacturer/OrderSpecificationDetails';
import type { SuperAdminOrder } from '../../data/superadminMock';
import '../manufacturer/manufacturer-order-details.css';

type Tab = 'overview' | 'measurements' | 'materials' | 'artwork' | 'files';
const TABS: Tab[] = ['overview', 'measurements', 'materials', 'artwork', 'files'];
export type OrderFile = { path: string; name: string; pinned: boolean; purpose: string | null };
export type FileRole = 'front' | 'back' | 'techpack' | 'artwork' | 'label' | 'packaging' | 'reference';

/** Same naming rules the database uses to classify order uploads. */
export function fileRole(path: string): FileRole {
  if (/\/[^/]*(submitted-mockup-back|garment-back|back-mockup)\.png$/i.test(path)) return 'back';
  if (/\/[^/]*(submitted-mockup(?:-front)?|garment-front|front-mockup)\.png$/i.test(path)) return 'front';
  if (/\/[^/]*submitted-tech-pack\.pdf$/i.test(path)) return 'techpack';
  if (/\/[^/]*artwork-[0-9]+\./i.test(path)) return 'artwork';
  if (/\/[^/]*label-[0-9]+\./i.test(path)) return 'label';
  if (/\/[^/]*packaging-[0-9]+\./i.test(path)) return 'packaging';
  return 'reference';
}

export function validFiles(data: unknown): data is { documents: OrderFile[] } {
  return !!data && typeof data === 'object' && Array.isArray((data as { documents?: unknown }).documents)
    && (data as { documents: OrderFile[] }).documents.every(d => d && typeof d.path === 'string' && typeof d.name === 'string');
}

const formatDate = (value: string | undefined, locale: string) => value && Number.isFinite(Date.parse(value))
  ? new Date(value.length === 10 ? value + 'T12:00:00' : value).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

/** Loads the order's attached files (super admin RPC) and signs the garment mockups for preview. */
function useOrderFiles(orderId: string) {
  const [state, setState] = useState<{ files: OrderFile[]; urls: Record<string, string>; loading: boolean; error: string }>({ files: [], urls: {}, loading: isSupabaseConfigured, error: '' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    setState(s => ({ ...s, loading: true, error: '' }));
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('admin_factory_order_share_options', { p_order: orderId });
        if (error) throw new Error(error.message);
        if (!validFiles(data)) throw new Error('Order files could not be loaded');
        const previews = data.documents.filter(f => ['front', 'back'].includes(fileRole(f.path))).map(f => f.path);
        const urls = await createUploadSignedUrls(previews);
        if (active) setState({ files: data.documents, urls, loading: false, error: '' });
      } catch (cause) {
        if (active) setState({ files: [], urls: {}, loading: false, error: cause instanceof Error ? cause.message : 'Order files could not be loaded' });
      }
    })();
    return () => { active = false; };
  }, [orderId, revision]);
  return { ...state, retry: () => setRevision(n => n + 1) };
}

function Card({ title, children, help }: { title: string; children: ReactNode; help?: string }) {
  return <section className="odt-card"><h3>{title}</h3>{help ? <p className="odt-muted">{help}</p> : null}{children}</section>;
}

export function AdminOrderDetailsTabs({ order, statusLabel, techPack }: { order: SuperAdminOrder; statusLabel: string; techPack?: ReactNode }) {
  const { t, label } = useCerigaTranslation();
  const locale = activeLocale();
  const [tab, setTab] = useState<Tab>('overview');
  const tabList = useRef<HTMLDivElement>(null);
  const files = useOrderFiles(order.id);
  const specs = (order.specifications ?? {}) as Record<string, unknown>;
  const plan = order.orderQuantities;
  const lines = plan ? [plan.sample, ...plan.bulkRuns].filter(line => line && ORDER_SIZE_KEYS.some(size => (line.bySize?.[size] ?? 0) > 0)) : [];
  const unitsOf = (line: (typeof lines)[number]) => ORDER_SIZE_KEYS.reduce((sum, size) => sum + (line.bySize?.[size] ?? 0), 0);
  const bulkCount = lines.filter(line => line !== plan?.sample).length;
  const orderType = order.kind === 'techpack' ? t('adminOrders.techpack') : bulkCount ? t('adminOrderDetail.typeOptions') : lines.length ? t('adminOrderDetail.sampleOnly') : t('adminOrders.clothing');
  const quantity = bulkCount > 1 ? t('manufacturerOrderDetails.quantityOptions') : lines.length ? t('adminOrders.units', { count: lines.reduce((sum, line) => sum + unitsOf(line), 0) }) : t('manufacturerOrderDetails.notRecorded');

  const go = (next: Tab, focus = false) => {
    setTab(next);
    if (focus) requestAnimationFrame(() => tabList.current?.querySelector<HTMLButtonElement>('[data-tab="' + next + '"]')?.focus());
  };
  const keyboard = (event: KeyboardEvent<HTMLButtonElement>, current: Tab) => {
    const index = TABS.indexOf(current);
    const next = event.key === 'Home' ? TABS[0] : event.key === 'End' ? TABS[TABS.length - 1]
      : event.key === 'ArrowRight' ? TABS[(index + 1) % TABS.length] : event.key === 'ArrowLeft' ? TABS[(index + TABS.length - 1) % TABS.length] : null;
    if (next) { event.preventDefault(); go(next, true); }
  };
  const [opening, setOpening] = useState(''), [openError, setOpenError] = useState('');
  const open = async (file: OrderFile) => {
    setOpening(file.path); setOpenError('');
    try {
      const urls = await createUploadSignedUrls([file.path]);
      if (!urls[file.path]) throw new Error('File unavailable');
      window.open(urls[file.path], '_blank', 'noopener,noreferrer');
    } catch { setOpenError(t('adminOrderDetail.fileOpenFailed')); }
    finally { setOpening(''); }
  };

  const view = (side: 'front' | 'back') => {
    const file = files.files.find(f => fileRole(f.path) === side);
    const url = file ? files.urls[file.path] : undefined;
    return (
      <figure className="odt-view" key={side}>
        <figcaption>{t('garmentViews.' + side)}</figcaption>
        <div className="odt-image">
          {files.loading ? <p role="status">{t('manufacturerOrderDetails.loadingImage')}</p>
            : url ? <img src={url} alt={t('adminOrderDetail.garmentView', { side: t('garmentViews.' + side) })} />
            : <><ImageOff aria-hidden /><p>{t(file ? 'adminOrderDetail.imageFailed' : 'garmentViews.missing' + (side === 'front' ? 'Front' : 'Back'))}</p></>}
        </div>
      </figure>
    );
  };

  return (
    <div className="manufacturer-order-details odt">
      <div ref={tabList} className="mod-tabs odt-tabs" role="tablist" aria-label={t('adminOrderDetail.orderDetails')}>
        {TABS.map(item => (
          <button key={item} data-tab={item} type="button" role="tab" id={'odt-tab-' + item} aria-selected={tab === item} aria-controls={'odt-panel-' + item} tabIndex={tab === item ? 0 : -1} onClick={() => go(item)} onKeyDown={event => keyboard(event, item)}>
            {t((item === 'files' ? 'adminOrderDetail.' : 'manufacturerOrderDetails.') + item)}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="odt-panel-overview" aria-labelledby="odt-tab-overview" hidden={tab !== 'overview'}>
        <Card title={t('manufacturerOrderDetails.garmentOverview')}>
          {files.error ? <p role="alert" className="odt-error">{t('adminOrderDetail.filesUnavailable')} <button type="button" className="sa-link-button" onClick={files.retry}>{t('common.retry')}</button></p>
            : <div className="odt-views">{view('front')}{view('back')}</div>}
        </Card>
        <Card title={t('manufacturerOrderDetails.summary')}>
          <dl className="odt-summary">
            <div><dt>{t('orders.status')}</dt><dd>{label(statusLabel)}</dd></div>
            <div><dt>{t('manufacturerOrderDetails.dueDate')}</dt><dd>{formatDate(order.dueQuoteBy, locale)}</dd></div>
            <div><dt>{t('adminOrders.type')}</dt><dd>{orderType}</dd></div>
            <div><dt>{t('orders.quantity')}</dt><dd>{quantity}</dd></div>
          </dl>
          {specs.schemaVersion != null || specs.techPackVersion != null ? <p className="odt-muted odt-version">{t('manufacturerOrderDetails.version', { version: String(specs.techPackVersion ?? specs.schemaVersion) })}</p> : null}
        </Card>
        <Card title={t('manufacturerOrderDetails.specifications')}><OrderSpecificationDetails specs={specs} section="overview" /></Card>
        <Card title={t('adminOrderDetail.files')} help={t('adminOrderDetail.filesHelp', { count: files.files.length })}>
          <button type="button" className="sa-link-button odt-link" onClick={() => go('files', true)}>{t('adminOrderDetail.viewFiles')}</button>
        </Card>
      </div>

      <div role="tabpanel" id="odt-panel-measurements" aria-labelledby="odt-tab-measurements" hidden={tab !== 'measurements'}>
        <Card title={t('manufacturerOrderDetails.measurements')}><OrderSpecificationDetails specs={specs} section="measurements" /></Card>
        <Card title={t('manufacturerOrderDetails.quantities')}>
          {lines.length ? lines.map((line, index) => (
            <div key={line.id || index} className="mod-size-run odt-run">
              <h4>{line === plan?.sample ? t('manufacturerOrders.sample') : t('manufacturerOrders.bulk', { index: plan!.bulkRuns.indexOf(line) + 1 })}</h4>
              <div className="mod-table-scroll"><table className="odt-table">
                <caption>{t('adminOrders.units', { count: unitsOf(line) })}</caption>
                <thead><tr>{ORDER_SIZE_KEYS.map(size => <th key={size} scope="col">{size.toUpperCase()}</th>)}</tr></thead>
                <tbody><tr>{ORDER_SIZE_KEYS.map(size => <td key={size}>{line.bySize?.[size] ?? 0}</td>)}</tr></tbody>
              </table></div>
            </div>
          )) : <p className="odt-muted">{t('manufacturerOrderDetails.notRecorded')}</p>}
        </Card>
      </div>

      <div role="tabpanel" id="odt-panel-materials" aria-labelledby="odt-tab-materials" hidden={tab !== 'materials'}>
        <Card title={t('manufacturerOrderDetails.materials')}><OrderSpecificationDetails specs={specs} section="materials" /></Card>
      </div>

      <div role="tabpanel" id="odt-panel-artwork" aria-labelledby="odt-tab-artwork" hidden={tab !== 'artwork'}>
        <Card title={t('manufacturerOrderDetails.artwork')}><OrderSpecificationDetails specs={specs} section="artwork" /></Card>
      </div>

      <div role="tabpanel" id="odt-panel-files" aria-labelledby="odt-tab-files" hidden={tab !== 'files'}>
        {techPack ? <Card title={t('adminOrderDetail.techPack')}>{techPack}</Card> : null}
        <Card title={t('adminOrderDetail.attachedFiles')} help={t('adminOrderDetail.attachedHelp')}>
          {openError && <p role="alert" className="odt-error">{openError}</p>}
          {files.loading ? <p role="status" className="odt-muted">{t('adminOrderDetail.loadingFiles')}</p>
            : files.error ? <p role="alert" className="odt-error">{t('adminOrderDetail.filesUnavailable')} <button type="button" className="sa-link-button" onClick={files.retry}>{t('common.retry')}</button></p>
            : files.files.length ? (
              <ul className="odt-files">
                {files.files.map(file => (
                  <li key={(file.pinned ? 'p' : 'o') + file.path}>
                    <FileText aria-hidden />
                    <span className="odt-file-text"><strong>{file.name}</strong><small>{t('adminOrderDetail.role_' + fileRole(file.path))}{file.purpose ? ' · ' + t('adminOrderDetail.shared_' + file.purpose) : ''}</small></span>
                    <button type="button" className="sa-btn sa-btn-outline" disabled={opening === file.path} onClick={() => void open(file)}><ExternalLink aria-hidden />{t('adminOrderDetail.openFile')}</button>
                  </li>
                ))}
              </ul>
            ) : <p className="odt-muted">{t('adminOrderDetail.noFiles')}</p>}
        </Card>
        <Card title={label('Notes')}><OrderSpecificationDetails specs={specs} section="files" /></Card>
      </div>
    </div>
  );
}
