import { memo, useId, useMemo } from 'react';
import { Check, Copy, Eye, EyeOff, PenLine, Spline, Trash2 } from 'lucide-react';
import { TSHIRT_STITCH_OPTIONS, type StitchSettings, type StitchStyle, type TshirtStitching } from '../../../data/tshirtStitching';
import { sewnInk, sewnScale, smoothRow } from '../../../data/sewnStitch';
import { constructionColor } from '../../../lib/tshirtSvgUtils';
import { normaliseStitchLines, type StitchLine } from '../../../data/stitchLines';
import { MaterialSelect } from './MaterialSelect';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import './stitching-construction.css';
import './wash-studio.css';

export const STITCH_TYPES = TSHIRT_STITCH_OPTIONS.map(option => ({ id: option.value as StitchStyle, name: option.label as string, description: option.hint as string }));
const MATERIALS = { 'core-poly': 'Core-spun polyester', cotton: 'Cotton', polyester: 'Polyester', nylon: 'Nylon' } as const;
const SAMPLE = [{ x: 10, y: 32 }, { x: 75, y: 28 }, { x: 140, y: 32 }];

/** A close look at the stitch, sewn by the same engine as the garment, on its own cloth and thread colours. */
export const StitchSample = memo(function StitchSample({ settings, colour = '#667785', fabric = '#f1f0eb' }: { settings: StitchSettings; colour?: string; fabric?: string }) {
  const id = useId(), style = settings.style ?? 'standard', key = JSON.stringify(settings), own = constructionColor(fabric, settings.color ?? colour), second = settings.color2 && constructionColor(fabric, settings.color2);
  const ink = useMemo(() => {
    if (style === 'none') return '';
    if (style === 'piping') { const d = 'M10 32Q75 26 140 32', w = (settings.pipingWidthMm ?? 2) * 2.4; return `<g fill="none" stroke-linecap="round"><path d="${d}" stroke="#000" stroke-opacity=".3" stroke-width="${w + 1.6}"/><path d="${d}" stroke="${own}" stroke-width="${w}"/><path d="${d}" stroke="#fff" stroke-opacity=".35" stroke-width="${w * .22}"/></g>`; }
    const k = sewnScale(style) * .9, drawn = sewnInk(smoothRow(SAMPLE.map(p => ({ x: p.x * k, y: p.y * k }))), settings, own, { colour2: second });
    return `<g transform="scale(${1 / k})">${drawn.sewn}${drawn.loose}</g>`;
  }, [key, own, second, style]);
  return <svg viewBox="0 0 150 60" className="st-sample" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><filter id={id + 'w'}><feTurbulence type="fractalNoise" baseFrequency=".9 .5" numOctaves="2"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .16 0"/></filter></defs>
    <rect width="150" height="60" fill={fabric}/><rect width="150" height="60" filter={`url(#${id}w)`}/><g dangerouslySetInnerHTML={{ __html: ink }}/></svg>;
});

export function StitchSlide({ label, value, onChange, min, max, step = 1, unit }: { label: string; value: number; onChange: (value: number) => void; min: number; max: number; step?: number; unit: string }) {
  return <label className="ws-slide"><span>{label}</span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))}/><output>{value}{unit}</output></label>;
}
export function StitchSwitch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} className="ws-switch" onClick={() => onChange(!on)}><span><strong>{label}</strong>{hint && <small>{hint}</small>}</span><i aria-hidden="true"/></button>;
}

/** Stitch, thread and finish for whatever is being edited: the garment, one seam or one drawn line. */
export function StitchSetup({ value, colour, fabric, onPatch, allowNone = true, inherited, onDragStyle }: {
  value: StitchSettings; colour: string; fabric: string; onPatch: (patch: StitchSettings) => void; allowNone?: boolean; inherited?: boolean; onDragStyle?: (style: StitchStyle) => StitchSettings;
}) {
  const style = value.style ?? 'standard', current = STITCH_TYPES.find(type => type.id === style) ?? STITCH_TYPES[0], own = value.color ?? colour, sewn = style !== 'none' && style !== 'piping';
  return <>
    <details className="stitch-section" open><summary><span>Stitch</span><small>{current.name}</small></summary>
      <div className="ws-grid ws-fades" role="group" aria-label="Stitch type">{STITCH_TYPES.filter(type => allowNone || type.id !== 'none').map(type => <button key={type.id} type="button" aria-pressed={style === type.id} onClick={() => onPatch({ style: type.id, ...((type.id === 'sashiko') !== (style === 'sashiko') ? { density: type.id === 'sashiko' ? 6 : 10 } : {}) })}
        draggable={Boolean(onDragStyle)} onDragStart={event => { if (!onDragStyle) return; event.dataTransfer.setData('application/x-ceriga-stitch', JSON.stringify(onDragStyle(type.id))); event.dataTransfer.effectAllowed = 'copy'; }}>
        <StitchSample settings={{ style: type.id, color: own, color2: value.color2 }} fabric={fabric}/><span>{type.id === 'none' ? 'None' : type.name}</span>{style === type.id && <Check className="ws-tick" size={12}/>}</button>)}</div>
      <p className="ws-note">{current.description}</p>
    </details>
    {style !== 'none' && <details className="stitch-section" open><summary><span>Thread</span><small>{MATERIALS[value.material ?? 'core-poly']}</small></summary>
      <div className="ws-controls">
        <div className="ws-colours"><span>Colour</span><div><AdvancedColorPopover value={own} onChange={color => onPatch({ color })}><button type="button" className="st-colour" aria-label="Thread colour" style={{ background: own }}/></AdvancedColorPopover>
          {sewn && <AdvancedColorPopover value={value.color2 ?? '#ffffff'} onChange={color2 => onPatch({ color2 })}><button type="button" className={`st-colour${value.color2 ? '' : ' st-colour-empty'}`} aria-label="Second thread colour" style={value.color2 ? { background: value.color2 } : undefined}>{!value.color2 && '+'}</button></AdvancedColorPopover>}
          {sewn && value.color2 && <button type="button" className="st-clear" onClick={() => onPatch({ color2: undefined })}>One colour</button>}
          {inherited && value.color && <button type="button" className="st-clear" onClick={() => onPatch({ color: undefined })}>Match garment thread</button>}</div></div>
        {style === 'piping' ? <StitchSlide label="Cord width" min={.5} max={8} step={.5} unit=" mm" value={value.pipingWidthMm ?? 2} onChange={pipingWidthMm => onPatch({ pipingWidthMm })}/>
          : <StitchSlide label="Thickness" min={50} max={250} step={10} unit="%" value={Math.round((value.weight ?? 1) * { fine: .8, regular: 1, heavy: 1.35 }[value.thread ?? 'regular'] * 10) * 10} onChange={next => onPatch({ weight: next / 100, thread: 'regular' })}/>}
        {sewn && <div className="ws-chips" role="group" aria-label="Thread finish">{(['matte', 'shiny'] as const).map(sheen => <button key={sheen} type="button" aria-pressed={(value.sheen ?? 'matte') === sheen} onClick={() => onPatch({ sheen })}>{sheen === 'matte' ? 'Matte' : 'Shiny'}</button>)}</div>}
        <MaterialSelect aria-label="Thread material" value={value.material ?? 'core-poly'} onChange={event => onPatch({ material: event.target.value as StitchSettings['material'] })}>{Object.entries(MATERIALS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</MaterialSelect>
      </div></details>}
    {sewn && <details className="stitch-section"><summary><span>Spacing and ends</span><small>{value.density ?? 10} per inch</small></summary>
      <StitchSample settings={{ ...value, color: own }} fabric={fabric}/>
      <div className="ws-controls"><StitchSlide label="Per inch" min={4} max={14} unit="" value={value.density ?? 10} onChange={density => onPatch({ density })}/>
        {['double', 'triple', 'coverstitch', 'flatlock', 'sashiko'].includes(style) && <StitchSlide label="Row gap" min={3} max={10} step={.5} unit=" mm" value={value.spacingMm ?? 6} onChange={spacingMm => onPatch({ spacingMm })}/>}
        <StitchSwitch label="Bartacks" hint="Dense stitching that locks both ends." on={Boolean(value.bartacks)} onChange={bartacks => onPatch({ bartacks })}/>
        <StitchSwitch label="Loose thread ends" hint="Uncut tails, for a raw look." on={Boolean(value.looseEnds)} onChange={looseEnds => onPatch({ looseEnds })}/></div>
    </details>}
    <details className="stitch-section"><summary><span>Notes for the factory</span></summary><textarea aria-label="Stitch notes" placeholder="Anything else they should know" value={value.notes ?? ''} onChange={event => onPatch({ notes: event.target.value })}/></details>
  </>;
}

export type StitchLineState = { lineId: string | null; onLine: (id: string | null) => void; drawing: 'free' | 'points' | null; onDrawing: (mode: 'free' | 'points' | null) => void };
/** Draw stitching anywhere, on any garment, uploaded ones included. */
export function StitchLinesSection({ stitching, onChange, state, colour, fabric }: { stitching: TshirtStitching; onChange: (value: TshirtStitching) => void; state: StitchLineState; colour: string; fabric: string }) {
  const lines = normaliseStitchLines(stitching.lines), set = (next: StitchLine[]) => onChange({ ...stitching, lines: next }), { drawing } = state;
  return <details className="stitch-section" open><summary><span>Your own stitching</span><small>{lines.length ? `${lines.length} drawn` : 'Draw it anywhere'}</small></summary>
    <div className="st-draw" role="group" aria-label="Draw stitching"><button type="button" aria-pressed={drawing === 'free'} onClick={() => state.onDrawing(drawing === 'free' ? null : 'free')}><PenLine size={14}/>Draw freely</button>
      <button type="button" aria-pressed={drawing === 'points'} onClick={() => state.onDrawing(drawing === 'points' ? null : 'points')}><Spline size={14}/>Place points</button></div>
    {drawing && <p className="ws-note" role="status">{drawing === 'free' ? 'Draw on the garment. End where you started to close the shape.' : 'Click to add points. Click the last one again to finish, or the first to close the shape.'}</p>}
    {lines.length > 0 && <ul className="ws-layers st-lines">{lines.map((line, index) => <li key={line.id} data-selected={line.id === state.lineId || undefined} data-hidden={line.hidden || undefined}>
      <button type="button" className="ws-layer-name" aria-pressed={line.id === state.lineId} onClick={() => { state.onDrawing(null); state.onLine(line.id === state.lineId ? null : line.id); }}><StitchSample settings={{ ...line.settings, color: line.settings.color ?? colour }} fabric={fabric}/>
        <span><strong>Line {index + 1}</strong><small>{STITCH_TYPES.find(type => type.id === (line.settings.style ?? 'standard'))?.name}, {line.view === 'both' ? 'front and back' : line.view}</small></span></button>
      <button type="button" aria-label="Duplicate line" onClick={() => { const copy = { ...structuredClone(line), id: crypto.randomUUID(), points: line.points.map(p => ({ x: p.x + .03, y: p.y + .03 })) }; set([...lines, copy]); state.onLine(copy.id); }}><Copy size={14}/></button>
      <button type="button" aria-label={line.hidden ? 'Show line' : 'Hide line'} onClick={() => set(lines.map(item => item.id === line.id ? { ...item, hidden: !item.hidden } : item))}>{line.hidden ? <EyeOff size={14}/> : <Eye size={14}/>}</button>
      <button type="button" aria-label="Remove line" onClick={() => { set(lines.filter(item => item.id !== line.id)); if (line.id === state.lineId) state.onLine(null); }}><Trash2 size={14}/></button></li>)}</ul>}
  </details>;
}
/** Shape options for the drawn line being edited. */
export function StitchLineShape({ line, onChange }: { line: StitchLine; onChange: (line: StitchLine) => void }) {
  return <div className="ws-controls st-shape"><p className="ws-note">Drag the line or its points on the garment. Small dots add a point, Delete removes one.</p>
    <div className="ws-chips" role="group" aria-label="Line shape"><button type="button" aria-pressed={!line.straight} onClick={() => onChange({ ...line, straight: false })}>Curved</button><button type="button" aria-pressed={Boolean(line.straight)} onClick={() => onChange({ ...line, straight: true })}>Straight</button>
      {line.points.length > 2 && <button type="button" aria-pressed={Boolean(line.closed)} onClick={() => onChange({ ...line, closed: !line.closed })}>Closed shape</button>}</div>
    <div className="ws-chips" role="group" aria-label="Line side">{(['front', 'back', 'both'] as const).map(view => <button key={view} type="button" aria-pressed={line.view === view} onClick={() => onChange({ ...line, view })}>{view === 'both' ? 'Both sides' : view === 'front' ? 'Front' : 'Back'}</button>)}</div>
    <StitchSwitch label="Mirror on the other side" on={Boolean(line.mirror)} onChange={mirror => onChange({ ...line, mirror })}/></div>;
}
