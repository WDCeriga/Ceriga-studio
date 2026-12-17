import type { UserOrder } from '../data/userOrders';
import { sumBreakdown } from '../data/orderQuantities';
import type { ProjectListItem } from './projectsDb';

/** Every garment moves along the same line, from the first sketch to the box at the door. */
export const LINE_STAGES = ['Designing', 'Review', 'Quote', 'Production', 'Shipping', 'Delivered'] as const;
export type LineStage = (typeof LINE_STAGES)[number];

/** Where a made-for-you order sits on the line. Tech pack purchases are not on it. */
export function orderStage(order: UserOrder): LineStage | null {
  if (order.kind === 'tech-pack') return null;
  switch (order.status) {
    case 'submitted': return 'Review';
    case 'priced': case 'awaiting_payment': return 'Quote';
    case 'paid': case 'processing': return 'Production';
    case 'shipping': return 'Shipping';
    case 'completed': case 'ready': return 'Delivered';
    default: return null;
  }
}

/** Filled segments of the six-step bar for an order. */
export function stageIndex(order: UserOrder) {
  const stage = orderStage(order);
  return stage ? LINE_STAGES.indexOf(stage) : -1;
}

export type NextStep = { label: string; action: string; href: string; tone: 'red' | 'amber' | 'blue' };

/** What the customer has to do next on an order, if anything. */
export function orderNextStep(order: UserOrder): NextStep | null {
  if (order.status === 'priced') return { label: 'Quote ready', action: 'Choose a price', href: `/orders/${order.id}`, tone: 'red' };
  if (order.status === 'awaiting_payment') return { label: 'Payment due', action: 'Pay', href: `/orders/${order.id}`, tone: 'amber' };
  if (order.kind === 'tech-pack' && order.status === 'ready') return { label: 'Tech pack ready', action: 'Download', href: `/orders/${order.id}`, tone: 'blue' };
  return null;
}

export function ordersNeedingYou(orders: UserOrder[]) {
  return orders.filter((order) => order.status === 'priced' || order.status === 'awaiting_payment');
}

export type ProjectSource = 'Tech pack' | 'From design' | 'Builder' | 'Packaging' | 'Labels';

/** Label sets made in Labels Studio are saved as projects with this product id (no garment). */
export const LABELS_PRODUCT_ID = 'labels';

export function projectSource(project: Pick<ProjectListItem, 'flow_type' | 'state'> & { product_id?: string }): ProjectSource {
  if (project.product_id === 'design-techpack') return 'From design';
  if (project.product_id === LABELS_PRODUCT_ID) return 'Labels';
  if (project.flow_type === 'packaging') return 'Packaging';
  if (project.flow_type === 'manufacturer') return 'Tech pack';
  if (project.state && typeof project.state === 'object' && 'importedGarment' in project.state && project.state.importedGarment) return 'From design';
  return 'Builder';
}

export const SOURCE_TAG: Record<ProjectSource, string> = {
  'Tech pack': 'cx-tag-grey',
  'From design': 'cx-tag-blue',
  Builder: 'cx-tag-amber',
  Packaging: 'cx-tag-green',
  Labels: 'cx-tag-grey',
};

export function garmentLabel(garmentType: string): string {
  const map: Record<string, string> = { tshirt: 'T-shirt', hoodie: 'Hoodie', trousers: 'Joggers', sweatshirt: 'Sweatshirt', shorts: 'Shorts', jacket: 'Jacket' };
  return map[garmentType] || garmentType;
}

export function units(order: UserOrder): number | null {
  const plan = order.orderQuantities;
  if (!plan) return null;
  const option = order.priceOptions?.find((o) => o.id === order.selectedPriceOptionId);
  if (option) return option.totalUnits;
  const totals = plan.bulkRuns.map((run) => run.targetTotal || sumBreakdown(run.bySize)).filter((n) => n > 0);
  return totals.length ? Math.max(...totals) : null;
}

export function euro(value: number) {
  return `€${value.toLocaleString('en-IE', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
