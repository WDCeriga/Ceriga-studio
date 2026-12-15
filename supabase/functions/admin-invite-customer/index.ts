// Superadmin Users → Create account.
// Creates the customer's Auth account (no password), stores their onboarding details and emails a link to
// /account-setup where they create a password, then sign in. Sending again to an account that has not set a
// password yet renews the link. Email goes through Resend (RESEND_API_KEY, CERIGA_INVITE_FROM, CERIGA_APP_URL).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { handleCors, requireSuperadmin, errorResponse, jsonResponse } from '../_shared/superadminAuth.ts';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);
  try {
    const auth = await requireSuperadmin(req);
    if (auth instanceof Response) return auth;

    const body = await req.json().catch(() => ({}));
    const email = text(body.email, 254).toLowerCase();
    const name = text(body.name, 120), brand = text(body.brand, 120), country = text(body.country, 80);
    if (!EMAIL.test(email)) return errorResponse('Enter a valid email address');
    if (!name) return errorResponse('Enter a full name');

    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const mailKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('CERIGA_INVITE_FROM'), appUrl = Deno.env.get('CERIGA_APP_URL');
    if (!url || !key) return errorResponse('Account creation is not configured', 503);
    if (!mailKey || !from || !appUrl || new URL(appUrl).protocol !== 'https:') {
      return errorResponse('Invitation email is unavailable. Check the email delivery settings.', 503);
    }
    const server = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

    // Existing account? Only a customer who has not created a password yet can be invited again.
    const pattern = email.replace(/[\\%_]/g, c => '\\' + c);
    const { data: existing, error: lookupError } = await server.from('profiles').select('id, role').ilike('email', pattern).maybeSingle();
    if (lookupError) throw lookupError;
    let resend = false;
    if (existing) {
      if (existing.role !== 'brand') return errorResponse('This email belongs to a manufacturer or team account.', 409);
      const { data: account, error } = await server.auth.admin.getUserById(existing.id);
      if (error || !account.user) throw error ?? new Error('Account lookup failed');
      if (account.user.email_confirmed_at || account.user.last_sign_in_at) {
        return errorResponse('An account with this email already exists. Ask them to sign in or reset their password.', 409);
      }
      resend = true;
    }

    // invite creates the user (or renews an unconfirmed one); recovery is the fallback for an unconfirmed account
    // that Auth will not re-invite. Both confirm the email when the link is used.
    let type: 'invite' | 'recovery' = 'invite';
    let link = await server.auth.admin.generateLink({ type, email, options: { data: { full_name: name } } });
    if (link.error && resend) { type = 'recovery'; link = await server.auth.admin.generateLink({ type, email }); }
    if (link.error || !link.data.user || !link.data.properties?.hashed_token) {
      return errorResponse(link.error?.message || 'The account could not be created', 409);
    }
    const userId = link.data.user.id;

    // Save onboarding details as the super admin (records who invited them in the activity log).
    const saved = await auth.supabase.rpc('admin_customer_invited', {
      p_user: userId, p_name: name, p_brand: brand || null, p_country: country || null, p_resend: resend,
    });
    if (saved.error) return errorResponse('The account was created, but its details were not saved: ' + saved.error.message, 500);

    const setupLink = new URL(appUrl).origin + '/account-setup#token=' + encodeURIComponent(link.data.properties.hashed_token) + '&type=' + type;
    const signIn = new URL(appUrl).origin + '/login';
    const message = {
      subject: 'Your Ceriga account is ready',
      text: [
        `Hi ${name},`,
        `An account has been created for you on Ceriga${brand ? ' for ' + brand : ''}. Open this link to create your password:`,
        setupLink,
        `After that, sign in any time at ${signIn} with ${email}.`,
        'This link works once and expires after 24 hours. If it has expired, ask the Ceriga team to send a new one. If you did not expect this email, you can ignore it.',
      ].join('\n\n'),
    };
    let sent = false, reason = '';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], ...message }),
        signal: AbortSignal.timeout(10000),
      });
      sent = response.ok;
      if (!sent) {
        const details = await response.json().catch(() => null) as { message?: string } | null;
        reason = details?.message || 'Email provider error ' + response.status;
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : 'Email provider unreachable';
    }
    if (!sent) {
      console.error('admin-invite-customer: email not sent', reason);
      return jsonResponse({ userId, resend, delivery: 'failed', reason,
        error: 'The account was created, but the email could not be sent (' + reason + '). Fix this, then create the account again with the same email to resend the link.' }, 502);
    }
    return jsonResponse({ userId, resend, delivery: 'sent' });
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : 'Account creation failed', 500);
  }
});
