import { RIB_PITCH, RIB_WIDTHS, ribWidthMm } from '../../../data/ribWidth';
import './rib-width.css';

/**
 * Rib width for the ribbed parts in hand: neckband, cuffs, hem, waistband or a ribbed panel.
 * The four tiles show the ribs themselves; the slider covers everything in between.
 */
export function RibWidthControl({ label, partIds, widths, onChange }: { label: string; partIds: string[]; widths?: Record<string, number>; onChange: (pitch: number | undefined) => void }) {
  if (!partIds.length) return null;
  const pitch = widths?.[partIds[0]];
  return (
    <details open className="material-section-disclosure rw">
      <summary>Rib width<small>{label}</small></summary>
      <div className="rw-tiles" role="radiogroup" aria-label={`Rib width for ${label}`}>
        {RIB_WIDTHS.map(option => {
          const step = (option.pitch ?? 6) * .62;
          return <button key={option.id} type="button" role="radio" aria-checked={pitch === option.pitch} onClick={() => onChange(option.pitch)}>
            <i aria-hidden="true" style={{ backgroundImage: `repeating-linear-gradient(90deg, #d9d7d1 0 ${step * .74}px, #a9a69e ${step * .82}px ${step}px)` }} />
            <span>{option.label}</span>
          </button>;
        })}
      </div>
      <div className="rw-row">
        <input type="range" aria-label={`Rib width for ${label}`} min={RIB_PITCH.min} max={RIB_PITCH.max} step={1} value={pitch ?? 6}
          style={{ '--rw-fill': `${((pitch ?? 6) - RIB_PITCH.min) / (RIB_PITCH.max - RIB_PITCH.min) * 100}%` } as React.CSSProperties}
          onChange={event => onChange(Number(event.target.value))} />
        <output>{pitch ? `${ribWidthMm(pitch)} mm` : 'Standard'}</output>
      </div>
    </details>
  );
}
