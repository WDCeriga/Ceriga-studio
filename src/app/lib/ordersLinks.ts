/** Superadmin links into the Orders page, and where the pages it replaced now lead. */
const ORDERS = '/superadmin/orders';
export const orderWorkHref = (id: string) => `${ORDERS}/${encodeURIComponent(id)}#current-work`;
export const assignHref = (id: string) => `${ORDERS}?assign=${encodeURIComponent(id)}`;
export const ORDERS_TO_ASSIGN = ORDERS + '?view=quotes&factory=none';
export const QUOTES_TO_REVIEW = ORDERS + '?view=quotes&show=quick';
export const QUALITY_ORDERS = ORDERS + '?view=quality';
export const FORWARDERS = ORDERS + '?view=shipping&partners=forwarders';

/**
 * Production review, Quality control, Production calendar and Shipping were separate pages. Saved links and the links
 * inside stored notifications still point at them, so these addresses must keep working.
 */
export function replacedPageHref(pathname: string, search = '', hash = '', startOrderId?: string): string {
  const params = new URLSearchParams(search), path = pathname.replace(/\/+$/, '');
  const order = params.get('order') || startOrderId;
  const report = /^\/superadmin\/(?:quality-control|assignment\/quality)\/([^/]+)$/.exec(path)?.[1];
  if (report) return orderWorkHref(decodeURIComponent(report));
  if (path === '/superadmin/quality-control' || params.get('view') === 'quality') return QUALITY_ORDERS;
  if (path === '/superadmin/time-off') {
    const factory = params.get('manufacturer');
    return factory ? `${ORDERS}?view=everything&factory=${encodeURIComponent(factory)}` : ORDERS + '?view=production';
  }
  if (path === '/superadmin/shipping-onboard') return hash === '#forwarders' ? FORWARDERS : ORDERS + '?view=shipping';
  if (path === ORDERS + '/review' || params.get('view') === 'pricing') return order ? `${ORDERS}/${encodeURIComponent(order)}#quotation-review` : QUOTES_TO_REVIEW;
  return order ? assignHref(order) : ORDERS_TO_ASSIGN;
}
