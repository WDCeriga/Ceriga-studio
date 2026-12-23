import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlipHorizontal2, Spline, Trash2, Upload } from 'lucide-react';
import type { GarmentDetail } from '../../data/garmentDetails';
import { DEFAULT_PATCH, isEnamel, isPin, patchAttachments, patchEdges, patchRatio, patchSettings, patchTextMethods, readPatchArtwork, reshapePatch, PATCH_APPLICATIONS, PATCH_DEPTHS, PATCH_EDGES, PATCH_FINISHES, PATCH_MATERIAL_APPLICATIONS, PATCH_MATERIAL_COLOURS, PATCH_MATERIAL_GROUPS, PATCH_PLATINGS, PATCH_STITCHES, PATCH_TEXT_METHODS, PATCH_TYPES, type PatchLine, type PatchSettings } from '../../data/garmentPatches';
import { PATCH_MOTIFS, type PatchMotif } from '../../data/patchMotifs';
import { bendNode, PATCH_OUTLINES, patchOutline, pathOf, type PatchOutline, type ShapeNode } from '../../data/patchShapes';
import { friendlyError } from '../../lib/friendlyError';
import { ILLUSTRATOR_ACCEPT } from '../../lib/illustrator';
import { ensureStudioFont } from '../../lib/studioFontCatalog';
import { ClothingFontPicker } from './shell/ClothingFontPicker';
import { MaterialSelect } from './shell/MaterialSelect';
import { StudioRange } from './shell/StudioControls';
import { AdvancedColorPopover } from './PrintStudioColorPopover';
import { PatchPicture } from './PatchPicture';
import { selectPatchPart, shapeAsPoints, usePatchSelection } from './PatchEditOverlay';
import './patches.css';

const TABS = ['Shape', 'Material', 'Design', 'Edge', 'Attach'] as const;
type Tab = typeof TABS[number];

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  return <AdvancedColorPopover value={value} onChange={onChange} colourLibrary={false}><button type="button" className="patch-colour" aria-label={`${label} colour`}><i style={{ background: value }} />{label}</button></AdvancedColorPopover>;
}
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return <div className="patch-choice"><span>{label}</span><div className="patch-tabs" role="group" aria-label={label}>{options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}</div></div>;
}
function Switch({ label, checked, onChange, icon }: { label: string; checked: boolean; onChange: (checked: boolean) => void; icon?: ReactNode }) {
  return <button type="button" role="switch" aria-checked={checked} className="patch-switch-row" onClick={() => onChange(!checked)}>{icon}<span>{label}</span><i /></button>;
}
const outlinePictures = Object.fromEntries((Object.keys(PATCH_OUTLINES) as PatchOutline[]).map(id => { const ratio = PATCH_OUTLINES[id].ratio, width = ratio > 1 ? 36 : 36 * ratio, height = ratio > 1 ? 36 / ratio : 36; return [id, pathOf(patchOutline(id, (40 - width) / 2, (40 - height) / 2, width, height, 12))]; }));
const ShapePicture = ({ d }: { d: string }) => <svg viewBox="0 0 40 40" aria-hidden="true"><path d={d} fill="currentColor" /></svg>;
const MotifPicture = ({ id }: { id: PatchMotif }) => <svg viewBox="-4 -4 108 108" aria-hidden="true">{(PATCH_MOTIFS[id].parts as readonly { d: string; ink: number; line?: number }[]).map((part, index) => { const paint = ['#4a4a4c', '#a9a9ac', '#1f1f21'][part.ink - 1]; return <path key={index} d={part.d} fill={part.line ? 'none' : paint} stroke={part.line ? paint : undefined} strokeWidth={part.line} strokeLinecap="round" strokeLinejoin="round" />; })}</svg>;
/** Only for the pictures in the material list, so each one is easy to tell apart. */
const SWATCH_COLOURS: Partial<Record<PatchSettings['material'], string>> = { embroidered: '#2F5D50', woven: '#D8D2C4', chenille: '#A9333A', twill: '#C9A66B', printed: '#E4DFD3', felt: '#7C8F6A', canvas: '#CFC3A8', satin: '#8E4A62', velvet: '#3B3560', pvc: '#3F4348', silicone: '#C96A4A', clearTpu: '#BCD3DC', acrylic: '#E3A7B8', buttonBadge: '#D9B23C' };
const isPlating = (hex: string) => PATCH_PLATINGS.some(([, plating]) => plating === hex.toUpperCase());
const usualColours = new Set(['#D4D4D4', ...Object.values(PATCH_MATERIAL_COLOURS).map(colour => colour!.fill)]), usualOutlines = new Set(['#141414', ...Object.values(PATCH_MATERIAL_COLOURS).flatMap(colour => colour!.outline ?? [])]);

export function PatchControls({ detail, onChange, onCloseUp }: { detail: GarmentDetail; onChange: (patch: Partial<GarmentDetail>) => void; onCloseUp?: () => void }) {
  const settings = patchSettings(detail.patch), input = useRef<HTMLInputElement>(null), alive = useRef(true), latest = useRef({ settings, onChange });
  latest.current = { settings, onChange };
  const [tab, setTab] = useState<Tab>('Shape'), [busy, setBusy] = useState(false), [error, setError] = useState(''), selection = usePatchSelection(detail.id);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // Picking something on the patch opens the controls for it.
  useEffect(() => { if (selection.target) setTab(selection.target === 'shape' ? 'Shape' : 'Design'); }, [selection.target]);
  const update = (patch: Partial<PatchSettings>) => onChange({ patch: { ...settings, ...patch } });
  const edit = (target: Parameters<typeof selectPatchPart>[1]) => { onCloseUp?.(); requestAnimationFrame(() => selectPatchPart(detail.id, target)); };
  const cut = settings.designMode === 'logo', enamel = isEnamel(settings.material), metal = settings.material === 'metal', plated = metal || enamel;
  const editing = selection.target === 'shape', node = editing && selection.node !== null ? settings.nodes?.[selection.node] : undefined;
  const setNodes = (change: (nodes: ShapeNode[]) => ShapeNode[]) => { const shaped = shapeAsPoints(detail); onChange({ ...shaped, patch: { ...shaped.patch!, nodes: change(shaped.patch!.nodes!) } }); };
  const chooseShape = (shape: PatchSettings['shape']) => { if (editing) selectPatchPart(detail.id, null); onChange(reshapePatch(detail, { ...settings, shape, nodes: undefined, designMode: 'backed' }, shape === 'auto' ? settings.artworkRatio : PATCH_OUTLINES[shape as PatchOutline]?.ratio)); };
  const chooseMaterial = (material: PatchSettings['material']) => {
    const usual = PATCH_MATERIAL_COLOURS[material];
    onChange({ patch: { ...settings, material, application: undefined, edgeStyle: undefined, depth: undefined, finish: undefined, preserveColours: undefined, textMethod: undefined, surfaceFinish: undefined, borderThickness: isEnamel(material) && settings.borderThickness < 5 ? 5 : settings.borderThickness },
      ...(usual && (usualColours.has(detail.fill.toUpperCase()) || material === 'metal' && !isPlating(detail.fill)) ? { fill: usual.fill } : {}), ...(usual?.outline && (usualOutlines.has(detail.outline.toUpperCase()) || isEnamel(material) && !isPlating(detail.outline)) ? { outline: usual.outline } : {}) });
  };
  const swatches = useMemo(() => Object.fromEntries((Object.keys(PATCH_TYPES) as PatchSettings['material'][]).map(material => { const usual = PATCH_MATERIAL_COLOURS[material]; return [material, { fill: usual?.fill ?? SWATCH_COLOURS[material] ?? '#B9AE9B', outline: usual?.outline ?? '#4B463E', stitch: '#FFFFFF', scaleX: .34, patch: { ...DEFAULT_PATCH, material, shape: material === 'buttonBadge' ? 'circle' : 'rounded', cornerRadius: 14, borderThickness: isEnamel(material) ? 7 : 4, stitchedEdge: false } as PatchSettings }]; })), []);
  const edgeLooks = useMemo(() => Object.fromEntries(Object.keys(PATCH_EDGES).map(edgeStyle => [edgeStyle, { fill: '#C9C2B2', outline: '#4B463E', stitch: '#FFFFFF', scaleX: .6, patch: { ...DEFAULT_PATCH, material: 'twill', shape: 'rectangle', edgeStyle, borderThickness: 7, stitchedEdge: false } as PatchSettings }])), []);
  const upload = async (file?: File) => {
    if (!file) return; setBusy(true); setError('');
    try { const artwork = await readPatchArtwork(file); if (alive.current) latest.current.onChange({ patch: { ...latest.current.settings, ...artwork } }); }
    catch (problem) { if (alive.current) setError(friendlyError(problem, 'This image couldn’t be opened. Upload a PNG, JPG or SVG.')); }
    finally { if (alive.current) setBusy(false); }
  };

  const wording = (line: PatchLine) => {
    const second = line === 'text2', words = (second ? settings.text2 : settings.text) ?? '', key = (name: string) => (second ? 'text2' : 'text') + name, read = (name: string, usual: number) => Number(settings[key(name) as keyof PatchSettings] ?? usual);
    return <div className="patch-block"><h5>{second ? 'Second line' : 'Wording'}</h5>
      <input className="patch-input" aria-label={second ? 'Patch second line' : 'Patch wording'} maxLength={80} placeholder={second ? 'Add another line' : 'Your brand or message'} value={words} onChange={event => update({ [line]: event.target.value })} />
      {words && <>
        {!second && <><ClothingFontPicker label="Patch wording font" sample={words} value={settings.textFont === 'serif' ? 'Georgia' : settings.textFont === 'mono' ? 'monospace' : settings.textFont === 'sans' ? 'Arial' : settings.textFont || 'Inter'} onChange={textFont => { void ensureStudioFont(textFont)?.catch(() => {}); update({ textFont }); }} />
          <label className="patch-field"><span>How it is made</span><MaterialSelect aria-label="Patch lettering method" value={settings.textMethod} onChange={event => update({ textMethod: event.target.value as PatchSettings['textMethod'] })}>{patchTextMethods(settings.material).map(method => <option key={method} value={method}>{PATCH_TEXT_METHODS[method]}</option>)}</MaterialSelect></label></>}
        <StudioRange label="Size" min={4} max={100} value={Math.round(read('Size', second ? 14 : 20))} onChange={value => update({ [key('Size')]: value })} />
        <StudioRange label="Bend" min={-100} max={100} value={Math.round(read('Curve', 0))} onChange={value => update({ [key('Curve')]: Math.abs(value) < 3 ? 0 : value })} />
        <StudioRange label="Letter spacing" unit="" min={-3} max={12} step={.1} value={read('Tracking', 0)} onChange={value => update({ [key('Tracking')]: value })} />
        {!second && ['engraved', 'debossed', 'embossed', 'cast', 'moulded'].includes(settings.textMethod) && <StudioRange label="Relief" unit="" min={.15} max={2} step={.05} value={settings.textDepth} onChange={textDepth => update({ textDepth })} />}
        {!second && <StudioRange label="Outline" min={0} max={10} step={.5} value={settings.textOutline ?? 0} onChange={textOutline => update({ textOutline })} />}
        <div className="patch-colours">{!['engraved', 'debossed', 'embossed', 'cast'].includes(settings.textMethod) && <Colour label="Letters" value={second ? settings.text2Colour ?? settings.textColour : settings.textColour} onChange={hex => update({ [key('Colour')]: hex })} />}
          {!second && Boolean(settings.textOutline) && <Colour label="Outline" value={settings.textOutlineColour ?? '#1F1F21'} onChange={textOutlineColour => update({ textOutlineColour })} />}
          <button type="button" className="patch-link" onClick={() => edit(line)}>Place on patch</button><button type="button" className="patch-link" aria-label={second ? 'Remove second line' : 'Remove wording'} onClick={() => update({ [line]: '' })}><Trash2 size={13} /></button></div>
      </>}
    </div>;
  };

  return <section aria-label="Patch construction" className="patch-studio">
    <div className="patch-tabs patch-studio-tabs" role="group" aria-label="Patch settings">{TABS.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</div>
    <input ref={input} type="file" accept={`.png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml,${ILLUSTRATOR_ACCEPT}`} aria-label="Patch artwork file" className="hidden" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void upload(file); }} />

    {tab === 'Shape' && <>
      <Choice label="Cut" value={settings.designMode} options={[['backed', 'Patch shape'], ['logo', 'Round the design']]} onChange={designMode => { if (editing) selectPatchPart(detail.id, null); update({ designMode, ...(designMode === 'logo' && detail.patch?.cutBorder === undefined ? { cutBorder: 4 } : {}) }); }} />
      {cut ? <>
        {!settings.artwork && !settings.motif && !settings.text?.trim() && <p className="patch-hint">Add an emblem, artwork or wording first. The patch is then cut to its outline.</p>}
        <StudioRange label="Border kept" min={0} max={20} step={.5} value={settings.cutBorder} onChange={cutBorder => update({ cutBorder })} />
        <p className="patch-hint">See-through parts of the artwork stay open.</p>
      </> : <>
        <button type="button" className="patch-wide-button" aria-pressed={editing} onClick={() => { if (editing) selectPatchPart(detail.id, null); else { if (settings.shape !== 'custom') onChange(shapeAsPoints(detail)); edit('shape'); } }}><Spline size={15} />{editing ? 'Done with the shape' : 'Edit this shape'}</button>
        {editing && <div className="patch-block">
          <p className="patch-hint">Drag a point to move it, or a small dot to add one. Double-click a point to bend it.</p>
          <Switch label="Match both sides" icon={<FlipHorizontal2 size={14} />} checked={Boolean(settings.mirrorNodes)} onChange={mirrorNodes => update({ mirrorNodes })} />
          {node && <><Choice label="This point" value={node.in || node.out ? 'smooth' : 'corner'} options={[['corner', 'Corner'], ['smooth', 'Bend']]} onChange={value => setNodes(nodes => bendNode(nodes, selection.node!, value === 'smooth'))} />
            {!node.in && !node.out && <StudioRange label="Round this corner" min={0} max={100} value={Math.round(node.r ?? settings.cornerRadius * 2)} onChange={r => setNodes(nodes => nodes.map((item, index) => index === selection.node ? { ...item, r } : item))} />}
            <button type="button" className="patch-link" disabled={(settings.nodes?.length ?? 0) < 4} onClick={() => { const at = selection.node; selectPatchPart(detail.id, 'shape', null); setNodes(nodes => nodes.filter((_, index) => index !== at)); }}><Trash2 size={13} />Remove point</button></>}
        </div>}
        {(settings.shape === 'custom' || settings.shape === 'auto' && !settings.contour || settings.shape in PATCH_OUTLINES && 'poly' in PATCH_OUTLINES[settings.shape as PatchOutline] && !['rectangle', 'square', 'pill'].includes(settings.shape)) && <StudioRange label="Rounded corners" min={0} max={50} value={Math.round(settings.cornerRadius)} onChange={cornerRadius => update({ cornerRadius })} />}
        <Switch label="Keep proportions when resizing" checked={!detail.freeResize} onChange={keep => onChange({ freeResize: keep ? undefined : true })} />
        {(['Basic', 'Badges', 'Banners', 'Fun'] as const).map(group => <div key={group} className="patch-block"><h5>{group}</h5><div className="patch-shapes">
          {(Object.keys(PATCH_OUTLINES) as PatchOutline[]).filter(id => PATCH_OUTLINES[id].group === group).map(id => <button key={id} type="button" aria-label={PATCH_OUTLINES[id].label} aria-pressed={settings.shape === id} onClick={() => chooseShape(id)}><ShapePicture d={outlinePictures[id]} /><span>{PATCH_OUTLINES[id].label}</span></button>)}
        </div></div>)}
        {settings.artwork && <button type="button" className="patch-wide-button" aria-pressed={settings.shape === 'auto'} onClick={() => chooseShape('auto')}>Follow the artwork’s outline</button>}
        {settings.shape === 'auto' && !settings.contour && <p role="status" className="patch-hint">This artwork has no see-through edge to follow, so a rounded rectangle is used.</p>}
      </>}
    </>}

    {tab === 'Material' && <>
      {PATCH_MATERIAL_GROUPS.map(group => <div key={group.label} className="patch-block"><h5>{group.label}</h5><div className="patch-materials">{group.items.map(material => <button key={material} type="button" aria-label={PATCH_TYPES[material]} aria-pressed={settings.material === material} onClick={() => chooseMaterial(material)}><PatchPicture look={swatches[material]} ratio={material === 'buttonBadge' ? 1 : 1.25} /><span>{PATCH_TYPES[material].replace(/ patch$/, '').replace(' wire', '')}</span></button>)}</div></div>)}
      {plated && <div className="patch-block"><h5>Plating</h5><div className="patch-platings" role="group" aria-label="Metal plating">{PATCH_PLATINGS.map(([label, hex]) => <button key={label} type="button" aria-label={`${label} plating`} aria-pressed={(enamel ? detail.outline : detail.fill).toUpperCase() === hex} onClick={() => onChange(enamel ? { outline: hex } : { fill: hex })}><i style={{ background: `linear-gradient(135deg,#fff9,transparent 45%,#0004),${hex}` }} />{label}</button>)}</div>
        <Choice label="Metal" value={settings.surfaceFinish} options={[['polished', 'Polished'], ['brushed', 'Brushed'], ['matte', 'Matte'], ['antique', 'Antique']]} onChange={surfaceFinish => update({ surfaceFinish })} />
        {enamel && <Choice label="Enamel" value={settings.enamelFinish} options={[['gloss', 'Gloss'], ['glitter', 'Glitter'], ['pearl', 'Pearl']]} onChange={enamelFinish => update({ enamelFinish })} />}</div>}
      <div className="patch-block"><h5>Adjust</h5>
        <Choice label="Height" value={settings.depth} options={(Object.keys(PATCH_DEPTHS) as (keyof typeof PATCH_DEPTHS)[]).map(id => [id, PATCH_DEPTHS[id].replace(' raise', '')] as const)} onChange={depth => update({ depth })} />
        <StudioRange label="Texture size" min={30} max={300} step={5} value={settings.textureScale} onChange={textureScale => update({ textureScale })} />
        <StudioRange label="Texture strength" min={0} max={200} step={5} value={settings.textureStrength} onChange={textureStrength => update({ textureStrength })} />
        <StudioRange label="Texture direction" unit="°" min={-90} max={90} value={settings.textureAngle} onChange={textureAngle => update({ textureAngle })} />
        <StudioRange label="Shine" min={0} max={100} value={settings.shine} onChange={shine => update({ shine })} />
        <StudioRange label="Worn look" min={0} max={100} value={settings.wear} onChange={wear => update({ wear })} /></div>
    </>}

    {tab === 'Design' && <>
      <div className="patch-block"><h5>Your artwork</h5>
        <div className="patch-colours"><button type="button" className="patch-wide-button" disabled={busy} onClick={() => input.current?.click()}><Upload size={14} />{busy ? 'Opening…' : settings.artwork ? 'Replace artwork' : 'Upload artwork'}</button>{settings.artwork && <button type="button" className="patch-link" aria-label="Remove patch artwork" onClick={() => update({ artwork: undefined, artworkName: undefined, contour: undefined, artworkRatio: undefined, ...(settings.shape === 'auto' ? { shape: 'rounded' } : {}) })}><Trash2 size={14} /></button>}</div>
        {error && <p role="alert" className="patch-hint">{error}</p>}
        {settings.artwork && <><StudioRange label="Artwork size" min={5} max={200} value={Math.round(settings.artworkScale)} onChange={artworkScale => update({ artworkScale })} />
          <div className="patch-colours"><button type="button" className="patch-link" onClick={() => edit('artwork')}>Place on patch</button></div>
          {cut && <Switch label="Keep its own colours" checked={settings.preserveColours} onChange={preserveColours => update({ preserveColours })} />}</>}</div>
      <div className="patch-block"><h5>Emblem</h5><div className="patch-motifs"><button type="button" aria-label="No emblem" aria-pressed={!settings.motif} onClick={() => update({ motif: undefined })}><span>None</span></button>{(Object.keys(PATCH_MOTIFS) as PatchMotif[]).map(id => <button key={id} type="button" aria-label={PATCH_MOTIFS[id].label} aria-pressed={settings.motif === id} onClick={() => update({ motif: id })}><MotifPicture id={id} /></button>)}</div>
        {settings.motif && <><StudioRange label="Emblem size" min={5} max={200} value={Math.round(settings.motifScale ?? 70)} onChange={motifScale => update({ motifScale })} />
          <div className="patch-colours">{([1, 2, 3] as const).filter(ink => (PATCH_MOTIFS[settings.motif!].parts as readonly { ink: number }[]).some(part => part.ink === ink)).map(ink => { const name = (['motifColour', 'motifColour2', 'motifColour3'] as const)[ink - 1]; return <Colour key={ink} label={['Main', 'Second', 'Line'][ink - 1]} value={settings[name]} onChange={hex => update({ [name]: hex })} />; })}<button type="button" className="patch-link" onClick={() => edit('motif')}>Place on patch</button></div></>}</div>
      {(settings.artwork || settings.motif) && PATCH_MATERIAL_APPLICATIONS[settings.material].length > 1 && <label className="patch-field"><span>Artwork and emblem are</span><MaterialSelect aria-label="Patch artwork application" value={settings.application} onChange={event => update({ application: event.target.value as PatchSettings['application'] })}>{PATCH_MATERIAL_APPLICATIONS[settings.material].map(value => <option key={value} value={value}>{PATCH_APPLICATIONS[value]}</option>)}</MaterialSelect></label>}
      {settings.application === 'moulded' && <Choice label="Relief" value={settings.relief} options={[['raised', 'Raised'], ['recessed', 'Pressed in']]} onChange={relief => update({ relief })} />}
      {wording('text')}{(settings.text?.trim() || settings.text2) && wording('text2')}
    </>}

    {tab === 'Edge' && (cut ? <><StudioRange label="Border kept" min={0} max={20} step={.5} value={settings.cutBorder} onChange={cutBorder => update({ cutBorder })} /><p className="patch-hint">This patch is cut round its design. Choose “Patch shape” under Shape for sewn edges.</p></> : <>
      {patchEdges(settings.material).length > 1 && <div className="patch-block"><h5>Edge</h5><div className="patch-materials">{patchEdges(settings.material).map(edge => <button key={edge} type="button" aria-label={PATCH_EDGES[edge]} aria-pressed={settings.edgeStyle === edge} onClick={() => update({ edgeStyle: edge })}><PatchPicture look={edgeLooks[edge]} ratio={1.25} /><span>{PATCH_EDGES[edge].replace(/ (edge|stitch edge)$/, '')}</span></button>)}</div></div>}
      <StudioRange label={plated ? 'Metal rim' : 'Border'} min={0} max={12} step={.5} value={settings.borderThickness} onChange={borderThickness => update({ borderThickness })} />
      {(settings.finish === 'stitched' || settings.finish === 'sewOn') && <div className="patch-block"><Switch label="Show the stitching" checked={settings.stitchedEdge} onChange={stitchedEdge => update({ stitchedEdge })} />
        {settings.stitchedEdge && <><label className="patch-field"><span>Stitch</span><MaterialSelect aria-label="Patch stitch" value={settings.stitchStyle} onChange={event => update({ stitchStyle: event.target.value as PatchSettings['stitchStyle'] })}>{Object.entries(PATCH_STITCHES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</MaterialSelect></label>
          <StudioRange label="Distance from edge" unit="" min={0} max={20} step={.5} value={settings.stitchInset} onChange={stitchInset => update({ stitchInset })} /><StudioRange label="Stitch length" min={40} max={300} step={5} value={settings.stitchLength} onChange={stitchLength => update({ stitchLength })} /><StudioRange label="Thread thickness" min={40} max={300} step={5} value={settings.stitchWeight} onChange={stitchWeight => update({ stitchWeight })} /></>}</div>}
    </>)}

    {tab === 'Attach' && <div className="patch-attach" role="group" aria-label="How it is attached">{patchAttachments(settings.material).map(finish => <button key={finish} type="button" aria-pressed={settings.finish === finish} onClick={() => update({ finish })}>{PATCH_FINISHES[finish]}</button>)}{isPin(settings.material) && <p className="patch-hint">The fixing sits behind the garment, so only its shadow shows.</p>}</div>}
  </section>;
}
