import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, FileText, ImageOff } from 'lucide-react';
import type { SuperAdminOrder } from '../../../data/superadminMock';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { requestedRuns } from '../../../lib/orderPage';
import { getSupabase, isSupabaseConfigured } from '../../../lib/supabaseClient';
import { OrderSpecificationDetails } from '../../manufacturer/OrderSpecificationDetails';
import { Card, Facts, QuantitiesCard, SpecificationCard, useOrderText } from '../../manufacturer/order/parts';
import { shortDate, useBoardText } from '../../orders/board/parts';
import { fileRole, openOrderFile, type OrderFile, type OrderFiles } from './orderFiles';
import '../../manufacturer/manufacturer-order-details.css';

function FilesError({ files }: { files: OrderFiles }) {
  const { t } = useCerigaTranslation();
  return <div className="ob-error" role="alert"><p>{t('adminOrderDetail.filesUnavailable')}</p><button type="button" className="ob-button" onClick={files.retry}>{t('common.retry')}</button></div>;
}

/** What was ordered: the garment, the quantities and the full tech pack. */
export function OrderGarment({ order, files }: { order: SuperAdminOrder; files: OrderFiles }) {
  const { t } = useCerigaTranslation();
  const runs = requestedRuns(order), specs = (order.specifications ?? {}) as Record<string, unknown>, version = specs.techPackVersion;
  return <>
    <Card title={t('manufacturerOrderDetails.garmentOverview')}>
      {files.error ? <FilesError files={files} /> : <div className="op-views">{(['front', 'back'] as const).map(side => {
        const file = files.files.find(item => fileRole(item.path) === side), url = file && files.urls[file.path];
        return <figure key={side}><figcaption>{t(`garmentViews.${side}`)}</figcaption><div className="mod-image">
          {files.loading ? <p role="status">{t('manufacturerOrderDetails.loadingImage')}</p>
            : url ? <img src={url} alt={t('adminOrderDetail.garmentView', { side: t(`garmentViews.${side}`) })} />
              : <><ImageOff size={22} aria-hidden /><p>{t(file ? 'adminOrderDetail.imageFailed' : side === 'front' ? 'garmentViews.missingFront' : 'garmentViews.missingBack')}</p></>}</div></figure>;
      })}</div>}
    </Card>
    <QuantitiesCard oneSize={specs.sizing === 'One size'} runs={runs} chosen={order.selectedOptionId} missing={t('adminOrderDetail.quantityMissing')} />
    <SpecificationCard specs={specs} text={version != null ? t('manufacturerOrderDetails.version', { version: String(version) }) : undefined} />
  </>;
}

export function OrderFilesTab({ order, files, techPack }: { order: SuperAdminOrder; files: OrderFiles; techPack: ReactNode }) {
  const { t, label } = useCerigaTranslation();
  const [opening, setOpening] = useState(''), [failed, setFailed] = useState(false);
  const open = async (file: OrderFile) => {
    setOpening(file.path); setFailed(false);
    try { await openOrderFile(file.path); } catch { setFailed(true); } finally { setOpening(''); }
  };
  return <div className="op-columns"><div>
    <Card title={t('adminOrderDetail.attachedFiles')} text={t('adminOrderDetail.attachedHelp')}>
      {failed && <p role="alert" className="ob-text-late">{t('adminOrderDetail.fileOpenFailed')}</p>}
      {files.loading ? <p role="status" className="ob-muted">{t('adminOrderDetail.loadingFiles')}</p> : files.error ? <FilesError files={files} />
        : files.files.length ? <ul className="od-files">{files.files.map(file => <li key={(file.pinned ? 'p' : 'o') + file.path}><FileText aria-hidden />
          <span><strong>{file.name}</strong><small>{t(`adminOrderDetail.role_${fileRole(file.path)}`)}{file.purpose ? ' · ' + t(('adminOrderDetail.shared_' + file.purpose) as 'adminOrderDetail.shared_quotation') : ''}</small></span>
          <button type="button" className="ob-button" disabled={opening === file.path} onClick={() => void open(file)}><ExternalLink aria-hidden />{t('adminOrderDetail.openFile')}</button></li>)}</ul>
          : <p className="ob-muted">{t('adminOrderDetail.noFiles')}</p>}
    </Card>
    <Card title={label('Notes')}><div className="manufacturer-order-details"><OrderSpecificationDetails specs={(order.specifications ?? {}) as Record<string, unknown>} section="files" /></div></Card>
  </div><aside><Card title={t('adminOrderDetail.techPack')}>{techPack}</Card></aside></div>;
}

type Update = { id: string; stage: string; note: string; expected_completion: string | null; delay_reason: string; created_at: string };
/** What the factory has reported from the floor, newest first. Only the factory can add to it. */
export function ProductionUpdates({ orderId }: { orderId: string }) {
  const o = useOrderText(), b = useBoardText();
  const { t, label } = useCerigaTranslation();
  const [rows, setRows] = useState<Update[] | null>(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let current = true;
    const load = () => void getSupabase().from('order_production_updates').select('id,stage,note,expected_completion,delay_reason,created_at').eq('order_id', orderId).order('version', { ascending: false }).limit(100).then(({ data, error: failure }) => {
      if (!current) return;
      setError(failure?.message ?? '');
      if (!failure) setRows((data ?? []) as Update[]);
    });
    load();
    window.addEventListener('ceriga-orders-updated', load);
    return () => { current = false; window.removeEventListener('ceriga-orders-updated', load); };
  }, [orderId, attempt]);
  const latest = rows?.[0], stage = (value: string) => b('where_' + value);
  return <Card title={t('adminOrderDetail.updates')} text={t('adminOrderDetail.updatesText')} side={latest && <i className={'op-state ' + (latest.delay_reason ? 'op-delayed' : 'op-now')}>{latest.delay_reason ? o('step_delayed') : stage(latest.stage)}</i>}>
    {error && <div className="ob-error" role="alert"><p>{label(error)}</p><button type="button" className="ob-button" onClick={() => setAttempt(value => value + 1)}>{b('retry')}</button></div>}
    {!rows && !error && <p role="status" className="ob-muted">{t('common.loading')}</p>}
    {latest && <Facts rows={[[t('adminOrderDetail.currentStep'), stage(latest.stage)], [t('adminOrderDetail.expected'), latest.expected_completion && shortDate(latest.expected_completion, true)], [t('adminOrderDetail.delay'), latest.delay_reason]]} />}
    {rows && (rows.length ? <ol className="op-activity">{rows.map(row => <li key={row.id}><span><b>{stage(row.stage)}</b>{row.note && <> · {row.note}</>}</span><time dateTime={row.created_at}>{shortDate(row.created_at)}</time></li>)}</ol>
      : <p className="ob-muted">{t('adminOrderDetail.noUpdates')}</p>)}
  </Card>;
}
