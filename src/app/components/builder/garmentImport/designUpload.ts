import type { DesignElement } from '../PrintStudioEditor';
import type { ImportedGarment } from '../../../data/importedGarment';
import { printPlacementOnDrawing } from '../../../lib/printExtraction';
import type { FoundPrint } from './GarmentImportStudio';
import { alignPhotoGarment, centrePrint, type ArtworkBox } from '../../../lib/photoArtwork';
import type { PhotoRead } from '../../../lib/printExtraction';
import type { StitchSettings } from '../../../data/tshirtStitching';
import { FADE_LOOKS, newFade, normaliseFades, type FadeLook, type GarmentFade } from '../../../data/garmentFades';
import { importedNeckBackingLayer, isInsidePart } from '../../../data/importedGarmentNeckBacking';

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
  const unit=Math.max(x2,y2)>2?2048:1;return x2 > x1 && y2 > y1 ? { x: x1/unit, y: y1/unit, width: (x2-x1)/unit, height: (y2-y1)/unit } : null;
}

/** What the photo reader said about artwork and stitching on one side. Garments read before it could say have neither. */
type ReaderNotes = { view?: string; artwork?: { box: number[] }[]; stitching?: { contrast: boolean; colour?: string; look?: string; heavy?: boolean }; fading?: { box: number[]; look: string; strength: number; colours?: string[] }[] };
function readerNotes(garment: ImportedGarment, side: 'front' | 'back'): ReaderNotes | undefined {
  const all = garment.sourceManifest as unknown as ReaderNotes & { frontView?: ReaderNotes; backView?: ReaderNotes }, own = all[side === 'front' ? 'frontView' : 'backView'];
  if (own?.artwork || own?.stitching || own?.fading) return own;
  return all.view === side || side === 'front' && all.view !== 'back' ? all : undefined;
}
export const designArtworkBoxes = (garment: ImportedGarment, side: 'front' | 'back') =>
  readerNotes(garment, side)?.artwork?.map(item => item.box).filter((box): box is [number, number, number, number] => box?.length === 4) as ArtworkBox[] | undefined;

/** The garment's stitching sewn in the thread the picture shows. It is the ordinary Stitching setup, so it stays editable. */
export function designStitching(garment: ImportedGarment, side: 'front' | 'back', thread: PhotoRead['thread']): ImportedGarment {
  const said = readerNotes(garment, side)?.stitching, colour = thread?.colour ?? said?.colour;
  if (garment.stitches || !colour || said && !said.contrast) return garment;
  const styles: Record<string, StitchSettings['style']> = { twin: 'double', zigzag: 'zigzag', overlock: 'overlock', flatlock: 'flatlock', chain: 'chain' }, style = styles[said?.look ?? ''];
  const heavy = said ? said.heavy : (thread?.weight ?? 0) > .006;
  return { ...garment, stitches: { visible: true, weight: 1, color: colour, ...(style ? { style } : {}), ...(heavy ? { thread: 'heavy' as const } : {}) } };
}

/** The fading and dye the picture shows, as ordinary placed fades on the Wash & finish page. */
export const designFades = (garment: ImportedGarment, side: 'front' | 'back'): GarmentFade[] => normaliseFades((readerNotes(garment, side)?.fading ?? []).flatMap((item, index) => {
  if (!Object.hasOwn(FADE_LOOKS, item.look) || item.box?.length !== 4) return [];
  const look = item.look as FadeLook, [left, top, right, bottom] = item.box, fade = newFade(look, side, 17 + index * 13);
  const place = { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
  return [{ ...fade, id: `photo-${side}-${index}`, strength: item.strength, ...(item.colours?.length ? { colours: item.colours } : {}),
    // Dip dye runs in from one end and tie dye covers the cloth: only which end, or how far, comes from the picture.
    ...(look === 'dip' ? (top < 1 - bottom ? { rotation: 180, y: bottom - fade.height / 2 } : { rotation: 0, y: top + fade.height / 2 }) : look === 'tiedye' && place.width * place.height > .5 ? {} : place) }];
}));

/** Prints on a cropped photo land where they sit on the garment, not where the crop would squeeze them. */
export async function placePhotoPrints(garment: ImportedGarment, side: 'front' | 'back', prints: FoundPrint[], mask: PhotoRead['mask']): Promise<FoundPrint[]> {
  const box = drawingBox(garment, side);
  if (!box || !prints.length) return prints;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = CELLS;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  for (const part of garment.parts) if (part.view === side && part.colorable && part.svg) {
    const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(part.svg)}`;
    await image.decode(); context.drawImage(image, 0, 0, CELLS, CELLS);
  }
  const pixels = context.getImageData(0, 0, CELLS, CELLS).data, drawn = new Uint8Array(CELLS * CELLS);
  for (let p = 0; p < drawn.length; p++) drawn[p] = pixels[p * 4 + 3] > 127 ? 1 : 0;
  const drawing = { data: drawn, width: CELLS, height: CELLS }, extent = alignPhotoGarment(mask, drawing, prints[0].garment, box);
  return prints.map(print => ({ ...print, garment: centrePrint(mask, drawing, extent, box, print.box) }));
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
    // Uploaded artwork may run over a seam or the garment's edge, as on the real thing; it is never shrunk to fit one part.
    garmentAllowEdgeWrap: true, aspectLocked: true, imagePixels: { width: print.width, height: print.height },
  } as DesignElement;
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

const CELLS = 256;
/**
 * A brand or care label seen through the opening of a hat, neck or hood: most of it lies on the inside of the garment,
 * so it is not a print on the outside. It stays in the list, switched off.
 */
export async function designInsideLabel(garment: ImportedGarment, print: FoundPrint): Promise<boolean> {
  // Whoever read the photo saw the labels themselves; the drawing below only helps when it shows the opening.
  const source = garment.sourceManifest as { insideLabels?: number[][]; view?: string }, seen = source.view === print.view ? source.insideLabels ?? [] : [], cut = print.box;
  const shared = seen.reduce((sum, [x0, y0, x1, y1]) => sum + Math.max(0, Math.min(cut.x + cut.width, x1) - Math.max(cut.x, x0)) * Math.max(0, Math.min(cut.y + cut.height, y1) - Math.max(cut.y, y0)), 0);
  if (shared > cut.width * cut.height * .45) return true;
  const box = drawingBox(garment, print.view);
  if (!box) return false;
  const place = printPlacementOnDrawing(print, box);
  const parts = garment.parts.filter(part => part.view === print.view && part.colorable && part.svg);
  const paint = async (svgs: string[]) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = CELLS;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const svg of svgs) {
      const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode(); context.drawImage(image, 0, 0, CELLS, CELLS);
    }
    return context.getImageData(0, 0, CELLS, CELLS).data;
  };
  const inside = await paint(parts.filter(isInsidePart).map(part => part.svg));
  const opening = await paint([importedNeckBackingLayer(garment, print.view)?.svgRaw].filter((svg): svg is string => Boolean(svg)));
  const outside = await paint(parts.filter(part => !isInsidePart(part)).map(part => part.svg));
  // Only a neck or hood opening counts on a top; on a hat the opening is lower down.
  const lowest = /\b(hat|cap|beanie|balaclava|visor)\b/i.test(garment.manifest.garmentType) ? 1 : box.y + box.height * .2;
  const picture = new Image(); picture.src = print.dataUrl; await picture.decode();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d', { willReadFrequently: true })!; context.drawImage(picture, 0, 0, 64, 64);
  const pixels = context.getImageData(0, 0, 64, 64).data;
  let all = 0, within = 0;
  for (let i = 0; i < 64 * 64; i++) {
    if (pixels[i * 4 + 3] < 128) continue;
    all++;
    const x = Math.floor((place.x + (i % 64 + .5) / 64 * place.width) * CELLS), y = Math.floor((place.y + (Math.floor(i / 64) + .5) / 64 * place.height) * CELLS);
    if (x < 0 || y < 0 || x >= CELLS || y >= CELLS) continue;
    const at = (y * CELLS + x) * 4 + 3;
    if (outside[at] < 128 && (inside[at] > 127 || opening[at] > 127 && y / CELLS < lowest)) within++;
  }
  return all > 0 && within / all >= .5;
}

/** White collar/yoke shapes are construction, not extracted logos. Only reject strong structural overlaps. */
export async function designStructuralPrint(garment:ImportedGarment,print:FoundPrint):Promise<boolean>{const box=drawingBox(garment,print.view);if(!box)return false;const p=printPlacementOnDrawing(print,box),area=p.width*p.height;if(!area)return false;const primary=garment.manifest.view??'front';const regions=garment.manifest.regions.filter(r=>r.structural&&(r.view??primary)===print.view&&/neck|collar|yoke|chest.?inset|hood/i.test(r.name+' '+r.semanticType));const overlap=regions.reduce((sum,r)=>{const unit=Math.max(...r.bounds)>2?2048:1;const[x0,y0,x1,y1]=r.bounds.map(v=>v/unit);return sum+Math.max(0,Math.min(p.x+p.width,x1)-Math.max(p.x,x0))*Math.max(0,Math.min(p.y+p.height,y1)-Math.max(p.y,y0))},0);if(overlap/area<.6)return false;const image=new Image();image.src=print.dataUrl;await image.decode();const c=document.createElement('canvas');c.width=128;c.height=Math.max(1,Math.round(128*image.height/image.width));const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0,c.width,c.height);const data=ctx.getImageData(0,0,c.width,c.height).data;let opaque=0,white=0;for(let i=0;i<data.length;i+=4)if(data[i+3]>160){opaque++;if(Math.min(data[i],data[i+1],data[i+2])>210&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])<20)white++}return opaque>0&&white/opaque>.85}
