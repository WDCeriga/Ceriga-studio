import { useId } from 'react';
import './assistant.css';

/** A compact yarn mark, with clear strands at toolbar sizes. */
export function WoolMark({ size = 18, busy = false, className }: { size?: number; busy?: boolean; className?: string }) {
  const clip = 'ceriga-yarn-' + useId().replace(/[^a-z0-9_-]/gi, '');
  return (
    <svg className={['cai-wool', busy ? 'is-busy' : '', className].filter(Boolean).join(' ')} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><circle cx="11" cy="11" r="9" /></clipPath></defs>
      <path className="cai-wool-tail" d="M16.8 17.4c1.7 1.8 4.2 1.7 4.2-.3 0-.8-.4-1.3-1-1.7" />
      <g className="cai-wool-core">
      <circle className="cai-wool-body" cx="11" cy="11" r="9" />
      <g clipPath={`url(#${clip})`}>
        <g className="cai-wool-strands">
          <path d="M3 5.2c5.8.8 10.9 5.9 12.1 14.5" />
          <path d="M6.7 2.8c6 2 10.4 7.7 11 14.9" />
          <path d="M2 12.5c4.4-3 10.3-3.8 17.7-1.9" />
          <path d="M3.3 16.3c4.3-2.7 9.5-3.2 15-1.5" />
        </g>
      </g>
      </g>
    </svg>
  );
}
