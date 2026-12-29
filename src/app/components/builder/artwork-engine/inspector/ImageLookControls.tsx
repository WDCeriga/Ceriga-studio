import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, GripVertical, Plus, Search, X } from 'lucide-react';
import type { DesignElement } from '../../PrintStudioEditor';
import { FilteredImage } from '../../printsStudio/FilteredImage';
import { MaterialSelect } from '../../shell/MaterialSelect';
import { usePrintsStudio } from '../../printsStudio/PrintsStudioContext';
import { areaIsEmpty } from '../../../../lib/imageArea';
import { StudioFold, StudioNumber, StudioPaint, StudioRange } from '../../shell/StudioControls';
import { CUT_LOOKS, DARK_CLOTH_INK, IMAGE_FILTERS, MAX_LOOKS, SYSTEM_LOOKS, imageFilterControls, lookSettings, lookStack, setTopLook, type ImageFilterId, type ImageLook } from '../../../../lib/imageFilters';
import { MATERIALS, RANDOM_MATERIALS, controlInUse, materialControls } from '../../../../lib/printMaterials';
import { ColourFieldPad } from './ColourFieldPad';
import { revealImageTool, useImageTool } from '../state/imageTool';
import './image-looks.css';

/** Ready ink and paper pairs for looks printed in inks. */
const INK_TINTS = [
  { label: 'Vintage blue', ink: '#2f5d86', paper: '#f1ead8' }, { label: 'Brick red', ink: '#a63c2b', paper: '#f3e8d6' }, { label: 'Forest', ink: '#2f5a44', paper: '#efe9d8' },
  { label: 'Tobacco', ink: '#6b4527', paper: '#f0e4cc' }, { label: 'Plum', ink: '#5a3357', paper: '#f1e6e4' }, { label: 'Black', ink: '#171717', paper: '#ffffff' },
];
const LOOK_GROUPS: Record<string, string[]> = {
  Essentials: ['none', 'bw', 'grayscale', 'vintage', 'washed', 'film', 'grain', 'soft', 'vibrant', 'muted'],
  Colour: ['sepia', 'cold', 'warm', 'faded', 'dark', 'dreamy', 'retro', 'y2k', 'disposable', 'polaroid', 'invert'],
  Embroidery: MATERIALS.filter(item => item.group === 'Embroidery').map(item => item.id),
  'Puff & raised': MATERIALS.filter(item => item.group === 'Puff').map(item => item.id),
  'Gems & studs': MATERIALS.filter(item => item.group === 'Gems').map(item => item.id),
  'Metal & gloss': MATERIALS.filter(item => item.group === 'Metal').map(item => item.id),
  'Fabric & leather': MATERIALS.filter(item => item.group === 'Fabric').map(item => item.id),
  Treatments: MATERIALS.filter(item => item.group === 'Treatment').map(item => item.id),
  'Colour & paint': MATERIALS.filter(item => item.group === 'Colour').map(item => item.id),
  Specialty: MATERIALS.filter(item => item.group === 'Specialty').map(item => item.id),
  Print: ['halftone', 'see-through-halftone', 'photocopy', 'threshold', 'stipple', 'engraving', 'contour-lines', 'dither', 'screen-print', 'newsprint', 'high-contrast-bw', 'duotone', 'tritone', 'posterize', 'comic'],
  Distort: ['paper-cut', 'slice-stretch', 'glitch', 'chromatic', 'pixelate', 'emboss', 'thermal'],
};
const groupOf = (id: string) => Object.keys(LOOK_GROUPS).find(group => LOOK_GROUPS[group].includes(id)) ?? 'Essentials';
const nameOf = (id: string) => IMAGE_FILTERS.find(filter => filter.id === id)?.label ?? id;
const isStyle = (look: ImageLook) => !CUT_LOOKS.includes(look.id) && !SYSTEM_LOOKS.includes(look.id);
/** Fills and erased areas are set by the area tool, and can be changed here like any effect. */
const isEditable = (look: ImageLook) => isStyle(look) || look.id === 'area-fill' || look.id === 'area-clear';

/** Looks stack like layers: each has its own strength and settings, can be hidden, and can be dragged into another order. */
export function ImageLookControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const tool = useImageTool(), wrap = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const studio = usePrintsStudio(), choosing = studio.areaEditing?.id === element.id && studio.areaEditing.look === undefined && !areaIsEmpty(studio.areaEditing.area) ? studio.areaEditing.area : undefined;
  const looks = lookStack(element.imageFilter), last = looks.findLastIndex(isEditable);
  const [picked, setPicked] = useState<number | null>(null), [wantsNew, setAdding] = useState(false), [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const adding = wantsNew || Boolean(choosing);
  const [group, setGroup] = useState(() => groupOf(looks[last]?.id ?? 'none')), [search, setSearch] = useState(false), [query, setQuery] = useState('');
  const index = picked !== null && looks[picked] ? picked : last, look = looks[index] as ImageLook | undefined, current = adding || !look || !isStyle(look) ? 'none' : look.id;
  // Show the group holding the look in use, also when the toolbar or Ceriga AI chose it.
  useEffect(() => { if (current !== 'none') setGroup(value => value === 'All' || LOOK_GROUPS[value]?.includes(current) ? value : groupOf(current)); }, [element.id, current]);
  useEffect(() => { if (tool === 'look') { setTimeout(() => wrap.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); revealImageTool(null); } }, [tool]);

  const save = (next: ImageLook[]) => update({ imageFilter: lookSettings(next) });
  const change = (at: number, patch: Partial<ImageLook>) => save(looks.map((item, i) => i === at ? { ...item, ...patch } : item));
  const remove = (at: number) => { save(looks.filter((_, i) => i !== at)); setPicked(null); };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= looks.length) return;
    const next = [...looks]; next.splice(to, 0, ...next.splice(from, 1)); save(next); setPicked(to);
  };
  const choose = (id: ImageFilterId) => {
    if (id === 'none') { update({ imageFilter: setTopLook(element.imageFilter, 'none') }); setPicked(null); setAdding(false); return; }
    if (adding || !look || !isStyle(look)) { if (looks.length >= MAX_LOOKS) return; save([...looks, { id, intensity: 100, ...(choosing ? { area: choosing } : {}) }]); setPicked(looks.length); setAdding(false); if (choosing) studio.setAreaEditing(null); return; }
    save(looks.map((item, i) => i === index ? { id, intensity: item.intensity ?? 100, ...(item.hidden ? { hidden: true } : {}), ...(item.area ? { area: item.area } : {}) } : item));
  };
  const startDrag = (event: React.PointerEvent<HTMLButtonElement>, from: number) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget, id = event.pointerId; handle.setPointerCapture(id);
    let to = from; setDrag({ from, to });
    const follow = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const rows = [...(list.current?.querySelectorAll('[data-look-row]') ?? [])].map(row => row.getBoundingClientRect());
      to = rows.filter((row, i) => i !== from && e.clientY > row.top + row.height / 2).length; setDrag({ from, to });
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      handle.removeEventListener('pointermove', follow); handle.removeEventListener('pointerup', end); handle.removeEventListener('pointercancel', end);
      setDrag(null); if (e.type === 'pointerup') move(from, to);
    };
    handle.addEventListener('pointermove', follow); handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  };
  const filters = IMAGE_FILTERS.filter(filter => !(adding && filter.id === 'none') && !CUT_LOOKS.includes(filter.id) && !SYSTEM_LOOKS.includes(filter.id) && (query || group === 'All' || (LOOK_GROUPS[group] ?? []).includes(filter.id)) && filter.label.toLowerCase().includes(query.toLowerCase()));
  const all = look && isStyle(look) ? imageFilterControls(look.id) : [], valueOf = (key: string) => look?.[key as keyof ImageLook];
  const printsOn = String(valueOf('cloth') ?? all.find(control => control.key === 'cloth')?.default ?? 'paper'), line = String(valueOf('pattern') ?? 'rings');
  // Only settings that do something now: no paper colour on cloth, no ring centre without rings.
  const controls = all.filter(control => !(control.key === 'highlightColor' && look?.id !== 'paper-cut' && all.some(item => item.key === 'cloth') && printsOn !== 'paper')
    && !(look?.id === 'engraving' && (control.key.startsWith('center') ? line !== 'rings' : control.key === 'angle' && line === 'rings')));
  const defaultOf = (control: (typeof all)[number]) => control.key === 'shadowColor' && printsOn === 'dark' ? DARK_CLOTH_INK : control.default;

  return <div ref={wrap}><StudioFold title="Image effects" reveal={tool === 'look'} hint={!looks.length ? 'Original' : looks.length === 1 ? nameOf(looks[0].id) : `${looks.length} effects`}>
    {looks.length > 0 && <div ref={list} className="cx-looks" role="list" aria-label="Effects on this image, first to last">
      {looks.map((item, i) => {
        const strength = item.intensity ?? 100, mark = drag && drag.from !== drag.to && i === drag.to ? (drag.to > drag.from ? 'after' : 'before') : undefined;
        return <div key={i} role="listitem" data-look-row data-dragging={drag?.from === i || undefined} data-drop={mark} data-hidden={item.hidden || undefined} aria-current={!adding && i === index || undefined} className="cx-looks__row">
          <button type="button" className="cx-looks__grip" aria-label={`Move ${nameOf(item.id)}. Use the arrow keys or drag`} disabled={looks.length < 2} onPointerDown={event => startDrag(event, i)}
            onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); move(i, i + (event.key === 'ArrowUp' ? -1 : 1)); } }}><GripVertical size={14} /></button>
          <button type="button" className="cx-looks__name" onClick={() => { if (item.id === 'retouch') { studio.setTool('select'); studio.setAreaEditing({ id: element.id, area: { parts: [] }, retouch: item.strokes ?? [] }); return; } setPicked(i); setAdding(false); }}>{nameOf(item.id)}<small>{item.hidden ? 'Hidden' : `${item.area ? 'Part · ' : ''}${strength}%`}</small></button>
          <button type="button" aria-label={`Duplicate ${nameOf(item.id)}`} disabled={looks.length>=MAX_LOOKS||item.id==='retouch'} onClick={()=>{save([...looks.slice(0,i+1),structuredClone(item),...looks.slice(i+1)]);setPicked(i+1);setAdding(false);}}><Copy size={13}/></button>
          <button type="button" aria-label={`${item.hidden ? 'Show' : 'Hide'} ${nameOf(item.id)}`} aria-pressed={!item.hidden} onClick={() => change(i, { hidden: item.hidden ? undefined : true })}>{item.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          <button type="button" aria-label={`Remove ${nameOf(item.id)}`} onClick={() => remove(i)}><X size={14} /></button>
        </div>;
      })}
    </div>}
    {choosing && <p className="artwork-library-hint" role="status">Pick an effect. It shows only in the area you chose.</p>}
    {look && isEditable(look) && !adding && <div className="artwork-effect-controls">
      <StudioRange label={look.id === 'area-clear' ? 'How much is erased' : look.id === 'area-fill' ? 'Fill strength' : 'Effect strength'} value={look.intensity ?? 100} onChange={intensity => change(index, { intensity })} />
      <div className="cx-look-choice"><span>Shows on</span><div className="artwork-level-choices" role="group" aria-label="Shows on">
        {isStyle(look) && <button type="button" aria-pressed={!look.area} onClick={() => { studio.setAreaEditing(null); change(index, { area: undefined }); }}>Whole picture</button>}
        <button type="button" aria-pressed={Boolean(look.area)} onClick={() => { studio.setTool('select'); studio.setAreaEditing({ id: element.id, look: index, area: look.area ?? { parts: [] } }); }}>{look.area ? 'Change area' : 'Part of it'}</button>
        {look.area && <button type="button" aria-pressed={Boolean(look.area.invert)} onClick={() => change(index, { area: { ...look.area!, invert: look.area!.invert ? undefined : true } })}>Swap sides</button>}
      </div></div>
      {look.id === 'area-fill' && <><StudioPaint label="Fill colour" allowGradients={false} value={look.inkColor ?? '#171717'} onChange={inkColor => change(index, { inkColor })} /><StudioRange label="Keep shading" value={look.detail ?? 0} onChange={detail => change(index, { detail })} /></>}
      {controls.some(control => control.key === 'shadowColor') && <div className="artwork-ink-tints" role="group" aria-label="Ink colours">{INK_TINTS.map(tint => <button key={tint.label} type="button" aria-pressed={look.shadowColor === tint.ink && look.highlightColor === tint.paper} onClick={() => change(index, { shadowColor: tint.ink, highlightColor: tint.paper })}><i style={{ background: `linear-gradient(135deg,${tint.ink} 50%,${tint.paper} 50%)` }} /><span>{tint.label}</span></button>)}</div>}
      {look.id === 'colour-field' && <ColourFieldPad value={look.field} onChange={field => change(index, { field })} />}
      {controls.filter(control => controlInUse(look.id, control.key, look as unknown as Record<string, unknown>)).map(control => {
        const set = (value: number | string) => change(index, { [control.key]: value });
        if (control.type === 'choice') return <div key={control.key} className="cx-look-choice"><span>{control.label}</span><div className="artwork-level-choices" role="group" aria-label={control.label}>{control.options.map(option => <button key={option.id} type="button" aria-pressed={(valueOf(control.key) ?? defaultOf(control)) === option.id} onClick={() => set(option.id)}>{option.label}</button>)}</div></div>;
        if (control.type === 'color') return <StudioPaint key={control.key} label={control.label} allowGradients={false} value={String(valueOf(control.key) ?? defaultOf(control))} onChange={set} />;
        const Field = ['amount', 'grain', 'fade'].includes(control.key) || materialControls(look.id) && control.min === 0 && control.max === 100 ? StudioRange : StudioNumber;
        return <Field key={control.key} label={control.label} value={Number(valueOf(control.key) ?? control.default)} min={control.min} max={control.max} step={control.step ?? 1} unit={control.suffix ?? ''} onChange={set} />;
      })}
      {RANDOM_MATERIALS.some(id => id === look.id) && <button type="button" className="studio-outline-action" onClick={() => change(index, { seed: ((look.seed ?? 7) + 1) >>> 0 })}>Randomise</button>}
    </div>}
    {last >= 0 && !choosing && <button type="button" className="studio-outline-action cx-looks__add" aria-pressed={adding} disabled={!adding && looks.length >= MAX_LOOKS} onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : <><Plus size={14} />{looks.length >= MAX_LOOKS ? `Up to ${MAX_LOOKS} effects` : 'Add another effect'}</>}</button>}
    <div className="artwork-library-controls"><MaterialSelect aria-label="Image effect category" value={group} onChange={event => setGroup(event.target.value)}>{[...Object.keys(LOOK_GROUPS), 'All'].map(item => <option key={item}>{item}</option>)}</MaterialSelect><button type="button" aria-label="Search image effects" aria-expanded={search} onClick={() => { setSearch(!search); setQuery(''); }}><Search size={16} /></button></div>
    {search && <label className="artwork-search"><Search size={14} /><input autoFocus aria-label="Find an image effect" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an effect…" /></label>}
    <div className="artwork-look-grid" role="region" aria-label="Image effects" tabIndex={0}>{filters.map(filter => <button key={filter.id} type="button" aria-label={adding ? `Add ${filter.label}` : `Apply ${filter.label}`} aria-pressed={current === filter.id} onClick={() => choose(filter.id)}><FilteredImage source={element.content} settings={{ id: filter.id, intensity: 100 }} alt="" thumbnail /><span>{filter.id === 'none' ? 'Original' : filter.label}{current === filter.id && <Check size={11} />}</span></button>)}</div>
    {!filters.length && <p className="artwork-library-hint">No effects match your search.</p>}
  </StudioFold></div>;
}
