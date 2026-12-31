import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, Factory, Search } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '../../lib/supabaseClient';
import { assignMatchedManufacturer, invalidateSuperadminReads } from '../../lib/superadminDb';
import { checkManufacturerProduction, recommendManufacturers } from '../../data/assignmentRecommendation';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { boardText } from '../orders/board/parts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../ui/dialog';
import { cn } from '../ui/utils';
import './assign-factory.css';

function formatDate(iso?: string) {
  if (!iso) return '—';
  return new Date(iso.length===10?iso+'T12:00:00':iso).toLocaleDateString(cerigaLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function addDaysIso(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}

type Match = {
  id: string; name: string; eligible: boolean; failures: string[]; warnings: string[]; reasons: string[];
  rank?: number; comparable?: boolean; reason?: string; active?: number; units?: number;
  samples?: number; bulk?: number; unknownUnits?: number; unscheduled?: number;
  capacity?: number | null; capacitySource?: 'reported' | 'estimated' | 'unknown';
  capacityShortfall?: boolean;
  opportunities?: number; paid?: number; outstanding?: number; declines?: number; expired?: number;
  leadDays?: number; closedDays?: number; quoteConflict?: boolean; competingDeadlines?: number;
  closureDeadlines?: number; reliability?: number | null; lastAssignment?: string;
};

type AssignmentEvent = {
  id: string; event: string; at: string; factory: string; dueQuoteBy?: string; overrideReason?: string;
};

const assignmentEventLabels: Record<string, string> = {
  assigned: 'Assigned · quotation requested',
  offer_published: 'Customer quotation published',
  manufacturer_declined: 'Request declined',
  admin_rejected: 'Quotation rejected',
  manufacturer_quotation_rejected: 'Quotation rejected',
  request_expired: 'Request expired',
  matching_quote_submitted: 'Quotation submitted',
  matching_manufacturer_selected: 'Manufacturer selected',
  matching_payment_confirmed: 'Payment confirmed',
  matching_production_started: 'Production released',
  matching_order_completed: 'Order completed',
};

function isMissingFunction(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'PGRST202';
}

/** Chooses the factory (or two to compare) that should quote an order. Opened on the Orders page with ?assign=<order id>. */
export function AssignFactory({ orderId, onClose, onSaved, preferredFactory }: { preferredFactory?: string; orderId: string; onClose: () => void; onSaved: () => void }) {
  useCerigaTranslation();
  const { orders, manufacturers, loading, error, patchOrder, refresh } = useSuperadminData({ scope: 'assignment' });
  const selectedOrder = orders.find(order => order.id === orderId);
  const reroute = Boolean(selectedOrder?.manufacturerId);
  const activeManufacturers = manufacturers.filter(m => m.onboardingComplete && m.status !== 'paused');

  const [manufacturerId, setManufacturerId] = useState(preferredFactory ?? '');
  const [dueQuoteBy, setDueQuoteBy] = useState(addDaysIso(3));
  const [committing, setCommitting] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [manufacturerSearch, setManufacturerSearch] = useState('');
  const commitLock = useRef(false);
  const [ranking, setRanking] = useState<{ key: string; windowDays?: number; candidates: Match[]; comparisonReleaseReady?:boolean; evidenceUpdatedAt?:Record<string,string>; legacy?: boolean } | null>(null);
  const [rankingError, setRankingError] = useState('');
  const [rankingRetry, setRankingRetry] = useState(0);
  const [history, setHistory] = useState<AssignmentEvent[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [compareTwo, setCompareTwo] = useState(false);
  const [secondChoice, setSecondChoice] = useState('');
  const [secondDue, setSecondDue] = useState('');

  const validDeadline = /^\d{4}-\d{2}-\d{2}$/.test(dueQuoteBy) &&
    Number.isFinite(Date.parse(dueQuoteBy + 'T12:00:00Z')) && dueQuoteBy >= localDate();
  const rankKey = orderId + ':' + dueQuoteBy + ':' + rankingRetry;
  const currentRanking = ranking?.key === rankKey ? ranking : null;
  const recommendations = currentRanking?.legacy && selectedOrder
    ? (() => {
        const factories = activeManufacturers;
        const ranked = recommendManufacturers(selectedOrder, factories);
        const rankedIds = ranked.map(({ factory }) => factory.userId);
        const sorted = [...ranked.map(({ factory }) => factory), ...factories.filter(factory => !rankedIds.includes(factory.userId))];
        return sorted.map((factory): Match => {
          const match = checkManufacturerProduction(selectedOrder, factory);
          return { ...match, id: factory.userId, name: factory.factoryName, rank: rankedIds.indexOf(factory.userId) + 1 };
        });
      })()
    : currentRanking?.candidates ?? [];
  const preferred = recommendations.find(match => match.rank === 1);

  useEffect(() => {
    if (!orderId || !validDeadline) return;
    let cancelled = false;
    setRankingError('');
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('admin_manufacturer_matching', { p_order: orderId, p_due: dueQuoteBy });
        if (error) throw error;
        if (!cancelled) {
          const result = data as { windowDays: number; candidates: Match[];comparisonReleaseReady?:boolean };
          setRanking({ key: rankKey, ...result });
          setManufacturerId(previous =>
            result.candidates.some(match => match.id === previous && match.eligible)
              ? previous : preferredFactory ? '' : result.candidates.find(match => match.rank === 1)?.id ?? '');
        }
      } catch (cause) {
        if (cancelled) return;
        if (isMissingFunction(cause)) setRanking({ key: rankKey, candidates: [], legacy: true });
        else setRankingError((cause as { message?: string }).message ?? 'Could not load recommendations.');
      }
    })();
    return () => { cancelled = true; };
  }, [orderId, dueQuoteBy, validDeadline, rankKey]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError('');
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('admin_manufacturer_assignment_history', { p_order: orderId });
        if (error) throw error;
        if (!cancelled) setHistory(data as AssignmentEvent[]);
      } catch (cause) {
        if (!cancelled) setHistoryError(isMissingFunction(cause)
          ? 'Assignment history requires the matching database update.'
          : (cause as { message?: string }).message ?? 'Could not load history.');
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [orderId]);

  const manufacturerMatches = recommendations.map(match => {
    const factory = activeManufacturers.find(item => item.userId === match.id);
    return { factory: { userId: match.id, factoryName: match.name, email: factory?.email ?? '' }, match };
  });
  const matchingManufacturers = manufacturerMatches.filter(({factory}) => (factory.factoryName+' '+factory.email).toLowerCase().includes(manufacturerSearch.trim().toLowerCase()));
  const eligibleManufacturers = matchingManufacturers.filter(({match}) => match.eligible);
  const unavailableManufacturers = matchingManufacturers.filter(({match}) => !match.eligible);
  const selectedMatch = recommendations.find(match => match.id === manufacturerId && match.eligible);
  const secondOptions = recommendations.filter(match => match.eligible && match.id !== manufacturerId);
  const secondMatch = secondOptions.find(match => match.id === secondChoice) ?? secondOptions[0];
  const selectedManufacturer = manufacturerMatches.find(({ factory }) => factory.userId === manufacturerId)?.factory;
  const commit = async () => {
    if(commitLock.current)return;
    setAssignmentError('');
    if (!manufacturerId) {
      toast.error(cerigaTranslate("interface.text_525d63d47d693a41"));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueQuoteBy)||!Number.isFinite(Date.parse(dueQuoteBy+'T12:00:00Z'))||new Date(dueQuoteBy+'T12:00:00Z').toISOString().slice(0,10)!==dueQuoteBy||dueQuoteBy<localDate()) {
      setAssignmentError('Choose today or a future quotation deadline.');
      return;
    }
    if (!selectedMatch) return;
    commitLock.current=true;setCommitting(true);
    try {
      const reason = preferred && preferred.id !== manufacturerId ? overrideReason.trim() || null : null;
      if (compareTwo) {
        if(currentRanking?.comparisonReleaseReady===false)throw new Error(cerigaTranslate('workflow.comparisonUnavailable'));
        if (!secondMatch) throw new Error("Choose a second eligible manufacturer.");
        const { data, error } = await getSupabase().rpc('admin_request_factory_comparison', {
          p_order: orderId, p_first: manufacturerId, p_second: secondMatch.id,
          p_due: dueQuoteBy, p_second_due: secondDue || dueQuoteBy,
        });
        if (error || data !== orderId) throw new Error(error?.message ?? 'Quotation requests were not saved.');
        invalidateSuperadminReads();
      } else if (currentRanking?.legacy) {
        const saved = await patchOrder(orderId, { assignedManufacturerId: manufacturerId, dueQuoteBy });
        if (!saved) throw new Error("Could not save the assignment.");
      } else {
        await assignMatchedManufacturer(orderId, manufacturerId, dueQuoteBy, reason);
      }
      toast.success(cerigaTranslateLabel(compareTwo ? cerigaTranslate("interface.text_2cb203e6166af493")
        : (reroute?cerigaTranslate("interface.text_36ce9ea79376c7f8"):cerigaTranslate("interface.text_08ee4565a256df6e"))+' '+(selectedManufacturer?.factoryName??'manufacturer')));
      onSaved();
    }catch(e){setAssignmentError(e instanceof Error?e.message:'Could not save assignment.');}
    finally{commitLock.current=false;setCommitting(false);}
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !committing) onClose(); }}>
    <DialogContent className="sa-portal assignment-dialog">
      <DialogTitle className="pr-6 text-xl font-semibold leading-snug sm:text-2xl">
        {reroute ? cerigaTranslate("interface.text_ffe01012913a7e33") : cerigaTranslate("interface.text_87a07c01e2d180d3")}
      </DialogTitle>
      <DialogDescription className="text-sm text-[#737373]">{selectedOrder?.productName}{" "}{cerigaTranslate("interface.text_460e5ee3e0d875e6")}</DialogDescription>
      {selectedOrder && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#e2e2e2] bg-[#fafafa] px-3 py-2.5 text-xs text-[#525252]">
        <span>{selectedOrder.userName} · {selectedOrder.manufacturerName ?? cerigaTranslate("adminOrders.unassigned")}</span>
        <Link className="underline" to={`/superadmin/orders/${selectedOrder.id}`}>{cerigaTranslate("interface.text_fd6e2450fe014f75")}</Link>
        {selectedOrder.factoryRejectReason && <p className="w-full">{cerigaTranslate("interface.text_85be99c92549ca81")}{" "}{selectedOrder.factoryRejectReason}</p>}
      </div>}
      {assignmentError&&<p role="alert" className="assignment-error">{cerigaTranslateLabel(assignmentError)}</p>}
      {!selectedOrder ? <p role={error ? 'alert' : 'status'} className={error ? 'assignment-error' : undefined}>{error ? cerigaTranslateLabel(error) : loading ? cerigaTranslate("interface.text_8f923d0e9d192623") : boardText('assignUnavailable')}{error && <button type="button" onClick={() => void refresh()}>{cerigaTranslate("interface.text_942087cc2d41e013")}</button>}</p>
      : <div className="space-y-5">
        <details className="manufacturer-unavailable">
          <summary>{cerigaTranslate("interface.text_1892bae2c2508718")}</summary>
          {historyLoading ? <p role="status">{cerigaTranslate("interface.text_a960c435c77f666c")}</p> : historyError ? <p role="alert">{cerigaTranslateLabel(historyError)}</p>
            : !history.length ? <p>{cerigaTranslate("interface.text_8c1d5002f0062ab8")}</p> : <ul className="space-y-2">
              {history.map(event => <li key={event.id}>
                <strong>{event.factory}</strong> · {cerigaTranslateLabel(assignmentEventLabels[event.event] ?? event.event)} · {formatDate(event.at)}
                {event.dueQuoteBy && <p>{cerigaTranslate("manufacturerOrders.quoteDue")}{" "}{formatDate(event.dueQuoteBy)}</p>}
                {event.overrideReason && <p>{cerigaTranslate("interface.text_ee6541aed4070fae")}{" "}{event.overrideReason}</p>}
              </li>)}
            </ul>}
        </details>
        {rankingError && <div role="alert" className="assignment-error">{cerigaTranslateLabel(rankingError)}{' '}
          <button type="button" onClick={() => setRankingRetry(value => value + 1)}>{cerigaTranslate("interface.text_1fb7f74df156179f")}</button>
        </div>}
        {!currentRanking && !rankingError && validDeadline && <p role="status">{cerigaTranslate("interface.text_a67b970957d118c8")}</p>}
        {currentRanking?.legacy ? <p role="status" className="text-xs text-[#737373]">{cerigaTranslate("interface.text_2b1afcff9678a7af")}{' '}<button type="button" className="underline" onClick={() => setRankingRetry(value => value + 1)}>{cerigaTranslate("interface.text_fb7099ad8e818d42")}</button>
        </p> : currentRanking && <p className="text-xs text-[#737373]">{cerigaTranslate("interface.text_f9d1b3a336cf2dce")}{" "}{currentRanking.windowDays}{" "}{cerigaTranslate("interface.text_4deca289f6d1830b")}</p>}
        <fieldset className="manufacturer-picker">
          <legend>{cerigaTranslate("adminOrders.factory")}{" "}<span>{manufacturerMatches.filter(({match})=>match?.eligible).length}{" "}{cerigaTranslate("interface.text_2d92fc5142e6a2c1")}</span></legend>
          {!currentRanking?.legacy && selectedOrder && !selectedOrder.quoteTiers?.length && (
            <label className="mb-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={compareTwo} disabled={committing}
                onChange={event => setCompareTwo(event.target.checked)} />{cerigaTranslate("interface.text_dfd29b6d84841025")}</label>
          )}
          <div className="manufacturer-picker-search"><Search size={16} aria-hidden /><input type="search" aria-label={cerigaTranslate("interface.text_45e581d780d8902a")} placeholder={cerigaTranslate("interface.text_ec054f02deadb787")} value={manufacturerSearch} disabled={committing} onChange={e=>setManufacturerSearch(e.target.value)}/>{manufacturerSearch&&<button type="button" disabled={committing} onClick={()=>setManufacturerSearch('')}>{cerigaTranslate("interface.text_83b12c2216efb4fd")}</button>}</div>
          <div className="manufacturer-picker-options">
            {eligibleManufacturers.map(({factory,match})=>{
              const selected = manufacturerId===factory.userId;
              return <article key={factory.userId} className={cn('manufacturer-choice',selected&&'is-selected')}>
                <label className="manufacturer-choice-label">
                  <input type="radio" name="manufacturer" aria-label={factory.factoryName} value={factory.userId} checked={selected} disabled={committing} onChange={()=>{setManufacturerId(factory.userId);setAssignmentError('');}}/>
                  <span className="manufacturer-choice-icon"><Factory size={18}/></span>
                  <span className="manufacturer-choice-body">
                    <span className="manufacturer-choice-name">{factory.factoryName}
                      <span className="manufacturer-choice-badge">{match.rank === 1 ? cerigaTranslate("interface.text_d70604e843046137") : match.comparable ? cerigaTranslate("interface.text_3dd02aae9f536c12") : cerigaTranslate("interface.text_1889cf7628004753")}</span>
                    </span>
                    {!currentRanking?.legacy && <><span className="manufacturer-choice-meta">{match.active}{" "}{cerigaTranslate("interface.text_20532dcaeae1d057")}{" "}{match.capacity == null
                      ? cerigaTranslate("interface.text_64e2affa4b87afdb") : match.capacity.toLocaleString(cerigaLocale()) + ' ' + (match.capacitySource === 'reported' ? cerigaTranslate("interface.text_d263e8f17bd64426") : cerigaTranslate("interface.text_ee7ae711e2d4dc96"))}</span>
                    <span className="manufacturer-choice-meta">{match.opportunities}{" "}{cerigaTranslate("interface.text_c3d3a39a95ef850a")}{" "}{match.paid}{" "}{cerigaTranslate("interface.text_e5a4a69c8e5f2887")}</span>
                    <span className="manufacturer-choice-meta">{cerigaTranslateLabel(match.reason)}</span></>}
                  </span>
                  <span className="manufacturer-choice-selected">{selected?<><Check size={14}/>{cerigaTranslate("interface.text_57fd7a0cf33f2666")}</>:cerigaTranslate("interface.text_2a78025de6aae5e7")}</span>
                </label>
                <details className="manufacturer-choice-details"><summary>{cerigaTranslate("interface.text_770ca257b35dad40")}</summary>
                  <ul>
                    {currentRanking?.evidenceUpdatedAt?.[match.id]&&<li>{cerigaTranslate('workflow.evidenceUpdated')}: {formatDate(currentRanking.evidenceUpdatedAt[match.id])}</li>}
                    {match.reasons.map(reason => <li key={reason}>{cerigaTranslateLabel(reason)}</li>)}
                    {!currentRanking?.legacy && <><li>{match.samples}{" "}{cerigaTranslate("interface.text_9ff25b8fc15262a6")}{" "}{match.bulk}{" "}{cerigaTranslate("interface.text_09fc6dc6a80a7ba2")}{" "}{match.units?.toLocaleString(cerigaLocale())}{" "}{cerigaTranslate("interface.text_64f35981e4c0f85b")}</li>
                    {!!match.unknownUnits && <li>{match.unknownUnits}{" "}{cerigaTranslate("interface.text_c00da41f0171791b")}</li>}
                    {match.capacityShortfall && <li>{cerigaTranslate("interface.text_454b73744abdbb1a")}</li>}
                    <li>{match.outstanding}{" "}{cerigaTranslate("interface.text_1a53ba886ec2553b")}{" "}{match.declines}{" "}{cerigaTranslate("interface.text_3240c10db229d918")}{" "}{match.expired}{" "}{cerigaTranslate("interface.text_1bae7110ba6c0758")}</li>
                    {match.lastAssignment && <li>{cerigaTranslate("interface.text_556bc0f0b5edc410")}{" "}{formatDate(match.lastAssignment)}</li>}
                    {match.leadDays != null && <li>{cerigaTranslate("interface.text_bbd85641c99f6f09")}{" "}{match.leadDays}{" "}{cerigaTranslate("interface.text_ab51004e9d71a485")}</li>}
                    {match.reliability != null && <li>{match.reliability}{cerigaTranslate("interface.text_d27ae60cfab0a0f0")}</li>}
                    {match.quoteConflict && <li>{cerigaTranslate("interface.text_3b27a0f59fc8599f")}</li>}
                    {!!match.closedDays && <li>{match.closedDays}{" "}{cerigaTranslate("interface.text_79b781a1fcd63377")}</li>}
                    {!!match.closureDeadlines && <li>{match.closureDeadlines}{" "}{cerigaTranslate("interface.text_ecf597e3732b520e")}</li>}
                    {!!match.competingDeadlines && <li>{match.competingDeadlines}{" "}{cerigaTranslate("interface.text_96447eb5f29fbfc8")}</li>}
                    {!!match.unscheduled && <li>{match.unscheduled}{" "}{cerigaTranslate("interface.text_56852e1bde39d8a2")}</li>}</>}
                    {match.warnings.map(warning => <li key={warning}>{warning}</li>)}
                  </ul>
                </details>
              </article>;
            })}
            {currentRanking && !eligibleManufacturers.length && <p className="manufacturer-picker-empty" role="status">{manufacturerSearch
              ? cerigaTranslate("interface.text_04f549ba1ebd64ab")
              : manufacturerMatches.length
                ? cerigaTranslate("interface.text_170771b73e0ecf0f")
                : cerigaTranslate("interface.text_85803ddbda9f6f67")}</p>}
            {!!unavailableManufacturers.length&&<details open={!eligibleManufacturers.length || undefined} className="manufacturer-unavailable"><summary>{cerigaTranslate("interface.text_5d08dcdb3dccf2ee")}{unavailableManufacturers.length})</summary>{unavailableManufacturers.map(({factory,match})=><div key={factory.userId}><strong>{factory.factoryName}</strong><p>{match.failures.join(' · ')}</p></div>)}</details>}
          </div>
        </fieldset>
        {compareTwo && <div className="space-y-3 rounded border p-3">{currentRanking?.comparisonReleaseReady===false&&<p role="alert" className="text-sm text-red-700">{cerigaTranslate('workflow.comparisonUnavailable')}</p>}
          <label className="block text-sm">{cerigaTranslate("interface.text_cb227a883cc2e990")}<select className="mt-2 block w-full rounded border p-2" disabled={committing || !secondOptions.length}
              value={secondMatch?.id ?? ''} onChange={event => setSecondChoice(event.target.value)}>
              {!secondOptions.length && <option value="">{cerigaTranslate("interface.text_d52f24b7ce7f778a")}</option>}
              {secondOptions.map(match => <option key={match.id} value={match.id}>{match.name}</option>)}
            </select>
          </label>
          {secondMatch && <p className="text-xs text-[#737373]">{cerigaTranslateLabel(secondMatch.reason)} · {secondMatch.active}{" "}{cerigaTranslate("interface.text_0285970979d4cc5b")}</p>}
          <label className="block text-sm">{cerigaTranslate("interface.text_fabf507da0151d88")}<Input type="date" min={localDate()} value={secondDue || dueQuoteBy} disabled={committing}
              onChange={event => setSecondDue(event.target.value)} />
          </label>
        </div>}
        {!compareTwo && !currentRanking?.legacy && preferred && selectedMatch && preferred.id !== manufacturerId && (
          <label className="block text-sm">{cerigaTranslate("interface.text_25c6f92c14934226")}<Input className="mt-2" value={overrideReason} maxLength={500} disabled={committing}
              onChange={event => setOverrideReason(event.target.value)} />
          </label>
        )}
        <div>
          <label htmlFor="assignment-quote-due" className="assignment-deadline-label">{cerigaTranslate("interface.text_8b7993a7621fc287")}</label>
          <Input
            id="assignment-quote-due" aria-label={cerigaTranslate("interface.text_8b7993a7621fc287")} min={localDate()} disabled={committing}
            type="date"
            value={dueQuoteBy}
            onChange={(e) => {setDueQuoteBy(e.target.value);setAssignmentError('');}}
            className="assignment-date"
          />
        </div>
        <div className="assignment-confirmation">
          <p>{selectedManufacturer ? <>{cerigaTranslate("interface.text_bef9d85df8ea13fe")}{" "}<strong>{selectedManufacturer.factoryName}</strong></> : cerigaTranslate("interface.text_893602743e0bb364")}</p>
          <div className="flex flex-wrap gap-2">
          <Button
            className="assignment-commit"
            onClick={commit}
            disabled={committing || !selectedMatch || (compareTwo && (!secondMatch||currentRanking?.comparisonReleaseReady===false))}
          >
            {committing ? cerigaTranslate("interface.text_8157fc4e6bdbbefa") : compareTwo ? cerigaTranslate("interface.text_7db5029ac7360cee") : reroute ? cerigaTranslate("interface.text_a57e26d2ab95c2f1") : cerigaTranslate("adminOrders.assign")}
          </Button>
          <Button
            variant="outline"
            className="assignment-cancel"
            disabled={committing} onClick={onClose}
          >
            {cerigaTranslate("common.cancel")}
          </Button>
          </div>
        </div>
      </div>}
    </DialogContent>
    </Dialog>
  );
}
