import { useCallback, useEffect, useState } from 'react';
import type { PaymentCurrency } from './orderPaymentRecords';
import { getSupabase } from './supabaseClient';
import { invalidateSuperadminReads } from './superadminDb';

/** What Ceriga owes and has paid the factory for one order (supabase/migrations/202612290005_factory_payments.sql). */
export type FactoryPayment = { id: string; cents: number; currency: PaymentCurrency; status: 'pending' | 'received'; expectedOn: string | null; paidOn: string | null; note: string | null };
export type FactoryPaymentSummary = { orderId: string; factoryId: string; factory: string; currency: PaymentCurrency; productionCents: number | null; shippingCents: number | null; payments: FactoryPayment[] };

export function paymentTotals(summary: FactoryPaymentSummary) {
  const sum = (status: FactoryPayment['status']) => summary.payments.filter(row => row.status === status && row.currency === summary.currency).reduce((total, row) => total + row.cents, 0);
  const agreed = summary.productionCents === null ? null : summary.productionCents + (summary.shippingCents ?? 0), paid = sum('received'), planned = sum('pending');
  return { agreed, paid, planned, left: agreed === null ? null : Math.max(0, agreed - paid), unplanned: agreed === null ? null : Math.max(0, agreed - paid - planned) };
}

export function useFactoryPayments(orderId: string, admin: boolean) {
  const [data, setData] = useState<FactoryPaymentSummary | null>(null), [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    const { data: next, error: failed } = await getSupabase().rpc(admin ? 'admin_factory_payments' : 'factory_order_payments', { p_order: orderId });
    if (failed) setError(failed); else { setData(next as FactoryPaymentSummary | null); setError(null); }
  }, [orderId, admin]);
  useEffect(() => { void load(); }, [load]);
  const save = async (input: { id?: string; status: 'pending' | 'received' | 'cancelled'; cents?: number; currency?: PaymentCurrency; on?: string; note?: string }) => {
    const { data: next, error: failed } = await getSupabase().rpc('admin_save_factory_payment', { p_order: orderId, p_id: input.id ?? null, p_status: input.status, p_cents: input.cents ?? null, p_currency: input.currency ?? null, p_on: input.on ?? null, p_note: input.note ?? null });
    if (failed) throw failed;
    invalidateSuperadminReads(); setData(next as FactoryPaymentSummary);
  };
  return { data, error, save };
}
