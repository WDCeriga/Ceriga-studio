import {STUDIO_MAIN_COLORS} from '../../data/studioColorPresets';
import './shell/studio-colour-picker.css';
import { useEffect, useId, useRef, useState, type ReactNode, type PointerEventHandler } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { normalizeHex6 } from '../../lib/colorUtils';
import { Pipette, Plus, Trash2, ArrowLeftRight } from 'lucide-react';
import { parsePaint, paintCss, serializePaint, solidPaint, type GradientPaint } from '../../lib/studioPaint';
import { sampleCanvasColor } from '../../lib/canvasEyedropper';
import { toast } from 'sonner';
import { BrandColourRow, RecentColourRow } from '../brand/ColourPicker';
import { noteColour } from '../../lib/recentColours';
import { friendlyError } from '../../lib/friendlyError';

function clamp255(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function PaintInput({ value, onChange, className, onPointerDown, allowGradients = false, colourLibrary=true,onReference,ariaLabel = 'Open colour picker' }: {
  value: string; onChange: (event: { target: { value: string } }) => void; className?: string; onPointerDown?: PointerEventHandler<HTMLButtonElement>; allowGradients?: boolean;colourLibrary?:boolean;onReference?:(reference:string,hex?:string)=>void;ariaLabel?:string;
}) {
  return <AdvancedColorPopover colourLibrary={colourLibrary} onReference={onReference} value={value} allowGradients={allowGradients} onChange={color => onChange({ target: { value: color } })}>
    <button type="button" aria-label={ariaLabel} className={`studio-paint-trigger ${className??''}`} onPointerDown={onPointerDown} style={{ background: allowGradients ? paintCss(value) : solidPaint(value) }} />
  </AdvancedColorPopover>;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = normalizeHex6(hex).slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((x) => clamp255(x).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const v = max;
  const s = max <= 1e-9 ? 0 : d / max;
  let h = 0;
  if (d > 1e-9) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return { h: ((h % 360) + 360) % 360, s, v };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) {
    r1 = c;
    g1 = x;
  } else if (hh < 120) {
    r1 = x;
    g1 = c;
  } else if (hh < 180) {
    g1 = c;
    b1 = x;
  } else if (hh < 240) {
    g1 = x;
    b1 = c;
  } else if (hh < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return {
    r: clamp255((r1 + m) * 255),
    g: clamp255((g1 + m) * 255),
    b: clamp255((b1 + m) * 255),
  };
}

/**
 * Full HSV colour popover. Pass a custom trigger (e.g. large swatch + palette icon) as `children`.
 */
export function AdvancedColorPopover({
  value,
  onChange,
  children,
  contentClassName,
  allowGradients = false,colourLibrary=true,onReference,onOpenChange,
}: {
  value: string;
  onChange: (hex: string) => void;
  children: ReactNode;
  onOpenChange?:(open:boolean)=>void;
  allowGradients?: boolean;colourLibrary?:boolean;onReference?:(reference:string,hex?:string)=>void;
  /** Optional class for the popover panel (e.g. width). */
  contentClassName?: string;
}) {
  const [stopIndex, setStopIndex] = useState(0);
  const [phone,setPhone]=useState(()=>window.innerWidth<768);
  useEffect(()=>{const media=window.matchMedia('(max-width:767px)');const update=()=>setPhone(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update)},[]);
  const paint = allowGradients ? parsePaint(value) : null;
  const activeIndex = Math.min(stopIndex, (paint?.stops.length ?? 1) - 1);
  const hex = normalizeHex6(paint?.stops[activeIndex].color ?? solidPaint(value));
  const [hexDraft,setHexDraft]=useState(hex);
  useEffect(()=>setHexDraft(hex),[hex]);
  const picker = useRef<AbortController | null>(null);
  useEffect(() => () => picker.current?.abort(), []);
  const commitColor = (color: string) => {
    noteColour(color, 'close');
    onChange(paint ? serializePaint({ ...paint, stops: paint.stops.map((stop, index) => index === activeIndex ? { ...stop, color } : stop) }) : color);
  };
  const commitHex=()=>{const raw=hexDraft.trim().replace(/^#/,'');if(/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw)){const next='#'+(raw.length===3?[...raw].map(c=>c+c).join(''):raw).toUpperCase();commitColor(next);setHexDraft(next)}else setHexDraft(hex)};
  const patchPaint = (patch: Partial<GradientPaint>) => { if (paint) onChange(serializePaint({ ...paint, ...patch })); };
  const pickColor = async () => {
    picker.current?.abort();
    const controller = new AbortController(); picker.current = controller;
    const result = sampleCanvasColor(controller.signal);
    setOpen(false);
    try {
      const color = await result;
      commitColor(color);
      noteColour(color);
      window.dispatchEvent(new CustomEvent('studio-color-sampled', { detail: color }));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast.error(friendlyError(error, 'The colour couldn’t be picked here. Try clicking on the artwork itself.'));
    }
  };
  const [open, setOpen] = useState(false);
  const pickerId=useId().replace(/:/g,'');
  useEffect(()=>{
    if(!open)return;
    const dismiss=(event:globalThis.PointerEvent)=>{
      const target=event.target instanceof Element?event.target:null;
      if(target?.closest(`[data-colour-popup="${pickerId}"],[data-colour-trigger="${pickerId}"]`))return;
      setOpen(false);onOpenChange?.(false);
    };
    // Canvas gestures stop bubbling; capture sees genuine outside clicks first.
    document.addEventListener('pointerdown',dismiss,true);
    return()=>document.removeEventListener('pointerdown',dismiss,true);
  },[open,pickerId,onOpenChange]);
  const [hsv, setHsv] = useState(() => {
    const { r, g, b } = hexToRgb(hex);
    return rgbToHsv(r, g, b);
  });
  const svRef = useRef<HTMLDivElement>(null);
  const dragSv = useRef(false);

  useEffect(() => {
    if (!open) return;
    const { r, g, b } = hexToRgb(hex);
    setHsv(rgbToHsv(r, g, b));
  }, [open, hex]);

  const commitHsv = (next: { h?: number; s?: number; v?: number }) => {
    const n = { ...hsv, ...next };
    setHsv(n);
    const rgb = hsvToRgb(n.h, n.s, n.v);
    commitColor(rgbToHex(rgb.r, rgb.g, rgb.b));
  };

  const pickSv = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const sx = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const sy = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    commitHsv({ s: sx, v: 1 - sy });
  };

  const hue = hsv.h;
  const rgb = hexToRgb(hex);

  const commitRgb = (r: number, g: number, b: number) => {
    commitColor(rgbToHex(r, g, b));
  };

  return (
    <Popover open={open} onOpenChange={next=>{setOpen(next);onOpenChange?.(next)}}>
      <PopoverTrigger data-colour-trigger={pickerId} asChild>{children}</PopoverTrigger>
      <PopoverContent
        side={phone?'bottom':'right'}
        align="center"
        collisionPadding={12}
        sideOffset={10}
        className={`studio-colour-panel ${contentClassName??''}`}
        aria-label="Colour picker"
        data-colour-popup={pickerId}
      >
        <div className="studio-colour-heading"><strong>Colour</strong>
          <button type="button" title="Sample canvas colour" aria-label="Sample canvas colour" onClick={pickColor} className="studio-eyedropper"><Pipette size={16} /></button>
        </div>
        {allowGradients&&<div className="studio-paint-types" role="group" aria-label="Paint type">{(['solid','linear','radial','conic'] as const).map(kind=><button key={kind} type="button" aria-label={`${kind[0].toUpperCase()+kind.slice(1)} paint`} aria-pressed={(paint?.kind??'solid')===kind} onClick={()=>{
            if (kind === 'solid') onChange(hex);
            else onChange(serializePaint(paint ? { ...paint, kind: kind as GradientPaint['kind'] } : { kind: kind as GradientPaint['kind'], angle: 90, x: .5, y: .5, stops: [{ color: hex, offset: 0 }, { color: hex === '#FFFFFF' ? '#CC2D24' : '#FFFFFF', offset: 1 }] }));
            setStopIndex(0);
}}><i data-paint-kind={kind} aria-hidden="true"/><span>{kind[0].toUpperCase()+kind.slice(1)}</span></button>)}</div>}
        {paint && <div className="studio-gradient-controls">
          <div className="studio-gradient-preview" style={{ background: paintCss(value) }}>
            {paint.stops.map((stop, index) => <button key={index} type="button" aria-label={`Gradient stop ${index + 1}`} aria-pressed={index === activeIndex} title={`Gradient stop ${index + 1}`} className="studio-gradient-stop" style={{ left: `${stop.offset * 100}%`, background: stop.color }}
              onClick={() => setStopIndex(index)} onPointerDown={event => { setStopIndex(index); event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const rect = event.currentTarget.parentElement!.getBoundingClientRect();
                patchPaint({ stops: paint.stops.map((entry, entryIndex) => entryIndex === index ? { ...entry, offset: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) } : entry) });
              }} onPointerUp={event => event.currentTarget.releasePointerCapture(event.pointerId)} />)}
          </div>
          <div className="studio-gradient-actions"><span>Position</span>
            <input aria-label="Stop position" type="number" min={0} max={100} value={Math.round(paint.stops[activeIndex].offset * 100)} className="h-7 w-16 rounded border border-[#e2e2e2] bg-white px-2 text-xs" onChange={event => patchPaint({ stops: paint.stops.map((stop, index) => index === activeIndex ? { ...stop, offset: Math.max(0, Math.min(100, Number(event.target.value))) / 100 } : stop) })} />
            <small>%</small><button type="button" title="Add gradient stop" aria-label="Add gradient stop" disabled={paint.stops.length >= 16} onClick={() => { patchPaint({ stops: [...paint.stops, { color: hex, offset: .5 }] }); setStopIndex(paint.stops.length); }}><Plus size={16} /></button>
            <button type="button" title="Remove gradient stop" aria-label="Remove gradient stop" disabled={paint.stops.length <= 2} onClick={() => { patchPaint({ stops: paint.stops.filter((_, index) => index !== activeIndex) }); setStopIndex(0); }}><Trash2 size={16} /></button>
            <button type="button" title="Reverse gradient" aria-label="Reverse gradient" onClick={() => patchPaint({ stops: paint.stops.map(stop => ({ ...stop, offset: 1 - stop.offset })) })}><ArrowLeftRight size={16} /></button>
          </div>
          <div className="studio-gradient-values">{paint.kind!=='radial'&&<label><span>Angle</span><div><input aria-label="Gradient angle" type="number" min={0} max={360} value={paint.angle} onChange={event=>patchPaint({angle:Math.max(0,Math.min(360,Number(event.target.value)||0))})}/><small>°</small></div></label>}{paint.kind!=='linear'&&(['x','y'] as const).map(axis=><label key={axis}><span>Centre {axis.toUpperCase()}</span><div><input aria-label={`Gradient centre ${axis}`} type="number" min={0} max={100} value={Math.round(paint[axis]*100)} onChange={event=>patchPaint({[axis]:Math.max(0,Math.min(100,Number(event.target.value)||0))/100})}/><small>%</small></div></label>)}</div>

        </div>}
        <RecentColourRow value={hex} onPick={commitColor} />
        <BrandColourRow compact value={hex} onPick={commitColor} />
        <div className="studio-artwork-swatches" role="group" aria-label="Artwork colours">{STUDIO_MAIN_COLORS.map(color=><button key={color} type="button" aria-label={`Choose ${color}`} aria-pressed={hex.toLowerCase()===color.toLowerCase()} style={{background:color}} onClick={()=>commitColor(color)}/>)}</div>
        <div className="relative touch-none">
        <div
            ref={svRef}
            role="presentation"
            className="studio-colour-spectrum"
            style={{
              background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, rgba(255,255,255,0)), hsl(${Math.round(hue)}, 100%, 50%)`,
            }}
            onPointerDown={(e) => {
              dragSv.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              pickSv(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!dragSv.current) return;
              pickSv(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              dragSv.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                /* released */
              }
            }}
            onPointerCancel={() => {
              dragSv.current = false;
            }}
          />
          <div
            className="studio-colour-cursor"
            style={{
              left: `clamp(6px, ${hsv.s * 100}%, calc(100% - 6px))`,
              top: `clamp(6px, ${(1 - hsv.v) * 100}%, calc(100% - 6px))`,
              transform: 'translate(-50%, -50%)',
            }}
          />
        </div>
        <div className="mt-3">
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={Math.round(hue)}
            onChange={(e) => commitHsv({ h: Number(e.target.value) })}
            className="studio-hue-slider"
            style={{
              background:
                'linear-gradient(to right,#f00 0%,#ff0 17%,#0f0 33%,#0ff 50%,#00f 67%,#f0f 83%,#f00 100%)',
            }}
            aria-label="Hue"
          />
        </div>
        <div className="studio-colour-values">
          <label className="studio-hex-field"><span>Hex</span><div><i aria-hidden="true" style={{background:hex}}/><input aria-label="Hex colour" value={hexDraft} maxLength={7} spellCheck={false} autoComplete="off" onChange={e=>setHexDraft(e.target.value)} onBlur={commitHex} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></div></label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['R', 'r', rgb.r] as const,
                ['G', 'g', rgb.g] as const,
                ['B', 'b', rgb.b] as const,
              ]
            ).map(([label, key, channel]) => (
              <label className="studio-rgb-field" key={key}><span>{label}</span>
                <input
                  aria-label={`Colour ${label}`}
                  type="number"
                  min={0}
                  max={255}
                  value={channel}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(255, Math.round(Number(e.target.value) || 0)));
                    const next = { ...rgb, [key]: n };
                    commitRgb(next.r, next.g, next.b);
                  }}
                  className="studio-rgb-input"
                />
              </label>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
