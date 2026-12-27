// Local browser test: Ceriga AI cuts, closes and reopens real garment openings. All assistant calls are intercepted.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '../support/browser.mjs';

const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182', product = process.argv[2] ?? 'ts-001';
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
await mkdir('node_modules/.cache/ai-eval', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ email: 'openings-test@example.com', name: 'Openings test' })));
  await page.route('**/api/assistant/status', route => route.fulfill({ json: { ai: true } }));
  const results = new Map(), holes = [];
  const add = (surface, rest) => ({ action: 'add', surface, ...rest });
  const steps = [
    [['read', 'get_panelling', () => ({})]],
    [['circle', 'edit_opening', () => add('base', { name: 'Peep hole', shape: 'circle', x: 924, y: 1050, width: 200, height: 200 })]],
    [['pair', 'edit_opening', () => add('base', { shape: 'rounded', x: 750, y: 1300, width: 90, height: 160, mirror: true })],
      ['own', 'edit_opening', () => add('base', { name: 'Slash', points: [{ x: 960, y: 1500 }, { x: 1090, y: 1480 }, { x: 1080, y: 1520 }] })]],
    [['panel', 'edit_opening', () => add('base', { shape: 'diamond', x: 950, y: 860, width: 140, height: 140, open: false })],
      ['off', 'edit_opening', () => add('base', { shape: 'circle', x: 10, y: 10, width: 60, height: 60 })],
      ['middle', 'edit_opening', () => add('base', { shape: 'circle', x: 1000, y: 900, width: 100, height: 60, mirror: true })],
      ['wrong', 'edit_opening', () => ({ action: 'open', panel_id: 'nothing' })]],
    [['close', 'edit_opening', () => ({ action: 'close', panel_id: results.get('circle')?.data?.panels?.[0] })]],
    [['again', 'edit_opening', () => ({ action: 'open', panel_id: results.get('circle')?.data?.panels?.[0] })]],
    [['after', 'get_panelling', () => ({})]],
  ];
  let step = 0;
  await page.route('**/api/assistant/step', async route => {
    for (const row of route.request().postDataJSON().input) {
      if (row.type !== 'function_call_output') continue;
      try { results.set(row.call_id, JSON.parse(typeof row.output === 'string' ? row.output : row.output.find(part => part.type === 'input_text').text)); } catch { /* pruned */ }
    }
    if (step) { await page.waitForTimeout(700); holes.push(await page.locator('[data-panel-opening]').count()); }
    const calls = (steps[step++] ?? []).map(([id, name, args]) => ({ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args()) }));
    const events = calls.length ? [...calls.map(call => ({ ...call, type: 'tool' })), { type: 'done', output: calls }] : [{ type: 'text', delta: 'Openings fixture completed.' }, { type: 'done', output: [] }];
    await route.fulfill({ contentType: 'application/x-ndjson', body: events.map(event => JSON.stringify(event)).join('\n') + '\n' });
  });
  await page.goto(`${origin}/builder/${product}?builder=redesign`, { timeout: 120000 });
  const trigger = page.getByRole('button', { name: 'Ceriga AI', exact: true });
  await trigger.waitFor({ timeout: 120000 }); await trigger.click();
  await page.getByRole('textbox', { name: 'Message Ceriga AI' }).fill('Local test: cut openings.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  try { await page.getByText('Undo these changes').waitFor({ timeout: 60000 }); }
  finally { await page.screenshot({ path: `node_modules/.cache/ai-eval/openings-${product}.png` }); if (process.env.DEBUG) for (const [id, row] of results) if (!['read', 'after'].includes(id)) console.log(id, JSON.stringify(row).slice(0, 260)); console.log('holes after each step', holes.join(' ')); }
  for (const id of ['circle', 'pair', 'own', 'panel', 'close', 'again', 'after']) assert.equal(results.get(id)?.ok, true, `${id}: ${results.get(id)?.error}`);
  for (const id of ['off', 'middle', 'wrong']) assert.equal(results.get(id)?.ok, false, `${id} is refused with a reason`);
  assert.equal(results.get('pair').data.panels.length, 2, 'a mirrored opening is cut on both halves');
  assert.deepEqual(holes, [0, 1, 4, 4, 3, 4, 4], 'the drawing shows exactly the openings that were made');
  const after = results.get('after').data;
  assert.equal(after.panels.filter(panel => panel.opening).length, 4);
  assert.equal(after.seams.length, 4, 'a refused outline leaves no seam behind');
  console.log('PASS Ceriga AI cuts, mirrors, closes and reopens real openings, and refuses ones off the fabric.');
} finally { await browser.close(); }
