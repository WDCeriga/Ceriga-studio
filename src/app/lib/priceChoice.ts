import { useCallback, useEffect, useState } from 'react';
import { photoStep } from './privatePhotos';

/** The price a customer accepted (supabase/migrations/202612310001_order_price_choice.sql). Null until then, and again after a new quote. */
export type PriceChoice = { option: string; label: string | null; cents: number; currency: string; at: string };

export const loadPriceChoice = (orderId: string) => photoStep<PriceChoice>('order_price_choice', { p_order: orderId });

export function usePriceChoice(orderId: string | undefined, waiting: boolean) {
  const [choice, setChoice] = useState<PriceChoice | null>(null);
  useEffect(() => {
    let off = false;
    const read = () => { if (orderId && waiting) void loadPriceChoice(orderId).then(found => { if (!off) setChoice(found); }).catch(() => undefined); };
    setChoice(null); read(); window.addEventListener('focus', read);
    return () => { off = true; window.removeEventListener('focus', read); };
  }, [orderId, waiting]);
  const choose = useCallback(async (option: string) => {
    const next = await photoStep<PriceChoice>('customer_choose_price', { p_order: orderId, p_option: option });
    if (!next) throw new Error('That could not be saved. Try again.');
    setChoice(next);
  }, [orderId]);
  return { choice, choose };
}
