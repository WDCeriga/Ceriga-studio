import { readNeckDrawing } from './neckDrawings';

type HoodieNeckline = { front: string; back: string; inside: string; frontInk: string; backInk: string };
const FILES = { crew: 'crew', 'thin-crew': 'thincrew', v: 'vneck', 'deep-v': 'deep-vneck', scoop: 'scoop', polo: 'polo' } as const;
export type HoodieNecklineArtwork = Record<keyof typeof FILES, HoodieNeckline>;

/** Traced collar drawings for hoodless hoodies, read only when one is on screen (loadHoodieNeckArtwork). */
export async function readHoodieNecklines(): Promise<HoodieNecklineArtwork> {
  const entries = await Promise.all(Object.entries(FILES).map(async ([id, file]) => {
    const read = (part: string) => readNeckDrawing(`regular.${file}.${part}`);
    const [front, back, inside, frontInk, backInk] = await Promise.all([read('front.ribbed.neck'), read('back.ribbed.neck'), read('front.ribbed.inner'), read('front.ribbed.outline'), read('back.ribbed.outline')]);
    return [id, { front, back, inside, frontInk, backInk }] as const;
  }));
  return Object.fromEntries(entries) as HoodieNecklineArtwork;
}
