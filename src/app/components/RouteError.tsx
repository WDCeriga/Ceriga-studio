import {RecoveryScreen} from './RecoveryScreen';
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

/** Refresh the HTML URL as well as modules; Safari can otherwise reuse the stale document. */
export function reloadCurrentPage(){const url=new URL(window.location.href);url.searchParams.set('_ceriga_refresh',Date.now().toString(36));window.location.replace(url.href);}

/** Route-level error screen: retries stale page files automatically, otherwise shows a recoverable error instead of the router's developer page. */
export function RouteError() {
  useCerigaTranslation();
  const error = useRouteError();
  const chunk = isChunkLoadError(error);
  useEffect(() => { if (chunk && navigator.onLine && shouldReloadForChunk(window.location.pathname)) reloadCurrentPage(); }, [chunk]);
  const detail = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : error instanceof Error ? error.message : String(error ?? '');
  return <RecoveryScreen detail={detail} updated={chunk}/>;
}
