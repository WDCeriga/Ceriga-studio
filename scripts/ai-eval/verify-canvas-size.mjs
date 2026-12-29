// Local browser test: Ceriga AI makes the canvas tall inside Artwork Studio, composes on it, and one undo puts everything back. All assistant calls are intercepted.
import assert from 'node:assert/strict';
import { chromium } from '../support/browser.mjs';
const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182';
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } }); page.setDefaultTimeout(40000);
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ email: 'canvas-test@example.com', name: 'Canvas test' })));
  await page.route('**/api/assistant/status', route => route.fulfill({ json: { ai: true } }));
  const results = new Map();
  const steps = [
    [['size', 'resize_canvas', { width: 600, height: 800 }]],
    [['back', 'edit_canvas_background', { art: 'solid', colours: ['#a9bbb3'] }], ['word', 'create_text', { text: 'BLUE', height_cm: 6 }]],
    [['state', 'get_design_state', { area: 'artwork' }]],
  ];
  let step = 0;
  await page.route('**/api/assistant/step', async route => {
    for (const row of route.request().postDataJSON().input) if (row.type === 'function_call_output') try { results.set(row.call_id, JSON.parse(typeof row.output === 'string' ? row.output : row.output.find(part => part.type === 'input_text').text)); } catch { /* pruned */ }
    const calls = (steps[step++] ?? []).map(([id, name, args]) => ({ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) }));
    const events = calls.length ? [...calls.map(call => ({ ...call, type: 'tool' })), { type: 'done', output: calls }] : [{ type: 'text', delta: 'Canvas fixture completed.' }, { type: 'done', output: [] }];
    await route.fulfill({ contentType: 'application/x-ndjson', body: events.map(event => JSON.stringify(event)).join('\n') + '\n' });
  });
  await page.goto(`${origin}/artwork`); const size = async () => (await page.locator('.as-chip').filter({ hasText: '×' }).first().innerText()).replace(/\s+/g, ' ').trim();
  const layers = () => page.locator('[data-asset-artboard] [data-print-id]').count();
  await page.locator('[data-asset-artboard]').waitFor(); assert.equal(await size(), '600 × 600');
  await page.getByRole('button', { name: 'Ceriga AI', exact: true }).first().click();
  await page.getByRole('textbox', { name: 'Message Ceriga AI' }).fill('Local test: tall poster.'); await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('Undo these changes').waitFor();
  assert.equal(results.get('size')?.ok, true, JSON.stringify([...results])); assert.equal(results.get('back')?.ok, true); assert.equal(await size(), '600 × 800'); assert.equal(await layers(), 2);
  const art = await page.evaluate(() => { const board = document.querySelector('[data-asset-artboard]').getBoundingClientRect(), word = document.querySelector('[data-asset-artboard] [data-artwork-type="text"]').getBoundingClientRect(); return { shape: board.height / board.width, middle: (word.top + word.height / 2 - board.top) / board.height }; });
  assert(Math.abs(art.shape - 4 / 3) < .01, 'the canvas is tall'); assert(Math.abs(art.middle - .5) < .04, `new text lands in the middle of the new canvas (${art.middle})`);
  await page.getByText('Undo these changes').click(); await page.waitForTimeout(900);
  assert.equal(await size(), '600 × 600', 'undo restores the size'); assert.equal(await layers(), 0, 'undo removes the artwork');
  console.log('PASS the AI sets a tall canvas, composes inside it, and one undo restores everything. No paid calls.');
} catch (error) { console.error(String(error.stack).slice(0, 1500)); process.exitCode = 1; } finally { await browser.close(); }
