import './assistant.css';

/**
 * Ceriga AI's mark: a ball of red wool with a loose end of yarn.
 * Idle, the loose end sways. While working, the strands roll inside the ball as if it's being wound.
 */
export function WoolMark({ size = 18, busy = false, className }: { size?: number; busy?: boolean; className?: string }) {
  return (
    <svg className={['cai-wool', busy ? 'is-busy' : '', className].filter(Boolean).join(' ')} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="cai-wool-ball"><circle cx="11" cy="11" r="8.4" /></clipPath>
      </defs>
      <path className="cai-wool-tail" d="M16.6 16.9c1.6 1.4 3.4 1.6 4.4.6.9-.9.5-2.3-.4-3" />
      <circle className="cai-wool-body" cx="11" cy="11" r="8.4" />
      <g clipPath="url(#cai-wool-ball)">
        <g className="cai-wool-strands">
          <path d="M4.3 5.9c3.4 2.3 5.6 6.9 5.9 13.2" />
          <path d="M7.9 3.1c3.6 2.6 6 7.6 6.2 14.9" />
          <path d="M12.4 2.7c3 2.6 5 6.6 5.6 11.8" />
          <path d="M2.8 12.6c3.6-3.1 8.9-4.7 15-4.1" />
          <path d="M4.6 16.7c3.3-2.4 7.7-3.5 12.8-3" />
        </g>
      </g>
    </svg>
  );
}
