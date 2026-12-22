import {canvasPaint} from '../../../lib/studioPaint';
import {useContext} from 'react';
import {ArtworkResolutionContext,ArtworkThumbnailContext,ArtworkExportContext} from './ArtworkResolutionContext';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { activeLooks, type ImageFilterSettings } from '../../../lib/imageFilters';
import { gradeIsActive, type ImageGrade } from '../artwork-engine/image/grade';
import { cachedLooks, filteredImagePixels, paintFilteredImage } from '../../../lib/imageFilterRendering';
import { friendlyError } from '../../../lib/friendlyError';

type Rendered = Awaited<ReturnType<typeof filteredImagePixels>>;

export function FilteredImage({ source, settings, grade, alt, className, style, tint, thumbnail:explicitThumbnail = false }: {
  source: string; settings?: ImageFilterSettings; grade?: ImageGrade; alt: string; className?: string; style?: CSSProperties; thumbnail?: boolean; tint?:string;
}) {
  const exporting=useContext(ArtworkExportContext);
  const inheritedThumbnail=useContext(ArtworkThumbnailContext);
  const thumbnail=explicitThumbnail||inheritedThumbnail;
  const running=useRef<Promise<unknown>|null>(null);
  const graded = gradeIsActive(grade), active = Boolean(tint) || graded || activeLooks(settings).length > 0, stacked = Boolean(settings?.layers?.length);
  const displayScale=useContext(ArtworkResolutionContext),host=useRef<HTMLSpanElement>(null),[detail,setDetail]=useState(exporting?8192:256);
  useLayoutEffect(()=>{if(exporting){setDetail(8192);return;}if(thumbnail||!active)return;let timer=0;
    const update=()=>{clearTimeout(timer);timer=window.setTimeout(()=>{const edge=Math.max(host.current?.offsetWidth??0,host.current?.offsetHeight??0)*displayScale*(window.devicePixelRatio||1)*1.25;setDetail(Math.min(8192,Math.max(256,Math.ceil(edge/256)*256)))},80)};
    update();const observer=new ResizeObserver(update);if(host.current)observer.observe(host.current);return()=>{clearTimeout(timer);observer.disconnect()};
  },[displayScale,thumbnail,active,exporting]);
  const effect = JSON.stringify(cachedLooks({ id: 'none', ...settings })), gradeKey = graded ? JSON.stringify(grade) : '';
  const key = `${source}:${effect}:${gradeKey}:${thumbnail}:${detail}`;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<{ key: string; source: string; pixels?: Rendered; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const ready = result?.key === key && !!result.pixels;
  const error = result?.key === key ? result.error : undefined;
  const displayed = result?.source === source && !!result.pixels && !error;
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    // Slider drags change the grade every frame: wait for a pause so the worker only renders the latest value.
    const timer = window.setTimeout(() => {
      // Never enqueue every intermediate slider/resize value behind a busy filter worker.
      // A stale task waits for the current render, then exits before allocating pixels.
      const previous=running.current;
      const task=(async()=>{
        if(previous)await previous.catch(()=>{});
        if(cancelled)return;
        try{const pixels=await filteredImagePixels(source, JSON.parse(effect), thumbnail ? 96 : detail, gradeKey ? JSON.parse(gradeKey) : undefined);if(!cancelled)setResult({key,source,pixels});}
        catch(error){if(!cancelled)setResult({key,source,error:friendlyError(error,'This filter isn’t available for this image.')});}
      })();running.current=task;void task.finally(()=>{if(running.current===task)running.current=null;});
    }, gradeKey || stacked ? 45 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, source, effect, gradeKey, stacked, key, thumbnail, attempt,detail]);
  useLayoutEffect(() => {
    if (active && displayed && canvas.current) {
      paintFilteredImage(canvas.current, result!.pixels!, settings?.intensity ?? 100);
      if(tint){const ctx=canvas.current.getContext('2d')!;ctx.globalCompositeOperation='source-in';ctx.fillStyle=canvasPaint(ctx,tint,canvas.current.width,canvas.current.height);ctx.fillRect(0,0,canvas.current.width,canvas.current.height);ctx.globalCompositeOperation='source-over'}
    }
  }, [active, displayed, result, settings?.intensity,tint]);
  if (!active) return <img src={source} alt={alt} className={className} style={style} />;
  return <span ref={host} className={className} style={{ display: 'block', position: 'relative', ...style }} data-image-filter={settings?.id??(graded?'grade':'tint')} data-image-filter-pending={!ready && !error ? 'true' : 'false'} data-image-filter-error={error || undefined}>
    <img src={source} alt={alt} className="h-full w-full object-fill" style={{ opacity: displayed ? 0 : 1, objectFit: thumbnail ? 'contain' : 'fill' }} />
    <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" style={{ opacity: displayed ? 1 : 0, objectFit: thumbnail ? 'contain' : 'fill' }} />
    {error && <span data-editor-chrome role={thumbnail ? undefined : 'alert'} title={error} className="absolute inset-x-0 bottom-0 bg-[#fafafa] p-1 text-[10px] text-red-200">{thumbnail ? 'Unavailable' : <>Filter unavailable. <button type="button" className="underline" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setResult(undefined); setAttempt(value => value + 1); }}>Retry filter</button> or choose Original.</>}</span>}
  </span>;
}
