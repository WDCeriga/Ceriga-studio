import type { DesignElement } from '../PrintStudioEditor';
import type { ImportedGarment } from '../../../data/importedGarment';
import { printPlacementOnDrawing } from '../../../lib/printExtraction';
import type { FoundPrint } from './GarmentImportStudio';

/*
 * Turning an uploaded design into a tech pack: what the analysis read is filled in here,
 * and every result stays an ordinary, editable Builder value.
 */

// The garment preview is a 700 square drawn 50 in from the left of the 800 × 700 artwork board;
// artwork positions are centres inside the print zone, which starts at (40, 42) on the board.
const GARMENT = { x: 50, y: 0, size: 700 };
const ZONE = { x: 40, y: 42 };

/** The drawing's garment extent for one view, as fractions of the 2048 canvas. */
function drawingBox(garment: ImportedGarment, view: 'front' | 'back') {
  const primary = garment.manifest.view ?? 'front';
  const parts = garment.manifest.regions.filter(part => part.structural && (part.view ?? primary) === view && part.bounds?.length === 4);
  if (!parts.length) return null;
  const x1 = Math.min(...parts.map(part => part.bounds[0])), y1 = Math.min(...parts.map(part => part.bounds[1]));
  const x2 = Math.max(...parts.map(part => part.bounds[2])), y2 = Math.max(...parts.map(part => part.bounds[3]));
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : null;
}

/** A found print as artwork on the garment, where it sat on the upload. */
export function designPrintArtwork(garment: ImportedGarment, print: FoundPrint, printMethod: DesignElement['printMethod']): DesignElement | null {
  const box = drawingBox(garment, print.view);
  if (!box) return null;
  const place = printPlacementOnDrawing(print, box);
  const width = place.width * GARMENT.size, height = place.height * GARMENT.size;
  if (width < 4 || height < 4) return null;
  return {
    id: `design-print:${print.id}`, type: 'image', content: print.dataUrl, layerName: 'Print from design',
    x: GARMENT.x - ZONE.x + (place.x + place.width / 2) * GARMENT.size,
    y: GARMENT.y - ZONE.y + (place.y + place.height / 2) * GARMENT.size,
    width, height, rotation: 0, side: print.view, printMethod,
    aspectLocked: true, imagePixels: { width: print.width, height: print.height },
  } as DesignElement;
}

// First match wins, so the more specific words come first.
const FABRIC_WORDS: [RegExp, string][] = [
  [/brushed|napped|sherpa|polar/, 'brushed-fleece'],
  [/fleece/, 'heavyweight-fleece'],
  [/french terry|terry/, 'french-terry'],
  [/loopback|sweat/, 'loopback-jersey'],
  [/interlock/, 'interlock-jersey'],
  [/waffle|thermal/, 'waffle'],
  [/piqu/, 'pique'],
  [/denim|jean/, 'denim-twill'],
  [/twill|canvas|chino|woven/, 'cotton-twill'],
  [/nylon|taslan|shell|windbreaker/, 'nylon-taslan'],
  [/mesh/, 'mesh'],
  [/jersey|tee|knit/, 'single-jersey'],
];

/** The body fabric the analysis described, and rib for the trims when it saw rib. */
export function designFabricId(material: string | undefined): { body: string; rib?: string } | undefined {
  const text = (material ?? '').toLowerCase();
  const body = FABRIC_WORDS.find(([words]) => words.test(text))?.[1];
  if (!body) return undefined;
  return { body, ...(/\brib/.test(text) ? { rib: /2\s*x\s*2/.test(text) ? 'rib-2x2' : 'rib-1x1' } : {}) };
}

/** The Builder fit closest to how the analysis described it. */
export function designFit(fit: string | undefined): string | undefined {
  const text = (fit ?? '').toLowerCase();
  if (/oversize|boxy|voluminous|dropped/.test(text)) return 'oversized';
  if (/relaxed|loose|wide/.test(text)) return 'relaxed';
  if (/slim|fitted|skinny|tight/.test(text)) return 'slim';
  if (/regular|classic|standard|straight/.test(text)) return 'regular';
  return undefined;
}
