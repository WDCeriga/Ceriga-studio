/**
 * The tech pack download as one folder (zipped): the PDF, plus every logo, artwork, patch, label and part as its own
 * file, so the factory can take them straight into production without cutting them out of the PDF.
 */
import type { TechPackAssets, Picture } from './assets';
import type { TechPackSpec } from './spec';
import { decorationOf } from '../artworkFinishes';
import { makeZip, bytesOf, fileSafe, type ZipEntry } from './zip';

/** Methods that push ink through one screen per colour. */
const SCREEN_PRINTED = new Set(['Screen Print', 'Water-based Print', 'Discharge Print', 'Puff Print', 'High Density Print', 'Silicone Print']);
const pad = (n: number) => String(n).padStart(2, '0');
const extension = (url: string) => { const mime = url.match(/^data:image\/([\w+.-]+)/)?.[1] ?? 'png'; return mime === 'jpeg' ? 'jpg' : mime === 'svg+xml' ? 'svg' : mime; };

export async function techPackFolder(input: {
  spec: TechPackSpec; assets: TechPackAssets; pdf: { blob: Blob; fileName: string }; logo?: string;
  svgs?: { fileName: string; svg: string }[];
  /** Print-resolution artwork, made on demand (the PDF's own previews are smaller). */
  artworkFile?: (id: string) => Promise<Picture | undefined>;
  /** One page per ink, for artwork printed through screens. */
  films?: (id: string) => Promise<{ path: string; data: Uint8Array }[] | undefined>;
  onStep?: (text: string) => void;
}) {
  const { spec, assets } = input;
  const folder = input.pdf.fileName.replace(/\.pdf$/i, '');
  const entries: ZipEntry[] = [{ path: `${folder}/${input.pdf.fileName}`, data: new Uint8Array(await input.pdf.blob.arrayBuffer()) }];
  const add = async (path: string, url?: string) => { if (!url) return; const data = await bytesOf(url); if (data?.length) entries.push({ path: `${folder}/${path}`, data }); };

  input.onStep?.('Artwork files');
  for (const item of spec.artwork) {
    const name = `${pad(item.number)} ${fileSafe(item.name, 'Artwork')}`;
    // An uploaded image goes in exactly as uploaded: redrawing it would add the garment's fabric texture and lose detail.
    const original = item.element.type === 'image' ? item.element.content : '';
    if (original && /^(data:image\/|https?:|blob:)/.test(original)) {
      const before = entries.length;
      await add(`Artwork/${name}.${original.startsWith('data:') ? extension(original) : (original.match(/\.(png|jpe?g|webp|svg)(?:[?#]|$)/i)?.[1]?.toLowerCase().replace('jpeg', 'jpg') ?? 'png')}`, original);
      if (entries.length > before) continue;
    }
    const full = (await input.artworkFile?.(item.id).catch(() => undefined)) ?? assets.artwork[item.id];
    await add(`Artwork/${name}.png`, full?.src);
  }
  for (const item of spec.artwork) {
    if (!input.films || !SCREEN_PRINTED.has(decorationOf(item.element).method)) continue;
    input.onStep?.('Print files');
    // Films are an extra: when one cannot be made, the rest of the folder still downloads.
    const made = await input.films(item.id).catch(error => { console.warn('Print files skipped', error); return undefined; });
    for (const file of made ?? []) entries.push({ path: `${folder}/Print files/${pad(item.number)} ${fileSafe(item.name, 'Artwork')}/${file.path}`, data: file.data });
  }
  for (const file of input.svgs ?? []) entries.push({ path: `${folder}/Artwork/Print-ready vector/${fileSafe(file.fileName)}`, data: new TextEncoder().encode(file.svg) });

  for (const item of spec.details) {
    const name = `${pad(item.number)} ${fileSafe(item.name, 'Part')}`, pictures = assets.details[item.id] ?? {};
    await add(`Details & trims/${name} (part).png`, pictures.closeUp?.src);
    await add(`Details & trims/${name} (drawing).png`, pictures.drawing?.src);
    if (item.patchArtwork) await add(`Details & trims/${name} (logo).${extension(item.patchArtwork)}`, item.patchArtwork);
  }
  for (const label of spec.labels) {
    const pictures = assets.labels[label.label.id] ?? [];
    for (const [i, picture] of pictures.entries()) await add(`Labels/${fileSafe(label.title)}${pictures.length > 1 ? (i ? ' back' : ' front') : ''}.png`, picture.src);
    if (label.label.logo?.data) await add(`Labels/${fileSafe(label.title)} logo.${extension(label.label.logo.data)}`, label.label.logo.data);
  }
  if (input.logo) await add(`Brand/Logo.${extension(input.logo)}`, input.logo);
  for (const view of ['front', 'back'] as const) {
    await add(`Garment/${view === 'front' ? 'Front' : 'Back'}.png`, assets.flats[view]?.src);
    await add(`Garment/Measurement guide ${view}.png`, assets.measureGuide?.[view]?.src);
    if (assets.realView?.[view]) await add(`Garment/Real view ${view}.jpg`, assets.realView[view]!.src);
  }
  await add('Packaging/Packaging.png', assets.packaging?.src);
  const pack = spec.packaging?.design;
  if (pack) {
    const images = [...pack.elements.filter(element => element.kind === 'artwork' || element.kind === 'logo').map(element => ({ name: element.name, url: element.content })),
      ...Object.values(pack.artworkSurfaces ?? {}).flatMap(surface => (surface?.document.elements ?? []).filter(element => element.type === 'image' && !element.hidden).map(element => ({ name: element.layerName ?? 'Image', url: element.content })))];
    for (const [i, image] of images.entries()) if (/^(data:image\/|https?:|blob:)/.test(image.url ?? '')) await add(`Packaging/${pad(i + 1)} ${fileSafe(image.name, 'Image')}.${image.url.startsWith('data:') ? extension(image.url) : 'png'}`, image.url);
  }
  for (const entry of spec.references) for (const file of entry.files) if (file.src) await add(`References/${fileSafe(entry.title)} - ${fileSafe(file.name.replace(/\.[^.]+$/, ''))}.${extension(file.src)}`, file.src);
  return { blob: makeZip(entries), fileName: `${folder}.zip`, files: entries.length - 1 };
}
