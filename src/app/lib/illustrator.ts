/**
 * Adobe Illustrator (.ai) files, read on this device. Illustrator saves a PDF copy inside every .ai file unless
 * "Create PDF Compatible File" was turned off, so the first artboard is drawn with pdf.js into an ordinary image
 * that every upload in the app already understands. Nothing is uploaded to read it.
 */

/** Add to an input's accept list (browsers report .ai as application/postscript, application/illustrator or nothing). */
export const ILLUSTRATOR_ACCEPT = '.ai,application/illustrator,application/postscript';

export const isIllustratorFile = (file: File) =>
  /\.ai$/i.test(file.name) || file.type === 'application/illustrator' || (file.type === 'application/postscript' && !/\.e?ps$/i.test(file.name));

export class IllustratorFileError extends Error {}

const NO_PDF = 'This Illustrator file was saved without its PDF copy. In Illustrator, choose Save As, tick “Create PDF Compatible File”, and upload it again (or export it as SVG or PNG).';
const UNREADABLE = 'We couldn’t open this Illustrator file. Save it again from Illustrator with “Create PDF Compatible File” ticked, or export it as SVG or PNG.';

type Options = {
  /** Longest side of the picture, in pixels. */
  maxSide?: number;
  /** 'transparent' keeps the artwork alone (prints, logos); a colour fills behind it (garment photos and drawings). */
  background?: 'transparent' | string;
  /** Crop to the artwork, dropping empty artboard around it (transparent backgrounds only). */
  trim?: boolean;
  type?: 'image/png' | 'image/jpeg';
};

async function openPdf(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A PDF-compatible .ai starts with the PDF header (within the first kilobyte).
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  if (!head.includes('%PDF-')) throw new IllustratorFileError(NO_PDF);
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const task = getDocument({ data: bytes });
  try { return { task, pdf: await task.promise }; }
  catch { await task.destroy().catch(() => undefined); throw new IllustratorFileError(UNREADABLE); }
}

function trimCanvas(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return canvas;
  const { width, height } = canvas, data = context.getImageData(0, 0, width, height).data;
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 8) {
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
  }
  if (right < 0) return canvas;
  const pad = Math.round(Math.max(width, height) * 0.01);
  left = Math.max(0, left - pad); top = Math.max(0, top - pad); right = Math.min(width - 1, right + pad); bottom = Math.min(height - 1, bottom + pad);
  const out = document.createElement('canvas');
  out.width = right - left + 1; out.height = bottom - top + 1;
  out.getContext('2d')?.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** How many artboards the file has (1 when it can't tell). */
export async function illustratorArtboardCount(file: File): Promise<number> {
  const { task, pdf } = await openPdf(file);
  try { return pdf.numPages; } finally { await task.destroy(); }
}

/** Draws one artboard (1 = first) of an Illustrator file as an image file named after it. */
export async function illustratorToImage(file: File, { maxSide = 3000, background = 'transparent', trim = background === 'transparent', type }: Options = {}, artboard = 1): Promise<File> {
  const { task, pdf } = await openPdf(file);
  try {
    const page = await pdf.getPage(Math.min(Math.max(1, artboard), pdf.numPages));
    // Illustrator's stand-in page when the PDF copy was not saved.
    const text = (await page.getTextContent()).items.map(item => ('str' in item ? item.str : '')).join(' ');
    if (/saved without PDF Content/i.test(text)) throw new IllustratorFileError(NO_PDF);
    const base = page.getViewport({ scale: 1 });
    // Sharp but safe for the browser: the longest side is maxSide, and the picture stays under 16 million pixels.
    let scale = maxSide / Math.max(base.width, base.height);
    scale = Math.min(scale, Math.sqrt(16_000_000 / (base.width * base.height)));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width)); canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext('2d');
    if (!context) throw new IllustratorFileError(UNREADABLE);
    const transparent = background === 'transparent';
    if (!transparent) { context.fillStyle = background; context.fillRect(0, 0, canvas.width, canvas.height); }
    await page.render({ canvasContext: context, viewport, canvas, background: transparent ? 'rgba(0,0,0,0)' : background } as Parameters<typeof page.render>[0]).promise;
    page.cleanup();
    const result = transparent && trim ? trimCanvas(canvas) : canvas;
    const outType = type ?? (transparent ? 'image/png' : 'image/jpeg');
    const blob = await new Promise<Blob | null>(resolve => result.toBlob(resolve, outType, 0.92));
    if (!blob) throw new IllustratorFileError(UNREADABLE);
    const name = file.name.replace(/\.[^.]+$/, '') + (outType === 'image/png' ? '.png' : '.jpg');
    return new File([blob], name, { type: outType, lastModified: Date.now() });
  } catch (error) {
    throw error instanceof IllustratorFileError ? error : new IllustratorFileError(UNREADABLE);
  } finally { await task.destroy().catch(() => undefined); }
}

/** For any upload: an Illustrator file becomes an image; every other file is returned as it is. */
export async function readableUpload(file: File, options?: Options): Promise<File> {
  return isIllustratorFile(file) ? illustratorToImage(file, options) : file;
}

/** For a file picked in code (no page input): Illustrator files become a picture; a problem is shown and gives null. */
export async function pickedUpload(file: File | null | undefined, options?: Options): Promise<File | null> {
  if (!file) return null;
  if (!isIllustratorFile(file)) return file;
  const { toast } = await import('sonner');
  const id = toast.loading('Opening Illustrator file…');
  try { const out = await illustratorToImage(file, options); toast.dismiss(id); return out; }
  catch (error) { toast.error(error instanceof Error ? error.message : UNREADABLE, { id }); return null; }
}
