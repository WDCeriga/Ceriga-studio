import { BackButton } from '../../ui/BackButton';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Printer, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { CARD_LANGUAGES, isCardLanguage, type CardLanguage, type JobCard as Steps } from '../../../../../shared/factoryAi';
import type { UserOrder } from '../../../data/userOrders';
import { activeLocale, translateInterface, translateInterfaceLabel, type TranslationKey } from '../../../i18n/i18n';
import { savedJobCard, writeJobCard } from '../../../lib/factoryAi';
import { orderTabHref, requestedRuns } from '../../../lib/orderPage';
import { orderCode, type BoardOrder } from '../../../lib/ordersBoard';
import { qrPath, qrSquares } from '../../../lib/qr';
import { bySize, sizePlan } from '../../../lib/sizeCheck';
import { dueText, GarmentArt, joined, useBoardText } from '../../orders/board/parts';
import { ApprovedImage, type Asset } from '../ManufacturerOrderDetailsView';
import './job-card.css';

export const aiText = (key: string, values?: Record<string, unknown>) => translateInterface(('factoryAi.' + key) as TranslationKey, values);
const LANGUAGE = 'ceriga-job-card-language';
/** The language the team reads, which may differ from the language of this screen. */
export function cardLanguage(): CardLanguage {
  let kept: string | null = null;
  try { kept = localStorage.getItem(LANGUAGE); } catch { /* Private windows have no memory. */ }
  const here = activeLocale();
  return isCardLanguage(kept) ? kept : isCardLanguage(here) ? here : isCardLanguage(here.split('-')[0]) ? here.split('-')[0] as CardLanguage : 'en';
}
const nameOf = (language: string) => { try { const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language; return name.charAt(0).toLocaleUpperCase(language) + name.slice(1); } catch { return language; } };

/** One page for the floor: what to make, how many of each size, the measurements, and the steps in the team's language. */
export function JobCard({ artwork, order, full, specs, facts, factoryId, back }: { artwork: Asset[]; order: BoardOrder; full: UserOrder; specs: Record<string, unknown>; facts: [string, string][]; factoryId: string; back: string }) {
  const b = useBoardText();
  const [language, setLanguage] = useState(cardLanguage), [steps, setSteps] = useState<Steps | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setSteps(null);
    // Without a saved answer, or without Ceriga AI, the card simply has no steps yet.
    void savedJobCard({ orderId: order.id, factoryId, language }).then(found => { if (!off) setSteps(found); }).catch(() => undefined);
    return () => { off = true; };
  }, [order.id, factoryId, language]);
  const choose = (value: string) => { if (!isCardLanguage(value)) return; setLanguage(value); try { localStorage.setItem(LANGUAGE, value); } catch { /* It is asked again next time. */ } };
  const write = async () => {
    setBusy(true);
    try { setSteps(await writeJobCard({ orderId: order.id, factoryId, language })); }
    catch (error) { toast.error(translateInterfaceLabel(error instanceof Error ? error.message : 'Try again')); }
    finally { setBusy(false); }
  };

  const all = requestedRuns(full), runs = order.group === 'sample' ? all.filter(run => run.kind === 'sample') : all.filter(run => run.kind !== 'sample');
  // Several quantities were priced: only the chosen one is made.
  const making = (runs.length ? runs : all).filter((run, _, list) => list.length < 2 || !full.selectedPriceOptionId || !list.some(item => item.id === full.selectedPriceOptionId) || run.id === full.selectedPriceOptionId);
  const sizes = making.length === 1 ? (Object.entries(making[0].bySize) as [string, number][]).filter(([, count]) => count > 0).sort(([a], [b]) => bySize(a.toLowerCase(), b.toLowerCase())) : [];
  const plan = useMemo(() => sizePlan(specs, sizes.map(([size, count]) => ({ id: 'run:size:' + size, ordered: count }))), [specs, JSON.stringify(sizes)]);
  const code = useMemo(() => qrSquares(`${window.location.origin}/manufacturer/orders/${order.id}?tab=production`), [order.id]);

  return <div className="jc" data-job-card>
    <div className="jc-tools"><BackButton to={back} replace>{aiText('back')}</BackButton>
      <label className="ob-filter jc-language"><span aria-hidden>{nameOf(language)}</span><ChevronDown aria-hidden />
        <select aria-label={aiText('language')} value={language} disabled={busy} onChange={event => choose(event.target.value)}>{CARD_LANGUAGES.map(item => <option key={item} value={item}>{nameOf(item)}</option>)}</select></label>
      <button type="button" className="ob-button ob-dark" onClick={() => window.print()}><Printer aria-hidden />{aiText('print')}</button></div>
    <article className="jc-sheet">
      <header><div className="jc-picture"><GarmentArt order={order} large /></div>
        <div><small>{joined(orderCode(order.id, 'factory'), order.ref)}</small><h2>{order.title || b('untitled')}</h2>{order.health !== 'done' && order.days !== null && <p>{dueText(order)}</p>}</div>
        {code && <figure><svg viewBox="-2 -2 45 45" role="img" aria-label={aiText('scan')} shapeRendering="crispEdges"><path d={qrPath(code)} /></svg><figcaption>{aiText('scan')}</figcaption></figure>}</header>
      {making.length > 0 && <section><h3>{aiText('pieces')}</h3><ul className="jc-sizes">{sizes.map(([size, count]) => <li key={size}><span>{size.toUpperCase()}</span><b>{count.toLocaleString()}</b></li>)}
        {(sizes.length !== 1 ? making : []).map(run => <li key={run.id} data-total><span>{aiText('total')}</span><b>{run.total.toLocaleString()}</b></li>)}</ul></section>}
      {facts.length > 0 && <dl className="jc-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
      {artwork.length > 0 && <section><h3>{translateInterface('orderSpecification.file_artwork')}</h3><ul className="jc-art">{artwork.map((item, at) => <li key={item.id}><Link to={orderTabHref(order.id, 'files')} aria-label={translateInterface('orderSpecification.file_artwork') + ' ' + (at + 1)}><ApprovedImage orderId={order.id} factoryId={factoryId} asset={item} />{artwork.length > 1 && <b>{at + 1}</b>}</Link></li>)}</ul></section>}
      {plan && <section><h3>{aiText('measurements', { unit: plan.unit })}</h3><div className="jc-table"><table><thead><tr><th scope="col"><span className="sr-only">{aiText('measure')}</span></th>{plan.sizes.map(size => <th key={size} scope="col">{size.toUpperCase()}</th>)}</tr></thead>
        <tbody>{plan.points.map(point => <tr key={point.key}><th scope="row">{translateInterfaceLabel(point.name)}</th>{plan.sizes.map(size => <td key={size}>{point.targets[size] ?? '–'}{point.allowed[size] && <small> ±{point.allowed[size]}</small>}</td>)}</tr>)}</tbody></table></div></section>}
      {steps ? <section className="jc-steps" lang={language} dir={language === 'ar' || language === 'ur' ? 'rtl' : 'ltr'}>
        <p className="jc-summary">{steps.summary}</p>
        <div>{steps.stages.map(stage => <div key={stage.stage}><h3>{stage.title}</h3><ol>{stage.steps.map((step, at) => <li key={at}>{step}</li>)}</ol></div>)}</div>
        {(steps.watch.length > 0 || steps.missing.length > 0) && <div className="jc-notes">{steps.watch.length > 0 && <div><h3 lang={activeLocale()} dir="auto">{aiText('watch')}</h3><ul>{steps.watch.map((item, at) => <li key={at}>{item}</li>)}</ul></div>}
          {steps.missing.length > 0 && <div><h3 lang={activeLocale()} dir="auto">{aiText('missing')}</h3><ul>{steps.missing.map((item, at) => <li key={at}>{item}</li>)}</ul></div>}</div>}
        <small lang={activeLocale()} dir="auto">{aiText('madeByAi')}</small></section>
        : <section className="jc-ask"><div><h3>{aiText('stepsTitle')}</h3><p>{aiText('stepsHelp')}</p></div>
          <button type="button" className="ob-button ob-dark" disabled={busy} aria-busy={busy} onClick={() => void write()}><Sparkles aria-hidden />{aiText(busy ? 'writing' : 'write')}</button></section>}
    </article>
  </div>;
}
