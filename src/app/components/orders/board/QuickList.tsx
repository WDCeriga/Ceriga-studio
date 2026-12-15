import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import type { BoardOrder } from '../../../lib/ordersBoard';
import { Empty, GarmentArt, Segments, useBoardText } from './parts';

export type QuickTab = { key: string; label: string; orders: BoardOrder[] };
export type QuickControls = { order: BoardOrder; position: ReactNode; previous: () => void; next: () => void; finish: (id: string, result: string) => void };

/**
 * Left-hand list for working through quotes one after another. Orders finished here stay in the list with
 * their result, so the count at the top reflects this sitting even after the page refreshes its data.
 */
export function QuickList({ tabs, line, shortcut, onShortcut, note, done, children }: {
  tabs: QuickTab[]; line: (order: BoardOrder) => string; shortcut: string; onShortcut?: (event: KeyboardEvent) => boolean; note?: ReactNode; done: ReactNode; children: (controls: QuickControls) => ReactNode;
}) {
  const b = useBoardText();
  const [tab, setTab] = useState(tabs[0].key);
  const [finished, setFinished] = useState<{ order: BoardOrder; result: string }[]>([]);
  const [active, setActive] = useState('');
  const current = tabs.find(item => item.key === tab) ?? tabs[0];
  const first = tab === tabs[0].key;
  const results = new Map(finished.map(item => [item.order.id, item.result]));
  const open = current.orders.filter(order => !first || !results.has(order.id));
  const rows = first ? [...finished.map(item => item.order), ...open] : open;
  const selected = open.find(order => order.id === active) ?? open[0];
  const index = selected ? open.indexOf(selected) : -1;
  const move = (step: number) => { if (open.length) setActive(open[(index + step + open.length) % open.length].id); };
  const finish = (id: string, result: string) => {
    const order = open.find(item => item.id === id);
    const following = open[index + 1] ?? open.find(item => item.id !== id);
    if (order) setFinished(previous => [...previous.filter(item => item.order.id !== id), { order, result }]);
    setActive(following && following.id !== id ? following.id : '');
  };

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = event => {
    const target = event.target as HTMLElement | null;
    if (document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')) return;
    if (onShortcut?.(event)) { event.preventDefault(); return; }
    if (event.metaKey || event.ctrlKey || event.altKey || target?.closest('input,textarea,select,[contenteditable="true"]')) return;
    const step = { j: 1, k: -1 }[event.key.toLowerCase()];
    if (step) { event.preventDefault(); move(step); }
  };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const total = finished.length + (first ? open.length : 0);
  return <div className="ob-quick"><div className="ob-quick-list">
    <header><Segments label={b('quickTabs')} value={tab} onChange={value => { setTab(value); setActive(''); }} options={tabs.map(item => ({ value: item.key, label: item.label, count: item.orders.filter(order => item.key !== tabs[0].key || !results.has(order.id)).length }))} />
      {first && total > 0 && <><p>{b('quickProgress', { done: finished.length, total })}<small>{note}</small></p><span className="ob-bar" aria-hidden><i style={{ width: finished.length / total * 100 + '%' }} /></span></>}</header>
    <ul>{rows.map(order => { const result = first ? results.get(order.id) : undefined; return <li key={order.id} data-done={result ? '' : undefined}><button type="button" disabled={Boolean(result)} aria-current={order.id === selected?.id ? 'true' : undefined} onClick={() => setActive(order.id)}>
      <GarmentArt order={order} /><span><strong>{order.title || b('untitled')}</strong><small>{result ?? line(order)}</small></span>{result ? <Check aria-hidden /> : order.id === selected?.id && <ChevronRight aria-hidden />}</button></li>; })}</ul>
    <footer>{shortcut}</footer></div>
    {selected ? children({ order: selected, previous: () => move(-1), next: () => move(1), finish, position: <span className="ob-actions"><small className="ob-muted">{b('position', { index: index + 1, total: open.length })}</small>
      <button type="button" className="ob-icon-button" aria-label={b('previous')} onClick={() => move(-1)}><ChevronUp aria-hidden /></button><button type="button" className="ob-icon-button" aria-label={b('next')} onClick={() => move(1)}><ChevronDown aria-hidden /></button></span> })
      : <div className="ob-quick-main">{first ? done : <Empty title={b('quickEmpty')} />}</div>}
  </div>;
}
