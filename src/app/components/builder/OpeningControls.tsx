import { useMemo, useState, type CSSProperties } from 'react';
import type { DetailBounds, GarmentDetail } from '../../data/garmentDetails';
import { createOpening, openingOpenAmount, placeOpening, resetOpening, setOpeningEndpoint, shapeOpening, validateOpening, type OpeningPlacement } from '../../data/garmentOpenings';
import { zipShapeOf, type ZipShape } from '../../lib/zipCurve';
import { TrimColorFamilyPicker } from './TrimColorFamilyPicker';
import type { DetailEditorState } from './GarmentDetails';
import './shell/zip-panel.css';

const TOP = 'M14 5 6 9l3 8 3-1.500V35h16V15.500L31 17l3-8-8-4q-6 5-12 0Z';
const TROUSERS = 'M13 5h14l3 30h-7l-3-19-3 19h-7Z';
const placements: { value: OpeningPlacement; label: string; line: string }[] = [
  { value: 'neckline', label: 'Neckline', line: 'M20 8v11' },
  { value: 'shoulder', label: 'Shoulder', line: 'M13 6l4 11' },
  { value: 'full-front', label: 'Full front', line: 'M20 8v27' },
  { value: 'side-seam', label: 'Side', line: 'M28 25l-8-3' },
  { value: 'hem', label: 'Hem', line: 'M20 35V24' },
  { value: 'free', label: 'Anywhere', line: 'M16 16l8 11' },
];
const trouserPlacements: typeof placements = [
  { value: 'neckline', label: 'Waist', line: 'M20 5v9' },
  { value: 'side-seam', label: 'Side', line: 'M29 25l-5-2' },
  { value: 'free', label: 'Anywhere', line: 'M15 13l1 10' },
];
const shapes: { value: ZipShape; label: string; path: string }[] = [
  { value: 'straight', label: 'Straight', path: 'M20 4v24' },
  { value: 'arc-left', label: 'Arc left', path: 'M15 4q16 12 0 24' },
  { value: 'arc-right', label: 'Arc right', path: 'M25 4q-16 12 0 24' },
  { value: 's-curve', label: 'S-curve', path: 'M20 4C4 8 36 24 20 28' },
  { value: 'custom', label: 'Custom', path: 'M12 5C22 6 10 16 20 17S30 22 27 28' },
];
const amounts = [{ value: 0, label: 'Closed' }, { value: .22, label: 'Slightly' }, { value: .55, label: 'Halfway' }, { value: 1, label: 'Open' }];
const stages = [{ value: 'before', label: 'Before' }, { value: 'path', label: 'Path' }, { value: 'construction', label: 'Cut' }, { value: 'final', label: 'Finished' }] as const;

function NumberField({ label, name, value, onChange, min, max }: { label: string; name: string; value: number; onChange: (value: number) => void; min?: number; max?: number }) {
  const [text, setText] = useState<string | null>(null);
  const display = Number.isFinite(value) ? String(Math.round(value)) : '';
  return <label>{label}
    <input type="number" aria-label={name} min={min} max={max} step="1" value={text ?? display}
      onFocus={() => setText(display)} onBlur={() => setText(null)}
      onChange={event => { setText(event.target.value); const n = event.target.valueAsNumber; if (Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) onChange(n); }} />
  </label>;
}

/** Where a zip starts now, which can differ from the tile it was placed with once its start is dragged. */
function startsAt(detail: GarmentDetail, bounds: DetailBounds | undefined, options: typeof placements): OpeningPlacement | undefined {
  const opening = detail.opening;
  if (!opening || !bounds) return opening?.attachment as OpeningPlacement | undefined;
  const near = (value: OpeningPlacement) => {
    const start = createOpening({ ...detail, opening: undefined }, bounds, value).opening?.start;
    return start && Math.min(...[start.x, 2 * (bounds.frontNeckCenterX ?? (bounds.minX + bounds.maxX) / 2) - start.x].map(x => Math.hypot(x - opening.start.x, start.y - opening.start.y))) < 130;
  };
  if (opening.attachment === 'free' || near(opening.attachment as OpeningPlacement)) return opening.attachment as OpeningPlacement;
  return options.find(option => ['neckline', 'shoulder', 'side-seam'].includes(option.value) && near(option.value))?.value ?? 'free';
}

export function OpeningControls({ detail, bounds, onChange, editor }: {
  detail: GarmentDetail; bounds?: DetailBounds; onChange: (detail: GarmentDetail) => void; editor?: DetailEditorState;
}) {
  const opening = detail.opening;
  const percent = Math.round(openingOpenAmount(detail) * 100);
  const validation = bounds && opening ? validateOpening(detail, bounds) : undefined;
  const shape = opening ? zipShapeOf(opening) : 'straight';
  const starts = bounds?.trousers ? trouserPlacements : placements;
  const placed = useMemo(() => startsAt(detail, bounds, starts), [detail, bounds, starts]);
  const stage = editor?.openingStage ?? 'final';
  return <section aria-label="Opening construction" className="zip-panel">
    {!bounds && <p role="status">Loading the garment…</p>}
    <div className="zip-panel-group">
      <h4>Starts at</h4>
      <div className="zip-tiles" data-columns="3" role="radiogroup" aria-label="Opening attachment">
        {starts.map(option => <button key={option.value} type="button" role="radio" aria-checked={placed === option.value} disabled={!bounds}
          onClick={() => bounds && onChange(placeOpening(detail, bounds, option.value))}>
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d={bounds?.trousers ? TROUSERS : TOP} /><path className="zip-tile-line" d={option.line} /></svg>
          <span>{option.label}</span></button>)}
      </div>
    </div>
    {!opening && <div className="zip-panel-group">
      <p>This zip lies on top of the fabric. Pick where it starts to sew it in, or keep its place.</p>
      <button type="button" className="zip-panel-button" disabled={!bounds} onClick={() => bounds && onChange(createOpening(detail, bounds, 'free'))}>Sew it in here</button>
    </div>}
    {opening && <>
      {validation && validation.status !== 'Valid' && <p role="status" data-opening-status={validation.status} className="zip-panel-notice">
        {validation.status === 'Invalid' ? 'This zip doesn’t fit here. Move it onto the fabric or make it longer.'
          : bounds?.openingGeometry?.fabric.length ? 'Part of this zip runs off the fabric, so it’s trimmed at the edge.'
          : 'This garment can’t be cut open, so the zip lies on top.'}</p>}
      <div className="zip-panel-group">
        <h4>Path</h4>
        <div className="zip-tiles" data-columns="5" role="radiogroup" aria-label="Zip path shape">
          {shapes.map(option => <button key={option.value} type="button" role="radio" aria-checked={shape === option.value}
            disabled={!bounds} onClick={() => bounds && onChange(shapeOpening(detail, bounds, option.value))}>
            <svg viewBox="0 0 40 32" aria-hidden="true"><path className="zip-tile-line" d={option.path} />
              {option.value === 'custom' && [[12, 5], [20, 17], [27, 28]].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="2.6" />)}</svg>
            <span>{option.label}</span></button>)}
        </div>
        {shape !== 'straight' && <p>Drag the dots on the garment to bend the zip.{shape === 'custom' && ' Drag a small dot to add a point, double-click to remove one.'}</p>}
      </div>
      {detail.variant !== 'zip-07' && <div className="zip-panel-group" role="group" aria-label="Open or close zip">
        <div className="zip-panel-row"><h4>Open</h4><output>{percent}%</output></div>
        <input type="range" min="0" max="100" step="1" aria-label="Zip opening" aria-valuetext={`${percent}% open`} value={percent}
          style={{ '--zip-fill': `${percent}%` } as CSSProperties} onChange={event => onChange({ ...detail, zipSliderPosition: event.currentTarget.valueAsNumber / 100 })} />
        <div className="zip-segments">{amounts.map(amount => <button key={amount.label} type="button" aria-pressed={percent === Math.round(amount.value * 100)}
          onClick={() => onChange({ ...detail, zipSliderPosition: amount.value })}>{amount.label}</button>)}</div>
      </div>}
      <details className="zip-panel-more"><summary>Fine-tune</summary>
        {editor?.onOpeningSnapChange && <button type="button" role="switch" className="zip-panel-switch" aria-checked={editor.openingSnap ?? false} onClick={() => editor.onOpeningSnapChange?.(!editor.openingSnap)}>
          <span>Snap to guides</span><i aria-hidden="true" /></button>}
        <div className="zip-numbers">
          {(['start', 'end'] as const).flatMap(endpoint => (['x', 'y'] as const).map(axis => <NumberField key={`${detail.id}-${endpoint}-${axis}`}
            label={`${endpoint === 'start' ? 'Start' : 'End'} ${axis.toUpperCase()}`} name={`Opening ${endpoint} ${axis}`} value={opening[endpoint][axis]} min={0} max={2048}
            onChange={value => bounds && onChange(setOpeningEndpoint(detail, bounds, endpoint, { ...opening[endpoint], [axis]: value }))} />))}
          <NumberField key={`${detail.id}-width`} label="Tape width" name="Opening width (drawing units)" value={opening.width} min={1} max={200}
            onChange={width => onChange({ ...detail, opening: { ...opening, width } })} />
        </div>
        <TrimColorFamilyPicker label="Opening facing colour" value={opening.facingColor} onChange={facingColor => onChange({ ...detail, opening: { ...opening, facingColor } })}
          onClear={() => onChange({ ...detail, opening: { ...opening, facingColor: '#D4D4D4' } })} />
        {editor?.onOpeningStageChange && <><h4>Show</h4><div className="zip-segments" role="group" aria-label="Construction stages">
          {stages.map(option => <button type="button" key={option.value} aria-pressed={stage === option.value} onClick={() => editor.onOpeningStageChange?.(option.value)}>{option.label}</button>)}
        </div></>}
        <div className="zip-panel-actions">
          <button type="button" className="zip-panel-button" onClick={() => onChange(resetOpening(detail))}>Reset zip</button>
          <button type="button" className="zip-panel-button" onClick={() => onChange({ ...detail, opening: undefined })}>Lay on top instead</button>
        </div>
      </details>
    </>}
  </section>;
}
