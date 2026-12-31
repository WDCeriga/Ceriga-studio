import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { translateInterface, translateInterfaceLabel, type TranslationKey } from '../../i18n/i18n';
import { photoLinks, photoStep } from '../../lib/privatePhotos';
import { useProgressPhotos } from '../../lib/progressPhotos';
import { REVIEW_AREAS, type SampleIssue } from '../../lib/sampleReview';
import { Card, useOrderText } from '../manufacturer/order/parts';
import { shortDate, useBoardText } from './board/parts';
import './bulk-sample.css';

/** The sample a bulk order is made from. `null` when the order was not placed from a sample. */
type BulkSample = { sampleId: string | null; approvedAt: string | null; confirmedAt: string | null; byCeriga: boolean; note: string; open: number; issues: SampleIssue[]; photos: { id: string; path: string }[] };
const text = (key: string, values?: Record<string, unknown>) => translateInterface(('bulkSample.' + key) as TranslationKey, values);

/** Pass an empty id when the order is not a bulk run: nothing is asked for. */
export function useBulkSample(orderId: string) {
  const [sample, setSample] = useState<BulkSample | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setSample(null);
    if (!orderId) return;
    const read = () => void photoStep<BulkSample>('bulk_sample', { p_order: orderId }).then(found => { if (!off) setSample(found); }).catch(() => undefined);
    read(); window.addEventListener('focus', read);
    return () => { off = true; window.removeEventListener('focus', read); };
  }, [orderId]);
  const act = useCallback(async (name: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    try { const next = await photoStep<BulkSample>(name, { p_order: orderId, ...args }); if (next) { setSample(next); toast.success(done); } }
    catch (error) { toast.error(translateInterfaceLabel(error instanceof Error ? error.message : 'Try again')); }
    finally { setBusy(false); }
  }, [orderId]);
  return { sample, busy, act };
}

const Confirmed = ({ sample }: { sample: BulkSample }) => <Card title={text('done')} className="bs"
  text={sample.byCeriga ? text('doneCeriga', { date: shortDate(sample.confirmedAt), note: sample.note }) : text('doneText', { date: shortDate(sample.confirmedAt) })}
  side={<span className="op-state op-done">{text('ready')}</span>} />;

/** The factory's side: what to match, then a confirmation that opens cutting. */
export function FactoryBulkSample({ orderId, canConfirm, cutting, onLocked }: { orderId: string; canConfirm: boolean; /** Tells the page whether cutting is still held back. */ onLocked?: (locked: boolean) => void; /** Already past preparation: there is nothing left to hold back. */ cutting: boolean }) {
  useBoardText();
  const { sample, busy, act } = useBulkSample(orderId), [ticked, setTicked] = useState<string[]>([]);
  const locked = Boolean(sample && !sample.confirmedAt && !cutting);
  useEffect(() => { onLocked?.(locked); return () => onLocked?.(false); }, [locked, onLocked]);
  if (!sample) return null;
  if (sample.confirmedAt) return <Confirmed sample={sample} />;
  if (cutting) return null;
  if (!sample.approvedAt) return <Card title={text('waiting')} text={text('waitingText')} className="bs" side={<span className="op-state op-notStarted">{text('locked')}</span>} />;
  const checks = ['have', ...(sample.issues.length ? ['read'] : []), 'measure'], left = checks.filter(id => !ticked.includes(id));
  return <Card title={text('title')} text={text('titleText')} className="bs op-feedback" side={<span className="op-state op-notStarted">{text('locked')}</span>}>
    {sample.sampleId && <SamplePhotos id={sample.sampleId} />}
    {sample.issues.length > 0 && <Points sample={sample} />}
    {canConfirm ? <><div className="bs-checks">{checks.map(id => { const on = ticked.includes(id); return <button key={id} type="button" role="checkbox" aria-checked={on} disabled={busy}
      onClick={() => setTicked(list => on ? list.filter(item => item !== id) : [...list, id])}><i>{on && <Check aria-hidden />}</i>{text('check_' + id)}</button>; })}</div>
      <button type="button" className="ob-button ob-dark" disabled={busy || left.length > 0} onClick={() => void act('bulk_sample_confirm', {}, text('saved'))}>{text('confirm')}</button></> : <p className="ob-muted">{text('noPermission')}</p>}
  </Card>;
}

function SamplePhotos({ id }: { id: string }) {
  const { photos } = useProgressPhotos(id), shown = (photos ?? []).filter(photo => photo.src).slice(0, 8);
  return shown.length > 0 && <div><h3>{text('photos')}</h3><ul className="bs-photos">{shown.map(photo => <li key={photo.id}><a href={photo.src} target="_blank" rel="noopener noreferrer"><img src={photo.src} alt={photo.caption || text('photos')} loading="lazy" /></a></li>)}</ul></div>;
}

function Points({ sample }: { sample: BulkSample }) {
  const o = useOrderText(), [links, setLinks] = useState<Record<string, string>>({}), paths = sample.photos.map(photo => photo.path).join('|');
  useEffect(() => { let off = false; if (paths) void photoLinks('sample-photos', paths.split('|')).then(found => { if (!off) setLinks(found); }).catch(() => undefined); return () => { off = true; }; }, [paths]);
  return <div><h3>{text('points')}</h3><ul>{REVIEW_AREAS.flatMap(area => sample.issues.filter(issue => issue.area === area.id)).map(issue => {
    const number = sample.issues.indexOf(issue) + 1, path = sample.photos.find(photo => photo.id === issue.photoId)?.path, photo = path && links[path];
    const measure = [o('area_' + issue.area), issue.point && translateInterfaceLabel(issue.point), issue.specCm != null && o('pointWanted', { value: issue.specCm })].filter(Boolean).join(' · ');
    return <li key={issue.id}>{photo && <a href={photo} target="_blank" rel="noopener noreferrer" aria-label={o('pointPhoto', { number })}><img src={photo} alt="" /><i style={{ left: issue.x * 100 + '%', top: issue.y * 100 + '%' }}>{number}</i></a>}
      <div><p>{issue.text || o('pointSeePhoto')}</p><small>{measure}</small>{issue.factoryNote && <small>{issue.factoryNote}</small>}</div></li>;
  })}</ul></div>;
}

/** Ceriga's side: where it stands, and a way to let bulk start without it. */
export function AdminBulkSample({ orderId }: { orderId: string }) {
  useBoardText();
  const { sample, busy, act } = useBulkSample(orderId), [open, setOpen] = useState(false), [note, setNote] = useState('');
  if (!sample) return null;
  if (sample.confirmedAt) return <Confirmed sample={sample} />;
  return <Card title={text(sample.approvedAt ? 'adminFactory' : 'waiting')} text={text(sample.approvedAt ? 'adminFactoryText' : 'adminCustomerText')} className="bs"
    side={!open && <button type="button" className="ob-button" onClick={() => setOpen(true)}>{text('skip')}</button>}>
    {open && <form className="bs-skip" onSubmit={event => { event.preventDefault(); void act('bulk_sample_confirm', { p_note: note.trim() }, text('saved')); }}>
      <input autoFocus value={note} maxLength={500} disabled={busy} placeholder={text('reason')} aria-label={text('reason')} onChange={event => setNote(event.target.value)} />
      <button type="submit" className="ob-button ob-dark" disabled={busy || note.trim().length < 3}>{text('skipSave')}</button><button type="button" className="ob-button" disabled={busy} onClick={() => setOpen(false)}>{translateInterface('common.cancel')}</button></form>}
  </Card>;
}

/** The customer has to act before anything is cut. */
export const needsSampleApproval = (sample: BulkSample | null) => Boolean(sample && !sample.approvedAt && !sample.confirmedAt);

/** The customer's side: approve the sample so the factory can cut, or see that it was matched. In `hero` it is the page's next step. */
export function CustomerBulkSample({ api, working, hero = false }: { api: ReturnType<typeof useBulkSample>; working: boolean; hero?: boolean }) {
  const { sample, busy, act } = api;
  if (!sample || (!working && !sample.confirmedAt)) return null;
  const go = sample.sampleId && '/orders/' + sample.sampleId;
  const body = <>
    <p className="bs-text">{sample.confirmedAt ? (sample.byCeriga ? 'Ceriga has cleared this order for bulk.' : (working ? 'The factory has your approved sample and is making the bulk run to match it.' : 'The bulk run was made to match your approved sample.'))
      : sample.approvedAt ? 'You approved the sample. The factory checks it has it before cutting.'
        : sample.open > 0 ? `Your sample still has ${sample.open} open ${sample.open === 1 ? 'change' : 'changes'}. Finish them on the sample order, then bulk can start.`
          : 'The factory won’t cut the bulk run until you’re happy with the sample. Once you approve it, bulk is made to match.'}</p>
    <div className="bs-actions">
      {!sample.approvedAt && !sample.confirmedAt && !sample.open && <button type="button" className="cx-btn cx-btn-dark" disabled={busy} onClick={() => void act('bulk_sample_approve', {}, 'Sample approved. We’ve told the factory.')}>Approve sample</button>}
      {go && <Link className="cx-btn cx-btn-line" to={go}>{sample.approvedAt || sample.confirmedAt ? 'View sample' : sample.open ? 'Open sample' : 'Ask for changes'}</Link>}
    </div>
  </>;
  return hero ? body : <section className="od-block" aria-labelledby="bs-h">
    <div className="od-block-head"><h2 id="bs-h">Made to match your sample</h2></div>
    {body}
  </section>;
}
