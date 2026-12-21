import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { calendarEntries, toIcs } from '../_shared/schedulePlanner.ts';

/**
 * Read-only calendar feed for Google and Outlook. Calendar apps cannot sign in, so the long secret in the address is the key;
 * the factory can replace it at any time (Settings → Capacity & lines → Calendar sync).
 */
Deno.serve(async (req: Request) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const token = new URL(req.url).searchParams.get('key') ?? '', gone = () => new Response('This calendar link is no longer active.', { status: 404 });
  if (!/^[0-9a-f]{64}$/.test(token)) return gone();
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('The calendar is not configured.', { status: 503 });
  const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).rpc('factory_calendar_feed', { p_token: token });
  if (error) return new Response('The calendar could not be loaded. Try again later.', { status: 502 });
  if (!data) return gone();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  return new Response(toIcs(data.name + ' · Ceriga', calendarEntries(data), stamp), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'Content-Disposition': 'inline; filename="ceriga-schedule.ics"' },
  });
});
