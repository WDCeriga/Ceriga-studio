import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';

/**
 * Phone bottom-sheet behaviour, shared by every sheet: swipe down on the grabber or header to close,
 * the page behind stops scrolling, Escape closes, Tab stays inside, focus returns to the trigger.
 * Elements marked data-sheet-grab start a drag.
 */
export function useSheet(panel: RefObject<HTMLElement | null>, open: boolean, onClose: () => void, returnFocus?: HTMLElement | null) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    el?.querySelector<HTMLElement>('[data-sheet-focus], a[href], button:not([data-sheet-close])')?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, [tabindex="0"]')];
      const [head, tail] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail?.focus(); }
      else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head?.focus(); }
    };

    // Swipe down to dismiss: follows the finger 1:1, closes past 90px or on a quick flick, otherwise springs back.
    let startY = 0; let startT = 0; let dy = 0; let dragging = false; let id = -1;
    const down = (e: PointerEvent) => {
      if (!el || !(e.target as Element).closest('[data-sheet-grab]') || (e.target as Element).closest('a, button:not([data-sheet-grabber])')) return;
      dragging = true; id = e.pointerId; startY = e.clientY; startT = performance.now(); dy = 0;
      el.style.transition = 'none';
      el.setPointerCapture?.(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== id || !el) return;
      dy = Math.max(0, e.clientY - startY);
      el.style.transform = `translateY(${dy}px)`;
    };
    const up = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== id || !el) return;
      dragging = false;
      const speed = dy / Math.max(1, performance.now() - startT);
      el.style.transition = '';
      if (dy > 90 || speed > 0.6) { el.style.transform = 'translateY(110%)'; window.setTimeout(() => close.current(), 180); }
      else el.style.transform = '';
    };

    window.addEventListener('keydown', onKey);
    el?.addEventListener('pointerdown', down);
    el?.addEventListener('pointermove', move);
    el?.addEventListener('pointerup', up);
    el?.addEventListener('pointercancel', up);
    return () => {
      body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      el?.removeEventListener('pointerdown', down);
      el?.removeEventListener('pointermove', move);
      el?.removeEventListener('pointerup', up);
      el?.removeEventListener('pointercancel', up);
      returnFocus?.focus({ preventScroll: true });
    };
  }, [open, panel, returnFocus]);
}

/** A bottom sheet with a grabber, a title and a close button (the non-gesture way out). */
export function Sheet({ open, onClose, title, children, returnFocus, className }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; returnFocus?: HTMLElement | null; className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useSheet(panel, open, onClose, returnFocus);
  if (!open) return null;
  return (
    <>
      <button type="button" className="cx-sheet-scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div ref={panel} className={`cx-sheet${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="cx-sheet-top" data-sheet-grab>
          <span className="cx-sheet-grip" aria-hidden="true" />
          <div className="cx-sheet-head">
            <h2>{title}</h2>
            <button type="button" className="cx-sheet-x" data-sheet-close onClick={onClose} aria-label="Close"><X size={18} /></button>
          </div>
        </div>
        <div className="cx-sheet-body">{children}</div>
      </div>
    </>
  );
}
