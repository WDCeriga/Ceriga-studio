import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { patternDefinition } from '../../../lib/patternCatalog';

/** One preview draws at a time, with a painted frame between each, so the page stays responsive. */
const waiting: (() => void)[] = [];
let drawing = false;
function next() {
  if (drawing) return;
  const start = waiting.shift();
  if (!start) return;
  drawing = true;
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(start, { timeout: 120 });
  else window.setTimeout(start, 16);
}
function finished() { drawing = false; next(); }

/** Gallery tiles are tiny, so fine cloths show a closer view. What gets placed keeps its true size. */
type PreviewElement = { type?: string; content?: string; patternReferenceSize?: number };
function closeUp(children: ReactNode) {
  if (!isValidElement<{ element?: PreviewElement }>(children)) return children;
  const element = children.props.element, zoom = element?.type === 'pattern' ? patternDefinition(element.content ?? '')?.previewScale : undefined;
  return zoom && element?.patternReferenceSize ? cloneElement(children as ReactElement<{ element: PreviewElement }>, { element: { ...element, patternReferenceSize: element.patternReferenceSize * zoom } }) : children;
}

export function LazyPatternPreview({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null), holding = useRef(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = host.current;
    if (visible || !node) return;
    let queued = false, cancelled = false;
    const start = () => { if (cancelled) { finished(); return; } holding.current = true; setVisible(true); };
    const observer = new IntersectionObserver(entries => {
      if (queued || !entries.some(entry => entry.isIntersecting)) return;
      queued = true; observer.disconnect(); waiting.push(start); next();
    }, { rootMargin: '240px 0px' });
    observer.observe(node);
    return () => {
      cancelled = true; observer.disconnect();
      const index = waiting.indexOf(start);
      if (index >= 0) waiting.splice(index, 1);
    };
  }, [visible]);
  useEffect(() => {
    if (!visible || !holding.current) return;
    const frame = requestAnimationFrame(() => { holding.current = false; finished(); });
    return () => { cancelAnimationFrame(frame); if (holding.current) { holding.current = false; finished(); } };
  }, [visible]);
  return <div ref={host} className="h-full w-full">{visible && closeUp(children)}</div>;
}
