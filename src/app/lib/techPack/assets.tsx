import {readLabelSurface} from '../surfaceMigration';
import {ArtworkExportContext} from '../../components/builder/printsStudio/ArtworkResolutionContext';
import {waitForImageFilters} from '../imageFilterRendering';
/**
 * Pictures for the tech pack: garment flats, artwork, labels and packaging, drawn by the same
 * components the Builder uses so the PDF matches the screen. Required design pictures must finish
 * rendering; failures stop the export instead of silently publishing incomplete production artwork.
 */
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { getFontEmbedCSS } from 'html-to-image'; import { captureCanvas } from '../captureCanvas';
import { ProjectGarmentPreview } from '../../components/studio/ProjectGarmentPreview';
import { ArtworkPicture } from '../../components/builder/printsStudio/ArtworkThumbnail';
import { LabelArtwork, loadLabelFont } from '../../components/builder/LabelArtwork';
import { PackagingArtwork } from '../../components/builder/PackagingArtwork';
import { SurfacePreparedSvgContext, renderSurfaceViewToSvg } from '../../components/builder/ArtworkSurfaceSvg';
import { embedSurfaceFonts } from '../embedSurfaceFonts';
import { trimCanvas } from '../garmentPicture';
import { effectsDrawn } from '../imageFilterRendering';
import { labelExportFaces, type GarmentLabel } from '../../data/garmentLabels';
import type { PackagingDesign } from '../../data/packaging';
import type { BuilderState } from '../../pages/Builder';
import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import type { DetailSpec, TechPackLength, TechPackSpec } from './spec';
import inter400 from '../../../assets/outline-fonts/inter-400-normal.ttf?url';
import inter600 from '../../../assets/outline-fonts/inter-600-normal.ttf?url';

export type Picture = { src: string; width: number; height: number };
export type TechPackAssets = {
  fonts?: { regular: string; semibold: string };
  flats: Partial<Record<'front' | 'back', Picture>>;
  plain: Partial<Record<'front' | 'back', Picture>>;
  artwork: Record<string, Picture>;
  labels: Record<string, Picture[]>;
  packaging?: Picture;
  /** Real view photos; `current` is false when the design changed after the photo was made. */
  realView?: Partial<Record<'front' | 'back', Picture & { current: boolean }>>;
  /** The garment with its lettered measurement guides, as the Builder shows them. */
  measureGuide?: Partial<Record<'front' | 'back', Picture>>;
  /** Per added or uploaded part: a close-up on the garment (outlined) and, for uploads, the part's own drawing. */
  details: Record<string, { closeUp?: Picture; drawing?: Picture }>;
  /** Parts and artwork measured on the Builder canvas: close-ups, side as worn and distances. */
  shots?: Record<string, Shot>;
};

/** A picture of an element already on the page (waits for it to appear and settle). */
export async function captureElement(find: () => HTMLElement | null, pixelRatio = 2, extract?: (node: HTMLElement, canvas: HTMLCanvasElement) => void): Promise<Picture | undefined> {
  let node = find();
  for (let i = 0; i < 120 && !node; i++) { await wait(50); node = find(); }
  if (!node) return undefined;
  if (!await effectsDrawn(node)) console.warn('Tech pack picture made before every effect had finished');
  let prior = '', stable = 0;
  for (let i = 0; i < 60 && stable < 4; i++) { await frames(); node = find() ?? node; const markup = node.innerHTML; stable = markup === prior ? stable + 1 : 0; prior = markup; }
  await waitForImageFilters(node, 30000);
  await Promise.all([...node.querySelectorAll('img')].map(img => img.decode()));
  try {
    const key = fontKey(node);
    if (!fontCss.has(key)) fontCss.set(key, getFontEmbedCSS(node).catch(() => ''));
    const raw = await captureCanvas(node, { pixelRatio, cacheBust: false, fontEmbedCSS: await fontCss.get(key), style: { position: 'relative', left: '0', top: '0', transform: 'none', zIndex: '0' } });
    try { extract?.(node, raw); } catch (error) { console.warn('Tech pack close-ups skipped', error); }
    const canvas = trimCanvas(raw);
    if (canvas === raw) throw new Error('The rendered design picture was blank.');
    if (canvas.width < 4 || canvas.height < 4) return undefined;
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Tech pack design picture failed', error);
    throw new Error('The design preview could not be rendered. Reopen the artwork and retry the export.', { cause: error });
  }
}

/** Where a part or artwork sits on the garment as drawn, in canvas pixels, and a close-up of it. */
export type Shot = { closeUp?: Picture; across: 'left' | 'right' | 'centre'; offsetPx: number; topPx: number; widthPx: number; heightPx: number; bodyWidthPx: number; bodyHeightPx: number };
export type ShotTarget = { id: string; selector: string; outline: boolean };

/** The drawn extent of a layer or part (garment layers are full-frame SVGs, so their own box says nothing). */
function drawnRect(node: Element): DOMRect | null {
  const own = node.getBoundingClientRect();
  const shapes = [...node.querySelectorAll('path,polygon,polyline,ellipse,circle,line,image,text,rect')].filter(el => !el.closest('defs,mask,clipPath,pattern,symbol'));
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const shape of shapes) {
    const rect = shape.getBoundingClientRect();
    if (rect.width * rect.height <= 0 || (rect.width >= own.width * .98 && rect.height >= own.height * .98 && shapes.length > 1)) continue;
    l = Math.min(l, rect.left); t = Math.min(t, rect.top); r = Math.max(r, rect.right); b = Math.max(b, rect.bottom);
  }
  if (l < r && t < b) return new DOMRect(l, t, r - l, b - t);
  return own.width > 0 && own.height > 0 ? own : null;
}

/**
 * Close-ups of parts and artwork cut from the Builder canvas (the only drawing that marks them), with where each sits:
 * side as worn, distance from the centre line and from the top of the body, in pixels of the same drawing.
 */
export async function captureShots(find: () => HTMLElement | null, view: 'front' | 'back', targets: ShotTarget[]) {
  const shots: Record<string, Shot> = {};
  await captureElement(find, 3, (node, canvas) => {
    const box = node.getBoundingClientRect(), k = canvas.width / Math.max(1, box.width);
    const bodyNode = node.querySelector('[data-layer-id="base"]') ?? node.querySelector('[data-layer-id="body"]');
    const body = bodyNode ? drawnRect(bodyNode) : null;
    for (const target of targets) {
      const nodes = [...node.querySelectorAll(target.selector)];
      const rects = nodes.map(drawnRect).filter((rect): rect is DOMRect => Boolean(rect));
      if (!rects.length) continue;
      const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
      const right = Math.max(...rects.map(r => r.right)), bottom = Math.max(...rects.map(r => r.bottom));
      const w = right - left, h = bottom - top;
      const centre = body ? body.left + body.width / 2 : box.left + box.width / 2;
      const offset = (left + right) / 2 - centre;
      const across = Math.abs(offset) < (body?.width ?? box.width) * .04 ? 'centre' : (offset > 0) === (view === 'front') ? 'left' : 'right';
      const padding = 4 * k;
      const x = Math.max(0, Math.floor((left - box.left) * k - padding));
      const y = Math.max(0, Math.floor((top - box.top) * k - padding));
      const cw = Math.min(canvas.width - x, Math.ceil(w * k + padding * 2));
      const ch = Math.min(canvas.height - y, Math.ceil(h * k + padding * 2));
      let closeUp: Picture | undefined;
      if (cw > 0 && ch > 0) {
        const crop = document.createElement('canvas'); crop.width = cw; crop.height = ch;
        crop.getContext('2d')!.drawImage(canvas, x, y, cw, ch, 0, 0, cw, ch);
        closeUp = { src: crop.toDataURL('image/png'), width: cw, height: ch };
      }
      shots[target.id] = {
        closeUp, across, offsetPx: Math.abs(offset), topPx: top - (body?.top ?? box.top), widthPx: w, heightPx: h, bodyWidthPx: body?.width ?? 0, bodyHeightPx: body?.height ?? 0 };

    }
  });
  // The same captured pixels provide every close-up: CSS recolouring, masks and finishes cannot be lost.
  return shots;
}

export type RealViewPhotos = Partial<Record<'front' | 'back', { url: string; current: boolean }>>;

/** Real view photos as JPEGs the PDF can hold (they may be signed storage links). */
export async function realViewPictures(photos: RealViewPhotos): Promise<TechPackAssets['realView']> {
  const out: NonNullable<TechPackAssets['realView']> = {};
  await Promise.all((['front', 'back'] as const).map(async view => {
    const photo = photos[view];
    if (!photo) return;
    try {
      const blob = await (await fetch(photo.url)).blob();
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      out[view] = { src: canvas.toDataURL('image/jpeg', .88), width: canvas.width, height: canvas.height, current: photo.current };
    } catch (error) { console.warn('Real view photo skipped', error); }
  }));
  return Object.keys(out).length ? out : undefined;
}

/** Reference pictures as JPEG or PNG: an upload is often WebP, which a PDF cannot hold. One that cannot be read is listed by name instead. */
export async function printableReferences(spec: TechPackSpec): Promise<TechPackSpec> {
  const readable = async (src: string) => {
    if (/^data:image\/(png|jpe?g);/i.test(src) && src.length < 1_500_000) return src;
    try {
      const image = new Image(); image.crossOrigin = 'anonymous'; image.src = src; await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth || 1600, image.naturalHeight || 1600)), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.naturalWidth || 1600) * scale)); canvas.height = Math.max(1, Math.round((image.naturalHeight || 1600) * scale));
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .88);
    } catch { return undefined; }
  };
  const references: TechPackSpec['references'] = [];
  for (const entry of spec.references) {
    const files: { name: string; src?: string }[] = [];
    for (const file of entry.files) files.push({ name: file.name, src: file.src ? await readable(file.src) : undefined });
    references.push({ ...entry, files });
  }
  return { ...spec, references };
}

/** Two drawn frames. A tab in the background is given none, so exports carry on after a moment instead of stopping. */
const frames = () => new Promise<void>(resolve => { const timer = setTimeout(resolve, 200); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); })); });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const techPackFonts = async (): Promise<TechPackAssets['fonts']> => {
  try { return { regular: await base64(inter400), semibold: await base64(inter600) }; } catch { return undefined; /* Helvetica is used instead. */ }
};

async function base64(url: string) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Mount a component off screen, wait until it has drawn, and capture it as a trimmed PNG. */
/** Web fonts embedded once per export: html-to-image would otherwise download and inline every font for each picture. */
const fontCss = new Map<string, Promise<string>>();
const fontKey = (host: HTMLElement) => [...new Set(host.innerHTML.match(/font-family[=:]\s*(?:"|&quot;|')?[^;"'>]+/g) ?? [])].sort().join('|');

/** Mounts artwork off screen, waits until it has drawn, and returns it untrimmed. `settle` waits for effects still rendering. */
export async function captureMounted(node: ReactNode, size: { width: number; height: number }, ready: (host: HTMLElement) => boolean, pixelRatio: number, settle?: (host: HTMLElement) => Promise<unknown>): Promise<HTMLCanvasElement | undefined> {
  const host = document.createElement('div');
  host.dataset.lsThumb = 'tech-pack-' + crypto.randomUUID();
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', zIndex: '-2147483647', width: size.width + 'px', height: size.height + 'px', pointerEvents: 'none', background: 'transparent', opacity: '1' });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(<ArtworkExportContext.Provider value={true}>{node}</ArtworkExportContext.Provider>);
    // The first drawing on a slow laptop can take many seconds; giving up early would fail the whole export.
    for (let i = 0; i < 600 && !ready(host); i++) await wait(50);
    if (!ready(host)) return undefined;
    await document.fonts.ready;
    // Pictures choose their drawing size a moment after they appear.
    if (settle) await settle(host); else if (await wait(150), !await effectsDrawn(host)) console.warn('Tech pack picture made before every effect had finished');
    let prior = '', stable = 0;
    for (let i = 0; i < 40 && stable < 2; i++) { await frames(); const markup = host.innerHTML; stable = markup === prior ? stable + 1 : 0; prior = markup; }
    await waitForImageFilters(host, 30000);
    await Promise.all([...host.querySelectorAll('img')].map(img => img.decode()));
    await frames();
    const key = fontKey(host);
    if (!fontCss.has(key)) fontCss.set(key, getFontEmbedCSS(host).catch(() => ''));
    return await captureCanvas(host, { pixelRatio, cacheBust: false, fontEmbedCSS: await fontCss.get(key), style: { position: 'relative', left: '0', top: '0', transform: 'none', zIndex: '0' } });
  } finally {
    root.unmount();
    host.remove();
  }
}

async function capture(node: ReactNode, size: number, ready: (host: HTMLElement) => boolean, pixelRatio = 2): Promise<Picture | undefined> {
  try {
    const raw = await captureMounted(node, { width: size, height: size }, ready, pixelRatio);
    if (!raw) return undefined;
    const canvas = trimCanvas(raw);
    if (canvas === raw) throw new Error('The rendered design picture was blank.');
    if (canvas.width < 4 || canvas.height < 4) return undefined;
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    throw new Error('The design preview could not be rendered. Reopen the artwork and retry.', { cause: error });
  }
}

// Uploads can hold straight-edged pieces drawn as polygons instead of paths.
const DRAWN = 'svg :is(path, polygon, polyline, rect, image)';
const garmentReady = (host: HTMLElement) => Boolean(host.querySelector(host.querySelector('[data-tshirt-preview]') ? `[data-layer-id] ${DRAWN}` : DRAWN));

async function labelGraphics(state: BuilderState) {
  const surfaces = (state.garmentLabels ?? []).filter(label => label.artworkSurfaces).flatMap(label => labelExportFaces(label).map(face => readLabelSurface(face)));
  if (!surfaces.length) return {};
  const { prepareSurfaceNativeSvg } = await import('../surfaceNativeExport');
  return prepareSurfaceNativeSvg(surfaces);
}

export async function garmentPictureForTechPack(state: BuilderState, view: 'front' | 'back', plain = false, prepared?: Record<string, string>) {
  const shown = plain ? { ...state, studioArtwork: [], prints: [], garmentLabels: [], artworkSlotOverrides: undefined } : state;
  const graphics = prepared ?? await labelGraphics(shown);
  return capture(<SurfacePreparedSvgContext.Provider value={graphics}><ProjectGarmentPreview state={shown} garmentType={state.garmentType} view={view} fill={false} className="h-full w-full" /></SurfacePreparedSvgContext.Provider>, 900, garmentReady, 3);
}

/** An uploaded part's own drawing (its SVG), trimmed. */
async function partDrawing(svg: string): Promise<Picture | undefined> {
  const match = svg.match(/viewBox="([\d.\s-]+)"/);
  const [, , vw, vh] = match ? match[1].trim().split(/\s+/).map(Number) : [0, 0, 2048, 2048];
  const scale = 1600 / Math.max(vw || 2048, vh || 2048);
  const picture = await svgPicture(svg, (vw || 2048) * scale, (vh || 2048) * scale);
  if (!picture) return undefined;
  const image = new Image(); image.src = picture.src; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  const trimmed = trimCanvas(canvas);
  return trimmed.width > 4 ? { src: trimmed.toDataURL('image/png'), width: trimmed.width, height: trimmed.height } : undefined;
}

async function svgPicture(svg: string, width: number, height: number): Promise<Picture | undefined> {
  try {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await embedSurfaceFonts(svg))}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width); canvas.height = Math.round(height);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Tech pack artwork skipped', error);
    return undefined;
  }
}

async function label(label: GarmentLabel): Promise<Picture | undefined> {
  await loadLabelFont(label);
  await document.fonts.ready;
  const perMm = Math.min(16, 2400 / Math.max(label.widthMm, label.heightMm));
  const width = Math.ceil(label.widthMm * perMm), height = Math.ceil(label.heightMm * perMm);
  const svg = await renderSurfaceViewToSvg(<svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${label.widthMm} ${label.heightMm}`}><LabelArtwork label={label} /></svg>);
  return svgPicture(svg, width, height);
}

async function packaging(design: PackagingDesign): Promise<Picture | undefined> {
  const svg = await renderSurfaceViewToSvg(<PackagingArtwork design={design} view={design.category === 'box' || design.category === 'none' ? 'closed' : 'front'} />);
  const picture = await svgPicture(svg, 1280, 1200);
  if (!picture) return undefined;
  const canvas = document.createElement('canvas'), image = new Image();
  image.src = picture.src; await image.decode();
  canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d')!.drawImage(image, 0, 0);
  const trimmed = trimCanvas(canvas);
  return { src: trimmed.toDataURL('image/png'), width: trimmed.width, height: trimmed.height };
}

export { artworkFile } from '../printFiles';

/** Collect only the pictures the chosen length prints. `onStep` reports progress for the export window. */
export async function techPackAssets(input: {
  state: BuilderState; artwork: DesignElement[]; artworkContext?: DesignElement[]; details?: DetailSpec[]; packaging?: PackagingDesign; length: TechPackLength;
  /** The garment without its artwork; an order leaves it out to be ready sooner. */
  undecorated?: boolean;
  onStep?: (text: string) => void;
}): Promise<TechPackAssets> {
  const { state, length } = input;
  const assets: TechPackAssets = { flats: {}, plain: {}, artwork: {}, labels: {}, details: {} };
  input.onStep?.('Fonts');
  assets.fonts = await techPackFonts();
  input.onStep?.('Garment views');
  const full = length !== 'short';
  const prepared = await labelGraphics(state);
  // Keep only one garment mounted at a time: four high-resolution composites can exhaust tablet memory.
  // An upload can have one view only; the pack then says the other was not supplied.
  const views = (['front', 'back'] as const).filter(view => !state.importedGarment || state.importedGarment.parts.some(part => part.view === view));
  for (const view of views) {
    assets.flats[view] = await garmentPictureForTechPack(state, view, false, prepared);
    if (full && input.undecorated !== false) assets.plain[view] = await garmentPictureForTechPack(state, view, true, prepared);
  }
  if (!views.length || views.some(view => !assets.flats[view])) throw new Error('The garment views could not be exported. Reopen the garment and retry.');
  if (full) {
    input.onStep?.('Artwork');
    // One at a time: photos with effects are drawn at full size and would fill an iPad's memory together.
    for (const element of input.artwork) {
      const picture = await capture(<ArtworkPicture element={element} size={640} ratio={3} elements={input.artworkContext ?? input.artwork} />, 640, host => Boolean(host.querySelector('[data-group-child]')), 3);
      if (!picture) throw new Error(`Could not export ${element.layerName ?? 'artwork'}. Reopen it and retry.`);
      assets.artwork[element.id] = picture;
    }
    if (input.details?.some(item => item.svg)) {
      input.onStep?.('Custom parts');
      await Promise.all(input.details.filter(item => item.svg).map(async item => { const drawing = await partDrawing(item.svg!); if (drawing) (assets.details[item.id] ??= {}).drawing = drawing; }));
    }
    input.onStep?.('Labels');
    for (const item of state.garmentLabels ?? []) {
      const faces = length === 'full' ? labelExportFaces(item) : [item];
      const pictures = (await Promise.all(faces.map(face => label(face)))).filter((picture): picture is Picture => Boolean(picture));
      if (pictures.length !== faces.length) throw new Error('A label face could not be exported. Reopen the label and retry.');
      assets.labels[item.id] = pictures;
    }
    if (input.packaging && input.packaging.category !== 'none') { input.onStep?.('Packaging'); assets.packaging = await packaging(input.packaging); if (!assets.packaging) throw new Error('Packaging could not be exported. Reopen it and retry.'); }
  }
  return assets;
}
