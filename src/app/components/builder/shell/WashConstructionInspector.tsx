import { memo, useId, useMemo, useState, type ReactNode } from 'react';
import { Brush, Check, Copy, Eraser, Eye, EyeOff, Plus, RotateCcw, Shuffle, Trash2, X } from 'lucide-react';
import { washCapabilities, washAvailability, normaliseWashProcess } from '../../../data/washCapabilities';
import { defaultGarmentWash, updateWashView, washSvg, WASH_DESCRIPTIONS, WASH_TYPES, type GarmentWash, type WashTool } from '../../../data/garmentWash';
import { FADE_LOOKS, FADE_PATTERNS, naturalFadeTone, newFade, type FadeLook, type FadePattern, type GarmentFade } from '../../../data/garmentFades';
import { WASH_LOOKS, applyWashLook, type WashLookKind } from '../../../data/washLooks';
import type { GarmentView } from '../../../data/garmentView';
import { MaterialSelect } from './MaterialSelect';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import { useResponsiveBuilder } from './responsiveBuilder';
import { washedProduct, washProduct, type WashProduct } from './washProduct';
import type { ResolvedGarmentLayer } from '../../../data/garmentSvgCatalog';
import './wash-construction.css';
import './wash-studio.css';

type Props = {
  wash: GarmentWash; onChange: (wash: GarmentWash) => void; view: GarmentView; kind: WashLookKind;
  tool: WashTool; onToolChange: (tool: WashTool) => void; painting: boolean; onPainting: (paint: boolean) => void;
  onShowWash: (show: boolean) => void; colour: string; composition: string; panelOptions: { id: string; label: string }[];
  fadeId: string | null; onFade: (id: string | null) => void;
  layers: ResolvedGarmentLayer[]; partColors?: Partial<Record<string, string>>;
};

const CLOTH = { raw: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000000"><path d="M118 250H1930V1800H118Z"/></g></svg>', bounds: { minX: 118, minY: 250, maxX: 1930, maxY: 1800 } };
const washKey = (wash: GarmentWash) => JSON.stringify([wash.type, wash.mode, wash.colour, wash.tone, wash.intensity, wash.contrast, wash.blend, wash.noiseScale, wash.seed, wash.fades]);

/** A close look at the cloth, drawn by the same engine as the garment. */
const ClothPicture = memo(function ClothPicture({ wash, colour }: { wash: GarmentWash; colour: string }) {
  const id = useId(), base = /^#[\da-f]{6}$/i.test(colour) ? colour : '#9ca3a8', key = washKey(wash);
  const markup = useMemo(() => washSvg(CLOTH.raw, base, CLOTH.bounds, 'base', wash, 'front', `cloth${id}`), [key, base]);
  return <svg className="ws-cloth" viewBox="690 720 680 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="118" y="250" width="1812" height="1550" fill={base}/><g dangerouslySetInnerHTML={{ __html: markup }}/></svg>;
});
/** The customer's own garment wearing this finish: its cut, its colours and its seams. */
const ProductPicture = memo(function ProductPicture({ wash, product, view }: { wash: GarmentWash; product?: WashProduct; view: GarmentView }) {
  const id = useId(), key = washKey(wash);
  const markup = useMemo(() => product ? washedProduct(product, wash, view, `pic${id}`) : '', [key, product, view]);
  return <svg className="ws-garment" viewBox={product?.viewBox ?? '0 0 2048 2048'} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }}/>;
});

function Slide({ label, value, onChange, min = 0, max = 100, unit = '%' }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; unit?: string }) {
  return <label className="ws-slide"><span>{label}</span><input type="range" aria-label={label} min={min} max={max} value={Math.round(value)} onChange={event => onChange(Number(event.target.value))}/><output>{Math.round(value)}{unit}</output></label>;
}
function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} className="ws-switch" onClick={() => onChange(!on)}><span><strong>{label}</strong>{hint && <small>{hint}</small>}</span><i aria-hidden="true"/></button>;
}
function Section({ title, aside, open = false, children }: { title: string; aside?: ReactNode; open?: boolean; children: ReactNode }) {
  return <details className="wash-section" open={open}><summary><span>{title}</span><small>{aside}</small></summary>{children}</details>;
}

const treatments: GarmentWash['type'][] = ['none', 'vintage', 'stone', 'mineral', 'acid', 'pigment', 'enzyme', 'garmentDye', 'overdye'];
const SHORT: Record<GarmentWash['type'], string> = { none: 'None', vintage: 'Vintage', stone: 'Stone', mineral: 'Mineral', acid: 'Acid', pigment: 'Pigment', enzyme: 'Enzyme', garmentDye: 'Garment dye', overdye: 'Overdye' };
const PLACES: Partial<Record<GarmentWash['placement'], string>> = { full: 'Whole garment', center: 'Centre', upper: 'Shoulders', lower: 'Hem', sleeves: 'Sleeves', edges: 'Seams and edges', random: 'Random patches', panels: 'Chosen parts', custom: 'Painted by hand' };
const PLAIN = defaultGarmentWash();
/** Where a new fade lands on this kind of garment. */
const startingPlace = (look: FadeLook, kind: WashLookKind): Partial<GarmentFade> => kind !== 'trousers' ? {} : look === 'whiskers' ? { x: .3, y: .2, width: .32, height: .13 } : look === 'sanded' ? { x: .28, y: .56, width: .26, height: .24, mirror: true } : {};
const shuffle = () => crypto.getRandomValues(new Uint32Array(1))[0] % 99999;

export function WashConstructionInspector({ wash, onChange, view, kind, tool, onToolChange, painting, onPainting, onShowWash, colour, composition, panelOptions, fadeId, onFade, layers, partColors }: Props) {
  const product = useMemo(() => washProduct(layers, /^#[\da-f]{6}$/i.test(colour) ? colour : '#9ca3a8', partColors), [layers, colour, partColors]);
  const responsive = useResponsiveBuilder();
  const caps = washCapabilities(wash.type), availability = washAvailability(wash.type, composition);
  const local = wash.views[view], placement = caps.local ? local.placement ?? wash.placement : 'full';
  const fades = wash.fades ?? [], selected = fades.find(fade => fade.id === fadeId);
  const [adding, setAdding] = useState(false);
  const patch = (value: Partial<GarmentWash>) => { onShowWash(true); onChange({ ...wash, ...value, specification: { notes: value.specification?.notes ?? wash.specification?.notes ?? '', confirmed: false } }); };
  // Older designs kept preview-only values apart; editing one writes it back to the wash itself.
  const shownWash = wash.preview ? { ...wash, ...wash.preview } : wash;
  const tune = (value: Partial<GarmentWash>) => patch({ ...wash.preview, ...value, preview: undefined });
  const chooseWash = (type: GarmentWash['type']) => {
    if (!washAvailability(type, composition).available) return;
    const next = normaliseWashProcess({ ...wash, type });
    if (!washCapabilities(type).local) onPainting(false);
    patch({ ...next, type, preview: undefined, mode: washCapabilities(type).mode, tone: type === 'overdye' ? -25 : type === 'enzyme' ? 12 : 45 });
  };
  const sample = (type: GarmentWash['type']): GarmentWash => ({ ...defaultGarmentWash(), type, mode: washCapabilities(type).mode, colour: wash.colour, intensity: 60 });
  const setPlacement = (value: GarmentWash['placement']) => { patch(updateWashView(wash, view, { ...local, placement: value })); onPainting(value === 'custom'); };
  const addFade = (look: FadeLook) => {
    const fade = newFade(look, view, shuffle(), startingPlace(look, kind));
    onPainting(false); patch({ fades: [...fades, fade] }); onFade(fade.id); setAdding(false);
  };
  const edit = (value: Partial<GarmentFade>) => selected && patch({ fades: fades.map(fade => fade.id === selected.id ? { ...fade, ...value } : fade) });
  const startBrush = (erase: boolean) => { onFade(null); onPainting(true); onShowWash(true); onToolChange({ ...tool, mode: 'brush', erase }); responsive.setInspectorSnap('half'); };
  const reorder = (id: string, by: number) => { const at = fades.findIndex(fade => fade.id === id), to = at + by; if (to < 0 || to >= fades.length) return; const next = [...fades]; [next[at], next[to]] = [next[to], next[at]]; patch({ fades: next }); };
  const colours = selected?.colours?.length ? selected.colours : ['natural'];
  const several = selected?.look === 'tiedye' || selected?.look === 'splatter';
  const shownColour = (value: string) => value === 'natural' ? naturalFadeTone(colour, selected?.look ?? 'sun') : value === 'fabric' ? colour : value;

  return <div className="materials-editor wash-editor ws-editor">
    <header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Wash &amp; finish</h2><p>Fade it, dye it, wear it in.</p></header>

    <Section title="Quick looks" aside="Start here" open>
      <div className="ws-grid ws-looks" role="group" aria-label="Quick looks"><button type="button" aria-pressed={wash.type === 'none' && !fades.length} onClick={() => { onPainting(false); onFade(null); onShowWash(true); onChange({ ...defaultGarmentWash(), references: wash.references }); }}><ProductPicture wash={PLAIN} product={product} view={view}/><span>Original</span></button>{WASH_LOOKS.map(look => <LookButton key={look.id} id={look.id} name={look.name} product={product} kind={kind} view={view}
        onPick={() => { onPainting(false); onFade(null); onShowWash(true); onChange(applyWashLook(look.id, wash, kind)); }}/>)}</div>
    </Section>

    <Section title="All-over wash" aside={WASH_TYPES[wash.type]} open>
      <div className="ws-grid ws-washes" role="group" aria-label="All-over wash">{treatments.map(type => {
        const check = washAvailability(type, composition);
        return <button key={type} type="button" aria-pressed={wash.type === type} disabled={!check.available} onClick={() => chooseWash(type)}>
          <ClothPicture wash={sample(type)} colour={colour}/><span>{SHORT[type]}</span>{wash.type === type && <Check className="ws-tick" size={12}/>}</button>;
      })}</div>
      <p className="ws-note">{availability.available ? WASH_DESCRIPTIONS[wash.type] : availability.reason}</p>
      {wash.type !== 'none' && availability.available && <div className="ws-controls">
        {!caps.dye && <><Slide label="Strength" value={wash.intensity} onChange={intensity => patch({ intensity })}/>
          <Slide label="Contrast" value={shownWash.contrast} onChange={contrast => tune({ contrast })}/>
          <Slide label="Patch size" value={shownWash.noiseScale} onChange={noiseScale => tune({ noiseScale })}/>
          {caps.mode !== 'tinted' && <Slide label={caps.mode === 'bleach' ? 'Bleach' : 'Lightness'} min={caps.mode === 'bleach' ? 0 : -100} value={caps.mode === 'bleach' ? Math.abs(shownWash.tone) : shownWash.tone} onChange={tone => tune({ tone })}/>}</>}
        {caps.mode === 'tinted' && <AdvancedColorPopover value={wash.colour} onChange={next => patch({ colour: next })}><button type="button" className="wash-colour"><i style={{ background: wash.colour }}/>{caps.dye ? 'Dye colour' : 'Pigment colour'}<span>{wash.colour}</span></button></AdvancedColorPopover>}
        {caps.edgeWear && <Switch label="Extra seam wear" on={wash.autoWear} onChange={autoWear => patch({ autoWear })}/>}
        {caps.edgeWear && wash.autoWear && <Slide label="Seam wear" value={wash.wearStrength} onChange={wearStrength => patch({ wearStrength })}/>}
        {!caps.dye && <button type="button" className="wash-text-button" onClick={() => tune({ seed: shuffle() })}><Shuffle size={13}/>New pattern</button>}
      </div>}
      {wash.type !== 'none' && availability.available && caps.local && <details className="wash-fine-tune"><summary>Where it goes <span>{PLACES[placement]}</span></summary>
        <p className="ws-note">Editing the {view}. Each side keeps its own.</p>
        <MaterialSelect aria-label="Wash placement" value={placement} onChange={event => setPlacement(event.target.value as GarmentWash['placement'])}>
          {Object.entries(PLACES).filter(([id]) => id !== 'sleeves' || panelOptions.some(part => /sleeve/i.test(part.id))).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</MaterialSelect>
        {placement === 'panels' && <div className="wash-panel-checks">{panelOptions.map(part => <label key={part.id}><input type="checkbox" checked={wash.selectedPanels?.includes(part.id) ?? false} onChange={event => patch({ selectedPanels: event.target.checked ? [...wash.selectedPanels ?? [], part.id] : (wash.selectedPanels ?? []).filter(id => id !== part.id) })}/>{part.label}</label>)}</div>}
        {!['full', 'panels', 'sleeves', 'custom'].includes(placement) && <><Slide label="Spread" value={wash.spread} onChange={spread => patch({ spread })}/><Slide label="Edge blend" value={wash.softness} onChange={softness => patch({ softness })}/></>}
        <div className="wash-tool-buttons" role="group" aria-label="Wash brush">
          <button type="button" aria-pressed={painting && !tool.erase} onClick={() => startBrush(false)}><Brush size={14}/>Add wash</button>
          <button type="button" aria-pressed={painting && tool.erase} onClick={() => startBrush(true)}><Eraser size={14}/>Take away</button>
          {painting && <button type="button" onClick={() => onPainting(false)}>Done</button>}</div>
        {painting && <div className="ws-controls"><Slide label="Brush size" min={1} max={50} value={tool.size} onChange={size => onToolChange({ ...tool, size })}/><Slide label="Pressure" value={tool.strength} onChange={strength => onToolChange({ ...tool, strength })}/><Slide label="Softness" value={tool.softness} onChange={softness => onToolChange({ ...tool, softness })}/>
          <MaterialSelect aria-label="Brush only on" value={tool.parts?.[0] ?? ''} onChange={event => onToolChange({ ...tool, parts: event.target.value ? [event.target.value] : undefined })}><option value="">Paint on every part</option>{panelOptions.map(part => <option key={part.id} value={part.id}>{part.label} only</option>)}</MaterialSelect>
          <Switch label="Mirror strokes" on={wash.symmetry} onChange={symmetry => patch({ symmetry })}/></div>}
        {(local.strokes.length > 0 || local.shapes.length > 0) && <button type="button" className="wash-text-button" onClick={() => patch(updateWashView(wash, view, { ...local, strokes: [], shapes: [] }))}><Trash2 size={13}/>Clear the {view}'s brush marks</button>}
      </details>}
    </Section>

    <Section title="Fades" aside={fades.length ? `${fades.length} on the garment` : 'Drag, resize and turn them'} open>
      {fades.length > 0 && <ul className="ws-layers">{[...fades].reverse().map(fade => <li key={fade.id} data-selected={fade.id === selected?.id || undefined} data-hidden={fade.hidden || undefined}>
        <button type="button" className="ws-layer-name" aria-pressed={fade.id === selected?.id} onClick={() => { onPainting(false); onShowWash(true); onFade(fade.id === selected?.id ? null : fade.id); }}>
          <ProductPicture wash={{ ...defaultGarmentWash(), fades: [{ ...fade, view: 'both', hidden: false, parts: undefined }] }} product={product} view={view}/>
          <span><strong>{FADE_LOOKS[fade.look].name}</strong><small>{fade.view === 'both' ? 'Front and back' : fade.view === 'front' ? 'Front' : 'Back'}</small></span></button>
        <button type="button" aria-label={fade.hidden ? 'Show fade' : 'Hide fade'} onClick={() => patch({ fades: fades.map(item => item.id === fade.id ? { ...item, hidden: !item.hidden } : item) })}>{fade.hidden ? <EyeOff size={14}/> : <Eye size={14}/>}</button>
        <button type="button" aria-label="Remove fade" onClick={() => { patch({ fades: fades.filter(item => item.id !== fade.id) }); if (fade.id === selected?.id) onFade(null); }}><Trash2 size={14}/></button></li>)}</ul>}

      {selected && <div className="ws-controls ws-selected">
        {selected.look === 'tiedye' && <div className="ws-chips" role="group" aria-label="Tie dye pattern">{(Object.keys(FADE_PATTERNS) as FadePattern[]).map(pattern => <button key={pattern} type="button" aria-pressed={selected.pattern === pattern} onClick={() => edit({ pattern })}>{FADE_PATTERNS[pattern]}</button>)}</div>}
        <Slide label="Strength" value={selected.strength} onChange={strength => edit({ strength })}/>
        <Slide label={FADE_LOOKS[selected.look].softnessLabel} value={selected.softness} onChange={softness => edit({ softness })}/>
        <Slide label={FADE_LOOKS[selected.look].detailLabel} value={selected.detail} onChange={detail => edit({ detail })}/>
        <div className="ws-colours"><span>{several ? 'Colours' : 'Colour'}</span><div>{colours.map((value, index) => <span key={index} className="ws-colour"><AdvancedColorPopover value={shownColour(value)} onChange={next => edit({ colours: colours.map((item, at) => at === index ? next : item) })}>
            <button type="button" aria-label={value === 'natural' ? 'Faded fabric tone' : value === 'fabric' ? 'Fabric colour' : `Colour ${value}`} style={{ background: shownColour(value) }}/></AdvancedColorPopover>
            {several && colours.length > 1 && <button type="button" className="ws-colour-remove" aria-label="Remove colour" onClick={() => edit({ colours: colours.filter((_, at) => at !== index) })}><X size={9}/></button>}</span>)}
          {several && colours.length < 6 && <AdvancedColorPopover value="#ffffff" onChange={next => edit({ colours: [...colours, next] })}><button type="button" className="ws-colour-add" aria-label="Add a colour"><Plus size={13}/></button></AdvancedColorPopover>}</div></div>
        <div className="ws-chips" role="group" aria-label="Fade colour source"><button type="button" aria-pressed={colours.length === 1 && colours[0] === 'natural'} onClick={() => edit({ colours: ['natural'] })}>Natural fade</button>
          {selected.look === 'tiedye' && <button type="button" aria-pressed={colours.join() === 'natural,fabric'} onClick={() => edit({ colours: ['natural', 'fabric'] })}>Bleached tie</button>}</div>
        <div className="ws-chips" role="group" aria-label="Fade side">{(['front', 'back', 'both'] as const).map(side => <button key={side} type="button" aria-pressed={selected.view === side} onClick={() => edit({ view: side })}>{side === 'both' ? 'Both sides' : side === 'front' ? 'Front' : 'Back'}</button>)}</div>
        <MaterialSelect aria-label="Fade only on" value={selected.parts?.[0] ?? ''} onChange={event => edit({ parts: event.target.value ? [event.target.value] : undefined })}><option value="">On every part</option>{panelOptions.map(part => <option key={part.id} value={part.id}>{part.label} only</option>)}</MaterialSelect>
        {!['dip', 'tiedye', 'tint', 'crease'].includes(selected.look) && <Switch label="Mirror on the other side" on={Boolean(selected.mirror)} onChange={mirror => edit({ mirror })}/>}
        <div className="ws-actions"><button type="button" onClick={() => edit({ seed: shuffle() })}><Shuffle size={13}/>New pattern</button>
          <button type="button" onClick={() => { const copy = { ...structuredClone(selected), id: crypto.randomUUID(), x: Math.min(1.1, selected.x + .06), y: Math.min(1.1, selected.y + .06) }; patch({ fades: [...fades, copy] }); onFade(copy.id); }}><Copy size={13}/>Duplicate</button>
          {fades.length > 1 && <><button type="button" disabled={fades.at(-1)?.id === selected.id} onClick={() => reorder(selected.id, 1)}>Forward</button><button type="button" disabled={fades[0]?.id === selected.id} onClick={() => reorder(selected.id, -1)}>Back</button></>}</div>
        <p className="ws-note"><strong>How it's made:</strong> {FADE_LOOKS[selected.look].make}.</p>
      </div>}

      {(!fades.length || adding) ? <div className="ws-grid ws-fades" role="group" aria-label="Add a fade">{(Object.keys(FADE_LOOKS) as FadeLook[]).map(look => <FadeButton key={look} look={look} product={product} kind={kind} view={view} onPick={() => addFade(look)}/>)}</div>
        : <button type="button" className="ws-add" onClick={() => setAdding(true)}><Plus size={14}/>Add another fade</button>}
    </Section>

    <Section title="Prints and thread" aside={wash.printFade || wash.threadFade ? 'Fade with it' : 'Stay fresh'}>
      <Switch label="Prints fade too" hint={wash.printFade ? 'Printed first, then washed.' : 'Washed first, then printed.'} on={Boolean(wash.printFade)} onChange={on => patch({ printFade: on ? 45 : 0 })}/>
      {Boolean(wash.printFade) && <Slide label="Print fade" min={5} value={wash.printFade!} onChange={printFade => patch({ printFade })}/>}
      <Switch label="Thread fades too" hint={wash.threadFade ? 'Cotton thread that takes the wash.' : 'Polyester thread that keeps its colour.'} on={Boolean(wash.threadFade)} onChange={on => patch({ threadFade: on ? 45 : 0 })}/>
      {Boolean(wash.threadFade) && <Slide label="Thread fade" min={5} value={wash.threadFade!} onChange={threadFade => patch({ threadFade })}/>}
    </Section>
    <button type="button" className="wash-text-button wash-reset" onClick={() => { onChange({ ...defaultGarmentWash(), references: wash.references }); onPainting(false); onFade(null); onShowWash(true); }}><RotateCcw size={13}/>Remove every wash and fade</button>
  </div>;
}

const sided = (fades: GarmentFade[]) => fades.map(fade => ({ ...fade, view: 'both' as const }));
function LookButton({ id, name, product, kind, view, onPick }: { id: string; name: string; product?: WashProduct; kind: WashLookKind; view: GarmentView; onPick: () => void }) {
  const wash = useMemo(() => { const look = applyWashLook(id, defaultGarmentWash(), kind); return { ...look, fades: sided(look.fades ?? []) }; }, [id, kind]);
  return <button type="button" onClick={onPick}><ProductPicture wash={wash} product={product} view={view}/><span>{name}</span></button>;
}
function FadeButton({ look, product, kind, view, onPick }: { look: FadeLook; product?: WashProduct; kind: WashLookKind; view: GarmentView; onPick: () => void }) {
  const wash = useMemo(() => ({ ...defaultGarmentWash(), fades: sided([newFade(look, 'front', 17, startingPlace(look, kind))]) }), [look, kind]);
  return <button type="button" onClick={onPick}><ProductPicture wash={wash} product={product} view={view}/><span>{FADE_LOOKS[look].name}</span></button>;
}
