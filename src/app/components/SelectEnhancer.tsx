import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import '../../styles/menu-select.css';
import '../../styles/select-enhancer.css';

/**
 * Every plain <select> in the app keeps its own closed look (each page styles it), but its open list is ours:
 * the browser draws a native list itself and CSS can't reach it. Mounted once at the app root.
 * Value changes go through the real <select> and a real `change` event, so React onChange, forms and
 * controlled values all work unchanged. Opt out with data-native on a select. A finger press keeps the
 * phone's own picker, which is the expected control there.
 */
type Item = { kind: 'option'; value: string; label: string; disabled: boolean; index: number } | { kind: 'group'; label: string };
type Open = { select: HTMLSelectElement; items: Item[]; rect: DOMRect };

const enhanced = (target: EventTarget | null): HTMLSelectElement | null => {
  const select = target instanceof Element ? target.closest('select') : null;
  if (!select || select.multiple || select.size > 1 || select.disabled || select.hasAttribute('data-native')) return null;
  return select;
};

function readItems(select: HTMLSelectElement): Item[] {
  const items: Item[] = [];
  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      items.push({ kind: 'group', label: child.label });
      for (const option of Array.from(child.children)) if (option instanceof HTMLOptionElement && !option.hidden) items.push({ kind: 'option', value: option.value, label: option.label || option.text, disabled: option.disabled || child.disabled, index: option.index });
    } else if (child instanceof HTMLOptionElement && !child.hidden) {
      items.push({ kind: 'option', value: child.value, label: child.label || child.text, disabled: child.disabled, index: child.index });
    }
  }
  return items;
}

/** Sets the value the way a person choosing it would, so React and forms both see the change. */
function choose(select: HTMLSelectElement, index: number) {
  if (select.selectedIndex === index) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex')?.set;
  if (setter) setter.call(select, index); else select.selectedIndex = index;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export function SelectEnhancer() {
  const [open, setOpen] = useState<Open | null>(null);
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const show = useCallback((select: HTMLSelectElement) => {
    const items = readItems(select);
    setOpen({ select, items, rect: select.getBoundingClientRect() });
    setActive(items.findIndex(item => item.kind === 'option' && item.index === select.selectedIndex));
  }, []);
  const close = useCallback((refocus = true) => {
    setOpen(current => { if (current && refocus) current.select.focus({ preventScroll: true }); return null; });
  }, []);

  // Take over opening: mouse press and the keys that would open the browser's list.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Decide per press, not per device: touch-screen laptops still get our list for mouse and trackpad clicks.
    let touch = false;
    const onPointer = (event: PointerEvent) => { touch = event.pointerType === 'touch' || event.pointerType === 'pen'; };
    const onDown = (event: MouseEvent) => {
      const select = enhanced(event.target);
      if (!select || event.button !== 0 || touch) return;
      event.preventDefault();
      select.focus({ preventScroll: true });
      setOpen(current => (current?.select === select ? null : current));
      if (open?.select !== select) show(select);
    };
    const onKey = (event: KeyboardEvent) => {
      if (open) return;
      const select = enhanced(event.target);
      if (!select) return;
      const opens = event.key === ' ' || event.key === 'Enter' || event.key === 'F4' || (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp'));
      if (!opens) return;
      event.preventDefault();
      show(select);
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onPointer, true); document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [open, show]);

  // While open: keyboard, outside clicks, scrolling and resizing.
  useEffect(() => {
    if (!open) return;
    const options = open.items.map((item, i) => ({ item, i })).filter(({ item }) => item.kind === 'option' && !item.disabled);
    const move = (step: number) => setActive(current => {
      const at = options.findIndex(({ i }) => i === current);
      const next = at < 0 ? (step > 0 ? 0 : options.length - 1) : Math.min(options.length - 1, Math.max(0, at + step));
      return options[next]?.i ?? current;
    });
    const onKey = (event: KeyboardEvent) => {
      const key = event.key;
      if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (key === 'Tab') { close(false); return; }
      if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); move(key === 'ArrowDown' ? 1 : -1); return; }
      if (key === 'Home' || key === 'End' || key === 'PageDown' || key === 'PageUp') { event.preventDefault(); move(key === 'Home' || key === 'PageUp' ? -1e6 : 1e6); return; }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        const item = open.items[active];
        if (item?.kind === 'option' && !item.disabled) choose(open.select, item.index);
        close(); return;
      }
      if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const now = Date.now(), memo = typed.current;
        memo.text = (now - memo.at > 700 ? '' : memo.text) + key.toLowerCase(); memo.at = now;
        const hit = options.find(({ item }) => item.kind === 'option' && item.label.toLowerCase().startsWith(memo.text));
        if (hit) setActive(hit.i);
      }
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (list.current?.contains(target) || open.select.contains(target)) return;
      close(false);
    };
    const onScroll = (event: Event) => { if (list.current?.contains(event.target as Node)) return; close(false); };
    const onResize = () => close(false);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, active, close]);

  // A select that leaves the page closes its list.
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => { if (!open.select.isConnected) close(false); }, 400);
    return () => window.clearInterval(t);
  }, [open, close]);

  // Place under the field, or above it when there isn't room; keep the active row in view.
  const [place, setPlace] = useState<{ left: number; top: number; width: number; maxHeight: number; above: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return; }
    const { rect } = open, gap = 6, margin = 8;
    const below = window.innerHeight - rect.bottom - gap - margin, aboveRoom = rect.top - gap - margin;
    const wanted = Math.min(320, (list.current?.scrollHeight ?? 320));
    const above = below < Math.min(wanted, 180) && aboveRoom > below;
    const maxHeight = Math.max(120, Math.min(320, above ? aboveRoom : below));
    const width = Math.max(rect.width, 160);
    const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
    setPlace({ left, top: above ? rect.top - gap : rect.bottom + gap, width, maxHeight, above });
  }, [open]);
  useEffect(() => {
    if (!open || active < 0) return;
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, place]);

  if (!open) return null;
  const current = open.select.selectedIndex;
  return createPortal(
    <div
      ref={list}
      className="ms-menu se-menu"
      role="listbox"
      aria-label={open.select.getAttribute('aria-label') ?? open.select.labels?.[0]?.textContent ?? undefined}
      data-above={place?.above || undefined}
      style={place
        ? { position: 'fixed', left: place.left, top: place.top, minWidth: place.width, maxHeight: place.maxHeight, transform: place.above ? 'translateY(-100%)' : undefined }
        : { position: 'fixed', visibility: 'hidden' }}
      onMouseDown={event => event.preventDefault()}
    >
      {open.items.map((item, i) => item.kind === 'group'
        ? <div key={`g${i}`} className="se-group">{item.label}</div>
        : (
          <div
            key={`o${i}`}
            data-i={i}
            role="option"
            aria-selected={item.index === current}
            aria-disabled={item.disabled || undefined}
            className="ms-item se-item"
            data-highlighted={i === active ? '' : undefined}
            data-state={item.index === current ? 'checked' : undefined}
            onMouseEnter={() => { if (!item.disabled) setActive(i); }}
            onClick={() => { if (item.disabled) return; choose(open.select, item.index); close(); }}
          >
            <span>{item.label || ' '}</span>
            {item.index === current && <span className="ms-check"><Check size={14} strokeWidth={2} /></span>}
          </div>
        ))}
    </div>,
    document.body,
  );
}
