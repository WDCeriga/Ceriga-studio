import { FileText, Package } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { UserOrder } from '../../data/userOrders';
import { ProjectThumb } from './ProjectThumb';
import { GarmentFlatIcon } from './GarmentFlatIcon';
import hoodie from '../../assets/home/hoodie-ink-sm.webp';
import sweat from '../../assets/home/hoodie-sand-sm.webp';
import tee from '../../assets/home/tee-ink-sm.webp';
import jogger from '../../assets/home/jogger-ink-sm.webp';
import tank from '../../assets/home/tank-ink.webp';
import { orderPicturePath, useOrderPicture } from '../../lib/orderPicture';
import './order-art.css';

type Project = Parameters<typeof ProjectThumb>[0]['project'];

function photoFor(type: string) {
  const key = type.toLowerCase();
  if (/hood/.test(key)) return hoodie;
  if (/sweat|crew|jumper/.test(key)) return sweat;
  if (/tank|vest|singlet/.test(key)) return tank;
  if (/trouser|jogger|pant|short/.test(key)) return jogger;
  if (/tee|t-?shirt|shirt/.test(key)) return tee;
  return null;
}

/**
 * The picture for an order, as true to the garment as we can make it:
 * the drawing saved with the order, then the saved project, otherwise a flat drawn in the ordered colour, otherwise a photo of that garment type.
 * Tech packs show as a document.
 */
export function OrderArt({ order, project, size = 'md' }: { order: UserOrder; project?: Project; size?: 'sm' | 'md' | 'lg' }) {
  const picture = useOrderPicture(order.kind === 'tech-pack' ? undefined : orderPicturePath(order));
  if (order.kind === 'tech-pack') {
    return <span className="oa" data-size={size} data-kind="doc" aria-hidden="true"><FileText strokeWidth={1.6} /></span>;
  }
  if (picture === 'loading') return <span className="oa" data-size={size} data-kind="wait" aria-hidden="true" />;
  if (picture) return <span className="oa" data-size={size} data-kind="order" aria-hidden="true"><img src={picture} alt="" /></span>;
  if (project && project.product_id !== 'labels' && project.flow_type !== 'packaging') {
    return <span className="oa" data-size={size} data-kind="project" aria-hidden="true"><ProjectThumb project={project} /></span>;
  }
  const photo = photoFor(order.garmentType), colour = order.specifications?.color;
  // A beanie or a bag must not show up as a T-shirt: a plain parcel stands in when we have no picture of that garment.
  if (!photo) return <span className="oa" data-size={size} data-kind="doc" aria-hidden="true"><Package strokeWidth={1.6} /></span>;
  if (colour) {
    return <span className="oa" data-size={size} data-kind="flat" aria-hidden="true" style={{ '--flat-fill': colour } as CSSProperties}><GarmentFlatIcon type={order.garmentType} /></span>;
  }
  return (
    <span className="oa" data-size={size} data-kind="photo" aria-hidden="true">
      <img src={photo} alt="" loading="lazy" />
    </span>
  );
}

const TINT: [RegExp, number][] = [[/hood/i, 1], [/sweat|crew|jumper/i, 3], [/tank|vest/i, 5], [/trouser|jogger|pant|short/i, 4], [/tee|t-?shirt|shirt/i, 2]];
/** The tile behind an order's picture: a colour for the garment type, like the Home tiles. */
export function orderTint(o: UserOrder) {
  return `var(--hue-tile-${o.kind === 'tech-pack' ? 4 : TINT.find(([re]) => re.test(o.garmentType))?.[1] ?? 3})`;
}

export type StatusTone = 'red' | 'amber' | 'blue' | 'green' | 'violet' | 'grey';
/** What an order's state means to the customer, with one colour per meaning (shared by Orders and Inbox). */
export function orderStatus(order: UserOrder): { label: string; tone: StatusTone } {
  switch (order.status) {
    case 'submitted': return { label: order.kind === 'tech-pack' ? 'In review' : 'Preparing your quote', tone: 'blue' };
    case 'priced': return { label: 'Quote ready', tone: 'amber' };
    case 'awaiting_payment': return { label: 'Payment due', tone: 'red' };
    case 'paid': case 'processing': return order.kind === 'tech-pack' ? { label: 'Being prepared', tone: 'blue' } : { label: 'In production', tone: 'green' };
    case 'shipping': return { label: 'On its way', tone: 'violet' };
    case 'ready': return { label: order.kind === 'tech-pack' ? 'Ready to download' : 'Ready', tone: 'green' };
    case 'completed': return { label: 'Delivered', tone: 'grey' };
    default: return { label: order.statusLabel, tone: 'grey' };
  }
}

export function StatusBadge({ order }: { order: UserOrder }) {
  const s = orderStatus(order);
  return <span className="ost" data-tone={s.tone}><i aria-hidden="true" />{s.label}</span>;
}
