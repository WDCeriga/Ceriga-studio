import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';
import { history, ORDER, stock, TODAY } from './support/materialsFixture.mjs';

// Materials & stock (Figma "Materials · Redesign": MF01–MF07 for factories, SA08 for superadmins) in a real browser.
// The database client is replaced completely: these checks never contact the real project.
const harness = '/__materials.tsx', shots = process.env.CERIGA_MATERIALS_SHOTS;
const client = `
  export const isSupabaseConfigured = true;
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const db = window.db = { calls: [], uploads: [], removed: [], fail: '', facts: ${JSON.stringify(stock())}, history: ${JSON.stringify(history())} };
  window.__setup?.(db);
  const num = text => text === '' || text == null ? null : Number(text);
  const material = id => db.facts.materials.find(item => item.id === id);
  const add = (p, n) => ({ id: 'm-new' + n, kind: 'fabric', colour: '', hex: null, gsm: null, unit: 'metres', reorderAt: 0, supplierId: null, supplier: '', certificate: '', location: '', notes: '', cost: null, costCurrency: null, lots: [], estimates: [], ...p, gsm: num(p.gsm), quantity: num(p.quantity) ?? 0, reorderAt: num(p.reorderAt) ?? 0, cost: num(p.cost) });
  const actions = {
    factory_stock: () => db.facts,
    factory_stock_tracking: a => { db.facts.tracking = a.p_on; db.facts.since = db.facts.since || '${TODAY}T10:00:00Z'; return db.facts; },
    factory_material_save: a => { if (a.p_remove) db.facts.materials = db.facts.materials.filter(item => item.id !== a.p_id); else if (a.p_id) Object.assign(material(a.p_id), a.p_material, { reorderAt: num(a.p_material.reorderAt) ?? 0, cost: num(a.p_material.cost) }); else db.facts.materials.push(add(a.p_material, db.calls.length)); return db.facts; },
    factory_materials_import: a => { a.p_rows.forEach((row, i) => db.facts.materials.push(add(row, db.calls.length + '-' + i))); return db.facts; },
    factory_material_estimate_save: a => { const item = material(a.p_material); item.estimates = item.estimates.filter(e => e.garment !== a.p_garment); if (a.p_per_unit) item.estimates.push({ garment: a.p_garment, perUnit: Number(a.p_per_unit), waste: Number(a.p_waste || 0) }); return db.facts; },
    factory_supplier_save: a => { if (a.p_remove) db.facts.suppliers = db.facts.suppliers.filter(s => s.id !== a.p_id); else db.facts.suppliers.push({ id: 's-' + db.calls.length, name: a.p_supplier.name, supplies: a.p_supplier.supplies || '', leadDays: num(a.p_supplier.leadDays), minimum: a.p_supplier.minimum || '' }); return db.facts; },
    factory_supply_save: a => {
      if (a.p_remove) { db.facts.supplies = db.facts.supplies.filter(s => s.id !== a.p_id); return db.facts; }
      const s = a.p_supply, found = db.facts.supplies.find(item => item.id === a.p_id);
      if (found) { if (found.revision !== s.revision) throw Error('Someone else changed this supplier order. Refresh and try again'); Object.assign(found, { on: s.on, quantity: num(s.quantity), confirmed: !!s.confirmed, revision: found.revision + 1 }); }
      else db.facts.supplies.push({ id: 'sup-' + db.calls.length, number: db.facts.supplies.length + 1, source: s.source || 'supplier', supplierId: s.supplierId || null, supplier: s.supplier || db.facts.suppliers.find(x => x.id === s.supplierId)?.name || '', materialId: s.materialId || null, name: s.name || '', quantity: num(s.quantity), orderId: s.orderId || null, forOrder: !!s.orderId, orderName: null, orderedOn: '${TODAY}', on: s.on, firstOn: s.on, confirmed: !!s.confirmed, received: 0, receivedOn: null, revision: 0 });
      return db.facts;
    },
    factory_stock_receive: a => { const s = db.facts.supplies.find(item => item.id === a.p_supply), item = material(a.p_material || s?.materialId); if (item) { item.quantity += Number(a.p_receipt.quantity); if (a.p_receipt.lot) item.lots.push({ id: 'lot-' + db.calls.length, lot: a.p_receipt.lot, rolls: num(a.p_receipt.rolls), quantity: Number(a.p_receipt.quantity), on: '${TODAY}' }); } if (s && a.p_receipt.complete !== false) s.receivedOn = '${TODAY}'; return db.facts; },
    factory_stocktake: a => { for (const r of a.p_rows) { const item = material(r.materialId); item.quantity += Number(r.counted) - Number(r.expected); const lot = item.lots.find(l => l.id === r.lotId); if (lot) lot.quantity = Number(r.counted); } db.facts.stocktakeAt = '${TODAY}T10:00:00Z'; return db.facts; },
    factory_order_material_save: a => { const o = db.facts.orders.find(item => item.id === a.p_order); let line = o.lines.find(l => l.materialId === a.p_material); if (!line) o.lines.push(line = { materialId: a.p_material, used: true, perUnit: null, lotId: null, ignored: false }); const c = a.p_choice; if ('used' in c) line.used = c.used; if ('perUnit' in c) line.perUnit = num(c.perUnit); if ('lotId' in c) line.lotId = c.lotId; if ('ignored' in c) line.ignored = c.ignored; return db.facts; },
    factory_cutting_save: a => { const o = db.facts.orders.find(item => item.id === a.p_order); o.cut = true; o.holds = false; db.facts.logs.unshift({ orderId: o.id, name: o.name, garment: o.garment, pieces: Number(a.p_log.pieces), weighted: Number(a.p_log.pieces), at: '${TODAY}T10:00:00Z', photos: a.p_log.photos, usage: a.p_log.usage.map(u => { const item = material(u.materialId); item.quantity -= Number(u.used); return { materialId: u.materialId, name: item.name, kind: item.kind, unit: item.unit, lot: '', estimate: num(u.estimate), used: Number(u.used), waste: u.waste, cost: item.cost, currency: item.costCurrency }; }) }); return db.facts; },
    factory_cutting_undo: a => { const o = db.facts.orders.find(item => item.id === a.p_order); o.cut = false; o.holds = true; db.facts.logs = db.facts.logs.filter(l => l.orderId !== a.p_order); return db.facts; },
    factory_material_history: () => db.history,
    admin_factory_stock: () => ({ ...db.facts, averageWaste: 9.5 }),
    admin_stock_ask: () => { db.facts.askedAt = '${TODAY}T10:00:00Z'; return true; },
  };
  const storage = { from: bucket => ({ upload: async (path, file) => { db.uploads.push([bucket, path, file.type]); return { error: null }; }, remove: async paths => { db.removed.push(...paths); return { error: null }; } }) };
  export const supabaseFunctionUrl = name => 'https://db.example.test/functions/v1/' + name;
  export const getSupabase = () => ({ supabaseUrl: 'https://db.example.test', storage, auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: async (name, args) => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5)); if (db.fail && new RegExp(db.fail).test(name)) return { data: null, error: { message: 'Connection lost' } }; if (!actions[name]) return { data: null, error: { message: 'Unknown ' + name } };
      try { return { data: copy(actions[name](args || {})), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } } });`;
const access = `const access = { factoryId: 'f-1', role: 'owner', permissions: window.__permissions ?? ['inventory','production','view_orders','view_financial'] }; export const useFactoryAccess = () => ({ access, ready: true, can: p => access.permissions.includes(p) });`;
const server = await createServer({
  cacheDir: '.sandbox/vite-materials', logLevel: 'error', server: { host: '127.0.0.1', port: Number(process.env.CERIGA_MATERIALS_PORT || 5199), hmr: false, watch: null },
  plugins: [{
    name: 'materials', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `const user={id:'u-1',email:'marta@factory.example'};export const useAuth=()=>({user,authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
      if (file.endsWith('/src/app/contexts/FactoryAccessContext.tsx')) return access;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route,useSearchParams} from 'react-router';
      import {MaterialsSettings} from '/src/app/pages/manufacturer/MaterialsSettings.tsx';import {useStock} from '/src/app/components/materials/useStock.ts';
      import {OrderMaterialsTab,CuttingCheckIn} from '/src/app/components/materials/OrderMaterials.tsx';import {AdminStock} from '/src/app/components/materials/AdminStock.tsx';
      import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';import '/src/styles/index.css';import '/src/app/components/superadmin/superadmin-refined.css';
      import '/src/app/components/dashboard/manufacturer-dashboard.css';import '/src/app/components/manufacturer/manufacturer-order-details.css';import '/src/app/components/orders/board/orders-board.css';import '/src/app/components/manufacturer/order/order-page.css';
      function Order(){const api=useStock('f-1'),[params,setParams]=useSearchParams(),id=params.get('order');if(!api.stock||!api.plan)return <p>Loading</p>;
        return <div className="ob op"><h1>Order</h1>{params.get('cut')?<CuttingCheckIn api={api} stock={api.stock} plan={api.plan} orderId={id} factoryId="f-1" onDone={()=>setParams({order:id,done:'1'})}/>:<OrderMaterialsTab api={api} stock={api.stock} plan={api.plan} orderId={id} permissions={window.__permissions??['inventory','production']}/>}</div>;}
      createRoot(document.getElementById('root')).render(<LanguageProvider><BrowserRouter><div className="sa-shell superadmin-overview-shell"><main className="sa-main"><div className="sa-main-inner"><Routes><Route path="/x/materials" element={<MaterialsSettings/>}/><Route path="/x/order" element={<Order/>}/><Route path="/x/admin" element={<><h1>Factory</h1><AdminStock factoryId="f-1"/></>}/></Routes></div></main></div></BrowserRouter></LanguageProvider>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/x', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/x', `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }],
});
let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const errors = [];
  const open = async (path, setup, size) => {
    const page = await browser.newPage(size); page.errors = errors; page.timeout = 8000;
    await page.addInitScript(now => { const Real = Date, shift = Real.parse(now) - Real.now(); window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }, TODAY + 'T10:00:00Z');
    if (setup) await page.addInitScript(setup);
    await page.goto(`http://127.0.0.1:${server.config.server.port}/x/` + path); await page.locator('h1').waitFor().catch(error => { throw new Error(error.message + '\n' + errors.join('\n')); }); return page;
  };
  const calls = (page, name) => page.evaluate(n => db.calls.filter(c => c[0] === n).map(c => c[1]), name);
  const last = async (page, name) => (await calls(page, name)).at(-1);
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await new Promise(r => setTimeout(r, 250)); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  const text = page => page.evaluate('document.body.innerText');
  const untranslated = async page => { assert.doesNotMatch(await text(page), /stock\.[a-z]|\{\{|undefined|\bNaN|\[object/, 'No raw keys or broken values'); };
  const wait = (page, words) => page.getByText(words).first().waitFor();
  const until = async (check, what) => { for (let i = 0; i < 150; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('Never happened: ' + what); };
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const called = (page, name) => until(async () => (await calls(page, name)).length, name);

  // MF01: off by default; the first materials turn tracking on, and a cancelled dialog changes nothing.
  const setup = async () => {
    const page = await open('materials', () => { window.__setup = db => { Object.assign(db.facts, { tracking: false, since: null, stocktakeAt: null, materials: [], supplies: [], logs: [] }); }; });
    await wait(page, 'What you get when you turn it on'); await untranslated(page); await shot(page, 'mf01');
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'The page never scrolls sideways');
    await button(page, 'Add materials one by one').click(); await page.getByLabel('Name').waitFor(); await button(page, 'Cancel').click(); await page.getByLabel('Name').waitFor({ state: 'detached' });
    assert.deepEqual(await calls(page, 'factory_stock_tracking'), [], 'Cancelling does not turn tracking on');
    await button(page, 'Start with what my orders need').click(); await wait(page, 'Add 2 materials'); await until(() => page.evaluate('[...document.querySelectorAll(".sc-dialog input")].some(e => e.value === "Cotton jersey")'), 'the order fabrics listed'); await untranslated(page); await shot(page, 'mf01-orders');
    await page.getByRole('button', { name: /^Add 2 materials$/ }).click(); await called(page, 'factory_materials_import');
    const imported = await last(page, 'factory_materials_import'); assert.equal(imported.p_source, 'orders'); assert.deepEqual(imported.p_rows.map(r => r.name).sort(), ['Brushed fleece', 'Cotton jersey']);
    await until(async () => (await last(page, 'factory_stock_tracking'))?.p_on === true, 'tracking turned on after the first materials'); await page.locator('.sc-views').waitFor(); await page.close();

    // A stock sheet is read on the device and each line can be checked before saving.
    const sheet = await open('materials', () => { window.__setup = db => { Object.assign(db.facts, { tracking: false, materials: [] }); }; });
    await button(sheet, 'Upload a stock sheet or invoice').click();
    await sheet.locator('input[type=file]').setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from('Stock report\nMaterial,Colour,Qty (m),Price,Dye lot\nBrushed fleece 380gsm,Black,"1,200",6.40,24-118\nRib 2x2,Grey,40 kg,,\n') });
    await until(() => sheet.evaluate('[...document.querySelectorAll(".sc-dialog input")].some(e => e.value === "Brushed fleece 380gsm")'), 'the sheet rows listed'); await untranslated(sheet); await shot(sheet, 'mf01-sheet');
    await sheet.getByRole('button', { name: /^Add 2 materials$/ }).click(); await called(sheet, 'factory_materials_import');
    const rows = (await last(sheet, 'factory_materials_import')).p_rows; assert.equal((await last(sheet, 'factory_materials_import')).p_source, 'sheet');
    assert.deepEqual([rows[0].quantity, rows[0].cost, rows[0].lot, rows[1].unit, rows[1].quantity], ['1200', '6.4', '24-118', 'kg', '40']); await sheet.close();
  };

  // MF02 and MF03: the stock list, a material's page, estimates and history.
  const list = async () => {
    const page = await open('materials'); await page.locator('.mx-grid').first().waitFor(); await untranslated(page); await shot(page, 'mf02');
    const body = await text(page); assert.match(body, /Brushed fleece/); assert.match(body, /YKK zip 60 cm/); assert.match(body, /30\.4 m\s*short/, 'Fleece is short for Club Hoodies after the 60 m on the way');
    assert.equal(await page.locator('.mx-item .mx-free[data-short]').count(), 1);
    await page.getByRole('button', { name: /Brushed fleece/ }).first().click(); await wait(page, 'Rolls & dye lots'); await wait(page, 'Opening stock'); await untranslated(page); await shot(page, 'mf03');
    const detail = await text(page); assert.match(detail, /24-118/); assert.match(detail, /Rush Hoodies/); assert.match(detail, /Club Hoodies/); assert.match(detail, /Ana K\./);
    assert.deepEqual(await last(page, 'factory_material_history'), { p_material: 'm-fleece' }); await page.close();
  };

  // Stocktake: only changed lines are saved, with what the counter expected.
  const stocktake = async () => {
    const page = await open('materials?stocktake=1'); await wait(page, 'Type what you counted'); await untranslated(page); await shot(page, 'mf-stocktake');
    await page.getByLabel(/^Counted for Brushed fleece.*24-118/).fill('130'); await page.getByRole('button', { name: 'Save 1 change' }).click(); await called(page, 'factory_stocktake');
    assert.deepEqual((await last(page, 'factory_stocktake')).p_rows, [{ materialId: 'm-fleece', lotId: 'lot-1', counted: '130', expected: '140' }]); await page.close();
  };

  // MF04: deliveries, receiving, suppliers; a failed save says so and is not shown as saved.
  const deliveries = async () => {
    const page = await open('materials?tab=deliveries'); await wait(page, 'SO-001'); await untranslated(page); await shot(page, 'mf04');
    assert.match(await text(page), /Delayed/, 'Moved past its first date');
    await button(page, 'New supplier order').click(); await page.locator('.sc-dialog').waitFor(); await untranslated(page); await shot(page, 'mf04-new'); await page.close();
    const receive = await open('materials?tab=deliveries'); await wait(receive, 'Receive a delivery'); await receive.getByLabel('Supplier order').selectOption('sup-1');
    await receive.getByLabel(/^Received \(/).fill('60'); await receive.getByLabel('Dye lot').fill('24-140'); await button(receive, 'Save delivery').click(); await called(receive, 'factory_stock_receive');
    const got = await last(receive, 'factory_stock_receive'); assert.equal(got.p_supply, 'sup-1'); assert.equal(got.p_receipt.quantity, '60'); assert.equal(got.p_receipt.lot, '24-140'); await receive.close();
  };

  // MF07: usage, waste and costs from cutting logs only.
  const usage = async () => {
    const page = await open('materials?tab=usage'); await wait(page, 'By garment'); await untranslated(page); await shot(page, 'mf07');
    const body = await text(page); assert.match(body, /Hoodie/); assert.match(body, /Marker \/ layout/); assert.match(body, /Winter Hoodies/); await page.close();
    const empty = await open('materials?tab=usage', () => { window.__setup = db => { db.facts.logs = []; }; }); await wait(empty, 'No cutting check-ins yet'); await untranslated(empty); await empty.close();
  };

  // MF05: an order's materials. Shortage warns; ignoring and ordering from a supplier are saved.
  const order = async () => {
    const page = await open('order?order=' + ORDER(2)); await wait(page, 'What this order needs'); await untranslated(page); await shot(page, 'mf05');
    const body = await text(page); assert.match(body, /You're short of 1 material for this order/); assert.match(body, /158\.4 m/); assert.match(body, /Short 30\.4 m/); assert.match(body, /from the tech pack/);
    await button(page, 'Ignore').click(); await called(page, 'factory_order_material_save');
    assert.deepEqual(await last(page, 'factory_order_material_save'), { p_order: ORDER(2), p_material: 'm-fleece', p_choice: { ignored: true } });
    await wait(page, 'You chose to ignore this.'); assert.doesNotMatch(await text(page), /You're short of/); await page.close();
    const quote = await open('order?order=' + ORDER(3)); await wait(quote, 'On the tech pack · not in your stock list'); await untranslated(quote); await shot(quote, 'mf05-missing');
    await button(quote, 'Add to stock').click(); assert.equal(await quote.getByLabel('Name').inputValue(), 'Cotton jersey', 'The tech pack fills in the fabric'); await quote.close();
    const viewer = await open('order?order=' + ORDER(2), () => { window.__permissions = ['view_orders']; }); await wait(viewer, 'What this order needs'); assert.equal(await button(viewer, 'Ignore').count(), 0, 'Only stock keepers change choices'); await viewer.close();
  };

  // MF06: the cutting check-in, with photos in the private bucket.
  const cutting = async () => {
    const page = await open('order?cut=1&order=' + ORDER(1)); await wait(page, 'How much did you use?'); await untranslated(page); await shot(page, 'mf06');
    assert.match(await text(page), /Estimate 132 m/); assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'The check-in never scrolls sideways');
    await page.locator('.mt-use').first().getByLabel('Used').fill('138'); await wait(page, /6 m over the estimate/);
    await page.locator('input[type=file]').setInputFiles({ name: 'table.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 217]) }); await page.locator('.mt-photos img').waitFor();
    await button(page, 'Save check-in').click(); await called(page, 'factory_cutting_save');
    const saved = await last(page, 'factory_cutting_save'), uploads = await page.evaluate('db.uploads');
    assert.equal(saved.p_log.pieces, '100'); assert.deepEqual(saved.p_log.usage.map(u => [u.materialId, u.used]), [['m-fleece', '138'], ['m-zip', '100']]);
    assert.equal(uploads.length, 1); assert.equal(uploads[0][0], 'cutting-photos'); assert.ok(uploads[0][1].startsWith(`f-1/${ORDER(1)}/`)); assert.deepEqual(saved.p_log.photos, [uploads[0][1]]); await page.close();
    const done = await open('order?order=' + ORDER(1), () => { window.__setup = db => { db.facts.orders[0].cut = true; db.facts.logs[0].orderId = db.facts.orders[0].id; }; });
    await wait(done, /Cutting logged/); await button(done, 'Undo check-in').click(); await button(done, 'Undo check-in').click(); await called(done, 'factory_cutting_undo'); await done.close();
  };

  // SA08: read-only stock for Ceriga, with a stocktake request.
  const admin = async () => {
    const page = await open('admin'); await wait(page, 'Fabric stock'); await untranslated(page); await shot(page, 'sa08');
    assert.equal(await page.locator('input:not([type=search])').count(), 0, 'Superadmins only read stock');
    await page.getByRole('button', { name: /Ask for a stocktake/ }).click(); await called(page, 'admin_stock_ask'); assert.deepEqual(await last(page, 'admin_stock_ask'), { p_factory: 'f-1' }); await page.close();
  };

  // Errors and phones: no made-up stock on a failure, nothing asked without access, nothing wider than the screen.
  const limits = async () => {
    const broken = await open('materials', () => { window.__setup = db => { db.fail = '^factory_stock(?!_)'; }; }); await wait(broken, 'Connection lost'); assert.equal(await broken.locator('.mx-grid').count(), 0, 'No made-up stock');
    await broken.evaluate(() => { db.fail = ''; }); await button(broken, 'Try again').click(); await broken.locator('.mx-grid').first().waitFor(); await broken.close();
    const failing = await open('materials', () => { window.__setup = db => { db.fail = 'factory_stock_tracking'; }; }); await failing.locator('.mx-grid').first().waitFor();
    await failing.locator('.mt-bar .st2-toggle').click(); await wait(failing, 'Connection lost'); assert.equal(await failing.evaluate('document.querySelector("[role=switch]").checked'), true, 'A failed switch stays as it was'); await failing.close();
    for (const path of ['materials', 'materials?tab=deliveries', 'materials?tab=usage', 'order?order=' + ORDER(2), 'order?cut=1&order=' + ORDER(1), 'admin']) {
      const phone = await open(path, undefined, { width: 390, height: 844 }); await phone.locator('.st2-card, .ob-card, .mt-table').first().waitFor().catch(() => {});
      assert.ok(await phone.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'No sideways scrolling on a phone: ' + path); await shot(phone, 'phone-' + path.replace(/[^a-z]+/g, '-')); await phone.close();
    }
  };

  // The first page compiles the app, so it may take longer.
  { const warm = await browser.newPage(); warm.timeout = 90000; warm.errors = errors; await warm.goto(`http://127.0.0.1:${server.config.server.port}/x/admin`); await warm.locator('h1').waitFor(); await warm.close(); }
  const parts = { setup, list, stocktake, deliveries, usage, order, cutting, admin, limits }, only = process.argv[2], names = only ? only.split(',') : Object.keys(parts), failed = [];
  for (const name of names) try { await parts[name](); console.log('PASS materials ' + name); } catch (error) { failed.push(name); console.error('FAIL materials ' + name + ': ' + error.message.slice(0, 1800)); }
  assert.deepEqual(failed, [], 'Every part passes');
  assert.deepEqual(errors, [], 'No page errors');
  console.log('materials ui: ok');
} finally { await browser?.close(); await server.close(); }
