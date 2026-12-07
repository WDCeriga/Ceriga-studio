import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { constructionBrushPath, selectUnassignedConstructionArea, type BrushPoint } from '../../lib/constructionRegionPainting';
import { importedBuilderCategories, importedRegionTypes, type ImportedGarment, type ImportedGarmentView } from '../../data/importedGarment';
import { canPaintConstructionRegion, paintConstructionRegion, constructionRegionCategory, constructionRegionsForView, constructionSplitCandidates, linkConstructionRegions, mergeConstructionRegions, patchConstructionRegion, reviewConstructionRegions, splitConstructionRegion } from '../../data/importedConstructionRegions';
import { friendlyError } from '../../lib/friendlyError';

const control = 'rounded border border-white/20 bg-[#171717] p-2 text-xs text-white disabled:opacity-40';
const palette = ['#fb7185', '#38bdf8', '#a3e635', '#c084fc', '#fbbf24', '#2dd4bf', '#fb923c', '#818cf8', '#f472b6', '#94a3b8'];
export function ImportedConstructionRegionReview({ value, view, selectedId, onSelect, onChange, onReviewed }: {
  value: ImportedGarment; view: ImportedGarmentView; selectedId: string | null; onSelect: (id: string | null) => void;
  onChange: (value: ImportedGarment) => void; onReviewed?: () => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [overlay, setOverlay] = useState(true);
  const [otherId, setOtherId] = useState('');
  const [seamId, setSeamId] = useState('');
  const [error, setError] = useState('');
  const [tool, setTool] = useState<'select' | 'paint' | 'erase' | 'fill'>('select');
  const [diameter, setDiameter] = useState(28);
  const [newRegion, setNewRegion] = useState(false);
  const [regionName, setRegionName] = useState('New fabric region');
  const [stroke, setStroke] = useState<BrushPoint[]>([]);
  const drawing = useRef<{ pointerId: number; points: BrushPoint[] } | null>(null);
  const [pendingArea, setPendingArea] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [history, setHistory] = useState<{ before: ImportedGarment; after: ImportedGarment; selected: string | null; view: ImportedGarmentView }[]>([]);
  const latest = useRef({ value, view, selectedId, tool, newRegion });
  latest.current = { value, view, selectedId, tool, newRegion };
  const selectionRequest = useRef(0);
  useEffect(() => {
    selectionRequest.current++;
    drawing.current = null; setStroke([]); setPendingArea(''); setSelecting(false);
    return () => { selectionRequest.current++; };
  }, [value, view, selectedId, tool, newRegion]);
  const data = constructionRegionsForView(value, view);
  if (!data) return <p>No parts on this side yet.</p>;
  const regions = [...data.regions].filter(region => region.view === view).sort((a, b) => a.zIndex - b.zIndex);
  const selected = regions.find(region => region.id === selectedId);
  const seams = selectedId ? constructionSplitCandidates(data, selectedId) : [];
  const other = regions.find(region => region.id === otherId && region.id !== selectedId);
  const selectedSeam = seams.find(seam => seam.id === seamId);
  const apply = (action: () => ImportedGarment) => {
    try {
      const next = action();
      if (next !== value) {
        setHistory(previous => [...(previous.at(-1)?.after === value ? previous : []), { before: value, after: next, selected: selectedId, view }].slice(-20));
        onChange(next);
      }
      setError(''); return true;
    } catch (failure) { setError(friendlyError(failure, 'That panel change couldn’t be made. Try selecting the panel again.')); return false; }
  };
  const undo = history.at(-1);
  const targetReady = newRegion || Boolean(selected && canPaintConstructionRegion(selected));
  const commitPaint = (path: string) => {
    let result: ReturnType<typeof paintConstructionRegion> | undefined;
    if (apply(() => {
      result = paintConstructionRegion(value, view, newRegion ? null : selectedId, path, tool === 'erase' ? 'erase' : 'paint', regionName);
      return result.garment;
    }) && result) {
      onSelect(result.regionId); setNewRegion(false); setPendingArea('');
    }
  };
  const pointAt = (event: PointerEvent<SVGSVGElement>): BrushPoint => {
    const point = event.currentTarget.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) throw new Error('Drawing is not ready.');
    const local = point.matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(2047.99, local.x)), Math.max(0, Math.min(2047.99, local.y))];
  };
  const chooseArea = async (point: BrushPoint) => {
    const request = ++selectionRequest.current, snapshot = latest.current;
    setSelecting(true); setPendingArea(''); setError('');
    try {
      const path = await selectUnassignedConstructionArea(data, point);
      if (request === selectionRequest.current && latest.current.value === snapshot.value && latest.current.view === snapshot.view &&
        latest.current.selectedId === snapshot.selectedId && latest.current.tool === snapshot.tool && latest.current.newRegion === snapshot.newRegion) setPendingArea(path);
    } catch (failure) {
      if (request === selectionRequest.current) setError(friendlyError(failure, 'Area selection failed.'));
    } finally { if (request === selectionRequest.current) setSelecting(false); }
  };
  const pointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (tool === 'select' || !event.isPrimary || event.button !== 0 || selecting) return;
    event.preventDefault();
    if (!targetReady) { setError('Select a fabric region from the list, or choose New colourable region.'); return; }
    const point = pointAt(event);
    if (tool === 'fill') { void chooseArea(point); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = { pointerId: event.pointerId, points: [point] }; setStroke([point]); setError('');
  };
  const pointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const active = drawing.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const point = pointAt(event), previous = active.points.at(-1)!;
    if (Math.hypot(point[0] - previous[0], point[1] - previous[1]) < diameter / 4) return;
    if (active.points.length >= 4095) return;
    active.points.push(point); setStroke([...active.points]);
  };
  const pointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const active = drawing.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.points.push(pointAt(event)); drawing.current = null; setStroke([]);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    try { commitPaint(constructionBrushPath(active.points, diameter)); }
    catch (failure) { setError(friendlyError(failure, 'Brush correction failed.')); }
  };
  const patch = (update: Parameters<typeof patchConstructionRegion>[3]) => selected && apply(() => patchConstructionRegion(value, view, selected.id, update));
  const metadata = value.manifest[view === 'front' ? 'frontView' : 'backView'];
  const source = metadata?.sourceImage ?? value.sourceImages?.[view] ?? (view === value.manifest.view ? value.sourceImage : undefined);
  return <section aria-label="Construction regions review" className="space-y-3 text-xs">
    <p className="text-white/60">{metadata?.inference ? 'Back drawn from the front. Check the main parts.' : 'Click a part to fix it. The drawing’s lines never change.'}</p>
    <div className="flex gap-3"><label><input type="checkbox" checked={overlay} onChange={event => setOverlay(event.target.checked)}/> Show part colours</label><span className="text-white/60">{regions.length} parts</span></div>
    {data.warnings.length > 0 && <details><summary className="text-white/60">Notes ({data.warnings.length})</summary><ul className="text-amber-200" aria-label="Construction warnings">{data.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
    <fieldset className="space-y-2 rounded border border-white/20 p-3">
      <legend className="font-semibold">Tools</legend>
      <div className="flex flex-wrap gap-2">
        <button className={control} aria-pressed={tool === 'select'} onClick={() => { setTool('select'); setNewRegion(false); }}>Select</button>
        <button className={control} aria-pressed={tool === 'paint'} onClick={() => setTool('paint')}>Paint</button>
        <button className={control} aria-pressed={tool === 'erase'} disabled={newRegion || !selected || !canPaintConstructionRegion(selected)} onClick={() => setTool('erase')}>Erase</button>
        <button className={control} aria-pressed={tool === 'fill'} disabled={selecting} onClick={() => setTool('fill')}>Fill a gap</button>
        <button className={control} aria-pressed={newRegion} onClick={() => { setNewRegion(true); setTool('paint'); }}>New part</button>
        <button className={control} disabled={!undo || undo.after !== value || undo.view !== view} onClick={() => {
          if (!undo || undo.after !== value || undo.view !== view) return;
          onChange(undo.before); onSelect(undo.selected); setHistory(previous => previous.slice(0, -1)); setError('');
        }}>Undo</button>
      </div>
      <p>Editing: <strong>{newRegion ? regionName : selected?.label ?? 'pick a part'}</strong></p>
      {newRegion && <label className="block">Name<input aria-label="New region name" className={`${control} ml-2`} value={regionName} onChange={event => setRegionName(event.target.value)}/></label>}
      {(tool === 'paint' || tool === 'erase') && <label className="flex items-center gap-2">Brush<input aria-label="Brush size" type="range" min="4" max="120" step="2" value={diameter} onChange={event => setDiameter(Number(event.target.value))}/>{diameter}</label>}
      {selecting && <p role="status">Finding the area…</p>}
      {pendingArea && <div className="flex gap-2"><button className={control} onClick={() => commitPaint(pendingArea)}>Apply</button><button className={control} onClick={() => setPendingArea('')}>Cancel</button></div>}
    </fieldset>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2">
        {source && <details><summary>Source reference</summary><img src={source} alt={`${view} garment source reference`} className="max-h-72 w-full object-contain bg-white"/></details>}
        <div className="relative aspect-square bg-white" aria-label="Construction region overlay">
          <svg viewBox="0 0 2048 2048" className="absolute inset-0 h-full w-full" aria-label="Selectable construction regions"
            style={{ touchAction: tool === 'select' ? 'auto' : 'none', cursor: tool === 'select' ? 'pointer' : 'crosshair' }}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
            onPointerCancel={() => { drawing.current = null; setStroke([]); }} onLostPointerCapture={() => { drawing.current = null; setStroke([]); }}>
            {regions.map((region, index) => <path key={region.id} d={region.path} fill={overlay ? palette[index % palette.length] : 'transparent'} fillRule="evenodd"
              fillOpacity={selectedId === region.id || hovered === region.id ? .85 : .5} stroke={selectedId === region.id || hovered === region.id ? '#111827' : 'none'} strokeWidth="7"
              role="button" tabIndex={0} aria-label={`Select ${region.label}`} aria-pressed={selectedId === region.id} data-region-id={region.id}
              onMouseEnter={() => setHovered(region.id)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(region.id)} onBlur={() => setHovered(null)}
              onClick={() => { if (tool === 'select') onSelect(region.id); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setNewRegion(false); onSelect(region.id); } }}>
              <title>{`${region.label} · ${region.semanticType} · ${importedBuilderCategories[region.builderCategory]?.title} · ${Math.round(region.confidence * 100)}%`}</title>
            </path>)}
            {pendingArea && <path d={pendingArea} fill="#06b6d4" fillRule="evenodd" fillOpacity=".65" stroke="#0e7490" strokeWidth="3" pointerEvents="none"/>}
            {stroke.length > 0 && <g pointerEvents="none" opacity=".7">
              <polyline points={stroke.map(point => point.join(',')).join(' ')} fill="none" stroke={tool === 'erase' ? '#ef4444' : '#06b6d4'} strokeWidth={diameter} strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx={stroke[0][0]} cy={stroke[0][1]} r={diameter / 2} fill={tool === 'erase' ? '#ef4444' : '#06b6d4'}/>
            </g>}
          </svg>
          <img src={`data:image/svg+xml,${encodeURIComponent(data.constructionInk)}`} alt={metadata?.inference ? 'Estimated essential construction lines' : 'Pristine traced construction ink'} data-construction-ink="immutable" className="pointer-events-none absolute inset-0 h-full w-full"/>
        </div>
      </div>
      <div className="space-y-3">
        <ul aria-label="Construction region list" className="max-h-60 overflow-auto space-y-1">{regions.map((region, index) => <li key={region.id}>
          <button className={`${control} w-full text-left ${hovered === region.id || selectedId === region.id ? 'ring-2 ring-white/60' : ''}`} aria-pressed={selectedId === region.id}
            onMouseEnter={() => setHovered(region.id)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(region.id)} onBlur={() => setHovered(null)} onClick={() => { setNewRegion(false); onSelect(region.id); }}>
            <span aria-hidden="true" style={{ color: palette[index % palette.length] }}>● </span>{region.label}<br/>
            <span className="text-white/60">{importedBuilderCategories[region.builderCategory]?.title}{region.geometrySource === 'manual' ? ' · drawn by you' : region.confidence < .6 ? ' · unsure' : ''}</span>
          </button>
        </li>)}</ul>
        {selected ? <fieldset className="space-y-2" key={selected.id}><legend className="font-semibold">{selected.label}</legend>
          <label className="block">Name<input aria-label="Region name" className={`${control} w-full`} defaultValue={selected.label} key={`${selected.id}:${selected.label}`} onBlur={event => { if (event.target.value !== selected.label) patch({ label: event.target.value.trim() }); }}/></label>
          <label className="block">Type<select aria-label="Semantic type" className={`${control} w-full`} value={selected.semanticType} onChange={event => { const semanticType = event.target.value as typeof selected.semanticType; patch({ semanticType, builderCategory: constructionRegionCategory(semanticType) }); }}>{importedRegionTypes.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
          <label className="block">Section<select aria-label="Builder category" className={`${control} w-full`} value={selected.builderCategory} onChange={event => patch({ builderCategory: event.target.value as typeof selected.builderCategory })}>{Object.entries(importedBuilderCategories).map(([category, definition]) => <option key={category} value={category}>{definition.title} ({category})</option>)}</select></label>
          <label className="block"><input type="checkbox" checked={selected.editableIndependently} onChange={event => patch({ editableIndependently: event.target.checked })}/> Colour on its own</label>
          <label className="block"><input type="checkbox" checked={Boolean(selected.decorative)} onChange={event => patch({ decorative: event.target.checked })}/> Trim, not fabric</label>
          <label className="block">Colour group<input aria-label="Colour group" className={`${control} w-full`} key={`colour:${selected.id}:${selected.colourGroupId}`} defaultValue={selected.colourGroupId} onBlur={event => patch({ colourGroupId: event.target.value.trim() || `colour:${selected.id}` })}/></label>
          <label className="block">Fabric group<input aria-label="Fabric group" className={`${control} w-full`} key={`fabric:${selected.id}:${selected.fabricGroupId}`} defaultValue={selected.fabricGroupId} onBlur={event => patch({ fabricGroupId: event.target.value.trim() || `fabric:${selected.id}` })}/></label>
          <label className="block">Pair with<select aria-label="Second region" className={`${control} w-full`} value={other?.id ?? ''} onChange={event => setOtherId(event.target.value)}><option value="">Choose a part</option>{regions.filter(region => region.id !== selected.id).map(region => <option key={region.id} value={region.id}>{region.label}</option>)}</select></label>
          <div className="flex flex-wrap gap-2"><button aria-label="Merge regions" className={control} disabled={!other} onClick={() => apply(() => mergeConstructionRegions(value, view, selected.id, other!.id))}>Merge</button>
            <button aria-label="Link symmetrical pair" className={control} disabled={!other} onClick={() => apply(() => linkConstructionRegions(value, view, selected.id, other!.id))}>Link as pair</button>
            <button aria-label="Unlink pair" className={control} disabled={!selected.mirroredPairId} onClick={() => apply(() => linkConstructionRegions(value, view, selected.id, null))}>Unlink</button></div>
          <label className="block">Seam<select aria-label="Evidenced seam" className={`${control} w-full`} value={selectedSeam?.id ?? ''} onChange={event => setSeamId(event.target.value)}><option value="">Choose a seam</option>{seams.map(seam => <option key={seam.id} value={seam.id}>{seam.label}</option>)}</select></label>
          <button aria-label="Split along selected seam" className={control} disabled={!selectedSeam} onClick={() => apply(() => splitConstructionRegion(value, view, selected.id, selectedSeam!.id))}>Split</button>
          {!seams.length && <p className="text-white/60">No seam to split on. Paint it instead.</p>}
        </fieldset> : <p className="text-white/60">Pick a part in the drawing or list.</p>}
      </div>
    </div>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    <button aria-label="Confirm construction region review" className={control} disabled={!regions.length || selecting || Boolean(pendingArea) || stroke.length > 0} onClick={() => { if (apply(() => reviewConstructionRegions(value, view))) onReviewed?.(); }}>Done</button>
  </section>;
}
