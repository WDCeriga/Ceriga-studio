import { useEffect, useRef } from 'react';
import './hover-tips.css';

/** Ceriga's own hint bubble for anything with a `title` or `data-tip`: graph bars, calendar ribbons, icons. It glides from one bar to the next, and shows on a tap too. */
export function HoverTips() {
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on: Element | null = null;
    const hide = () => { on = null; bubble.current?.removeAttribute('data-on'); };
    const show = (event: PointerEvent) => {
      const box = bubble.current, found = (event.target as Element | null)?.closest?.('[title],[data-tip]') ?? null;
      if (!box || found === on) return;
      if (!found || found.closest('[data-no-tip]')) return hide();
      const title = found.getAttribute('title');
      if (title !== null) { found.removeAttribute('title'); if (title) { found.setAttribute('data-tip', title); if (!found.getAttribute('aria-label') && !found.textContent?.trim()) found.setAttribute('aria-label', title); } }
      const text = found.getAttribute('data-tip'); if (!text) return hide();
      const fresh = !on; on = found; box.textContent = text;
      const at = found.getBoundingClientRect(), size = box.getBoundingClientRect(), width = box.offsetWidth || size.width, above = at.top > box.offsetHeight + 14;
      const x = Math.max(8, Math.min(innerWidth - width - 8, at.left + at.width / 2 - width / 2)), y = above ? at.top - box.offsetHeight - 8 : Math.min(innerHeight - box.offsetHeight - 8, at.bottom + 8);
      if (fresh) { box.style.transition = 'none'; box.style.transform = `translate(${x}px,${y}px)`; void box.offsetWidth; box.style.transition = ''; }
      box.style.transform = `translate(${x}px,${y}px)`; box.setAttribute('data-on', '');
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('pointerover', show); document.addEventListener('scroll', hide, true); document.addEventListener('keydown', key); document.documentElement.addEventListener('pointerleave', hide);
    return () => { document.removeEventListener('pointerover', show); document.removeEventListener('scroll', hide, true); document.removeEventListener('keydown', key); document.documentElement.removeEventListener('pointerleave', hide); };
  }, []);
  return <div ref={bubble} className="hover-tip" aria-hidden />;
}
