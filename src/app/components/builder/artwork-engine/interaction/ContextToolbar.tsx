import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { GripVertical, MoreHorizontal } from 'lucide-react';
import './context-toolbar.css';

export type ContextAction = {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Show the word next to the icon (the first, most frequent actions). */
  showLabel?: boolean;
  onSelect?: () => void;
  pressed?: boolean;
  disabled?: boolean;
  tone?: 'danger';
  /** A small menu of related choices (e.g. Align ▾). */
  menu?: ContextAction[];
  /** A custom control rendered in place of a button (e.g. a colour well). */
  render?: ReactNode;
};

export type AnchorRect = { x: number; y: number; width: number; height: number };

/**
 * Tracks the on-screen box of the selected object(s), relative to `host`.
 * One getBoundingClientRect per frame while mounted; state only changes when the box moves.
 */
export function useSelectionAnchor(host: HTMLElement | null, ids: string[]): AnchorRect | null {
  const [rect, setRect] = useState<AnchorRect | null>(null);
  const key = ids.join('|');
  useLayoutEffect(() => {
    if (!host || !ids.length) { setRect(null); return; }
    let frame = 0, last = '';
    const tick = () => {
      const hostBox = host.getBoundingClientRect();
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (const id of ids) {
        const node = document.querySelector<HTMLElement>(`[data-print-id="${CSS.escape(id)}"]`);
        if (!node) continue;
        const b = node.getBoundingClientRect();
        x1 = Math.min(x1, b.left); y1 = Math.min(y1, b.top); x2 = Math.max(x2, b.right); y2 = Math.max(y2, b.bottom);
      }
      // The Builder interface is scaled, so screen distances are converted to the toolbar's own units.
      const ui = hostBox.width / Math.max(1, host.offsetWidth) || 1;
      const next = Number.isFinite(x1) ? { x: (x1 - hostBox.left) / ui, y: (y1 - hostBox.top) / ui, width: (x2 - x1) / ui, height: (y2 - y1) / ui } : null;
      const sig = next ? `${Math.round(next.x)},${Math.round(next.y)},${Math.round(next.width)},${Math.round(next.height)}` : '';
      if (sig !== last) { last = sig; setRect(next); }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, key]);
  return rect;
}

const GAP = 44; // clears the rotate dot on its stalk
const BAR_HEIGHT = 36, EDGE = 8, HANDLE_CLEARANCE = 18, DOCK_CLEARANCE = 72;

/** Above the selection, then below, then beside it, so the bar never sits on the resize handles. */
export function contextBarPlacement(anchor: AnchorRect, hostWidth: number, hostHeight: number, barWidth: number) {
  const half = barWidth / 2, centre = anchor.x + anchor.width / 2, across = Math.max(EDGE + half, Math.min(hostWidth - EDGE - half, centre));
  const aboveTop = anchor.y - GAP, belowTop = anchor.y + anchor.height + HANDLE_CLEARANCE;
  if (aboveTop >= EDGE) return { left: across, top: aboveTop, side: 'top' as const };
  if (!hostHeight || belowTop + BAR_HEIGHT <= hostHeight - DOCK_CLEARANCE) return { left: across, top: belowTop, side: 'bottom' as const };
  const beside = Math.max(EDGE, Math.min(hostHeight - DOCK_CLEARANCE - BAR_HEIGHT, anchor.y + anchor.height / 2 - BAR_HEIGHT / 2));
  if (anchor.x + anchor.width + HANDLE_CLEARANCE + barWidth <= hostWidth - EDGE) return { left: anchor.x + anchor.width + HANDLE_CLEARANCE + half, top: beside, side: 'bottom' as const };
  if (anchor.x - HANDLE_CLEARANCE - barWidth >= EDGE) return { left: anchor.x - HANDLE_CLEARANCE - half, top: beside, side: 'bottom' as const };
  return { left: across, top: EDGE, side: 'bottom' as const };
}

/**
 * Where the toolbar lives, remembered on this device:
 *   follow: above the selection (the default);
 *   free:   where it was dragged to (x, y as fractions of the canvas);
 *   dock:   upright against the left or right side of the canvas, as a fixed column of controls.
 * Drag it by its grip; drop it near a side to dock it there. Double-click the grip to bring it back to the selection.
 */
type BarPlace = { mode: 'follow' } | { mode: 'free'; x: number; y: number } | { mode: 'dock'; side: 'left' | 'right'; y: number };
const PLACE_KEY = 'ceriga.artworkToolbar';
const readPlace = (): BarPlace => { try { const v = JSON.parse(localStorage.getItem(PLACE_KEY) ?? ''); if (v && (v.mode === 'free' || v.mode === 'dock')) return v; } catch { /* default */ } return { mode: 'follow' }; };
const DOCK_ZONE = 64, DOCK_INSET = 12;
/** Menus open away from a docked side. */
const MenuSide = createContext<'top' | 'bottom' | 'left' | 'right' | undefined>(undefined);

type Frame = { left: number; right: number; top: number; bottom: number };
/**
 * The visible canvas, in the toolbar's own units (its host is the garment's design area, which can be larger or
 * smaller than what is on screen): inside the workspace, right of the canvas tool rail, above the bottom canvas bar.
 */
function frameFor(host: HTMLElement): Frame {
  const h = host.getBoundingClientRect(), ui = h.width / Math.max(1, host.offsetWidth) || 1;
  const space = (host.closest('.builder-workspace') ?? host).getBoundingClientRect();
  const rail = document.querySelector<HTMLElement>('.artwork-canvas-tools')?.getBoundingClientRect();
  const spaceNode = host.closest('.builder-workspace') ?? document;
  // The bottom controls: the view bar, and on iPad the View and Shift buttons beside it.
  const bar = [...spaceNode.querySelectorAll<HTMLElement>('[aria-label="Canvas controls"], [aria-label="Label canvas controls"], .canvas-dock'), ...document.querySelectorAll<HTMLElement>('.ceriga-builder-shell .tablet-view-toggle, .ceriga-builder-shell .tablet-modifier')]
    .map(node => node.getBoundingClientRect()).filter(box => box.width > 0 && box.height > 0).sort((a, b) => a.top - b.top)[0];
  let left = Math.max(space.left, h.left - 1e4), right = Math.min(space.right, innerWidth), top = Math.max(space.top, 0), bottom = Math.min(space.bottom, innerHeight);
  // Stay inside every box that clips the canvas (the label and packaging editors clip their board), or the bar
  // could be dropped where it is technically allowed but cut off and lost.
  for (let node = host.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const clip = node.getBoundingClientRect();
      if (clip.width > 40 && clip.height > 40) { left = Math.max(left, clip.left); right = Math.min(right, clip.right); top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
    }
    if (node.classList.contains('builder-workspace')) break;
  }
  // A tool column on the left pushes the bar right; a tool bar across the top (iPad) pushes it down.
  if (rail && rail.width && rail.width > rail.height * 1.5 && rail.top < space.top + space.height / 3) top = Math.max(top, rail.bottom + 4);
  else if (rail && rail.width && rail.left < space.left + space.width / 3) left = Math.max(left, rail.right + 4);
  if (bar && bar.height && bar.top > space.top + space.height / 2) bottom = Math.min(bottom, bar.top);
  return { left: (left - h.left) / ui + DOCK_INSET, right: (right - h.left) / ui - DOCK_INSET, top: (top - h.top) / ui + DOCK_INSET, bottom: (bottom - h.top) / ui - DOCK_INSET };
}

/**
 * The single context toolbar of the Artwork engine (plan §7): the most frequent actions for the selection.
 * It follows the selection (above it, flipping below near the top edge), or stays where the user moved or docked it;
 * its controls always belong to the artwork that is selected.
 */
export function ContextToolbar({ anchor, hostWidth, hostHeight = 0, actions, overflow, modes, label = 'Selection actions', hidden = false }: {
  anchor: AnchorRect | null; hostWidth: number; hostHeight?: number; actions: ContextAction[]; overflow?: ContextAction[];
  /** How the selection is being transformed (Move, Distort, Warp): a segmented row above the actions. */
  modes?: ContextAction[]; label?: string; hidden?: boolean;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [place, setPlace] = useState<BarPlace>(readPlace);
  const [drag, setDrag] = useState<{ x: number; y: number; dock: 'left' | 'right' | null } | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const shown = Boolean(anchor) && !hidden;
  useEffect(() => { try { if (place.mode === 'follow') localStorage.removeItem(PLACE_KEY); else localStorage.setItem(PLACE_KEY, JSON.stringify(place)); } catch { /* not kept */ } }, [place]);
  // Measure when the bar's size changes, not on every render (each read forces a page layout).
  useLayoutEffect(() => {
    const node = bar.current; if (!node) return;
    const measure = () => { setSize({ width: node.offsetWidth, height: node.offsetHeight }); const host = node.offsetParent as HTMLElement | null; if (host) setFrame(frameFor(host)); };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(node);
    const host = node.offsetParent as HTMLElement | null; if (host) observer.observe(host);
    addEventListener('resize', measure);
    return () => { observer.disconnect(); removeEventListener('resize', measure); };
  }, [shown, place.mode === 'dock']);
  // Docked at the bottom of the visible canvas, just above the view controls (like a drawing app's transform bar),
  // on every device; it re-measures as the selection or view changes, so it never covers the controls or gets lost.
  const tabletDock = true;
  useLayoutEffect(() => {
    if (!tabletDock) return;
    const host = bar.current?.offsetParent as HTMLElement | null; if (host) setFrame(frameFor(host));
  }, [tabletDock, anchor?.x, anchor?.y, anchor?.width, anchor?.height, hostWidth, hostHeight]);
  if (!anchor || hidden) return null;

  const docked = drag ? drag.dock : place.mode === 'dock' ? place.side : null;
  let style: { left: number; top: number }, side: 'top' | 'bottom' = 'bottom', mode: 'follow' | 'free' | 'dock' = place.mode;
  const f = frame ?? { left: EDGE, right: hostWidth - EDGE, top: EDGE, bottom: hostHeight - EDGE };
  const clampLeft = (left: number) => Math.max(f.left, Math.min(Math.max(f.left, f.right - size.width), left));
  const clampTop = (top: number) => Math.max(f.top, Math.min(Math.max(f.top, f.bottom - size.height), top));
  // Free and docked positions are kept as fractions of the visible canvas, so they survive zoom and window changes.
  const across = (x: number) => f.left + x * Math.max(1, f.right - f.left), down = (y: number) => f.top + y * Math.max(1, f.bottom - f.top);
  if (tabletDock) { mode = 'free'; side = 'top'; style = { left: clampLeft((f.left + f.right) / 2 - size.width / 2), top: Math.max(f.top, f.bottom - size.height) }; }
  else if (drag && !drag.dock) { mode = 'free'; style = { left: clampLeft(drag.x - 14), top: clampTop(drag.y - size.height / 2) }; }
  else if (docked) {
    mode = 'dock';
    const centre = drag ? drag.y : place.mode === 'dock' ? down(place.y) : down(.5);
    style = { left: docked === 'left' ? f.left : f.right - size.width, top: clampTop(centre - size.height / 2) };
  } else if (place.mode === 'free') { style = { left: clampLeft(across(place.x)), top: clampTop(down(place.y)) }; }
  else { const placed = contextBarPlacement(anchor, hostWidth, hostHeight, size.width); style = { left: placed.left, top: placed.top }; side = placed.side; }

  // Dragging by the grip: positions are in the canvas's own units (the Builder interface is scaled).
  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const host = bar.current?.offsetParent as HTMLElement | null; if (!host) return;
    event.preventDefault(); event.stopPropagation();
    const grip = event.currentTarget; grip.setPointerCapture(event.pointerId);
    const edges = frameFor(host); setFrame(edges);
    const at = (e: PointerEvent | ReactPointerEvent) => { const box = host.getBoundingClientRect(), ui = box.width / Math.max(1, host.offsetWidth) || 1; const x = (e.clientX - box.left) / ui, y = (e.clientY - box.top) / ui; return { x, y, dock: x < edges.left + DOCK_ZONE ? 'left' as const : x > edges.right - DOCK_ZONE ? 'right' as const : null }; };
    let last = at(event), moved = false;
    // One update per frame: the Pencil reports up to 240 moves a second, and each re-rendered the bar.
    let frame = 0;
    const move = (e: PointerEvent) => { last = at(e); moved = true; if (!frame) frame = requestAnimationFrame(() => { frame = 0; setDrag(last); }); };
    const end = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      setDrag(null);
      if (!moved) return;
      const w = Math.max(1, edges.right - edges.left), h = Math.max(1, edges.bottom - edges.top), clamp = (v: number) => Math.max(0, Math.min(1, v));
      if (last.dock) setPlace({ mode: 'dock', side: last.dock, y: clamp((last.y - edges.top) / h) });
      else setPlace({ mode: 'free', x: clamp((last.x - 14 - edges.left) / w), y: clamp((last.y - (bar.current?.offsetHeight ?? 36) / 2 - edges.top) / h) });
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  };

  return <MenuSide.Provider value={docked === 'left' ? 'right' : docked === 'right' ? 'left' : undefined}>
    <div ref={bar} className="cx-context-bar" role="toolbar" aria-label={label} aria-orientation={docked ? 'vertical' : 'horizontal'} data-side={side} data-place={mode} data-dock={docked ?? undefined} data-dragging={drag ? '' : undefined} data-tablet-dock={tabletDock ? '' : undefined} data-has-modes={modes?.length ? '' : undefined}
      style={style} onPointerDown={event => event.stopPropagation()}>
      <button type="button" className="cx-context-bar__grip" aria-label="Move toolbar" title={place.mode === 'follow' ? 'Drag to move · drop at a side to dock' : 'Drag to move · double-click to follow the selection'}
        onPointerDown={startDrag} onDoubleClick={() => setPlace({ mode: 'follow' })}
        onKeyDown={event => { if (event.key === 'Escape' || event.key === 'Home') { event.preventDefault(); setPlace({ mode: 'follow' }); } if (event.key === 'ArrowLeft') { event.preventDefault(); setPlace({ mode: 'dock', side: 'left', y: .5 }); } if (event.key === 'ArrowRight') { event.preventDefault(); setPlace({ mode: 'dock', side: 'right', y: .5 }); } }}>
        <GripVertical size={14} aria-hidden="true" />
      </button>
      {modes?.length ? <div className="cx-context-bar__modes" role="group" aria-label="Transform">
        {modes.map(mode => <button key={mode.id} type="button" className="cx-context-bar__mode" aria-pressed={Boolean(mode.pressed)} disabled={mode.disabled} onClick={mode.onSelect}>{mode.icon}<span>{mode.label}</span></button>)}
      </div> : null}
      <div className="cx-context-bar__row">
        {actions.map(action => <ActionItem key={action.id} action={action} />)}
        {overflow?.length ? <><span className="cx-context-bar__sep" aria-hidden="true" /><ActionMenu action={{ id: 'more', label: 'More actions', icon: <MoreHorizontal size={16} />, menu: overflow }} /></> : null}
      </div>
    </div>
    {drag?.dock && <div className="cx-context-dock-hint" data-side={drag.dock} style={{ left: drag.dock === 'left' ? f.left - 4 : f.right - 44, top: f.top, height: Math.max(0, f.bottom - f.top) }} aria-hidden="true" />}
  </MenuSide.Provider>;
}

function ActionItem({ action }: { action: ContextAction }) {
  if (action.id.startsWith('sep')) return <span className="cx-context-bar__sep" aria-hidden="true" />;
  if (action.render) return <span className="cx-context-bar__custom" title={action.label}>{action.render}</span>;
  if (action.menu) return <ActionMenu action={action} />;
  return <button type="button" className="cx-context-bar__btn" aria-label={action.label} title={action.label} aria-pressed={action.pressed}
    data-tone={action.tone} data-labelled={action.showLabel || undefined} disabled={action.disabled} onClick={action.onSelect}>
    {action.icon}{action.showLabel && <span>{action.label}</span>}
  </button>;
}

function ActionMenu({ action }: { action: ContextAction }) {
  const side = useContext(MenuSide);
  return <Menu.Root modal={false}>
    <Menu.Trigger asChild>
      <button type="button" className="cx-context-bar__btn" aria-label={action.label} title={action.label} data-labelled={action.showLabel || undefined}>
        {action.icon}{action.showLabel && <span>{action.label}</span>}
      </button>
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Content className="cx-context-menu" side={side ?? 'top'} sideOffset={8} align={side ? 'start' : 'center'} collisionPadding={12}>
        {action.menu!.map(item => item.id.startsWith('sep')
          ? <Menu.Separator key={item.id} className="cx-context-menu__sep" />
          : <Menu.Item key={item.id} className="cx-context-menu__item" data-tone={item.tone} disabled={item.disabled} onSelect={() => item.onSelect?.()}>
              {item.icon}<span>{item.label}</span>
            </Menu.Item>)}
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>;
}
