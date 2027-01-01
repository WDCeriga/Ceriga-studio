import { readNeckDrawing } from './neckDrawings';

export type TankNeckAsset = { neck: string; inside: string; outline: string; cleanOutline?: string; cleanNeck?: string; cleanInside?: string };
const FITS = ['slim', 'regular', 'boxy', 'oversized'], NECKS = ['crew', 'thincrew', 'scoop', 'vneck', 'deep-vneck'];

/** Ribbed and smooth neck drawings shared by T-shirts and tanks, read only once a tank is on screen (loadTankNeckArtwork). */
export async function readTankNecks(): Promise<Record<string, TankNeckAsset>> {
  const entries = await Promise.all(FITS.flatMap(fit => NECKS.map(async kind => {
    const read = (part: string) => readNeckDrawing(`${fit}.${kind}.front.${part}`);
    const [neck, inside, outline, cleanOutline, cleanNeck, cleanInside] = await Promise.all([read('ribbed.neck'), read('ribbed.inner'), read('ribbed.outline'), read('clean.outline'), read('clean.neck'), read('clean.inner')]);
    return [`${fit}.${kind}`, { neck, inside, outline, cleanOutline, cleanNeck, cleanInside }] as const;
  })));
  return Object.fromEntries(entries);
}
