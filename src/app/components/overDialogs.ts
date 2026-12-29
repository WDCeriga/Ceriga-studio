import { useEffect, useRef } from 'react';

/** The app's own lists, calendar, colour picker and confirm box. They sit on the page body, outside any open dialog. */
const POPUPS = '.se-menu, .nu-pop, .nu-scrim';
const inPopup = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(POPUPS));

/**
 * An open dialog treats everything outside itself as "the page behind": a press there closes the dialog, focus is pulled
 * back and the mouse wheel is blocked. Its listeners are on the document, so what happens in our popups stops at the body.
 * (The dialog also turns clicks off for the body; native-ui.css turns them back on for the popups.)
 */
export function useKeepPopupsOverDialogs() {
  useEffect(() => {
    const stop = (event: Event) => { if (inPopup(event.target)) event.stopPropagation(); };
    const leaving = (event: FocusEvent) => { if (inPopup(event.target) || inPopup(event.relatedTarget)) event.stopPropagation(); };
    const events = ['pointerdown', 'focusin', 'wheel', 'touchstart', 'touchmove'];
    for (const name of events) document.body.addEventListener(name, stop, { passive: true });
    document.body.addEventListener('focusout', leaving);
    return () => {
      for (const name of events) document.body.removeEventListener(name, stop);
      document.body.removeEventListener('focusout', leaving);
    };
  }, []);
}

/** Escape closes only the popup, not the dialog under it: the window hears the key before the dialog does. */
export function useEscapeFirst(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); latest.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
}
