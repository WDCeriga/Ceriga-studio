import { useEffect, useState } from 'react';
import { getSupabase } from './supabaseClient';
import { createTaskLimiter } from './privateAssetUrls';

/** The drawing saved with the order when it was placed, so it shows the garment as it was ordered. */
export const orderPicturePath = (order: { quoteRequest?: { storagePaths?: string[] } }) => order.quoteRequest?.storagePaths?.find(path => /submitted-mockup(-front)?\.png$/i.test(path));

const STORE = 'ceriga-order-pictures', LONG_SIDE = 900;
const ready = new Map<string, Promise<string>>(), take = createTaskLimiter(2);
let watching = false;
/** Private pictures leave this browser when the person signs out. */
function forgetOnSignOut() {
  if (watching) return;
  watching = true;
  getSupabase().auth.onAuthStateChange(event => { if (event !== 'SIGNED_OUT') return; for (const link of ready.values()) void link.then(URL.revokeObjectURL, () => undefined); ready.clear(); void globalThis.caches?.delete(STORE); });
}

/** The saved drawing is several megabytes: keep a small copy so an order opens at once the next time. */
async function smallCopy(path: string): Promise<Blob> {
  const store = await globalThis.caches?.open(STORE).catch(() => undefined), key = '/order-picture/' + encodeURIComponent(path);
  const kept = await store?.match(key);
  if (kept) return kept.blob();
  const { data, error } = await getSupabase().storage.from('order-uploads').download(path);
  if (error || !data) throw new Error(error?.message || 'Picture unavailable');
  const full = await createImageBitmap(data), scale = Math.min(1, LONG_SIDE / Math.max(full.width, full.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(full.width * scale)); canvas.height = Math.max(1, Math.round(full.height * scale));
  const context = canvas.getContext('2d')!; context.imageSmoothingQuality = 'high'; context.drawImage(full, 0, 0, canvas.width, canvas.height); full.close();
  const small = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Picture unavailable')), 'image/webp', .9));
  await store?.put(key, new Response(small, { headers: { 'content-type': small.type } })).catch(() => undefined);
  return small;
}

function orderPicture(path: string): Promise<string> {
  forgetOnSignOut();
  let link = ready.get(path);
  if (!link) { link = take(() => smallCopy(path)).then(blob => URL.createObjectURL(blob)); link.catch(() => ready.delete(path)); ready.set(path, link); }
  return link;
}

/** `loading` until it is known, then the picture, or `null` when there is none to show. */
export function useOrderPicture(path: string | undefined): string | null | 'loading' {
  const [shown, setShown] = useState<{ path?: string; src: string | null | 'loading' }>({ path, src: path ? 'loading' : null });
  useEffect(() => {
    let on = true;
    if (path) orderPicture(path).then(src => on && setShown({ path, src }), () => on && setShown({ path, src: null }));
    return () => { on = false; };
  }, [path]);
  return !path ? null : shown.path === path ? shown.src : 'loading';
}
