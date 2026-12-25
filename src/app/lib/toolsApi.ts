import { explainAiLimit, isAiLimitMessage } from './aiLimits';
import type {AiCustomerRequest} from './aiCustomerRequests';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * The photo tools (garment import, custom part upload) run Python. While developing, the Vite dev server answers
 * /api/...; on the live site VITE_TOOLS_URL points at the Ceriga tools server (server/tools), which needs the
 * signed-in session.
 */
const base = ((import.meta.env.VITE_TOOLS_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

export async function toolsFetch(path: string, init: RequestInit & {customerRequest?:AiCustomerRequest} = {}): Promise<Response> {
  if (!base) {
    // The live site has no Python: without the tools server these tools cannot run.
    if (import.meta.env.PROD) throw new Error('Photo tools are not switched on for this site yet.');

  }
  const {customerRequest,...requestInit}=init;
  const headers = new Headers(init.headers);
  let response: Response;
  if(customerRequest)headers.set('X-Ceriga-Customer-Request-Id',customerRequest.id);
  if (!headers.has("X-Ceriga-Request-Id")) headers.set("X-Ceriga-Request-Id", crypto.randomUUID());
  if (isSupabaseConfigured) {
    const { data } = await getSupabase().auth.getSession();
    if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  }
  try { response = await fetch(base + path, { ...requestInit, headers }); }
  catch (error) {
    // Online but no answer: the tools server is down or refused this site (a refusal reaches the page as a failed
    // fetch). Say that, not "check your internet".
    if ((error as Error)?.name !== 'AbortError' && (typeof navigator === 'undefined' || navigator.onLine)) throw new Error('Ceriga’s photo tools didn’t answer. Try again in a minute; if it keeps happening, let us know.');
    throw error;
  }
  // An AI limit is not a problem with the picture or the tool: say which limit it is, wherever the request came from.
  if (response.status === 429 || response.status === 402) {
    const said = await response.clone().json().then(body => String(body?.error?.message ?? body?.error ?? body?.message ?? ''), () => '');
    if (isAiLimitMessage(said)) throw new Error(explainAiLimit(said));
  }
  return response;
}
