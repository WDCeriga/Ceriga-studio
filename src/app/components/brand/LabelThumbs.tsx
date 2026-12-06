import { LabelArtwork } from '../builder/LabelArtwork';
import type { GarmentLabel } from '../../data/garmentLabels';

/** Real renders of a saved label set (loaded on demand, so the Brand Kit page stays light). */
export default function LabelThumbs({ labels, max = 4 }: { labels: GarmentLabel[]; max?: number }) {
  return (
    <>
      {labels.slice(0, max).map((label) => (
        <figure key={label.id} className="bk-lab">
          <span className="bk-lab-art">
            <svg viewBox={`-1 -1 ${label.widthMm + 2} ${label.heightMm + 2}`} style={{ aspectRatio: `${label.widthMm + 2} / ${label.heightMm + 2}` }} aria-hidden="true"><LabelArtwork label={label} careSample /></svg>
          </span>
          <figcaption><b>{label.name || ({ neck: 'Main label', care: 'Care label', tag: 'Tag', hand: 'Hang tag' } as Record<string, string>)[label.category]}</b><span>{label.widthMm} × {label.heightMm} mm</span></figcaption>
        </figure>
      ))}
    </>
  );
}
