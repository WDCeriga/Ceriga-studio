import { getSupabase } from './supabaseClient';
import { invalidateSuperadminReads } from './superadminDb';

/** Superadmin payment record for one order (supabase/migrations/202612170002_statistics_figma_data.sql). */
export type PaymentCurrency = 'EUR' | 'USD' | 'GBP';
export type PaymentAdjustment = { id: string; kind: 'refund' | 'chargeback'; cents: number; currency: PaymentCurrency; occurredOn: string; reason: string | null; createdAt: string };
export type OrderPaymentRecord = {
  orderId: string; balanceDueOn: string | null; priceCents: number | null; priceCurrency: PaymentCurrency | null;
  paidCents: number; paidCurrency: PaymentCurrency | null;
  /** A method is only stored for money received outside the website. */
  payments: { cents: number; currency: PaymentCurrency; paidAt: string; method?: string | null; reference?: string | null }[];
  adjustments: PaymentAdjustment[];
};

async function rpc(name: string, args: Record<string, unknown>, writes = false): Promise<OrderPaymentRecord> {
  try {
    const { data, error } = await getSupabase().rpc(name, args);
    if (error) throw error;
    return data as OrderPaymentRecord;
  } finally { if (writes) invalidateSuperadminReads(); }
}

export const loadOrderPayments = (orderId: string) => rpc('admin_order_payments', { p_order: orderId });
export const setBalanceDue = (orderId: string, due: string | null) => rpc('admin_set_order_balance_due', { p_order: orderId, p_due: due }, true);
export const recordAdjustment = (orderId: string, input: { kind: 'refund' | 'chargeback'; cents: number; currency: PaymentCurrency; occurredOn: string; reason: string }) =>
  rpc('admin_record_payment_adjustment', { p_order: orderId, p_kind: input.kind, p_amount_cents: input.cents, p_currency: input.currency, p_occurred_on: input.occurredOn, p_reason: input.reason }, true);
export const deleteAdjustment = (id: string) => rpc('admin_delete_payment_adjustment', { p_id: id }, true);
