import { useMemo } from 'react';
import type { GarmentLabel } from '../../../data/garmentLabels';
import { labelStarts } from '../../../lib/labelStarts';
import { HangCord, LabelShadow } from '../ItemMaterial';
import { LabelArtwork } from '../LabelArtwork';
import { useDesignFonts } from './SurfaceStudio';

/** An empty set shows real labels, all at one scale. Clicking one adds it as it looks. */
export function LabelStarts({ onPick }: { onPick: (label: GarmentLabel) => void }) {
  const fonts = useDesignFonts(), starts = useMemo(() => fonts ? labelStarts() : [], [fonts]);
  return <div className="label-starts">
    <p>Pick one to start</p>
    <div>{starts.map(({ name, label }) => <button type="button" key={name} aria-label={`Start with this ${name.toLowerCase()}`} onClick={() => onPick(structuredClone(label))}>
      <svg viewBox={`0 0 ${label.widthMm} ${label.heightMm}`} style={{ width: `calc(var(--mm) * ${label.widthMm})` }} aria-hidden="true"><LabelShadow label={label} /><HangCord label={label} /><LabelArtwork label={label} /></svg>
      <span>{name}</span>
    </button>)}</div>
  </div>;
}
