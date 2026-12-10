import { SEAM_FINISHES } from '../../features/panelling/seamFinishCatalog';
import type { PanellingSeam } from '../../features/panelling/panellingTypes';

/** Use the same fields as the manual seam inspector, including the visible thread colour. */
export function panelSeamStyle(existing: Partial<PanellingSeam> | undefined, args: Record<string, unknown>): Partial<PanellingSeam> {
  const patch: Partial<PanellingSeam> = {};
  if (args.finish !== undefined) {
    if (!SEAM_FINISHES.some(row => row.id === args.finish)) throw new Error('Choose a native seam finish.');
    patch.finish = args.finish as PanellingSeam['finish'];
  }
  for (const [input, field] of [['colour', 'threadColour'], ['edge_colour', 'seamColour']] as const) {
    const value = args[input];
    if (value !== undefined) {
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Seam colours must be hex colours.');
      patch[field] = value;
    }
  }
  // Legacy colour requests meant the whole visible seam, including a piping/binding edge.
  if (typeof args.colour === 'string' && args.edge_colour === undefined) patch.seamColour = args.colour;
  for (const [input, field, min, max] of [['finish_width', 'finishWidth', .5, 8], ['stitch_length', 'stitchLength', 1, 12]] as const) {
    const value = args[input];
    if (value !== undefined) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`Use the native ${input} range ${min}–${max}.`);
      patch[field] = value;
    }
  }
  patch.mirrorLinked = typeof args.mirror === 'boolean' ? args.mirror : existing?.mirrorLinked ?? false;
  return patch;
}
