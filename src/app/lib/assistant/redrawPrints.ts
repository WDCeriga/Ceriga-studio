import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import { editableSvgPath } from '../artworkMotifs';
import { mapShapePath } from '../artworkPathOperations';
import type { ShapePath } from '../shapeGeometry';

/**
 * Artwork on a reference is always made again with Ceriga's own tools; no picture of it is put on the garment.
 * This file holds what that needs: the outlines measured from the reference (so a redraw is accurate, not guessed),
 * and the rough shapes that hold a print's place until Ceriga AI has redrawn it.
 */
export type Outline = { id: string; colour: string; path: ShapePath; x: number; y: number; width: number; height: number; share: number; holes: number };
export type OutlineSet = { outlines: Outline[]; gridHeight: number; left: number };

const GRID = 1000, MAX_OUTLINES = 90;
const hexOf = (colour: string) => {
  const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(colour);
  return rgb ? '#' + rgb.slice(1, 4).map(value => Number(value).toString(16).padStart(2, '0')).join('') : colour.toLowerCase();
};
function boundsOf(path: ShapePath) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const part of [path, ...(path.subpaths ?? [])]) for (const node of part.nodes) for (const point of [node, node.in, node.out]) if (point) { x0 = Math.min(x0, point.x); y0 = Math.min(y0, point.y); x1 = Math.max(x1, point.x); y1 = Math.max(y1, point.y); }
  return { x0, y0, x1, y1 };
}
const areaOf = (path: ShapePath) => {
  const ring = (part: ShapePath) => Math.abs(part.nodes.reduce((sum, node, index) => { const next = part.nodes[(index + 1) % part.nodes.length]; return sum + node.x * next.y - next.x * node.y; }, 0)) / 2;
  return Math.max(0, ring(path) - (path.subpaths ?? []).reduce((sum, part) => sum + ring(part), 0));
};

/** Traced shapes on the drawing grid (1000 wide), biggest first, each with an id the AI can draw with. */
export function outlinesFromSvg(svg: string, width: number, height: number, prefix: string): OutlineSet {
  const scale = GRID / width, gridHeight = Math.round(height * scale);
  const all = [...svg.matchAll(/<path\s+fill="([^"]+)"[^>]*?\sd="([^"]+)"/g)].flatMap(([, fill, d]) => {
    const path = mapShapePath(editableSvgPath(d), point => ({ x: point.x * scale, y: point.y * scale })), box = boundsOf(path);
    if (!Number.isFinite(box.x0) || path.nodes.length < 3) return [];
    return [{ colour: hexOf(fill), path, x: Math.round((box.x0 + box.x1) / 2), y: Math.round((box.y0 + box.y1) / 2), width: Math.round(box.x1 - box.x0), height: Math.round(box.y1 - box.y0), share: areaOf(path) / (GRID * gridHeight), holes: path.subpaths?.length ?? 0 }];
  }).sort((a, b) => b.share - a.share);
  return { outlines: all.slice(0, MAX_OUTLINES).map((item, index) => ({ id: `${prefix}${index + 1}`, ...item })), gridHeight, left: Math.max(0, all.length - MAX_OUTLINES) };
}

/** Measured outlines stay in this tab, so the AI names one instead of copying hundreds of points. */
const measured = new Map<string, Outline>();
let sets = 0;
export function keepOutlines(svg: string, width: number, height: number): OutlineSet {
  const set = outlinesFromSvg(svg, width, height, `m${++sets}-`);
  set.outlines.forEach(outline => measured.set(outline.id, outline));
  return set;
}
export const outlinePath = (id: string) => measured.get(id)?.path;

/** Reads the outlines on a reference, or on a print cut from it, on this device. */
export async function measureOutlines(source: string, colours: number | undefined, signal: AbortSignal): Promise<OutlineSet> {
  const { tracePixels, runTraceWorker, TRACE_DEFAULTS } = await import('../imageTracing');
  const pixels = await tracePixels(source), { width, height } = pixels;
  const { svg } = await runTraceWorker(pixels, { ...TRACE_DEFAULTS, colours: colours ?? 8, autoColours: colours === undefined, detail: 75, ignoreWhite: false }, 'trace', undefined, signal);
  return keepOutlines(svg, width, height);
}

const STAND_IN = 'design-print:';
/** Rough shapes from an uploaded design, waiting for Ceriga AI to redraw them properly. */
export const isStandIn = (element: Pick<DesignElement, 'id' | 'type'>) => element.type === 'group' && element.id.startsWith(STAND_IN);

/** The print as plain editable shapes in its place on the garment. Never the picture itself: if it can't be read, nothing is placed. */
export async function standInFor(print: DesignElement, name: string): Promise<DesignElement | null> {
  const { tracePixels, runTraceWorker, TRACE_DEFAULTS, tracePalette, expandTrace } = await import('../imageTracing');
  for (const [size, colours, detail] of [[900, 12, 75], [500, 5, 45]] as const) {
    try {
      const pixels = await tracePixels(print.content, size), { width, height } = pixels;
      const settings = { ...TRACE_DEFAULTS, colours, autoColours: true, detail, ignoreWhite: false };
      const { svg } = await runTraceWorker(pixels, settings);
      const made = expandTrace({ ...print, imageTrace: { sourceImage: '', settings, svg, palette: tracePalette(svg), width, height } });
      if ((made.children?.length ?? 0) > 400) continue;
      const { imagePixels: _pixels, ...element } = made;
      // An ordinary group: Artwork opens a traced one out into loose layers, and the redraw could no longer replace it.
      return { ...element, content: '', layerName: name } as DesignElement;
    } catch { /* too detailed at this size: try simpler */ }
  }
  return null;
}

/** The redraw takes over: rough shapes go, a picture the user placed is kept hidden. The new layers take its print method. */
export function finishRedraw(elements: DesignElement[], id: string, made: string[]) {
  const old = elements.find(item => item.id === id);
  if (!old) throw new Error(`No artwork object has id ${id}.`);
  if (!['group', 'image', 'drawing'].includes(old.type)) throw new Error('Choose the print or picture that was redrawn.');
  const fresh = made.filter(item => item !== id && elements.some(element => element.id === item && !element.hidden));
  if (!fresh.length || fresh.length !== new Set(made).size) throw new Error('made must list the ids of the visible layers you drew for this print. Draw it first.');
  if (fresh.every(item => elements.find(element => element.id === item)!.type === 'image')) throw new Error('A picture is not a redraw. Draw the print with draw_artwork, create_text and create_shape.');
  const rough = isStandIn(old);
  return elements.flatMap(item => item.id === id ? rough ? [] : [{ ...item, hidden: true }]
    : [fresh.includes(item.id) && rough && old.printMethod ? { ...item, printMethod: old.printMethod, ...(item.children ? { children: item.children.map(child => ({ ...child, printMethod: old.printMethod })) } : {}) } : item]);
}

/** Cutting a graphic out of a reference is never allowed. Their own file goes on untouched only when their words say so. */
const AS_IT_IS = /\bas[- ]?is\b|\bas (?:it|they) (?:is|are)\b|\bexact(?:ly)? (?:this|my|the) file\b|\b(?:don'?t|do not|without) (?:re-?draw|re-?creat|re-?mak|trac)\w*|\bcollage\b|\b(?:use|put|place|add) (?:my|our) (?:own )?(?:photo|photograph)s?\b/i;
export const wantsPictureKept = (request: string | undefined) => AS_IT_IS.test(request ?? '');

/** What Ceriga AI is asked once an uploaded design opens. */
export const redrawRequest = (count: number) => count === 1
  ? 'Redraw the print from my design with your tools, in the same place and as close as you can.'
  : `Redraw the ${count} prints from my design with your tools, in the same places and as close as you can.`;
