import { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * Where an editor was opened from, so leaving it returns there (with filters and search intact).
 * Links may pass it as router state; otherwise the last app page this tab showed is used (the shell
 * records it), which also survives a refresh inside the editor. With neither (a fresh tab on a
 * direct URL) the editor falls back to its declared parent instead of guessing from history.
 */
export type Origin = { pathname: string; search: string; label: string };
export type OriginState = { from?: Origin };

/** Section names for app pages, used as the editor's breadcrumb ("Projects / Classic Hoodie"). */
const LABELS: Array<[string, string]> = [
  ['/dashboard', 'Home'],
  ['/projects', 'Projects'],
  ['/library', 'Asset Library'],
  ['/brand', 'Brand Kit'],
  ['/create/garment', 'Garments'],
  ['/create', 'Create'],
  ['/orders/billing', 'Billing'],
  ['/orders', 'Orders'],
  ['/inbox', 'Inbox'],
  ['/packaging', 'Packaging'],
  ['/settings', 'Settings'],
  ['/support', 'Help'],
];

export function labelFor(pathname: string): string {
  return LABELS.find(([path]) => pathname === path || pathname.startsWith(path + '/'))?.[1] ?? 'Back';
}

/** Router state to attach to a link that opens an editor from the current page. */
export function useOriginState(): OriginState {
  const { pathname, search } = useLocation();
  return { from: { pathname, search, label: labelFor(pathname) } };
}

const LAST_PAGE = 'cx-last-page';

function valid(from: Partial<Origin> | null | undefined): from is Origin {
  return Boolean(from && typeof from.pathname === 'string' && from.pathname.startsWith('/') && !from.pathname.startsWith('//') && typeof from.search === 'string');
}

/** Called by the app shell on every page view, so editors know where "Exit" should go. */
export function rememberPage(pathname: string, search: string) {
  try { sessionStorage.setItem(LAST_PAGE, JSON.stringify({ pathname, search, label: labelFor(pathname) })); } catch { /* storage off: parents still work */ }
}

export function readOrigin(state: unknown): Origin | null {
  const from = (state as OriginState | null)?.from;
  if (valid(from)) return from;
  try {
    const last = JSON.parse(sessionStorage.getItem(LAST_PAGE) ?? 'null') as Partial<Origin> | null;
    return valid(last) ? { ...last, label: labelFor(last.pathname) } : null;
  } catch { return null; }
}

/**
 * Where "Exit" goes from an editor: back to the page it was opened from, else its parent.
 * Never history: Back stays the browser's job, Exit is always predictable.
 */
export function useEditorExit(parent: { to: string; label: string }) {
  const location = useLocation();
  // Read once on arrival: the shell records every page view, so a later read would find this page itself.
  const [from] = useState(() => readOrigin(location.state));
  const usable = from && from.pathname !== location.pathname ? from : null;
  return usable ? { to: usable.pathname + usable.search, label: usable.label } : parent;
}

/** Router state for Exit links: the page being returned to restores its scroll position. */
export const RETURN_STATE = { restoreScroll: true } as const;

const SCROLL_KEY = 'cx-scroll';
/** The base styles make <body> the page scroller (html is 100% tall); fall back to the document. */
function pageScroller(): HTMLElement {
  const body = document.body;
  return /(auto|scroll)/.test(getComputedStyle(body).overflowY) ? body : (document.scrollingElement as HTMLElement) ?? document.documentElement;
}
function readScroll(): Record<string, number> {
  try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}

/**
 * Remembers each app page's scroll position by address. Back/Forward and editor exits return to
 * it, waiting for async content (projects, orders) to grow the page tall enough; any other visit
 * starts at the top.
 */
export function useScrollMemory() {
  const location = useLocation();
  const action = useNavigationType();
  const key = location.pathname + location.search;
  const restore = action === 'POP' || Boolean((location.state as { restoreScroll?: boolean } | null)?.restoreScroll);

  useLayoutEffect(() => {
    const y = restore ? readScroll()[key] : undefined;
    const el = pageScroller();
    if (!y) { el.scrollTop = 0; return; }
    let frame = 0; let tries = 0;
    const tick = () => {
      const room = el.scrollHeight - el.clientHeight;
      if (room >= y || tries++ > 90) { el.scrollTop = Math.min(y, room); return; }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let frame = 0;
    const save = (event: Event) => {
      const el = pageScroller();
      if (event.target !== el && event.target !== document) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const all = readScroll(); all[key] = Math.round(el.scrollTop);
        try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all)); } catch { /* not remembered */ }
      });
    };
    window.addEventListener('scroll', save, { passive: true, capture: true });
    return () => { window.removeEventListener('scroll', save, { capture: true }); cancelAnimationFrame(frame); };
  }, [key]);
}
