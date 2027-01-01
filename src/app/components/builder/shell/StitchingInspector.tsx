import { memo, useEffect, useMemo, useState } from 'react';
import { Focus, RotateCcw } from 'lucide-react';
import { constructionStitchRows, extraStitchRows } from '../../../data/constructionStitchRows';
import { resolveStitchSettings, updateStitchSettings, TSHIRT_STITCH_REGIONS, type StitchRegion, type StitchSettings, type TshirtStitching } from '../../../data/tshirtStitching';
import type { ResolvedGarmentLayer } from '../../../data/garmentSvgCatalog';
import { hemGroupEnabled, type TshirtHemStyles } from '../../../data/tshirtHemStyles';
import { applyStitchLook, STITCH_LOOKS } from '../../../data/stitchLooks';
import { sewnInk, smoothRow } from '../../../data/sewnStitch';
import { washProduct, type WashProduct } from './washProduct';
import { normaliseStitchLines } from '../../../data/stitchLines';
import { StitchLineShape, StitchLinesSection, StitchSetup, StitchSwitch, STITCH_TYPES, type StitchLineState } from './StitchControls';

const dark = (hex: string) => { const v = /^#[\da-f]{6}$/i.test(hex) ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) : [128, 128, 128]; return v[0] * .3 + v[1] * .59 + v[2] * .11 < 125; };

type Rows = Partial<Record<StitchRegion, { x: number; y: number }[][]>>;
/** The customer's own garment, close enough to see the thread. Sewn larger than life so each style reads at this size. */
const LookPicture = memo(function LookPicture({ id, product, rows, extra, isDark }: { id: string; product?: WashProduct; rows: Rows; extra: StitchRegion[]; isDark: boolean }) {
  const across = product ? product.bounds.maxX - product.bounds.minX : 1560, slim = Boolean(product && across < (product.bounds.maxY - product.bounds.minY) * .6);
  // The thread is enlarged a little so it reads at this size, less so on a slim garment.
  const zoom = Math.min(1, across * (slim ? .8 : .56) / 875);
  const thread = useMemo(() => {
    const look = STITCH_LOOKS.find(item => item.id === id)!, settings = look.settings(isDark), size = Math.max(1.4, (id === 'clean' ? 2.4 : 3.2) * zoom);
    const regions = (Object.keys(rows) as StitchRegion[]).filter(region => ['neckline', 'shoulder', 'armhole', 'side', 'hood', 'hoodSeam', 'pocket', 'bottom', 'sleeve'].includes(region) && (!extra.includes(region) || look.added.includes(region)));
    // The two sides of a centre seam would sit on top of each other at this scale.
    const sewn = regions.flatMap(region => region === 'hoodSeam' ? (rows[region] ?? []).slice(0, 1).map(row => row.map(p => ({ x: p.x + 11, y: p.y }))) : rows[region] ?? []).filter(row => row.length > 1)
      .map(row => { const ink = sewnInk(smoothRow(row.map(p => ({ x: p.x / size, y: p.y / size }))), settings, settings.color ?? '#8a8a88', { closed: Math.hypot(row[0].x - row[row.length - 1].x, row[0].y - row[row.length - 1].y) < 3 }); return ink.sewn + ink.loose; }).join('');
    return `<g transform="scale(${size})">${sewn}</g>`;
  }, [id, rows, extra, isDark, zoom]);
  const view = useMemo(() => { if (!product) return '0 0 2048 2048';
    const { minX, minY, maxX, maxY } = product.bounds, narrow = maxX - minX < (maxY - minY) * .6, width = (maxX - minX) * (narrow ? .8 : .56); return [minX + (maxX - minX) * (narrow ? -.08 : .1), minY - (maxY - minY) * .02, width, width].map(Math.round).join(' '); }, [product]);
  return <svg className="ws-garment" viewBox={view} preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: (product ? product.under + product.over : '') + thread }}/>;
});

export function StitchingInspector({ layers, settings = {}, hems, region, onRegion, closeUp, onCloseUp, onChange, color, fabric, lineState, partColors, drawn }: {
  partColors?: Partial<Record<string, string>>; /** The garment exactly as it is on screen. */ drawn: ResolvedGarmentLayer[];
  layers: ResolvedGarmentLayer[]; settings?: TshirtStitching; hems?: TshirtHemStyles; region: StitchRegion; onRegion: (region: StitchRegion) => void;
  closeUp: boolean; onCloseUp: (on: boolean) => void; onChange: (value: TshirtStitching) => void; color: string; fabric: string; lineState: StitchLineState;
}) {
  const trousers = layers.some(layer => layer.assetId?.startsWith('studio-sweatpants:')), hooded = layers.some(layer => layer.id === 'hood');
  const names: Record<StitchRegion, string> = { ...TSHIRT_STITCH_REGIONS, ...(trousers ? { neckline: 'Waistband', armhole: 'Pocket openings', bottom: 'Leg hems', side: 'Leg seams' } : hooded ? { neckline: 'Neck seam', sleeve: 'Cuffs' } : {}) };
  const product = useMemo(() => washProduct(drawn, /^#[\da-f]{6}$/i.test(fabric) ? fabric : '#9ca3a8', partColors, false), [drawn, fabric, partColors]);
  const { available, extra, rows } = useMemo(() => {
    const rows = constructionStitchRows(layers), more = extraStitchRows(layers, rows), all = Object.keys(TSHIRT_STITCH_REGIONS) as StitchRegion[];
    return { rows: { ...rows, ...more } as Rows, extra: all.filter(id => more[id]), available: all.filter(id => (rows[id]?.length || more[id]) && hemGroupEnabled(hems, id)) };
  }, [layers, hems]);
  const [whole, setWhole] = useState(true), hidden = Boolean(settings.hidden);
  // Picking a seam on the garment edits that seam.
  const [seen, setSeen] = useState(region);
  if (seen !== region) { setSeen(region); setWhole(false); }
  useEffect(() => { if (available.length && !available.includes(region)) { onRegion(available[0]); setSeen(available[0]); } }, [available, region, onRegion]);
  const lines = normaliseStitchLines(settings.lines), line = lines.find(item => item.id === lineState.lineId);
  const style = (id: StitchRegion) => resolveStitchSettings({ ...settings, hidden: false }, id).style ?? (trousers && id === 'side' ? 'none' : 'standard');
  const sewn = (id: StitchRegion) => (!extra.includes(id) || Boolean(settings.added?.includes(id))) && style(id) !== 'none';
  const value: StitchSettings = line ? line.settings : whole ? settings.global ?? {} : { ...resolveStitchSettings({ ...settings, hidden: false }, region), ...(!sewn(region) ? { style: 'none' as const } : {}) };
  const withSeam = (base: TshirtStitching, id: StitchRegion, on: boolean): TshirtStitching => !extra.includes(id) ? base : { ...base, added: on ? [...new Set([...base.added ?? [], id])] : (base.added ?? []).filter(item => item !== id) };
  const patch = (next: StitchSettings) => {
    if (line) { onChange({ ...settings, lines: lines.map(item => item.id === line.id ? { ...item, settings: { ...item.settings, ...next } } : item) }); return; }
    // Picking a visible stitch while stitching is hidden turns it back on.
    const base = hidden && next.style && next.style !== 'none' ? { ...settings, hidden: false } : settings;
    if (whole) onChange(updateStitchSettings(base, next, region, true));
    else onChange(withSeam(updateStitchSettings(base, next, region, false), region, next.style ? next.style !== 'none' : sewn(region)));
  };
  const toggle = (id: StitchRegion, on: boolean) => {
    const restored = settings.global?.style && settings.global.style !== 'none' ? settings.global.style : 'standard';
    onChange(extra.includes(id) ? withSeam(on && style(id) === 'none' ? updateStitchSettings(settings, { style: restored }, id, false) : settings, id, on) : updateStitchSettings(settings, { style: on ? restored : 'none' }, id, false));
  };
  const target = line ? `Line ${lines.indexOf(line) + 1}` : whole ? 'Whole garment' : names[region];

  return <div className={'materials-editor stitch-inspector ws-editor st-editor' + (hidden ? ' stitch-inspector-hidden' : '')}>
    <header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Stitching</h2><p>Every seam, or your own.</p></header>
    <StitchSwitch label="Show stitching" hint={hidden ? 'Hidden. Your setup is kept.' : undefined} on={!hidden} onChange={on => onChange({ ...settings, hidden: !on })}/>
    <details className="stitch-section" open><summary><span>Quick styles</span><small>Start here</small></summary>
      <div className="ws-grid ws-looks" role="group" aria-label="Quick styles">{STITCH_LOOKS.map(look => <button key={look.id} type="button" onClick={() => { lineState.onLine(null); setWhole(true); onChange(applyStitchLook(look.id, settings, dark(fabric))); }}>
        <LookPicture id={look.id} product={product} rows={rows} extra={extra} isDark={dark(fabric)}/><span>{look.name}</span></button>)}</div></details>
    <details className="stitch-section" open><summary><span>Where</span><small>{target}</small></summary>
      <div className="st-seams" role="group" aria-label="Seams">
        <div data-selected={!line && whole || undefined}><button type="button" aria-pressed={!line && whole} onClick={() => { lineState.onLine(null); setWhole(true); }}><strong>Whole garment</strong><small>Every stitched seam</small></button></div>
        {available.map(id => <div key={id} data-selected={!line && !whole && region === id || undefined}><button type="button" aria-pressed={!line && !whole && region === id} onClick={() => { lineState.onLine(null); setWhole(false); setSeen(id); onRegion(id); }}>
          <strong>{names[id]}</strong><small>{sewn(id) ? STITCH_TYPES.find(type => type.id === style(id))?.name : 'Plain'}</small></button>
          <button type="button" role="switch" aria-checked={sewn(id)} aria-label={`Stitch the ${names[id].toLowerCase()}`} className="ws-switch" onClick={() => toggle(id, !sewn(id))}><i aria-hidden="true"/></button></div>)}</div>
      {!whole && !line && <button type="button" className="ws-add st-focus" aria-pressed={closeUp} onClick={() => onCloseUp(!closeUp)}><Focus size={13}/>{closeUp ? 'See the whole garment' : 'Look closer at this seam'}</button>}
    </details>
    <StitchLinesSection stitching={settings} onChange={onChange} state={lineState} colour={settings.global?.color ?? color} fabric={fabric}/>
    <div className="st-target"><small>Editing</small><strong>{target}</strong></div>
    {line && <StitchLineShape line={line} onChange={next => onChange({ ...settings, lines: lines.map(item => item.id === next.id ? next : item) })}/>}
    <StitchSetup value={value} colour={settings.global?.color ?? color} fabric={fabric} onPatch={patch} allowNone={!line} inherited={Boolean(line) || !whole} onDragStyle={id => ({ ...value, style: id })}/>
    <button type="button" className="stitch-text-button" onClick={() => patch({ style: 'standard', thread: 'regular', density: 10, spacingMm: 6, material: 'core-poly', color: undefined, color2: undefined, weight: undefined, sheen: undefined, bartacks: undefined, looseEnds: undefined, notes: '' })}><RotateCcw size={12}/>Reset {line ? 'this line' : whole ? 'the garment' : 'this seam'}</button>
  </div>;
}
