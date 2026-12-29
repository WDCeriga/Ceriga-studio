// "Move order on" on the superadmin order page, clicked through in a real browser with a fake database.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';
import { adminBoard } from './support/ordersBoardFixtures.mjs';
import { fixtures } from './support/ordersPreview.mjs';

const shots = process.env.SHOTS, board = adminBoard(), facts = board.orders, idOf = title => facts.find(order => order.title === title).id;
const server = await createServer({ cacheDir: 'node_modules/.vite-order-skips', logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, plugins: [fixtures()] });
let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const base = `http://127.0.0.1:${server.httpServer.address().port}/superadmin/orders/`;
  const open = async (title, { rest = '', fixture, language, size } = {}) => {
    const page = await browser.newPage(size); page.timeout = 45000; // The first page also compiles the app.
    // Order numbers change on every call of adminBoard(), so the page gets this test's own list.
    await page.addInitScript(value => { sessionStorage.fixture = value; }, JSON.stringify({ admin: board, ...fixture }));
    await page.goto(base + idOf(title) + rest); await page.locator('h1').waitFor(); page.timeout = 8000;
    if (language) await page.evaluate(`import('/src/app/i18n/i18n.ts').then(async i18n => { await i18n.prepareLanguage('${language}'); await i18n.displayLanguage('${language}'); return true; })`);
    return page;
  };
  const wait = (page, words) => page.getByText(words).first().waitFor();
  const start = async page => { await page.locator('.op-title-actions .ob-button:has(.lucide-fast-forward)').click(); await page.locator('.od-skip').waitFor(); };
  const send = page => page.locator('.od-skip button[type=submit]');
  const blocked = page => page.evaluate("document.querySelector('.od-skip button[type=submit]').disabled");
  const saved = page => page.evaluate("window.__calls.filter(call=>call[0]==='admin_skip_order_stage').map(call=>call[1])");
  // The app draws its own circles and ticks in white, so the chosen one needs a dark background.
  const filled = async (page, input) => { await new Promise(done => setTimeout(done, 250)); return page.evaluate(`(()=>{const style=getComputedStyle(document.querySelector('.od-skip ${input}'));return style.appearance==='none'&&style.backgroundColor==='rgb(23, 23, 23)'})()`); };
  const closed = page => page.locator('.od-skip').waitFor({ state: 'detached' });
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await new Promise(done => setTimeout(done, 300)); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  const pick = (page, step) => page.locator(`.od-skip input[value=${step}]`).click();

  // A payment made straight to the account starts production.
  let page = await open('Ecru heavyweight tee'); await start(page); await page.locator('.od-skip-steps').waitFor();
  assert.equal(await blocked(page), true, 'nothing chosen yet'); await wait(page, /Choose what happened/); await pick(page, 'payment'); await wait(page, /Choose the option to continue/);
  assert.equal(await filled(page, 'input[value=payment]'), true, 'the chosen circle is filled in'); assert.equal(await filled(page, 'input[value=release]'), false);
  await page.locator('.od-skip-form select').first().selectOption('sample'); await wait(page, /Choose how it was paid to continue/); await page.locator('.od-skip-pair select').selectOption('bank_transfer'); await wait(page, /Tick the box to confirm the amount/);
  await page.getByLabel('Payment reference (optional)').fill('INV-204'); assert.equal(await blocked(page), true, 'the amount must be checked first');
  await wait(page, /I have checked that we received £267\.90/); await page.locator('.od-skip-check input').click(); assert.equal(await blocked(page), false); assert.equal(await filled(page, '.od-skip-check input'), true, 'the tick shows');
  await page.locator('.od-skip-form select').first().selectOption('bulk-1'); assert.equal(await blocked(page), true, 'another price needs checking again'); await page.locator('.od-skip-form select').first().selectOption('sample'); await page.locator('.od-skip-check input').click();
  await shot(page, '1-payment'); await send(page).click(); await closed(page);
  const [payment] = await saved(page); assert.equal(payment.p_step, 'payment'); assert.equal(payment.p_order, idOf('Ecru heavyweight tee'));
  assert.deepEqual({ ...payment.p_data, paidOn: undefined }, { option: 'sample', cents: 26790, currency: 'GBP', method: 'bank_transfer', reference: 'INV-204', reason: '', paidOn: undefined }); assert.match(payment.p_data.paidOn, /^\d{4}-\d\d-\d\d$/);
  await wait(page, /Paid directly/); await wait(page, /Bank transfer · INV-204/); await shot(page, '2-paid');

  // The app draws its own lists, calendar and confirm box outside the window; each must work by mouse and keyboard and leave the window open.
  const paid = page; page = await open('Ecru heavyweight tee'); await start(page); await page.locator('.od-skip-steps').waitFor(); await pick(page, 'payment');
  const key = async name => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: { Escape: 27, Enter: 13, ArrowDown: 40 }[name] }); };
  const gone = selector => page.locator(selector).waitFor({ state: 'detached' }), option = page.locator('.od-skip-form select').first(), method = page.locator('.od-skip-pair select');
  await option.click(); await page.locator('.se-menu').waitFor();
  // Only the visible part: a full-page picture resizes the page, which closes the list.
  if (shots) await fs.writeFile(shots + '/5-list.png', Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  assert.equal(await page.evaluate("document.querySelector('.se-item').dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40}))"), true, 'the mouse wheel scrolls the list');
  await page.locator('.se-item[data-i="1"]').click(); await gone('.se-menu'); assert.equal(await option.inputValue(), 'sample', 'a mouse click picks an option');
  await method.click(); await page.locator('.se-item[data-i="2"]').click(); await gone('.se-menu'); assert.equal(await method.inputValue(), 'cash');
  await method.click(); await page.locator('.se-menu').waitFor(); await key('ArrowDown'); await key('Enter'); await gone('.se-menu'); assert.equal(await method.inputValue(), 'card', 'the keyboard picks an option');
  await method.click(); await page.locator('.se-menu').waitFor(); await key('Escape'); await gone('.se-menu'); await page.locator('.od-skip').waitFor();
  const date = page.locator('.od-skip-pair input[type=date]'); await date.click(); await page.locator('.nu-cal').waitFor(); await page.locator('.nu-cal-head button[aria-label="Previous month"]').click();
  await page.locator('.nu-cal-grid button:nth-of-type(15)').click(); await gone('.nu-cal'); assert.ok(await date.inputValue() < new Date().toISOString().slice(0, 8), 'a mouse click picks a day');
  await date.click(); await page.locator('.nu-cal').waitFor(); await key('Escape'); await gone('.nu-cal'); await page.locator('.od-skip').waitFor();
  await page.evaluate("import('/src/app/components/NativeUiLayers.tsx').then(ui=>{ui.askToConfirm('Sure?').then(yes=>{window.__sure=yes});return true})");
  await page.locator('.nu-confirm').waitFor(); await new Promise(done => setTimeout(done, 100)); assert.equal(await page.evaluate("Boolean(document.activeElement.closest('.nu-confirm'))"), true, 'the confirm box keeps the focus');
  await page.locator('.nu-confirm .nu-primary').click(); await gone('.nu-confirm'); assert.equal(await page.evaluate('window.__sure'), true);
  await page.locator('.od-skip-check input').click(); assert.equal(await blocked(page), false, 'the form is ready using clicks alone'); await key('Escape'); await closed(page);

  // The order paid above can then skip its quality check, which needs a reason.
  page = paid;
  await start(page); await page.locator('.od-skip-form').waitFor(); assert.equal(await blocked(page), true);
  await page.getByLabel('Reason').fill('Checked at the factory'); await shot(page, '3-quality'); await send(page).click(); await closed(page);
  assert.deepEqual((await saved(page)).at(-1).p_data, { reason: 'Checked at the factory' });
  await start(page); await wait(page, /Mark it as sent on the Shipping tab/);

  // Production without payment, on a phone and in Portuguese.
  page = await open('Ecru heavyweight tee', { language: 'pt', size: { width: 390, height: 844 } }); await start(page); await page.locator('.od-skip-steps').waitFor(); await pick(page, 'release');
  await page.locator('.od-skip-form select').selectOption('bulk-1'); await page.locator('.od-skip textarea').fill('Paga na entrega'); await wait(page, /Iniciar a produção sem pagamento/); await shot(page, '4-phone');
  assert.ok(await page.evaluate("(()=>{const box=document.querySelector('.od-skip').getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth})()"), 'fits a phone');
  assert.doesNotMatch(await page.evaluate("document.querySelector('.od-skip').innerText"), /adminOrderDetail\.|\{\{|undefined/);
  await send(page).click(); await closed(page); assert.deepEqual((await saved(page))[0].p_data, { reason: 'Paga na entrega', option: 'bulk-1' });

  // Refusals and failures stay on screen; an order without a price says what to do.
  page = await open('Ecru heavyweight tee', { fixture: { errors: { admin_skip_order_stage: 'The price has changed. Refresh and check the amount again' } } }); await start(page); await page.locator('.od-skip-steps').waitFor(); await pick(page, 'release');
  await page.locator('.od-skip-form select').selectOption('sample'); await page.locator('.od-skip textarea').fill('Agreed'); await send(page).click(); await wait(page, /The price has changed/); assert.equal(await blocked(page), false);
  page = await open('Ecru heavyweight tee', { fixture: { errors: { admin_order_stage_options: 'relation missing' } } }); await start(page); await wait(page, /next steps could not be loaded/);
  page = await open('Navy joggers'); await start(page); await wait(page, /needs a price first/);
  console.log('PASS move order on: direct payment, quality check, start without payment, phone, Portuguese, refusals, load failure and nothing to skip.');
} finally { await browser?.close(); await server.close(); }
