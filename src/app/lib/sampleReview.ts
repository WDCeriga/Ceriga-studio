import { useCallback, useEffect, useState } from 'react';

/**
 * Sample review: the brand photographs the sample that arrived, pins each problem on the photo,
 * ties it to a part of the tech pack, and sends the list to the factory as a checklist.
 * Kept in this browser's IndexedDB (photos are too big for localStorage), shared by the brand's order page
 * and the factory's order page through the brand order id.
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

export type SamplePhoto = { id: string; src: string; name: string; addedAt: string };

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
  orderId: string;
  photos: SamplePhoto[];
  issues: SampleIssue[];
  /** Each time the brand sends changes (or approves). */
  rounds: { n: number; sentAt: string; approved?: boolean }[];
  updatedAt: string;
};

const DB = 'ceriga-sample-reviews', STORE = 'reviews', EVENT = 'ceriga:sample-review';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'orderId' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('Sample photos can’t be stored in this browser.'));
  });
}

export async function getReview(orderId: string): Promise<SampleReview | null> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(orderId);
      req.onsuccess = () => resolve((req.result as SampleReview | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

export async function putReview(review: SampleReview): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ ...review, updatedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new Error('The review couldn’t be saved. Check available browser storage.'));
    });
  } finally { db.close(); }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: review.orderId }));
}

let queue: Promise<void> = Promise.resolve();

export const emptyReview = (orderId: string): SampleReview => ({ orderId, photos: [], issues: [], rounds: [], updatedAt: new Date().toISOString() });

/** The review for one order, live across tabs of this page. `change` saves immediately. */
export function useSampleReview(orderId: string | undefined) {
  const [review, setReview] = useState<SampleReview | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!orderId) return;
    let off = false;
    const load = () => void getReview(orderId).then((r) => { if (!off) { setReview(r); setReady(true); } }).catch(() => { if (!off) setReady(true); });
    load();
    const on = (e: Event) => { if ((e as CustomEvent).detail === orderId) load(); };
    window.addEventListener(EVENT, on);
    return () => { off = true; window.removeEventListener(EVENT, on); };
  }, [orderId]);
  // Changes run one after another, each on the saved result of the last, so quick edits never overwrite each other.
  const change = useCallback((fn: (r: SampleReview) => SampleReview) => {
    if (!orderId) return Promise.resolve();
    const run = queue.then(async () => {
      const base = (await getReview(orderId)) ?? emptyReview(orderId);
      const next = fn(base);
      setReview(next);
      await putReview(next);
    });
    queue = run.catch(() => {});
    return run;
  }, [orderId]);
  return { review, ready, change };
}

/** Phone photos are huge: keep the long side at 1600 px as JPEG. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.84);
  } finally { URL.revokeObjectURL(url); }
}

export const areaLabel = (a: ReviewArea) => REVIEW_AREAS.find((x) => x.id === a)?.label ?? 'Other';

/** "Sleeve length 66 cm, spec 64 cm (+2 cm)". */
export function measureText(i: Pick<SampleIssue, 'point' | 'specCm' | 'measuredCm'>) {
  if (!i.point && i.specCm == null && i.measuredCm == null) return '';
  const diff = i.specCm != null && i.measuredCm != null ? i.measuredCm - i.specCm : null;
  const parts = [i.point, i.measuredCm != null && `measured ${i.measuredCm} cm`, i.specCm != null && `spec ${i.specCm} cm`].filter(Boolean).join(' · ');
  return diff != null && diff !== 0 ? `${parts} (${diff > 0 ? '+' : ''}${Math.round(diff * 10) / 10} cm)` : parts;
}
