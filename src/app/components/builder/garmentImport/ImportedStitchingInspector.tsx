import { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { INK_THREAD, importedStitchesFromInk, importedStitchSetup, type ImportedGarment, type ImportedStitchSettings } from '../../../data/importedGarment';
import { constructionRegionsForView } from '../../../data/importedConstructionRegions';
import type { StitchSettings, StitchStyle } from '../../../data/tshirtStitching';
import { STITCH_TYPES, StitchSample } from '../shell/StitchingInspector';
import { MaterialSelect } from '../shell/MaterialSelect';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import '../shell/stitching-construction.css';

const MATERIALS = { 'core-poly': 'Core-spun poly', cotton: 'Cotton', polyester: 'Polyester', nylon: 'Nylon' } as const;

/**
 * The Builder's Stitching page for an uploaded garment: the same stitch setups, appearance, thread,
 * density, colour and notes, for the whole garment or one of its parts.
 */
export function ImportedStitchingInspector({ value, view, selectedId, onSelect, onChange }: {
  value: ImportedGarment; view: 'front' | 'back'; selectedId: string | null;
  onSelect: (id: string | null) => void; onChange: (value: ImportedGarment) => void;
}) {
  const parts = (constructionRegionsForView(value, view)?.regions ?? [])
    .filter(region => !(value.removedRegions ?? []).includes(region.id))
    .filter((region, index, all) => all.findIndex(other => other.label === region.label) === index);
  const picked = parts.find(part => part.id === selectedId);
  const [scope, setScope] = useState<'garment' | 'part'>(picked ? 'part' : 'garment');
  const [partId, setPartId] = useState(picked?.id ?? parts[0]?.id ?? '');
  // Picking a part on the garment edits that part.
  useEffect(() => { if (picked) { setPartId(picked.id); setScope('part'); } }, [picked?.id]);
  const fallback = importedStitchesFromInk(value) ? INK_THREAD : '#b09c72';
  const garmentSetup = importedStitchSetup(value, undefined, fallback);
  const selected: ImportedStitchSettings = scope === 'part' && partId ? importedStitchSetup(value, partId, fallback) : garmentSetup;
  const style = selected.style ?? 'standard', current = STITCH_TYPES.find(type => type.id === style) ?? STITCH_TYPES[0];
  const density = selected.density ?? 10, spacing = selected.spacingMm ?? 6;
  // Parts with the same name (a left and right pocket) share one setup.
  const twins = (id: string) => { const label = parts.find(part => part.id === id)?.label; return (constructionRegionsForView(value, view)?.regions ?? []).filter(region => region.label === label).map(region => region.id); };
  const patch = (next: Partial<StitchSettings> & { visible?: boolean }) => {
    const clean = { ...next, ...(next.style ? { visible: true } : {}) };
    if (scope === 'garment') {
      // The whole garment wins over what was set on single parts.
      const overrides = Object.fromEntries(Object.entries(value.stitchOverrides ?? {}).map(([id, setup]) =>
        [id, Object.fromEntries(Object.entries(setup).filter(([key]) => !(key in clean)))]).filter(([, setup]) => Object.keys(setup).length));
      onChange({ ...value, stitches: { ...garmentSetup, ...clean } as ImportedStitchSettings, stitchOverrides: overrides });
    } else if (partId) {
      const ids = twins(partId);
      onChange({ ...value, stitchOverrides: { ...value.stitchOverrides, ...Object.fromEntries(ids.map(id => [id, { ...value.stitchOverrides?.[id], ...clean }])) } });
    }
  };
  const reset = () => {
    if (scope === 'garment') onChange({ ...value, stitches: undefined, stitchOverrides: undefined });
    else if (partId) { const ids = new Set(twins(partId)); onChange({ ...value, stitchOverrides: Object.fromEntries(Object.entries(value.stitchOverrides ?? {}).filter(([id]) => !ids.has(id))) }); }
  };
  const colour = selected.color ?? fallback;
  return <div className="materials-editor stitch-inspector">
    <header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Stitching</h2><p>The small lines that bring it all together.</p></header>
    <div className="stitch-current"><div><small>STITCH SETUP</small><strong>{current.name}</strong></div></div>
    <section className="stitch-scope"><label>Apply to</label>
      <div role="group" aria-label="Stitch scope">{(['garment', 'part'] as const).map(next => <button key={next} type="button" aria-pressed={scope === next}
        onClick={() => { setScope(next); if (next === 'garment') onSelect(null); else if (partId) onSelect(partId); }}>{next === 'garment' ? 'Whole garment' : 'Selected part'}</button>)}</div>
      <p>{scope === 'garment' ? 'Changes update the garment stitch setup.' : 'Pick a part here or on the garment.'}</p>
      {scope === 'part' && parts.length > 0 && <MaterialSelect aria-label="Stitch garment part" value={partId} onChange={event => { setPartId(event.target.value); onSelect(event.target.value); }}>
        {parts.map(part => <option key={part.id} value={part.id}>{part.label}</option>)}</MaterialSelect>}
    </section>
    <details open className="stitch-section"><summary><span>Stitch setup</span><small>{current.name}</small></summary>
      <div className="stitch-choice-grid">{STITCH_TYPES.filter(type => !['zigzag', 'triple'].includes(type.id)).map(type =>
        <button type="button" className={type.id === 'none' ? 'stitch-no-visible' : ''} key={type.id} aria-pressed={style === type.id} onClick={() => patch({ style: type.id })}>
          <StitchSample style={type.id}/><span>{type.name}</span>{style === type.id && <Check size={12}/>}</button>)}</div>
      <details className="stitch-other-types"><summary>More stitch types</summary>
        <MaterialSelect aria-label="Additional stitch type" value={['zigzag', 'triple'].includes(style) ? style : ''} onChange={event => { if (event.target.value) patch({ style: event.target.value as StitchStyle }); }}>
          <option value="">Choose another stitch</option><option value="zigzag">Zigzag</option><option value="triple">Triple needle</option></MaterialSelect></details>
      <div className="stitch-description"><StitchSample style={style} weight={selected.thread === 'heavy' ? 2 : selected.thread === 'fine' ? .8 : 1.2} density={density} spacing={spacing}/>
        <div><strong>{current.name}</strong><p>{current.description}</p></div></div>
      <label className="stitch-field-title">Appearance</label>
      <div className="stitch-appearance" role="group" aria-label="Stitch appearance">{(['fine', 'regular', 'heavy'] as const).map((weight, index) =>
        <button type="button" key={weight} aria-pressed={(selected.thread ?? 'regular') === weight} onClick={() => patch({ thread: weight })}>
          <StitchSample style={style} weight={[.7, 1.3, 2.1][index]}/><span>{['Refined', 'Standard', 'Bold'][index]}</span></button>)}</div>
    </details>
    <details className="stitch-section"><summary><span>Thread</span><small>{MATERIALS[selected.material ?? 'core-poly']}</small></summary>
      <label className="stitch-field-title">Thread material</label>
      <MaterialSelect aria-label="Thread material" value={selected.material ?? 'core-poly'} onChange={event => patch({ material: event.target.value as StitchSettings['material'] })}>
        <option value="core-poly">Core-spun polyester</option><option value="cotton">Cotton</option><option value="polyester">Polyester</option><option value="nylon">Nylon</option></MaterialSelect>
      <p className="stitch-help">Saved with this stitch setup for your production specification.</p>
    </details>
    <details className="stitch-section"><summary><span>Density & spacing</span><small>{density} SPI · {spacing} mm</small></summary>
      <div className="stitch-slider-heading"><label htmlFor="imported-stitch-density">Stitches per inch</label><span title="Stitches per inch (SPI). More stitches look finer and hold stronger.">{density} SPI</span></div>
      <StitchSample style={style} density={density} spacing={spacing}/>
      <input id="imported-stitch-density" aria-label="Stitch density" type="range" min="4" max="14" step="1" value={density} onChange={event => patch({ density: Number(event.target.value) })}/>
      <div className="stitch-range-labels">{[4, 6, 8, 10, 12, 14].map(n => <span key={n}>{n}</span>)}</div>
      <div className="stitch-slider-heading"><label htmlFor="imported-stitch-spacing">Row spacing</label><span>{spacing} mm</span></div>
      <input id="imported-stitch-spacing" aria-label="Stitch row spacing" type="range" min="3" max="10" step=".5" value={spacing} onChange={event => patch({ spacingMm: Number(event.target.value) })}/>
      <div className="stitch-range-labels"><span>3 mm</span><span>6 mm</span><span>10 mm</span></div>
    </details>
    <details className="stitch-section"><summary><span>Thread colour</span><small><i className="stitch-colour-dot" style={{ background: colour }}/>{colour}</small></summary>
      <AdvancedColorPopover value={colour} onChange={next => patch({ color: next } as Partial<StitchSettings>)}>
        <button type="button" className="stitch-colour-button"><i style={{ background: colour }}/>{colour}<span>Choose colour</span></button></AdvancedColorPopover>
      {scope === 'part' && <button type="button" className="stitch-text-button" onClick={() => patch({ color: garmentSetup.color } as Partial<StitchSettings>)}>Use garment thread colour</button>}
    </details>
    <details className="stitch-section"><summary><span>Production notes</span></summary>
      <textarea aria-label="Stitch production notes" placeholder="Seam allowance, reinforcement or factory instructions…" value={selected.notes ?? ''} onChange={event => patch({ notes: event.target.value })}/></details>
    <button type="button" className="stitch-text-button" onClick={reset}><RotateCcw size={12}/>Reset this setup</button>
  </div>;
}
