/**
 * Pictures for the tech pack: garment flats, artwork, labels and packaging, drawn by the same
 * components the Builder uses so the PDF matches the screen. Each one is best effort: a picture
 * that fails is left out and its page still prints the written specification.
 */
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { ProjectGarmentPreview } from '../../components/studio/ProjectGarmentPreview';
import { ArtworkThumbnail } from '../../components/builder/printsStudio/ArtworkThumbnail';
import { LabelArtwork, loadLabelFont } from '../../components/builder/LabelArtwork';
import { PackagingArtwork } from '../../components/builder/PackagingArtwork';
import { renderSurfaceViewToSvg } from '../../components/builder/ArtworkSurfaceSvg';
import { embedSurfaceFonts } from '../embedSurfaceFonts';
import { trimCanvas } from '../garmentPicture';
import { labelExportFaces, type GarmentLabel } from '../../data/garmentLabels';
import type { PackagingDesign } from '../../data/packaging';
import type { BuilderState } from '../../pages/Builder';
import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import type { TechPackLength } from './spec';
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
};

/** A picture of an element already on the page (waits for it to appear and settle). */
export async function captureElement(find: () => HTMLElement | null, pixelRatio = 2): Promise<Picture | undefined> {
  let node = find();
  for (let i = 0; i < 120 && !node; i++) { await wait(50); node = find(); }
  if (!node) return undefined;
  let prior = '', stable = 0;
  for (let i = 0; i < 60 && stable < 4; i++) { await frames(); node = find() ?? node; const markup = node.innerHTML; stable = markup === prior ? stable + 1 : 0; prior = markup; }
  await Promise.all([...node.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
  try {
    const key = fontKey(node);
    if (!fontCss.has(key)) fontCss.set(key, getFontEmbedCSS(node).catch(() => ''));
    const canvas = trimCanvas(await toCanvas(node, { pixelRatio, cacheBust: false, fontEmbedCSS: await fontCss.get(key) }));
    if (canvas.width < 4 || canvas.height < 4) return undefined;
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Tech pack picture skipped', error);
    return undefined;
  }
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

const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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

async function capture(node: ReactNode, size: number, ready: (host: HTMLElement) => boolean, pixelRatio = 2): Promise<Picture | undefined> {
  const host = document.createElement('div');
  host.dataset.lsThumb = 'tech-pack-' + crypto.randomUUID();
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', zIndex: '-2147483647', width: size + 'px', height: size + 'px', pointerEvents: 'none', background: 'transparent', opacity: '1' });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(node);
    for (let i = 0; i < 120 && !ready(host); i++) await wait(50);
    if (!ready(host)) return undefined;
    await document.fonts.ready;
    let prior = '', stable = 0;
    for (let i = 0; i < 40 && stable < 2; i++) { await frames(); const markup = host.innerHTML; stable = markup === prior ? stable + 1 : 0; prior = markup; }
    await Promise.all([...host.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
    await frames();
    const key = fontKey(host);
    if (!fontCss.has(key)) fontCss.set(key, getFontEmbedCSS(host).catch(() => ''));
    const canvas = trimCanvas(await toCanvas(host, { pixelRatio, cacheBust: false, fontEmbedCSS: await fontCss.get(key), style: { position: 'relative', left: '0', top: '0', transform: 'none', zIndex: '0' } }));
    if (canvas.width < 4 || canvas.height < 4) return undefined;
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Tech pack picture skipped', error);
    return undefined;
  } finally {
    root.unmount();
    host.remove();
  }
}

const garmentReady = (host: HTMLElement) => Boolean(host.querySelector('svg path'));

function garment(state: BuilderState, view: 'front' | 'back', plain: boolean) {
  const shown = plain ? { ...state, studioArtwork: [], prints: [], garmentLabels: [], artworkSlotOverrides: undefined } : state;
  return capture(<ProjectGarmentPreview state={shown} garmentType={state.garmentType} view={view} fill={false} className="h-full w-full" />, 900, garmentReady, 2);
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

/** Collect only the pictures the chosen length prints. `onStep` reports progress for the export window. */
export async function techPackAssets(input: {
  state: BuilderState; artwork: DesignElement[]; packaging?: PackagingDesign; length: TechPackLength;
  onStep?: (text: string) => void;
}): Promise<TechPackAssets> {
  const { state, length } = input;
  const assets: TechPackAssets = { flats: {}, plain: {}, artwork: {}, labels: {} };
  input.onStep?.('Fonts');
  try { assets.fonts = { regular: await base64(inter400), semibold: await base64(inter600) }; } catch { /* Helvetica is used instead. */ }
  input.onStep?.('Garment views');
  const full = length !== 'short';
  // Garment drawings are mounted side by side so the waits for each one overlap.
  [assets.flats.front, assets.flats.back, assets.plain.front, assets.plain.back] = await Promise.all([
    garment(state, 'front', false), garment(state, 'back', false),
    full ? garment(state, 'front', true) : undefined, full ? garment(state, 'back', true) : undefined,
  ]);
  if (full) {
    input.onStep?.('Artwork');
    const pictures = await Promise.all(input.artwork.map(element => capture(<div style={{ width: '100%', height: '100%', position: 'relative' }}><ArtworkThumbnail element={element} /></div>, 640,
      host => Boolean(host.querySelector('svg, img, canvas')), 2)));
    input.artwork.forEach((element, index) => { const picture = pictures[index]; if (picture) assets.artwork[element.id] = picture; });
    input.onStep?.('Labels');
    for (const item of state.garmentLabels ?? []) {
      const faces = length === 'full' ? labelExportFaces(item) : [item];
      const pictures = (await Promise.all(faces.map(face => label(face)))).filter((picture): picture is Picture => Boolean(picture));
      if (pictures.length) assets.labels[item.id] = pictures;
    }
    if (input.packaging && input.packaging.category !== 'none') { input.onStep?.('Packaging'); assets.packaging = await packaging(input.packaging); }
  }
  return assets;
}
