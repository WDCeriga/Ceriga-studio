import { useCallback, useEffect, useState } from 'react';
import { photoLinks, photoStep, removePhotoFile, shrinkPhoto, uploadPhoto } from './privatePhotos';

/** Photos the factory shares with the customer while an order is made, with those of an approved quality check. */
export type ProgressPhoto = { id: string; bucket: string; path: string; caption: string; at: string; src?: string };
const BUCKET = 'progress-photos';

async function linked(photos: ProgressPhoto[]) {
  const buckets = [...new Set(photos.map(photo => photo.bucket))];
  const links = Object.assign({}, ...await Promise.all(buckets.map(async bucket => {
    const found = await photoLinks(bucket, photos.filter(photo => photo.bucket === bucket).map(photo => photo.path));
    return Object.fromEntries(Object.entries(found).map(([path, url]) => [bucket + '/' + path, url]));
  }))) as Record<string, string>;
  return photos.map(photo => ({ ...photo, src: links[photo.bucket + '/' + photo.path] }));
}

export function useProgressPhotos(orderId: string) {
  /** null until read, or for good while this database has no photos. */
  const [photos, setPhotos] = useState<ProgressPhoto[] | null>(null);
  const load = useCallback(async () => { const found = await photoStep<ProgressPhoto[]>('order_progress_photo_list', { p_order: orderId }); return found && linked(found); }, [orderId]);
  useEffect(() => {
    let off = false;
    const read = () => void load().then(found => { if (!off && found) setPhotos(found); }).catch(() => undefined);
    setPhotos(null); read();
    window.addEventListener('focus', read);
    return () => { off = true; window.removeEventListener('focus', read); };
  }, [load]);
  const add = useCallback(async (factoryId: string, files: File[], caption: string) => {
    const paths: string[] = [];
    try {
      for (const file of files) {
        const path = `${factoryId}/${orderId}/${crypto.randomUUID()}.jpg`;
        await uploadPhoto(BUCKET, path, await shrinkPhoto(file)); paths.push(path);
      }
      const saved = await photoStep<ProgressPhoto[]>('order_progress_photo_add', { p_order: orderId, p_paths: paths, p_caption: caption });
      if (saved) setPhotos(await linked(saved));
    } catch (error) { for (const path of paths) void removePhotoFile(BUCKET, path); throw error; }
  }, [orderId]);
  const remove = useCallback(async (photo: ProgressPhoto) => {
    const path = await photoStep<string>('order_progress_photo_remove', { p_photo: photo.id });
    if (path) await removePhotoFile(BUCKET, path);
    setPhotos(list => list?.filter(item => item.id !== photo.id) ?? list);
  }, []);
  return { photos, add, remove };
}
