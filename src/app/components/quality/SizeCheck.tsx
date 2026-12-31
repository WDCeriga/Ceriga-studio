import { useState } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { translateInterface, translateInterfaceLabel, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { sizeResult, sizeTotals, tidyMeasure, type MeasuredSizes, type SizePlan } from '../../lib/sizeCheck';
import './size-check.css';

const said = (key: string, values?: Record<string, string | number>) => translateInterface(('sizeCheck.' + key) as TranslationKey, values);

/** Agreed size beside what was measured, one garment size at a time. Without onChange it is a report. */
export function SizeCheck({ plan, measured, onChange, disabled }: { plan: SizePlan; measured: MeasuredSizes; onChange?: (next: MeasuredSizes) => void; disabled?: boolean }) {
  useCerigaTranslation();
  const all = sizeTotals(plan, measured);
  const [chosen, setChosen] = useState(() => plan.sizes.find(size => sizeTotals(plan, measured, size).out) ?? plan.sizes[0]);
  const size = plan.sizes.includes(chosen) ? chosen : plan.sizes[0];
  const label = (key: string) => plan.oneSize && plan.sizes.length === 1 ? said('oneSize') : key.toUpperCase();
  if (!onChange && !all.done) return <p className="szc-note">{said('notMeasured')}</p>;
  return <div className="szc">
    <p className="szc-sum" data-bad={all.out > 0 || undefined} role="status">{all.out ? <TriangleAlert aria-hidden /> : <Check aria-hidden />}
      {all.out ? said('someOut', { count: all.out }) : all.done === all.wanted ? said('allGood') : said('progress', { done: all.done, total: all.wanted })}</p>
    <div className="szc-sizes" role="tablist" aria-label={said('sizes')}>{plan.sizes.map(key => { const part = sizeTotals(plan, measured, key); return <button key={key} type="button" role="tab" aria-selected={key === size} data-state={part.out ? 'out' : part.done && part.done === part.wanted ? 'ok' : undefined} onClick={() => setChosen(key)}>
      {label(key)}<small>{part.done}/{part.wanted}</small></button>; })}</div>
    <ul className="szc-list">{plan.points.filter(point => point.targets[size]).map(point => {
      const result = sizeResult(point, size, measured), value = measured[point.key]?.[size] ?? '', off = result === 'out' ? Number(value) - Number(point.targets[size]) : 0;
      return <li key={point.key} data-state={result}>
        <span><b>{translateInterfaceLabel(point.name)}</b><small>{said('agreed', { value: `${point.targets[size]}${point.allowed[size] ? ` ± ${point.allowed[size]}` : ''} ${plan.unit}` })}</small></span>
        {onChange ? <label><input inputMode="decimal" disabled={disabled} value={value} placeholder={point.targets[size]} aria-label={said('measuredFor', { name: translateInterfaceLabel(point.name), size: label(size) })}
          onChange={event => onChange({ ...measured, [point.key]: { ...measured[point.key], [size]: tidyMeasure(event.target.value) } })} /><i aria-hidden>{plan.unit}</i></label> : <strong>{value ? `${value} ${plan.unit}` : '—'}</strong>}
        <em>{result === 'ok' ? <Check aria-label={said('ok')} /> : result === 'out' ? `${off > 0 ? '+' : '−'}${Math.abs(off).toFixed(1)}` : ''}</em>
      </li>; })}</ul>
  </div>;
}
