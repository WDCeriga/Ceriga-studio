import type { CSSProperties } from 'react';
import { GARMENT_DETAIL_OPTIONS } from '../../../data/garmentDetails';
import type { ImportedGarment } from '../../../data/importedGarment';
import { FASTENER_SIZE, flapFastener, styleFlap, toggleFlap, type DrawnFlap } from '../../../data/importedFlaps';
import { translateInterface as t, useCerigaTranslation } from '../../../i18n/i18n';
import { buttonPicture } from '../ButtonRowControls';

/** The button or snap on a flap the AI drew: undo it, change it, resize it, recolour it. */
export function FlapControls({ flap, value, colors, folded, onOpen, onColor, onChange }: {
  flap: DrawnFlap; value: ImportedGarment; colors?: Partial<Record<string, string>>; onColor: (id: string, colour: string) => void; onChange: (value: ImportedGarment) => void;
  /** Only its name and colour show while something else on the page is being changed. */
  folded?: boolean; onOpen?: () => void;
}) {
  useCerigaTranslation();
  const open = Boolean(value.openFlaps?.includes(flap.id)), look = flapFastener(value, flap, colors), name = t(look.snap ? 'flap.snap' : 'flap.button');
  if (folded) return <ul className="ib-list"><li><button type="button" className="ib-name" aria-expanded={false} onClick={onOpen}>{name}</button>
    <label className="ib-swatch" style={{ background: look.colour }}><input type="color" aria-label={t('flap.colourOf', { name })} value={look.colour} onChange={event => onColor(flap.id, event.target.value)}/></label></li></ul>;
  return <section className="zip-panel button-panel" aria-label={t('flap.fastening')}>
    <div className="zip-panel-group"><div className="zip-panel-row"><h4>{name}</h4>
      <label className="ib-swatch" style={{ background: look.colour }}><input type="color" aria-label={t('flap.colourOf', { name })} value={look.colour} onChange={event => onColor(flap.id, event.target.value)}/></label></div>
      <div className="zip-segments" role="group" aria-label={t('flap.openOrClose')}>{[false, true].map(next => <button key={String(next)} type="button" aria-pressed={open === next} onClick={() => { if (open !== next) onChange(toggleFlap(value, flap.id)); }}>{t(next ? 'flap.undone' : 'flap.doneUp')}</button>)}</div>
      <p>{t('flap.pressHint')}</p></div>
    <div className="zip-panel-group"><h4>{t('flap.style')}</h4>
      <div className="zip-tiles" role="radiogroup" aria-label={t('flap.style')}>{GARMENT_DETAIL_OPTIONS.button.map(option => <button key={option.id} type="button" role="radio" aria-checked={look.variant === option.id} onClick={() => onChange(styleFlap(value, flap.id, { variant: option.id }))}><img alt="" src={buttonPicture(option.id)}/><span>{option.label}</span></button>)}</div></div>
    <div className="zip-panel-group"><div className="zip-panel-row"><h4>{t('flap.size')}</h4><output>{Math.round(look.size * 100)}%</output></div>
      <input type="range" aria-label={t('flap.sizeOf', { name })} min={FASTENER_SIZE.min} max={FASTENER_SIZE.max} step={.05} value={look.size} style={{ '--zip-fill': `${(look.size - FASTENER_SIZE.min) / (FASTENER_SIZE.max - FASTENER_SIZE.min) * 100}%` } as CSSProperties} onChange={event => onChange(styleFlap(value, flap.id, { size: event.currentTarget.valueAsNumber }))}/></div>
  </section>;
}
