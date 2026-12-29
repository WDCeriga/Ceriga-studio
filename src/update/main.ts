import '@fontsource-variable/inter/index.css';
import './update.css';
import { shrinkPhoto } from '../app/lib/shrinkPhoto';
import { LANGUAGES, pickLanguage, REASONS, TEXT, type Words } from './text';

/** One order on a phone, opened from a private link: on track, delayed or photos. No sign-in, no app. */
type Order = { title: string; code: string; units: number | null; sample: boolean | null; due: string | null; expected: string | null; stage: string; canReport: boolean; version: number; sentAt: string | null; sentKind: 'onTrack' | 'delayed' | 'photos' | null; picture: string | null; photos: string[] };
type Reason = keyof typeof REASONS;

const env = import.meta.env as Record<string, string | undefined>;
const base = (env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
const LANGUAGE = 'ceriga-update-language', MAX = 6;
const memory = { get: () => { try { return localStorage.getItem(LANGUAGE); } catch { return null; } }, set: (value: string) => { try { localStorage.setItem(LANGUAGE, value); } catch { /* Private windows have no memory. */ } } };

const page = document.getElementById('page')!;
const s = {
  token: location.hash.slice(1), language: pickLanguage(memory.get(), navigator.languages ?? [navigator.language]), order: null as Order | null,
  failure: '' as '' | 'closed' | 'offline', panel: '' as '' | 'delayed' | 'photos', languages: false, busy: false, error: '' as '' | keyof Words, done: '' as '' | 'onTrack' | 'delayed' | 'photos',
  reason: '' as Reason | '', words: '', date: '', picked: [] as { file: Blob; url: string }[],
};
const w = (word: keyof Words, values: Record<string, string | number> = {}) => (TEXT[s.language][word] ?? TEXT.en[word]).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
const plus = (iso: string, days: number) => new Date(Date.parse(iso + 'T00:00Z') + days * 864e5).toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString('en-CA');
const day = (iso: string, long = false) => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString(s.language === 'en' ? 'en-GB' : s.language, { day: 'numeric', month: long ? 'long' : 'short', ...(long && { weekday: 'short' }) });
/** The first day that is later than what is promised now, and not in the past. */
const earliest = () => { const now = today(), next = s.order?.expected ? plus(s.order.expected, 1) : now; return next > now ? next : now; };

async function ask(body: FormData | Record<string, unknown>): Promise<void> {
  const form = body instanceof FormData;
  if (form) body.set('token', s.token); else body.token = s.token;
  let answer: Response, data: { order?: Order; error?: string };
  try {
    answer = await fetch(base + '/functions/v1/order-update', { method: 'POST', headers: { apikey: key, ...(!form && { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) });
    data = await answer.json();
  } catch { throw 'offline'; }
  if (!answer.ok || !data.order) throw data.error ?? 'failed';
  s.order = data.order;
}

/** Builds an element. Text is always set as text, never as markup. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { on?: () => void; aria?: Record<string, string>; data?: Record<string, string> } = {}, ...children: (Node | string | null | false | undefined)[]) {
  const { on, aria, data, ...rest } = props, node = document.createElement(tag);
  Object.assign(node, rest);
  if (tag === 'button') (node as HTMLButtonElement).type = 'button';
  for (const [name, value] of Object.entries(aria ?? {})) node.setAttribute('aria-' + name, value);
  for (const [name, value] of Object.entries(data ?? {})) node.dataset[name] = value;
  if (on) node.addEventListener('click', on);
  node.append(...children.filter((child): child is Node | string => Boolean(child)));
  return node;
}
const ICONS = { check: 'M5 12.5l4.5 4.5L19 7.5', clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', close: 'M6 6l12 12M18 6L6 18', minus: 'M6 12h12', plus: 'M12 6v12M6 12h12' };
function icon(name: keyof typeof ICONS) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
}

const set = (change: Partial<typeof s>) => { Object.assign(s, change); draw(); };
async function run(step: () => Promise<void>, done: typeof s.done) {
  if (s.busy) return;
  set({ busy: true, error: '', done: '' });
  try {
    await step();
    s.picked.forEach(photo => URL.revokeObjectURL(photo.url));
    set({ busy: false, done, panel: '', reason: '', words: '', date: '', picked: [] });
    scrollTo({ top: 0, behavior: 'smooth' });
  } catch (code) {
    if (code === 'closed') return set({ busy: false, failure: 'closed' });
    // Somebody else moved the order on: show how it stands now before sending again.
    if (code === 'changed') await ask({ action: 'open' }).catch(() => undefined);
    set({ busy: false, error: typeof code === 'string' && code in TEXT.en ? code as keyof Words : 'failed' });
  }
}
const load = async () => {
  set({ failure: '' });
  if (!/^[0-9a-f]{64}$/.test(s.token)) return set({ failure: 'closed' });
  try { await ask({ action: 'open' }); draw(); } catch (code) { set({ failure: code === 'closed' ? 'closed' : 'offline' }); }
};
async function choose(files: File[]) {
  const room = MAX - s.picked.length, images = files.filter(file => file.type.startsWith('image/'));
  if (!images.length) return;
  set({ busy: true, error: images.length > room ? 'photo' : '', panel: 'photos', done: '' });
  for (const file of images.slice(0, room)) {
    try { const small = await shrinkPhoto(file); s.picked.push({ file: small, url: URL.createObjectURL(small) }); } catch { s.error = 'photo'; }
  }
  set({ busy: false });
}

function photoInput() {
  const input = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  input.addEventListener('change', () => { const files = [...(input.files ?? [])]; input.value = ''; void choose(files); });
  return input;
}

function top() {
  const menu = s.languages && el('div', { className: 'languages', aria: { label: w('language') } }, ...Object.entries(LANGUAGES).map(([code, name]) =>
    el('button', { lang: code, aria: { pressed: String(code === s.language) }, on: () => { memory.set(code); set({ language: code, languages: false }); } }, name)));
  return el('header', { className: 'top' }, el('img', { src: '/favicon.svg', alt: 'Ceriga', width: 26, height: 26 }),
    el('button', { className: 'language', aria: { expanded: String(s.languages), label: w('language') }, on: () => set({ languages: !s.languages }) }, LANGUAGES[s.language]), menu);
}

function summary(order: Order) {
  return el('section', { className: 'order' }, order.picture && el('img', { className: 'picture', src: order.picture, alt: '' }),
    el('div', {}, el('h1', {}, order.title), el('p', {}, [order.code, order.units && w('pieces', { n: order.units }), order.sample && w('sample')].filter(Boolean).join(' · ')),
      el('dl', {}, ...([[w('due'), order.expected ?? order.due ? day((order.expected ?? order.due)!) : '—'], [w('now'), w((order.stage in TEXT.en ? order.stage : 'preparation') as keyof Words)]] as const).map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))))));
}

function delayPanel() {
  const first = earliest(), from = s.order?.expected && s.order.expected >= today() ? s.order.expected : today();
  if (!s.date || s.date < first) s.date = plus(from, 3) < first ? first : plus(from, 3);
  const words = el('input', { value: s.words, maxLength: 200, placeholder: w('other'), aria: { label: w('other') } });
  words.addEventListener('input', () => { s.words = words.value; if (s.reason) { s.reason = ''; group.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', 'false')); } send.disabled = s.busy || s.words.trim().length < 3; });
  const group = el('div', { className: 'chips', aria: { label: w('why') } }, ...(Object.keys(REASONS) as Reason[]).map(reason => el('button', { aria: { pressed: String(s.reason === reason) }, on: () => set({ reason, words: '' }) }, w(reason))));
  const send = el('button', { className: 'main', disabled: s.busy || !(s.reason || s.words.trim().length >= 3), on: () => void run(() => ask({ action: 'report', version: s.order!.version, date: s.date, reason: s.reason ? REASONS[s.reason] : s.words.trim() }), 'delayed') }, w(s.busy ? 'sending' : 'send'));
  return el('section', { className: 'panel' }, el('h2', {}, w('why')), group, words, el('h2', {}, w('newDate')),
    el('div', { className: 'stepper' }, el('button', { disabled: s.date <= first, aria: { label: w('earlier') }, on: () => set({ date: plus(s.date, -1) }) }, icon('minus')), el('strong', { aria: { live: 'polite' } }, day(s.date, true)), el('button', { aria: { label: w('oneLater') }, on: () => set({ date: plus(s.date, 1) }) }, icon('plus'))),
    el('div', { className: 'chips jumps' }, ...[3, 7, 14, 21].map(n => el('button', { disabled: plus(from, n) < first, aria: { pressed: String(s.date === plus(from, n)) }, on: () => set({ date: plus(from, n) }) }, w('later', { n })))),
    el('p', { className: 'note' }, w('seen')), problem(), send, el('button', { className: 'plain', disabled: s.busy, on: () => set({ panel: '', error: '' }) }, w('cancel')));
}

function photoPanel() {
  const input = photoInput();
  return el('section', { className: 'panel' }, el('h2', {}, w('addPhotos')), el('div', { className: 'photos' },
    ...s.picked.map(photo => el('figure', {}, el('img', { src: photo.url, alt: '' }), el('button', { disabled: s.busy, aria: { label: w('remove') }, on: () => { URL.revokeObjectURL(photo.url); const picked = s.picked.filter(item => item !== photo); set({ picked, panel: picked.length ? 'photos' : '', error: '' }); } }, icon('close')))),
    s.picked.length < MAX && el('button', { className: 'more', disabled: s.busy, aria: { label: w('more') }, on: () => input.click() }, icon('plus')), input),
    el('p', { className: 'note' }, w('photosSeen')), problem(),
    el('button', { className: 'main', disabled: s.busy || !s.picked.length, on: () => void run(() => { const form = new FormData(); s.picked.forEach((photo, at) => form.append('photo', photo.file, at + '.jpg')); return ask(form); }, 'photos') }, w(s.busy ? 'sending' : 'send')),
    el('button', { className: 'plain', disabled: s.busy, on: () => { s.picked.forEach(photo => URL.revokeObjectURL(photo.url)); set({ panel: '', picked: [], error: '' }); } }, w('cancel')));
}
const problem = () => s.error && el('p', { className: 'problem', role: 'alert' }, w(s.error));

function choices(order: Order) {
  const input = photoInput(), passed = Boolean(order.expected && order.expected < today()), answered = !passed && (s.done === 'onTrack' || s.done === 'delayed');
  return el('section', { className: 'choices' }, !answered && el('h2', {}, !order.canReport ? w('checking') : passed || !order.expected ? w('passed') : w('ask', { date: day(order.expected) })), problem(),
    order.canReport && !passed && !answered && order.expected && el('button', { className: 'big good', disabled: s.busy, on: () => void run(() => ask({ action: 'report', version: order.version }), 'onTrack') }, icon('check'), w(s.busy ? 'sending' : 'onTrack')),
    order.canReport && el('button', { className: 'big', disabled: s.busy, on: () => set({ panel: 'delayed', done: '', error: '' }) }, icon('clock'), w('delayed')),
    el('button', { className: 'big', disabled: s.busy, on: () => input.click() }, icon('camera'), w('addPhotos')), input,
    order.sentAt && order.sentKind && el('p', { className: 'note' }, `${w('last')}: ${w(order.sentKind === 'photos' ? 'photos' : order.sentKind)}, ${day(order.sentAt)}`));
}

function draw() {
  document.documentElement.lang = s.language;
  page.setAttribute('aria-busy', String(!s.order && !s.failure));
  const { order } = s, parts: (Node | false | '')[] = [top()];
  if (s.failure) parts.push(el('section', { className: 'empty' }, el('h1', {}, w(s.failure)), s.failure === 'closed' ? el('p', {}, w('closedText')) : el('button', { className: 'main', on: () => void load() }, w('retry'))));
  else if (!order) parts.push(el('div', { className: 'waiting' }));
  else parts.push(s.done && el('p', { className: 'sent', role: 'status' }, icon('check'), s.done === 'onTrack' ? w('sentOnTrack') : s.done === 'photos' ? w('sentPhotos') : w('sentDelayed', { date: order.expected ? day(order.expected) : '' })),
    summary(order), s.panel === 'delayed' ? delayPanel() : s.panel === 'photos' ? photoPanel() : choices(order),
    !s.panel && order.photos.length > 0 && el('section', { className: 'panel' }, el('h2', {}, w('photos')), el('div', { className: 'photos' }, ...order.photos.map(url => el('figure', {}, el('img', { src: url, alt: '', loading: 'lazy' }))))));
  page.replaceChildren(...parts.filter((part): part is Node => Boolean(part)));
}

window.addEventListener('hashchange', () => { s.token = location.hash.slice(1); set({ order: null, panel: '', done: '', error: '' }); void load(); });
// Coming back to the page after a while shows how the order stands now, unless something is half written.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && s.order && !s.panel && !s.busy) void ask({ action: 'open' }).then(draw, () => undefined); });
draw(); void load();
