import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Clock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import '../../styles/orders.css';
import { unitText } from '../data/orderDelivery';
import { formatEuro, getPriceOption, priceValidityDisclaimer, useUserOrder } from '../data/userOrders';
import { usePriceChoice } from '../lib/priceChoice';
import { useStudioLight } from '../hooks/useStudioLight';

/** The customer accepts a price. Nothing is charged here: Ceriga sends payment details and records the payment. */
export function OrderCheckout() {
  useStudioLight();
  const { id, optionId } = useParams();
  const navigate = useNavigate();
  const { order, loading, error } = useUserOrder(id);
  const open = order?.status === 'priced';
  const { choice, choose } = usePriceChoice(id, open);
  const [busy, setBusy] = useState(false);
  const option = order && optionId ? getPriceOption(order, optionId) : undefined;

  if (!order || !option || !open) {
    return (
      <div className="cx fm fm-page">
        <div className="fm-wrap fm-narrow pj-empty" role="status">
          {loading && !order ? <strong>Loading your quote…</strong> : <>
            <strong>{error ? 'Your quote did not load' : order && option ? 'This price is already settled' : 'This price is no longer available'}</strong>
            <span>{error ? 'Check your connection and try again.' : 'Open the order to see where it is now.'}</span>
            <Link to={id ? `/orders/${id}` : '/orders'} className="cx-btn cx-btn-line cx-btn-sm">Back to order</Link>
          </>}
        </div>
      </div>
    );
  }

  const accept = async () => {
    setBusy(true);
    try {
      await choose(option.id);
      toast.success('Price accepted. We will send payment details.');
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'That could not be saved. Try again.');
      setBusy(false);
    }
  };
  const each = option.totalUnits > 0 ? option.priceCents / option.totalUnits : null;
  const accepted = choice?.option === option.id;

  return (
    <div className="cx fm fm-page">
      <div className="fm-wrap fm-narrow">
        <Link to={`/orders/${order.id}`} className="od-back"><ArrowLeft size={13} aria-hidden="true" /> Back to order</Link>
        <header>
          <h1 className="cx-title">Accept this price</h1>
          <p className="cx-sub">{order.productName}</p>
        </header>
        <div className="co-card">
          <dl className="od-facts">
            <div><dt>{option.label}</dt><dd>{unitText(option.description)}</dd></div>
            {each != null && <div><dt>Per unit</dt><dd>{formatEuro(Math.round(each))}</dd></div>}
            <div className="co-total"><dt>Total</dt><dd>{formatEuro(option.priceCents)}</dd></div>
          </dl>
          <p className="od-valid"><Clock size={13} aria-hidden="true" />{priceValidityDisclaimer(order.pricedAt)}</p>
          <button type="button" className="cx-btn cx-btn-dark co-pay" disabled={busy || accepted} onClick={() => void accept()}>{accepted ? 'Accepted' : busy ? 'Saving…' : `Accept ${formatEuro(option.priceCents)}`}</button>
          <p className="co-note"><ShieldCheck size={13} aria-hidden="true" /> Nothing is charged now. We send you payment details, and production starts once your payment arrives.</p>
        </div>
      </div>
    </div>
  );
}

export default OrderCheckout;
