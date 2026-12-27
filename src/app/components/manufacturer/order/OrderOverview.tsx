import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ImageOff } from 'lucide-react';
import type { UserOrder } from '../../../data/userOrders';
import { useCerigaTranslation } from '../../../i18n/i18n';
import type { SpecificationUnits } from '../../../lib/specificationUnits';
import { useFactoryHistory, type OrderHistory } from '../../../lib/factoryOrderHistory';
import type { BoardOrder } from '../../../lib/ordersBoard';
import { requestedRuns } from '../../../lib/orderPage';
import { dueText, joined, useBoardText } from '../../orders/board/parts';
import { FactoryOrderHistoryPanel } from '../FactoryOrderHistoryPanel';
import { ApprovedImage, type Asset } from '../ManufacturerOrderDetailsView';
import { Card, QuantitiesCard, SpecificationCard, useOrderText } from './parts';

type Remote<T> = ReturnType<typeof useFactoryHistory<T>>;

/** What the order is: its next step, the garment, the quantities and the full tech pack. */
export function OrderOverview({ order, full, factoryId, specs, recorded, history, files, children }: {
  order: BoardOrder; full: UserOrder; factoryId: string; specs: Record<string, unknown>;
  /** False when the specification comes with the request itself, so there is no saved version to wait for. */
  recorded: boolean; history: Remote<OrderHistory>; files: Remote<Asset[]>; children: ReactNode;
}) {
  const o = useOrderText(), b = useBoardText();
  const { t } = useCerigaTranslation();
  const units = useFactoryHistory<{data:SpecificationUnits}>('factory_settings_hub',{p_section:'units',p_factory:factoryId},factoryId);
  const runs = requestedRuns(full);
  const view = (side: 'front' | 'back') => files.data?.find(asset => asset.role === 'mockup' && ['image/png', 'image/jpeg', 'image/webp'].includes(asset.type) && (asset.view === side || (side === 'front' && !asset.view)));
  const failed = (text: string, retry: () => void) => <div className="ob-error" role="alert"><p>{text}</p><button type="button" className="ob-button" onClick={retry}>{b('retry')}</button></div>;

  return <div className="op-columns op-overview"><div>
    {order.owner === 'factory' && order.action !== 'view' && <section className="op-card op-checkin op-next"><header><div><h2>{o('nextStep')}</h2><p>{joined(b('where_' + (order.where === 'newRequest' && order.drafting ? 'drafting' : order.where)), order.days !== null && dueText(order))}</p></div>
      <Link className="ob-button ob-dark" to={order.href}>{b('action_' + order.action)}</Link></header></section>}

    <Card title={t('manufacturerOrderDetails.garmentOverview')}>
      {files.error ? failed(t('manufacturerOrderDetails.assetsUnavailable'), files.refresh) : <div className="op-views">{(['front', 'back'] as const).map(side => {
        const asset = view(side);
        return <figure key={side}><figcaption>{t(`garmentViews.${side}`)}</figcaption>
          {files.loading ? <div className="mod-image"><p role="status">{t('common.loading')}</p></div>
            : asset ? <ApprovedImage key={factoryId + ':' + full.id + ':' + asset.id} orderId={full.id} factoryId={factoryId} asset={asset} />
              : <div className="mod-image"><ImageOff size={22} aria-hidden /><p>{t(side === 'front' ? 'garmentViews.missingFront' : 'garmentViews.missingBack')}</p></div>}</figure>;
      })}</div>}
    </Card>

    <QuantitiesCard oneSize={specs.sizing === 'One size'} runs={runs} chosen={full.selectedPriceOptionId} text={runs.length > 1 && !order.released ? o('quantitiesText') : undefined} missing={full.quoteRequest?.quantity} />
    {units.error && failed(t('settingsHub.unitError'),units.refresh)}
    <SpecificationCard specs={specs} units={units.data?.data} text={history.data ? t('manufacturerOrderDetails.version', { version: history.data.version }) : undefined}
      notice={recorded && !history.data ? history.error ? failed(t('manufacturerOrderDetails.historyUnavailable'), history.refresh) : <p role="status" className="ob-muted">{t('common.loading')}</p> : undefined} />
    {history.data && <div className="op-history"><FactoryOrderHistoryPanel orderId={full.id} factoryId={factoryId} history={history.data} view="history" /></div>}
  </div><aside>
    {children}
    {history.data && <Card title={o('client')}><FactoryOrderHistoryPanel orderId={full.id} factoryId={factoryId} history={history.data} view="identity" /></Card>}
  </aside></div>;
}
