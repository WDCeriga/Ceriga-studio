import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Columns2, Image as ImageIcon, Plus, Rows2, Shapes, Shuffle, Square, Trash2, Type } from 'lucide-react';
import type { SurfaceArtwork } from '../../../lib/artworkSurface';
import { addAreas, AREA_KINDS, AREA_LAYOUTS, areaKindInfo, areaOutline, areaParams, createArea, isFabric, layoutAreas, paintElement, removeArea, shapeArea, splitArea, surfaceAreas, SURFACE_PALETTES, updateAreas, type AreaKind, type SurfacePalette } from '../../../lib/surfaceAreas';
import { tonesFor, type DesignColour } from '../../../lib/surfaceColours';
import { DESIGN_FONTS } from '../../../lib/surfaceDesigns';
import { shapePathData } from '../../../lib/shapeGeometry';
import { ensureStudioFont } from '../../../lib/studioFontCatalog';
import { ArtworkSurfaceSvg } from '../ArtworkSurfaceSvg';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import { StudioRange } from './StudioControls';
import { artworkLayerName } from './StudioLayerDock';
import '../patches.css';
import './surface-studio.css';

let fontsReady: Promise<unknown> | undefined;
/** Ready-made designs are set to size, so their fonts must be here before anything is measured. */
export const loadDesignFonts = () => fontsReady ??= typeof document === 'undefined' ? Promise.resolve() : Promise.allSettled([...[500, 600, 700].map(weight => document.fonts.load(`${weight} 16px "Montserrat"`)), ...DESIGN_FONTS.filter(font => font !== 'Montserrat').map(font => ensureStudioFont(font))]).then(() => document.fonts.ready);
export function useDesignFonts() { const [ready, setReady] = useState(false); useEffect(() => { let alive = true; void loadDesignFonts().then(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, []); return ready; }

export function SurfaceTabs<T extends string>({ value, tabs, onChange }: { value: NoInfer<T>; tabs: readonly T[]; onChange: (tab: NoInfer<T>) => void }) {
  return <div className="patch-tabs surface-tabs" role="group" aria-label="Design tools">{tabs.map(tab => <button type="button" key={tab} aria-pressed={value === tab} onClick={() => onChange(tab)}>{tab}</button>)}</div>;
}
export function Switch({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} className="patch-switch-row" onClick={() => onChange(!checked)}><span>{label}</span><i /></button>;
}

export function DesignGallery({ designs, picture, busy, onPick }: { designs: { id: string; label: string }[]; picture: (id: string) => { value: SurfaceArtwork; ground: string }; busy?: boolean; onPick: (id: string) => void }) {
  const fonts = useDesignFonts(), draw = useDeferredValue(picture), pictures = useMemo(() => fonts ? designs.map(design => ({ ...design, ...draw(design.id) })) : [], [designs, draw, fonts]);
  const first = pictures[0]?.value.surface, wide = !first || first.width >= first.height * .8;
  return <div className="surface-designs" data-shape={wide ? 'wide' : 'tall'} aria-busy={!fonts || busy}>{fonts ? pictures.map(item => <button type="button" key={item.id} aria-label={`Use the ${item.label} design`} onClick={() => onPick(item.id)}>
    <svg viewBox={`0 0 ${item.value.surface.width} ${item.value.surface.height}`} aria-hidden="true"><path d={shapePathData({ ...item.value.surface.outline, closed: true })} fill={item.ground} /><ArtworkSurfaceSvg surface={item.value.surface} document={item.value.document} quality="gesture" /></svg><span>{item.label}</span></button>) : designs.map(design => <div key={design.id} className="surface-design-wait" />)}</div>;
}

/** While a picker is open every move starts from how the item looked before, so passing over another colour never merges the two. */
export function ColourStudio({ colours, onSession, onRecolour, onPalette, onShuffle }: { colours: DesignColour[]; onSession: (open: boolean) => void; onRecolour: (from: string, to: string) => void; onPalette: (palette: SurfacePalette) => void; onShuffle: () => void }) {
  const [open, setOpen] = useState<{ index: number; colours: DesignColour[]; hex: string } | null>(null), rows = open?.colours ?? colours;
  return <section className="patch-block"><h5>Colours</h5>
    <div className="surface-colours">{rows.map((colour, index) => { const hex = open?.index === index ? open.hex : colour.hex; return <AdvancedColorPopover key={index} value={hex} onOpenChange={next => { onSession(next); setOpen(next ? { index, colours, hex: colour.hex } : null); }} onChange={next => { const to = next.toLowerCase().slice(0, 7); if (!/^#[0-9a-f]{6}$/.test(to) || to === hex) return; setOpen(state => state && { ...state, hex: to }); onRecolour(colour.hex, to); }}><button type="button" className="surface-colour" aria-label={`Change ${colour.name.toLowerCase()} colour`}><i style={{ background: hex }} /><span>{colour.name}</span><small>{hex.toUpperCase()}</small></button></AdvancedColorPopover>; })}</div>
    <div className="surface-heading"><h5>Palettes</h5><button type="button" className="patch-link" onClick={onShuffle}><Shuffle size={13} />Shuffle</button></div>
    <div className="surface-palettes">{SURFACE_PALETTES.map(palette => <button type="button" key={palette.id} aria-label={`Use the ${palette.label} colours`} onClick={() => onPalette(palette)}><span style={{ background: palette.ground }}><b style={{ background: palette.ink }} />{palette.tones.map((tone, index) => <b key={index} style={{ background: tone }} />)}</span><small>{palette.label}</small></button>)}</div>
  </section>;
}

export function AreaKindIcon({ kind, params }: { kind: AreaKind; params?: Record<string, number> }) {
  const small = kind === 'dots' ? { count: 4, size: 55 } : kind === 'checks' ? { count: 4 } : kind === 'zigzag' ? { count: 3, depth: 40 } : kind === 'wave' ? { count: 1, depth: 50 } : kind === 'stripes' ? { count: 3, weight: 50, angle: 0 } : {};
  return <svg viewBox="0 0 28 20" aria-hidden="true"><path d={areaOutline(kind, params ?? small, 28, 20) || 'M0 0H28V20H0Z'} fill="currentColor" fillRule="evenodd" /></svg>;
}
/** How the item is divided into colour, plus the list of areas. */
export function AreaStudio({ value, ground, ink, onLayout, onCommit, onSelect }: { value: SurfaceArtwork; ground: string; ink: string; onLayout: (id: string) => void; onCommit: (value: SurfaceArtwork) => void; onSelect: (id: string) => void }) {
  const areas = surfaceAreas(value), { width, height } = value.surface, tones = tonesFor(ground, ink, areas.map(area => area.shapeFillColor ?? '')), ratio = Math.max(.62, Math.min(1.7, width / height)), w = ratio >= 1 ? 40 : 40 * ratio, h = ratio >= 1 ? 40 / ratio : 40;
  const add = (kind: AreaKind) => { const area = createArea({ kind, x: 0, y: kind === 'solid' ? height * .6 : 0, width, height: kind === 'solid' ? height * .4 : height, colour: tones[areas.length % tones.length] }); onCommit(addAreas(value, [area])); onSelect(area.id); };
  return <section className="patch-block"><h5>Colour areas</h5><p className="patch-hint">Pick a layout, then drag its edges on the {value.surface.kind === 'packagingPanel' ? 'pack' : 'label'}.</p>
    <div className="surface-layouts">{AREA_LAYOUTS.map(layout => <button type="button" key={layout.id} aria-label={`${layout.label} layout`} onClick={() => onLayout(layout.id)}><svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true"><rect width={w} height={h} fill={ground} />{layoutAreas(layout.id, w, h, tones).map(area => <path key={area.id} transform={`translate(${area.x - area.width / 2} ${area.y - area.height / 2})${area.shapePath ? ` scale(${area.width / 100} ${area.height / 100})` : ''}`} d={area.shapePath ? shapePathData(area.shapePath) : `M0 0H${area.width}V${area.height}H0Z`} fill={area.shapeFillColor} fillRule="evenodd" />)}</svg><span>{layout.label}</span></button>)}</div>
    {areas.length > 0 && <div className="surface-rows">{[...areas].reverse().map(area => <div key={area.id} className="surface-row"><AdvancedColorPopover value={area.shapeFillColor ?? '#e5e5e5'} onChange={colour => onCommit(updateAreas(value, new Map([[area.id, paintElement(area, colour)]])))}><button type="button" aria-label="Area colour" className="surface-row-swatch"><i style={{ background: area.shapeFillColor }} /></button></AdvancedColorPopover><button type="button" className="surface-row-name" onClick={() => onSelect(area.id)}>{areaKindInfo(areaParams(area).kind).label}<small>{Number(area.width.toFixed(1))} × {Number(area.height.toFixed(1))} mm</small></button><button type="button" className="surface-row-action" aria-label="Remove area" onClick={() => onCommit(removeArea(value, area.id))}><Trash2 size={14} /></button></div>)}</div>}
    <span className="surface-caption">Add an area</span><div className="surface-kinds">{AREA_KINDS.map(kind => <button type="button" key={kind.id} aria-label={`Add ${kind.label.toLowerCase()}`} onClick={() => add(kind.id)}><AreaKindIcon kind={kind.id} /><span>{kind.label}</span></button>)}</div>
  </section>;
}
/** Everything about one picked area. */
export function AreaControls({ value, id, ground, ink, onCommit, onSelect }: { value: SurfaceArtwork; id: string; ground: string; ink: string; onCommit: (value: SurfaceArtwork) => void; onSelect: (id: string | null) => void }) {
  const areas = surfaceAreas(value), area = areas.find(item => item.id === id); if (!area) return null;
  const { kind, params } = areaParams(area), plain = !area.svgPrecision, tones = [...new Set([...tonesFor(ground, ink, areas.map(item => item.shapeFillColor ?? '')), ground, ink].map(hex => hex.toLowerCase()))].slice(0, 6);
  const put = (next: typeof area) => onCommit(updateAreas(value, new Map([[id, next]]))), split = (across: 'side' | 'stack') => { const next = splitArea(value, id, across, tones.find(tone => tone !== area.shapeFillColor?.toLowerCase()) ?? ground); onCommit(next.value); onSelect(next.id); };
  const box = (x: number, y: number, width: number, height: number) => put(shapeArea({ ...area, x: x + width / 2, y: y + height / 2, width, height, rotation: 0 }, kind, params)), { width, height } = value.surface;
  return <section className="patch-studio surface-area-controls" aria-label="Colour area">
    <div className="surface-heading"><button type="button" className="patch-link" onClick={() => onSelect(null)}><ArrowLeft size={13} />Colour area</button><button type="button" className="patch-link" aria-label="Remove area" onClick={() => { onCommit(removeArea(value, id)); onSelect(null); }}><Trash2 size={13} /></button></div>
    <div className="patch-colours"><AdvancedColorPopover value={area.shapeFillColor ?? '#e5e5e5'} onChange={colour => put(paintElement(area, colour))}><button type="button" className="patch-colour"><i style={{ background: area.shapeFillColor }} />Colour</button></AdvancedColorPopover>{tones.map(tone => <button type="button" key={tone} className="surface-dot" aria-label={`Use ${tone.toUpperCase()}`} aria-pressed={area.shapeFillColor?.toLowerCase() === tone} onClick={() => put(paintElement(area, tone))}><i style={{ background: tone }} /></button>)}</div>
    {plain && <><div className="surface-kinds">{AREA_KINDS.map(item => <button type="button" key={item.id} aria-label={item.label} aria-pressed={item.id === kind} onClick={() => put(shapeArea(area, item.id))}><AreaKindIcon kind={item.id} /><span>{item.label}</span></button>)}</div>
      {areaKindInfo(kind).controls.map(item => <StudioRange key={item.key} label={item.label} value={params[item.key]} min={item.min} max={item.max} step={item.step} unit={item.unit} onChange={next => put(shapeArea(area, kind, { ...params, [item.key]: next }))} />)}</>}
    <div className="patch-choice"><span>Fill</span><div className="patch-tabs">{([['All', 0, 0, 1, 1], ['Top', 0, 0, 1, .5], ['Bottom', 0, .5, 1, .5], ['Left', 0, 0, .5, 1], ['Right', .5, 0, .5, 1]] as const).map(([label, x, y, w, h]) => <button type="button" key={label} onClick={() => box(x * width, y * height, w * width, h * height)}>{label}</button>)}</div></div>
    <div className="patch-choice"><span>Split</span><div className="patch-tabs"><button type="button" onClick={() => split('side')}><Columns2 size={13} /> Side by side</button><button type="button" onClick={() => split('stack')}><Rows2 size={13} /> Top and bottom</button></div></div>
  </section>;
}

export function LayerList({ value, onSelect, onCommit }: { value: SurfaceArtwork; onSelect: (id: string) => void; onCommit: (value: SurfaceArtwork) => void }) {
  const areas = new Set(surfaceAreas(value).map(area => area.id)), layers = [...value.document.elements].reverse().filter(element => !element.hidden && element.surfaceRole !== 'border' && !isFabric(element));
  if (!layers.length) return <p className="patch-hint">Nothing here yet. Use Add on the canvas.</p>;
  return <div className="surface-rows" aria-label="Layers">{layers.map(element => { const area = areas.has(element.id), name = element.type === 'text' ? element.content.trim() || 'Empty text' : area ? areaKindInfo(areaParams(element).kind).label : artworkLayerName(element), Icon = element.type === 'text' ? Type : element.type === 'image' ? ImageIcon : area ? Square : Shapes, colour = element.type === 'text' ? element.color : element.shapeFillColor;
    return <div key={element.id} className="surface-row"><button type="button" className="surface-row-name" aria-label={`Edit ${name.slice(0, 40)}`} onClick={() => onSelect(element.id)}><span className="surface-row-icon">{element.type === 'image' ? <img src={element.content} alt="" /> : <Icon size={15} />}</span><b style={element.type === 'text' ? { fontFamily: element.fontFamily } : undefined}>{name.slice(0, 40)}</b>{colour && element.type !== 'image' && <i style={{ background: colour }} />}</button>{!element.locked && <button type="button" className="surface-row-action" aria-label={`Remove ${name.slice(0, 40)}`} onClick={() => onCommit(removeArea(value, element.id))}><Trash2 size={14} /></button>}</div>; })}</div>;
}
export const AddWords = ({ options, onAdd }: { options: { key: string; label: string }[]; onAdd: (key: string) => void }) => options.length ? <div className="surface-add-words">{options.map(option => <button type="button" key={option.key} className="patch-link" onClick={() => onAdd(option.key)}><Plus size={12} />{option.label}</button>)}</div> : null;
