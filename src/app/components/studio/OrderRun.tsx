import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
import type { UserOrder } from '../../data/userOrders';
import { useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { orderStatus } from './OrderArt';
import '../materials/stock-shelf.css';
import './order-run.css';

const PLAIN_CLOTH = '#cfcbc3';
const cloth = (colour?: string) => ({ '--cloth': colour || PLAIN_CLOTH }) as CSSProperties;

/** Progress as a roll of the order's own cloth: it unrolls and gets thinner with each step, and ends as a parcel. */
export function ClothRun({ progress, colour, done, steps = 4 }: { progress: number; colour?: string; done?: boolean; steps?: number }) {
  const p = done ? 1 : Math.max(0, Math.min(1, progress));
  return (
    <span className="orun" aria-hidden="true" style={{ ...cloth(colour), '--p': p, '--steps': steps } as CSSProperties}>
      <i className="orun-cloth" />
      {done
        ? <svg className="orun-box" viewBox="0 0 28 26"><path d="M2 7.5 14 2l12 5.5v11L14 24 2 18.5z" fill="#e2bd88" /><path d="M14 13 26 7.5v11L14 24z" fill="#c99c60" /><path d="M2 7.5 14 2l12 5.5L14 13z" fill="#f0d3a6" /><path d="m7.6 4.9 12 5.5v4.4l2.9-1.3V9.1l-12-5.5z" fill="var(--cloth)" /></svg>
        : <i className="orun-roll" />}
    </span>
  );
}

const STEPS: TranslationKey[] = ['ordersPage.stepConfirmed', 'ordersPage.stepInProduction', 'ordersPage.stepQc', 'ordersPage.stepShipping'];
/** Where a made order stands: the step's name over its cloth. QC has no status of its own, so it counts as passed once the order ships. */
export function OrderRun({ order: o }: { order: UserOrder }) {
  const { t } = useCerigaTranslation();
  const delivered = o.status === 'completed' || o.status === 'ready';
  const now = delivered ? 4 : o.status === 'shipping' ? 3 : ['paid', 'processing'].includes(o.status) ? 1 : -1;
  const status = orderStatus(o), name = delivered ? t('ordersPage.stepDelivered') : now >= 0 ? t(STEPS[now]) : o.status === 'submitted' ? t('ordersPage.awaitingQuote') : status.label;
  return (
    <div className="orun-cell" role="img" aria-label={delivered ? t('ordersPage.deliveredAll') : now >= 0 ? t('ordersPage.stepOf4', { n: now + 1, step: name }) : name}>
      <span className="orun-now">{delivered ? <Check size={13} strokeWidth={2.6} aria-hidden="true" /> : now < 0 && <i data-tone={o.status === 'submitted' ? 'amber' : status.tone} />}<b>{name}</b>{!delivered && now >= 0 && <small>{now + 1}/{STEPS.length}</small>}</span>
      <ClothRun progress={now < 0 ? 0 : (now + .5) / STEPS.length} colour={o.specifications?.color} done={delivered} />
    </div>
  );
}

/** The order's fabric on its roll, thicker for heavier cloth. */
export function FabricRoll({ colour, gsm }: { colour?: string; gsm?: number }) {
  const weight = Math.max(0, Math.min(1, ((gsm || 260) - 120) / 380));
  return <div className="orun-shelf" aria-hidden="true"><div className="mx-roll" style={{ ...cloth(colour), '--size': `${Math.round(48 + weight * 36)}px` } as CSSProperties} /></div>;
}

/** Units per size as piles of folded garments, in the ordered colour. */
export function SizePiles({ sizes, colour }: { sizes: { name: string; count: number }[]; colour?: string }) {
  const top = Math.max(1, ...sizes.map((size) => size.count));
  return (
    <ul className="opile" style={cloth(colour)}>
      {sizes.map(({ name, count }) => (
        <li key={name} data-none={!count || undefined}>
          <b>{count.toLocaleString()}</b>
          <span aria-hidden="true">{Array.from({ length: count ? Math.max(1, Math.min(count, Math.round((count / top) * 7))) : 0 }, (_, i) => <i key={i} />)}</span>
          <small>{name}</small>
        </li>
      ))}
    </ul>
  );
}
