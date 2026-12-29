import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, FlipHorizontal2, MousePointer2, PenLine, Shapes, Slice, Spline, Trash2, Undo2, X } from 'lucide-react';
import { MaterialSelect } from './MaterialSelect';
import { StudioColourControl } from './StudioColourControl';
import { StudioRange } from './StudioControls';
import { useResponsiveBuilder } from './responsiveBuilder';
import { SeamFinish } from '../../../features/panelling/SeamFinish';
import { SEAM_FINISHES, SEAM_FINISH_CATEGORIES, seamFinishCategory } from '../../../features/panelling/seamFinishCatalog';
import { seamPath } from '../../../features/panelling/panellingGeometry';
import { boxOf, canRemovePoint, dividePanel, insetAnchors, INSET_SHAPES, isClosedSeam, looseEnds, mergePanels, neighbours, panelIssues, panelsInsideSeam, pointKind, seamLength, seamPoints, stretchBow, type InsetShape, type PointKind } from '../../../features/panelling/panellingTools';
import { blockColours, colourIdeas, layoutParts, layoutSeams, layoutTag, PANEL_LAYOUTS, panelTwins, type LayoutPart, type PanelLayout } from '../../../features/panelling/panelLayouts';
import type { BoundaryLoop, PanelRegion, PanellingSeam } from '../../../features/panelling/panellingTypes';
import type { PanellingAction, PanellingCanvasSelection, PanellingDrawMode } from '../../../features/panelling/PanellingCanvas';
import './panelling-studio.css';
import './panelling-tools.css';

const AXIS = 1024;
const DRAW_TOOLS = [
  { id: 'slice', label: 'Slice', icon: Slice, hint: 'Drag across a piece to cut it in two.' },
  { id: 'points', label: 'Points', icon: PenLine, hint: 'Tap point to point, or drag to curve. It finishes on an edge, or on your first point.' },
  { id: 'freehand', label: 'Draw', icon: Spline, hint: 'Draw the line you want. It becomes a clean, editable curve.' },
  { id: 'shape', label: 'Shape', icon: Shapes, hint: 'Drag to place a shape. Turn it into a panel or an opening.' },
] as const;
const POINT_KINDS: { id: PointKind; label: string }[] = [{ id: 'corner', label: 'Corner' }, { id: 'smooth', label: 'Smooth' }, { id: 'balanced', label: 'Even' }, { id: 'independent', label: 'Free' }];

/** Shows the result while it is dragged and saves once, when it is let go. */
function LiveRange({ label, value, min, max, unit, step, onLive, onSave }: { label: string; value: number; min: number; max: number; unit?: string; step?: number; onLive: (value: number) => void; onSave: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null), latest = useRef<number | null>(null);
  const save = () => { if (latest.current === null) return; onSave(latest.current); latest.current = null; setDraft(null); };
  return <div onPointerUp={save} onPointerCancel={save} onKeyUp={save} onBlur={save}><StudioRange label={label} value={draft ?? value} min={min} max={max} step={step} unit={unit ?? ''} onChange={next => { latest.current = next; setDraft(next); onLive(next); }} /></div>;
}
function Distance({ label, value, unit, onSave }: { label: string; value: number; unit: string; onSave: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null), shown = value.toFixed(1).replace(/^-0\.0$/, '0.0');
  const save = () => { const next = Number(text?.replace(',', '.')); if (text !== null && text.trim() && Number.isFinite(next) && next !== Number(shown)) onSave(next); setText(null); };
  return <label className="pl-distance"><span>{label}</span><span><input inputMode="decimal" value={text ?? shown} onFocus={event => event.currentTarget.select()} onChange={event => setText(event.target.value)} onBlur={save} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') setText(null); }} /><i>{unit}</i></span></label>;
}
const loopPath = (loops: BoundaryLoop[]) => loops.map(loop => `M${loop.points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join('L')}Z`).join('');
function LayoutPicture({ part, seams }: { part: LayoutPart; seams: PanellingSeam[] }) {
  const box = boxOf(part.loops.flatMap(loop => loop.points)), pad = Math.max(box.width, box.height) * .06;
  return <svg viewBox={`${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`} aria-hidden="true"><path d={loopPath(part.loops)} fill="#fff" fillRule="evenodd" stroke="#a3a3a3" vectorEffect="non-scaling-stroke" />{seams.flatMap(seam => [<path key={seam.id} d={seamPath(seam.anchors)} />, ...(seam.mirrorLinked && !part.twin ? [<path key={seam.id + 'm'} d={seamPath(seam.anchors)} transform={`translate(${2 * AXIS} 0) scale(-1 1)`} />] : [])])}</svg>;
}
function PanelPicture({ panel, colour }: { panel: PanelRegion; colour: string }) {
  const box = boxOf(panel.points), size = Math.max(box.width, box.height, 1), pad = size * .08;
  return <svg viewBox={`${box.x + box.width / 2 - size / 2 - pad} ${box.y + box.height / 2 - size / 2 - pad} ${size + pad * 2} ${size + pad * 2}`} aria-hidden="true"><path d={panel.path} fill={panel.opening ? '#dededc' : colour} fillRule="evenodd" stroke="#737373" vectorEffect="non-scaling-stroke" strokeDasharray={panel.opening ? '3 2' : undefined} /></svg>;
}
function Section({ title, note, open = true, children }: { title: string; note?: ReactNode; open?: boolean; children: ReactNode }) {
  return <details open={open} className="material-section-disclosure"><summary>{title}{note !== undefined && <small>{note}</small>}</summary>{children}</details>;
}

export interface PanellingStudioInspectorProps {
  supported: boolean;
  view: 'front' | 'back';
  tool: 'pen' | 'select';
  drawMode?: PanellingDrawMode;
  shape?: InsetShape;
  mirror: boolean;
  drawing: boolean;
  boundaries?: BoundaryLoop[];
  /** The garment's own names for its pieces, by id. */
  names?: Record<string, string>;
  panels: PanelRegion[];
  seams: PanellingSeam[];
  selectedPanelId: string | null;
  selection: PanellingCanvasSelection | null;
  baseColour?: string;
  panelColours: Record<string, string>;
  cmPerUnit?: number;
  unit?: 'cm' | 'in';
  zipSeamIds?: string[];
  onTool: (tool: 'pen' | 'select') => void;
  onDrawMode?: (mode: PanellingDrawMode) => void;
  onShape?: (shape: InsetShape) => void;
  onMirror: (on: boolean) => void;
  onFinish: () => void;
  onCancel: () => void;
  onUndo: () => void;
  onRun?: (action: PanellingAction) => void;
  onSeams?: (seams: PanellingSeam[]) => void;
  onSeamChange?: (id: string, patch: Partial<PanellingSeam>) => void;
  onPanel: (id: string | null) => void;
  onColour: (id: string, colour: string) => void;
  onColours?: (colours: Record<string, string>) => void;
  onRenamePanel?: (id: string, name: string) => void;
  onOpening?: (ids: string[], open: boolean) => void;
  onHintPanel?: (id: string | null) => void;
  onFabric?: (id: string) => void;
  onDeletePanel?: (id: string) => void;
  onCopySide?: () => void;
  onZip?: (seam: PanellingSeam) => void;
  onRemoveZip?: (seam: PanellingSeam) => void;
  onStitching?: () => void;
  onShoulders?: () => void;
}

export function PanellingStudioInspector({ supported, view, tool, drawMode = 'slice', shape = 'circle', mirror, drawing, boundaries = [], names = {}, panels, seams, selectedPanelId, selection, baseColour = '#e6e6e4', panelColours, cmPerUnit, unit = 'cm', zipSeamIds = [], onTool, onDrawMode, onShape, onMirror, onFinish, onCancel, onUndo, onRun, onSeams, onSeamChange, onPanel, onColour, onColours, onRenamePanel, onOpening, onHintPanel, onFabric, onDeletePanel, onCopySide, onZip, onRemoveZip, onStitching, onShoulders }: PanellingStudioInspectorProps) {
  const responsive = useResponsiveBuilder();
  const run = (action: PanellingAction) => onRun?.(action);
  const scale = (cmPerUnit ?? 0) / (unit === 'in' ? 2.54 : 1), say = (units: number) => `${(units * scale).toFixed(1)} ${unit}`;
  const seam = seams.find(row => row.id === selection?.seamId), panel = panels.find(row => row.id === selectedPanelId);
  const labelOf = (row: PanelRegion) => (names[row.parentId] && row.label.startsWith(row.parentId + ' ') ? names[row.parentId] + row.label.slice(row.parentId.length) : row.label || 'Panel').replace(/\bpanel panel (\d+)$/i, 'panel $1');
  const colourOf = (row: PanelRegion) => panelColours[row.id] ?? row.fillOverride ?? panelColours[row.parentId] ?? baseColour;
  const divided = panels.filter(row => row.seamIds.length > 0);

  const [finishCategory, setFinishCategory] = useState<string>('essentials'), [allFinishes, setAllFinishes] = useState(false);
  useEffect(() => { if (seam) { setFinishCategory(seamFinishCategory(seam.finish ?? 'plain')); setAllFinishes(false); } }, [seam?.id]);
  const category = SEAM_FINISH_CATEGORIES.find(row => row.id === finishCategory) ?? SEAM_FINISH_CATEGORIES[0];
  const finishes = allFinishes ? SEAM_FINISHES : SEAM_FINISHES.filter(row => (category.finishes as readonly string[]).includes(row.id));

  const parts = useMemo(() => layoutParts(boundaries, names), [boundaries, names]);
  const [partId, setPartId] = useState(''), part = parts.find(row => row.id === partId) ?? parts[0];
  const layouts = useMemo(() => part ? PANEL_LAYOUTS.filter(row => row.kinds.includes(part.kind)).map(layout => ({ layout, seams: layoutSeams(layout, part, boundaries, AXIS) })).filter(row => row.seams.length) : [], [part, boundaries]);
  const [allLayouts, setAllLayouts] = useState(false), chosenLayout = (row: PanelLayout) => Boolean(part) && seams.some(item => item.layout === layoutTag(row.id, part!.id));
  // Six fit without scrolling; the one in use is always among them.
  const shownLayouts = allLayouts || layouts.length <= 6 ? layouts : layouts.filter((row, index) => index < 6 || chosenLayout(row.layout));
  const placeLayout = (layout: PanelLayout) => {
    if (!part) return;
    const tag = layoutTag(layout.id, part.id), rest = seams.filter(row => !row.layout?.endsWith('@' + part.id));
    onSeams?.(seams.some(row => row.layout === tag) ? rest : [...rest, ...layoutSeams(layout, part, boundaries, AXIS)]);
    onTool('select');
  };

  const [pieces, setPieces] = useState(2), [way, setWay] = useState<'across' | 'down' | 'slant'>('across');
  const [gap, setGap] = useState(2), [copies, setCopies] = useState(1), [round, setRound] = useState(0);
  useEffect(() => setRound(0), [selection?.anchorId, seam?.anchors.length]);
  const split = (row: PanelRegion) => {
    const linked = panelTwins(row, panels).length > 0;
    onSeams?.([...seams, ...dividePanel(row, pieces, way, 'Split').map(line => linked ? { ...line, mirrorLinked: true, mirrorGroupId: line.id } : line)]);
  };
  const toggleOpening = (...rows: PanelRegion[]) => onOpening?.(rows.flatMap(row => [row.id, ...panelTwins(row, panels).map(twin => twin.id)]), !rows.every(row => row.opening));
  const inside = seam ? panelsInsideSeam(seam, panels) : [], insideOpen = inside.length > 0 && inside.every(row => row.opening);
  const issues = useMemo(() => panelIssues(boundaries, seams, panels.filter(row => !row.opening), cmPerUnit), [boundaries, seams, panels, cmPerUnit]);
  const ideas = useMemo(() => colourIdeas(baseColour), [baseColour]);
  const chooseDraw = (mode: PanellingDrawMode) => { onDrawMode?.(mode); onTool('pen'); if (window.matchMedia('(max-width:767px)').matches) responsive.setInspectorSnap('peek'); };
  const active = DRAW_TOOLS.find(row => row.id === drawMode)!;

  // The row can go away while it is pointed at, so the highlight on the garment is cleared here.
  const focused = tool === 'select' && (Boolean(seam && selection) || Boolean(panel));
  // What was picked starts at its top; going back returns to the same place in the list.
  const root = useRef<HTMLDivElement>(null), listScroll = useRef(0);
  useLayoutEffect(() => {
    let box = root.current?.parentElement ?? null;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (!box || box === document.documentElement || box === document.body) return;
    if (!focused) { box.scrollTop = listScroll.current; return; }
    box.scrollTop = 0;
  }, [focused, selectedPanelId, selection?.seamId]);
  useEffect(() => { onHintPanel?.(null); return () => onHintPanel?.(null); }, [focused, tool, view]);

  if (!supported) return <div className="materials-editor panelling-studio"><header className="materials-heading"><h2>Seams &amp; panelling</h2></header><p className="material-notice">Panelling isn’t available for this garment yet.</p></div>;

  const anchor = seam?.anchors.find(row => row.id === selection?.anchorId), closed = Boolean(seam && isClosedSeam(seam));
  const scope = selection?.whole ? 'seam' : selection?.segmentIndex !== undefined ? 'section' : 'point';
  const several = (selection?.also?.length ?? 0) + 1, loose = seam ? looseEnds(seam, boundaries, seams).length > 0 : false;
  const top = garmentTop(boundaries);
  // Picking something shows only what can be done with it. While drawing, the page stays put.
  const focus = focused;

  return <div ref={root} className="materials-editor panelling-studio" onPointerDownCapture={event => { if (focused) return; let box: HTMLElement | null = event.currentTarget; while (box && !box.scrollTop) box = box.parentElement; listScroll.current = box?.scrollTop ?? 0; }}>
    {!focus && <header className="materials-heading"><h2>Seams &amp; panelling</h2><p>{view === 'front' ? 'Front' : 'Back'} · {divided.length ? `${divided.length} ${divided.length === 1 ? 'panel' : 'panels'}` : 'No panels yet'}</p></header>}

    {focus ? <button type="button" className="pl-back" onClick={() => { run({ do: 'clear' }); onPanel(null); }}><ArrowLeft size={14} />All panels</button> : <Section title="Create">
      <div className="pl-tools" role="group" aria-label="Panelling tools">
        {DRAW_TOOLS.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={tool === 'pen' && drawMode === id} onClick={() => chooseDraw(id)}><Icon size={18} />{label}</button>)}
        <button type="button" aria-pressed={tool === 'select'} onClick={() => onTool('select')}><MousePointer2 size={18} />Edit</button>
      </div>
      {tool === 'pen' && drawMode === 'shape' && <div className="pl-shapes" role="group" aria-label="Shape">{INSET_SHAPES.map(row => <button type="button" key={row.id} aria-label={row.label} aria-pressed={shape === row.id} onClick={() => onShape?.(row.id)}><svg viewBox="0 0 32 32" aria-hidden="true"><path d={seamPath(insetAnchors(row.id, { x: 5, y: 5, width: 22, height: 22 }))} /></svg></button>)}</div>}
      <p className="pl-note">{tool === 'pen' ? active.hint : 'Pick a seam, a point or a panel on the garment.'}</p>
      {drawing && <div className="pl-row"><button type="button" className="pl-main" onClick={onFinish}><Check size={14} />Finish</button><button type="button" onClick={onUndo}><Undo2 size={14} />Last point</button><button type="button" onClick={onCancel}><X size={14} />Cancel</button></div>}
      <button type="button" role="switch" aria-checked={mirror} className="patch-switch-row" onClick={() => onMirror(!mirror)}><span><FlipHorizontal2 size={14} />Mirror what I draw</span><i /></button>
    </Section>}

    {focus && seam && selection && <Section title={several > 1 ? `${several} points` : seam.label} note={cmPerUnit ? say(seamLength(seam)) : undefined}>
      <div className="pl-segments" role="group" aria-label="What to edit">
        <button type="button" aria-pressed={scope !== 'seam'} onClick={() => run({ do: 'scope', whole: false })}>{scope === 'section' ? 'Section' : 'Point'}</button>
        <button type="button" aria-pressed={scope === 'seam'} onClick={() => run({ do: 'scope', whole: true })}>Whole seam</button>
      </div>
      {inside.length > 0 && onOpening && <button type="button" className={insideOpen ? 'pl-wide' : 'pl-main pl-wide'} onClick={() => toggleOpening(...inside)}>{insideOpen ? 'Close opening' : 'Make an opening'}</button>}
      {loose && <button type="button" className="pl-wide" onClick={() => run({ do: 'reach' })}>Reach the edge</button>}

      {scope === 'point' && anchor && <>
        <div className="pl-kinds" role="group" aria-label="Point type">{POINT_KINDS.map(row => <button type="button" key={row.id} aria-pressed={pointKind(anchor) === row.id} onClick={() => run({ do: 'kind', kind: row.id })}><svg viewBox="0 0 44 24" aria-hidden="true">{row.id === 'corner' ? <><path d="M4 20 22 6 40 20" /><rect x="18.5" y="2.5" width="7" height="7" /></> : row.id === 'smooth' ? <><path d="M4 20Q10 6 22 6T40 20" /><circle cx="22" cy="6" r="3.6" /></> : row.id === 'balanced' ? <><path d="M4 20C8 6 14 6 22 6S36 6 40 20" /><path d="M10 6H34" strokeWidth=".8" /><circle cx="22" cy="6" r="3.6" /><circle cx="22" cy="6" r="1" /></> : <><path d="M4 20Q14 16 22 6 32 2 40 20" /><path d="m22 1.5 4.5 4.5-4.5 4.5L17.5 6Z" /></>}</svg>{row.label}</button>)}</div>
        {seamPoints(seam).length > 1 && <button type="button" role="switch" aria-checked={Boolean(selection.picking)} className="patch-switch-row" onClick={() => run({ do: 'several' })}><span>{selection.picking ? 'Tap points on the garment' : several > 1 ? 'Drag one to move them all' : 'Pick several points'}</span><i /></button>}
        {several === 1 && canRemovePoint(seam, anchor.id) && pointKind(anchor) === 'corner' && <LiveRange label="Round corner" value={round} min={0} max={100} onLive={value => { setRound(value); run({ do: 'round', amount: value * 2, live: true }); }} onSave={value => value ? run({ do: 'round', amount: value * 2 }) : run({ do: 'settle' })} />}
        {several === 1 && cmPerUnit && <div className="pl-pair"><Distance label="From centre" unit={unit} value={(anchor.x - AXIS) * scale} onSave={value => run({ do: 'place', x: AXIS + value / scale })} /><Distance label="From top" unit={unit} value={(anchor.y - top) * scale} onSave={value => run({ do: 'place', y: top + value / scale })} /></div>}
        <div className="pl-row"><button type="button" onClick={() => run({ do: 'level' })}>{several > 1 ? 'Line up level' : 'Level'}</button><button type="button" onClick={() => run({ do: 'upright' })}>{several > 1 ? 'Line up upright' : 'Upright'}</button><button type="button" onClick={() => run({ do: 'centre' })}>Centre</button></div>
        <div className="pl-row"><button type="button" onClick={() => run({ do: 'step', by: -1 })}>Previous</button><button type="button" onClick={() => run({ do: 'step', by: 1 })}>Next</button><button type="button" disabled={several > 1 || !canRemovePoint(seam, anchor.id)} onClick={() => run({ do: 'split' })}>Split here</button><button type="button" disabled={!canRemovePoint(seam, anchor.id)} onClick={() => run({ do: 'remove-point' })}>Remove</button></div>
      </>}

      {scope === 'section' && <>
        <LiveRange label="Bend" value={Math.round(stretchBow(seam, selection.segmentIndex!))} min={-100} max={100} onLive={percent => run({ do: 'bow', percent, live: true })} onSave={percent => run({ do: 'bow', percent })} />
        <div className="pl-row"><button type="button" onClick={() => run({ do: 'curve' })}>Curve</button><button type="button" disabled={!selection.hasCurve} onClick={() => run({ do: 'straighten' })}>Straighten</button><button type="button" onClick={() => run({ do: 'level' })}>Level</button><button type="button" onClick={() => run({ do: 'upright' })}>Upright</button></div>
        <div className="pl-inline"><span>Add points</span><div className="pl-row">{[1, 2, 3].map(count => <button type="button" key={count} aria-label={`Add ${count} even points`} onClick={() => run({ do: 'points', count })}>{count}</button>)}</div></div>
      </>}

      {scope === 'seam' && <>
        <p className="pl-note">Drag to move, corners to resize, the top handle to turn.</p>
        <div className="pl-row"><button type="button" onClick={() => run({ do: 'centre' })}>Centre</button><button type="button" onClick={() => run({ do: 'copy' })}>Duplicate</button></div>
        <div className="pl-row"><button type="button" onClick={() => run({ do: 'smooth' })}>Smooth</button><button type="button" onClick={() => run({ do: 'straight' })}>Straight</button><button type="button" disabled={seamPoints(seam).length < 4} onClick={() => run({ do: 'simplify' })}>Fewer points</button></div>
        <details className="pl-more"><summary>Turn &amp; flip</summary><div className="pl-row"><button type="button" onClick={() => run({ do: 'turn', degrees: -15 })}>−15°</button><button type="button" onClick={() => run({ do: 'turn', degrees: 15 })}>+15°</button><button type="button" onClick={() => run({ do: 'flip', way: 'across' })}>Flip ↔</button><button type="button" onClick={() => run({ do: 'flip', way: 'down' })}>Flip ↕</button></div></details>
        {cmPerUnit && <details className="pl-more" onToggle={event => { if (!event.currentTarget.open) run({ do: 'settle' }); }}><summary>Parallel copies</summary><LiveRange label="Distance apart" value={gap} min={-12} max={12} step={.5} unit={unit} onLive={value => { setGap(value); if (value) run({ do: 'parallel', gap: value / scale, count: copies, live: true }); }} onSave={value => { setGap(value); run({ do: 'settle' }); }} />
          <div className="pl-inline"><span>How many</span><div className="pl-row">{[1, 2, 3, 4].map(count => <button type="button" key={count} aria-pressed={copies === count} onClick={() => setCopies(count)}>{count}</button>)}</div></div>
          <button type="button" className="pl-main pl-wide" disabled={!gap} onClick={() => run({ do: 'parallel', gap: gap / scale, count: copies })}>Add {copies === 1 ? 'copy' : `${copies} copies`}</button></details>}
      </>}
      <button type="button" role="switch" aria-checked={Boolean(seam.mirrorLinked)} className="patch-switch-row" onClick={() => run({ do: 'mirror' })}><span><FlipHorizontal2 size={14} />Mirrored</span><i /></button>
      <button type="button" className="pl-delete" onClick={() => run({ do: 'delete' })}><Trash2 size={14} />Delete seam</button>
    </Section>}

    {focus && seam && onSeamChange && <Section open={false} title="Join & finish" note={SEAM_FINISHES.find(row => row.id === (seam.finish ?? 'plain'))?.label}>
      <label className="panelling-finish-field">Seam name<input value={seam.label} onChange={event => onSeamChange(seam.id, { label: event.target.value })} /></label>
      <div className="panelling-finish-browser"><MaterialSelect aria-label="Seam finish category" value={finishCategory} onChange={event => { setFinishCategory(event.target.value); setAllFinishes(false); }}>{SEAM_FINISH_CATEGORIES.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</MaterialSelect><button type="button" aria-expanded={allFinishes} onClick={() => setAllFinishes(on => !on)}>{allFinishes ? 'Show less' : 'More finishes'}</button></div>
      <div className="panelling-finish-grid" role="group" aria-label="Seam finish">{finishes.map(({ id, label, description }) => <button type="button" key={id} aria-pressed={(seam.finish ?? 'plain') === id} onClick={() => onSeamChange(seam.id, { finish: id })}><svg viewBox="0 0 100 30" aria-hidden="true"><SeamFinish seam={{ id: 'preview', label, construction: 'standard', finish: id, finishWidth: 2, threadColour: '#404040', seamColour: '#c4c4c4', anchors: [{ id: 'a', x: 5, y: 22, outgoing: { x: 35, y: 1 } }, { id: 'b', x: 95, y: 10, incoming: { x: 65, y: 1 } }] }} /></svg><span>{label}</span><small>{description}</small></button>)}</div>
      <StudioColourControl title="Thread / seam colour" value={seam.threadColour ?? '#141414'} onChange={threadColour => onSeamChange(seam.id, { threadColour })} />
      {['piping', 'binding', 'taped', 'raw', 'exposed', 'lapped', 'mesh'].includes(seam.finish ?? '') && <StudioColourControl title="Edge / binding colour" value={seam.seamColour ?? '#a3a3a3'} onChange={seamColour => onSeamChange(seam.id, { seamColour })} />}
      {seam.finish && seam.finish !== 'plain' && <><StudioRange label="Width" value={seam.finishWidth ?? 2} min={.5} max={8} step={.5} unit="" onChange={finishWidth => onSeamChange(seam.id, { finishWidth })} /><StudioRange label="Stitch spacing" value={seam.stitchLength ?? 3} min={1} max={12} unit="" onChange={stitchLength => onSeamChange(seam.id, { stitchLength })} /></>}
      {onSeams && seams.length > 1 && <button type="button" className="pl-wide" onClick={() => onSeams(seams.map(row => ({ ...row, finish: seam.finish, threadColour: seam.threadColour, seamColour: seam.seamColour, finishWidth: seam.finishWidth, stitchLength: seam.stitchLength })))}>Use this finish on every seam</button>}
      {onZip && !closed && <button type="button" className="panelling-zip-action" onClick={() => onZip(seam)}>Create zip along this path</button>}
      {onRemoveZip && zipSeamIds.includes(seam.id) && <button type="button" className="panelling-remove-zip" onClick={() => onRemoveZip(seam)}><Trash2 size={14} />Remove zip<span>Keep this seam and its panels</span></button>}
    </Section>}

    {focus && panel && !seam && <Section title={labelOf(panel)} note={cmPerUnit ? `${say(boxOf(panel.points).width)} × ${say(boxOf(panel.points).height)}` : undefined}>
      {panel.seamIds.length > 0 && onRenamePanel && <PanelName key={panel.id} name={labelOf(panel)} onSave={name => onRenamePanel(panel.id, name)} />}
      {!panel.opening && <StudioColourControl title="Panel colour" value={colourOf(panel)} onChange={colour => onColour(panel.id, colour)} />}
      {!panel.opening && onFabric && <button type="button" className="pl-wide" onClick={() => onFabric(panel.id)}>Choose fabric</button>}
      {panel.seamIds.length > 0 && onOpening && <button type="button" role="switch" aria-checked={Boolean(panel.opening)} className="patch-switch-row pl-opening" onClick={() => toggleOpening(panel)}><span>Opening<small>{panel.opening ? 'The inside of the garment shows' : 'Cut this panel out'}</small></span><i /></button>}
      {onSeams && <details className="pl-more"><summary>Split this panel</summary><div className="pl-inline"><span>Into</span><div className="pl-row">{[2, 3, 4].map(count => <button type="button" key={count} aria-pressed={pieces === count} onClick={() => setPieces(count)}>{count}</button>)}</div></div>
        <div className="pl-row">{(['across', 'down', 'slant'] as const).map(id => <button type="button" key={id} aria-pressed={way === id} onClick={() => setWay(id)}>{id === 'across' ? 'Stacked' : id === 'down' ? 'Side by side' : 'Diagonal'}</button>)}</div><button type="button" className="pl-main pl-wide" onClick={() => split(panel)}>Split into {pieces}</button></details>}
      {onSeams && neighbours(panel, panels).length > 0 && <details className="pl-more pl-merge"><summary>Merge with a neighbour</summary>{neighbours(panel, panels).map(row => <button type="button" key={row.id} onClick={() => { onSeams(mergePanels(seams, panel, row, AXIS)); onPanel(null); }}><PanelPicture panel={row} colour={colourOf(row)} />{labelOf(row)}</button>)}</details>}
      {panel.seamIds.length > 0 && onDeletePanel && <button type="button" className="pl-delete" onClick={() => onDeletePanel(panel.id)}><Trash2 size={14} />Remove this panel’s seams</button>}
    </Section>}

    {!focus && part && onSeams && <Section title="Ready-made" note={`${layouts.length} for ${part.label.toLowerCase()}`}>
      {parts.length > 1 && <MaterialSelect aria-label="Piece to divide" value={part.id} onChange={event => setPartId(event.target.value)}>{parts.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</MaterialSelect>}
      <div className="pl-layouts" role="group" aria-label="Ready-made panels">{shownLayouts.map(row => <button type="button" key={row.layout.id} aria-pressed={chosenLayout(row.layout)} onClick={() => placeLayout(row.layout)}><LayoutPicture part={part} seams={row.seams} />{row.layout.label}</button>)}</div>
      {layouts.length > 6 && <button type="button" className="pl-wide" aria-expanded={allLayouts} onClick={() => setAllLayouts(on => !on)}>{allLayouts ? 'Show fewer' : `Show all ${layouts.length}`}</button>}
    </Section>}

    {!focus && <Section title="Panels" note={divided.length || undefined}>
      {divided.length ? <div className="panelling-panel-list">{divided.map(row => <div className="panelling-panel-row" data-selected={selectedPanelId === row.id} key={row.id} onPointerEnter={() => onHintPanel?.(row.id)} onPointerLeave={() => onHintPanel?.(null)}>
        <button type="button" className="panelling-panel-select" aria-pressed={selectedPanelId === row.id} onClick={() => { onTool('select'); onPanel(row.id); }}><PanelPicture panel={row} colour={colourOf(row)} /><span>{labelOf(row)}{row.opening && <small>Opening</small>}</span></button>
        {!row.opening && <StudioColourControl material compact title={`Edit ${labelOf(row)} colour`} value={colourOf(row)} onOpen={() => { onTool('select'); onPanel(row.id); }} onChange={colour => onColour(row.id, colour)} />}
      </div>)}</div> : <p className="pl-note">Slice a piece or pick a ready-made layout.</p>}
      {issues.length > 0 && <ul className="pl-issues">{issues.map(issue => <li key={issue.id}><button type="button" onClick={() => { onTool('select'); if (issue.panelId) onPanel(issue.panelId); }}>{issue.text}</button></li>)}</ul>}
    </Section>}

    {!focus && divided.length > 1 && onColours && <Section title="Colour ideas">
      <div className="pl-ideas" role="group" aria-label="Colour ideas">{ideas.map(idea => <button type="button" key={idea.id} onClick={() => onColours(blockColours(divided.filter(row => !row.opening), idea.colours))}><span>{idea.colours.map((colour, index) => <i key={index} style={{ background: colour }} />)}</span>{idea.label}</button>)}</div>
    </Section>}

    {!focus && seams.length > 0 && onCopySide && <button type="button" className="pl-wide" onClick={onCopySide}>Copy panels to the {view === 'front' ? 'back' : 'front'}</button>}
    {!focus && (onShoulders || onStitching) && <div className="pl-row pl-links">{onShoulders && <button type="button" onClick={onShoulders}>Shoulders</button>}{onStitching && <button type="button" onClick={onStitching}>Stitching</button>}</div>}
  </div>;
}
const garmentTop = (boundaries: BoundaryLoop[]) => boundaries.length ? Math.min(...boundaries.filter(loop => loop.surfaceId === 'base').flatMap(loop => loop.points.map(point => point.y)), ...(boundaries.some(loop => loop.surfaceId === 'base') ? [] : boundaries.flatMap(loop => loop.points.map(point => point.y)))) : 0;
function PanelName({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name), save = () => { if (text.trim() !== name) onSave(text.trim()); };
  useEffect(() => setText(name), [name]);
  return <label className="panelling-finish-field">Name<input value={text} maxLength={40} onChange={event => setText(event.target.value)} onBlur={save} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>;
}
