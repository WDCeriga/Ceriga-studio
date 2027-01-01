import type { CSSProperties, ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { GARMENT_DETAIL_OPTIONS, detailAsset, type DetailBounds, type GarmentDetail } from '../../data/garmentDetails';
import { BUTTON_SIZE, PLACKETS, PLACKET_ENDS, PLACKET_WIDTH, buttonStops, isBare, openingKind, setButtonCount, pipingFor, firstButtonRange, setFirstButton, createButtonRow, isFullRow, maxButtons, moveButtons, rowLength, rowLengthRange, rowStates, sameButtons, setRowLength, withButtons, type ButtonRowLength, type PlacketStyle } from '../../data/buttonRow';
import './shell/zip-panel.css';
import './button-row.css';

const TEE = 'M22 8 9 14l5 13 6-2.500V56h22V24.500l6 2.500 5-13-13-6q-9 8-18 0Z';
const OPENINGS: { value: ButtonRowLength; label: string; bottom: number }[] = [{ value: 'henley', label: 'Henley', bottom: 28 }, { value: 'full', label: 'Full front', bottom: 56 }, { value: 'placket', label: 'Open placket', bottom: 28 }, { value: 'split', label: 'Split neck', bottom: 26 }];
export const buttonPicture = (variant: string) => `data:image/svg+xml,${encodeURIComponent(detailAsset({ type: 'button', variant } as GarmentDetail).svg.replace(/var\(--detail-(\w+), (?:none|black)\)/g, (_, channel: string) => channel === 'fill' ? '#FFFFFF' : '#1F1F1D'))}`;

/** The ways a front opens, as tiles. Used in the library, on a single button, and on a finished row. */
export function ButtonOpeningTiles({ value, disabled, onPick }: { value?: ButtonRowLength; disabled?: boolean; onPick: (length: ButtonRowLength) => void }) {
  return <div className="zip-tiles" data-kind="open" role="radiogroup" aria-label="Button opening">
    {OPENINGS.map(option => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} disabled={disabled} onClick={() => onPick(option.value)}>
      <svg viewBox="0 0 62 62" aria-hidden="true"><path d={TEE} />{option.value === 'split' ? <path className="button-tile-fill" d="M28.500 11.500 31 26l2.500-14.500" /> : option.value === 'placket'
        ? <path className="button-tile-fill" d="M25.500 11.500q1 8 2.500 11.500v5h6v-5q1.500-3.500 2.500-11.500l-3 .5q0 6-2.500 11-2.500-5-2.500-11Z" /> : <path className="button-tile-fill" d={`M28 12h6v${option.bottom - 12}h-6Z`} />}
        {(option.value === 'henley' || option.value === 'full') && Array.from({ length: option.value === 'full' ? 6 : 3 }, (_, i) => <circle key={i} className="button-tile-dot" cx="31" cy={15.5 + i * (option.value === 'full' ? 7.4 : 4.8)} r="1.3" />)}</svg>
      <span>{option.label}</span></button>)}
  </div>;
}

export function ButtonOpeningPrompt({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return <section className="zip-panel button-panel"><div className="zip-panel-group"><h4>{title}</h4>{children}<p>{hint}</p></div></section>;
}

function PlacketPicture({ style }: { style: PlacketStyle }) {
  return <svg viewBox="0 0 46 40" aria-hidden="true">
    <path className="button-tile-fill" d="M13 1h20v38H13Z" stroke={style === 'clean' || style === 'hidden' ? 'none' : undefined} />
    {(style === 'clean' || style === 'hidden') && <path className="zip-tile-line" style={{ strokeWidth: 1.2 }} d="M13 1v38" />}
    {style === 'classic' && <path className="button-tile-stitch" d="M16 2v36M30 2v36" />}
    {(style === 'clean' || style === 'hidden') && <path className="button-tile-stitch" d="M33 2v36" />}
    {style === 'ribbed' && <path style={{ strokeWidth: 1 }} d="M14 5h18M14 9h18M14 13h18M14 17h18M14 21h18M14 25h18M14 29h18M14 33h18M14 37h18" />}
    {style === 'piped' && <path className="zip-tile-line" style={{ strokeWidth: 3 }} d="M14 1v38" />}
    {style !== 'hidden' && [10, 28].map(y => <circle key={y} className="button-tile-dot" cx="23" cy={y} r="2.6" />)}
  </svg>;
}

function Slide({ label, value, min, max, step, text, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (value: number) => void }) {
  return <div className="zip-panel-group"><div className="zip-panel-row"><h4>{label}</h4><output>{text}</output></div>
    <input type="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={Math.max(min, Math.min(max, value))}
      style={{ '--zip-fill': `${Math.max(0, Math.min(100, (value - min) / (max - min || 1) * 100))}%` } as CSSProperties} onChange={event => onChange(event.currentTarget.valueAsNumber)} /></div>;
}

export function ButtonRowControls({ fabric, detail, details, bounds, cmPerUnit, onChange, onDraft }: {
  fabric: string; detail: GarmentDetail; details: GarmentDetail[]; bounds?: DetailBounds; cmPerUnit?: number;
  onChange: (detail: GarmentDetail) => void; onDraft?: (detail: GarmentDetail | null) => void;
}) {
  const row = detail.buttonRow!, full = isFullRow(detail), width = detail.opening!.width, bare = isBare(detail), kind = openingKind(detail), count = bare ? 0 : buttonStops(detail).length, most = maxButtons(detail);
  const size = (units: number) => cmPerUnit ? `${(units * cmPerUnit).toFixed(1)} cm` : `${Math.round(units)}`;
  const starts = firstButtonRange(detail), range = bounds && rowLengthRange(detail, bounds);
  const segments = <T extends string>(label: string, options: { value: T; label: string }[], value: T, pick: (value: T) => void) => <div className="zip-panel-group"><h4>{label}</h4>
    <div className="zip-segments" role="group" aria-label={label}>{options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => pick(option.value)}>{option.label}</button>)}</div></div>;
  return <section aria-label="Button opening" className="zip-panel button-panel">
    <div className="zip-panel-group"><h4>{bare ? 'Neck' : 'Buttons'}</h4>
      <div className="zip-segments" role="group" aria-label={bare ? 'Open or close the neck' : 'Open or close the buttons'}>{rowStates(detail).map(state => <button key={state.label} type="button" aria-pressed={sameButtons(state.undone, row.undone)}
        onClick={() => moveButtons(detail, state.undone, onDraft, onChange)}>{state.label}</button>)}</div>
      <p>{bare ? 'Or press it on the garment.' : 'Or press a button on the garment. Drag the top one to move it.'}</p></div>
    <div className="zip-panel-group"><h4>Opening</h4>
      <ButtonOpeningTiles value={kind} disabled={!bounds} onPick={length => { if (bounds && length !== kind) onChange(createButtonRow(details, bounds, length, detail)); }} /></div>
    {kind !== 'split' && <div className="zip-panel-group"><h4>Placket</h4>
      <div className="zip-tiles" data-columns={bare ? undefined : 5} role="radiogroup" aria-label="Placket style">{PLACKETS.filter(option => !bare || option.value !== 'clean' && option.value !== 'hidden').map(option => <button key={option.value} type="button" role="radio" aria-checked={row.placket === option.value}
        onClick={() => onChange(withButtons(detail, { placket: option.value, ...(option.value === 'piped' && !row.piping ? { piping: pipingFor(row.colour ?? fabric) } : {}) }))}><PlacketPicture style={option.value} /><span>{option.label}</span></button>)}</div>
      {row.placket === 'hidden' && <p>The buttons sit under a flap and show when it’s open.</p>}</div>}
    {!bare && <div className="zip-panel-group"><h4>Button style</h4>
      <div className="zip-tiles" role="radiogroup" aria-label="Button style">{GARMENT_DETAIL_OPTIONS.button.map(option => <button key={option.id} type="button" role="radio" aria-checked={detail.variant === option.id}
        onClick={() => onChange({ ...detail, variant: option.id })}><img alt="" src={buttonPicture(option.id)} /><span>{option.label}</span></button>)}</div></div>}
    <div className="zip-panel-row"><h4>{bare ? 'Buttons' : 'How many'}</h4><div className="button-count">
      <button type="button" aria-label="Fewer buttons" disabled={count <= 0} onClick={() => onChange(setButtonCount(detail, count - 1))}><Minus size={13} /></button><output>{count}</output>
      <button type="button" aria-label="More buttons" disabled={count >= most} onClick={() => onChange(setButtonCount(detail, count + 1))}><Plus size={13} /></button></div></div>
    {!bare && starts.max - starts.min > 4 && <Slide label="First button" min={starts.min} max={starts.max} step={1} value={buttonStops(detail)[0]} text={`${size(buttonStops(detail)[0])} down`} onChange={next => onChange(setFirstButton(detail, next))} />}
    {!bare && <Slide label="Button size" min={BUTTON_SIZE.min} max={BUTTON_SIZE.max} step={.05} value={row.size} text={cmPerUnit ? `${Math.round(width * .62 * row.size * cmPerUnit * 10)} mm` : `${Math.round(row.size * 100)}%`} onChange={next => onChange(withButtons(detail, { size: next }))} />}
    <Slide label={kind === 'split' ? 'Facing width' : 'Placket width'} min={PLACKET_WIDTH.min} max={PLACKET_WIDTH.max} step={1} value={width} text={size(width)} onChange={next => { const wider = { ...detail, opening: { ...detail.opening!, width: next } }; onChange(withButtons(wider, { count: Math.min(row.count, maxButtons(wider)) })); }} />
    {!full && range && <Slide label={kind === 'split' ? 'Split length' : 'Placket length'} min={range.min} max={range.max} step={1} value={rowLength(detail)} text={size(rowLength(detail))} onChange={next => onChange(setRowLength(detail, bounds!, next))} />}
    {kind !== 'split' && <details className="zip-panel-more"><summary>More</summary>
      {!full && row.placket !== 'ribbed' && segments('Bottom', PLACKET_ENDS, row.end, end => onChange(withButtons(detail, { end })))}
      {!bare && row.placket !== 'hidden' && detail.variant !== 'button-06' && segments('Buttonholes', [{ value: 'vertical', label: 'Upright' }, { value: 'horizontal', label: 'Across' }], row.hole, hole => onChange(withButtons(detail, { hole })))}
      {segments(bare ? 'Overlap' : 'Fastens', [{ value: 'right', label: 'Left over right' }, { value: 'left', label: 'Right over left' }], row.over, over => onChange(withButtons(detail, { over })))}
    </details>}
  </section>;
}
