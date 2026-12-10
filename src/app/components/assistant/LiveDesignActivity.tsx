import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2 } from 'lucide-react';
import { TOOL_BY_NAME } from '../../../../shared/assistant/tools';
import type { ActionItem } from './useAssistant';

/** Feedback stays outside the garment and is never part of exported artwork. */
export function LiveDesignActivity({ busy, phase, actions, waiting }: { busy: boolean; phase: string; actions: ActionItem[]; waiting: boolean }) {
  const [position, setPosition] = useState<{ left: number; top: number; width: number } | null>(null);
  useEffect(() => {
    if (!busy) { setPosition(null); return; }
    const update = () => {
      const canvas = [...document.querySelectorAll('.new-canvas-area, .new-builder-canvas, [data-ai-canvas-host]')]
        .map(el => el.getBoundingClientRect()).find(r => r.width > 240 && r.height > 200);
      const next = canvas ? { left: canvas.left + 76, top: Math.max(58, Math.min(68, canvas.top + 12)), width: Math.min(300, canvas.width - 100) } : null;
      setPosition(old => old?.left === next?.left && old?.top === next?.top && old?.width === next?.width ? old : next);
    };
    update();
    const timer = window.setInterval(update, 350);
    return () => window.clearInterval(timer);
  }, [busy]);
  if (!busy || !position) return null;
  const completed = actions.filter(a => a.status === 'done' && TOOL_BY_NAME.get(a.tool ?? '')?.risk !== 'read');
  const latest = completed.at(-1);
  const current = [...actions].reverse().find(a => a.status === 'running' || a.status === 'waiting');
  return createPortal(<div className="cai-canvas-activity" style={position} role="status" aria-live="polite" aria-atomic="true">
    <div className="cai-canvas-activity-title"><span className="cai-activity-dot" />Ceriga AI <small>{waiting ? 'Waiting for you' : 'Working on your design'}</small></div>
    <div className="cai-canvas-activity-step"><Loader2 size={14} className={waiting ? '' : 'cai-spin'} aria-hidden="true" /><span>{waiting ? 'Review the requested change in chat' : current?.label || phase || 'Planning the next changes'}</span></div>
    {latest && <div className="cai-canvas-activity-done" key={latest.id}><Check size={13} aria-hidden="true" /><span>{(latest.detail || latest.label).replace(/\bnative\s+/gi, '')}</span><small>{completed.length} applied</small></div>}
  </div>, document.body);
}
