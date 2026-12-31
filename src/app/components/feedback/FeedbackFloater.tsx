import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Bug, Check, FileUp, ImagePlus, Lightbulb, MessageCircle, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { i18n, translateInterface as t, useCerigaTranslation } from '../../i18n/i18n';
import './feedback-floater.css';

type Edge = 'left' | 'right' | 'top' | 'bottom';
/** Where the button rests: which side of the screen, and how far along it (0 = start, 1 = end). */
type Dock = { edge: Edge; at: number };
type Kind = 'bug' | 'idea' | 'other';
type Point = { x: number; y: number };

const DOCK_KEY = 'ceriga_feedback_dock';
const DEFAULT_DOCK: Dock = { edge: 'right', at: 0.7 };
const GAP = 12;
const PANEL_GAP = 10;
const DRAG_THRESHOLD = 4;
const MAX_IMAGE = 10 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const KINDS: { kind: Kind; Icon: typeof Bug }[] = [
  { kind: 'bug', Icon: Bug },
  { kind: 'idea', Icon: Lightbulb },
  { kind: 'other', Icon: MessageCircle },
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

function readDock(): Dock {
  try {
    const saved = JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null') as Partial<Dock> | null;
    if (saved && ['left', 'right', 'top', 'bottom'].includes(saved.edge as string) && typeof saved.at === 'number') {
      return { edge: saved.edge as Edge, at: clamp(saved.at, 0, 1) };
    }
  } catch { /* fall back to the default spot */ }
  return DEFAULT_DOCK;
}

function useViewport() {
  const read = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: document.documentElement.clientHeight || window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = () => setSize(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

/** Top-left corner of the button when it rests against an edge. */
function dockedPosition(dock: Dock, tab: { w: number; h: number }, view: { w: number; h: number }): Point {
  const alongX = clamp(dock.at * view.w - tab.w / 2, GAP, view.w - tab.w - GAP);
  const alongY = clamp(dock.at * view.h - tab.h / 2, GAP, view.h - tab.h - GAP);
  switch (dock.edge) {
    case 'left': return { x: 0, y: alongY };
    case 'right': return { x: view.w - tab.w, y: alongY };
    case 'top': return { x: alongX, y: 0 };
    default: return { x: alongX, y: view.h - tab.h };
  }
}

const PRESSABLE = 'button, a[href], input, select, textarea, summary, label, [role="button"], [role="tab"], [role="slider"], [role="switch"], [role="menuitem"]';
/** True when the button would sit on top of something people need to press. */
function covers(dock: Dock, tab: { w: number; h: number }, view: { w: number; h: number }) {
  const { x, y } = dockedPosition(dock, tab, view);
  for (const across of [2, tab.w / 2, tab.w - 2]) for (const down of [1, tab.h / 2, tab.h - 1]) {
    const under = document.elementsFromPoint(x + across, y + down).find(el => !el.closest('.cfb-tab, .cfb-panel'));
    if (under?.closest(PRESSABLE)) return true;
  }
  return false;
}
/** The closest free place to where it was put: along the same side first, then along the bottom. */
function freeDock(wanted: Dock, tab: { w: number; h: number }, view: { w: number; h: number }): Dock {
  for (const edge of wanted.edge === 'bottom' ? [wanted.edge] : [wanted.edge, 'bottom' as const]) {
    const upright = edge === 'left' || edge === 'right', step = (upright ? tab.h : tab.w) / 2 / Math.max(1, upright ? view.h : view.w), from = edge === wanted.edge ? wanted.at : 0.5;
    for (let n = 0; n * step <= 1; n++) for (const at of n ? [from + n * step, from - n * step] : [from]) {
      if (at >= 0 && at <= 1 && !covers({ edge, at }, tab, view)) return { edge, at };
    }
  }
  return wanted;
}

/** The nearest side of the screen to where the button was dropped. */
function nearestDock(point: Point, tab: { w: number; h: number }, view: { w: number; h: number }): Dock {
  const cx = point.x + tab.w / 2;
  const cy = point.y + tab.h / 2;
  const distances: [Edge, number][] = [['left', cx], ['right', view.w - cx], ['top', cy], ['bottom', view.h - cy]];
  const edge = distances.sort((a, b) => a[1] - b[1])[0][0];
  const at = edge === 'left' || edge === 'right' ? cy / view.h : cx / view.w;
  return { edge, at: clamp(at, 0, 1) };
}

/** The panel opens beside the button, towards the middle of the screen, and always stays on screen. */
function panelPosition(edge: Edge, tab: Point & { w: number; h: number }, panel: { w: number; h: number }, view: { w: number; h: number }): Point {
  let x: number;
  let y: number;
  if (edge === 'left' || edge === 'right') {
    x = edge === 'left' ? tab.x + tab.w + PANEL_GAP : tab.x - panel.w - PANEL_GAP;
    y = tab.y + tab.h / 2 - panel.h / 2;
  } else {
    x = tab.x + tab.w / 2 - panel.w / 2;
    y = edge === 'top' ? tab.y + tab.h + PANEL_GAP : tab.y - panel.h - PANEL_GAP;
  }
  return { x: clamp(x, GAP, view.w - panel.w - GAP), y: clamp(y, GAP, view.h - panel.h - GAP) };
}

const ORIGIN: Record<Edge, string> = { left: 'left center', right: 'right center', top: 'center top', bottom: 'center bottom' };

/**
 * Floating Feedback button for testers, on every page once signed in.
 * Drag it to any side of the screen; it settles against the nearest edge and remembers the spot.
 * Reports go to public.tester_feedback (and an optional screenshot to the tester-feedback bucket).
 */
export function FeedbackFloater() {
  const { isAuthenticated, user } = useAuth();
  if (!isSupabaseConfigured || !isAuthenticated || !user) return null;
  return <Floater role={user.role} />;
}

function Floater({ role }: { role?: string }) {
  useCerigaTranslation();
  const view = useViewport();
  const tabRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const shotFileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const drag = useRef<{ id: number; start: Point; offset: Point; moved: boolean } | null>(null);

  const [dock, setDock] = useState<Dock>(readDock);
  const [tabSize, setTabSize] = useState({ w: 112, h: 36 });
  const [dragAt, setDragAt] = useState<Point | null>(null);
  const [open, setOpen] = useState(false);
  const [panelSize, setPanelSize] = useState({ w: 340, h: 300 });
  const [kind, setKind] = useState<Kind>('bug');
  const [message, setMessage] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const el = tabRef.current;
    if (!el) return;
    const measure = () => setTabSize(prev => (prev.w === el.offsetWidth && prev.h === el.offsetHeight ? prev : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !el) return;
    const measure = () => setPanelSize(prev => (prev.w === el.offsetWidth && prev.h === el.offsetHeight ? prev : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  useEffect(() => {
    if (!image) { setPreview(null); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const close = useCallback(() => {
    setOpen(false);
    if (state === 'sent') setState('idle');
  }, [state]);

  // Escape or a click elsewhere closes the panel; the draft stays for next time.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); tabRef.current?.focus(); } };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !tabRef.current?.contains(target)) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true); };
  }, [open, close]);

  useEffect(() => { if (open && state !== 'sent') textRef.current?.focus({ preventScroll: true }); }, [open, state]);

  useEffect(() => {
    if (state !== 'sent') return;
    const timer = window.setTimeout(() => { setOpen(false); setState('idle'); }, 2200);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Panels open and pages change under the button, so look again shortly after each click. Drawing on a canvas moves nothing.
  const [moved, setMoved] = useState<Dock | null>(null);
  const resting = moved ?? dock;
  useEffect(() => {
    if (open || dragAt) return;
    // It widens under the pointer; moving it then would snatch it away.
    const look = () => { if (document.visibilityState === 'visible' && !tabRef.current?.matches(':hover, :focus-visible') && covers(resting, tabSize, view)) { const next = freeDock(dock, tabSize, view); setMoved(next === dock ? null : next); } };
    let timer = window.setTimeout(look, 700);
    const later = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('svg, canvas') && !event.target.closest(PRESSABLE)) return;
      window.clearTimeout(timer); timer = window.setTimeout(look, 700);
    };
    window.addEventListener('pointerup', later, true); window.addEventListener('popstate', later); window.addEventListener('load', later);
    return () => { window.clearTimeout(timer); window.removeEventListener('pointerup', later, true); window.removeEventListener('popstate', later); window.removeEventListener('load', later); };
  }, [open, dragAt, resting, dock, tabSize, view]);

  const rest = dockedPosition(resting, tabSize, view);
  const tabAt = dragAt ?? rest;
  const panelAt = panelPosition(resting.edge, { ...rest, ...tabSize }, panelSize, view);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, start: { x: e.clientX, y: e.clientY }, offset: { x: e.clientX - tabAt.x, y: e.clientY - tabAt.y }, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) < DRAG_THRESHOLD) return;
    if (!d.moved) { d.moved = true; d.offset = { x: 20, y: 17 }; setOpen(false); }
    setDragAt({
      x: clamp(e.clientX - d.offset.x, 0, view.w - tabSize.w),
      y: clamp(e.clientY - d.offset.y, 0, view.h - tabSize.h),
    });
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved && dragAt) {
      const next = nearestDock(dragAt, tabSize, view);
      setDock(next); setMoved(null);
      try { localStorage.setItem(DOCK_KEY, JSON.stringify(next)); } catch { /* the spot just won't be remembered */ }
      setDragAt(null);
    } else {
      setOpen(value => !value);
      if (state === 'sent') setState('idle');
    }
  };
  const onPointerCancel = () => { drag.current = null; setDragAt(null); };

  const pickImage = (file: File | undefined | null) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE) { setError(t('feedback.imageRule')); return; }
    setError('');
    setImage(file);
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = Array.from(e.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (file) { e.preventDefault(); pickImage(file); }
  };

  const captureScreenshot = async () => {
    try {
      setCapturing(true);
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' as 'never', preferCurrentTab: true },
      } as MediaStreamConstraints);
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await new Promise<void>((resolve) => {
        video.onloadedmetadata = () => { video.play(); resolve(); };
      });
      await new Promise(r => setTimeout(r, 100));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach(t => t.stop());
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const file = new File([blob], 'screenshot.png', { type: 'image/png' });
      setImage(file);
      setPreview(URL.createObjectURL(file));
    } catch {
      // User cancelled
    } finally {
      setCapturing(false);
    }
  };

  const send = async () => {
    const text = message.trim();
    if (!text || state === 'sending') return;
    setState('sending');
    setError('');
    try {
      const sb = getSupabase();
      const { data: { user: account } } = await sb.auth.getUser();
      if (!account) throw new Error('signed out');
      let screenshotPath: string | null = null;
      if (image) {
        const ext = image.type.split('/')[1] === 'jpeg' ? 'jpg' : image.type.split('/')[1];
        screenshotPath = `${account.id}/${crypto.randomUUID()}.${ext}`;
        const upload = await sb.storage.from('tester-feedback').upload(screenshotPath, image, { contentType: image.type });
        if (upload.error) throw upload.error;
      }
      const { error: insertError } = await sb.from('tester_feedback').insert({
        kind,
        message: text.slice(0, 5000),
        email: account.email ?? null,
        page: `${window.location.pathname}${window.location.search}${window.location.hash}`.slice(0, 500),
        screenshot_path: screenshotPath,
        context: {
          host: window.location.host,
          viewport: `${window.innerWidth}×${window.innerHeight}`,
          pixelRatio: window.devicePixelRatio,
          language: i18n.language,
          role: role ?? 'brand',
          userAgent: navigator.userAgent,
        },
      });
      if (insertError) throw insertError;
      setMessage('');
      setImage(null);
      setKind('bug');
      setState('sent');
    } catch {
      setState('idle');
      setError(t('feedback.sendError'));
    }
  };

  const placeholder = t(`feedback.placeholder${cap(kind)}`);

  return (
    <>
      <button
        ref={tabRef}
        type="button"
        className={`cfb-tab${dragAt ? ' is-dragging' : ` edge-${resting.edge}`}${open ? ' is-open' : ''}`}
        style={{ transform: `translate3d(${Math.round(tabAt.x)}px, ${Math.round(tabAt.y)}px, 0)` }}
        aria-label={t('feedback.buttonLabel')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(v => !v); } }}
      >
        <span className="cfb-grip" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
        <svg className="cfb-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg>
        <span className="cfb-label">{t('feedback.button')}</span>
      </button>

      {open && (
        <div
          ref={panelRef}
          className="cfb-panel"
          role="dialog"
          aria-label={t('feedback.title')}
          style={{ transform: `translate3d(${Math.round(panelAt.x)}px, ${Math.round(panelAt.y)}px, 0)`, transformOrigin: ORIGIN[resting.edge] }}
        >
          {state === 'sent' ? (
            <div className="cfb-sent" role="status">
              <span className="cfb-sent-icon"><Check size={16} strokeWidth={2.4} /></span>
              <strong>{t('feedback.sentTitle')}</strong>
              <span>{t('feedback.sentBody')}</span>
            </div>
          ) : (
            <>
              <header className="cfb-head">
                <div>
                  <h2>{t('feedback.title')}</h2>
                  <p>{t('feedback.subtitle')}</p>
                </div>
                <button type="button" className="cfb-icon-btn" aria-label={t('feedback.close')} onClick={() => { close(); tabRef.current?.focus(); }}>
                  <X size={14} />
                </button>
              </header>

              <div className="cfb-kinds" role="radiogroup" aria-label={t('feedback.kindLabel')}>
                {KINDS.map(({ kind: value, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={kind === value}
                    className="cfb-kind"
                    onClick={() => setKind(value)}
                  >
                    <Icon size={13} strokeWidth={2} aria-hidden="true" />
                    {t(`feedback.kind${cap(value)}`)}
                  </button>
                ))}
              </div>

              <textarea
                ref={textRef}
                className="cfb-text"
                value={message}
                maxLength={5000}
                rows={4}
                placeholder={placeholder}
                aria-label={placeholder}
                onChange={e => setMessage(e.target.value)}
                onPaste={onPaste}
                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }}
              />

              <div className="cfb-attach">
                {preview ? (
                  <div className="cfb-thumb">
                    <img src={preview} alt={t('feedback.screenshot')} />
                    <button type="button" aria-label={t('feedback.removeScreenshot')} onClick={() => setImage(null)}><X size={11} strokeWidth={2.4} /></button>
                  </div>
                ) : (
                  <>
                    <button type="button" className="cfb-ghost cfb-screenshot-btn" disabled={capturing} onClick={() => void captureScreenshot()}>
                      <ImagePlus size={14} aria-hidden="true" />{t('feedback.addScreenshot')}
                    </button>
                    <button type="button" className="cfb-ghost cfb-file-btn" onClick={() => fileRef.current?.click()}>
                      <FileUp size={14} aria-hidden="true" />{t('feedback.attachFiles')}
                    </button>
                    {!preview && <span className="cfb-hint">{t('feedback.pasteHint')}</span>}
                  </>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,gif,.pdf,.doc,.docx,.txt"
                  multiple
                  hidden
                  onChange={e => { pickImage(e.target.files?.[0]); e.target.value = ''; }}
                />
              </div>

              {error && <p className="cfb-error" role="alert">{error}</p>}

              <footer className="cfb-foot">
                <span>{t('feedback.pageNote')}</span>
                <button type="button" className="cfb-send" disabled={!message.trim() || state === 'sending'} onClick={() => void send()}>
                  {state === 'sending' ? t('feedback.sending') : t('feedback.send')}
                </button>
              </footer>
            </>
          )}
        </div>
      )}
    </>
  );
}
