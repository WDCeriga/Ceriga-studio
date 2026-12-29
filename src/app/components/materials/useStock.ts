import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { planStock, type Stock } from '../../lib/materials';
import { keepAnswer, lastAnswer } from '../../lib/lastAnswer';
import { getSupabase } from '../../lib/supabaseClient';

const CHANGED = 'ceriga-stock-updated';
export type StockApi = ReturnType<typeof useStock>;
/** The factory's stock and everything worked out from it. Every save returns the new facts, so nothing on screen is guessed. */
export function useStock(factoryId: string | undefined, enabled = true) {
  const [loaded, setLoaded] = useState<{ key: string; stock: Stock } | null>(() => { const stock = factoryId && enabled ? lastAnswer<Stock>('stock' + factoryId) : undefined; return stock ? { key: factoryId!, stock } : null; }), [error, setError] = useState(''), [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const alive = useRef(true), queue = useRef<Promise<unknown>>(Promise.resolve()), key = factoryId ?? '', current = useRef(key);
  current.current = key;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const accept = useCallback((data: unknown, of: string) => {
    const value = data as Stock | null;
    if (value && Array.isArray(value.materials) && Array.isArray(value.orders) && of === current.current) { keepAnswer('stock' + of, value); setLoaded({ key: of, stock: value }); }
  }, []);
  const load = useCallback(async () => {
    if (!key || !enabled) return;
    const { data, error: failed } = await getSupabase().rpc('factory_stock');
    if (!alive.current || key !== current.current) return;
    setError(failed?.message ?? ''); if (!failed) accept(data, key);
  }, [key, enabled, accept]);
  useEffect(() => {
    void load();
    const again = () => void load(), shown = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener(CHANGED, again); window.addEventListener('focus', shown);
    return () => { window.removeEventListener(CHANGED, again); window.removeEventListener('focus', shown); };
  }, [load]);
  /** Saves one after another. Returns the reason when it failed, or an empty text. */
  const save = useCallback((name: string, args: Record<string, unknown>): Promise<string> => {
    const next = queue.current.then(async () => {
      if (alive.current) setState('saving');
      const { data, error: failed } = await getSupabase().rpc(name, args);
      if (!alive.current) return failed?.message ?? '';
      setState(failed ? 'error' : 'saved');
      if (failed) return failed.message;
      accept(data, key); setError('');
      return '';
    });
    queue.current = next.catch(() => {}); return next;
  }, [key, accept]);
  const stock = loaded?.key === key ? loaded.stock : null, plan = useMemo(() => stock && planStock(stock), [stock]);
  return { stock, plan, error, state, load, save };
}
/** Other open parts of the page read the stock again, for example after a cutting check-in. */
export const announceStock = () => window.dispatchEvent(new Event(CHANGED));
