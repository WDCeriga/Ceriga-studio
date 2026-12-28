import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Camera, Check, ImagePlus, Loader2, Send, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { MenuSelect } from '../MenuSelect';
import {
  MEASURE_POINTS, REVIEW_AREAS, areaLabel, measureText, useSampleReview,
  type ReviewArea, type SampleIssue, type SampleReview as Review,
} from '../../lib/sampleReview';
import { shrinkPhoto } from '../../lib/privatePhotos';
import '../../../styles/sample-review.css';

const uid = () => crypto.randomUUID();

/**
 * Sample review on the order page: add photos of the sample, click the photo to pin a problem,
 * tie it to a part of the tech pack, then send the list to the factory or approve the sample.
 */
export function SampleReview({ orderId, sample }: { orderId: string; /** Whether this order is a sample; feedback already given stays visible on any order. */ sample: boolean }) {
  const { review, ready, change, send: sendReview, upload, discard } = useSampleReview(orderId);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const photos = review?.photos ?? [];
  const issues = review?.issues ?? [];
  const rounds = review?.rounds ?? [];
  const current = photos.find((p) => p.id === photoId) ?? photos[0];
  const drafts = issues.filter((i) => i.round == null);
  const sent = issues.filter((i) => i.round != null);
  const approved = rounds.some((r) => r.approved);
  const lastRound = rounds[rounds.length - 1];
  const fixedCount = sent.filter((i) => i.fixed).length;
  const number = (i: SampleIssue) => issues.indexOf(i) + 1;

  useEffect(() => { if (!photoId && photos[0]) setPhotoId(photos[0].id); }, [photoId, photos]);

  const save = (fn: (r: Review) => Review) => change(fn).catch((error) => { toast.error(error instanceof Error ? error.message : 'Your feedback couldn’t be saved. Try again.'); });

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const added = await Promise.all([...files].filter((f) => f.type.startsWith('image/')).slice(0, 12).map(async (f) => upload(await shrinkPhoto(f), f.name)));
      if (!added.length) { toast.error('Choose photos (JPG, PNG or HEIC exported as JPG).'); return; }
      await save((r) => ({ ...r, photos: [...r.photos, ...added] }));
      setPhotoId(added[0]!.id);
    } catch (error) { toast.error(error instanceof Error && /upload/.test(error.message) ? error.message : 'Those photos couldn’t be read. Try JPG or PNG.'); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const pin = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!current || approved) return;
    const box = e.currentTarget.getBoundingClientRect();
    const issue: SampleIssue = { id: uid(), photoId: current.id, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height, area: 'fit', text: '', createdAt: new Date().toISOString() };
    void save((r) => ({ ...r, issues: [...r.issues, issue] }));
    setEditing(issue.id);
  };

  const patch = (id: string, p: Partial<SampleIssue>) => void save((r) => ({ ...r, issues: r.issues.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
  const drop = (id: string) => { void save((r) => ({ ...r, issues: r.issues.filter((i) => i.id !== id) })); if (editing === id) setEditing(null); };
  const removePhoto = (id: string) => {
    void save((r) => ({ ...r, photos: r.photos.filter((p) => p.id !== id), issues: r.issues.filter((i) => i.photoId !== id || i.round != null) }));
    const gone = photos.find((p) => p.id === id);
    if (gone) discard(gone);
    if (photoId === id) setPhotoId(null);
  };

  const [sending, setSending] = useState(false);
  const deliver = async (approve: boolean, done: string) => {
    if (sending) return;
    setSending(true);
    try { await sendReview(approve); setEditing(null); toast.success(done); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'That couldn’t be sent. Try again.'); }
    finally { setSending(false); }
  };
  const send = () => {
    const empty = drafts.filter((i) => !i.text.trim() && !measureText(i));
    if (empty.length) { setEditing(empty[0]!.id); toast.error('Describe every pin before sending, or delete the empty ones.'); return; }
    void deliver(false, `${drafts.length} ${drafts.length === 1 ? 'change' : 'changes'} sent to the factory`);
  };
  const approve = () => void deliver(true, 'Sample approved. We’ve told the factory.');

  if (!ready || (!sample && !review?.photos.length)) return null;

  const status = approved ? 'Approved' : lastRound ? `Round ${lastRound.n} sent · ${fixedCount} of ${sent.length} fixed` : photos.length ? 'Draft' : null;

  return (
    <section className="od-block sr" aria-labelledby="sr-h">
      <div className="od-block-head"><h2 id="sr-h">Sample review</h2>{status && <small className="sr-status" data-ok={approved || undefined}>{status}</small>}</div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />

      {!photos.length ? (
        <button type="button" className="sr-empty" onClick={() => fileRef.current?.click()} disabled={busy}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addPhotos(e.dataTransfer.files); }}>
          <span className="sr-empty-ic">{busy ? <Loader2 size={18} className="sr-spin" /> : <Camera size={18} />}</span>
          <b>Sample arrived? Add photos of it</b>
          <span>Then click on a photo to pin anything that’s off, like a sleeve 2 cm long or a logo off-centre. Each pin goes to the factory as a checklist item.</span>
        </button>
      ) : (
        <div className="sr-body">
          <div className="sr-viewer">
            <div className="sr-photo" data-locked={approved || undefined} onClick={pin} role="presentation">
              {current && <img src={current.src} alt={`Sample photo ${photos.indexOf(current) + 1}`} draggable={false} />}
              {issues.filter((i) => i.photoId === current?.id).map((i) => (
                <button key={i.id} type="button" className="sr-pin" data-state={i.fixed ? 'fixed' : i.round != null ? 'sent' : 'draft'} data-on={hover === i.id || editing === i.id || undefined}
                  style={{ left: `${i.x * 100}%`, top: `${i.y * 100}%` }} aria-label={`Issue ${number(i)}`}
                  onClick={(e) => { e.stopPropagation(); setEditing(i.round == null ? i.id : null); setHover(i.id); }}>{i.fixed ? <Check size={11} strokeWidth={3} /> : number(i)}</button>
              ))}
              {!approved && <span className="sr-tip">Click to pin an issue</span>}
            </div>
            <div className="sr-thumbs">
              {photos.map((p) => {
                const n = issues.filter((i) => i.photoId === p.id).length;
                return (
                  <span key={p.id} className="sr-thumb-wrap">
                    <button type="button" className="sr-thumb" aria-pressed={p.id === current?.id} onClick={() => setPhotoId(p.id)} aria-label={`Show photo ${photos.indexOf(p) + 1}`}>
                      <img src={p.src} alt="" />{n > 0 && <em>{n}</em>}
                    </button>
                    {!approved && !sent.some((i) => i.photoId === p.id) && <button type="button" className="sr-thumb-x" aria-label="Remove photo" onClick={() => removePhoto(p.id)}><X size={11} /></button>}
                  </span>
                );
              })}
              {!approved && <button type="button" className="sr-add" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Add photos">{busy ? <Loader2 size={15} className="sr-spin" /> : <ImagePlus size={15} />}</button>}
            </div>
          </div>

          <div className="sr-list">
            {issues.length === 0 && <p className="sr-muted">{approved ? 'Approved with no changes.' : 'No issues pinned. Click the photo to add one, or approve the sample if everything is right.'}</p>}
            {drafts.length > 0 && <span className="sr-group">To send</span>}
            {drafts.map((i) => <IssueRow key={i.id} issue={i} n={number(i)} editing={editing === i.id} onEdit={() => setEditing(i.id)} onDone={() => setEditing(null)} onPatch={(p) => patch(i.id, p)} onDelete={() => drop(i.id)} onHover={setHover} onShow={() => setPhotoId(i.photoId)} />)}
            {sent.length > 0 && <span className="sr-group">Sent to factory</span>}
            {sent.map((i) => <IssueRow key={i.id} issue={i} n={number(i)} editing={false} onHover={setHover} onShow={() => setPhotoId(i.photoId)} />)}

            {!approved && (
              <div className="sr-actions">
                {drafts.length > 0
                  ? <button type="button" className="cx-btn cx-btn-dark" onClick={send} disabled={sending}><Send size={13} /> Send {drafts.length} {drafts.length === 1 ? 'change' : 'changes'} to factory</button>
                  : <button type="button" className="cx-btn cx-btn-dark" onClick={approve} disabled={sending || sent.some((i) => !i.fixed)}><Check size={13} /> Approve sample</button>}
                {drafts.length === 0 && sent.some((i) => !i.fixed) && <span className="sr-muted">You can approve once the factory has fixed every change.</span>}
              </div>
            )}
            {lastRound && <p className="sr-muted sr-when">{approved ? 'Approved' : `Round ${lastRound.n} sent`} {new Date(lastRound.sentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</p>}
          </div>
        </div>
      )}
    </section>
  );
}

function IssueRow({ issue: i, n, editing, onEdit, onDone, onPatch, onDelete, onHover, onShow }: {
  issue: SampleIssue; n: number; editing: boolean; onEdit?: () => void; onDone?: () => void; onPatch?: (p: Partial<SampleIssue>) => void; onDelete?: () => void; onHover: (id: string | null) => void; onShow: () => void;
}) {
  const [text, setText] = useState(i.text);
  useEffect(() => setText(i.text), [i.text]);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (editing) textRef.current?.focus(); }, [editing]);
  const measure = measureText(i);
  const state = i.fixed ? 'fixed' : i.round != null ? 'sent' : 'draft';
  const num = (v: string) => { const x = Number(v.replace(',', '.')); return v.trim() === '' || !Number.isFinite(x) ? undefined : x; };

  if (!editing) {
    return (
      <div className="sr-issue" data-state={state} onMouseEnter={() => { onHover(i.id); onShow(); }} onMouseLeave={() => onHover(null)}>
        <span className="sr-num">{i.fixed ? <Check size={11} strokeWidth={3} /> : n}</span>
        <button type="button" className="sr-issue-main" onClick={onEdit} disabled={!onEdit}>
          <small>{areaLabel(i.area)}</small>
          <span>{i.text || <em>No description yet</em>}</span>
          {measure && <span className="sr-measure">{measure}</span>}
          {i.factoryNote && <span className="sr-reply">Factory: {i.factoryNote}</span>}
        </button>
        {state === 'fixed' ? <span className="sr-tag" data-ok>Fixed</span> : state === 'sent' ? <span className="sr-tag">Open</span>
          : <button type="button" className="sr-icon" aria-label={`Delete issue ${n}`} onClick={onDelete}><Trash2 size={13} /></button>}
      </div>
    );
  }
  return (
    <div className="sr-issue sr-edit" data-state={state} onMouseEnter={() => onHover(i.id)} onMouseLeave={() => onHover(null)}>
      <span className="sr-num">{n}</span>
      <div className="sr-form">
        <MenuSelect label="Part of the tech pack" className="sr-area" value={i.area} onChange={(v) => onPatch?.({ area: v as ReviewArea })} options={REVIEW_AREAS.map((a) => ({ value: a.id, label: a.label }))} />
        <textarea ref={textRef} className="sr-text" rows={2} placeholder={i.area === 'fit' ? 'e.g. Sleeves are 2 cm too long' : 'What’s wrong, and what it should be'} value={text}
          onChange={(e) => setText(e.target.value)} onBlur={() => text !== i.text && onPatch?.({ text: text.trim() })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onPatch?.({ text: text.trim() }); onDone?.(); } }} />
        {i.area === 'fit' && (
          <div className="sr-measures">
            <MenuSelect label="Point of measure" className="sr-area" value={i.point ?? ''} onChange={(v) => onPatch?.({ point: v || undefined })}
              options={[{ value: '', label: 'Point of measure' }, ...MEASURE_POINTS.map((p) => ({ value: p, label: p }))]} />
            <label className="sr-cm"><input inputMode="decimal" placeholder="Spec" defaultValue={i.specCm ?? ''} onBlur={(e) => onPatch?.({ specCm: num(e.target.value) })} aria-label="Tech pack measurement in cm" /><span>cm</span></label>
            <label className="sr-cm"><input inputMode="decimal" placeholder="Sample" defaultValue={i.measuredCm ?? ''} onBlur={(e) => onPatch?.({ measuredCm: num(e.target.value) })} aria-label="Sample measurement in cm" /><span>cm</span></label>
          </div>
        )}
        <div className="sr-form-foot">
          <button type="button" className="sr-linkbtn" onClick={onDelete}>Delete</button>
          <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPatch?.({ text: text.trim() }); onDone?.(); }}>Done</button>
        </div>
      </div>
    </div>
  );
}
