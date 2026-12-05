import type { CSSProperties } from 'react';
import '../../styles/loader.css';

const LETTERS = 'CERIGA'.split('');

type Variant = 'page' | 'overlay' | 'area' | 'inline';

/**
 * The CERIGA. wordmark loading animation.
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
      <span className="cl-word" aria-hidden="true">
        {LETTERS.map((letter, i) => (
          <span key={i} className="cl-l" style={{ '--i': i } as CSSProperties}><span>{letter}</span></span>
        ))}
        <span className="cl-dot" />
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
