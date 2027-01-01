import { BackButton } from '../components/ui/BackButton';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Clock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import '../../styles/orders.css';
import { unitText } from '../data/orderDelivery';
import { formatEuro, getPriceOption, priceValidityDisclaimer, useUserOrder } from '../data/userOrders';
import { usePriceChoice } from '../lib/priceChoice';
import { useStudioLight } from '../hooks/useStudioLight';
import { useCerigaTranslation } from '../i18n/i18n';

/** The customer accepts a price. Nothing is charged here: Ceriga sends payment details and records the payment. */
export function OrderCheckout() {
  const { t } = useCerigaTranslation();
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
          {loading && !order ? <strong>{t('orderPages.loadingQuote')}</strong> : <>
            <strong>{error ? t('orderPages.quoteNotLoaded') : order && option ? t('orderPages.alreadySettled') : t('orderPages.priceUnavailable')}</strong>
            <span>{error ? t('orderPages.checkConnection') : t('orderPages.openOrder')}</span>
            <Link to={id ? `/orders/${id}` : '/orders'} className="cx-btn cx-btn-line cx-btn-sm">{t('orderPages.backToOrder')}</Link>
          </>}
        </div>
      </div>
    );
  }

  const accept = async () => {
    setBusy(true);
    try {
      await choose(option.id);
      toast.success(t('orderPages.priceAccepted'));
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t('orderPages.saveFailed'));
      setBusy(false);
    }
  };
  const each = option.totalUnits > 0 ? option.priceCents / option.totalUnits : null;
  const accepted = choice?.option === option.id;

  return (
    <div className="cx fm fm-page">
      <div className="fm-wrap fm-narrow">
        <BackButton to={`/orders/${order.id}`}>{t('orderPages.backToOrder')}</BackButton>
        <header>
          <h1 className="cx-title">{t('orderPages.acceptPrice')}</h1>
          <p className="cx-sub">{order.productName}</p>
        </header>
        <div className="co-card">
          <dl className="od-facts">
            <div><dt>{option.label}</dt><dd>{unitText(option.description)}</dd></div>
            {each != null && <div><dt>{t('orderPages.perUnit')}</dt><dd>{formatEuro(Math.round(each))}</dd></div>}
            <div className="co-total"><dt>{t('orderPages.total')}</dt><dd>{formatEuro(option.priceCents)}</dd></div>
          </dl>
          <p className="od-valid"><Clock size={13} aria-hidden="true" />{priceValidityDisclaimer(order.pricedAt)}</p>
          <button type="button" className="cx-btn cx-btn-dark co-pay" disabled={busy || accepted} onClick={() => void accept()}>{accepted ? t('orderPages.accepted') : busy ? t('common.saving') : t('orderPages.acceptAmount', { amount: formatEuro(option.priceCents) })}</button>
          <p className="co-note"><ShieldCheck size={13} aria-hidden="true" /> {t('orderPages.nothingCharged')}</p>
        </div>
      </div>
    </div>
  );
}

export default OrderCheckout;
