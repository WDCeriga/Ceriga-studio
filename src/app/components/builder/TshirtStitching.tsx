import {fullWidthHemRow} from '../../data/hemStitchGeometry';
import {constructionStitchRows,clipConstructionStitches,flattenConstructionSeam} from '../../data/constructionStitchRows';
import {clipPoloStitching} from '../../data/tshirtNecklineQuality';
import {regularStitchRows,straightSleeveStitches,fabricRings} from '../../data/regularConstruction';
import {useTechnicalDrawing,normalizeTechnicalSvg,useRegularConstruction} from '../../lib/technicalDrawing';
import { useEffect, useId, useState, useMemo } from 'react';
import { Shirt, ZoomIn } from 'lucide-react';
import type { ResolvedGarmentLayer } from '../../data/garmentSvgCatalog';
import type { TshirtHemStyles } from '../../data/tshirtHemStyles';
import {
  availableStitchRegions, measureStitchGeometry, renderStitchStyles, resolveStitchSettings,
  stitchRegionPath, updateStitchSettings, STITCH_THREAD_OPTIONS, TSHIRT_STITCH_OPTIONS, TSHIRT_STITCH_REGIONS,
  type StitchGeometry, type StitchRegion, type StitchSettings, type StitchStyle, type TshirtStitching,
} from '../../data/tshirtStitching';
import { PartOutline } from './PartOutline';
import { TrimColorFamilyPicker } from './TrimColorFamilyPicker';
import hemGeometry from '../../../assets/studio-tshirt/hem-styles.json';
import { stitchVariant } from '../../data/tshirtStitching';

export type StitchEditor = { region: StitchRegion; closeUp: boolean; onSelect: (region: StitchRegion) => void; onApply?: (region:StitchRegion,settings:StitchSettings)=>void };

export function useStitchGeometry(layers: ResolvedGarmentLayer[], fit: string, enabled = true, preferVector = false) {
  const technical=useTechnicalDrawing(),regular=useRegularConstruction()||technical||preferVector||layers.some(l=>l.svgRaw.includes('data-trouser-stitch-region')||l.id==='bodyStitching'||l.svgRaw.includes('data-live-hem-finish'));
  const vector=useMemo(()=>regular&&enabled?{rows:layers.some(l=>l.id==='bodyStitching'&&l.svgRaw.includes('data-hoodie-stitch-region'))?constructionStitchRows(layers):straightSleeveStitches(layers,constructionStitchRows(layers)),clips:Object.fromEntries(Object.keys(TSHIRT_STITCH_REGIONS).map(id=>[id,'M0,0H1536V1536H0Z'])) as StitchGeometry['clips']}:undefined,[regular,enabled,layers]);
  const [result, setResult] = useState<{ layers: ResolvedGarmentLayer[]; geometry: StitchGeometry }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || regular) return;
    let active = true;
    setFailed(false);
    measureStitchGeometry(layers, fit).then(geometry => {
      if (active) setResult({ layers, geometry });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [layers, fit, enabled, regular]);
  return { geometry: vector ?? (result?.layers === layers ? result.geometry : undefined), failed: regular?false:failed };
}

export function TshirtStitchingLayer({ layers, fit, settings, hems, fabricColor, previewInk = false, threadFade = 0 }: {
  layers: ResolvedGarmentLayer[]; fit: string; settings: TshirtStitching; hems?: TshirtHemStyles; fabricColor?: string; previewInk?: boolean; threadFade?: number;
}) {
  const technical=useTechnicalDrawing();
  const hoodie = layers.some(layer => layer.id === 'bodyStitching' && layer.svgRaw.includes('data-hoodie-stitch-region'));
  const regularConstruction = useRegularConstruction();
  const trousers=layers.some(layer=>layer.svgRaw.includes('data-trouser-stitch-region'));
  const regular=hoodie||trousers||regularConstruction||technical||layers.some(l=>l.svgRaw.includes('data-live-hem-finish'));
  const prefix = useId().replace(/:/g, '');
  const { geometry, failed } = useStitchGeometry(layers, fit, !regular);
  const regularRows=useMemo(()=>regular?constructionStitchRows(layers):undefined,[regular,layers]);
  const source = layers.find(layer => layer.id === (hoodie ? 'bodyStitching' : 'stitching'));
  const hemClips = (hemGeometry as Record<string, Record<string, { stitchCut: string }>>)[`${fit}:${stitchVariant(layers)}`];
  const colors = fabricColor ? Object.fromEntries(layers.filter(layer => layer.kind === 'solid').map(layer => [layer.id, layer.tint ?? fabricColor])) : undefined;
  if (colors) colors.neckline = colors.neck ?? colors.base;
  const fullClip = 'M0,0H1536V1536H0Z';
  const vectorGeometry=regular?{rows:regularRows!,clips:Object.fromEntries(Object.keys(TSHIRT_STITCH_REGIONS).map(id=>[id,fullClip])) as StitchGeometry['clips'],hemClips:Object.fromEntries(layers.filter(l=>!trousers&&/^(bodyHem|sleeveHem(?:Left|Right)|underlayerHem(?:Left|Right))$/.test(l.id)).map(layer=>{
    // Hoodie cuff stitching straddles the join. Clipping it to the cuff alone
    // cuts away any part of the stitch that falls on the sleeve fabric.
    const stitchCut = hoodie && /^sleeveHem/.test(layer.id) ? fullClip : fabricRings(layer.svgRaw)
      .map(r=>'M'+r.map(p=>(p.x*.75).toFixed(3)+','+(p.y*.75).toFixed(3)).join('L')+'Z').join('');
    return [layer.id,{stitchCut}];
  }))}:geometry&&{...geometry,hemClips};
  const foldRows = useMemo(() => Object.fromEntries(layers.filter(layer => layer.svgRaw.includes('data-double-fold-row')).map(layer => {
    const doc = new DOMParser().parseFromString(layer.svgRaw, 'image/svg+xml');
    return [layer.id, Array.from(doc.querySelectorAll('[data-double-fold-row]'), path =>
      fullWidthHemRow(fabricRings(layer.svgRaw).sort((a,b)=>b.length-a.length)[0]??[],flattenConstructionSeam(path.getAttribute('d') ?? '')))];
  })), [layers]);
  const stitchGeometry=vectorGeometry?{...vectorGeometry,rows:hoodie?vectorGeometry.rows:straightSleeveStitches(layers,vectorGeometry.rows),foldRows}:vectorGeometry;
  const markup = source && stitchGeometry ? renderStitchStyles(source, stitchGeometry, settings, hems, colors, prefix, previewInk, threadFade) : '';
  return <div data-layer-id="stitching" data-stitch-ready={Boolean(vectorGeometry)} data-stitch-error={!regular&&failed || undefined}
    className="pointer-events-none absolute inset-0 [&_*]:pointer-events-none [&>svg]:h-full [&>svg]:w-full" aria-hidden="true"
    style={{ zIndex: Math.min(source?.zIndex ?? 80,90) }} dangerouslySetInnerHTML={{ __html: clipConstructionStitches(clipPoloStitching((technical||previewInk)&&markup?normalizeTechnicalSvg(markup,1,'stitch',false,previewInk):markup,layers,prefix+'-polo-clearance'),layers,prefix) }} />;
}

export function StitchRegionOverlay({ geometry, hems, editor }: {
  geometry: StitchGeometry; hems?: TshirtHemStyles; editor: StitchEditor;
}) {
  const [pointed, setPointed] = useState<StitchRegion | null>(null);
  return <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 z-[250] h-full w-full" aria-label="Stitching regions">
    {availableStitchRegions(geometry, hems).map(region => <g key={region}>
      {(pointed === region || editor.region === region) && <PartOutline open d={stitchRegionPath(geometry, region)} selected={editor.region === region} />}
      <path d={stitchRegionPath(geometry, region)} fill="none" stroke="transparent" strokeWidth="18"
        vectorEffect="non-scaling-stroke" pointerEvents="stroke" className="cursor-pointer"
        role="button" tabIndex={0} aria-label={`Select ${TSHIRT_STITCH_REGIONS[region]}`} aria-pressed={editor.region === region}
        onDragOver={event=>{if(event.dataTransfer.types.includes("application/x-ceriga-stitch")){event.preventDefault();setPointed(region)}}}
        onDragLeave={()=>setPointed(null)}
        onPointerEnter={event=>{if(event.pointerType!=='touch')setPointed(region)}} onPointerLeave={()=>setPointed(null)}
        onDrop={event=>{event.preventDefault();event.stopPropagation();setPointed(null);try{const value=JSON.parse(event.dataTransfer.getData("application/x-ceriga-stitch"));if(TSHIRT_STITCH_OPTIONS.some(option=>option.value===value.style)){editor.onApply?.(region,value);editor.onSelect(region)}}catch{}}}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); editor.onSelect(region); }}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); editor.onSelect(region); } }}>
        <title>{TSHIRT_STITCH_REGIONS[region]}</title>
      </path>
    </g>)}
  </svg>;
}

export function TshirtStitchingPanel({ layers, fit, settings = {}, hems, color, onChange, editor, onCloseUpChange }: {
  layers: ResolvedGarmentLayer[]; fit: string; settings?: TshirtStitching; hems?: TshirtHemStyles;
  color?: string; onChange: (settings: TshirtStitching) => void;
  editor: StitchEditor; onCloseUpChange: (closeUp: boolean) => void;
}) {
  const { geometry, failed } = useStitchGeometry(layers, fit);
  const [applyToAll, setApplyToAll] = useState(true);
  const [confirmGlobal, setConfirmGlobal] = useState(false);
  const available = geometry ? availableStitchRegions(geometry, hems) : [];
  const region = available.includes(editor.region) ? editor.region : available[0];
  useEffect(() => {
    if (region && region !== editor.region) editor.onSelect(region);
  }, [region, editor.region, editor.onSelect]);
  if (failed) return <p role="alert" className="text-xs text-red-300">Stitch geometry could not be loaded.</p>;
  if (!geometry) return <p role="status" className="text-xs text-white/50">Loading stitches...</p>;
  const selected = applyToAll ? settings.global ?? {} : region ? resolveStitchSettings(settings, region) : {};
  const change = (patch: StitchSettings) => {
    if (region) onChange(updateStitchSettings(settings, patch, region, applyToAll));
  };
  return <div className="space-y-5">
    <div className="space-y-2 border-b border-white/10 pb-4">
      <label className="flex cursor-pointer items-center justify-between gap-3 text-xs font-medium text-white">
        Apply to all stitching
        <input type="checkbox" role="switch" className="h-4 w-4 accent-cyan-400" checked={applyToAll}
          onChange={event => { if (event.target.checked) setConfirmGlobal(true); else { setApplyToAll(false); setConfirmGlobal(false); } }} />
      </label>
      <p className="text-[11px] text-white/55">Editing mode: <span className="text-cyan-300">{applyToAll ? 'Global' : 'Specific'}</span></p>
      {confirmGlobal && <div role="alert" className="space-y-3 border-l-2 border-amber-400 pl-3 text-xs text-white/80">
        <p>Replace all part settings with the global stitch type, colour and thread appearance?</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded bg-white px-3 py-2 text-black" onClick={() => {
            if (region) onChange(updateStitchSettings(settings, {}, region, true));
            setApplyToAll(true); setConfirmGlobal(false);
          }}>Apply global settings</button>
          <button type="button" className="rounded border border-white/20 px-3 py-2" onClick={() => setConfirmGlobal(false)}>Cancel</button>
        </div>
      </div>}
    </div>
    <div role="group" aria-label="Stitching preview" className="grid grid-cols-2 gap-1 rounded border border-white/15 p-1">
      {[{ closeUp: false, label: 'Garment', Icon: Shirt }, { closeUp: true, label: 'Close-up', Icon: ZoomIn }].map(({ closeUp, label, Icon }) =>
        <button key={label} type="button" aria-pressed={editor.closeUp === closeUp} onClick={() => onCloseUpChange(closeUp)}
          className={`flex h-9 items-center justify-center gap-2 rounded text-xs ${editor.closeUp === closeUp ? 'bg-white/15 text-white' : 'text-white/50'}`}>
          <Icon size={14} />{label}
        </button>)}
    </div>
    <div className="space-y-2">
      <label htmlFor="stitch-region" className="block text-xs text-white/80">{applyToAll ? 'Focus seam' : 'Stitching part'}</label>
      <select id="stitch-region" value={region ?? ''} onChange={event => editor.onSelect(event.target.value as StitchRegion)}
        className="h-9 w-full rounded border border-white/20 bg-[#171717] px-2 text-xs text-white">
        {!region && <option value="">No visible stitching</option>}
        {(Object.keys(TSHIRT_STITCH_REGIONS) as StitchRegion[]).map(part => <option key={part} value={part} disabled={!available.includes(part)}>
          {TSHIRT_STITCH_REGIONS[part]}{available.includes(part) ? '' : ' (unavailable)'}
        </option>)}
      </select>
    </div>
    <fieldset disabled={!region || confirmGlobal} className="space-y-4 disabled:opacity-50">
      <div className="space-y-2">
        <label htmlFor="stitch-style" className="block text-xs text-white/80">Stitch type</label>
        <select id="stitch-style" value={selected.style ?? 'standard'}
          className="h-9 w-full rounded border border-white/20 bg-[#171717] px-2 text-xs text-white"
          onChange={event => change({ style: event.target.value as StitchStyle })}>
          {TSHIRT_STITCH_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <p className="text-[11px] text-white/50">{TSHIRT_STITCH_OPTIONS.find(option => option.value === (selected.style ?? 'standard'))?.hint}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor="stitch-thread" className="block text-xs text-white/80">Thread appearance</label>
        <select id="stitch-thread" value={selected.thread ?? 'regular'}
          className="h-9 w-full rounded border border-white/20 bg-[#171717] px-2 text-xs text-white"
          onChange={event => change({ thread: event.target.value as StitchSettings['thread'] })}>
          {Object.entries(STITCH_THREAD_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <TrimColorFamilyPicker label="Thread colour" value={selected.color ?? color}
        onChange={value => change({ color: value })} onClear={() => change({ color: undefined })} />
    </fieldset>
  </div>;
}
