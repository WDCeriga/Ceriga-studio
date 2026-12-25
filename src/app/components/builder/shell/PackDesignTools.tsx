import { useMemo, useRef, useState } from 'react';
import { packagingTemplate, PANEL_NAMES, type PackagingDesign, type PackagingPanel, type PackagingView } from '../../../data/packaging';
import { isArea, surfaceAreas } from '../../../lib/surfaceAreas';
import { copyPackPanel, layoutPack, packColours, packGround, paintPack, recolourPack, shuffled } from '../../../lib/surfaceColours';
import { applyPackDesign, packBrand, packDesignPicture, packPalette, PACK_DESIGNS, writePackBrand } from '../../../lib/surfaceDesigns';
import { readPackagingSurfaces, savePackagingSurface } from '../../../lib/surfaceMigration';
import { PackagingArtwork } from '../PackagingArtwork';
import { AreaControls, AreaStudio, ColourStudio, DesignGallery, LayerList, loadDesignFonts, SurfaceTabs } from './SurfaceStudio';

const TABS = ['Design', 'Colour', 'Layers'] as const, SCOPES = ['Whole pack', 'This side'] as const;
/** Designs, words, colours, areas and layers for one pack. */
export function PackDesignTools({ design, selection, onSelect, onChange, setControlsHost }: { design: PackagingDesign; selection: string | null; onSelect: (id: string | null) => void; onChange: (design: PackagingDesign) => void; setControlsHost: (node: HTMLElement | null) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Design'), [scope, setScope] = useState<(typeof SCOPES)[number]>('Whole pack'), [more, setMore] = useState(false), session = useRef<PackagingDesign | null>(null);
  const panel = design.selectedPanel, panels = packagingTemplate(design.templateId).panels, surfaces = useMemo(() => readPackagingSurfaces(design), [design]), value = surfaces[panel], colours = packPalette(design), ground = packGround(design, panel), brand = packBrand(design);
  const picture = useMemo(() => (id: string) => packDesignPicture(design, id, brand), [brand, design.exterior, design.templateId, design.dimensions, design.shippingLabel, Object.values(surfaces).flatMap(item => item ? surfaceAreas(item).map(area => area.shapeFillColor) : []).join()]);
  if (!value) return null;
  const commit = (next: typeof value) => onChange(savePackagingSurface(design, panel, next)), area = isArea(value, selection), only = scope === 'This side' ? [panel] : undefined, others = panels.filter(item => item !== panel), empty = !value.document.elements.length;
  const copies: [string, PackagingPanel[]][] = [['All sides', others], ...(design.category === 'box' && ['left', 'right', 'front', 'back'].includes(panel) ? [['Around the box', (['front', 'back', 'left', 'right'] as PackagingPanel[]).filter(item => item !== panel && panels.includes(item))] as [string, PackagingPanel[]]] : [])];
  const scopeTabs = <SurfaceTabs value={scope} tabs={SCOPES} onChange={setScope} />;
  return <>
    {area && <AreaControls key={selection} value={value} id={selection!} ground={ground} ink={colours.ink} onCommit={commit} onSelect={onSelect} />}
    {area && <button type="button" className="patch-link surface-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer options' : 'Effects and position'}</button>}
    <div ref={setControlsHost} className="label-context-controls" hidden={area && !more} />
    {!selection && <div className="surface-tools">
      <SurfaceTabs value={tab} tabs={TABS} onChange={setTab} />
      {tab === 'Design' && <>
        <section className="patch-block"><h5>Words</h5><div className="surface-words"><label>Name<input aria-label="Name on the pack" value={brand} maxLength={60} placeholder="YOUR BRAND" onChange={event => onChange(writePackBrand(design, event.target.value))} /></label></div></section>
        <section className="patch-block"><h5>Designs</h5>{scopeTabs}<DesignGallery designs={PACK_DESIGNS} picture={picture} onPick={id => void loadDesignFonts().then(() => onChange(applyPackDesign(design, id, brand, only)))} /></section>
        {!empty && others.length > 0 && <section className="patch-block"><h5>Copy this side to</h5><div className="patch-tabs">{copies.map(([label, to]) => <button type="button" key={label} onClick={() => onChange(copyPackPanel(design, panel, to))}>{design.category === 'box' ? label : `The ${PANEL_NAMES[others[0]].toLowerCase()}`}</button>)}</div></section>}
      </>}
      {tab === 'Colour' && <><ColourStudio colours={packColours(design)} onSession={open => { session.current = open ? design : null; }} onRecolour={(from, to) => onChange(recolourPack(session.current ?? design, from, to))} onPalette={palette => onChange(paintPack(design, palette, colours.ink))} onShuffle={() => onChange(paintPack(design, shuffled(colours), colours.ink))} />
        {scopeTabs}<AreaStudio value={value} ground={ground} ink={colours.ink} onLayout={id => onChange(layoutPack(design, id, only ?? panels, colours.ink))} onCommit={commit} onSelect={onSelect} /></>}
      {tab === 'Layers' && <LayerList value={value} onSelect={onSelect} onCommit={commit} />}
    </div>}
  </>;
}

const viewOf = (design: PackagingDesign, panel: PackagingPanel): PackagingView => design.category !== 'box' ? panel === 'back' ? 'back' : 'front' : panel.startsWith('interior') ? 'open' : ['back', 'left'].includes(panel) ? 'reverse' : 'closed';
/** The finished pack beside the flat side being edited. Press a face to edit it. */
export function PackLive({ design, onPanel }: { design: PackagingDesign; onPanel: (panel: PackagingPanel) => void }) {
  const auto = viewOf(design, design.selectedPanel), [turned, setTurned] = useState<{ panel: PackagingPanel; view: PackagingView } | null>(null), view = turned?.panel === design.selectedPanel ? turned.view : auto;
  const views: [PackagingView, string][] = design.category === 'box' ? [['closed', 'Front'], ['reverse', 'Back'], ['open', 'Open']] : [['front', 'Front'], ['back', 'Back']];
  return <div className="pack-live" onPointerDown={event => event.stopPropagation()}>
    <div onClick={event => { const face = (event.target as Element).closest('[data-packaging-panel],[data-packaging-surface]'), panel = (face?.getAttribute('data-packaging-panel') ?? face?.getAttribute('data-packaging-surface')) as PackagingPanel | null; if (panel) onPanel(panel); }}><PackagingArtwork design={design} view={view} fit /></div>
    <div className="pack-live-turn" role="group" aria-label="Turn the pack">{views.map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => { if (design.category === 'box') setTurned({ panel: design.selectedPanel, view: id }); else onPanel(id as PackagingPanel); }}>{label}</button>)}</div>
  </div>;
}
