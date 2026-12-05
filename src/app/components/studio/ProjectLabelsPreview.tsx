import { LabelArtwork } from '../builder/LabelArtwork';
import type { GarmentLabel } from '../../data/garmentLabels';

/** Thumbnail of a saved label set: up to four labels, side by side, at their real proportions. */
export function ProjectLabelsPreview({ state }: { state: unknown }) {
  const labels = ((state as { garmentLabels?: GarmentLabel[] } | null)?.garmentLabels ?? []).slice(0, 4);
  if (!labels.length) return null;
  return (
    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6%', width: '100%', height: '100%', padding: '8%' }}>
      {labels.map((label) => (
        <svg key={label.id} viewBox={`0 0 ${label.widthMm} ${label.heightMm}`} style={{ flex: `0 1 ${Math.round(80 / labels.length)}%`, maxHeight: '80%', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.12))' }} aria-hidden="true">
          <LabelArtwork label={label} />
        </svg>
      ))}
    </span>
  );
}
