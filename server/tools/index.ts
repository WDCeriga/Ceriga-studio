/**
 * Ceriga tools server: runs the photo tools (garment import, custom collar / sleeve / pocket / hood upload) that need
 * Python, OpenCV and potrace, which neither Vercel nor Supabase functions can run.
 *
 * It mounts the same handlers the Vite dev server uses (scripts/collar/*-plugin.ts), so local and live behave alike.
 * Every request must come from an allowed site and carry a signed-in Supabase session.
 *
 * Environment:
 *   PORT                    default 8080
 *   SUPABASE_URL            e.g. https://yzpahvwywvalegsztnif.supabase.co
 *   SUPABASE_ANON_KEY       the public anon key (used only to check sessions)
 *   OPENAI_API_KEY          used by the custom part tracing
 *   TOOLS_ALLOWED_ORIGINS   comma list, '*' allowed inside a host: https://ceriga.com,https://*.vercel.app
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { garmentFromPhotoPlugin } from '../../scripts/collar/garment-vite-plugin';
import { customAssetPlugin } from '../../scripts/collar/custom-asset-plugin';

type Handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => unknown;

// The project folder: scripts/collar and src/assets/studio-tshirt live under it.
const root = process.env.TOOLS_ROOT || process.cwd();
const handlers: Handler[] = [];
const host = {
  middlewares: { use: (handler: Handler) => { handlers.push(handler); } },
  config: { root, mode: 'production', logger: { error: (message: string) => console.error(message.trimEnd()) } },
};
for (const plugin of [garmentFromPhotoPlugin(), customAssetPlugin()]) (plugin.configureServer as (server: unknown) => void)(host);

const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const anonKey = process.env.SUPABASE_ANON_KEY || '';
const allowed = (process.env.TOOLS_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean)
  .map(pattern => new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+') + '$', 'i'));
if (!supabaseUrl || !anonKey) console.warn('[tools] SUPABASE_URL and SUPABASE_ANON_KEY are required: every request will be refused.');
if (!allowed.length) console.warn('[tools] TOOLS_ALLOWED_ORIGINS is empty: browsers on other sites cannot call this server.');

// A session is checked with Supabase once a minute at most.
const sessions = new Map<string, { ok: boolean; until: number }>();
async function signedIn(authorization: string | undefined): Promise<boolean> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !supabaseUrl || !anonKey || token === anonKey) return false;
  const cached = sessions.get(token);
  if (cached && cached.until > Date.now()) return cached.ok;
  const ok = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) })
    .then(response => response.ok).catch(() => false);
  if (sessions.size > 5000) sessions.clear();
  sessions.set(token, { ok, until: Date.now() + 60_000 });
  return ok;
}

function refuse(res: ServerResponse, status: number, error: string) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ type: 'error', ok: false, error }));
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin) {
    if (!allowed.some(pattern => pattern.test(origin))) return refuse(res, 403, 'This site may not use the Ceriga tools.');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-ceriga-request-id, x-ceriga-customer-request-id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  const route = req.url?.split('?')[0];
  if (route === '/health') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ok:true,spendingProtectionConfigured:Boolean(supabaseUrl&&anonKey&&process.env.SUPABASE_SERVICE_ROLE_KEY)})); }
  if (!(await signedIn(req.headers.authorization))) return refuse(res, 401, 'Sign in to use this tool.');
  // The handlers only accept same-site requests; the origin was checked above.
  delete req.headers.origin;
  let index = 0;
  const next = () => {
    const handler = handlers[index++];
    if (!handler) return refuse(res, 404, 'Unknown tool.');
    Promise.resolve(handler(req, res, next)).catch(error => { console.error(error); if (!res.headersSent) refuse(res, 500, 'The tool failed.'); else res.end(); });
  };
  next();
});
// Garment processing can take up to 15 minutes.
server.requestTimeout = 0;
server.headersTimeout = 60_000;
server.listen(Number(process.env.PORT) || 8080, () => console.log(`[tools] listening on ${Number(process.env.PORT) || 8080}`));
