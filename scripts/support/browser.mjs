// One place that finds Playwright and the running site, so browser checks work from any checkout.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const given = process.env.CERIGA_PLAYWRIGHT_MODULE;
const global = () => { try { return execSync('npm root -g', { encoding: 'utf8' }).trim(); } catch { return ''; } };
function find() {
  if (given) return given.startsWith('file:') ? given : pathToFileURL(given).href;
  const here = ['node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs', 'node_modules/playwright-core/index.mjs'].map(path => resolve(path)).find(existsSync);
  if (here) return pathToFileURL(here).href;
  const root = global(), shared = ['@playwright/cli/node_modules/playwright-core/index.mjs', 'playwright/index.mjs', 'playwright-core/index.mjs'].map(path => resolve(root, path)).find(existsSync);
  if (shared) return pathToFileURL(shared).href;
  throw new Error('Playwright was not found. Set CERIGA_PLAYWRIGHT_MODULE to its index.mjs.');
}
const engines = await import(find());
/** The site under test: start it with the ceriga dev server, or name another with CERIGA_TEST_ORIGIN. */
export const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182';

/**
 * The site opens on its sign-in page. For checks on this computer only, every new page starts with a made-up account
 * that no server knows, and nothing is sent to the real database: its answers are empty.
 */
const local = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(origin);
const text = value => Buffer.from(JSON.stringify(value)).toString('base64url');
async function standIn(context) {
  if (!local) return context;
  const id = '00000000-0000-4000-8000-0000000000aa', now = new Date().toISOString(), expires = Math.floor(Date.now() / 1000) + 86400;
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'offline@example.com', email_confirmed_at: now, app_metadata: {}, user_metadata: { full_name: 'Offline check' }, created_at: now };
  const session = JSON.stringify({ access_token: `${text({ alg: 'HS256', typ: 'JWT' })}.${text({ sub: id, role: 'authenticated', exp: expires, email: user.email })}.offline`, token_type: 'bearer', expires_in: 86400, expires_at: expires, refresh_token: 'offline', user });
  await context.addInitScript(value => {
    // The key holds the project's name, which only the site knows, so any session key it asks for gets the stand-in.
    const read = Storage.prototype.getItem; Storage.prototype.getItem = function (key) { return read.call(this, key) ?? (/^sb-[a-z0-9]+-auth-token$/.test(key) ? value : null); };
    // AI requests go to the check's own answers for /api/assistant, never to the real service.
    const send = window.fetch; window.fetch = (input, init) => { const url = typeof input === 'string' ? input : input.url ?? String(input); if (!/\/functions\/v1\/ceriga-assistant/.test(url) || typeof init?.body !== 'string') return send.call(window, input, init); return send.call(window, `/api/assistant/${JSON.parse(init.body).action}`, init); };
  }, session);
  await context.route('**/api/assistant/**', route => route.fulfill({ status: 403, body: 'Offline check' }));
  const rows = new Map();
  await context.route(/^https:\/\/[a-z0-9]+\.supabase\.co\//, route => {
    const path = new URL(route.request().url()).pathname, one = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
    // Prices are free here, so a request goes straight to the check's own AI answers.
    const priced = /\/rpc\/(quote|accept)_ai_customer_request$/.exec(path), asked = priced ? route.request().postDataJSON() ?? {} : {}, kind = asked.p_kind ?? String(asked.p_id ?? '').replace('offline-', '');
    const price = priced && JSON.stringify({ id: `offline-${kind}`, kind, status: priced[1] === 'quote' ? 'quoted' : 'accepted', credits: 0, enforced: false, expiresAt: new Date(Date.now() + 6e5).toISOString(), available: 1000, views: asked.p_views });
    // What the page saves is remembered until the check ends, so a new design keeps its id.
    const table = /^\/rest\/v1\/(\w+)$/.exec(path)?.[1], method = route.request().method(), wanted = new URL(route.request().url()).searchParams.get('id')?.replace(/^eq\./, ''); let kept;
    if (table && method !== 'OPTIONS') {
      const saved = rows.get(table) ?? rows.set(table, new Map()).get(table), sent = method === 'POST' || method === 'PATCH' ? [route.request().postDataJSON() ?? {}].flat() : [], stamp = new Date().toISOString();
      if (method === 'DELETE') saved.delete(wanted);
      const found = sent.length ? sent.map(row => { const key = row.id ?? wanted ?? crypto.randomUUID(), next = { created_at: stamp, ...saved.get(key), ...row, id: key, updated_at: stamp }; saved.set(key, next); return next; }) : wanted ? [saved.get(wanted)].filter(Boolean) : [];
      kept = JSON.stringify(one ? found[0] ?? null : found);
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: kept || price ? kept || price : path === '/auth/v1/user' ? JSON.stringify(user) : path.startsWith('/rest/v1/') ? 'null' : '{}' });
  });
  return context;
}
/** Any Safari engine already downloaded will do, when the exact one this Playwright asks for is missing. */
function safari(options = {}) {
  const home = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright');
  if (options.executablePath || !home || existsSync(engines.webkit.executablePath()) || !existsSync(home)) return options;
  const found = readdirSync(home).filter(name => name.startsWith('webkit-')).sort().reverse().map(name => join(home, name, 'Playwright.exe')).find(existsSync);
  return found ? { ...options, executablePath: found } : options;
}
const withAccount = engine => ({ ...engine, name: () => engine.name(), launch: async options => {
  const browser = await engine.launch(engine === engines.webkit ? safari(options) : options), context = browser.newContext.bind(browser);
  browser.newContext = async settings => standIn(await context(settings));
  browser.newPage = async settings => { const own = await browser.newContext(settings), page = await own.newPage(); page.once('close', () => { void own.close().catch(() => {}); }); return page; };
  return browser;
} });
export const chromium = withAccount(engines.chromium);
export const webkit = withAccount(engines.webkit);
