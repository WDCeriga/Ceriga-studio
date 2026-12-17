import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ChevronLeft, Send } from 'lucide-react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import type { UserOrder } from '../../data/userOrders';
import { getOrder } from '../../lib/ordersDb';
import { fetchComparisonRequests, loadFactoryQuoteWorkspace, type FactoryQuoteWorkspace } from '../../lib/manufacturerQuote';
import { orderCode, type BoardOrder } from '../../lib/ordersBoard';
import { dueText, Empty, GarmentArt, HealthPill, joined, unitsText, useBoardText } from '../orders/board/parts';
import { QuickList, type QuickControls } from '../orders/board/QuickList';
import type { Workspace } from '../orders/board/OrdersWorkspace';
import { ManufacturerQuoteForm } from './ManufacturerQuoteForm';
import './manufacturer-quotations.css';
import './manufacturer-quotes-redesign.css';

export function QuoteQuickList({ orders, workspace, factoryId }: { orders: BoardOrder[]; workspace: Workspace; factoryId: string }) {
  const b = useBoardText();
  const submit = useRef<() => void>(() => {});
  const at = (where: string) => orders.filter(order => order.where === where);
  const revisions = at('revision').length;
  return <QuickList tabs={[{ key: 'quote', label: b('quick_toQuote'), orders: at('newRequest') }, { key: 'revisions', label: b('quick_revisions'), orders: at('revision') }, { key: 'sent', label: b('quick_sent'), orders: at('quoteReview') }]}
    line={order => joined(order.client, order.drafting && b('where_drafting'), dueText(order))} shortcut={b('quoteKeys')}
    onShortcut={event => { if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return false; submit.current(); return true; }}
    done={<Empty done title={b('quotesDone')} text={b('quotesDoneText')}>{revisions > 0 && <button type="button" className="ob-button ob-dark" onClick={() => workspace.go({ view: 'quotes' })}>{b('openRevisions', { count: revisions })}</button>}
      <button type="button" className="ob-button" onClick={() => workspace.go({ view: 'needs' })}>{b('backToOrders')}</button></Empty>}>
    {controls => <QuoteOrder key={factoryId + controls.order.id} {...controls} workspace={workspace} factoryId={factoryId} submit={submit} />}
  </QuickList>;
}

function QuoteOrder({ order, position, previous, next, finish, workspace, factoryId, submit }: QuickControls & { workspace: Workspace; factoryId: string; submit: { current: () => void } }) {
  const b = useBoardText();
  const [full, setFull] = useState<{ order: UserOrder; data: FactoryQuoteWorkspace } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<'build' | 'review'>('build');
  const [busy, setBusy] = useState(false);
  const editable = order.where === 'newRequest' || order.where === 'revision';
  const formId = 'quick-quote-' + order.id;

  useEffect(() => {
    if (!editable) return;
    let current = true;
    setError('');
    Promise.all([order.comparison ? fetchComparisonRequests(order.id).then(rows => rows[0] ?? null) : getOrder(order.id), loadFactoryQuoteWorkspace(order.id)]).then(([found, data]) => {
      if (!current) return;
      if (!found || found.assignedManufacturerId !== factoryId) throw new Error('This order is not assigned to the selected factory');
      setFull({ order: found, data });
    }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : b('actionFailed')); });
    return () => { current = false; };
  }, [order.id, editable, factoryId, attempt]);
  submit.current = () => { if (full && !busy) (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit(); };

  return <section className="ob-quick-main" aria-busy={busy}>
    <header><GarmentArt order={order} /><div><h2>{order.title}<HealthPill health={order.health} /></h2><p>{joined(orderCode(order.id, 'factory'), order.client && b(order.returning ? 'clientReturning' : 'clientNamed', { client: order.client }), unitsText(order), dueText(order))}</p></div>{position}</header>
    {order.where === 'revision' && order.reason && <p className="ob-warn">{b('cerigaAsked', { reason: order.reason })}</p>}
    <p><Link className="ob-link" to={'/manufacturer/orders/' + order.id + '?tab=quote'} onClick={() => workspace.visit(order.id)}>{b('openRequest')}</Link></p>
    {error && <div className="ob-error" role="alert"><p>{translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => setAttempt(value => value + 1)}>{b('retry')}</button></div>}
    {editable && !full && !error && <p role="status" className="ob-muted">{b('loading')}</p>}
    {!editable && <p className="ob-muted">{b('quoteWithCeriga')}</p>}
    {full && <div className="factory-quote-workspace"><ManufacturerQuoteForm order={full.order} comparison={Boolean(order.comparison)} appearance="figma" formId={formId} phase={phase}
      initialTerms={full.data.terms.find(term => term.orderId === order.id)} today={full.data.today} onReview={() => setPhase('review')} onEdit={() => setPhase('build')} onBusy={setBusy}
      onSubmitted={() => { toast.success(b('quoteSent')); finish(order.id, b('quoteSentShort')); }} onRejected={() => { toast.success(b('quoteDeclined')); finish(order.id, b('where_declined')); }} /></div>}
    <footer><button type="button" className="ob-button" onClick={previous}><ChevronLeft aria-hidden />{b('previous')}<kbd aria-hidden>K</kbd></button><button type="button" className="ob-button" onClick={next}>{b('skip')}<kbd aria-hidden>J</kbd></button><span />
      {editable && <button type="submit" form={formId} className="ob-button ob-red" disabled={!full || busy}><Send aria-hidden />{b(phase === 'review' ? 'submitNext' : 'reviewQuoteStep')}</button>}</footer>
  </section>;
}
