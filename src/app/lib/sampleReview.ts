import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from './supabaseClient';
import { photoLinks, photoStep, removePhotoFile, uploadPhoto } from './privatePhotos';

/**
 * Sample review: the brand photographs the sample that arrived, pins each problem on the photo,
 * ties it to a part of the tech pack, and sends the list to the factory as a checklist.
 * Saved with the order. The factory sees a point only once it is sent, and answers it on its own order page.
 */
export type ReviewArea = 'fit' | 'fabric' | 'construction' | 'artwork' | 'labels' | 'packaging' | 'other';

export const REVIEW_AREAS: { id: ReviewArea; label: string; section: string }[] = [
  { id: 'fit', label: 'Fit & measurements', section: 'Fit & sizing' },
  { id: 'fabric', label: 'Fabric & colour', section: 'Fabric & colour' },
  { id: 'construction', label: 'Construction', section: 'Garment details' },
  { id: 'artwork', label: 'Artwork', section: 'Artwork & prints' },
  { id: 'labels', label: 'Labels', section: 'Labels & tags' },
  { id: 'packaging', label: 'Packaging', section: 'Packaging' },
  { id: 'other', label: 'Other', section: 'General' },
];

export const MEASURE_POINTS = ['Body length', 'Chest width', 'Shoulder width', 'Sleeve length', 'Cuff width', 'Hem width', 'Neck width', 'Hood height', 'Waist', 'Inseam'];

export type SamplePhoto = { id: string; path: string; src?: string; name?: string; addedAt: string };

export type SampleIssue = {
  id: string;
  photoId: string;
  /** Pin position as a fraction of the photo. */
  x: number;
  y: number;
  area: ReviewArea;
  text: string;
  /** Fit issues: the point of measure, what the tech pack says and what the sample measured, in cm. */
  point?: string;
  specCm?: number;
  measuredCm?: number;
  /** Which send round it went out in; undefined while still a draft. */
  round?: number;
  /** Set by the factory. */
  fixed?: boolean;
  factoryNote?: string;
  createdAt: string;
};

export type SampleReview = {
  photos: SamplePhoto[];
  issues: SampleIssue[];
  /** Each time the brand sends changes (or approves). */
  rounds: { n: number; sentAt: string; approved?: boolean }[];
  updatedAt?: string;
};

const BUCKET = 'sample-photos';
export const samplePhotoPath = (orderId: string, id: string) => `${orderId}/${id}.jpg`;
const linked = async (review: SampleReview): Promise<SampleReview> => {
  const links = await photoLinks(BUCKET, review.photos.map(photo => photo.path));
  return { ...review, photos: review.photos.map(photo => ({ ...photo, src: links[photo.path] })) };
};
const save = (orderId: string, review: SampleReview) => photoStep<SampleReview>('sample_review_save', {
  p_order: orderId, p_photos: review.photos.map(({ src: _src, ...photo }) => photo), p_drafts: review.issues.filter(issue => issue.round == null) });

/** Feedback written before it was saved with the order only exists in this browser; it moves over once, as open points. */
async function movedFromBrowser(orderId: string): Promise<SampleReview | null> {
  const DB = 'ceriga-sample-reviews', STORE = 'reviews';
  if (typeof indexedDB === 'undefined' || !(await indexedDB.databases?.().catch(() => []))?.some(item => item.name === DB)) return null;
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const req = indexedDB.open(DB); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  try {
    if (!db.objectStoreNames.contains(STORE)) return null;
    const step = <T,>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((resolve, reject) => { const req = run(db.transaction(STORE, mode).objectStore(STORE)); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    const old = await step('readonly', store => store.get(orderId)) as { photos?: { id: string; src: string; name: string; addedAt: string }[]; issues?: SampleIssue[] } | undefined;
    if (!old?.photos?.length) return null;
    const photos: SamplePhoto[] = [];
    for (const { id, src, name, addedAt } of old.photos) {
      const path = samplePhotoPath(orderId, id);
      await uploadPhoto(BUCKET, path, await (await fetch(src)).blob()).catch(() => undefined);
      photos.push({ id, path, name, addedAt });
    }
    const issues = (old.issues ?? []).map(({ round: _round, fixed: _fixed, factoryNote: _note, ...issue }) => issue);
    const moved = await save(orderId, { photos, issues, rounds: [] });
    if (moved) await step('readwrite', store => store.delete(orderId));
    return moved;
  } finally { db.close(); }
}

export const emptyReview = (): SampleReview => ({ photos: [], issues: [], rounds: [] });

/** The review for one order. `ready` stays false while this database cannot hold one, so nothing is promised that is not kept. */
export function useSampleReview(orderId: string, factory = false) {
  const [review, setReview] = useState<SampleReview | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef<SampleReview | null>(null), queue = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0);
  const show = useCallback((next: SampleReview | null) => { latest.current = next; setReview(next); }, []);
  const read = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('sample_review', { p_order: orderId });
    if (error) return;
    const found = (data as SampleReview | null) ?? (factory ? null : await movedFromBrowser(orderId).catch(() => null));
    const next = found && await linked(found);
    if (waiting.current) return;
    show(next); setReady(true);
  }, [orderId, factory, show]);
  useEffect(() => {
    show(null); setReady(false); void read();
    const again = () => { if (!waiting.current) void read(); };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [read, show]);
  /** Steps run one after another; a step that fails puts back what is really saved. */
  const step = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    waiting.current++;
    const result = queue.current.then(run);
    queue.current = result.catch(() => undefined).then(() => { waiting.current--; });
    result.catch(() => { void queue.current.then(read); });
    return result;
  }, [read]);
  const change = useCallback((fn: (r: SampleReview) => SampleReview) => {
    const next = fn(latest.current ?? emptyReview());
    show(next);
    return step(() => save(orderId, next)).then(() => undefined);
  }, [orderId, show, step]);
  const ask = useCallback((name: string, args: Record<string, unknown>) => step(async () => {
    const next = await photoStep<SampleReview>(name, { p_order: orderId, ...args });
    if (next) show(await linked(next));
  }), [orderId, show, step]);
  const send = useCallback((approve: boolean) => ask('sample_review_send', { p_approve: approve }), [ask]);
  const reply = useCallback((issue: string, fixed: boolean, note: string) => ask('sample_review_reply', { p_issue: issue, p_fixed: fixed, p_note: note }), [ask]);
  const upload = useCallback(async (file: Blob, name: string): Promise<SamplePhoto> => {
    const id = crypto.randomUUID(), path = samplePhotoPath(orderId, id);
    await uploadPhoto(BUCKET, path, file);
    return { id, path, name, addedAt: new Date().toISOString(), src: (await photoLinks(BUCKET, [path]))[path] };
  }, [orderId]);
  const discard = useCallback((photo: SamplePhoto) => { void queue.current.then(() => removePhotoFile(BUCKET, photo.path)); }, []);
  return { review, ready, change, send, reply, upload, discard };
}

export const areaLabel = (a: ReviewArea) => REVIEW_AREAS.find((x) => x.id === a)?.label ?? 'Other';

/** "Sleeve length 66 cm, spec 64 cm (+2 cm)". */
export function measureText(i: Pick<SampleIssue, 'point' | 'specCm' | 'measuredCm'>) {
  if (!i.point && i.specCm == null && i.measuredCm == null) return '';
  const diff = i.specCm != null && i.measuredCm != null ? i.measuredCm - i.specCm : null;
  const parts = [i.point, i.measuredCm != null && `measured ${i.measuredCm} cm`, i.specCm != null && `spec ${i.specCm} cm`].filter(Boolean).join(' · ');
  return diff != null && diff !== 0 ? `${parts} (${diff > 0 ? '+' : ''}${Math.round(diff * 10) / 10} cm)` : parts;
}
