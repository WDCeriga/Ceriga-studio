// Browser check: words and shapes cut through each other from the panel, the cut follows a drag, combine offers every choice, and creases are placed by hand.
import assert from 'node:assert/strict';
import { chromium } from './support/browser.mjs';

const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182', shots = process.env.CERIGA_SHOTS;
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) }), errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.setDefaultTimeout(9000); page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ email: 'overlap-test@example.com', name: 'Overlap test' })));
  const poster = [
    { id: 'word', type: 'text', content: 'EVEN', x: 368, y: 420, width: 640, height: 220, rotation: 0, fontSize: 200, fontFamily: 'Inter', fontWeight: 700, color: '#0b5a70', side: 'front' },
    { id: 'dot', type: 'shape', content: 'circle', x: 368, y: 430, width: 260, height: 260, rotation: 0, shapeFilled: true, shapeFillColor: '#f8361f', color: '#f8361f', borderWidth: 0, side: 'front' },
  ];
  let saved = { id: 'overlap-test', name: 'Overlap test', width: 736, height: 974, elements: poster, preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  await page.route('**/rest/v1/asset_projects*', async route => {
    const body = route.request().postDataJSON?.() ?? null, owner = /user_id=eq\.([\w-]+)/.exec(route.request().url())?.[1] ?? body?.user_id;
    if (body) saved = { ...saved, ...(Array.isArray(body) ? body[0] : body) };
    const row = { ...saved, user_id: owner ?? saved.user_id }; saved = row;
    await route.fulfill({ json: /vnd\.pgrst\.object/.test(route.request().headers().accept ?? '') ? row : [row] });
  });
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  await page.goto(`${origin}/artwork/overlap-test`, { waitUntil: 'domcontentloaded' });
  const zone = page.locator('[data-asset-artboard]'), dot = zone.locator('[data-print-id="dot"]'), word = zone.locator('[data-print-id="word"]');
  await dot.waitFor({ timeout: 40000 }); await page.waitForTimeout(1500);
  const middle = async item => { const box = await item.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }; };
  const mask = id => page.evaluate(id => { const root = document.querySelector(`[data-asset-artboard] [data-print-id="${id}"]`); for (const node of [root, ...root.querySelectorAll('*')]) { const css = getComputedStyle(node), value = css.maskImage !== 'none' ? css.maskImage : css.clipPath; if (value && value !== 'none') return value; } return ''; }, id);
  const at = await middle(dot); await page.mouse.click(at.x, at.y);
  await page.locator('summary,button').filter({ hasText: /^Overlap/ }).first().click(); await page.waitForTimeout(300); await shot('overlap-open');
  const mode = name => page.getByRole('group', { name: 'Where they cross' }).getByRole('button', { name: new RegExp('^' + name + ':') });
  for (const name of ['New colour', 'Show through', 'Gap around', 'Cut both', 'Only inside', 'Mix inks', 'Invert']) {
    await mode(name).click(); await page.waitForTimeout(500); await shot('after-' + name.toLowerCase().replace(/ /g, '-'));
    assert.equal(await mode(name).getAttribute('aria-pressed'), 'true', `${name} stays chosen`); await shot('overlap-' + name.toLowerCase().replace(/ /g, '-'));
  }
  await mode('Gap around').click(); await page.waitForTimeout(500); const before = await mask('word'); assert(before, 'the word is cut round the circle');
  const from = await middle(dot); await page.mouse.move(from.x, from.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(from.x + i * 10, from.y + i * 3); await page.waitForTimeout(16); }
  const during = await mask('word'); await shot('overlap-drag'); await page.mouse.up(); await page.waitForTimeout(400);
  assert.notEqual(during, before, 'the cut follows the circle while it is dragged');
  assert.equal(await word.count(), 1, 'the word is still one live object');
  await mode('Normal').click(); await page.waitForTimeout(400); assert.equal(await mask('word'), '', 'Normal puts the word back');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.waitForTimeout(400); await shot('two-chosen');
  await page.getByRole('button', { name: /^Combine/ }).first().click(); await page.waitForTimeout(900); await shot('combine-open');
  for (const name of ['Cut by back', 'Trim', 'Crop', 'Split']) assert(await page.getByRole('button', { name: new RegExp(name, 'i') }).count() + await page.getByRole('menuitem', { name: new RegExp(name, 'i') }).count() > 0, `${name} is offered`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Background/ }).first().click(); await page.waitForTimeout(700); await shot('background-open');
  await page.getByRole('button', { name: 'Over artwork', exact: true }).click(); await page.getByRole('button', { name: 'Creases', exact: true }).click(); await page.waitForTimeout(900); await shot('crease-open');
  const line = page.getByRole('button', { name: 'Move crease 1' }), start = await line.boundingBox(), board = await zone.boundingBox();
  await page.mouse.move(board.x + board.width * .1, start.y + start.height / 2); await page.mouse.down(); await page.mouse.move(board.x + board.width * .1, start.y - board.height * .1, { steps: 6 }); await page.mouse.move(board.x + board.width * .1, start.y - board.height * .2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(700);
  const end = await line.boundingBox(); await shot('crease-moved');
  assert(start.y - end.y > board.height * .12, `the crease moves where it is dragged (${start.y} to ${end.y})`);
  assert.deepEqual(errors, []);
  console.log('PASS overlaps from the panel, live cut while dragging, every combine choice, and a crease placed by hand.');
} catch (error) { console.error(String(error.stack).slice(0, 1500), errors); process.exitCode = 1; } finally { await browser.close(); }
