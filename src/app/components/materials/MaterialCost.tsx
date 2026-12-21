import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabaseClient';
import { m, money } from '../../lib/materials';

/** Beside the order cost form in Statistics: the material cost from the cutting check-in, when every price is known. */
export function MaterialCost({ orderId, onUse }: { orderId: string; onUse?: (value: string) => void }) {
  const [cost, setCost] = useState<{ cents: number; currency: string } | null>(null);
  useEffect(() => {
    let alive = true; setCost(null);
    void getSupabase().rpc('factory_order_material_cost', { p_order: orderId }).then(({ data, error }) => { if (alive && !error && data && typeof data === 'object') setCost({ cents: Number((data as { cents: number }).cents), currency: (data as { currency: string }).currency }); });
    return () => { alive = false; };
  }, [orderId]);
  if (!cost) return null;
  return <p className="fs-note" role="status">{m('loggedMaterialCost', { value: money(cost.cents / 100, cost.currency) })} {onUse && <button type="button" className="fs-link" onClick={() => onUse((cost.cents / 100).toFixed(2))}>{m('useMaterialCost')}</button>}</p>;
}
