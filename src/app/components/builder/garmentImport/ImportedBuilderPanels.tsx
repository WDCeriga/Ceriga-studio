import { RotateCcw, Unlink } from 'lucide-react';
import { importedBuilderCategories, importedControlGroups, importedPartColor, type ImportedGarment } from '../../../data/importedGarment';
import { importedColourPanels } from '../../../data/importedGarmentColourPanels';
import { constructionRegionsForView, separateConstructionControls, type ConstructionRegion } from '../../../data/importedConstructionRegions';
import './garment-import.css';

type View = 'front' | 'back';
type Category = keyof typeof importedBuilderCategories;

/** Which of an uploaded garment's parts each Construction page shows. */
export const IMPORTED_PAGE_CATEGORIES: Record<string, Category[]> = {
  'Neck & Collar': ['neck-hood'],
  'Sleeves': ['sleeves'],
  'Hem & Cuffs': ['hem-cuffs'],
  'Details & trims': ['pockets-zips', 'trims-details', 'custom-details'],
  'Seams & panelling': ['fabric-colour', 'sleeves', 'neck-hood', 'hem-cuffs'],
};

function Heading({ eyebrow, title }: { eyebrow?: string; title: string }) {
  return <header className="ib-heading">{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></header>;
}

/** An uploaded garment's parts for one Construction page: pick, colour, delete with Backspace, restore. */
export function ImportedPartsInspector({ title, value, view, categories, colors, selectedId, onSelect, onColor, onChange, note }: {
  title: string; value: ImportedGarment; view: View; categories: Category[];
  colors?: Partial<Record<string, string>>; selectedId: string | null; onSelect: (id: string | null) => void;
  onColor: (id: string, colour: string) => void; onChange: (value: ImportedGarment) => void; note?: string;
}) {
  const panels = importedColourPanels(value);
  const parentId = (id: string) => panels.find(panel => panel.id === id)?.partId ?? id;
  const removed = new Set(value.removedRegions ?? []);
  const regions = (['front', 'back'] as const).flatMap(side => constructionRegionsForView(value, side)?.regions ?? []);
  const groups = importedControlGroups(value, true, colors)
    .filter(group => categories.includes(group.category))
    .map(group => ({ ...group, parts: group.parts.filter(part => part.view === view && !removed.has(parentId(part.id))), details: group.details.filter(detail => detail.view === view && !removed.has(detail.partId)) }))
    .filter(group => group.parts.length || group.details.length);
  const removedHere = [...removed].map(id => regions.find(region => region.id === id)).filter((region): region is ConstructionRegion =>
    Boolean(region && region.view === view && categories.includes(region.builderCategory as Category)));
  return <div className="ib-panel">
    <Heading eyebrow="Your garment" title={title}/>
    {groups.length ? <ul className="ib-list" aria-label={`${title} parts`}>{groups.map(group => {
      const colourPart = group.parts.find(part => part.colorable);
      const ids = [...group.parts, ...group.details].map(part => parentId(part.id));
      const on = Boolean(selectedId && ids.includes(selectedId));
      const name = ids.length > 1 ? group.name.replace(/^(left|right)\s+/i, '').replace(/^./, letter => letter.toUpperCase()) : group.name;
      return <li key={group.id} data-selected={on || undefined}>
        <button type="button" className="ib-name" aria-pressed={on} onClick={() => onSelect(on ? null : ids[0])}>{name}</button>
        {group.parts.length > 1 && group.parts.every(part => constructionRegionsForView(value, part.view)?.regions.some(region => region.id === part.id)) &&
          <button type="button" className="ib-icon" title="Colour each side on its own" aria-label={`Edit ${group.name} separately`} onClick={() => onChange(separateConstructionControls(value, group.parts[0].view, group.parts[0].id))}><Unlink size={14}/></button>}
        {colourPart ? <label className="ib-swatch" title={`${group.name} colour`} style={{ background: importedPartColor(colourPart, colors) }}>
          <input type="color" aria-label={`${group.name} colour`} value={importedPartColor(colourPart, colors)} onChange={event => onColor(colourPart.id, event.target.value)}/></label>
          : <input type="checkbox" className="ib-check" aria-label={`${group.name} visible`} checked={!value.hiddenDetailGroups?.includes(group.id)}
            onChange={event => onChange({ ...value, hiddenDetailGroups: event.target.checked ? value.hiddenDetailGroups?.filter(id => id !== group.id) : [...(value.hiddenDetailGroups ?? []), group.id] })}/>}
      </li>;
    })}</ul> : <p className="ib-empty">Nothing here on the {view}.</p>}
    {note && <p className="ib-note">{note}</p>}
    {groups.length > 0 && <p className="ib-note">Select a part, then press Delete to remove it.</p>}
    {removedHere.length > 0 && <section className="ib-removed" aria-label="Removed parts"><h3>Removed</h3>{removedHere.map(region =>
      <div key={region.id}><span>{region.label}</span><button type="button" onClick={() => onChange({ ...value, removedRegions: [...removed].filter(id => id !== region.id) })}><RotateCcw size={12}/>Restore</button></div>)}</section>}
  </div>;
}

/** Thread colour, weight and visibility for an uploaded garment. */
export function ImportedStitchInspector({ value, onChange }: { value: ImportedGarment; onChange: (value: ImportedGarment) => void }) {
  const thread = { visible: true, color: '#b09c72', weight: 1, ...value.stitches };
  const set = (patch: Partial<typeof thread>) => onChange({ ...value, stitches: { ...thread, ...patch } });
  return <div className="ib-panel">
    <Heading eyebrow="Your garment" title="Stitching"/>
    <div className="ib-row"><span>Show stitching</span><input type="checkbox" className="ib-check" checked={thread.visible} onChange={event => set({ visible: event.target.checked })} aria-label="Show stitching"/></div>
    <div className="ib-row"><span>Thread colour</span><label className="ib-swatch" style={{ background: thread.color }}><input type="color" aria-label="Thread colour" value={thread.color} onChange={event => set({ color: event.target.value })}/></label></div>
    <div className="ib-row ib-range"><span>Thread weight</span><input type="range" min="1" max="4" step=".25" aria-label="Thread weight" value={thread.weight} onChange={event => set({ weight: Number(event.target.value) })}/><output>{thread.weight.toFixed(2).replace(/\.?0+$/, '')}</output></div>
  </div>;
}
