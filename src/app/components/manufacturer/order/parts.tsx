import type { SpecificationUnits } from '../../../lib/specificationUnits';
import { useState, type ReactNode } from 'react';
import { ORDER_SIZE_KEYS } from '../../../data/builderSteps';
import type { requestedRuns } from '../../../lib/orderPage';
import { useBoardText } from '../../orders/board/parts';
import { SpecificationDetails } from './SpecificationDetails';
import { translateInterface, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';

/** Text of the order page. Keys live in the `orderPage` section of every language file. */
export const orderText = (key: string, options?: Record<string, unknown>) => translateInterface(('orderPage.' + key) as TranslationKey, options);
export function useOrderText() { useCerigaTranslation(); return orderText; }

export function Card({ title, text, side, children, className = '' }: { title: string; text?: ReactNode; side?: ReactNode; children?: ReactNode; className?: string }) {
  return <section className={('op-card ' + className).trim()}><header><div><h2>{title}</h2>{text && <p>{text}</p>}</div>{side}</header>{children}</section>;
}
/** Rows with nothing recorded are left out, so a short tech pack gives a short card. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== false);
  return <dl className="op-facts">{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/** Every requested run by size, marking the one the client chose. */
export function QuantitiesCard({ runs, chosen, text, missing, oneSize }: { runs: ReturnType<typeof requestedRuns>; chosen?: string; text?: string; missing?: string; /** A hat or bag has no size letter. */ oneSize?: boolean }) {
  const o = useOrderText(), b = useBoardText();
  const { t } = useCerigaTranslation();
  const sizes = ORDER_SIZE_KEYS.filter(size => runs.some(run => run.bySize[size]));
  return <Card title={t('manufacturerOrderDetails.quantities')} text={text}>
    {runs.length ? <div className="op-scroll"><table className="op-sizes"><thead><tr><th scope="col">{o('run')}</th>{sizes.map(size => <th key={size} scope="col">{oneSize && sizes.length === 1 ? o('one_size') : size.toUpperCase()}</th>)}<th scope="col">{o('total')}</th></tr></thead>
      <tbody>{runs.map(run => <tr key={run.id} data-chosen={run.id === chosen || undefined}><th scope="row">{b(run.kind === 'sample' ? 'stage_sample' : 'stage_bulk')}{run.id === chosen && <i className="op-state op-done">{o('chosen')}</i>}</th>{sizes.map(size => <td key={size}>{run.bySize[size] || '—'}</td>)}<td><b>{run.total.toLocaleString()}</b></td></tr>)}</tbody></table></div>
      : <p className="ob-muted">{missing || t('manufacturerOrderDetails.notRecorded')}</p>}
  </Card>;
}

const SECTIONS = ['materials', 'measurements', 'artwork'] as const;
/** The tech pack, one part at a time. `notice` replaces it while it loads or when it cannot. */
export function SpecificationCard({ specs, text, notice, units }: { units?: SpecificationUnits; specs: Record<string, unknown>; text?: string; notice?: ReactNode }) {
  const o = useOrderText();
  const { t } = useCerigaTranslation();
  const [section, setSection] = useState<typeof SECTIONS[number]>('materials');
  return <Card title={t('manufacturerOrderDetails.specifications')} text={text}
    side={<div className="op-segment" role="group" aria-label={t('manufacturerOrderDetails.specifications')}>{SECTIONS.map(item => <button key={item} type="button" aria-pressed={item === section} onClick={() => setSection(item)}>{o('spec_' + item)}</button>)}</div>}>
    {notice ?? <SpecificationDetails specs={specs} units={units} section={section} />}
  </Card>;
}
