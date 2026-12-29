import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { REVIEW_AREAS, useSampleReview, type SampleIssue } from '../../lib/sampleReview';
import { Card, useOrderText } from './order/parts';

/**
 * The customer's sample feedback as the factory sees it: every point that was sent, grouped by the part of the
 * tech pack it touches, with its pinned photo. The factory ticks a point off when it is fixed and can answer it.
 */
export function FactorySampleReview({ orderId, canAnswer }: { orderId: string; canAnswer: boolean }) {
  const o = useOrderText(), { review, reply } = useSampleReview(orderId, true);
  if (!review?.rounds.length) return null;
  const issues = review.issues, approved = review.rounds.some(round => round.approved), done = issues.filter(issue => issue.fixed).length;
  const answer = (issue: SampleIssue, fixed: boolean, note: string) => reply(issue.id, fixed, note)
    .catch(error => { toast.error(translateInterfaceLabel(error instanceof Error ? error.message : 'Try again')); });
  return <Card title={o('sampleFeedback')} text={approved ? o('sampleFeedbackApproved') : canAnswer ? o('sampleFeedbackText') : undefined} className="op-feedback"
    side={issues.length > 0 ? <span className={'op-state ' + (approved || done === issues.length ? 'op-done' : 'op-notStarted')}>{o('sampleFixed', { done, total: issues.length })}</span> : undefined}>
    {REVIEW_AREAS.map(area => {
      const points = issues.filter(issue => issue.area === area.id);
      return points.length > 0 && <div key={area.id}><h3>{o('area_' + area.id)}</h3>
        <ul>{points.map(issue => <Point key={issue.id} issue={issue} number={issues.indexOf(issue) + 1} photo={review.photos.find(photo => photo.id === issue.photoId)?.src} locked={approved || !canAnswer} onAnswer={(fixed, note) => answer(issue, fixed, note)} />)}</ul></div>;
    })}
  </Card>;
}

function Point({ issue, number, photo, locked, onAnswer }: { issue: SampleIssue; number: number; photo?: string; locked: boolean; onAnswer: (fixed: boolean, note: string) => Promise<unknown> }) {
  const o = useOrderText(), [note, setNote] = useState(issue.factoryNote ?? ''), [busy, setBusy] = useState(false);
  useEffect(() => setNote(issue.factoryNote ?? ''), [issue.factoryNote]);
  const send = async (fixed: boolean) => { setBusy(true); await onAnswer(fixed, note.trim()); setBusy(false); };
  const difference = issue.specCm != null && issue.measuredCm != null ? Math.round((issue.measuredCm - issue.specCm) * 10) / 10 : 0;
  const measure = [issue.point && translateInterfaceLabel(issue.point), issue.measuredCm != null && o('pointMeasured', { value: issue.measuredCm }), issue.specCm != null && o('pointWanted', { value: issue.specCm }),
    difference !== 0 && (difference > 0 ? '+' : '−') + Math.abs(difference) + ' cm'].filter(Boolean).join(' · ');
  return <li data-fixed={issue.fixed || undefined}>
    {photo && <a href={photo} target="_blank" rel="noopener noreferrer" aria-label={o('pointPhoto', { number })}><img src={photo} alt="" /><i style={{ left: issue.x * 100 + '%', top: issue.y * 100 + '%' }}>{number}</i></a>}
    <div><p>{issue.text || o('pointSeePhoto')}</p>{measure && <small>{measure}</small>}
      {locked ? issue.factoryNote && <small>{issue.factoryNote}</small> : <input value={note} maxLength={500} placeholder={o('pointReply')} aria-label={o('pointReply') + ' ' + number} disabled={busy}
        onChange={event => setNote(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} onBlur={() => { if (note.trim() !== (issue.factoryNote ?? '')) void send(Boolean(issue.fixed)); }} />}</div>
    {locked ? issue.fixed && <span className="op-state op-done">{o('pointFixed')}</span>
      : <button type="button" className={'ob-button' + (issue.fixed ? '' : ' ob-dark')} aria-pressed={Boolean(issue.fixed)} disabled={busy} onMouseDown={event => event.preventDefault()} onClick={() => void send(!issue.fixed)}><Check aria-hidden />{o(issue.fixed ? 'pointFixed' : 'pointFix')}</button>}
  </li>;
}
