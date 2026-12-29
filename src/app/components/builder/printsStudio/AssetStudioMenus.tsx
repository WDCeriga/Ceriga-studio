import {CanvasTextureControls} from './CanvasTextureControls';
import { CanvasBackdropControls } from './CanvasBackdropControls';
import { artOnly, backdropLayer, defaultBackdrop, putBackdrop } from '../../../lib/canvasBackdrop';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Frame, PaintBucket, Plus, Shirt } from 'lucide-react';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import type { useAssetWorkspace } from './useAssetWorkspace';
import { useCloseOnOutside } from '../artwork-engine/interaction/useCloseOnOutside';
import { exportAssetArtboard } from '../../../lib/exportAssetArtboard';
import { assetPlacementFrame, type GarmentTarget } from '../../../lib/studioArtwork';
import { useProjects } from '../../../hooks/useProjects';
import { useUserOrders } from '../../../data/userOrders';
import { BASES } from '../../create/garmentBaseList';

type Workspace = ReturnType<typeof useAssetWorkspace>;
const CANVAS_SIZES = [{ name: 'Square', width: 600, height: 600 }, { name: 'Portrait', width: 600, height: 900 }, { name: 'Landscape', width: 900, height: 600 }, { name: 'Full print', width: 2400, height: 3000 }, { name: 'Sleeve', width: 600, height: 1800 }, { name: 'Label', width: 600, height: 300 }];
const SWATCHES = ['#ffffff', '#171717', '#d4d4d4', '#f3eadb', '#c8d4c2', '#a9bfd1', '#dec5ca', '#d8bf93'];

function NumberField({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const number = Number(text); if (Number.isInteger(number) && number >= min && number <= max) onCommit(number); else setText(String(value)); };
  return <input aria-label={label} type="number" min={min} max={max} value={text} onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}
const Menu = ({ trigger, label, align = 'center', width, open, onOpenChange, children }: { trigger: ReactNode; label: string; align?: 'start' | 'center' | 'end'; width: number; open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }) => {
  const [own, setOwn] = useState(false), active = open ?? own, change = onOpenChange ?? setOwn;
  useCloseOnOutside(active, () => change(false));
  return <Popover.Root modal={false} open={active} onOpenChange={change}><Popover.Trigger asChild>{trigger}</Popover.Trigger><Popover.Portal><Popover.Content className="as-panel" style={{ width }} side="bottom" align={align} sideOffset={8} collisionPadding={12} aria-label={label}>{children}</Popover.Content></Popover.Portal></Popover.Root>;
};
const Seg = <T extends string>({ label, value, items, onChange }: { label: string; value: T; items: { id: T; label: string; disabled?: boolean }[]; onChange: (id: T) => void }) => <div className="as-seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}>{items.map(item => <button key={item.id} type="button" disabled={item.disabled} aria-pressed={value === item.id} onClick={() => onChange(item.id)}>{item.label}</button>)}</div>;
const ColourButton = ({ value, label, onChange }: { value: string; label: string; onChange: (colour: string) => void }) => <AdvancedColorPopover value={value} onChange={onChange} contentClassName="as-colour-panel"><button type="button" className="as-colour" aria-label={label}><i style={{ background: value }} /><span>{value.toUpperCase()}</span><ChevronDown size={12} /></button></AdvancedColorPopover>;

export function CanvasMenu({ workspace }: { workspace: Workspace }) {
  const { project, busy, changeProject } = workspace;
  if (!project) return null;
  return <Menu label="Canvas size" width={288} align="start" trigger={<button type="button" className="as-chip" disabled={busy}><Frame size={14} /><span>{project.width} × {project.height}</span><ChevronDown size={12} /></button>}>
    <h3>Canvas</h3>
    <div className="as-sizes">{CANVAS_SIZES.map(size => { const fit = 26 / Math.max(size.width, size.height); return <button key={size.name} type="button" disabled={busy} aria-pressed={project.width === size.width && project.height === size.height} onClick={() => changeProject({ width: size.width, height: size.height })}><span><i style={{ width: size.width * fit, height: size.height * fit }} /></span>{size.name}</button>; })}</div>
    <div className="as-dimensions"><label>Width<NumberField label="Asset width" min={32} max={4096} value={project.width} onCommit={width => changeProject({ width })} /></label><span>×</span><label>Height<NumberField label="Asset height" min={32} max={4096} value={project.height} onCommit={height => changeProject({ height })} /></label><span>px</span></div>
  </Menu>;
}

export function BackgroundMenu({ workspace }: { workspace: Workspace }) {
  const { project, busy, changeProject } = workspace;
  if (!project) return null;
  const colour = project.background, design = backdropLayer(project.elements), mode = design ? 'design' : colour ? 'colour' : 'none';
  const setMode = (next: 'none' | 'colour' | 'design') => { if (next === mode) return; const plain = putBackdrop(project.elements, project, null); changeProject(next === 'design' ? { elements: putBackdrop(project.elements, project, defaultBackdrop()) } : { elements: plain, background: next === 'none' ? undefined : colour ?? '#ffffff' }); };
  return <Menu label="Background" width={320} trigger={<button type="button" className="as-chip" disabled={busy}><PaintBucket size={14} /><span>Background</span>{design ? <i className="as-dot" style={{ backgroundImage: `linear-gradient(135deg,${[...design.canvasBackdrop!.colours, design.canvasBackdrop!.colours[0]].join(',')})` }} /> : colour ? <i className="as-dot" style={{ background: colour }} /> : <em>None</em>}<ChevronDown size={12} /></button>}>
    <h3>Background</h3>
    <Seg label="Canvas background" value={mode} items={[{ id: 'none', label: 'None' }, { id: 'colour', label: 'Colour' }, { id: 'design', label: 'Design' }]} onChange={setMode} />
    {mode === 'design' ? <CanvasBackdropControls workspace={workspace} /> : colour ? <><ColourButton label="Choose canvas background colour" value={colour} onChange={background => { if (!busy) changeProject({ background }); }} /><div className="as-swatches" role="group" aria-label="Canvas background swatches">{SWATCHES.map(swatch => <button key={swatch} type="button" aria-label={`Canvas colour ${swatch}`} aria-pressed={colour.toLowerCase() === swatch} style={{ background: swatch }} onClick={() => changeProject({ background: swatch })} />)}</div><p>You can keep or leave it when adding to the garment.</p></> : <p>Only your art goes on the garment.</p>}
    <CanvasTextureControls workspace={workspace}/>
  </Menu>;
}

export function AddToGarmentMenu({ workspace }: { workspace: Workspace }) {
  const { project, busy, garmentSide } = workspace;
  const params = new URLSearchParams(window.location.search), standalone = params.has('asset'), currentId = params.get('projectId');
  const [target, setTarget] = useState<GarmentTarget | null>(null), [choosing, setChoosing] = useState(false);
  // "Use on garment" in the Asset Library opens the artwork with this panel ready.
  const asked = Boolean((useLocation().state as { addToGarment?: boolean } | null)?.addToGarment);
  const [open, setOpen] = useState(asked), [keepBackground, setKeepBackground] = useState(true), [trim, setTrim] = useState(true), [side, setSide] = useState<'front' | 'back'>(garmentSide), [width, setWidth] = useState(140), [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !project) return;
    let cancelled = false; setSide(garmentSide); setPreview(null);
    void exportAssetArtboard(project.width, project.height, keepBackground ? project.elements : artOnly(project.elements)).then(url => { if (!cancelled) setPreview(url); }).catch(() => { /* Adding reports any real capture problem. */ });
    return () => { cancelled = true; };
    // Capture once each time the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, keepBackground]);
  if (!project) return null;
  const empty = !artOnly(project.elements).some(element => !element.hidden && !element.tracingReference), hasBackground = Boolean(project.background || backdropLayer(project.elements)), background = keepBackground ? project.background : undefined, frame = assetPlacementFrame(keepBackground ? project : { ...project, elements: artOnly(project.elements) }, trim);
  const needsGarment = standalone && !target;
  const add = () => { if (needsGarment) { setChoosing(true); return; } setOpen(false); void workspace.save({ next: { then: 'garment', placement: { background, artOnly: !keepBackground, trim, side, width, ...(target ? { target } : {}) } } }); };
  return <Menu open={open} onOpenChange={setOpen} label="Add to garment" width={300} align="end" trigger={<button type="button" className="as-add" disabled={busy}><Shirt size={14} /><span>Add to garment</span></button>}>
    <div className="as-preview"><div style={{ aspectRatio: `${frame.width} / ${frame.height}`, background }}>{preview && <img alt="" src={preview} style={{ width: `${project.width / frame.width * 100}%`, height: `${project.height / frame.height * 100}%`, left: `${-frame.x / frame.width * 100}%`, top: `${-frame.y / frame.height * 100}%` }} />}</div></div>
    <label className="as-field-label">Garment</label>
    {choosing || needsGarment
      ? <GarmentPicker here={!standalone} currentId={currentId} value={target} onPick={next => { setTarget(next); setChoosing(false); }} />
      : <button type="button" className="as-target" onClick={() => setChoosing(true)}><Shirt size={14} /><span>{target ? target.name : 'This garment'}</span><em>Change</em></button>}
    {hasBackground && <><label className="as-field-label">Background</label><Seg label="Garment background" value={keepBackground ? 'keep' : 'art'} items={[{ id: 'art', label: 'Art only' }, { id: 'keep', label: 'Keep background' }]} onChange={id => setKeepBackground(id === 'keep')} /></>}
    <label className="as-field-label">Fit</label>
    <Seg label="Garment fit" value={trim ? 'trim' : 'canvas'} items={[{ id: 'trim', label: 'Trim to art' }, { id: 'canvas', label: 'Full canvas' }]} onChange={id => setTrim(id === 'trim')} />
    <label className="as-field-label">Side</label>
    <Seg<'front' | 'back'> label="Garment side" value={side} items={[{ id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }]} onChange={setSide} />
    <label className="as-range"><span>Size</span><input type="range" aria-label="Size on garment" min={40} max={400} value={width} onChange={event => setWidth(Number(event.target.value))} /><output>{width} px</output></label>
    {empty && <p role="alert" className="as-error">Add some artwork first.</p>}
    <footer><span>Stays editable</span><button type="button" className="as-download" disabled={busy || empty || needsGarment} onClick={add}>{target ? 'Add and open' : `Add to ${side}`}</button></footer>
  </Menu>;
}

const garmentKind = (p: { product_id: string; flow_type?: string | null }) => p.product_id === 'labels' || p.product_id === 'packaging' || p.flow_type === 'packaging' || p.flow_type === 'manufacturer' ? null : 'garment';

/** Pick where the artwork goes: the garment open now, one of your garments, or a new garment from a base. */
function GarmentPicker({ here, currentId, value, onPick }: { here: boolean; currentId: string | null; value: GarmentTarget | null; onPick: (target: GarmentTarget | null) => void }) {
  const { projects, loading } = useProjects(), orders = useUserOrders();
  const ordered = new Set(orders.map(order => order.productId).filter(Boolean));
  const garments = projects.filter(p => garmentKind(p) && p.id !== currentId);
  const chosen = (id: string) => value?.kind === 'project' && value.id === id;
  return <div className="as-targets" role="group" aria-label="Choose a garment">
    {here && <button type="button" aria-pressed={!value} onClick={() => onPick(null)}><span><b>This garment</b><small>The one open now</small></span>{!value && <Check size={14} />}</button>}
    {loading ? <p>Loading your garments…</p> : garments.map(p => {
      const locked = ordered.has(p.id);
      return <button key={p.id} type="button" disabled={locked} aria-pressed={chosen(p.id)} onClick={() => onPick({ kind: 'project', id: p.id, productId: p.product_id, flowType: p.flow_type ?? 'builder', name: p.name })}>
        <span><b>{p.name}</b><small>{locked ? 'In an order' : p.garment_type}</small></span>{chosen(p.id) && <Check size={14} />}
      </button>;
    })}
    {!loading && !garments.length && !here && <p>No garments yet. Start one below.</p>}
    <span className="as-targets-label">New garment</span>
    <div className="as-targets-new">{BASES.map(base => <button key={base.id} type="button" aria-pressed={value?.kind === 'new' && value.productId === base.id} onClick={() => onPick({ kind: 'new', productId: base.id, name: `New ${base.name.toLowerCase()}` })}><Plus size={12} />{base.name}</button>)}</div>
  </div>;
}
