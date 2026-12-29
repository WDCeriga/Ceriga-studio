import { getSupabase } from './supabaseClient';

/** Phone photos are huge: keep the long side at 1600 px. Drawing it again also drops the place and phone details inside it. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((resolve, reject) => c.toBlob(blob => blob ? resolve(blob) : reject(new Error('That photo could not be read.')), 'image/jpeg', 0.84));
  } finally { URL.revokeObjectURL(url); }
}

export async function uploadPhoto(bucket: string, path: string, photo: Blob) {
  const { error } = await getSupabase().storage.from(bucket).upload(path, photo, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error('The photo could not be uploaded. Check your connection and try again.');
}
export const removePhotoFile = (bucket: string, path: string) => getSupabase().storage.from(bucket).remove([path]).then(() => undefined, () => undefined);

const links = new Map<string, { url: string; until: number }>();
/** Links to private photos, kept for an hour so a picture does not blink each time a list is read again. */
export async function photoLinks(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const now = Date.now(), wanted = [...new Set(paths)].filter(path => (links.get(bucket + '/' + path)?.until ?? 0) < now);
  if (wanted.length) {
    const { data } = await getSupabase().storage.from(bucket).createSignedUrls(wanted, 7200);
    for (const item of data ?? []) if (item.path && item.signedUrl) links.set(bucket + '/' + item.path, { url: item.signedUrl, until: now + 3600_000 });
  }
  return Object.fromEntries(paths.flatMap(path => { const link = links.get(bucket + '/' + path); return link ? [[path, link.url]] : []; }));
}

/** The answer of a database step, or its own message. `null` while this database does not have the step yet. */
export async function photoStep<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error?.code === 'PGRST202') return null;
  if (error) throw new Error(error.message || 'That could not be saved. Try again.');
  return data as T;
}
