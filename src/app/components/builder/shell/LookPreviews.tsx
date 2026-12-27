import { useDeferredValue, useEffect, useRef, useState } from 'react';
import type { DesignElement } from '../PrintStudioEditor';
import { ArtworkThumbnail } from '../printsStudio/ArtworkThumbnail';
import { shownInCapture } from '../../../lib/captureStyles';
import { captureCanvas } from '../../../lib/captureCanvas';
import { fontEmbedding } from '../../../lib/fontEmbedding';

/** Where it sits and which treatment it wears do not change the picture the treatments start from. */
const IGNORED = new Set<string>(['x', 'y', 'vectorEffects', 'locked', 'hidden', 'layerName']);
const sameLook = (a: DesignElement, b: DesignElement) => a === b || a.id === b.id && [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key => IGNORED.has(key) || a[key as keyof DesignElement] === b[key as keyof DesignElement]);
/** The last few pictures, so opening the section again costs nothing. */
const pictures: { element: DesignElement; url: string }[] = [];
const remembered = (element: DesignElement) => pictures.find(item => sameLook(item.element, element))?.url;
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const UNREADY = '[data-image-filter-pending="true"], [data-text-effects-pending="true"], [data-svg-font-pending="true"], [data-drawing-ready="false"]';

/**
 * Every treatment is only a colour filter, so the artwork is drawn once, kept as one small picture, and each tile filters that.
 * Drawing the real layers in every tile made detailed artwork cost eleven times itself.
 */
export function useLookPicture(given: DesignElement) {
  // The canvas is drawn first; the picture catches up once the artwork has been still for a moment.
  const deferred = useDeferredValue(given), last = useRef(deferred), source = useRef<HTMLDivElement>(null);
  if (!sameLook(last.current, deferred)) last.current = deferred;
  const element = last.current, [made, setMade] = useState<{ element: DesignElement; url?: string } | null>(null);
  const [due, setDue] = useState<DesignElement | null>(null), url = remembered(element), failed = made?.element === element && !made.url;
  useEffect(() => {
    if (remembered(element)) return;
    const timer = setTimeout(() => setDue(element), made ? 350 : 0);
    return () => clearTimeout(timer);
  }, [element]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawing = !url && !failed && due === element;
  useEffect(() => {
    if (!drawing) return;
    let stopped = false;
    void (async () => {
      try {
        const until = performance.now() + 12000;
        await pause(60);
        while (!stopped && (!source.current?.querySelector('[data-group-source]') || source.current.querySelector(UNREADY)) && performance.now() < until) await pause(40);
        const node = source.current?.querySelector<HTMLElement>('[data-artwork-thumbnail]');
        if (stopped || !node) return;
        const width = node.offsetWidth, height = node.offsetHeight, text = node.querySelector('[data-text-body]');
        const canvas = await captureCanvas(node, { width, height, pixelRatio: 2, filter: shownInCapture as (node: HTMLElement) => boolean, ...(text ? { fontEmbedCSS: await fontEmbedding(node) } : { skipFonts: true }), style: { position: 'relative', inset: 'auto', margin: '0', width: `${width}px`, height: `${height}px` } });
        if (stopped) return;
        const picture = canvas.toDataURL('image/png');
        pictures.unshift({ element, url: picture }); pictures.length = Math.min(pictures.length, 12);
        setMade({ element, url: picture });
      } catch { if (!stopped) setMade({ element }); }
    })();
    return () => { stopped = true; };
  }, [drawing, element]);
  return { url: url ?? (failed ? undefined : made?.url), element, drawing: drawing || failed, source };
}

/** The live artwork, drawn in one tile only while its picture is being taken. */
export function LookSource({ look }: { look: ReturnType<typeof useLookPicture> }) {
  return <div ref={look.source} className="vector-look-source"><ArtworkThumbnail element={{ ...look.element, vectorEffects: undefined }} /></div>;
}
