import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check, ImagePlus, Pipette, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { fabricColors } from '../../data/builderSteps';
import { extractPalette, hexToRgb, hsvToRgb, isHex, normaliseHex, rgbToHex, rgbToHsv, readableOn, type RGB } from '../../lib/colourMath';
import { colourItem, itemsOf, useBrandKit } from '../../lib/brandKit';
import { keepPendingColour, noteColour, useRecentColours } from '../../lib/recentColours';
import '../../../styles/brand-ui.css';

type Tab = 'picker' | 'library' | 'image';

const FAMILIES: [string, RegExp][] = [
  ['Neutrals', /white|gray|grey|silver|charcoal|black|cream|ivory|stone|sand|beige|bone|ecru/i],
  ['Blues', /blue|navy|cyan|teal|indigo|sky|denim/i],
  ['Greens', /green|olive|mint|emerald|sage|forest|khaki/i],
  ['Warm', /red|pink|rose|orange|yellow|gold|brown|rust|amber|coral|peach|bronze|ochre|terracotta|clay|burgundy|wine/i],
  ['Purples', /purple|lavender|violet|magenta|plum|lilac/i],
];

const nativeEyeDropper = () => (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;

/** Brand colours as a row of swatches, for any picker. "+" saves the current colour to the kit. */
export function BrandColourRow({ value, onPick, allowAdd = true, compact, onSwatchPointerDown }: { value?: string; onPick: (hex: string) => void; allowAdd?: boolean; compact?: boolean; /** Lets a Builder drag the swatch onto the garment. */ onSwatchPointerDown?: (event: PointerEvent<HTMLElement>, hex: string) => void }) {
  const { kit, addItem } = useBrandKit();
  const colours = itemsOf(kit, 'colour');
  const current = value && isHex(value) ? value.toUpperCase() : null;
  const inKit = current ? colours.some((c) => c.data.hex?.toUpperCase() === current) : true;
  if (!kit && !allowAdd) return null;
  return (
    <div className="bx-brandrow" data-compact={compact || undefined}>
      <span className="bx-brandrow-label">{kit ? kit.name : 'Brand colours'}</span>
      <div className="bx-brandrow-swatches" role="list">
        {colours.map((c) => (
          <button key={c.id} type="button" role="listitem" className="bx-sw" style={{ background: c.data.hex }} title={`${c.name || c.data.hex} · ${c.data.hex}`} aria-label={`Use ${c.name || 'brand colour'} ${c.data.hex}`} aria-pressed={current === c.data.hex?.toUpperCase()} onClick={() => c.data.hex && onPick(c.data.hex)} onPointerDown={onSwatchPointerDown && c.data.hex ? (e) => onSwatchPointerDown(e, c.data.hex!) : undefined} data-draggable={onSwatchPointerDown ? 'true' : undefined}>
            {current === c.data.hex?.toUpperCase() && <Check size={11} color={readableOn(c.data.hex ?? '#000000')} />}
          </button>
        ))}
        {allowAdd && current && !inKit && (
          <button type="button" className="bx-sw bx-sw-add" title="Add this colour to your Brand Kit" aria-label={`Add ${current} to your Brand Kit`} onClick={() => { addItem(colourItem(current, { role: colours.length ? 'accent' : 'primary' })); toast.success(`${current} added to your Brand Kit.`); }}>
            <Plus size={12} />
          </button>
        )}
        {!colours.length && <span className="bx-brandrow-empty">{current ? 'Save this colour with +' : 'No brand colours yet'}</span>}
      </div>
    </div>
  );
}

/** Colours used lately, those from this section first. Closing the picker it sits in keeps the colour settled on. */
export function RecentColourRow({ value, onPick, onSwatchPointerDown }: { value?: string; onPick: (hex: string) => void; onSwatchPointerDown?: (event: PointerEvent<HTMLElement>, hex: string) => void }) {
  const colours = useRecentColours();
  useEffect(() => keepPendingColour, []);
  if (!colours.length) return null;
  const current = value?.toUpperCase();
  return (
    <div className="bx-brandrow bx-recent" data-compact>
      <span className="bx-brandrow-label">Recent</span>
      <div className="bx-recent-swatches" role="group" aria-label="Recent colours">
        {colours.map((hex) => <button key={hex} type="button" className="bx-sw" style={{ background: hex }} aria-label={`Use recent colour ${hex}`} aria-pressed={current === hex} data-draggable={onSwatchPointerDown ? '' : undefined}
          onClick={() => onPick(hex)} onPointerDown={onSwatchPointerDown ? (e) => onSwatchPointerDown(e, hex) : undefined}>{current === hex && <Check size={11} color={readableOn(hex)} />}</button>)}
      </div>
    </div>
  );
}

/** Saturation/value square + hue slider + eyedropper + HEX/RGB, keyboard operable. */
function Spectrum({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => rgbToHsv(hexToRgb(isHex(value) ? value : '#1F3A2E')));
  const last = useRef(value);
  useEffect(() => {
    if (!isHex(value) || value.toUpperCase() === last.current.toUpperCase()) return;
    last.current = value;
    const next = rgbToHsv(hexToRgb(value));
    setHsv(([h]) => [next[1] === 0 ? h : next[0], next[1], next[2]]);
  }, [value]);
  const emit = (h: number, s: number, v: number) => { setHsv([h, s, v]); const hex = rgbToHex(hsvToRgb(h, s, v)); last.current = hex; onChange(hex); };
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    emit(hsv[0], Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)));
  };
  const keys = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const d = map[e.key]; if (!d) return;
    e.preventDefault();
    emit(hsv[0], Math.max(0, Math.min(1, hsv[1] + d[0])), Math.max(0, Math.min(1, hsv[2] + d[1])));
  };
  const hueHex = rgbToHex(hsvToRgb(hsv[0], 1, 1));
  return (
    <>
      <div className="bx-sv" style={{ backgroundColor: hueHex }} role="slider" tabIndex={0} aria-label="Saturation and brightness" aria-valuetext={`Saturation ${Math.round(hsv[1] * 100)}%, brightness ${Math.round(hsv[2] * 100)}%`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e); }} onKeyDown={keys}>
        <i className="bx-sv-knob" style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: isHex(value) ? value : undefined }} />
      </div>
      <input className="bx-hue" type="range" min={0} max={359} value={Math.round(hsv[0])} aria-label="Hue" onChange={(e) => emit(Number(e.target.value), hsv[1] || 0.6, hsv[2] || 0.6)} />
    </>
  );
}

function HexRgb({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  const rgb = isHex(value) ? hexToRgb(value) : ([0, 0, 0] as RGB);
  const eye = nativeEyeDropper();
  return (
    <div className="bx-values">
      {eye && (
        <button type="button" className="bx-icon-btn bx-eye" aria-label="Pick a colour from the screen" title="Eyedropper" onClick={async () => {
          try { const r = await new eye().open(); onChange(r.sRGBHex.toUpperCase()); } catch { /* cancelled */ }
        }}><Pipette size={15} /></button>
      )}
      <label className="bx-val bx-val-hex"><span>HEX</span>
        <input value={hex} spellCheck={false} aria-invalid={!normaliseHex(hex)} onChange={(e) => { setHex(e.target.value); const n = normaliseHex(e.target.value); if (n) onChange(n); }} onBlur={() => setHex(value)} />
      </label>
      {(['R', 'G', 'B'] as const).map((c, i) => (
        <label key={c} className="bx-val"><span>{c}</span>
          <input inputMode="numeric" value={rgb[i]} aria-label={['Red', 'Green', 'Blue'][i]} onChange={(e) => { const n = Math.max(0, Math.min(255, Number(e.target.value.replace(/\D/g, '')) || 0)); const next = [...rgb] as RGB; next[i] = n; onChange(rgbToHex(next)); }} />
        </label>
      ))}
    </div>
  );
}

function Library({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [q, setQ] = useState('');
  const [family, setFamily] = useState('All');
  const list = useMemo(() => fabricColors.filter((c) => c.hex && (family === 'All' || FAMILIES.find(([f]) => f === family)?.[1].test(c.name)) && `${c.name} ${c.hex}`.toLowerCase().includes(q.trim().toLowerCase())), [q, family]);
  return (
    <>
      <label className="bx-search"><Search size={14} /><input type="search" placeholder="Search colours or HEX" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search colour library" /></label>
      <div className="bx-chips" role="radiogroup" aria-label="Colour family">
        {['All', ...FAMILIES.map(([f]) => f)].map((f) => <button key={f} type="button" role="radio" aria-checked={family === f} onClick={() => setFamily(f)}>{f}</button>)}
      </div>
      <div className="bx-grid" role="list">
        {list.map((c) => (
          <button key={c.hex + c.name} type="button" role="listitem" className="bx-sw bx-sw-lg" style={{ background: c.hex }} title={`${c.name} · ${c.hex}`} aria-label={`${c.name} ${c.hex}`} aria-pressed={value.toUpperCase() === c.hex.toUpperCase()} onClick={() => onChange(c.hex.toUpperCase())}>
            {value.toUpperCase() === c.hex.toUpperCase() && <Check size={12} color={readableOn(c.hex)} />}
          </button>
        ))}
      </div>
      {!list.length && <p className="bx-muted">No colours match. Paste a HEX in the Picker tab instead.</p>}
      <p className="bx-fine">Screen colours. Library names are a guide, not production references.</p>
    </>
  );
}

/** Upload an image or use a logo, then pick colours from it. */
export function FromImage({ value, onChange, onImport, sources = [] }: { value: string; onChange: (hex: string) => void; onImport?: (hexes: string[]) => void; sources?: { name: string; src: string }[] }) {
  const [src, setSrc] = useState<string | null>(null);
  const [palette, setPalette] = useState<{ hex: string; share: number }[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const run = async (url: string) => {
    setSrc(url); setBusy(true);
    try { const p = await extractPalette(url, 6); setPalette(p); setChosen(p.slice(0, 4).map((c) => c.hex)); }
    catch { toast.error('Colours could not be read from that image.'); setPalette([]); }
    finally { setBusy(false); }
  };
  const file = (f?: File) => { if (!f) return; if (!f.type.startsWith('image/')) { toast.error('Choose an image file.'); return; } const r = new FileReader(); r.onload = () => void run(String(r.result)); r.readAsDataURL(f); };
  return (
    <div className="bx-fromimg">
      {!src && (
        <>
          {sources.length > 0 && (
            <div className="bx-sources">
              {sources.map((s) => <button key={s.src} type="button" className="bx-source" onClick={() => void run(s.src)}><span className="bx-checker"><img src={s.src} alt="" /></span><small>{s.name}</small></button>)}
            </div>
          )}
          <label className="bx-drop">
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => { file(e.target.files?.[0]); e.target.value = ''; }} />
            <ImagePlus size={16} /><span><b>Upload an image</b><small>A logo, moodboard or photo</small></span>
          </label>
        </>
      )}
      {src && (
        <>
          <div className="bx-fromimg-preview bx-checker"><img src={src} alt="" /></div>
          {busy ? <p className="bx-muted">Reading colours…</p> : palette && palette.length === 0 ? <p className="bx-muted">No solid colours found in this image.</p> : (
            <div className="bx-extracted" role="group" aria-label="Colours found">
              {palette?.map((c) => {
                const on = chosen.includes(c.hex);
                return (
                  <button key={c.hex} type="button" className="bx-ex" aria-pressed={on} onClick={() => { onChange(c.hex); setChosen(on ? chosen.filter((x) => x !== c.hex) : [...chosen, c.hex]); }}>
                    <i style={{ background: c.hex }}>{on && <Check size={12} color={readableOn(c.hex)} />}</i>
                    <span>{c.hex}<small>{Math.round(c.share * 100)}%</small></span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="bx-row">
            <button type="button" className="bx-btn bx-btn-line" onClick={() => { setSrc(null); setPalette(null); }}>Another image</button>
            {onImport && <button type="button" className="bx-btn bx-btn-dark" disabled={!chosen.length} onClick={() => onImport(chosen)}>Add {chosen.length || ''} to palette</button>}
          </div>
        </>
      )}
      <span hidden>{value}</span>
    </div>
  );
}

/**
 * The colour picker used by the Brand Kit, and available to every Builder:
 * Picker (spectrum, hue, eyedropper, HEX/RGB), Libraries (searchable screen colours) and From image.
 */
export function ColourPicker({ value, onChange, onImport, imageSources, showBrand = true, tabs = ['picker', 'library', 'image'] }: {
  value: string; onChange: (hex: string) => void; onImport?: (hexes: string[]) => void; imageSources?: { name: string; src: string }[]; showBrand?: boolean; tabs?: Tab[];
}) {
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const pick = (hex: string) => { onChange(hex); noteColour(hex, 'close'); };
  return (
    <div className="bx-picker">
      {tabs.length > 1 && (
        <div className="bx-tabs" role="tablist" aria-label="Colour source">
          {tabs.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === 'picker' ? 'Picker' : t === 'library' ? 'Libraries' : 'From image'}</button>)}
        </div>
      )}
      {tab === 'picker' && <><Spectrum value={value} onChange={pick} /><HexRgb value={value} onChange={pick} /></>}
      {tab === 'library' && <Library value={value} onChange={pick} />}
      {tab === 'image' && <FromImage value={value} onChange={pick} onImport={onImport} sources={imageSources} />}
      <RecentColourRow value={value} onPick={pick} />
      {showBrand && tab !== 'image' && <BrandColourRow value={value} onPick={pick} allowAdd={false} compact />}
    </div>
  );
}
