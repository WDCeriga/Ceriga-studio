import type { UserOrder } from '../data/userOrders';

/** Navigation only. Release and payment decisions remain in the existing workflows. */
export function manufacturerOrderDestination(order: UserOrder, permissions: string[]) {
  if (order.productionReleasedAt && permissions.includes('view_orders') &&
      ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(order.status)) {
    return { kind: 'fulfilment' as const, href: '/manufacturer/orders/' + order.id };
  }
  if (!order.productionReleasedAt && permissions.includes('quote') &&
      ['submitted', 'awaiting_payment'].includes(order.status) && order.factoryStatus !== 'rejected') {
    return { kind: 'quote' as const, href: '/manufacturer/orders/' + order.id + '?tab=quote' };
  }
  return null;
}
