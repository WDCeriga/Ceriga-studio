import {LabelFoldFinish} from './LabelFoldFinish';
import { LabelCanvasGuides, LabelGuidesToggle } from './shell/LabelCanvasGuides';
import {shapePathData} from '../../lib/shapeGeometry';
import {EmbeddedSurfaceArtworkEditor} from './SurfaceArtworkEditor';
import {readLabelSurface,saveLabelSurface} from '../../lib/surfaceMigration';
import {useResponsiveBuilder} from './shell/responsiveBuilder';
import {GarmentViewSwitch} from './shell/GarmentViewSwitch';
import {StudioArtworkPreview} from './StudioArtworkPreview';
import type {DesignElement as StudioDesignElement} from './PrintStudioEditor';
import {useStudioWorkflow} from './shell/StudioWorkflow';
import {CanvasZoom} from './shell/CanvasZoom';
import {labelCameraFrame,labelCameraScale} from '../../data/labelGeometry';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Maximize, Minus, Plus, RotateCcw } from 'lucide-react';
import { normalizeLabel, isInteriorLabel, labelSpecification, LABEL_POSITIONS, type GarmentLabel } from '../../data/garmentLabels';
import { TshirtSvgPreview, type TshirtSvgPreviewProps } from './TshirtSvgPreview';
import { LabelArtwork, CareInstructionSample, showsCareSample } from './LabelArtwork';
import type { LabelFocus } from './GarmentLabelOverlay';

export function labelPlacementSheet(root: HTMLElement, labels: GarmentLabel[], surface: string) {
  const overlay = root.querySelector<SVGSVGElement>('[data-garment-label-overlay]');
  const canvas = overlay?.parentElement;
  const screen = overlay?.getScreenCTM();
  if (!canvas || !screen) throw new Error('Garment preview is not ready');
  const toCanvas = new DOMMatrix([screen.a, screen.b, screen.c, screen.d, screen.e, screen.f]).inverse();
  const namespace = 'http://www.w3.org/2000/svg';
  const output = document.createElementNS(namespace, 'svg');
  output.setAttribute('viewBox', '0 0 2048 2048');
  output.setAttribute('width', '2048'); output.setAttribute('height', '2048');
  const title = document.createElementNS(namespace, 'title'); title.textContent = `Label placement - ${surface}`; output.append(title);
  const metadata = document.createElementNS(namespace, 'metadata');
  metadata.textContent = JSON.stringify({ surface, labels: labels.map(labelSpecification) }); output.append(metadata);
  const sources = Array.from(canvas.querySelectorAll<SVGSVGElement>('svg')).filter(source => !source.parentElement?.closest('svg'));
  const order = (source: SVGSVGElement) => {
    let child: Element = source;
    while (child.parentElement && child.parentElement !== canvas) child = child.parentElement;
    return Number(getComputedStyle(child).zIndex) || 0;
  };
  for (const source of sources.sort((first, second) => order(first) - order(second))) {
    const matrix = source.getScreenCTM(); if (!matrix) continue;
    const group = document.createElementNS(namespace, 'g');
    group.setAttribute('transform', toCanvas.multiply(new DOMMatrix([matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f])).toString());
    group.setAttribute('fill', getComputedStyle(source).fill);
    for (const child of Array.from(source.childNodes)) group.append(child.cloneNode(true));
    group.querySelectorAll('[data-label-guide], [data-label-handle]').forEach(element => element.remove());
    group.querySelectorAll('[role], [tabindex], [style]').forEach(element => {
      element.removeAttribute('role'); element.removeAttribute('tabindex'); element.removeAttribute('style');
    });
    const layerId = source.closest('[data-layer-id]')?.getAttribute('data-layer-id');
    if (layerId && /^(sleeve|sleeveHem)(Left|Right)$/.test(layerId)) {
      const clipId = `placement-${layerId}`;
      const clip = document.createElementNS(namespace, 'clipPath'); clip.id = clipId;
      const rectangle = document.createElementNS(namespace, 'rect');
      rectangle.setAttribute('x', layerId.endsWith('Left') ? '0' : '1024');
      rectangle.setAttribute('width', '1024'); rectangle.setAttribute('height', '2048'); clip.append(rectangle);
      const clipped = document.createElementNS(namespace, 'g'); clipped.setAttribute('clip-path', `url(#${clipId})`);
      while (group.firstChild) clipped.append(group.firstChild);
      group.append(clip, clipped);
    }
    output.append(group);
  }
  return (output.querySelectorAll('[data-care-sample]').forEach(node => node.remove()), new XMLSerializer().serializeToString(output));
}

export function GarmentLabelsPreview({ labels, selectedId, onSelect, onChange, garmentProps, animateEntry = false, tagView = 'front', onTagViewChange, studio = false,closeUpRequest=0,artwork=[],onArtworkSelect, onGarmentFrameStyle }: {
  onGarmentFrameStyle?: (zoom: number) => React.CSSProperties;
  studio?: boolean;closeUpRequest?:number;artwork?:StudioDesignElement[];onArtworkSelect?:(id:string)=>void;
  labels: GarmentLabel[]; selectedId: string | null; onSelect: (id: string | null) => void;
  onChange: (labels: GarmentLabel[]) => void; garmentProps: TshirtSvgPreviewProps;
  animateEntry?: boolean;
  tagView?: 'front' | 'back'; onTagViewChange?: (side: 'front' | 'back') => void;
}) {
  const workflow=useStudioWorkflow();
  const {canvasFocus}=useResponsiveBuilder();
  useEffect(()=>{if(!studio)return;if(workflow.tool==='Design'){setMode(window.innerWidth<768?'garment':'only');setEntryPending(false)}else if(workflow.tool==='Placement'){setMode('garment');workflow.setSelection(null)}},[workflow.tool,studio]);
  const current = labels.find(label => label.id === selectedId);
  const tagEditing = current?.category === 'tag';
  const selected = current;
  const selectedSurface=useMemo(()=>selected?readLabelSurface(selected):null,[selected]);
  const imported = Boolean(garmentProps.customAssetState?.importedGarment);
  const trousers = garmentProps.garmentType === 'trousers' && !imported;
  const manual = selected?.category !== 'hand' && (imported || selected?.manualPosition !== undefined);
  const unplaced = manual && selected && !selected.manualPosition;
  const [mode, setMode] = useState<'garment' | 'closeup' | 'only'>('garment');
  const [entryPending, setEntryPending] = useState(animateEntry);
  const [animatedTarget, setAnimatedTarget] = useState<string | null>(null);
  const [showGarment, setShowGarment] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState<LabelFocus | null>(null);
  const previousSelectedId = useRef(selectedId);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panGesture = useRef<{ pointer: number; x: number; y: number; origin: typeof pan } | null>(null);
  const [exportError, setExportError] = useState('');
  useEffect(()=>{if(tagEditing&&mode==='closeup')setZoom(1)},[selected?.id,tagEditing,mode]);
  useEffect(()=>{
    if(selected)return;
    setMode('garment');setZoom(1);setPan({x:0,y:0});setFocus(null);
    setEntryPending(false);setAnimatedTarget(null);
  },[selected?.id]);
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    if (studio && window.matchMedia('(max-width:767px)').matches) {setMode('garment');setEntryPending(false);setZoom(1);} else if (manual) { setMode('garment'); setZoom(1); }
  }, [selectedId, selected?.position, manual, Boolean(unplaced)]);
  useEffect(()=>{if(!closeUpRequest||!selected)return;setEntryPending(false);setMode(unplaced?'only':'closeup');setZoom(1);setPan({x:0,y:0});},[closeUpRequest]);
  const handSelected = selected?.category === 'hand';
  const neckSelected = !manual && (selected?.category === 'neck' || selected?.position.startsWith('neck-'));
  const ready = Boolean(selected && !unplaced && focus?.id === selected.id && focus?.width && focus?.height);
  const targetKey = `${selectedId}:${selected?.position}`;
  useEffect(() => {
    if (previousSelectedId.current === selectedId) return;
    previousSelectedId.current = selectedId;
    setAnimatedTarget(targetKey);
  }, [selectedId, targetKey]);
  useEffect(() => {
    if (manual || !entryPending || !ready || handSelected) return;
    const timer = window.setTimeout(() => { setAnimatedTarget(targetKey); setMode('closeup'); setEntryPending(false); }, 180);
    return () => window.clearTimeout(timer);
  }, [entryPending, ready, handSelected, targetKey, manual]);
  useEffect(() => {
    if (!animatedTarget) return;
    const timer = window.setTimeout(() => setAnimatedTarget(null), 1850);
    return () => window.clearTimeout(timer);
  }, [animatedTarget, mode]);
  useEffect(()=>{if(studio&&canvasFocus){setMode('garment');setZoom(1);setPan({x:0,y:0});setShowGarment(true);setEntryPending(false)}},[studio,canvasFocus]);
  useEffect(()=>{
    const autoCloseUp = trousers ? selected && selected.category !== 'hand' : garmentProps.garmentType === 'hoodie' && selected?.category === 'care';
    if (!studio || !autoCloseUp || unplaced) return;
    setMode('closeup');
    setShowGarment(true);
    setEntryPending(false);
    setZoom(1);
    setPan({x:0,y:0});
  },[studio,trousers,garmentProps.garmentType,selected?.id,Boolean(unplaced)]);
  const [zoomHost,setZoomHost]=useState<HTMLElement|null>(null);
  const closeup = Boolean(selected) && !unplaced && (mode !== 'garment' || handSelected) && (!manual || mode === 'closeup' && !entryPending);
  const careCloseup = !manual && closeup && selected?.category === 'care';
  const cameraFocus = !unplaced && selected && focus?.id === selected.id && focus?.width && focus?.height ? focus : null;
  const cameraSnapshot=useRef<{key:string;focus:LabelFocus}|null>(null);
  const cameraKey=[selectedId,selected?.position,selected?.exteriorView,mode,closeUpRequest].join(':');
  if(closeup&&cameraFocus&&cameraSnapshot.current?.key!==cameraKey)cameraSnapshot.current={key:cameraKey,focus:cameraFocus};
  if(!closeup)cameraSnapshot.current=null;
  const stableFocus=closeup&&cameraSnapshot.current?.key===cameraKey?cameraSnapshot.current.focus:cameraFocus;
  const cameraCategory = trousers ? undefined : selected?.category;
  const framing = stableFocus?labelCameraFrame(stableFocus,cameraCategory):null;
  const hoodieNeckCloseUp = closeup && showGarment && neckSelected && selected?.position !== 'neck-outside' && garmentProps.garmentType === 'hoodie' &&
    garmentProps.selection.hoodieStyle !== 'crewneck' && !imported;
  const scale = closeup && framing && !hoodieNeckCloseUp ? labelCameraScale(framing,cameraCategory,Boolean(cameraFocus?.context)) * zoom : zoom;
  const point = closeup && framing && !hoodieNeckCloseUp ? framing : { x: 1024, y: 1024 };
  const contextVisible = mode !== 'only' && (!closeup || showGarment);
  const isolatedLabel = selectedSurface?.surface;
  // The label's real shape is always drawn on the artwork canvas, and everything outside it is greyed out,
  // so a circle, oval or die-cut label reads as that shape instead of the square artboard.
  // The label's real shape is always drawn on the artwork canvas, and everything outside it is greyed out,
  // so a circle, oval or die-cut label reads as that shape instead of the square artboard.
  const labelOutline = isolatedLabel?.outline
    ? <svg data-label-preview-outline="" aria-hidden="true" viewBox={`0 0 ${isolatedLabel.width} ${isolatedLabel.height}`} className="h-full w-full overflow-visible">
        <path data-label-outside="" d={`M${-isolatedLabel.width} ${-isolatedLabel.height}H${isolatedLabel.width * 2}V${isolatedLabel.height * 2}H${-isolatedLabel.width}Z${shapePathData({ ...isolatedLabel.outline, closed: true })}`} fill="#f1f1ee" fillOpacity=".92" fillRule="evenodd"/>
        <path d={shapePathData({...isolatedLabel.outline, closed:true})} fill="none" stroke="#a3a3a3" strokeWidth=".25" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      </svg>
    : undefined;
  const controlClass = 'rounded px-2 py-1.5 text-[11px] text-white/70 hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:text-white';
  const interior = Boolean(!manual && selected && (trousers || !neckSelected) && isInteriorLabel(selected));
  const view = trousers && interior ? 'back' : tagEditing ? current?.exteriorView ?? tagView : manual ? selected?.exteriorView ?? garmentProps.detailView ?? 'front' : 'front';
  const downloadPlacement = async () => {
    try {
      await document.fonts.ready;
      const svg = labelPlacementSheet(rootRef.current!, labels, interior || neckSelected ? 'inside' : `${view} outside`);
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `label-placement-${interior ? 'inside' : view}.svg`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); setExportError('');
    } catch { setExportError('Placement export failed'); }
  };
  return <div ref={rootRef} className="relative flex h-full min-h-0 w-full flex-col" data-label-editing-surface="" onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
    {studio&&selected?.category==='tag'&&<GarmentViewSwitch label={trousers?'Trouser tag garment side':'Sleeve and hem tag garment side'} value={selected.exteriorView} onChange={side=>{onChange(labels.map(label=>label.id===selected.id?normalizeLabel({...label,exteriorView:side}):label));onTagViewChange?.(side);workflow.setTool('Placement');setMode(trousers&&mode==='closeup'?'closeup':'garment');setEntryPending(false);setAnimatedTarget(null);setZoom(1);setPan({x:0,y:0})}}/>}
    {studio?null:<div className="z-10 flex shrink-0 flex-wrap items-center justify-center gap-1 border-b border-white/10 bg-[#171717] p-1.5">
      {!handSelected && current && <>
        <div role="group" aria-label="Label preview mode"><button type="button" className={controlClass} aria-pressed={mode==='garment'} onClick={() => { setEntryPending(false); setAnimatedTarget(targetKey); setMode('garment'); setZoom(1); }}>Garment</button><button type="button" className={controlClass} aria-pressed={mode==='closeup'} disabled={!selected} onClick={() => { setEntryPending(false); setAnimatedTarget(targetKey); setMode('closeup'); setZoom(1); }}>Label close-up</button><button type="button" className={controlClass} aria-pressed={mode==='only'} disabled={!selected} onClick={()=>{setEntryPending(false);setMode('only');setZoom(1);setPan({x:0,y:0})}}>Label only</button></div>
        {tagEditing && <div role="group" aria-label="Tag garment side">{(['front', 'back'] as const).map(side => <button key={side} type="button" className={controlClass} aria-pressed={view === side} onClick={() => { onTagViewChange?.(side); const next = labels.find(label => label.category === 'tag' && label.exteriorView === side); if (next) onSelect(next.id); }}>{side === 'front' ? 'Front' : 'Back'}</button>)}</div>}
        <span className="px-2 text-[11px] text-white/50">{interior || neckSelected ? 'Inside' : 'Outside'}</span>
        <label className="flex items-center gap-1.5 px-2 text-[11px] text-white/70"><input type="checkbox" checked={contextVisible} disabled={!closeup} onChange={event => setShowGarment(event.target.checked)} />Show Garment</label>
        <button type="button" title="Download placement SVG" aria-label="Download placement SVG" disabled={!contextVisible || !ready} className={`${controlClass} disabled:opacity-30`} onClick={() => void downloadPlacement()}><Download size={14} /></button>
      </>}
      <div className="flex items-center">{[{ Icon: Minus, title: 'Zoom out label editor', action: () => setZoom(value => Math.max(.5, value - .25)) }, { Icon: Plus, title: 'Zoom in label editor', action: () => setZoom(value => Math.min(2, value + .25)) }, { Icon: RotateCcw, title: 'Reset editing zoom', action: () => { setZoom(1); setPan({ x: 0, y: 0 }); } }, { Icon: Maximize, title: 'Fit active label', action: () => { setEntryPending(false); setAnimatedTarget(null); setMode('closeup'); setZoom(1); setPan({ x: 0, y: 0 }); } }].map(({ Icon, title, action }) => <button key={title} type="button" title={title} aria-label={title} onClick={action} className={controlClass}><Icon size={14} /></button>)}</div>
    </div>}
    <div ref={stageRef} data-label-stage="" onDoubleClickCapture={event=>{if(studio&&mode==='garment'&&(event.target as Element).closest('[data-garment-label]')&&!(event.target as Element).closest('[data-label-handle]')){event.preventDefault();event.stopPropagation();workflow.setTool('Design');setMode('only');setZoom(1);setPan({x:0,y:0});}}} tabIndex={careCloseup ? 0 : undefined} aria-label={careCloseup ? 'Care label pan area' : undefined} onKeyDown={event => { if (careCloseup && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); setPan(value => ({ x: value.x + (event.key === 'ArrowLeft' ? 40 : event.key === 'ArrowRight' ? -40 : 0), y: value.y + (event.key === 'ArrowUp' ? 40 : event.key === 'ArrowDown' ? -40 : 0) })); } }}
      onWheel={event => { if (careCloseup) setPan(value => ({ x: value.x - event.deltaX, y: value.y - event.deltaY })); }}
      onPointerDown={event => { if (!careCloseup || event.button !== 0 || (event.target as Element).closest('[data-garment-label]')) return; panGesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, origin: pan }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { const gesture = panGesture.current; if (gesture?.pointer === event.pointerId) setPan({ x: gesture.origin.x + event.clientX - gesture.x, y: gesture.origin.y + event.clientY - gesture.y }); }}
      onPointerUp={() => { panGesture.current = null; }} onPointerCancel={() => { panGesture.current = null; }} onLostPointerCapture={() => { panGesture.current = null; }}
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden [container-type:size]" style={{ touchAction: careCloseup ? 'none' : undefined, cursor: careCloseup ? 'grab' : undefined, backgroundColor: '#ffffff' }}>
      {!handSelected && mode!=='only' && <div data-label-camera="" data-label-closeup={closeup?'':undefined} data-label-inside={closeup&&(interior||neckSelected)?'':undefined} className={`relative h-[min(100cqh,100cqw)] w-[min(100cqh,100cqw)] shrink-0 ${animatedTarget === targetKey ? 'transition-transform duration-[1800ms] ease-in-out motion-reduce:transition-none' : 'transition-none'} ${!contextVisible ? 'invisible [&_[data-garment-label-overlay]]:visible' : ''}`} style={mode === 'garment' && onGarmentFrameStyle
        ? { ...onGarmentFrameStyle(zoom), position: 'absolute', left: '50%', top: '50%' }
        : { transform: `translate(${careCloseup ? pan.x : 0}px, ${careCloseup ? pan.y : 0}px) scale(${scale}) translate(${(1024 - point.x) / 2048 * 100}%, ${(1024 - point.y) / 2048 * 100}%)` }}>
        <StudioArtworkPreview onArtworkSelect={onArtworkSelect} elements={trousers&&interior?[]:artwork} view={view} interactive garment={<TshirtSvgPreview {...garmentProps} detailView={view} garmentLabels={labels} onLayerTransformChange={undefined} onSelectedLayerChange={undefined} selectedLayerId={null}
          onDetailsChange={undefined} onDetailSelect={undefined} selectedDetailId={null} labelEditor={{ interior, hoodieNeckCloseUp, selectedId: selected?.id ?? null, onSelect, onChange, onFocus: setFocus }} />}/>
      </div>}
      {selected && (handSelected || mode==='only') && (studio?<EmbeddedSurfaceArtworkEditor key={selected.id+':'+(selected.artworkFace??'front')} title="Label artwork" artboardBackground={<>{labelOutline}<svg data-editor-chrome aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${selected!.widthMm} ${selected!.heightMm}`}><LabelFoldFinish label={selected!}/></svg>{showsCareSample(selected)&&<svg data-editor-chrome aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${selectedSurface!.surface.width} ${selectedSurface!.surface.height}`}><CareInstructionSample label={selected} width={selectedSurface!.surface.width} height={selectedSurface!.surface.height}/></svg>}<LabelCanvasGuides label={selected} width={selectedSurface!.surface.width} height={selectedSurface!.surface.height}/></>} zoomHost={zoomHost} value={selectedSurface!} selectedId={workflow.selection} controlsHost={workflow.controlsHost} onSelection={workflow.setSelection} onCommit={value=>onChange(labels.map(label=>label.id===selected.id?saveLabelSurface(label,value):label))}/>:<svg data-isolated-label="" viewBox={`0 0 ${selected.widthMm} ${selected.heightMm}`} className="absolute h-[85%] w-[85%]"><LabelArtwork label={selected}/></svg>)}
      {!selected && <p role="status" className="label-canvas-hint pointer-events-none absolute z-10 text-center">{labels.length ? 'Select a label in the panel.' : 'No labels yet. Add one from the panel.'}</p>}
      {unplaced && <p role="status" className="pointer-events-none absolute bottom-4 z-10 max-w-sm rounded border border-black/20 bg-white/95 px-4 py-3 text-center text-sm text-[#171717]">Click the garment to position your label. No attachment location is assumed.</p>}
    </div>
    {/* Phase 1: label view modes and zoom share the Builder's one bottom-centre canvas bar (same handlers as before). */}{studio&&<div className="cx cx-canvas-toolbar canvas-dock label-canvas-dock" role="toolbar" aria-label="Label canvas controls">{!handSelected&&<div className="new-view-switch" role="group" aria-label="Label preview mode">{(['garment','closeup','only'] as const).map((value,i)=><button key={value} disabled={!current&&value!=='garment'} aria-pressed={mode===value} onClick={()=>{cameraSnapshot.current=null;setEntryPending(false);setMode(value);if(value!=='only')workflow.setSelection(null);setZoom(1);setPan({x:0,y:0})}}>{['On garment','Close-up','Artwork'][i]}</button>)}</div>}{selected&&(handSelected||mode==='only')&&<>{!handSelected&&<span className="cx-toolbar-sep" aria-hidden="true"/>}<span ref={setZoomHost} className="label-dock-zoom" onPointerDown={event=>event.stopPropagation()}/><span className="cx-toolbar-sep" aria-hidden="true"/><LabelGuidesToggle/></>}{!handSelected&&!(selected&&(handSelected||mode==='only'))&&<span className="cx-toolbar-sep" aria-hidden="true"/>}{!(selected&&(handSelected||mode==='only'))&&<CanvasZoom className="label-studio-zoom" value={zoom*100} min={50} max={300} step={25} onChange={n=>setZoom(n/100)} onFit={()=>{cameraSnapshot.current=null;setZoom(1);setPan({x:0,y:0})}}/>}</div>}
    {!studio&&<div className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-white/10 bg-[#171717] px-2 py-2 text-[10px] text-white/65">
      {selected ? <><span>{selected.widthMm} x {selected.heightMm} mm</span><span>{handSelected ? `Standalone hand tag — ${selected.exteriorView}` : manual ? selected.manualPosition ? 'Manual garment position' : 'Not positioned' : LABEL_POSITIONS[selected.position]}</span></> : <span>No label selected</span>}
      {selected && <span>{handSelected ? 'Hand tag' : interior || neckSelected ? 'Interior attachment' : `${view === 'back' ? 'Back' : 'Front'} exterior`}</span>}
      {selected && !handSelected && !garmentProps.labelReferenceWidthMm && <span className="text-white/45">Scale reference: 500 mm {manual ? 'garment width (approximate)' : 'chest'}</span>}
      {exportError && <span role="alert" className="text-red-300">{exportError}</span>}
    </div>}
  </div>;
}
