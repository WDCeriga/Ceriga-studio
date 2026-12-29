import { getSupabase } from './supabaseClient';
import { invalidateSuperadminReads } from './superadminDb';
import type { PaymentCurrency } from './orderPaymentRecords';

/** Superadmin steps that happened outside the website (supabase/migrations/202612250001_order_stage_skips.sql). */
export type SkipStep = 'confirm' | 'payment' | 'release' | 'quality';
export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'card', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type StageOptions = {
  orderId: string; status: string; qcStatus: string | null; released: boolean; steps: SkipStep[]; selected: string | null; quoteExpired: boolean;
  options: { id: string; label: string | null; units: number | null; cents: number; currency: PaymentCurrency }[];
};
export type SkipInput = { option?: string; cents?: number; currency?: PaymentCurrency; method?: PaymentMethod; reference?: string; paidOn?: string; reason?: string };

export async function loadStageOptions(orderId: string): Promise<StageOptions> {
  const { data, error } = await getSupabase().rpc('admin_order_stage_options', { p_order: orderId });
  if (error) throw new Error(error.message);
  return data as StageOptions;
}

export async function skipOrderStage(orderId: string, step: SkipStep, input: SkipInput): Promise<StageOptions> {
  try {
    const { data, error } = await getSupabase().rpc('admin_skip_order_stage', { p_order: orderId, p_step: step, p_data: input });
    if (error) throw new Error(error.message);
    return data as StageOptions;
  } finally { invalidateSuperadminReads(); }
}

/** Why nothing can be skipped, so the dialog can say what to do instead. */
export function nothingToSkip(state: Pick<StageOptions, 'status'>): 'quote' | 'dispatch' | 'delivery' | 'done' {
  if (['completed', 'ready'].includes(state.status)) return 'done';
  if (state.status === 'shipping') return 'delivery';
  return ['paid', 'processing'].includes(state.status) ? 'dispatch' : 'quote';
}
