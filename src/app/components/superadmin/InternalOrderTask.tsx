import { Link } from 'react-router';
import { useCerigaTranslation } from '../../i18n/i18n';
import type { SuperAdminOrder } from '../../data/superadminMock';
import { workTab } from '../../lib/adminOrderPage';
import type { BoardOrder } from '../../lib/ordersBoard';
import { assignHref } from '../../lib/ordersLinks';
import { useOrderText } from '../manufacturer/order/parts';
import { joined, shortDate, useBoardText } from '../orders/board/parts';

/** Internal-only guidance: this component never changes workflow state. */
export function InternalOrderTask({ order, stage, shippingReady, onOpen }: { order: SuperAdminOrder; stage: BoardOrder; shippingReady: boolean; onOpen: (view: 'edit' | 'payment') => void }) {
  const { t, label } = useCerigaTranslation();
  const o = useOrderText(), b = useBoardText();
  const active = ['paid', 'in_production', 'shipped', 'completed'].includes(order.status), draft = order.status === 'draft';
  const assignment = !order.manufacturerId || ['rejected', 'declined', 'expired'].includes(order.factoryQuoteStatus ?? '');
  const review = ['pending_review', 'priced'].includes(order.status) || Boolean(order.quoteTiers?.length && order.status === 'assigned');
  const waiting = !active && !draft && !assignment && !order.quoteTiers?.length;
  const overdue = waiting && !!order.dueQuoteBy && new Date(order.dueQuoteBy.length === 10 ? order.dueQuoteBy + 'T23:59:59' : order.dueQuoteBy).getTime() < Date.now();
  const title = draft ? t('adminOrders.draftHelp') : overdue ? t('adminOrders.quoteOverdue', { date: shortDate(order.dueQuoteBy) }) : b('where_' + stage.where);
  const detail = active ? t('workflow.releaseBasis') + ': ' + (order.paymentVerifiedAt ? label('Payment confirmed') : order.productionReleasedAt && order.manufacturerSubmittedAt ? t('workflow.unpaidRelease') : label('Awaiting production release'))
    : review ? t(!order.quoteTiers?.length ? 'workflow.missingQuote' : !shippingReady ? 'workflow.missingShipping' : 'workflow.readyReview')
      : waiting && !overdue && order.dueQuoteBy ? label('Quote due') + ' ' + shortDate(order.dueQuoteBy) : '';
  const closed = order.status === 'completed' && order.completionMethod ? t(order.completionMethod === 'admin_delivery' ? 'workflow.confirmedDelivery' : 'workflow.automaticClosure') : '';
  const tab = workTab(stage), does = !['view', 'chaseUpdate', 'chaseQuote'].includes(stage.action);
  const [to, action] = active ? ['?tab=' + tab, does ? b('action_' + stage.action) : o('tab_' + tab)]
    : (assignment || overdue) && !draft && order.status !== 'sent_to_brand' ? [assignHref(order.id), overdue ? t('adminOrderDetail.reassign') : b('action_' + (order.manufacturerId ? 'reassign' : 'assignFactory'))]
      : review || stage.action === 'renewQuote' ? ['?tab=quote', b('action_' + (review ? 'reviewQuote' : 'renewQuote'))] : ['', ''];
  // Payment and draft details live in dialogs rather than on a tab.
  const dialog = draft ? 'edit' as const : active && stage.group === 'approval' ? 'payment' as const : null;
  return <section className="op-card op-checkin op-next" aria-label={t('workflow.nextTask')}><header><div><h2>{t('workflow.nextTask')}</h2><p>{joined(title, detail, closed)}</p></div>
    {dialog ? <button type="button" className="ob-button ob-dark" onClick={() => onOpen(dialog)}>{b('action_' + (draft ? 'finishDraft' : 'checkPayment'))}</button> : action && <Link className="ob-button ob-dark" to={to}>{action}</Link>}</header></section>;
}
