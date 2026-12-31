import { translateInterface, translateInterfaceLabel, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';
import { formatMoney } from '../../../lib/currency';
import type { PaymentCurrency } from '../../../lib/orderPaymentRecords';
import { usePriceChoice } from '../../../lib/priceChoice';
import { Card } from '../../manufacturer/order/parts';
import { shortDate, useBoardText } from '../../orders/board/parts';

const text = (key: string, values?: Record<string, unknown>) => translateInterface(('priceChoice.' + key) as TranslationKey, values);

/** What the customer accepted, so Ceriga knows which payment to ask for. */
export function AcceptedPrice({ orderId, waiting }: { orderId: string; waiting: boolean }) {
  useCerigaTranslation(); useBoardText();
  const { choice } = usePriceChoice(orderId, waiting);
  if (!choice) return null;
  return <Card title={text('title', { option: translateInterfaceLabel(choice.label || choice.option) })}
    text={text('text', { amount: formatMoney(choice.cents, choice.currency as PaymentCurrency), date: shortDate(choice.at) })} />;
}
