import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { activeLocale, translateInterface as t, useCerigaTranslation } from '../i18n/i18n';
import { noteColour } from '../lib/recentColours';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import '../../styles/native-ui.css';
import { detectBuilderDevice } from './builder/shell/builderDevice';
import { useEscapeFirst, useKeepPopupsOverDialogs } from './overDialogs';

/**
 * The app's own versions of the bits browsers draw themselves, mounted once at the root so every page gets them:
 * tooltips (title attributes), required-field messages, the date calendar, the colour picker and confirm dialogs.
 * Each one works through the real element and real events, so page code doesn't change. data-native opts out.
 */
export function NativeUiLayers() {
  useKeepPopupsOverDialogs();
  return <><TooltipLayer /><ValidationLayer /><DateLayer /><ColourLayer /><ConfirmLayer /></>;
}

/** True unless the latest press was a finger, so touch-screen laptops still get our popups for mouse clicks. */
let lastTouch = false;
if (typeof document !== 'undefined') document.addEventListener('pointerdown', event => { lastTouch = event.pointerType === 'touch'; }, true);
const fine = () => !lastTouch;
const optedOut = (el: Element) => Boolean(el.closest('[data-native]'));

/** Sets an input's value the way typing would, so React onChange and forms see it. */
function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, value); else input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Places a floating box next to an anchor: below (or above when there isn't room), kept on screen. */
function place(anchor: DOMRect, box: { width: number; height: number }, prefer: 'above' | 'below', gap = 6) {
  const m = 8, roomAbove = anchor.top - gap - m, roomBelow = window.innerHeight - anchor.bottom - gap - m;
  const above = prefer === 'above' ? (roomAbove >= box.height || roomAbove > roomBelow) : !(roomBelow >= box.height || roomBelow >= roomAbove);
  const top = above ? anchor.top - gap - box.height : anchor.bottom + gap;
  const left = Math.min(Math.max(m, anchor.left + anchor.width / 2 - box.width / 2), window.innerWidth - box.width - m);
  return { top: Math.max(m, top), left, above };
}

/* ───────────── Tooltips: title="…" becomes the app's tooltip ───────────── */

/** The Builder and the customer shell run their own tooltips (BuilderTooltips); this layer covers everything else. */
const OWN_TOOLTIPS = '.ceriga-builder-shell, .cx-shell';

function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; rect: DOMRect } | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const shownAt = useRef(0);
  const current = useRef<Element | null>(null);

  useEffect(() => {
    // Move the title into data-nu-tip the first time an element is reached, so the browser tooltip never appears.
    const adopt = (el: Element) => {
      const text = el.getAttribute('title');
      if (text == null || el.closest(OWN_TOOLTIPS)) return;
      el.removeAttribute('title');
      if (!text.trim()) return;
      el.setAttribute('data-nu-tip', text);
      const named = el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby');
      if (!named && !(el.textContent ?? '').trim()) el.setAttribute('aria-label', text);
      else if (!named && (el.textContent ?? '').trim() !== text.trim() && !el.hasAttribute('aria-description')) el.setAttribute('aria-description', text);
    };
    const find = (target: EventTarget | null) => {
      let el = target instanceof Element ? target : null;
      while (el && el !== document.body) {
        if (el.hasAttribute('title')) adopt(el);
        if (el.hasAttribute('data-nu-tip')) return optedOut(el) || el.closest(OWN_TOOLTIPS) ? null : el;
        el = el.parentElement;
      }
      return null;
    };
    const hide = () => { window.clearTimeout(timer.current); if (current.current) shownAt.current = Date.now(); current.current = null; setTip(null); };
    const show = (el: Element, delay: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        current.current = el;
        setTip({ text: el.getAttribute('data-nu-tip') ?? '', rect: el.getBoundingClientRect() });
      }, delay);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const el = find(event.target);
      if (el === current.current) return;
      if (!el) { hide(); return; }
      // Moving between tooltipped controls shows the next one straight away.
      show(el, current.current || Date.now() - shownAt.current < 400 ? 60 : 500);
    };
    const focus = (event: FocusEvent) => {
      const el = find(event.target);
      if (el && (el as HTMLElement).matches?.(':focus-visible')) show(el, 300);
    };
    // Strip titles inside newly added content too, before the browser can show them on a quick hover.
    const strip = () => document.querySelectorAll('[title]').forEach(adopt);
    strip();
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof Element) adopt(record.target);
        else record.addedNodes.forEach(node => { if (node instanceof Element) { if (node.hasAttribute('title')) adopt(node); node.querySelectorAll('[title]').forEach(adopt); } });
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
    document.addEventListener('pointerover', over, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('focusout', hide, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('wheel', hide, { passive: true, capture: true });
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('focusout', hide, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('wheel', hide, true);
      window.clearTimeout(timer.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !box.current) { setPos(null); return; }
    const r = box.current.getBoundingClientRect();
    const p = place(tip.rect, { width: r.width, height: r.height }, 'above');
    setPos({ top: p.top, left: p.left });
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div ref={box} className="nu-tip" role="tooltip" style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}>{tip.text}</div>,
    document.body,
  );
}

/* ───────────── Required fields: the app's message instead of the browser bubble ───────────── */

type FieldEl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
function ValidationLayer() {
  const [msg, setMsg] = useState<{ el: FieldEl; text: string } | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(false);

  useEffect(() => {
    const onInvalid = (event: Event) => {
      const el = event.target as FieldEl;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || optedOut(el)) return;
      event.preventDefault();
      // Only the first invalid field of one submit gets the message, like the browser.
      if (shown.current) return;
      shown.current = true;
      requestAnimationFrame(() => { shown.current = false; });
      let text = el.validationMessage;
      const hint = el.getAttribute('data-nu-tip');
      if (hint && el.validity.patternMismatch) text = `${text} ${hint}`;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      window.setTimeout(() => setMsg({ el, text }), 120);
    };
    document.addEventListener('invalid', onInvalid, true);
    return () => document.removeEventListener('invalid', onInvalid, true);
  }, []);

  useEffect(() => {
    if (!msg) return;
    const close = () => setMsg(null);
    const onInput = (event: Event) => { if (event.target === msg.el) close(); };
    const t = window.setTimeout(close, 6000);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [msg]);

  useLayoutEffect(() => {
    if (!msg || !box.current) { setPos(null); return; }
    const anchor = msg.el.getBoundingClientRect(), r = box.current.getBoundingClientRect();
    const top = anchor.bottom + 6 + r.height > window.innerHeight - 8 ? anchor.top - 6 - r.height : anchor.bottom + 6;
    setPos({ top, left: Math.min(Math.max(8, anchor.left), window.innerWidth - r.width - 8) });
  }, [msg]);

  if (!msg) return null;
  return createPortal(
    <div ref={box} className="nu-invalid" role="alert" style={pos ?? { visibility: 'hidden', top: 0, left: 0 }}><i aria-hidden="true" />{msg.text}</div>,
    document.body,
  );
}

/* ───────────── Dates: the app's calendar instead of the browser's ───────────── */

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (value: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Monday first, in the site's language. 1 January 2024 was a Monday. */
const weekdays = (style: 'short' | 'long') => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(activeLocale(), { weekday: style }));

function DateLayer() {
  useCerigaTranslation();
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const [cursor, setCursor] = useState(() => new Date());
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const open = useCallback((el: HTMLInputElement) => {
    setCursor(parse(el.value) ?? parse(el.min) ?? new Date());
    setInput(el);
  }, []);
  const close = useCallback(() => setInput(null), []);
  useEscapeFirst(input !== null, close);

  useEffect(() => {
    const target = (t: EventTarget | null) => {
      const el = t instanceof HTMLInputElement && (t.type === 'date' || t.type === 'datetime-local') ? t : null;
      return el && !el.disabled && !el.readOnly && !optedOut(el) ? el : null;
    };
    const onClick = (event: MouseEvent) => { const el = target(event.target); if (!el || !fine()) return; event.preventDefault(); open(el); };
    const onKey = (event: KeyboardEvent) => {
      const el = target(event.target);
      if (el && (event.key === 'F4' || (event.altKey && event.key === 'ArrowDown'))) { event.preventDefault(); open(el); }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  const pick = useCallback((day: Date) => {
    if (!input) return;
    const time = input.type === 'datetime-local' ? (input.value.split('T')[1] || '09:00') : '';
    setInputValue(input, time ? `${iso(day)}T${time}` : iso(day));
    input.focus({ preventScroll: true });
    close();
  }, [input, close]);

  useEffect(() => {
    if (!input) return;
    const min = parse(input.min), max = parse(input.max);
    const onKey = (event: KeyboardEvent) => {
      const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (event.key === 'Tab') { close(); return; }
      if (event.key in moves && !event.altKey) { event.preventDefault(); setCursor(c => addDays(c, moves[event.key])); return; }
      if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); setCursor(c => new Date(c.getFullYear(), c.getMonth() + (event.key === 'PageUp' ? -1 : 1), Math.min(c.getDate(), 28))); return; }
      if (event.key === 'Enter') {
        event.preventDefault();
        setCursor(c => { if ((!min || c >= min) && (!max || c <= max)) pick(c); return c; });
      }
    };
    const onDown = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node) && event.target !== input) close(); };
    const onScroll = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [input, close, pick]);

  useLayoutEffect(() => {
    if (!input || !box.current) { setPos(null); return; }
    const anchor = input.getBoundingClientRect(), r = box.current.getBoundingClientRect();
    const p = place(anchor, { width: r.width, height: r.height }, 'below');
    setPos({ top: p.top, left: Math.min(Math.max(8, anchor.left), window.innerWidth - r.width - 8) });
  }, [input]);

  if (!input) return null;
  const selected = parse(input.value), today = new Date(), min = parse(input.min), max = parse(input.max);
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const same = (a: Date | null, b: Date) => Boolean(a && iso(a) === iso(b));
  const week = weekdays('short'), weekLong = weekdays('long');
  const month = cursor.toLocaleDateString(activeLocale(), { month: 'long', year: 'numeric' });
  const shift = (n: number) => setCursor(c => new Date(c.getFullYear(), c.getMonth() + n, 1));
  return createPortal(
    <div ref={box} className="nu-pop nu-cal" role="dialog" aria-label={t('adminTasks.pickDate')} style={pos ?? { visibility: 'hidden', top: 0, left: 0 }} onMouseDown={e => e.preventDefault()}>
      <div className="nu-cal-head">
        <button type="button" aria-label={t('schedule.previousMonth')} onClick={() => shift(-1)}><ChevronLeft size={15} /></button>
        <b>{month}</b>
        <button type="button" aria-label={t('schedule.nextMonth')} onClick={() => shift(1)}><ChevronRight size={15} /></button>
      </div>
      <div className="nu-cal-grid" role="grid">
        {week.map((d, i) => <span key={i} className="nu-cal-dow" role="columnheader" aria-label={weekLong[i]}>{d}</span>)}
        {days.map(day => {
          const out = day.getMonth() !== cursor.getMonth(), off = Boolean((min && day < min) || (max && day > max));
          return (
            <button key={iso(day)} type="button" role="gridcell" aria-label={day.toLocaleDateString(activeLocale(), { dateStyle: 'long' })} disabled={off} aria-selected={same(selected, day)}
              data-out={out || undefined} data-today={same(today, day) || undefined} data-cursor={same(cursor, day) || undefined}
              onClick={() => pick(day)}>{day.getDate()}</button>
          );
        })}
      </div>
      <div className="nu-cal-foot">
        <button type="button" onClick={() => pick(new Date())} disabled={Boolean((min && today < min) || (max && today > max))}>{t('schedule.today')}</button>
        {!input.required && <button type="button" onClick={() => { setInputValue(input, ''); close(); }}>{t('interface.text_83b12c2216efb4fd')}</button>}
      </div>
    </div>,
    document.body,
  );
}

/* ───────────── Colours: the app's colour picker instead of the system one ───────────── */

const ColourPicker = lazy(() => import('./brand/ColourPicker').then(m => ({ default: m.ColourPicker })));
function ColourLayer() {
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const [value, setValue] = useState('#171717');
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEscapeFirst(input !== null, () => { setInput(null); input?.focus({ preventScroll: true }); });

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Laptops and iPads get the app's picker; phones keep the system wheel, which suits a small screen.
      if (!fine() && detectBuilderDevice() !== 'tablet') return;
      // A click on its label reaches the input as a click too, so the input is always the target here.
      const el = event.target instanceof HTMLInputElement && event.target.type === 'color' ? event.target : null;
      if (!el || el.disabled || optedOut(el)) return;
      event.preventDefault();
      setValue(el.value || '#171717');
      setInput(current => (current === el ? null : el));
    };
    // The system wheel on phones reports its colour once, when it closes.
    const onChange = (event: Event) => {
      if (event.isTrusted && event.target instanceof HTMLInputElement && event.target.type === 'color') noteColour(event.target.value);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('change', onChange, true);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('change', onChange, true); };
  }, []);

  useEffect(() => {
    if (!input) return;
    const close = () => setInput(null);
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (box.current?.contains(target) || input.contains(target) || input.closest('label')?.contains(target)) return;
      close();
    };
    document.addEventListener('mousedown', onDown, true);
    // The iPad keyboard opening for the HEX field resizes the window; that is not a reason to close.
    const onResize = () => { if (!box.current?.contains(document.activeElement)) close(); };
    window.addEventListener('resize', onResize);
    return () => { document.removeEventListener('mousedown', onDown, true); window.removeEventListener('resize', onResize); };
  }, [input]);

  useLayoutEffect(() => {
    if (!input) { setPos(null); return; }
    const measure = () => {
      if (!box.current) return;
      const anchor = input.getBoundingClientRect(), r = box.current.getBoundingClientRect();
      const p = place(anchor, { width: r.width, height: r.height }, 'below');
      setPos({ top: p.top, left: Math.min(Math.max(8, anchor.left), window.innerWidth - r.width - 8) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [input]);

  if (!input) return null;
  return createPortal(
    <div ref={box} className="nu-pop nu-colour" role="dialog" aria-label="Choose a colour" style={pos ?? { visibility: 'hidden', top: 0, left: 0 }}>
      <Suspense fallback={<div className="nu-colour-wait" />}>
        <ColourPicker value={value} tabs={['picker', 'library']} showBrand onChange={hex => { setValue(hex); setInputValue(input, hex.toLowerCase()); }} />
      </Suspense>
    </div>,
    document.body,
  );
}

/* ───────────── Confirm: the app's dialog instead of window.confirm ───────────── */

type Answer = 'confirm' | 'cancel' | 'alt';
type Ask = { message: string; confirmLabel?: string; cancelLabel?: string; altLabel?: string; resolve: (answer: Answer) => void };
const ASK_EVENT = 'ceriga-confirm';
/** The app's confirm dialog. Resolves true when the person confirms. */
export function askToConfirm(message: string, options: { confirmLabel?: string; cancelLabel?: string } = {}) {
  return new Promise<boolean>(resolve => window.dispatchEvent(new CustomEvent<Ask>(ASK_EVENT, { detail: { message, ...options, resolve: answer => resolve(answer === 'confirm') } })));
}
/** Leaving an editor with unsaved changes: Save, Discard or Keep editing. */
export function askToSaveChanges(message = 'You have unsaved changes.') {
  return new Promise<'save' | 'discard' | 'stay'>(resolve => window.dispatchEvent(new CustomEvent<Ask>(ASK_EVENT, { detail: {
    message, confirmLabel: 'Save', cancelLabel: 'Keep editing', altLabel: 'Discard',
    resolve: answer => resolve(answer === 'confirm' ? 'save' : answer === 'alt' ? 'discard' : 'stay'),
  } })));
}

function ConfirmLayer() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const back = useRef<Element | null>(null);
  useEffect(() => {
    const on = (event: Event) => { back.current = document.activeElement; setAsk((event as CustomEvent<Ask>).detail); };
    window.addEventListener(ASK_EVENT, on);
    return () => window.removeEventListener(ASK_EVENT, on);
  }, []);
  const answer = useCallback((choice: Answer | boolean) => {
    const value: Answer = choice === true ? 'confirm' : choice === false ? 'cancel' : choice;
    setAsk(current => { current?.resolve(value); return null; });
    if (value === 'cancel' && back.current instanceof HTMLElement) back.current.focus({ preventScroll: true });
  }, []);
  useEscapeFirst(ask !== null, () => answer(false));
  useEffect(() => {
    if (!ask) return;
    stay.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.nu-confirm button'));
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        event.preventDefault();
        buttons[(i + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [ask, answer]);
  if (!ask) return null;
  return createPortal(
    <div className="nu-scrim" onMouseDown={event => { if (event.target === event.currentTarget) answer(false); }}>
      <div className="nu-confirm" role="alertdialog" aria-modal="true" aria-describedby="nu-confirm-text">
        <p id="nu-confirm-text">{ask.message}</p>
        <div className="nu-confirm-actions">
          <button ref={stay} type="button" onClick={() => answer(false)}>{ask.cancelLabel ?? 'Cancel'}</button>
          {ask.altLabel && <button type="button" onClick={() => answer('alt')}>{ask.altLabel}</button>}
          <button type="button" className="nu-primary" onClick={() => answer(true)}>{ask.confirmLabel ?? 'OK'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
