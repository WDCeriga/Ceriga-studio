import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * A small browser driver for UI tests. It talks to the installed Edge or Chrome directly, so tests need no
 * extra package. The method names follow Playwright for the few things these tests use.
 */
const PROGRAMS = [process.env.CERIGA_TEST_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
export const browserProgram = () => PROGRAMS.find(file => file && existsSync(file));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Runs in the page: turns a list of locator steps into elements. */
function resolveInPage(steps) {
  const tidy = text => (text ?? '').replace(/\s+/g, ' ').trim();
  const seen = element => element.checkVisibility({ visibilityProperty: true }) || element.matches('option,input[type=file]');
  const matches = (text, want) => !want ? true : want.regex ? new RegExp(want.regex, want.flags).test(tidy(text)) : want.exact ? tidy(text) === want.text : tidy(text).toLowerCase().includes(want.text.toLowerCase());
  const labelText = element => { const label = element.labels?.[0]; if (!label) return ''; const copy = label.cloneNode(true); copy.querySelectorAll('input,select,textarea').forEach(control => control.remove()); return copy.textContent; };
  const nameOf = element => element.getAttribute('aria-label') ?? (tidy(labelText(element)) || element.textContent);
  const roles = { button: 'button,[role=button]', heading: 'h1,h2,h3,h4,h5,h6', navigation: 'nav', combobox: 'select', switch: '[role=switch]', alert: '[role=alert]', link: 'a[href]' };
  let found = [document];
  for (const step of steps) {
    const inside = selector => [...new Set(found.flatMap(scope => [...scope.querySelectorAll(selector)]))].filter(seen);
    if (step.kind === 'first') found = found.slice(0, 1);
    else if (step.kind === 'css') found = inside(step.selector).filter(element => matches(element.textContent, step.name));
    else if (step.kind === 'role') found = inside(step.level ? 'h' + step.level : roles[step.role]).filter(element => matches(nameOf(element), step.name));
    else if (step.kind === 'label') found = inside('input,select,textarea,[role=group]').filter(element => matches(element.getAttribute('aria-label') ?? labelText(element), step.name));
    else if (step.kind === 'text') found = inside('body *').filter(element => !element.matches('script,style,option') && matches(element.textContent, step.name) && ![...element.children].some(child => matches(child.textContent, step.name)));
  }
  return found;
}
const RESOLVE = `(${resolveInPage.toString()})`;
const wanted = (name, exact) => name === undefined ? undefined : name instanceof RegExp ? { regex: name.source, flags: name.flags } : { text: name, exact: !!exact };

class Locator {
  constructor(page, steps) { this.page = page; this.steps = steps; }
  add(step) { return new Locator(this.page, [...this.steps, step]); }
  getByRole(role, { name, exact, level } = {}) { return this.add({ kind: 'role', role, level, name: wanted(name, exact) }); }
  getByLabel(name, { exact } = {}) { return this.add({ kind: 'label', name: wanted(name, exact) }); }
  getByText(name, { exact } = {}) { return this.add({ kind: 'text', name: wanted(name, exact) }); }
  locator(selector, { hasText } = {}) { return this.add({ kind: 'css', selector, name: wanted(hasText) }); }
  first() { return this.add({ kind: 'first' }); }
  describe() { return JSON.stringify(this.steps); }
  run(body, argument) { return this.page.evaluate(`((all, value) => { ${body} })(${RESOLVE}(${JSON.stringify(this.steps)}), ${JSON.stringify(argument ?? null)})`); }
  count() { return this.run('return all.length;'); }
  async until(check, what, timeout = this.page.timeout) {
    const end = Date.now() + timeout;
    for (;;) {
      const result = await check().catch(error => { if (/context|navigat|Cannot find/i.test(error.message)) return undefined; throw error; });
      if (result) return result;
      if (Date.now() > end) throw new Error(`Timed out: ${what} ${this.describe()}\nPage: ${(await this.page.evaluate('document.body.innerText').catch(() => '')).slice(0, 1500)}`);
      await pause(40);
    }
  }
  waitFor({ state = 'visible', timeout } = {}) { return this.until(async () => state === 'detached' ? await this.count() === 0 : await this.count() > 0, 'waiting for ' + state, timeout); }
  /** Clicks with the mouse at the element's centre, so a covered or disabled control fails as it would for a person. */
  async click() {
    const point = await this.until(() => this.run(`if (all.length > 1) throw Error('More than one match: ' + all.map(x => x.outerHTML.slice(0, 90)).join(' | '));
      const e = all[0]; if (!e || e.disabled) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
      const old = e.__spot; e.__spot = x + ',' + y; return old === e.__spot && top && (e.contains(top) || top.contains(e)) ? { x, y } : null;`), 'clicking');
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await this.page.send('Input.dispatchMouseEvent', { type, ...point, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  }
  async check() { await this.click(); await this.until(() => this.run('return all[0]?.checked;'), 'checking'); }
  /** Sets the value the way React listens for it. */
  async fill(value) { await this.until(() => this.run(`const e = all[0]; if (!e || e.disabled) return false; e.focus(); const p = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, value); e.dispatchEvent(new Event('input', { bubbles: true })); e.blur(); return true;`, value), 'filling'); }
  async selectOption(value) { await this.until(() => this.run(`const e = all[0]; if (!e || e.disabled || ![...e.options].some(o => o.value === value && !o.disabled)) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, value); e.dispatchEvent(new Event('change', { bubbles: true })); return true;`, value), 'selecting ' + value); }
  async setInputFiles(files) {
    const list = [files].flat().map(file => ({ name: file.name, type: file.mimeType, data: file.buffer.toString('base64') }));
    await this.until(() => this.run(`const e = all[0]; if (!e) return false; const t = new DataTransfer(); for (const f of value) t.items.add(new File([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], f.name, { type: f.type })); e.files = t.files; e.dispatchEvent(new Event('change', { bubbles: true })); return true;`, list), 'choosing files');
  }
  async inputValue() { await this.waitFor(); return this.run('return all[0].value;'); }
  async innerText() { await this.waitFor(); return this.run('return all[0].innerText;'); }
  async isDisabled() { await this.waitFor(); return this.run('return all[0].disabled;'); }
}

class Page extends Locator {
  constructor(session, context) { super(null, []); this.page = this; this.session = session; this.context = context; this.timeout = 15000; this.errors = []; }
  send(method, params = {}) { return this.session.send(method, params); }
  async evaluate(code, argument) {
    const expression = typeof code === 'function' ? `(${code.toString()})(${JSON.stringify(argument ?? null)})` : code;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  addInitScript(code, argument) { return this.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${code.toString()})(${JSON.stringify(argument ?? null)});` }); }
  async goto(url) { const { errorText } = await this.send('Page.navigate', { url }); if (errorText) throw new Error(errorText + ' ' + url); }
  async screenshot({ path: file }) {
    const { cssContentSize: size } = await this.send('Page.getLayoutMetrics');
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, 6000), scale: 1 } });
    await writeFile(file, Buffer.from(data, 'base64'));
  }
  close() { return this.session.browser.send('Target.disposeBrowserContext', { browserContextId: this.context }); }
}

export async function launchBrowser() {
  const program = browserProgram(); if (!program) throw new Error('Install Edge or Chrome, or set CERIGA_TEST_BROWSER, to run this test.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'ceriga-ui-test-'));
  const child = spawn(program, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', 'about:blank'], { stdio: 'ignore' });
  let address; const end = Date.now() + 30000;
  while (!address) { if (Date.now() > end) { child.kill(); throw new Error('The test browser did not start.'); } await pause(60); const [port, route] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n'); if (route) address = 'ws://127.0.0.1:' + port + route; }
  const socket = new WebSocket(address); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map(), pages = new Map(); let last = 0;
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++last; waiting.set(id, { resolve, reject, method }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data), page = pages.get(message.sessionId);
    if (message.id) { const { resolve, reject, method } = waiting.get(message.id); waiting.delete(message.id); if (message.error) reject(new Error(method + ': ' + message.error.message)); else resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown') page?.errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    else if (message.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId).catch(() => undefined);
  };
  return {
    async newPage({ width = 1360, height = 900 } = {}) {
      const { browserContextId } = await send('Target.createBrowserContext'), { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = new Page({ browser: { send }, send: (method, params) => send(method, params, sessionId) }, browserContextId); pages.set(sessionId, page);
      await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      return page;
    },
    async close() {
      const gone = new Promise(resolve => child.once('exit', resolve));
      await send('Browser.close').catch(() => child.kill()); await Promise.race([gone, pause(5000)]); if (child.exitCode === null) child.kill();
      await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }).catch(() => undefined); // Only this test's own temporary profile.
    },
  };
}
