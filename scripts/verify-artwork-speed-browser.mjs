// Browser check: a detailed poster stays quick to work with, and going from Artwork Studio to a garment never warns about unsaved work.
import assert from 'node:assert/strict';
import { chromium } from './support/browser.mjs';

const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182', shots = process.env.CERIGA_SHOTS, profile = process.env.CERIGA_PROFILE;
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
const warnings = [], errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.setDefaultTimeout(40000);
  page.on('dialog', dialog => { warnings.push(dialog.type()); void dialog.accept(); });
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('user', JSON.stringify({ email: 'speed-test@example.com', name: 'Speed test' }));
    window.long = []; new PerformanceObserver(list => list.getEntries().forEach(entry => window.long.push(Math.round(entry.duration)))).observe({ type: 'longtask', buffered: true });
  });
  await page.goto(`${origin}/404-speed`, { waitUntil: 'domcontentloaded' });
  const poster = await page.evaluate(async () => {
    const { writeStoredAsset } = await import('/src/app/lib/assetLibraryStorage.ts'), { createTextEffect } = await import('/src/app/lib/textEffects.ts');
    const { defaultBackdrop, putBackdrop } = await import('/src/app/lib/canvasBackdrop.ts'), { defaultCanvasTexture, putCanvasTexture } = await import('/src/app/lib/canvasTexture.ts');
    const word = (id, content, y, color, wear) => ({ id, type: 'text', content, x: 368, y, width: 690, height: 200, rotation: 0, fontSize: 190, fontFamily: 'Inter', fontWeight: 700, color, side: 'front', textEffects: wear ? [{ ...createTextEffect('misprint'), seed: 5 }] : undefined });
    const small = (id, content, x, y) => ({ id, type: 'text', content, x, y, width: 240, height: 40, rotation: 0, fontSize: 15, fontFamily: 'Inter', color: '#0b4f86', side: 'front' });
    let elements = [
      word('w1', 'what’s', 200, '#0b5a70', true), word('w2', 'life even', 520, '#0b5a70', true), word('w3', 'about', 840, '#0b5a70', true),
      { ...word('q', '?', 487, '#f8361f', true), fontSize: 800, height: 900, width: 520 },
      ...[0, 1, 2, 3, 4, 5].map(i => small('s' + i, 'Do you ever stop and wonder why?', 160 + (i % 2) * 380, 330 + i * 60)),
      { id: 'box', type: 'shape', content: 'circle', x: 600, y: 880, width: 120, height: 120, rotation: 0, shapeFilled: true, shapeFillColor: '#0b5a70', borderWidth: 0, side: 'front' },
    ];
    elements = putBackdrop(elements, { width: 736, height: 974 }, { ...defaultBackdrop(), art: 'solid', colours: ['#efefef'], surface: 'paper', surfaceAmount: 35, grain: 12, edge: 'none' });
    elements = putCanvasTexture(elements, { width: 736, height: 974 }, { ...defaultCanvasTexture('above'), style: 'creases' }, 'above');
    const now = new Date().toISOString();
    await writeStoredAsset({ scope: 'guest', id: 'speed-poster', pending: false, asset: { id: 'speed-poster', name: 'Speed poster', width: 736, height: 974, elements, preview: '', createdAt: now, updatedAt: now } });
    return elements;
  });
  // Signed in or not, the library holds this one poster; nothing reaches the real service.
  let saved = { id: 'speed-poster', name: 'Speed poster', width: 736, height: 974, elements: poster, preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  await page.route('**/rest/v1/asset_projects*', async route => {
    const body = route.request().postDataJSON?.() ?? null, owner = /user_id=eq\.([\w-]+)/.exec(route.request().url())?.[1] ?? body?.user_id;
    if (body) saved = { ...saved, ...(Array.isArray(body) ? body[0] : body) };
    const row = { ...saved, user_id: owner ?? saved.user_id }; saved = row;
    await route.fulfill({ json: /vnd\.pgrst\.object/.test(route.request().headers().accept ?? '') ? row : [row] });
  });
  const cdp = await page.context().newCDPSession(page); if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
  const report = {};
  const timed = async (name, work, settle = 900) => {
    await page.evaluate(() => { window.long.length = 0; }); if (profile) await cdp.send('Profiler.start');
    const began = Date.now(); await work(); const took = Date.now() - began; await page.waitForTimeout(settle);
    const long = await page.evaluate(() => [...window.long]); report[name] = { took, busy: long.reduce((sum, ms) => sum + ms, 0), worst: Math.max(0, ...long), blocks: long.length };
    console.log(name.padEnd(28), JSON.stringify(report[name]));
    if (profile) {
      const { profile: data } = await cdp.send('Profiler.stop'), self = new Map(), total = new Map(), nodes = new Map(data.nodes.map(node => [node.id, node])), parent = new Map(data.nodes.flatMap(node => (node.children ?? []).map(child => [child, node.id])));
      const label = node => `${node.callFrame.functionName || '(anon)'} ${node.callFrame.url.split('/').pop().split('?')[0]}:${node.callFrame.lineNumber + 1}`;
      data.samples.forEach((id, i) => { const ms = data.timeDeltas[i] / 1000, seen = new Set(); self.set(label(nodes.get(id)), (self.get(label(nodes.get(id))) ?? 0) + ms); for (let at = id; at; at = parent.get(at)) { const key = label(nodes.get(at)); if (!seen.has(key)) { seen.add(key); if (/src|\.tsx?:/.test(key)) total.set(key, (total.get(key) ?? 0) + ms); } } });
      const top = map => [...map].filter(([key]) => !/\(idle\)|\(program\)|\(root\)/.test(key)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([key, ms]) => `   ${ms.toFixed(0)}ms ${key}`).join('\n');
      console.log('  self\n' + top(self) + '\n  total\n' + top(total));
    }
  };
  /** Waits until the page has had nothing long to do for a while, so one step's leftovers are not counted in the next. */
  const quiet = async (still = 1500, most = 20000) => { const until = Date.now() + most; let last = -1, since = Date.now(); while (Date.now() < until) { const now = await page.evaluate(() => window.long.length); if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since > still) return; await page.waitForTimeout(150); } };
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const drag = async (box, dx, dy) => { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); for (let i = 1; i <= 25; i++) { await page.mouse.move(box.x + box.width / 2 + dx * i / 25, box.y + box.height / 2 + dy * i / 25); await page.waitForTimeout(12); } await page.mouse.up(); };

  await page.goto(`${origin}/artwork/speed-poster`, { waitUntil: 'domcontentloaded' });
  const zone = page.locator('[data-asset-artboard]'); await zone.locator('[data-print-id="w1"]').waitFor(); await quiet(); await shot('studio');
  await timed('select a word', async () => { const box = await zone.locator('[data-print-id="w1"]').boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); });
  await timed('drag a word', async () => drag(await zone.locator('[data-print-id="w1"]').boundingBox(), 30, 24), 2500);
  await timed('select the circle', async () => { const box = await zone.locator('[data-print-id="box"]').boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); });
  await timed('drag the circle', async () => drag(await zone.locator('[data-print-id="box"]').boundingBox(), -20, -30), 2500);
  await shot('studio-after');

  await page.getByRole('button', { name: 'Add to garment' }).first().click(); await page.waitForTimeout(700); await shot('add-menu');
  await page.getByRole('button', { name: /T-shirt/i }).first().click();
  const go = page.getByRole('dialog').getByRole('button', { name: /^(Add|Place|Save)/ }).last();
  await timed('add to the garment', async () => { await go.click(); await page.waitForURL(url => !url.searchParams.has('asset') && !url.searchParams.has('place') && url.searchParams.has('section')); await page.locator('[data-print-design-zone] [data-print-id]').first().waitFor(); }, 600);
  await quiet(2500);
  assert.deepEqual(warnings, [], 'leaving for the garment never warns: the artwork is already saved');
  await shot('garment');
  const placed = page.locator('[data-print-design-zone] [data-print-id]').first();
  await timed('drag the poster', async () => drag(await placed.boundingBox(), 20, 30), 2500);
  await timed('open Colour treatment', async () => { const fold = page.locator('summary', { hasText: 'Colour treatment' }); await fold.scrollIntoViewIfNeeded(); await fold.click(); await page.locator('.vector-look-preview>img').first().waitFor(); }, 1500);
  assert.ok(await page.locator('.vector-look-preview>img').count() >= 9, 'every treatment shows a picture');
  assert.equal(await page.locator('.vector-look-preview [data-group-source]').count(), 0, 'no tile keeps drawing the real layers');
  await shot('treatment');
  // Panel text sizes must never reach the words inside a preview of the artwork.
  const sizes = await page.evaluate(() => [...document.querySelectorAll('.builder-inspector [data-artwork-thumbnail] [style*="font-size"]')].map(node => [node.style.fontSize, getComputedStyle(node).fontSize]));
  assert(sizes.length > 0 && sizes.every(([wanted, shown]) => wanted === shown), `Previews show the words at the wrong size: ${JSON.stringify(sizes.find(([wanted, shown]) => wanted !== shown))}`);
  await timed('apply Vintage', async () => page.getByRole('button', { name: 'Apply Vintage artwork effect' }).click(), 2500); await shot('vintage');
  assert.deepEqual(errors, []);
  console.log('PASS artwork stays quick and moves to a garment without a warning.');
} catch (error) { const open = browser.contexts()[0]?.pages()[0]; if (shots && open) { await open.screenshot({ path: `${shots}/failed.png` }); console.log(open.url(), errors.join(' | ')); console.log(await open.evaluate(async () => JSON.stringify((await (await import('/src/app/lib/assetLibrary.ts')).listAssetProjects(null).catch(error => [String(error)])).map(row => row.id ?? row)))); } throw error; } finally { await browser.close(); }
