/** Rules behind the superadmin's order page: its tabs, the older deep links that open them, and the facts shown when the orders list is missing. */
import type { OrderStatus, SuperAdminOrder } from '../data/superadminMock';
import type { BoardFact, BoardOrder, Stage } from './ordersBoard';
import type { OrderTab } from './orderPage';

export const ADMIN_TABS: OrderTab[] = ['overview', 'quote', 'production', 'qc', 'shipping', 'messages', 'files'];
const STAGE_TAB: Partial<Record<Stage, OrderTab>> = { approval: 'production', sample: 'production', bulk: 'production', qc: 'qc', shipping: 'shipping', delivered: 'shipping' };
/** The tab where work on a paid order happens now. */
export const workTab = (order: Pick<BoardOrder, 'group'>): OrderTab => STAGE_TAB[order.group] ?? 'overview';

/** Sections of the earlier one-page layout. Notifications, emails and saved links still use them. */
const SECTION_TAB: Record<string, OrderTab> = {
  'quotation-review': 'quote', 'order-specifications': 'overview', 'customer-communication': 'messages', 'internal-amendment': 'messages',
  'shipping-preparation': 'shipping', 'internal-completion': 'shipping', delivery: 'shipping', 'quality-control': 'qc',
};
export function adminTab(asked: string | null, hash: string, order: Pick<BoardOrder, 'group'>): OrderTab {
  if (asked && ADMIN_TABS.includes(asked as OrderTab)) return asked as OrderTab;
  const section = hash.replace(/^#/, '');
  return section === 'current-work' ? workTab(order) : SECTION_TAB[section] ?? 'overview';
}

const STORED: Record<OrderStatus, string> = {
  draft: 'admin_draft', submitted: 'submitted', assigned: 'submitted', pending_review: 'submitted', priced: 'submitted',
  sent_to_brand: 'priced', paid: 'paid', in_production: 'processing', shipped: 'shipping', completed: 'completed',
};
/** Used when the orders list cannot supply the order: the header still names its stage and who acts next. */
export function factFromAdminOrder(order: SuperAdminOrder): BoardFact {
  const released = Boolean(order.productionReleasedAt);
  return {
    id: order.id, kind: order.kind === 'techpack' ? 'tech-pack' : 'production', title: order.productName, garment: order.garmentType ?? null,
    colour: typeof order.specifications?.colorName === 'string' ? order.specifications.colorName : null, units: null, run: order.selectedOptionId === 'sample' ? 'sample' : 'options',
    status: STORED[order.status], factoryStatus: order.factoryQuoteStatus ?? null, qcStatus: order.qcStatus ?? null, released, stage: null, progressAt: null, delayed: false,
    due: order.status === 'sent_to_brand' ? order.quoteExpiresAt ?? null : released ? null : order.dueQuoteBy ?? null, createdAt: order.createdAt, updatedAt: null, completedAt: null,
    starred: false, viewedAt: null, mine: false, lastAction: null, lastActionAt: null, brand: order.userName, brandId: order.userId, brandEmail: order.userEmail,
    factory: order.manufacturerName ?? null, factoryId: order.manufacturerId ?? null, paymentVerified: Boolean(order.paymentVerifiedAt), quotesAsked: 0, quotesIn: order.quoteTiers?.length ?? 0,
  };
}
