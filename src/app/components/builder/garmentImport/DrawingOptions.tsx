import { Check } from 'lucide-react';
import { padSketch, SKETCH_FILE_NAME } from '../../../lib/startHandoff';
import type { DrawingOption } from '../../assistant/transport';
import './drawing-options.css';

/** The chosen drawing as the front image, with room around it. Its name marks it as Ceriga's own line drawing. */
export async function drawingFile(option: DrawingOption): Promise<File> {
  const blob = await padSketch(await (await fetch(option.image)).blob());
  return new File([blob], SKETCH_FILE_NAME, { type: blob.type || 'image/png' });
}

/** Drawings made from the customer's words, side by side, to pick one from. */
export function DrawingOptions({ options, picked, onPick }: { options: DrawingOption[]; picked: number | null; onPick: (index: number) => void }) {
  return <div className="gdo" role="group" aria-label="Drawings to choose from">{options.map((option, index) => {
    const name = option.name || `Version ${index + 1}`;
    return <button key={index} type="button" className="gdo-card" aria-pressed={picked === index} aria-label={option.note ? `${name}. ${option.note}` : name} onClick={() => onPick(index)}>
      <span className="gdo-art"><img src={option.image} alt="" draggable={false}/><i aria-hidden="true"><Check size={12} strokeWidth={3}/></i></span>
      <strong>{name}</strong>{option.note && <small>{option.note}</small>}
    </button>;
  })}</div>;
}
