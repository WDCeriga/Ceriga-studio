import { Link, useParams } from 'react-router';
import {
  OrderDetailContent,
  OrderDetailShell,
} from '../components/orders/OrderDetailViews';
import { useUserOrder } from '../data/userOrders';
import { useCerigaTranslation } from '../i18n/i18n';

export function OrderDetail() {
  const { t } = useCerigaTranslation();
  const { id } = useParams();
  const { order, loading } = useUserOrder(id);

  if (!order && loading) return <div className="cx-page" aria-busy="true" />;
  if (!order) {
    return (
      <div className="cx-page">
        <div className="cx-card cx-empty" style={{ maxWidth: 420, margin: '10vh auto 0' }}>
          <strong>{t('orderPages.notFound')}</strong>
          <span>{t('orderPages.notFoundBody')}</span>
          <Link to="/orders" className="cx-btn cx-btn-line cx-btn-sm" style={{ marginTop: 4 }}>{t('orderPages.backToOrders')}</Link>
        </div>
      </div>
    );
  }

  return (
    <OrderDetailShell order={order}>
      <OrderDetailContent order={order} />
    </OrderDetailShell>
  );
}
