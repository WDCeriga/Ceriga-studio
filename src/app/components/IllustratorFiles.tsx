import { useEffect } from 'react';
import { toast } from 'sonner';
import { illustratorToImage, isIllustratorFile } from '../lib/illustrator';

/**
 * Lets every upload that lists .ai in its accept attribute take Adobe Illustrator files, without each upload knowing.
 * A chosen or dropped .ai file is swapped, before the page sees it, for what that upload already reads:
 *   - a PDF (same bytes) where the upload takes PDFs, so tech-pack reading keeps the vector artwork;
 *   - otherwise a picture of the first artboard: transparent and cropped for artwork and logos,
 *     or on white where the element (or a parent) has data-illustrator="flat" (garment photos and drawings).
 * Uploads opt out with data-illustrator="raw" (they keep the original .ai, e.g. files sent to the factory).
 */
type Mode = 'pdf' | 'image' | 'flat' | 'raw';

function modeFor(element: Element | null, accept: string): Mode {
  const marked = element?.closest('[data-illustrator]')?.getAttribute('data-illustrator');
  if (marked === 'raw' || marked === 'flat' || marked === 'pdf' || marked === 'image') return marked;
  return /pdf/i.test(accept) ? 'pdf' : 'image';
}

async function convert(file: File, mode: Mode): Promise<File> {
  if (!isIllustratorFile(file) || mode === 'raw') return file;
  if (mode === 'pdf') {
    const head = new TextDecoder('latin1').decode(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
    // A PDF-compatible .ai is a PDF; without that copy, fall back to the picture (which explains the problem).
    if (head.includes('%PDF-')) return new File([file], file.name.replace(/\.ai$/i, '') + '.pdf', { type: 'application/pdf', lastModified: file.lastModified });
    return illustratorToImage(file);
  }
  return mode === 'flat'
    ? illustratorToImage(file, { background: '#ffffff', type: 'image/jpeg' })
    : illustratorToImage(file, { maxSide: 4000 });
}

async function convertAll(files: FileList | File[], mode: Mode): Promise<File[] | null> {
  const list = [...files];
  if (!list.some(isIllustratorFile)) return null;
  const id = toast.loading(list.filter(isIllustratorFile).length > 1 ? 'Opening Illustrator files…' : 'Opening Illustrator file…');
  try {
    const out = await Promise.all(list.map(file => convert(file, mode)));
    toast.dismiss(id);
    return out;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'We couldn’t open this Illustrator file.', { id });
    return [];
  }
}

const toFileList = (files: File[]) => { const transfer = new DataTransfer(); files.forEach(file => transfer.items.add(file)); return transfer; };

export function IllustratorFiles() {
  useEffect(() => {
    const swapped = new WeakSet<Event>();

    const onChange = (event: Event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || swapped.has(event) || !input.files?.length) return;
      const mode = modeFor(input, input.accept);
      if (mode === 'raw' || ![...input.files].some(isIllustratorFile)) return;
      event.stopImmediatePropagation();
      void convertAll(input.files, mode).then(files => {
        if (!files) return;
        if (!files.length) { input.value = ''; return; }
        input.files = toFileList(files).files;
        const again = new Event('change', { bubbles: true });
        swapped.add(again);
        // React listens for both; send input first, then change, as a real pick does.
        const inputEvent = new Event('input', { bubbles: true }); swapped.add(inputEvent);
        input.dispatchEvent(inputEvent); input.dispatchEvent(again);
      });
    };
    const onInput = (event: Event) => {
      const input = event.target;
      if (input instanceof HTMLInputElement && input.type === 'file' && !swapped.has(event) && input.files && [...input.files].some(isIllustratorFile) && modeFor(input, input.accept) !== 'raw') event.stopImmediatePropagation();
    };

    const onDrop = (event: DragEvent) => {
      if (swapped.has(event) || !event.dataTransfer?.files.length) return;
      const files = event.dataTransfer.files, target = event.target instanceof Element ? event.target : null;
      if (![...files].some(isIllustratorFile)) return;
      const input = target?.closest('label,[data-dropzone],form,section,div')?.querySelector<HTMLInputElement>('input[type=file]');
      const mode = modeFor(target, input?.accept ?? '');
      if (mode === 'raw') return;
      event.preventDefault(); event.stopImmediatePropagation();
      const { clientX, clientY, screenX, screenY } = event;
      void convertAll(files, mode).then(converted => {
        if (!converted?.length || !target?.isConnected) return;
        const again = new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, clientX, clientY, screenX, screenY, dataTransfer: toFileList(converted) });
        swapped.add(again);
        target.dispatchEvent(again);
      });
    };

    document.addEventListener('change', onChange, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('drop', onDrop, true);
    return () => {
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('drop', onDrop, true);
    };
  }, []);
  return null;
}
