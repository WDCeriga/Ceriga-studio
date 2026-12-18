import { Navigate, useLocation, useParams } from 'react-router';
import { orderTabHref, type OrderTab } from '../../lib/orderPage';

const TAB: Record<string, OrderTab | undefined> = { quotations: 'quote', production: 'production', quality: 'qc', shipping: 'shipping' };
const STEP: Record<string, OrderTab> = { production: 'production', quality: 'qc', delivery: 'shipping' };
/** The old quotation, fulfilment, production, quality and shipping pages of one order are tabs of its order page now. */
export function OrderPageRedirect() {
  const { id = '' } = useParams();
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search), section = params.get('section');
  return <Navigate replace to={orderTabHref(id, section === 'requests' ? 'messages' : STEP[params.get('step') ?? ''] ?? TAB[pathname.split('/')[2]])} />;
}
/** The old list pages of production, quality and shipping all live in one filtered list. */
export function StageListRedirect() {
  const stage = useLocation().pathname.split('/')[2];
  return <Navigate replace to={'/manufacturer/fulfilment?step=' + (stage === 'shipping' ? 'delivery' : stage)} />;
}
