import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { GarmentLabel, LabelBlockKey } from '../../../data/garmentLabels';
import { isArea, surfaceAreas } from '../../../lib/surfaceAreas';
import { labelColours, layoutLabel, paintLabel, recolourLabel, shuffled } from '../../../lib/surfaceColours';
import { addLabelWords, applyLabelDesign, isSizeLabel, labelDesignPicture, labelDesigns, labelPalette, labelWordsShown, writeLabelWords } from '../../../lib/surfaceDesigns';
import { readLabelSurface, saveLabelSurface } from '../../../lib/surfaceMigration';
import { MaterialSelect } from './MaterialSelect';
import { AddWords, AreaControls, AreaStudio, ColourStudio, DesignGallery, LayerList, loadDesignFonts, SurfaceTabs } from './SurfaceStudio';

const TABS = ['Design', 'Colour', 'Layers', 'Edge'] as const;
const WORDS: { key: LabelBlockKey; label: string; sample: string }[] = [
  { key: 'brand', label: 'Brand', sample: 'YOUR BRAND' }, { key: 'size', label: 'Size', sample: 'M' }, { key: 'composition', label: 'Line or fabric', sample: '100% COTTON' }, { key: 'origin', label: 'Made in', sample: 'MADE IN PORTUGAL' }, { key: 'additional', label: 'Extra line', sample: 'EST. 2026' },
];
/** Designs, words, colours, areas and layers for one label. */
export function LabelDesignTools({ label, selection, onSelect, onChange, setControlsHost, care, edge }: { label: GarmentLabel; selection: string | null; onSelect: (id: string | null) => void; onChange: (label: GarmentLabel) => void; setControlsHost: (node: HTMLElement | null) => void; care?: ReactNode; edge?: ReactNode }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Design'), [more, setMore] = useState(false), session = useRef<GarmentLabel | null>(null);
  const value = useMemo(() => readLabelSurface(label), [label]), printed = label.construction === 'printed', ground = printed ? '#ffffff' : label.background, area = isArea(value, selection), selected = value.document.elements.find(element => element.id === selection);
  const designs = useMemo(() => labelDesigns(label), [label.category, isSizeLabel(label)]), shown = labelWordsShown(label), tabs: readonly (typeof TABS)[number][] = edge ? TABS : TABS.filter(item => item !== 'Edge');
  const picture = useMemo(() => (id: string) => labelDesignPicture(label, id), [label.brand, label.size, label.composition, label.background, label.foreground, label.widthMm, label.heightMm, label.shape, label.cut, label.fold, label.category, label.customOutline, surfaceAreas(value).map(item => item.shapeFillColor).join()]);
  const commit = (next: typeof value) => onChange(saveLabelSurface(label, next)), current = tabs.includes(tab) ? tab : 'Design';
  const words = WORDS.filter(item => label.category === 'care' ? item.key === 'brand' : shown.has(item.key) || item.key === (isSizeLabel(label) ? 'size' : 'brand'));
  const linked = selected?.followSection ? selected.frameId : undefined, areas = surfaceAreas(value);
  const linkText = (id: string) => { const target = value.document.frames.find(frame => frame.id === id && frame.leaderId); commit({ ...value, document: { ...value.document, revision: value.document.revision + 1, elements: value.document.elements.map(element => element.id === selection ? { ...element, frameId: target?.id, followSection: Boolean(target) } : element), frames: value.document.frames.map(frame => ({ ...frame, artworks: [...frame.artworks.filter(item => item !== selection), ...(frame.id === target?.id ? [selection!] : [])] })) } }); };
  return <>
    {area && <AreaControls key={selection} value={value} id={selection!} ground={ground} ink={label.foreground} onCommit={commit} onSelect={onSelect} />}
    {area && <button type="button" className="patch-link surface-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer options' : 'Effects and position'}</button>}
    <div ref={setControlsHost} className="label-context-controls" hidden={area && !more} />
    {selected?.type === 'text' && areas.some(item => item.surfaceRole === 'frame') && <label className="label-field">Move text with<MaterialSelect aria-label="Move text with" value={linked ?? ''} onChange={event => linkText(event.target.value)}><option value="">On its own</option>{areas.filter(item => item.surfaceRole === 'frame').map((item, index) => <option key={item.id} value={item.id}>Area {index + 1} · {item.layerName}</option>)}</MaterialSelect></label>}
    {!selection && <div className="surface-tools">
      <SurfaceTabs value={current} tabs={tabs} onChange={setTab} />
      {current === 'Design' && <>
        <section className="patch-block"><h5>Words</h5><div className="surface-words">{words.map(item => <label key={item.key}>{item.label}<input aria-label={item.label} value={String(label[item.key as keyof GarmentLabel] ?? '')} placeholder={item.sample} maxLength={80} onChange={event => onChange(writeLabelWords(label, item.key, event.target.value))} /></label>)}</div>
          {label.category !== 'care' && <AddWords options={WORDS.filter(item => !words.includes(item))} onAdd={key => { const made = addLabelWords(label, key as LabelBlockKey, WORDS.find(item => item.key === key)!.sample); onChange(made.label); onSelect(made.id); }} />}</section>
        {care}
        <section className="patch-block"><h5>Designs</h5><DesignGallery designs={designs} picture={picture} onPick={id => void loadDesignFonts().then(() => onChange(applyLabelDesign(label, id)))} /></section>
      </>}
      {current === 'Colour' && <><ColourStudio colours={labelColours(label)} onSession={open => { session.current = open ? label : null; }} onRecolour={(from, to) => onChange(recolourLabel(session.current ?? label, from, to))} onPalette={palette => onChange(paintLabel(label, palette))} onShuffle={() => onChange(paintLabel(label, shuffled(labelPalette(label))))} />
        <AreaStudio value={value} ground={ground} ink={label.foreground} onLayout={id => onChange(layoutLabel(label, id))} onCommit={commit} onSelect={onSelect} /></>}
      {current === 'Layers' && <LayerList value={value} onSelect={onSelect} onCommit={commit} />}
      {current === 'Edge' && edge}
    </div>}
  </>;
}
