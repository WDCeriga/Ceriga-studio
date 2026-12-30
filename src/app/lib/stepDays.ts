/** Where the days go: the time an order spent on each step (supabase/migrations/202612300001_order_step_days.sql). */
export const STEPS = ['price', 'approval', 'preparation', 'cutting_sewing', 'finishing', 'quality', 'collection', 'transit'] as const;
export type Step = typeof STEPS[number];
/** `to` is null while the order is still there. `sure` is false when nobody confirmed the end. */
export type StepSpan = { step: Step; from: string; to: string | null; sure: boolean; usual: number | null };
export type StepUsual = { step: Step; days: number; slow: number; orders: number };
export type StepReport = { bulk: StepUsual[]; sample: StepUsual[]; now: { id: string; title: string; step: Step; since: string }[] };
export const WHO: Record<Step, 'ceriga' | 'customer' | 'factory' | 'courier'> = { price: 'ceriga', approval: 'customer', preparation: 'factory', cutting_sewing: 'factory', finishing: 'factory', quality: 'factory', collection: 'courier', transit: 'courier' };

const DAY = 864e5;
export function readSpans(spans: StepSpan[], now: number) {
  const rows = spans.filter(span => STEPS.includes(span.step)).map(span => {
    const days = Math.max(0, ((span.to ? Date.parse(span.to) : now) - Date.parse(span.from)) / DAY), usual = span.usual == null ? null : Number(span.usual);
    // Two days and a third over the usual time is worth pointing out; less is ordinary variation.
    const over = usual != null && span.sure && days - usual >= 2 && days >= usual * 1.33 ? days - usual : 0;
    return { ...span, days, usual, over, open: !span.to };
  });
  // Days nobody confirmed are not counted.
  const sum = rows.reduce((n, row) => n + (row.sure ? row.days : 0), 0), longest = rows.filter(row => row.sure).reduce<typeof rows[number] | null>((most, row) => !most || row.days > most.days ? row : most, null);
  return { rows, sum, longest: longest && longest.days >= 1 && rows.length > 1 ? longest : null, open: rows.some(row => row.open) };
}
