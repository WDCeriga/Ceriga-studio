/** Calendar-day arithmetic, independent of DST and display locale. */
export function quoteValidityDate(today?: string, days = 30): string {
 const base = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toLocaleDateString('en-CA');
 const date = new Date(base + 'T12:00:00Z');
 date.setUTCDate(date.getUTCDate() + days);
 return date.toISOString().slice(0, 10);
}
