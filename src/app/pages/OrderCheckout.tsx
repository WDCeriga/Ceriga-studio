import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Clock, CreditCard, ShieldCheck } from 'lucide-react';
import '../../styles/orders.css';
import {
  completeCheckout,
  formatEuro,
  getPriceOption,
  getUserOrderById,
  priceValidityDisclaimer,
  type OrderPriceOption,
} from '../data/userOrders';
import { useStudioLight } from '../hooks/useStudioLight';

function resolveCheckoutOption(
  orderId: string,
  optionId: string | undefined,
): OrderPriceOption | null {
  const order = getUserOrderById(orderId);
  if (!order || !optionId) return null;

  if (order.kind === 'tech-pack' && optionId === 'techpack') {
    return {
      id: 'techpack',
      kind: 'sample',
      label: order.exportFormat === 'pdf_bundle' ? 'PDF + bundle' : 'Tech pack PDF',
      description: 'Digital export',
      totalUnits: 0,
      priceCents: (order.total ?? 29) * 100,
    };
  }

  return getPriceOption(order, optionId) ?? null;
}

export function OrderCheckout() {
  useStudioLight();
  const { id, optionId } = useParams();
  const navigate = useNavigate();

  const order = id ? getUserOrderById(id) : undefined;
  const option = useMemo(
    () => (id && optionId ? resolveCheckoutOption(id, optionId) : null),
    [id, optionId],
  );

  if (!order || !option || !id || !optionId) {
    return (
      <div className="cx fm fm-page">
        <div className="fm-wrap fm-narrow pj-empty">
          <strong>Checkout unavailable</strong>
          <span>This price option no longer exists, or the link is wrong.</span>
          <Link to="/orders" className="cx-btn cx-btn-line cx-btn-sm">Back to orders</Link>
        </div>
      </div>
    );
  }

  const handlePay = () => {
    completeCheckout(id, optionId);
    navigate(`/orders/${id}`, { replace: true });
  };
  const each = option.totalUnits > 0 ? option.priceCents / option.totalUnits : null;

  return (
    <div className="cx fm fm-page">
      <div className="fm-wrap fm-narrow">
        <Link to={`/orders/${id}`} className="od-back"><ArrowLeft size={13} aria-hidden="true" /> Back to order</Link>
        <header>
          <h1 className="cx-title">Pay for {option.label.toLowerCase().startsWith('tech pack') ? 'your tech pack' : option.label}</h1>
          <p className="cx-sub">{order.productName} · {order.id.toUpperCase()}</p>
        </header>
        <div className="co-card">
          <dl className="od-facts">
            <div><dt>{option.label}</dt><dd>{option.description}</dd></div>
            {each != null && <div><dt>Per unit</dt><dd>{formatEuro(Math.round(each))}</dd></div>}
            <div className="co-total"><dt>Total</dt><dd>{formatEuro(option.priceCents)}</dd></div>
          </dl>
          <p className="od-valid"><Clock size={13} aria-hidden="true" />{priceValidityDisclaimer(order.pricedAt)}</p>
          <button type="button" className="cx-btn cx-btn-dark co-pay" onClick={handlePay}><CreditCard size={14} aria-hidden="true" /> Pay {formatEuro(option.priceCents)}</button>
          <p className="co-note"><ShieldCheck size={13} aria-hidden="true" /> Test checkout: no card is charged. The order is marked as paid.</p>
        </div>
      </div>
    </div>
  );
}

export default OrderCheckout;
