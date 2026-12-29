import { unitHint, type SpecificationUnits } from '../../../lib/specificationUnits';
import { useMemo, type ReactNode } from 'react';
import { activeLocale, translateInterface, translateInterfaceLabel as label, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';
import { colourText, designSummary, measurementTolerance, plain, type SpecColour, type SpecItem, type SpecRow } from '../../../lib/designSummary';

export type SpecSection = 'materials' | 'measurements' | 'artwork';
type Data = Record<string, unknown>;
const object = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};

const NOTES: Record<SpecSection, string[]> = { materials: ['fabric', 'neck', 'sleeves', 'hem', 'pockets', 'fading', 'stitching'], measurements: ['measurements'], artwork: ['prints', 'labels', 'packaging'] };
const SIZE = /^(?:x{0,4}[sl]|m|[0-9]{1,3}(?:xl)?)$/i;
const ORDER = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl'];

/** The tech pack in words: what to make it from, its measurements, and what goes on it. */
export function SpecificationDetails({ specs, section, units }: { units?:SpecificationUnits; specs: Data; section: SpecSection }) {
  const { t } = useCerigaTranslation();
  const o = (key: string) => translateInterface(('orderPage.' + key) as TranslationKey);
  const design = useMemo(() => designSummary(specs), [specs]);

  const known = (key: string, fallback: string) => { const said = o(key); return said.endsWith('orderPage.' + key) || said === key ? label(plain(fallback)) : said; };
  const partName = (id: string) => /[0-9]{4,}|[0-9a-f]{8}-/i.test(id) ? o('part_panel') : known('part_' + id, id);
  const rowName = (row: SpecRow) => row.own ? label(row.label) : row.label.startsWith('part_') ? partName(row.label.slice(5)) : known('row_' + row.label, row.label.replace('stitch_', ''));
  const said = (value: string) => value.split(' · ').map(part => label(part)).join(' · ');
  const side = (value: string) => value === 'front' || value === 'back' ? t(`garmentViews.${value}`) : value ? label(/^[a-z][\w-]*$/.test(value) ? plain(value) : value) : '—';

  const swatch = (colour: SpecColour) => <span className="op-swatch" key={colour.hex + colour.name}>{colour.hex && <i style={{ backgroundColor: colour.hex }} aria-hidden />}{colourText(colour)}{colour.name && colour.hex && <small>{colour.hex}</small>}</span>;
  const facts = (rows: [string, ReactNode][]) => <dl className="op-facts op-spec-facts">{rows.map(([name, value], index) => <div key={name + index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
  const shown = (rows: SpecRow[]) => rows.map((row): [string, ReactNode] => [rowName(row), row.colour ? row.value === row.colour.hex ? swatch(row.colour) : <span className="op-swatch"><i style={{ backgroundColor: row.colour.hex }} aria-hidden />{said(row.value)}</span> : said(row.value)]);
  const group = (title: string, children: ReactNode) => <section className="op-spec"><h3>{title}</h3>{children}</section>;
  const items = (title: string, list: SpecItem[], first: string, where: string) => group(title, <table className="op-table op-spec-table"><thead><tr><th scope="col">{first}</th><th scope="col">{where}</th><th scope="col">{o('details_column')}</th><th scope="col">{o('colours')}</th></tr></thead>
    <tbody>{list.map((item, index) => <tr key={index}><th scope="row">{item.kind === 'text' ? `“${item.title}”` : item.title ? label(item.title) : `${o('artworkImage')} ${list.slice(0, index + 1).filter(other => other.kind === 'image').length}`}</th>
      <td data-label={where}>{side(item.side)}</td><td data-label={o('details_column')}>{item.details.map(part => label(part)).join(' · ') || '—'}</td><td data-label={o('colours')}>{item.colours.length ? <span className="op-swatches">{item.colours.map(swatch)}</span> : '—'}</td></tr>)}</tbody></table>);

  const notes = Object.entries(object(specs.extraDetails)).filter(([key, value]) => NOTES[section].includes(key) && typeof value === 'string' && value.trim());
  const noted = notes.length > 0 && group(label('Notes'), <dl className="op-facts op-spec-notes">{notes.map(([key, value]) => <div key={key}><dt>{label(plain(key))}</dt><dd>{String(value)}</dd></div>)}</dl>);
  let content: ReactNode[];

  if (section === 'measurements') {
    const rows = Object.entries(object(specs.measurements)).map(([key, value]) => [key, object(value)] as const).filter(([, sizes]) => Object.values(sizes).some(value => value !== '' && value != null));
    const sizes = [...new Set(rows.flatMap(([, values]) => Object.keys(values).filter(size => SIZE.test(size) && rows.some(([, other]) => other[size] !== '' && other[size] != null))))]
      .sort((left, right) => (ORDER.indexOf(left.toLowerCase()) - ORDER.indexOf(right.toLowerCase())) || left.localeCompare(right, undefined, { numeric: true }));
    const names = object(specs.measurementLabels), unit = String(specs.measurementUnit || 'cm');
    // One figure when every size allows the same, otherwise the sizes that differ are named.
    const allowed = (key: string) => {
      const each = sizes.map(size => [size.toUpperCase(), measurementTolerance(specs, key, size)] as const).filter(([, value]) => value);
      const same = new Set(each.map(([, value]) => value));
      return !each.length ? '—' : same.size === 1 && each.length === sizes.length ? '± ' + each[0][1] : each.map(([size, value]) => `${size} ± ${value}`).join(', ');
    };
    const tolerances = unit === 'cm' && rows.some(([key]) => allowed(key) !== '—');
    content = [
      sizes.length > 0 && <div className="op-scroll" key="table"><table className="op-sizes"><caption>{t('orderSpecification.recordedUnit', { unit })}</caption><thead><tr><th scope="col">{label('Measurement')}</th>{sizes.map(size => <th key={size} scope="col">{specs.sizing === 'One size' && sizes.length === 1 ? o('one_size') : size.toUpperCase()}</th>)}{tolerances && <th scope="col">{o('tolerance')}</th>}</tr></thead>
        <tbody>{rows.map(([key, values]) => <tr key={key}><th scope="row">{label(String(names[key] ?? plain(key)))}</th>{sizes.map(size => <td key={size}>{String(values[size] ?? '') || '—'}{unitHint(values[size],unit,units?.length,activeLocale())}</td>)}{tolerances && <td>{allowed(key)}</td>}</tr>)}</tbody></table></div>,
      typeof specs.measurementStatus === 'string' && <p className="ob-muted" key="status">{label(specs.measurementStatus)}</p>,
    ];
  } else if (section === 'artwork') {
    const packaging = shown(design.packagingRows);
    content = [
      design.artwork.length > 0 && items(o('artworkTitle'), design.artwork, o('artworkTitle'), o('placement')),
      !design.artwork.length && design.methods.length > 0 && group(o('artworkTitle'), facts([[o('decoration'), design.methods.map(method => label(method)).join(', ')]])),
      design.labels.length > 0 && items(o('include_labels'), design.labels, o('labelColumn'), o('placement')),
      packaging.length > 0 && group(o('packaging'), facts(packaging)),
      design.packaging.length > 0 && items(o('packagingArtwork'), design.packaging, o('artworkTitle'), o('placement')),
    ];
  } else {
    const material = shown(design.materials);
    const weightIndex = design.materials.findIndex(row=>row.label==='weight');
    if (weightIndex>=0 && units?.weight==='oz') {
      const row = design.materials[weightIndex];
      material[weightIndex][1] = said(row.value)+unitHint(row.value.replace(/\s*gsm$/i,''),'gsm',units.weight,activeLocale());
    }
    if (design.colours.length) material.push([o('colours'), <span className="op-swatches">{design.colours.map(swatch)}</span>]);
    content = [
      material.length > 0 && group(t('orderSpecification.fabricGroup'), facts(material)),
      design.parts.length > 1 && group(o('partsTitle'), <table className="op-table op-spec-table op-spec-parts"><thead><tr><th scope="col">{o('part')}</th><th scope="col">{o('colour')}</th><th scope="col">{o('fabric')}</th></tr></thead>
        <tbody>{design.parts.map(part => <tr key={part.id}><th scope="row">{partName(part.id)}</th><td data-label={o('colour')}>{part.colour ? swatch(part.colour) : '—'}</td><td data-label={o('fabric')}>{part.fabric ? label(part.fabric) : '—'}</td></tr>)}</tbody></table>),
      design.construction.length > 0 && group(t('orderSpecification.constructionGroup'), facts(shown(design.construction))),
      design.other.length > 0 && group(o('otherDetails'), facts(shown(design.other))),
    ];
  }
  const filled = [...content, noted].filter(Boolean);
  return <div className="op-specification">{filled.length ? filled.map((item, index) => <div key={index}>{item}</div>) : <p className="ob-muted">{t('manufacturerOrderDetails.notRecorded')}</p>}</div>;
}
