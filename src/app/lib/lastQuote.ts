import { photoStep } from './privatePhotos';

type LastTier = { id: string; kind: 'sample' | 'bulk'; units: number; unitPriceCents: number | null; currency: string | null; leadTimeDays: number | null; method: string | null; shippingCents: number | null; shippingCurrency: string | null };
export type LastQuote = { orderId: string; at: string | null; made: string | null; tiers: LastTier[] };

/** What this factory quoted for the run a reorder repeats. Null when it is not a repeat. */
export const fetchLastQuote = (orderId: string) => photoStep<LastQuote>('factory_last_quote', { p_order: orderId });

/** The earlier option that fits this one best: same kind, the one that was made first, then the closest quantity. */
export function lastTierFor(last: LastQuote, kind: 'sample' | 'bulk', units: number) {
  const same = last.tiers.filter(tier => tier.kind === kind && tier.unitPriceCents);
  return same.sort((a, b) => Math.abs(a.units - units) - Math.abs(b.units - units) || Number(b.id === last.made) - Number(a.id === last.made))[0];
}
/** Shipping depends on the size of the parcel, so its price is only repeated for about the same quantity. */
export const sameParcel = (before: number, now: number) => before > 0 && Math.abs(now - before) / before <= 0.1;
