import { useEffect, useRef, useState, type ComponentProps, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, X } from 'lucide-react';
import type { BuilderAssistantHost } from '../../assistant/builderAdapter';
import { snapshotDesignWithArtwork } from '../../assistant/designSnapshot';
import { renderRealGarment } from '../../assistant/transport';
import { WoolMark } from '../../assistant/WoolMark';
import { buildRealViewBrief, claimRealView, findRealView, forgetRealView, keepRealView, lastRealView, mayShowRealView, projectHasRealView, realViewKey, realViewPrints } from '../../../lib/realView';
import './real-view.css';

/** What happens while a photo is made, roughly timed to the real steps (read design, AI plans the shoot, image model, finish). */
const LOADING_STEPS = [
  { from: 0, label: 'Reading your design', note: 'Fit, fabric, colours, wash and every print' },
  { from: 4, label: 'Planning the shoot', note: 'Working out how each fabric and print really looks' },
  { from: 18, label: 'Photographing the garment', note: 'Making a studio photo that matches your mockup' },
  { from: 50, label: 'Finishing details', note: 'Stitching, texture and print finish' },
];

type Side = 'front' | 'back';
type Phase = { kind: 'idle' } | { kind: 'working'; started: number; previous?: string } | { kind: 'ready'; url: string; stale: boolean } | { kind: 'error'; message: string };

const BOTH: readonly Side[] = ['front', 'back'];

/**
 * Real view over the Builder canvas. On: shows the AI photo of the real garment for the current design; if the
 * design changed since the last photo, that photo stays up marked "Design changed" until the user asks to update.
 * Off: the layer is gone and the mockup is untouched underneath (it is never replaced or edited).
 */
export function RealView({ hostRef, project, view, design, zoom: zoomProp, pan: panProp, onPan: onPanProp, onClose, onTurn, sides = BOTH }: {
  hostRef: MutableRefObject<BuilderAssistantHost | null>; project: string; view: 'front' | 'back'; design: unknown;
  /** The canvas zoom (1 = 100%) and pan, so the photo zooms with the scroll wheel, − / + and Fit like the mockup. */
  zoom?: number; pan?: { x: number; y: number }; onPan?: (next: { x: number; y: number }) => void; onClose: () => void;
  /** Turns the garment on the canvas, so both sides' photos are made together. */
  onTurn?: (view: Side) => void;
  /** The sides this garment has. */
  sides?: readonly Side[];
}) {
  const drag = useRef<{ id: number; x: number; y: number; pan: { x: number; y: number } } | null>(null);
  // Canvases that do not share the Builder zoom (Artwork) get the photo's own wheel zoom and pan.
  const own = zoomProp === undefined;
  const [ownZoom, setOwnZoom] = useState(1), [ownPan, setOwnPan] = useState({ x: 0, y: 0 });
  const zoom = own ? ownZoom : zoomProp, pan = own ? ownPan : panProp ?? { x: 0, y: 0 };
  const onPan = own ? setOwnPan : onPanProp;
  const stage = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = stage.current;
    if (!own || !el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); e.stopPropagation();
      const box = el.getBoundingClientRect(), before = ownZoomRef.current;
      const next = Math.min(4, Math.max(.5, before * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015))));
      const ax = e.clientX - box.left - box.width / 2, ay = e.clientY - box.top - box.height / 2, r = next / before;
      ownZoomRef.current = next;
      setOwnZoom(next); setOwnPan((p) => ({ x: ax - (ax - p.x) * r, y: ay - (ay - p.y) * r }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const ownZoomRef = useRef(1);
  // Each side's photo is its own job, so the back can be made while the front is, and turning the garment shows whichever is on screen.
  const jobs = useRef<Partial<Record<Side, { started: number; controller: AbortController }>>>({});
  const viewRef = useRef(view); viewRef.current = view;
  /** The canvas is turned for a moment to take the other side's picture; nothing here reacts to that. */
  const turning = useRef<Side | null>(null);
  const [phase, putPhase] = useState<Phase>({ kind: 'idle' });
  const setPhase = (next: Phase) => { phaseView.current = turning.current ?? viewRef.current; putPhase(next); };
  const [checked, check] = useState(0);
  const [fingerprint, setFingerprint] = useState<{ view: 'front' | 'back'; key: string } | null>(null);
  /** The side the phase on screen is about. */
  const phaseView = useRef(view);
  // Only trust a fingerprint made for the side on screen (just after a switch the old side's is still here).
  const key = fingerprint?.view === view ? fingerprint.key : null;
  const shown = useRef<string | null>(null);
  /** Which side the photo on screen belongs to: a front photo is never shown (or marked stale) on the back. */
  const shownView = useRef<'front' | 'back' | null>(null);
  // Another project in the same Builder: drop the previous project's photo (a saved draft keeps its own, see adoptRealViews).
  const shownProject = useRef(project);
  if (shownProject.current !== project) {
    // A new design being saved keeps its photo (and one still being made); only a different project starts over.
    const draftSaved = shownProject.current.startsWith('draft-');
    shownProject.current = project;
    if (!draftSaved) { Object.values(jobs.current).forEach((job) => job?.controller.abort()); jobs.current = {}; shown.current = null; shownView.current = null; if (phase.kind !== 'idle') setPhase({ kind: 'idle' }); }
  }

  // Work out the current fingerprint whenever the design or side changes (cheap: text + a hash).
  useEffect(() => {
    const host = hostRef.current;
    if (!host || turning.current) return;
    let live = true;
    const brief = buildRealViewBrief(host, view);
    void realViewKey(host, view, brief).then((next) => { if (live) setFingerprint({ view, key: next }); });
    return () => { live = false; };
  }, [design, view, hostRef, checked]);

  /** The picture and words one side's photo is made from. That side has to be on the canvas. */
  const readSide = async (host: BuilderAssistantHost, side: Side) => {
    const fingerprint = await realViewKey(host, side, buildRealViewBrief(host, side));
    // Sharp mockup plus a close-up of each print, so wording, logos and colours come out exactly.
    const { reference, crops } = await snapshotDesignWithArtwork(realViewPrints(host, side).map((p) => p.id), { backgroundColor: '#FFFFFF' });
    const boxes = Object.fromEntries(crops.map((c) => [c.id, c.box]));
    const brief = buildRealViewBrief(host, side, boxes);
    const labels = new Map(realViewPrints(host, side, boxes).map((p) => [p.id, p.label]));
    return { fingerprint, reference, brief, prints: crops.map((c) => ({ image: c.image, label: labels.get(c.id) ?? 'artwork' })) };
  };
  const photograph = async (side: Side, read: Awaited<ReturnType<typeof readSide>>, controller: AbortController) => {
    const onScreen = () => (turning.current ?? viewRef.current) === side;
    try {
      const { image } = await renderRealGarment({ reference: read.reference, brief: read.brief, view: side, prints: read.prints }, controller.signal);
      await keepRealView(project, side, read.fingerprint, image);
      if (jobs.current[side]?.controller === controller) delete jobs.current[side];
      if (onScreen()) { shown.current = read.fingerprint; shownView.current = side; setPhase({ kind: 'ready', url: image, stale: false }); }
    } catch (error) {
      if (jobs.current[side]?.controller === controller) delete jobs.current[side];
      if (controller.signal.aborted || !onScreen()) return;
      setPhase({ kind: 'error', message: error instanceof Error ? error.message : 'The real view could not be made. Please retry.' });
    }
  };
  const make = async () => {
    const host = hostRef.current;
    if (!host || turning.current) return;
    const side = view, other: Side = side === 'front' ? 'back' : 'front';
    jobs.current[side]?.controller.abort();
    const controller = new AbortController(), started = Date.now();
    jobs.current[side] = { started, controller };
    // While updating, the last photo of this side stays visible (dimmed) under the progress card.
    setPhase({ kind: 'working', started, previous: phase.kind === 'ready' && shownView.current === view ? phase.url : undefined });
    try {
      const read = await readSide(host, side);
      if (controller.signal.aborted) return;
      void photograph(side, read, controller);
    } catch (error) {
      delete jobs.current[side];
      if (!controller.signal.aborted) setPhase({ kind: 'error', message: error instanceof Error ? error.message : 'The real view could not be made. Please retry.' });
      return;
    }
    // Then the other side, without being asked: a quick turn of the garment for its picture, and its photo is made alongside.
    if (!onTurn || !sides.includes(other) || jobs.current[other]) return;
    const second = new AbortController();
    turning.current = side;
    try {
      onTurn(other);
      await new Promise((resolve) => setTimeout(resolve, 900));
      const turned = hostRef.current;
      if (!turned || second.signal.aborted) return;
      const key = await realViewKey(turned, other, buildRealViewBrief(turned, other));
      if (mayShowRealView(project, key) && await findRealView(key)) return;
      const read = await readSide(turned, other);
      jobs.current[other] = { started: Date.now(), controller: second };
      void photograph(other, read, second);
    } catch { /* its photo is made when the garment is turned round */ }
    finally { onTurn(side); setTimeout(() => { turning.current = null; check((n) => n + 1); }, 60); }
  };
  const stopAll = () => { Object.values(jobs.current).forEach((job) => job?.controller.abort()); jobs.current = {}; };

  // Show the right photo for this fingerprint: an exact match, else the last one marked as out of date, else make one.
  useEffect(() => {
    if (!key || turning.current) return;
    let live = true;
    // This side is already being made: show its progress instead of starting again.
    const job = jobs.current[view];
    if (job) { if (phase.kind !== 'working' || phase.started !== job.started) setPhase({ kind: 'working', started: job.started }); return; }
    // The other side was left working or failed: this side starts fresh.
    if ((phase.kind === 'working' || phase.kind === 'error') && phaseView.current !== view) { setPhase({ kind: 'idle' }); return; }
    // Errors wait for Retry (never loop); a finished photo re-checks, in case the side changed while it was made.
    if (phase.kind === 'working' || phase.kind === 'error') return;
    void (async () => {
      const exact = mayShowRealView(project, key) ? await findRealView(key) : null;
      if (exact && !projectHasRealView(project, key)) claimRealView(project, view, key);
      if (!live) return;
      if (exact) { shown.current = key; shownView.current = view; setPhase({ kind: 'ready', url: exact, stale: false }); return; }
      if (phase.kind === 'ready' && shown.current && shownView.current === view) { setPhase({ ...phase, stale: true }); return; }
      const last = await lastRealView(project, view);
      if (!live) return;
      if (last) { shown.current = last.key; shownView.current = view; setPhase({ kind: 'ready', url: last.url, stale: true }); return; }
      // First time on this side (or the other side's photo is up): make this side's photo.
      if (phase.kind === 'idle' || shownView.current !== view) void make();
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, view, phase.kind, checked]);

  useEffect(() => () => Object.values(jobs.current).forEach((job) => job?.controller.abort()), []);

  const [, tick] = useState(0);
  useEffect(() => { if (phase.kind !== 'working') return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [phase.kind]);

  const cancel = () => {
    jobs.current[view]?.controller.abort(); delete jobs.current[view];
    setPhase(phase.kind === 'working' && phase.previous ? { kind: 'ready', url: phase.previous, stale: shown.current !== key } : { kind: 'error', message: 'Stopped. Nothing was made.' });
  };
  const elapsed = phase.kind === 'working' ? (Date.now() - phase.started) / 1000 : 0;
  const stage_ = LOADING_STEPS.reduce((at, step, i) => (elapsed >= step.from ? i : at), 0);
  const current = LOADING_STEPS[stage_], next = LOADING_STEPS[stage_ + 1];
  // Within the current step: eases towards full, never quite arriving until the photo is back.
  const within = next ? Math.min(.92, (elapsed - current.from) / (next.from - current.from)) : Math.min(.92, 1 - Math.exp(-(elapsed - current.from) / 20));

  return (
    <div className="rv" data-phase={phase.kind} data-has-previous={phase.kind === 'working' && phase.previous ? 'true' : undefined} aria-live="polite">
      {phase.kind === 'working' && phase.previous && <img className="rv-photo rv-dim" src={phase.previous} alt="" aria-hidden="true" draggable={false} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />}
      {phase.kind === 'working' && (
        <div className="rv-loading" role="status">
          <div className="rv-card">
            <div className="rv-card-head"><WoolMark size={16} busy /><b key={stage_}>{elapsed > 80 ? 'Almost there' : current.label}</b></div>
            <p>{current.note}</p>
            <div className="rv-steps" aria-hidden="true">
              {LOADING_STEPS.map((step, i) => <span key={step.label} data-state={i < stage_ ? 'done' : i === stage_ ? 'now' : 'next'}><i style={i === stage_ ? { transform: `scaleX(${within})` } : undefined} /></span>)}
            </div>
            <div className="rv-card-foot"><span>{Math.round(elapsed)}s · usually 30–60s</span><button type="button" onClick={cancel}>Cancel</button></div>
          </div>
        </div>
      )}
      {phase.kind === 'ready' && (
        <div ref={stage} className="rv-stage" data-dragging={drag.current ? 'true' : undefined}
          onPointerDown={(e) => { if (e.button !== 0 || !onPan) return; drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, pan }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = drag.current; if (!d || d.id !== e.pointerId) return; onPan?.({ x: d.pan.x + e.clientX - d.x, y: d.pan.y + e.clientY - d.y }); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onDoubleClick={() => { onPan?.({ x: 0, y: 0 }); if (own) { ownZoomRef.current = 1; setOwnZoom(1); } }}>
          <img className="rv-photo" src={phase.url} alt={`Real view of the ${view} of the garment`} draggable={false}
            onError={() => { if (shown.current) forgetRealView(shown.current); shown.current = null; shownView.current = null; setPhase({ kind: 'error', message: 'This photo could not be opened.' }); }}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />
        </div>
      )}
      <div className="rv-bar">
        <span className="rv-badge"><WoolMark size={15} busy={phase.kind === 'working'} />Real view</span>
        {phase.kind === 'working' && <span className="rv-status">{phase.previous ? `Updating the ${view}` : `Making the ${view}`}{jobs.current[view === 'front' ? 'back' : 'front'] ? ' · other side too' : ''}</span>}
        {phase.kind === 'ready' && phase.stale && <><span className="rv-status rv-stale">Design changed since this photo</span><button type="button" className="rv-btn rv-btn-dark" onClick={() => void make()}><RefreshCw size={13} aria-hidden="true" />Update</button></>}
        {phase.kind === 'ready' && jobs.current[view === 'front' ? 'back' : 'front'] && <span className="rv-status">{view === 'front' ? 'Back' : 'Front'} on its way</span>}
        {phase.kind === 'ready' && !phase.stale && <button type="button" className="rv-btn" onClick={() => void make()}><RefreshCw size={13} aria-hidden="true" />New photo</button>}
        {phase.kind === 'error' && <><span className="rv-status rv-error">{phase.message}</span><button type="button" className="rv-btn rv-btn-dark" onClick={() => void make()}>Retry</button></>}
        <button type="button" className="rv-btn rv-icon" aria-label="Turn off Real view" onClick={() => { stopAll(); onClose(); }}><X size={14} aria-hidden="true" /></button>
      </div>
      <p className="rv-note">AI photo for preview · scroll to zoom, drag to move. Your mockup and tech pack are what get made.</p>
    </div>
  );
}

/** Real view on the Artwork canvas, which is its own component: the layer is placed inside it. */
export function ArtworkRealView(props: ComponentProps<typeof RealView>) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => setTarget(document.querySelector<HTMLElement>('.print-design-canvas'));
    find();
    const observer = new MutationObserver(find);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return target ? createPortal(<RealView {...props} />, target) : null;
}
