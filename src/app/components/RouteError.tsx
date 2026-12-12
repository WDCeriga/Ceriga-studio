import { translateInterface as cerigaTranslate, useCerigaTranslation } from '../i18n/i18n';
import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';

/** A lazy page chunk could not be fetched: the dev server rebuilt the module, or a new deploy replaced the old file names. */
export function isChunkLoadError(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed/i.test(message);
}

const RELOAD_KEY = 'ceriga:chunk-reload';
/** Reload at most once per page within 30 seconds, so a missing file cannot cause a reload loop. */
export function shouldReloadForChunk(path: string, now = Date.now(), storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof sessionStorage === 'undefined' ? null : sessionStorage) {
  if (!storage) return false;
  try {
    const last = JSON.parse(storage.getItem(RELOAD_KEY) || 'null') as { path: string; at: number } | null;
    if (last && last.path === path && now - last.at < 30_000) return false;
    storage.setItem(RELOAD_KEY, JSON.stringify({ path, at: now }));
    return true;
  } catch { return false; }
}

/** Route-level error screen: retries stale page files automatically, otherwise shows a recoverable error instead of the router's developer page. */
export function RouteError() {
  useCerigaTranslation();
  const error = useRouteError();
  const chunk = isChunkLoadError(error);
  const reloading = chunk && typeof window !== 'undefined' && shouldReloadForChunk(window.location.pathname);
  useEffect(() => { if (reloading) window.location.reload(); }, [reloading]);
  if (reloading) return null;
  const detail = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : error instanceof Error ? error.message : String(error ?? '');
  return <div role="alert" className="flex min-h-dvh items-center justify-center bg-[#09090B] px-5 text-white">
    <div className="w-full max-w-md rounded-2xl border border-[#252528] bg-white/5 p-6 text-center">
      <div className="mb-2 text-[9px] font-bold uppercase tracking-[2px] text-[#CC2D24]">{cerigaTranslate('interface.text_ab827e3fe17da220')}</div>
      <h1 className="font-['Plus_Jakarta_Sans',sans-serif] text-xl font-extrabold text-white">{cerigaTranslate('interface.text_518cdb268d03bf08')}</h1>
      <p className="mt-2 text-sm text-white/55">{cerigaTranslate('interface.text_6c29268c2f72f429')}</p>
      {detail && <pre className="mt-4 max-h-32 overflow-auto rounded-lg border border-[#252528] bg-black/30 p-3 text-left text-[11px] text-white/45">{detail}</pre>}
      <button type="button" onClick={() => window.location.reload()} className="mt-5 h-10 w-full rounded-lg bg-[#CC2D24] text-sm font-semibold text-white transition-colors hover:bg-[#CC2D24]/90">{cerigaTranslate('interface.text_10f0b454208d83de')}</button>
    </div>
  </div>;
}
