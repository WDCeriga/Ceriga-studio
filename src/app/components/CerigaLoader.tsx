import { useEffect, useState, type CSSProperties } from 'react';
import '../../styles/loader.css';

const LETTERS = 'CERIGA'.split('');
const MARK_FONT = '800 44px "Ceriga Mark"';
const markFontReady = () => typeof document === 'undefined' || !document.fonts || document.fonts.check(MARK_FONT);

/** The seam and needle are sized from the word, so they wait for the wordmark font: the wider fallback
 *  would otherwise set where the needle starts, well left of the word. */
function useMarkFont() {
  const [ready, setReady] = useState(markFontReady);
  useEffect(() => {
    if (ready) return;
    let live = true;
    const done = () => { if (live) setReady(true); };
    document.fonts.load(MARK_FONT).then(done, done);
    const fallback = window.setTimeout(done, 3000);
    return () => { live = false; window.clearTimeout(fallback); };
  }, [ready]);
  return ready;
}

type Variant = 'page' | 'overlay' | 'area' | 'inline';

/**
 * The CERIGA. wordmark, sewn in: a machine needle runs a stitch under the word, each letter rises as it
 * passes, and the red dot is the knot that ties the thread off. Then the seam unpicks and it sews again.
 * page: fills the screen (route and data loads). overlay: covers everything (signing in, opening an editor).
 * area: covers its positioned parent. inline: small, for inside a panel.
 */
export function CerigaLoader({
  label,
  variant = 'page',
  tone = 'auto',
  delay,
  className,
}: {
  label?: string;
  variant?: Variant;
  tone?: 'auto' | 'light' | 'dark';
  /** Seconds before it shows; fast loads finish first and never flash it. */
  delay?: number;
  className?: string;
}) {
  const fontReady = useMarkFont();
  const style = delay != null ? ({ '--cl-delay': `${delay}s` } as CSSProperties) : undefined;
  return (
    <div
      className={['cl', `cl-${variant}`, className].filter(Boolean).join(' ')}
      data-tone={tone}
      style={style}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="cl-mark" aria-hidden="true">
        <span className="cl-word">
          {LETTERS.map((letter, i) => (
            <span key={i} className="cl-l" style={{ '--i': i } as CSSProperties}><span>{letter}</span></span>
          ))}
          <span className="cl-dot" />
        </span>
        {fontReady && <>
        {/* The seam: a running stitch of red thread, sewn in by the needle and tied off as the dot. */}
        <svg className="cl-seam" viewBox="0 0 160 4" preserveAspectRatio="none"><line x1="2" y1="2" x2="158" y2="2" vectorEffect="non-scaling-stroke" /></svg>
        <span className="cl-run">
          <span className="cl-needle">
            <svg viewBox="-12 0 20 44">
              <path className="cl-thread" d="M4 31 C 1 34, -4 38, -11 41" />
              <rect className="cl-shank" x="1" y="0" width="6" height="11" rx="1.2" />
              <path className="cl-blade" d="M2.6 10.5 H5.4 L5 36 L4 41 L3 36 Z" />
              <ellipse className="cl-eye" cx="4" cy="31" rx=".75" ry="2.1" />
            </svg>
          </span>
        </span>
        </>}
      </span>
      {label ? <p className="cl-label">{label}</p> : <span className="sr-only">Loading</span>}
    </div>
  );
}

/** What to say while heading somewhere: editors get their name, everything else just loads. */
export function loadingLabelFor(pathname: string, search = ''): string | undefined {
  if (pathname.startsWith('/builder')) {
    if (search.includes('import=design')) return 'Opening your design';
    if (search.includes('import=photo')) return 'Opening Photo to mockup';
    if (search.includes('asset=')) return 'Opening Artwork Studio';
    return 'Opening the Builder';
  }
  if (pathname.startsWith('/artwork')) return 'Opening Artwork Studio';
  if (pathname.startsWith('/packaging')) return 'Opening Packaging';
  if (pathname.startsWith('/labels')) return 'Opening Labels';
  if (pathname.startsWith('/studio/tech-pack')) return 'Opening tech pack upload';
  if (pathname.startsWith('/dashboard')) return 'Getting your studio ready';
  return undefined;
}

/** Editors and flows get the full-screen loader; ordinary pages only cover the content. */
export function isFlowPath(pathname: string) {
  return /^\/(builder|artwork|packaging|labels|studio\/tech-pack|delivery)(\/|$)/.test(pathname);
}
