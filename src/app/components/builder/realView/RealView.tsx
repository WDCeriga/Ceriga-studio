import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { BuilderAssistantHost } from '../../assistant/builderAdapter';
import { snapshotDesign } from '../../assistant/designSnapshot';
import { renderRealGarment } from '../../assistant/transport';
import { buildRealViewBrief, findRealView, keepRealView, lastRealView, realViewKey } from '../../../lib/realView';
import './real-view.css';

type Phase = { kind: 'idle' } | { kind: 'working'; started: number } | { kind: 'ready'; url: string; stale: boolean } | { kind: 'error'; message: string };

/**
 * Real view over the Builder canvas. On: shows the AI photo of the real garment for the current design; if the
 * design changed since the last photo, that photo stays up marked "Design changed" until the user asks to update.
 * Off: the layer is gone and the mockup is untouched underneath (it is never replaced or edited).
 */
export function RealView({ hostRef, project, view, design, zoom = 1, pan = { x: 0, y: 0 }, onPan, onClose }: {
  hostRef: MutableRefObject<BuilderAssistantHost | null>; project: string; view: 'front' | 'back'; design: unknown;
  /** The canvas zoom (1 = 100%) and pan, so the photo zooms with the scroll wheel, − / + and Fit like the mockup. */
  zoom?: number; pan?: { x: number; y: number }; onPan?: (next: { x: number; y: number }) => void; onClose: () => void;
}) {
  const drag = useRef<{ id: number; x: number; y: number; pan: { x: number; y: number } } | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [fingerprint, setFingerprint] = useState<{ view: 'front' | 'back'; key: string } | null>(null);
  // Only trust a fingerprint made for the side on screen (just after a switch the old side's is still here).
  const key = fingerprint?.view === view ? fingerprint.key : null;
  const shown = useRef<string | null>(null);
  /** Which side the photo on screen belongs to: a front photo is never shown (or marked stale) on the back. */
  const shownView = useRef<'front' | 'back' | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Work out the current fingerprint whenever the design or side changes (cheap: text + a hash).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let live = true;
    const brief = buildRealViewBrief(host, view);
    void realViewKey(host, view, brief).then((next) => { if (live) setFingerprint({ view, key: next }); });
    return () => { live = false; };
  }, [design, view, hostRef]);

  const make = async () => {
    const host = hostRef.current;
    if (!host) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ kind: 'working', started: Date.now() });
    try {
      const brief = buildRealViewBrief(host, view);
      const fingerprint = await realViewKey(host, view, brief);
      const reference = await snapshotDesign({ backgroundColor: '#FFFFFF' });
      const { image } = await renderRealGarment({ reference, brief, view }, controller.signal);
      await keepRealView(project, view, fingerprint, image);
      shown.current = fingerprint; shownView.current = view;
      setPhase({ kind: 'ready', url: image, stale: false });
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase({ kind: 'error', message: error instanceof Error ? error.message : 'The real view could not be made. Please retry.' });
    }
  };

  // Show the right photo for this fingerprint: an exact match, else the last one marked as out of date, else make one.
  useEffect(() => {
    if (!key) return;
    let live = true;
    // Errors wait for Retry (never loop); a finished photo re-checks, in case the side changed while it was made.
    if (phase.kind === 'working' || phase.kind === 'error') return;
    void (async () => {
      const exact = await findRealView(key);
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
  }, [key, view, phase.kind]);

  useEffect(() => () => abort.current?.abort(), []);

  const [, tick] = useState(0);
  useEffect(() => { if (phase.kind !== 'working') return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [phase.kind]);

  return (
    <div className="rv" data-phase={phase.kind} aria-live="polite">
      {phase.kind === 'ready' && (
        <div className="rv-stage" data-dragging={drag.current ? 'true' : undefined}
          onPointerDown={(e) => { if (e.button !== 0 || !onPan) return; drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, pan }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = drag.current; if (!d || d.id !== e.pointerId) return; onPan?.({ x: d.pan.x + e.clientX - d.x, y: d.pan.y + e.clientY - d.y }); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onDoubleClick={() => onPan?.({ x: 0, y: 0 })}>
          <img className="rv-photo" src={phase.url} alt={`Real view of the ${view} of the garment`} draggable={false}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />
        </div>
      )}
      <div className="rv-bar">
        <span className="rv-badge"><i aria-hidden="true" />Real view</span>
        {phase.kind === 'working' && <span className="rv-status">Making the photo… {Math.round((Date.now() - phase.started) / 1000)}s<small>usually 30–60 s</small></span>}
        {phase.kind === 'ready' && phase.stale && <><span className="rv-status rv-stale">Design changed since this photo</span><button type="button" className="rv-btn rv-btn-dark" onClick={() => void make()}><RefreshCw size={13} aria-hidden="true" />Update</button></>}
        {phase.kind === 'ready' && !phase.stale && <button type="button" className="rv-btn" onClick={() => void make()}><RefreshCw size={13} aria-hidden="true" />New photo</button>}
        {phase.kind === 'error' && <><span className="rv-status rv-error">{phase.message}</span><button type="button" className="rv-btn rv-btn-dark" onClick={() => void make()}>Retry</button></>}
        <button type="button" className="rv-btn rv-icon" aria-label="Turn off Real view" onClick={() => { abort.current?.abort(); onClose(); }}><X size={14} aria-hidden="true" /></button>
      </div>
      {phase.kind === 'working' && <div className="rv-scan" aria-hidden="true" />}
      <p className="rv-note">AI photo for preview · scroll to zoom, drag to move. Your mockup and tech pack are what get made.</p>
    </div>
  );
}
