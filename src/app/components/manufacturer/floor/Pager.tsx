import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { floorText as f } from './floorText';

/** One page of a long list at a time. `keyOf` starts again from page one when the list itself changes (another filter or tab). */
export function usePages<T>(items: T[], size: number, keyOf = '') {
  const [at, setAt] = useState({ key: keyOf, page: 1 }), count = Math.max(1, Math.ceil(items.length / size)), page = Math.min(count, at.key === keyOf ? at.page : 1), from = (page - 1) * size;
  return { shown: items.slice(from, from + size), pager: { page, count, from: items.length ? from + 1 : 0, to: Math.min(from + size, items.length), total: items.length, go: (next: number) => setAt({ key: keyOf, page: next }) } };
}
export function Pager({ page, count, from, to, total, go }: ReturnType<typeof usePages>['pager']) {
  if (count < 2) return null;
  const near = Array.from({ length: count }, (_, index) => index + 1).filter(item => item === 1 || item === count || Math.abs(item - page) < 2);
  return <nav className="fx-pager" aria-label={f('pages')}><span>{f('pageOf', { from, to, total })}</span>
    <button type="button" aria-label={f('pagePrev')} disabled={page === 1} onClick={() => go(page - 1)}><ChevronLeft aria-hidden /></button>
    {near.map((item, index) => <span key={item}>{index > 0 && item - near[index - 1]! > 1 && <i aria-hidden>…</i>}<button type="button" aria-current={item === page ? 'page' : undefined} onClick={() => go(item)}>{item}</button></span>)}
    <button type="button" aria-label={f('pageNext')} disabled={page === count} onClick={() => go(page + 1)}><ChevronRight aria-hidden /></button></nav>;
}
