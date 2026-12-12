import type { ReactNode } from 'react';
import { useCerigaTranslation } from '../../i18n/i18n';
import { fitOptions } from '../../data/builderSteps';
import { FABRIC_OPTIONS_FALLBACK } from '../../lib/techPackLabels';
import { specificationFields } from '../../lib/factoryOrderHistory';

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const humanize = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, c => c.toUpperCase());

/** Read-only snapshot rendering. Keep nested data intact rather than serialising it into prose. */
export function HistorySpecificationValue({ value, field = '' }: { value: unknown; field?: string }) {
  const { t, label } = useCerigaTranslation();
  const tree = (item: unknown, key: string, depth = 0): ReactNode => {
    if (item === null || item === undefined || item === '') return <span className="history-muted">—</span>;
    if(key==='quantityPlan' && item && typeof item==='object' && ([object(item).sample,...(Array.isArray(object(item).bulkRuns)?object(item).bulkRuns as unknown[]:[])].some(run=>run&&typeof run==='object'))) return <HistorySpecificationValue value={item} field="quantityPlan"/>;
    if(key==='measurements' && item && typeof item==='object'){
      const rows=Object.entries(object(item));
      const sizes=Array.from(new Set(rows.flatMap(([,row])=>Object.keys(object(row)))));
      if(sizes.length)return <div className="history-size-scroll"><table><thead><tr><th scope="col">{label('Measurement')}</th>{sizes.map(size=><th key={size} scope="col">{size.toUpperCase()}</th>)}</tr></thead><tbody>{rows.map(([name,row])=><tr key={name}><th scope="row">{label(humanize(name))}</th>{sizes.map(size=><td key={size}>{String(object(row)[size]??'—')}</td>)}</tr>)}</tbody></table></div>;
    }

    if (Array.isArray(item) && item.length && item.every(entry => entry === null || typeof entry !== 'object')) return <span className="history-inline-values">{item.map((entry, index) => <span key={index}>{index > 0 && ', '}{tree(entry, key, depth + 1)}</span>)}</span>;
    if (Array.isArray(item)) return item.length ? <div className="history-value-stack">{item.map((entry, index) => <div key={index}>{item.length > 1 && typeof entry === 'object' && entry !== null && <h4>{t('orderSpecification.option')} {index + 1}</h4>}{tree(entry, key, depth + 1)}</div>)}</div> : <span className="history-muted">—</span>;
    if (typeof item === 'object' && !Object.keys(item).length) return <span className="history-muted">—</span>;
    if (typeof item === 'object') return <dl className="history-value-grid">{Object.entries(object(item)).map(([name, entry]) => <div key={name}><dt>{label(humanize(name))}</dt><dd>{tree(entry, name, depth + 1)}</dd></div>)}</dl>;
    if (typeof item === 'boolean') return label(item ? 'Yes' : 'No');
    const raw = String(item);
    const display = (key === 'fabric' ? FABRIC_OPTIONS_FALLBACK : key === 'fit' ? fitOptions : []).find(option => option.id === raw)?.name;
    return <span className="history-scalar">{/^#[\da-f]{6}$/i.test(raw) && <i className="history-colour-swatch" style={{ backgroundColor: raw }} aria-hidden="true" />}{display ? label(display) : ['fit', 'fabric', 'method', 'type', 'construction'].includes(key) ? label(key === 'type' || key === 'construction' ? humanize(raw) : raw) : raw}</span>;
  };
  if (field !== 'quantityPlan') return <>{tree(value, field)}</>;
  const plan = object(value);
  const lines = [plan.sample, ...(Array.isArray(plan.bulkRuns) ? plan.bulkRuns : [])].filter(line => line && typeof line === 'object');
  if (!lines.length) return <>{tree(value, field)}</>;
  return <div className="history-quantity-runs">{lines.map((raw, index) => {
    const run = object(raw), bySize = object(run.bySize);
    const order = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl'];
    const sizes = Object.keys(bySize).sort((a, b) => { const x = order.indexOf(a.toLowerCase()), y = order.indexOf(b.toLowerCase()); return x < 0 && y < 0 ? a.localeCompare(b, undefined, { numeric: true }) : (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
    const total = Object.values(bySize).reduce<number>((sum, count) => sum + (typeof count === 'number' && Number.isFinite(count) ? count : 0), 0);
    return <section className="history-size-run" key={index}><header><h4>{run.kind === 'sample' ? t('manufacturerOrders.sample') : label('Bulk')} {run.kind !== 'sample' && lines.filter(line => object(line).kind !== 'sample').length > 1 ? index + (plan.sample ? 0 : 1) : null}</h4><span>{sizes.length || typeof run.targetTotal === 'number' ? t('interface.displayUnits', { count: sizes.length ? total : run.targetTotal }) : t('manufacturerOrderDetails.notRecorded')}</span></header>
      {sizes.length ? <div className="history-size-scroll"><table><thead><tr>{sizes.map(size => <th scope="col" key={size}>{size.toUpperCase()}</th>)}</tr></thead><tbody><tr>{sizes.map(size => <td key={size}>{String(bySize[size] ?? '—')}</td>)}</tr></tbody></table></div> : <p className="history-muted">{t('manufacturerOrderDetails.notRecorded')}</p>}
      {sizes.length > 0 && typeof run.targetTotal === 'number' && run.targetTotal !== total && <p className="history-muted">{label('Quantity')}: {t('interface.displayUnits', { count: run.targetTotal })}</p>}
    </section>;
  })}</div>;
}

export function HistorySpecification({ specification }: { specification: Record<string, unknown> }) {
  const { label, t } = useCerigaTranslation();
  const fields = specificationFields.filter(([key]) => specification[key] != null && specification[key] !== '');
  return <div className="history-recorded-specification">{fields.map(([key, title]) => <section key={key} className={specification[key] && typeof specification[key] === 'object' && Object.keys(specification[key] as object).length > 0 && (!Array.isArray(specification[key]) || (specification[key] as unknown[]).some(item => item && typeof item === 'object')) ? 'history-spec-field history-spec-wide' : 'history-spec-field'}>
    <h4>{label(title)}</h4><HistorySpecificationValue value={specification[key]} field={key} />
    {key === 'decoration' && <p className="history-muted">{t('orderSpecification.designUnits')}</p>}
  </section>)}</div>;
}
