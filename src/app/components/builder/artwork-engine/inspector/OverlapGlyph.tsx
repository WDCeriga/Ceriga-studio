import type { OverlapMode } from '../geometry/overlapModes';

/** Two crossing discs, drawn the way each choice treats them. */
export function OverlapGlyph({ mode, size = 34 }: { mode: OverlapMode; size?: number }) {
  const back = '#9b9b96', front = '#1f1f1d', lens = 'M16 5.7a9 9 0 0 1 0 14.6a9 9 0 0 1 0-14.6Z';
  const A = <circle cx="11" cy="13" r="8.8" fill={back} />, B = <circle cx="21" cy="13" r="8.8" fill={front} />;
  return <svg className="cx-overlap-glyph" width={size} height={size * 26 / 32} viewBox="0 0 32 26" aria-hidden="true">
    {mode === 'none' && <>{A}{B}</>}
    {mode === 'colour' && <>{A}{B}<path d={lens} fill="#e5402f" /></>}
    {mode === 'through' && <>{A}{B}<path d={lens} fill={back} /></>}
    {mode === 'gap' && <>{A}<circle cx="21" cy="13" r="11" fill="#fff" />{B}</>}
    {mode === 'hollow' && <path d="M11 4.2a8.8 8.8 0 1 0 0 17.6a8.8 8.8 0 1 0 0-17.6M21 4.2a8.8 8.8 0 1 0 0 17.6a8.8 8.8 0 1 0 0-17.6" fill={front} fillRule="evenodd" />}
    {mode === 'inside' && <>{A}<path d={lens} fill={front} /></>}
    {mode === 'mix' && <><circle cx="11" cy="13" r="8.8" fill="#c9c9c5" /><circle cx="21" cy="13" r="8.8" fill="#b1b1ac" /><path d={lens} fill="#6f6f6a" /></>}
    {mode === 'invert' && <><circle cx="11" cy="13" r="8.4" fill="#fff" stroke={front} />{B}<path d={lens} fill="#fff" /></>}
  </svg>;
}
