import { useEffect, useRef } from 'react';
import './hover-tips.css';

/** An icon button has no words of its own, so its hint is its name. A count beside the icon is not a name. */
function iconName(target: Element | null) {
  const control = target?.closest<HTMLElement>('a[aria-label],button[aria-label]');
  return control && !control.closest('.cai,[data-no-tip],[data-tip],[title]') && !control.innerText.replace(/[\d+\s]/g, '') && control.getAttribute('aria-expanded') !== 'true' ? control : null;
}

/** Ceriga's own hint bubble for anything with a `title` or `data-tip`, and for buttons that are only an icon. It glides from one bar to the next, and shows on a tap too. */
export function HoverTips() {
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on: Element | null = null;
    const hide = () => { on = null; bubble.current?.removeAttribute('data-on'); };
    const show = (event: PointerEvent) => {
      const box = bubble.current, target = event.target instanceof Element ? event.target : null, icon = event.pointerType === 'touch' ? null : iconName(target), found = target?.closest('[title],[data-tip]') ?? icon;
      if (!box || found === on) return;
      if (!found || found.closest('[data-no-tip]')) return hide();
      const title = found.getAttribute('title');
      if (title !== null) { found.removeAttribute('title'); if (title) { found.setAttribute('data-tip', title); if (!found.getAttribute('aria-label') && !found.textContent?.trim()) found.setAttribute('aria-label', title); } }
      const text = found.getAttribute('data-tip') || (found === icon && found.getAttribute('aria-label')); if (!text) return hide();
      const fresh = !on; on = found; box.textContent = text;
      const at = found.getBoundingClientRect(), size = box.getBoundingClientRect(), width = box.offsetWidth || size.width, above = at.top > box.offsetHeight + 14;
      // Beside the icon in a side bar, so the name never covers the next one.
      const side = found === icon && found.closest('aside') && at.right + width + 18 < innerWidth;
      const x = side ? at.right + 10 : Math.max(8, Math.min(innerWidth - width - 8, at.left + at.width / 2 - width / 2)), y = side ? at.top + at.height / 2 - box.offsetHeight / 2 : above ? at.top - box.offsetHeight - 8 : Math.min(innerHeight - box.offsetHeight - 8, at.bottom + 8);
      if (fresh) { box.style.transition = 'none'; box.style.transform = `translate(${x}px,${y}px)`; void box.offsetWidth; box.style.transition = ''; }
      box.style.transform = `translate(${x}px,${y}px)`; box.setAttribute('data-on', '');
    };
    const press = () => { if (on?.matches('a[aria-label],button[aria-label]')) hide(); }; // A pressed icon keeps no name floating over what it opened.
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('pointerover', show); document.addEventListener('scroll', hide, true); document.addEventListener('click', press); document.addEventListener('keydown', key); document.documentElement.addEventListener('pointerleave', hide);
    return () => { document.removeEventListener('pointerover', show); document.removeEventListener('scroll', hide, true); document.removeEventListener('click', press); document.removeEventListener('keydown', key); document.documentElement.removeEventListener('pointerleave', hide); };
  }, []);
  return <div ref={bubble} className="hover-tip" aria-hidden />;
}
