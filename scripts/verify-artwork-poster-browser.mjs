// Rebuilds a printed poster using only Ceriga AI's own artwork tools (no model, no paid calls), then opens it in Artwork Studio to be judged by eye.
import assert from 'node:assert/strict';
import { chromium } from './support/browser.mjs';
const origin = process.env.CERIGA_TEST_ORIGIN ?? 'http://127.0.0.1:5182', shots = process.env.CERIGA_SHOTS;
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) }), errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1080 }, deviceScaleFactor: 1.4 });
  page.setDefaultTimeout(25000); page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ email: 'poster-test@example.com', name: 'Poster test' })));
  await page.goto(`${origin}/404-poster`, { waitUntil: 'domcontentloaded' });
  const poster = await page.evaluate(async () => {
    const { createBuilderAdapter } = await import('/src/app/components/assistant/builderAdapter.ts'), { validateArgs, TOOL_BY_NAME } = await import('/shared/assistant/tools.ts');
    let elements = [], selected = null; const scene = { side: 'front', area: { x: 0, y: 0, width: 736, height: 974 }, unitsPerCm: 25, ink: '#222222', sided: false };
    const host = { builder: 'artwork', garment: { name: 'Poster', primary: '#ffffff' }, artwork: { read: () => ({ elements, selectedId: selected, scene, kind: 'asset' }), write: (rows, id) => { elements = rows; selected = id; }, select: id => { selected = id; }, showSide() {}, patternTargets: [] } };
    const adapter = createBuilderAdapter({ current: host }, 'artwork', 'poster-rebuild'), env = { attachments: [], brand: null, signal: new AbortController().signal, progress() {}, generateImage() { throw Error('No paid calls'); } };
    const ask = async (name, args) => { const wrong = validateArgs(TOOL_BY_NAME.get(name).parameters, args); if (wrong.length) throw Error(name + ' ' + JSON.stringify(wrong)); const result = await adapter.run(name, args, env); if (!result.ok) throw Error(name + ' ' + JSON.stringify(result)); return selected; };
    const word = async (text, x, y, size, colour, weight = 'bold') => { await ask('create_text', { text, font: 'Inter', height_cm: size, colour, weight, ...(size > 1 && size < 20 ? { letter_spacing: -8 } : {}) }); const id = elements.at(-1).id; await ask('transform_objects', { ids: [id], x, y }); return id; };
    await ask('edit_canvas_background', { art: 'solid', colours: ['#efefee'], surface: 'paper', surface_amount: 30, grain: 10, grain_patchy: 40, edge: 'none' });
    const ids = [await word('what’s', 370, 146, 6.55, '#0a5268'), await word('life even', 370, 496, 6.15, '#0a5268'), await word('about', 378, 814, 7.05, '#0a5268')];
    const mark = await word('?', 378, 474, 31.6, '#f5371f'); ids.push(mark);
    const print = { softness: 1.8, edge: 60, distance: 7, direction: 8, fringeSoftness: 2.5, amount: 75, amount2: 55, echo: 45, speckle: 34, scratches: 35, grain: 34 };
    for (const id of ids) await ask('apply_effect', { id, effect: 'misprint', seed: 7, amount: 100, settings: id === mark ? { ...print, distance: 2, amount: 30, amount2: 0, echo: 20 } : print });
    await ask('edit_artwork_structure', { operation: 'overlap', ids, overlap: 'colour', overlap_colour: '#f3efe9' });
    for (const [text, x, y] of [['First line of small print here\nSecond line of small print', 139, 338], ['Another line, it’s live text\nand one more under it', 134, 656], ['Designed in Ceriga', 622, 951]]) await word(text, x, y, .42, '#0b4f86', 'normal');
    await ask('edit_canvas_texture', { style: 'creases', placement: 'above', amount: 55, creases: [{ x1: -2, y1: 53.6, x2: 102, y2: 54.2, depth: 55, width: 30, wear: 70, wobble: 20 }, { x1: 50, y1: -2, x2: 50.5, y2: 102, depth: 18, width: 24, wear: 18, wobble: 20 }] });
    return elements;
  });
  assert(poster.filter(row => row.type === 'text').length === 7 && !poster.some(row => row.type === 'image' && !row.canvasBackdrop && !row.canvasTexture), 'every word is live text and nothing is a flat picture');
  const row = { id: 'poster-test', name: 'Poster test', width: 736, height: 974, elements: poster, preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  await page.route('**/rest/v1/asset_projects*', async route => { const owned = { ...row, user_id: /user_id=eq\.([\w-]+)/.exec(route.request().url())?.[1] ?? '00000000-0000-4000-8000-0000000000aa' }; await route.fulfill({ json: /vnd\.pgrst\.object/.test(route.request().headers().accept ?? '') ? owned : [owned] }); });
  await page.goto(`${origin}/artwork/poster-test`, { waitUntil: 'domcontentloaded' });
  const zone = page.locator('[data-asset-artboard]'); await zone.locator('[data-print-id]').first().waitFor();
  await page.waitForFunction(() => { const all = [...document.querySelectorAll('[data-asset-artboard] [data-text-effects]')]; return all.length > 3 && all.every(node => !node.dataset.textEffectsPending); }); await page.waitForTimeout(1500);
  if (shots) { const box = await zone.boundingBox(); await page.screenshot({ path: `${shots}/poster.png`, clip: box }); }
  assert.equal(poster.filter(item => item.overlapOf).length, 3, 'all three words change colour where they cross, curly apostrophe included');
  assert.deepEqual(errors, []);
  console.log(`PASS poster rebuilt from ${poster.length} editable layers with the AI's own tools.`);
} catch (error) { if (shots) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: `${shots}/poster-failed.png` }); console.error(String(error.stack).slice(0, 1800), errors); process.exitCode = 1; } finally { await browser.close(); }
