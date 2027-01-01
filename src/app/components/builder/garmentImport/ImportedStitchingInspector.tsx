import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { INK_THREAD, importedStitchesFromInk, importedStitchSetup, type ImportedGarment, type ImportedStitchSettings } from '../../../data/importedGarment';
import { constructionRegionsForView } from '../../../data/importedConstructionRegions';
import type { StitchSettings, TshirtStitching } from '../../../data/tshirtStitching';
import { StitchLineShape, StitchLinesSection, StitchSetup, STITCH_TYPES, type StitchLineState } from '../shell/StitchControls';
import { normaliseStitchLines, type StitchLine } from '../../../data/stitchLines';
import { MaterialSelect } from '../shell/MaterialSelect';
import '../shell/stitching-construction.css';

/**
 * The Builder's Stitching page for an uploaded garment: the same stitch setups, appearance, thread,
 * density, colour and notes, for the whole garment or one of its parts.
 */
export function ImportedStitchingInspector({ value, view, selectedId, onSelect, onChange, stitching, onStitching, lineState, fabric = '#f1f0eb' }: {
  stitching?: TshirtStitching; onStitching?: (value: TshirtStitching) => void; lineState?: StitchLineState; fabric?: string;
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
  const lines = normaliseStitchLines(stitching?.lines), line = lines.find(item => item.id === lineState?.lineId);
  const setLine = (next: StitchLine) => onStitching?.({ ...stitching, lines: lines.map(item => item.id === next.id ? next : item) });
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
  return <div className="materials-editor stitch-inspector ws-editor st-editor">
    <header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Stitching</h2><p>The small lines that bring it all together.</p></header>
    <div className="stitch-current"><div><small>STITCH SETUP</small><strong>{current.name}</strong></div></div>
    <section className="stitch-scope"><label>Apply to</label>
      <div role="group" aria-label="Stitch scope">{(['garment', 'part'] as const).map(next => <button key={next} type="button" aria-pressed={scope === next}
        onClick={() => { setScope(next); if (next === 'garment') onSelect(null); else if (partId) onSelect(partId); }}>{next === 'garment' ? 'Whole garment' : 'Selected part'}</button>)}</div>
      <p>{scope === 'garment' ? 'Changes update the garment stitch setup.' : 'Pick a part here or on the garment.'}</p>
      {scope === 'part' && parts.length > 0 && <MaterialSelect aria-label="Stitch garment part" value={partId} onChange={event => { setPartId(event.target.value); onSelect(event.target.value); }}>
        {parts.map(part => <option key={part.id} value={part.id}>{part.label}</option>)}</MaterialSelect>}
    </section>
    {stitching && lineState && onStitching && <StitchLinesSection stitching={stitching} onChange={onStitching} state={lineState} colour={colour} fabric={fabric}/>}
    {line && <><div className="st-target"><small>Editing</small><strong>Line {lines.indexOf(line) + 1}</strong></div><StitchLineShape line={line} onChange={setLine}/></>}
    <StitchSetup value={line ? line.settings : selected} colour={colour} fabric={fabric} allowNone={!line} inherited={Boolean(line)} onPatch={next => line ? setLine({ ...line, settings: { ...line.settings, ...next } }) : patch(next)}/>
    <button type="button" className="stitch-text-button" onClick={reset}><RotateCcw size={12}/>Reset this setup</button>
  </div>;
}
