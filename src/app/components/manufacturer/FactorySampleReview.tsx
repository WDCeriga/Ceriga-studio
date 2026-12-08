import { useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { getProductionJobForOrder } from '../../data/productionFloor';
import { REVIEW_AREAS, areaLabel, measureText, useSampleReview, type SampleIssue } from '../../lib/sampleReview';

/**
 * The brand's sample review as the factory sees it: every sent change as a checklist,
 * grouped by the part of the tech pack it touches, with the pinned photo for each.
 * The factory ticks a change off when it's fixed and can leave a short reply.
 */
export function FactorySampleReview({ factoryOrderId }: { factoryOrderId: string }) {
  const brandOrderId = getProductionJobForOrder(factoryOrderId)?.brandOrderId;
  const { review, change } = useSampleReview(brandOrderId);
  const sent = (review?.issues ?? []).filter((i) => i.round != null);
  const approved = review?.rounds.some((r) => r.approved);
  if (!brandOrderId || (!sent.length && !approved)) return null;
  const done = sent.filter((i) => i.fixed).length;
  const patch = (id: string, p: Partial<SampleIssue>) => void change((r) => ({ ...r, issues: r.issues.map((i) => (i.id === id ? { ...i, ...p } : i)) }));

  return (
    <section className="rounded-[var(--ceriga-radius)] border border-[#252528] bg-[#111113] p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Sample review from the brand</h2>
          <p className="text-[11px] text-white/40">{approved ? 'The brand approved the sample. Production can start.' : 'Fix each change on the next sample, then tick it off. The brand sees your progress.'}</p>
        </div>
        {sent.length > 0 && <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] tabular-nums text-white/60">{done} of {sent.length} fixed</span>}
      </div>
      {REVIEW_AREAS.map((area) => {
        const list = sent.filter((i) => i.area === area.id);
        if (!list.length) return null;
        return (
          <div key={area.id} className="mt-4">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-white/35">{areaLabel(area.id)} · tech pack: {area.section}</p>
            <ul className="space-y-2">{list.map((i) => <Row key={i.id} issue={i} n={(review?.issues ?? []).indexOf(i) + 1} photo={review?.photos.find((p) => p.id === i.photoId)?.src} onPatch={(p) => patch(i.id, p)} />)}</ul>
          </div>
        );
      })}
    </section>
  );
}

function Row({ issue: i, n, photo, onPatch }: { issue: SampleIssue; n: number; photo?: string; onPatch: (p: Partial<SampleIssue>) => void }) {
  const [note, setNote] = useState(i.factoryNote ?? '');
  const measure = measureText(i);
  return (
    <li className="flex gap-3 rounded-xl border border-[#252528] bg-[#0c0c0d] p-3">
      {photo && (
        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white/5">
          <img src={photo} alt="" className="h-full w-full object-cover" />
          <span className="absolute grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[8px] font-bold text-black shadow" style={{ left: `${i.x * 100}%`, top: `${i.y * 100}%` }}>{n}</span>
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] leading-snug ${i.fixed ? 'text-white/40 line-through' : 'text-white'}`}>{i.text || 'See photo'}</p>
        {measure && <p className="mt-0.5 text-[11px] tabular-nums text-white/50">{measure}</p>}
        <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== (i.factoryNote ?? '') && onPatch({ factoryNote: note.trim() || undefined })}
          placeholder="Reply to the brand (optional)" aria-label={`Reply about change ${n}`}
          className="mt-2 h-8 w-full rounded-lg border border-[#252528] bg-transparent px-2.5 text-[12px] text-white placeholder:text-white/25 focus:border-white/30 focus:outline-none" />
      </div>
      <button type="button" onClick={() => { onPatch({ fixed: !i.fixed }); if (!i.fixed) toast.success(`Change ${n} marked fixed`); }}
        aria-pressed={!!i.fixed} aria-label={i.fixed ? `Mark change ${n} open` : `Mark change ${n} fixed`}
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-colors ${i.fixed ? 'border-[#2f6b4a] bg-[#1e5b3e] text-white' : 'border-[#3A3A40] text-white/40 hover:text-white'}`}>
        <Check size={14} strokeWidth={2.6} />
      </button>
    </li>
  );
}
