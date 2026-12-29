// The phone page of one order (update.html) in a real browser. The service is replaced completely: nothing leaves this computer.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from './support/browser.mjs';

const shots = process.env.CERIGA_UPDATE_SHOTS, TOKEN = 'a'.repeat(64);
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
const said = (iso, locale = 'en-GB') => new Date(iso + 'T12:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' });
const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0], browser = await chromium.launch({ channel: 'msedge' });
const picture = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#8a8f86" d="M11 6 6 9 3 24l5 1 1-8v11h14V17l1 8 5-1-3-15-5-3c-2-3-8-3-10 0Z"/></svg>');
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, locale: 'en-IE' }), sent = [], problems = [];
  page.on('pageerror', error => problems.push(error.message));
  let order = { title: 'Hoodie', code: 'ORD-3EAE7407', units: 1, sample: true, due: day(10), expected: day(10), stage: 'preparation', canReport: true, version: 0, sentAt: null, sentKind: null, picture, photos: [] }, refuse = '';
  const started = Date.now();
  await page.route('**/functions/v1/order-update', async route => {
    const request = route.request(), form = (request.headers()['content-type'] ?? '').startsWith('multipart'), body = form ? { action: 'photos', raw: request.postDataBuffer().toString('latin1') } : request.postDataJSON();
    if (body.action !== 'open') sent.push(body);
    const answer = (status, json) => route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } });
    if (refuse) { const error = refuse; if (body.action !== 'open') refuse = ''; return answer(400, { error }); }
    if (body.action === 'report') order = { ...order, version: order.version + 1, expected: body.date ?? order.expected, sentAt: new Date().toISOString(), sentKind: body.date ? 'delayed' : 'onTrack' };
    if (body.action === 'photos') order = { ...order, photos: [picture, ...order.photos], sentAt: new Date().toISOString(), sentKind: 'photos' };
    return answer(200, { order });
  });
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: true }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' fits the phone'); };
  const button = name => page.getByRole('button', { name, exact: true }), see = text => page.getByText(text).first().waitFor({ timeout: 15000 });

  await page.goto(base + 'update.html#' + TOKEN);
  await see(`Will it be ready by ${said(day(10))}?`); await shot('1-open');
  assert.ok((await page.locator('.big').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))).every(height => height >= 56), 'big buttons');
  await button('On track').click(); await see('Sent. Thank you.'); assert.deepEqual(sent.pop(), { action: 'report', version: 0, token: TOKEN }); assert.equal(await button('On track').count(), 0, 'answered once is enough'); await shot('2-sent');

  await button('Delayed').click();
  assert.ok(await button('Send').isDisabled(), 'a delay needs a reason');
  await button('Fabric is late').click(); await button('+7 days').click(); await button('One day later').click(); await shot('3-delayed');
  await button('Send').click(); await see(`Sent. The new date is ${said(day(18))}.`);
  assert.deepEqual(sent.pop(), { action: 'report', version: 1, date: day(18), reason: 'The fabric is arriving late', token: TOKEN });
  await button('Delayed').click(); refuse = 'words'; await page.getByLabel('Or write it, in English if you can').fill('Call 0871234567'); await button('Send').click(); await see('without phone numbers'); sent.pop();
  assert.equal(await page.getByLabel('Or write it, in English if you can').inputValue(), 'Call 0871234567'); await button('Cancel').click();

  const jpeg = Buffer.from(await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 3000; canvas.height = 2000; canvas.getContext('2d').fillRect(0, 0, 1500, 2000); return canvas.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
  await page.locator('input[type=file]').setInputFiles([{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg }, { name: 'b.jpg', mimeType: 'image/jpeg', buffer: jpeg }]);
  await page.locator('.photos figure').nth(1).waitFor(); await shot('4-photos');
  await button('Remove photo').first().click(); assert.equal(await page.locator('.photos figure').count(), 1);
  await button('Send').click(); await see('Photos sent. Thank you.');
  const upload = sent.pop(); assert.equal((upload.raw.match(/filename="/g) ?? []).length, 1); assert.ok(upload.raw.includes(TOKEN)); await shot('5-photos-sent');
  console.log('PASS on track, delayed with a reason and date, and photos are each a few taps and send exactly that.');

  await page.getByRole('button', { name: 'Language' }).click(); await page.getByRole('button', { name: '中文' }).click(); await see('按时'); await shot('6-chinese');
  await page.reload(); await see('延迟'); assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
  await page.getByRole('button', { name: '语言' }).click(); await page.getByRole('button', { name: 'English' }).click(); await see('On track');
  const { TEXT } = await server.ssrLoadModule('/src/update/text.ts');
  for (const [language, words] of Object.entries(TEXT)) for (const [key, text] of Object.entries(TEXT.en)) assert.deepEqual((words[key] ?? '').match(/\{\w+\}/g), text.match(/\{\w+\}/g), language + ' ' + key + (words[key] ? '' : ' is missing'));
  for (const language of ['tr', 'pt', 'es', 'fr']) { await page.evaluate(value => localStorage.setItem('ceriga-update-language', value), language); await page.reload(); await page.locator('.big').first().waitFor(); await page.locator('.big').nth(1).click(); await shot('7-' + language); }
  await page.evaluate(() => localStorage.setItem('ceriga-update-language', 'en'));

  order = { ...order, expected: day(-1) }; await page.reload(); await see('The date has passed'); assert.equal(await button('On track').count(), 0);
  await button('Delayed').click(); assert.ok(await page.locator('.stepper strong').textContent()); await button('Cancel').click();
  order = { ...order, canReport: false }; await page.reload(); await see('with Ceriga for checking'); assert.equal(await button('Delayed').count(), 0); await shot('8-checking');
  refuse = 'closed'; await page.reload(); await see('no longer active'); await shot('9-closed'); refuse = '';
  await page.goto(base + 'update.html'); await see('no longer active');
  assert.deepEqual(problems, []); void started;
  console.log('PASS six languages, a passed date, an order in checking and a closed link are all explained.');
} finally { await browser.close(); await server.close(); }
