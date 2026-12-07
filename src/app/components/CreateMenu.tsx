import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import presetHoodie from '../assets/home/hoodie-green.webp';
import presetTee from '../assets/home/tee-white.webp';
import presetJogger from '../assets/home/jogger-sand.webp';
import presetTank from '../assets/home/tank-ink.webp';
import { currentAppScale } from '../lib/appScale';
import { useSheet } from './Sheet';

const BASES = [
  { id: 'hd-001', name: 'Hoodie', img: presetHoodie, h: 52, bg: 'var(--cx-tile-sage)' },
  { id: 'ts-001', name: 'T-shirt', img: presetTee, h: 48, bg: 'var(--cx-tile-putty)' },
  { id: 'tr-001', name: 'Joggers', img: presetJogger, h: 58, bg: 'var(--cx-tile-sand)' },
  { id: 'tk-001', name: 'Tank top', img: presetTank, h: 45, bg: 'var(--cx-tile-cloud)' },
];

const line = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

const PATHS = [
  { to: '/studio/tech-pack', phone: true, title: 'Upload a tech pack', sub: 'We check it and quote', icon: <svg {...line}><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4" /></svg> },
  { to: '/create/new/design', phone: true, title: 'From a design', sub: 'Turn your design into a tech pack', icon: <svg {...line}><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3" /></svg> },
  { to: '/create/new/artwork', title: 'Artwork Studio', sub: 'Prints, patches and type', icon: <svg {...line}><circle cx="12" cy="12" r="8" /><circle cx="9" cy="10" r="1.2" /><circle cx="14.5" cy="9" r="1.2" /><path d="M8 15c2 1.5 6 1.5 8 0" /></svg> },
  { to: '/create/new/labels', title: 'Labels', sub: 'Neck, care and hang tags', icon: <svg {...line}><path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" /></svg> },
  { to: '/create/new/packaging', title: 'Packaging', sub: 'Mailers, polybags and boxes', icon: <svg {...line}><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" /></svg> },
];

/**
 * New project, one click from anywhere: the four bases straight into the Builder, the other ways
 * to start below. A popover beside the sidebar on desktop, a bottom sheet on phones (CSS decides).
 */
export function CreateMenu({ open, onClose, returnFocus, anchor }: { open: boolean; onClose: () => void; returnFocus?: HTMLElement | null; anchor?: HTMLElement | null }) {
  const panel = useRef<HTMLDivElement>(null);
  // Phones: a real bottom sheet (swipe down to close, page behind stays put).
  const phone = typeof window !== 'undefined' && window.innerWidth < 768;
  useSheet(panel, open && phone, onClose);

  useEffect(() => {
    if (!open) return;
    const first = panel.current?.querySelector<HTMLElement>('a,button');
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a,button')];
        const [head, tail] = [items[0], items[items.length - 1]];
        if (event.shiftKey && document.activeElement === head) { event.preventDefault(); tail?.focus(); }
        else if (!event.shiftKey && document.activeElement === tail) { event.preventDefault(); head?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); returnFocus?.focus(); };
  }, [open, onClose, returnFocus]);

  // Opened from a page button: sit under it, right-aligned. Phones keep the bottom sheet.
  const rect = open && anchor && typeof window !== 'undefined' && window.innerWidth >= 768 ? anchor.getBoundingClientRect() : null;
  const zoom = currentAppScale(); // screen pixels → CSS pixels on the scaled page
  const placed = rect ? { left: 'auto', right: Math.max(8, window.innerWidth - rect.right) / zoom, top: (rect.bottom + 8) / zoom, transformOrigin: 'right top' } : undefined;
  if (!open) return null;
  return (
    <>
      <button type="button" className="cx-create-scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div ref={panel} className="cx-create" style={placed} role="dialog" aria-modal="true" aria-label="New project" onClick={(event) => { if ((event.target as Element).closest('a')) onClose(); }}>
        <span className="cx-create-grip" data-sheet-grab aria-hidden="true" />
        <div className="cx-create-head cx-desk-only">
          <h2 id="cx-create-title">Start a garment</h2>
          <Link to="/create/garment" className="cx-create-more">All garments</Link>
        </div>
        <div className="cx-create-bases cx-desk-only">
          {BASES.map((base) => (
            <Link key={base.id} to={`/create/new/garment?base=${base.id}`} className="cx-create-base" style={{ background: base.bg }}>
              <img src={base.img} alt="" style={{ height: base.h }} />
              <span>{base.name}</span>
            </Link>
          ))}
        </div>
        <p className="cx-create-label cx-desk-only">Or start from</p>
        <div className="cx-create-head cx-phone-only" data-sheet-grab><h2>Start a tech pack</h2></div>
        <div className="cx-create-paths">
          {PATHS.map((path) => (
            <Link key={path.to} to={path.to} className={path.phone ? 'cx-create-path' : 'cx-create-path cx-desk-only'}>
              <span className="cx-create-ico">{path.icon}</span>
              <span className="cx-create-txt"><b>{path.title}</b><span>{path.sub}</span></span>
            </Link>
          ))}
        </div>
        <p className="cx-phone-only cx-phone-note cx-create-note">Garment, artwork and packaging design open on iPad or computer.</p>
        <Link to="/create" className="cx-create-foot">See every way to start <ArrowRight size={13} /></Link>
      </div>
    </>
  );
}
