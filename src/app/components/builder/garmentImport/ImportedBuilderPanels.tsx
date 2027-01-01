import type { GarmentDetail } from '../../../data/garmentDetails';
import type { ReactNode } from 'react';
import { RotateCcw, Unlink } from 'lucide-react';
import { importedBuilderCategories, importedControlGroups, importedPartColor, type ImportedGarment } from '../../../data/importedGarment';
import { importedColourPanels } from '../../../data/importedGarmentColourPanels';
import { constructionRegionsForView, separateConstructionControls, type ConstructionRegion } from '../../../data/importedConstructionRegions';
import { CONSTRUCTION_TYPE_LABELS, CONSTRUCTION_TYPE_HINTS, CONSTRUCTION_TYPE_OPTIONS, CONSTRUCTION_TYPE_PAGES, detectConstructionTypes, importedConstructionTypes } from '../../../data/importedConstructionTypes';
import { MaterialSelect } from '../shell/MaterialSelect';
import { FlapControls } from './FlapControls';
import { drawnFlaps, flapFastener } from '../../../data/importedFlaps';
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

/** The neck, sleeve or hem type for one Construction page: guessed from the upload, always changeable. */
function ConstructionTypeFields({ page, value, onChange }: { page: string; value: ImportedGarment; onChange: (value: ImportedGarment) => void }) {
  const fields = CONSTRUCTION_TYPE_PAGES[page];
  if (!fields) return null;
  const types = importedConstructionTypes(value), guessed = detectConstructionTypes(value);
  return <section className="ib-types" aria-label={`${page} type`}>{fields.map(field => {
    const current = types[field] ?? '';
    const options = CONSTRUCTION_TYPE_OPTIONS[field].includes(current) || !current ? CONSTRUCTION_TYPE_OPTIONS[field] : [current, ...CONSTRUCTION_TYPE_OPTIONS[field]];
    const changed = Boolean(value.constructionTypes?.[field]) && value.constructionTypes?.[field] !== guessed[field];
    return <label key={field} className="ib-type">
      <span>{CONSTRUCTION_TYPE_LABELS[field]}{!changed && guessed[field] && <small>From your upload</small>}</span>
      <MaterialSelect aria-label={CONSTRUCTION_TYPE_LABELS[field]} value={current} onChange={event => onChange({ ...value, constructionTypes: { ...value.constructionTypes, [field]: event.target.value } })}>
        {!current && <option value="">Not set</option>}
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </MaterialSelect>
      {CONSTRUCTION_TYPE_HINTS[current] && <small className="ib-type-hint">{CONSTRUCTION_TYPE_HINTS[current]}</small>}
    </label>;
  })}</section>;
}

function Heading({ eyebrow, title }: { eyebrow?: string; title: string }) {
  return <header className="ib-heading">{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></header>;
}

/** An uploaded garment's parts for one Construction page: pick, colour, delete with Backspace, restore. */
export function ImportedPartsInspector({ title, value, view, categories, colors, selectedId, onSelect, onColor, onChange, note, extra, zips = [], selectedZipId, onZip, onZipColor, onZipRestore }: {
  title: string; value: ImportedGarment; view: View; categories: Category[];
  colors?: Partial<Record<string, string>>; selectedId: string | null; onSelect: (id: string | null) => void;
  onColor: (id: string, colour: string) => void; onChange: (value: ImportedGarment) => void; note?: string; extra?: ReactNode;
  /** Zips on the garment that slide and restyle; their row opens the zip's own controls. */
  zips?: GarmentDetail[]; selectedZipId?: string | null; onZip?: (id: string | null) => void; onZipColor?: (id: string, colour: string) => void; onZipRestore?: (id: string) => void;
}) {
  const zipOf = (ids: string[]) => zips.find(zip => ids.includes(zip.importedClosureId?.replace(/#\d$/, '') ?? '') || zip.importedClosureParts?.some(part => ids.includes(part)));
  // A zip drawn as several parts is one row.
  const listed = new Set<string>();
  const panels = importedColourPanels(value);
  const parentId = (id: string) => panels.find(panel => panel.id === id)?.partId ?? id;
  const removed = new Set(value.removedRegions ?? []);
  const regions = (['front', 'back'] as const).flatMap(side => constructionRegionsForView(value, side)?.regions ?? []);
  const groups = importedControlGroups(value, true, colors)
    .filter(group => categories.includes(group.category))
    .map(group => ({ ...group, parts: group.parts.filter(part => part.view === view && !removed.has(parentId(part.id))), details: group.details.filter(detail => detail.view === view && !removed.has(detail.partId)) }))
    .filter(group => group.parts.length || group.details.length);
  const flaps = categories.includes('trims-details') ? drawnFlaps(value, view).filter(flap => !removed.has(flap.id) && !removed.has(flap.part)) : [], fasteners = new Set(drawnFlaps(value, view).map(flap => flap.id));
  const removedHere = [...removed].map(id => regions.find(region => region.id === id)).filter((region): region is ConstructionRegion =>
    Boolean(region && region.view === view && categories.includes(region.builderCategory as Category)));
  const removedZips = zips.filter(zip => zip.hidden && (zip.view ?? 'front') === view && categories.includes('Details & trims' as Category));
  return <div className="ib-panel">
    <Heading eyebrow="Your garment" title={title}/>
    <ConstructionTypeFields page={title} value={value} onChange={onChange}/>
    {groups.length ? <ul className="ib-list" aria-label={`${title} parts`}>{groups.map(group => {
      const colourPart = group.parts.find(part => part.colorable);
      const ids = [...group.parts, ...group.details].map(part => parentId(part.id));
      const on = Boolean(selectedId && ids.includes(selectedId));
      const zip = zipOf(ids);
      if (zip && listed.has(zip.id)) return null;
      // The snap or button of a flap has its own controls below.
      if (ids.every(id => fasteners.has(id))) return null;
      if (zip) listed.add(zip.id);
      const zipName = zip && (zip.importedClosureParts ? zip.name : group.name);
      if (zip) return zip.hidden ? null : <li key={group.id} data-selected={selectedZipId === zip.id || undefined}>
        <button type="button" className="ib-name" aria-pressed={selectedZipId === zip.id} onClick={() => onZip?.(selectedZipId === zip.id ? null : zip.id)}>{zipName}</button>
        <label className="ib-swatch" style={{ background: zip.fill }}><input type="color" aria-label={`${zipName} tape colour`} value={zip.fill} onChange={event => onZipColor?.(zip.id, event.target.value)}/></label>
      </li>;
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
    {flaps.map(flap => <FlapControls key={flap.id} flap={flap} value={value} colors={colors} folded={Boolean(selectedZipId && zips.some(zip => zip.id === selectedZipId))} onOpen={() => onZip?.(null)} onColor={onColor} onChange={onChange}/>)}
    {extra}
    {note && <p className="ib-note">{note}</p>}
    {groups.length > 0 && <p className="ib-note">Select a part, then press Delete to remove it.</p>}
    {removedHere.length + removedZips.length > 0 && <section className="ib-removed" aria-label="Removed parts"><h3>Removed</h3>{removedZips.map(zip => <div key={zip.id}><span>{zip.name}</span><button type="button" onClick={() => onZipRestore?.(zip.id)}><RotateCcw size={12}/>Restore</button></div>)}{removedHere.map(region =>
      <div key={region.id}><span>{region.label}</span><button type="button" onClick={() => onChange({ ...value, removedRegions: [...removed].filter(id => id !== region.id) })}><RotateCcw size={12}/>Restore</button></div>)}</section>}
  </div>;
}

/** A Garment details page for an uploaded garment. `id` stays the Builder's own tool value. */
export type ImportedConstructionPage = { id: string; label: string; hint: string };
const PART_PAGES: [string, string][] = [['Neck & Collar', 'Neck & collar'], ['Sleeves', 'Sleeves'], ['Hem & Cuffs', 'Hem & cuffs'], ['Details & trims', 'Details & trims']];
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Lower-case a name's first word for a list, leaving acronyms ("AB badge") alone. */
const lower = (text: string) => /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
/**
 * Only the pages that fit the garment that was read: a beanie has a cuff and maybe a pom-pom, not a neck or sleeves.
 * Part pages are named after the parts found ("Cuff", "Pom-pom & patch"); seams, stitching and wash fit any garment.
 */
export function importedConstructionPages(garment: ImportedGarment): ImportedConstructionPage[] {
  const pages: ImportedConstructionPage[] = [];
  const flapNames = new Map(drawnFlaps(garment, 'front').map(flap => [flap.id, flapFastener(garment, flap).name.toLowerCase()]));
  const has = (...types: string[]) => garment.parts.some(part => part.view !== 'back' && types.includes(part.semanticType));
  const isTop = has('body') && has('neckband', 'collar', 'hood', 'sleeve');
  for (const [id, fallback] of PART_PAGES) {
    const categories = IMPORTED_PAGE_CATEGORIES[id];
    // Construction ink (the drawing's own outlines) is not a part anyone edits.
    const parts = garment.parts.filter(part => part.builderCategory && categories.includes(part.builderCategory) && part.colorable !== false && !/source ink|construction.?ink/i.test(`${part.id} ${part.userFacingName ?? part.name ?? ''}`));
    if (!parts.length) {
      // Any top can still be given a zip, buttons or a pocket, even when the picture had none.
      if (id === 'Details & trims' && isTop) pages.push({ id, label: fallback, hint: 'Zips, pockets, buttons and patches' });
      continue;
    }
    // "Left cuff" and "Right cuff" are one cuff page: sides and views are dropped from the names.
    // However many pieces a zip was drawn as, it is a zip.
    const names = [...new Set(parts.map(part => (part.semanticType === 'zip' ? 'zip' : flapNames.get(part.id) || part.userFacingName || part.name || '').replace(/\s*\((front|back)\)\s*$/i, '').replace(/^(image[- ])?(left|right)[- ]+/i, '').replace(/\b(front|back)[- ]+(left|right)[- ]+/i, '').trim().replace(/\b[A-Z][a-z]+\b/g, word => word.toLowerCase())).filter(Boolean).map(cap))];
    const label = id === 'Details & trims' || !names.length ? fallback : names.length <= 2 ? [names[0], ...names.slice(1).map(lower)].join(' & ') : `${names[0]} & more`;
    const listed = names.length ? [names[0], ...names.slice(1, 4).map(lower)].join(', ') + (names.length > 4 ? '…' : '') : '';
    pages.push({ id, label, hint: listed && listed !== label ? listed : 'Type, colour and fabric' });
  }
  const panels = [...new Set(garment.parts.filter(part => part.view !== 'back' && part.builderCategory === 'fabric-colour' && part.colorable !== false && !/source ink|construction.?ink/i.test(`${part.id} ${part.userFacingName ?? ''}`))
    .map(part => (part.userFacingName || part.name || '').replace(/^(image[- ])?(left|right)[- ]+/i, '').trim()).filter(Boolean).map(name => cap(name.replace(/\b[A-Z][a-z]+\b/g, word => word.toLowerCase()))))];
  pages.push({ id: 'Seams & panelling', label: 'Seams & panelling', hint: panels.length ? [panels[0], ...panels.slice(1, 4).map(lower)].join(', ') + (panels.length > 4 ? '…' : '') : 'Draw seams and colour panels' },
    { id: 'Stitching', label: 'Stitching', hint: 'Stitch types and thread colour' },
    { id: 'Wash & Finish', label: 'Wash & finish', hint: 'Washes, dyes and wear' });
  return pages;
}
