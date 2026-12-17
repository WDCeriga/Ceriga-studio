import { useEffect, useState } from 'react';
import { createUploadSignedUrls } from '../../../lib/ordersDb';
import { getSupabase, isSupabaseConfigured } from '../../../lib/supabaseClient';

export type OrderFile = { path: string; name: string; pinned: boolean; purpose: string | null };
export type FileRole = 'front' | 'back' | 'techpack' | 'artwork' | 'label' | 'packaging' | 'reference';

/** Same naming rules the database uses to classify order uploads. */
export function fileRole(path: string): FileRole {
  if (/\/[^/]*(submitted-mockup-back|garment-back|back-mockup)\.png$/i.test(path)) return 'back';
  if (/\/[^/]*(submitted-mockup(?:-front)?|garment-front|front-mockup)\.png$/i.test(path)) return 'front';
  if (/\/[^/]*submitted-tech-pack\.pdf$/i.test(path)) return 'techpack';
  if (/\/[^/]*artwork-[0-9]+\./i.test(path)) return 'artwork';
  if (/\/[^/]*label-[0-9]+\./i.test(path)) return 'label';
  if (/\/[^/]*packaging-[0-9]+\./i.test(path)) return 'packaging';
  return 'reference';
}

export function validFiles(data: unknown): data is { documents: OrderFile[] } {
  return !!data && typeof data === 'object' && Array.isArray((data as { documents?: unknown }).documents)
    && (data as { documents: OrderFile[] }).documents.every(file => file && typeof file.path === 'string' && typeof file.name === 'string');
}

/** The order's attached files. Only the garment mockups are signed up front; other files are signed when opened. */
export async function loadOrderFiles(orderId: string) {
  const { data, error } = await getSupabase().rpc('admin_factory_order_share_options', { p_order: orderId });
  if (error) throw new Error(error.message);
  if (!validFiles(data)) throw new Error('Order files could not be loaded');
  return { files: data.documents, urls: await createUploadSignedUrls(data.documents.filter(file => ['front', 'back'].includes(fileRole(file.path))).map(file => file.path)) };
}
export async function openOrderFile(path: string) {
  const urls = await createUploadSignedUrls([path]);
  if (!urls[path]) throw new Error('File unavailable');
  window.open(urls[path], '_blank', 'noopener,noreferrer');
}

export type OrderFiles = { files: OrderFile[]; urls: Record<string, string>; loading: boolean; error: string; retry: () => void };
export function useOrderFiles(orderId: string): OrderFiles {
  const [state, setState] = useState<Omit<OrderFiles, 'retry'>>({ files: [], urls: {}, loading: isSupabaseConfigured, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let current = true;
    setState(previous => ({ ...previous, loading: true, error: '' }));
    loadOrderFiles(orderId).then(result => { if (current) setState({ ...result, loading: false, error: '' }); })
      .catch(cause => { if (current) setState({ files: [], urls: {}, loading: false, error: cause instanceof Error ? cause.message : 'Order files could not be loaded' }); });
    return () => { current = false; };
  }, [orderId, attempt]);
  return { ...state, retry: () => setAttempt(value => value + 1) };
}
