import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { padSketch, SKETCH_FILE_NAME } from '../../../lib/startHandoff';
import type { DrawingOption } from '../../assistant/transport';
import './drawing-options.css';

/** The chosen drawing as the front image, with room around it. Its name marks it as Ceriga's own line drawing. */
export async function drawingFile(option: DrawingOption): Promise<File> {
  const blob = await padSketch(await (await fetch(option.image)).blob());
  return new File([blob], SKETCH_FILE_NAME, { type: blob.type || 'image/png' });
}

/** The drawing without the empty page around it, so small and large products fill their card alike. */
async function trimmed(src: string): Promise<string> {
  const picture = new Image(); picture.src = src; await picture.decode();
  const size = 256, small = document.createElement('canvas'), look = small.getContext('2d', { willReadFrequently: true }); small.width = small.height = size;
  if (!look) return src;
  look.fillStyle = '#fff'; look.fillRect(0, 0, size, size); look.drawImage(picture, 0, 0, size, size);
  const { data } = look.getImageData(0, 0, size, size); let x0 = size, y0 = size, x1 = 0, y1 = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[(y * size + x) * 4 + 1] < 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  if (x1 <= x0) return src;
  const scale = picture.naturalWidth / size, side = Math.max(x1 - x0, y1 - y0) * scale * 1.16, cx = (x0 + x1) / 2 * scale, cy = (y0 + y1) / 2 * scale;
  const page = document.createElement('canvas'), context = page.getContext('2d'); page.width = page.height = 640;
  if (!context) return src;
  context.fillStyle = '#fff'; context.fillRect(0, 0, 640, 640); context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 320 - cx * 640 / side, 320 - cy * 640 / side, picture.naturalWidth * 640 / side, picture.naturalHeight * 640 / side);
  return page.toDataURL('image/png');
}
function Picture({ src }: { src: string }) {
  const [shown, setShown] = useState('');
  useEffect(() => { let live = true; void trimmed(src).catch(() => src).then(next => { if (live) setShown(next); }); return () => { live = false; }; }, [src]);
  return shown ? <img src={shown} alt="" draggable={false}/> : null;
}

/** Drawings made from the customer's words, side by side, to pick one from. */
export function DrawingOptions({ options, picked, onPick }: { options: DrawingOption[]; picked: number | null; onPick: (index: number) => void }) {
  return <div className="gdo" role="group" aria-label="Drawings to choose from">{options.map((option, index) => {
    const name = option.name || `Version ${index + 1}`;
    return <button key={index} type="button" className="gdo-card" aria-pressed={picked === index} aria-label={option.note ? `${name}. ${option.note}` : name} onClick={() => onPick(index)}>
      <span className="gdo-art"><Picture src={option.image}/><i aria-hidden="true"><Check size={12} strokeWidth={3}/></i></span>
      <strong>{name}</strong>{option.note && <small>{option.note}</small>}
    </button>;
  })}</div>;
}
