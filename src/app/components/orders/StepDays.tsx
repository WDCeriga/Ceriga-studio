import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { translateInterface, type TranslationKey } from '../../i18n/i18n';
import { readSpans, STEPS, WHO, type StepReport, type StepSpan } from '../../lib/stepDays';
import { getSupabase } from '../../lib/supabaseClient';
import { Card } from '../manufacturer/order/parts';
import { useBoardText } from './board/parts';
import './step-days.css';

const text = (key: string, values?: Record<string, unknown>) => translateInterface(('stepDays.' + key) as TranslationKey, values);
const length = (days: number) => days < .75 ? text('underDay') : Math.round(days) === 1 ? text('oneDay') : text('days', { n: Math.round(days) });

/** Read once, and again when the page is looked at. A database without this report shows nothing. */
function useReport<T>(name: string, args: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null), key = JSON.stringify(args);
  useEffect(() => {
    let off = false;
    const read = () => void getSupabase().rpc(name, JSON.parse(key)).then(({ data: found, error }) => { if (!off && !error) setData(found as T); });
    setData(null); read(); window.addEventListener('focus', read);
    return () => { off = true; window.removeEventListener('focus', read); };
  }, [name, key]);
  return data;
}

/** Where the days of one order went, with the step that took longest and any step running over its usual time. */
export function StepDays({ orderId }: { orderId: string }) {
  useBoardText();
  const spans = useReport<StepSpan[]>('order_step_days', { p_order: orderId });
  if (!Array.isArray(spans) || !spans.length) return null;
  const { rows, sum, longest, open } = readSpans(spans, Date.now());
  return <Card title={text('title')} className="sd" text={longest ? text('longest', { step: text(longest.step), days: length(longest.days) }) : undefined} side={<strong className="sd-total">{open ? text('soFar', { days: length(sum) }) : length(sum)}</strong>}>
    <div className="sd-bar" aria-hidden>{rows.filter(row => row.sure).map(row => <i key={row.step} data-step={row.step} data-open={row.open || undefined} data-tip={`${text(row.step)}: ${length(row.days)}`} style={{ flexGrow: Math.max(row.days, sum * .015, .01) }} />)}</div>
    <ul className="sd-rows">{rows.map(row => <li key={row.step}>
      <i data-step={row.step} aria-hidden /><span><b>{text(row.step)}</b><small>{row.open ? text('now', { who: text(WHO[row.step]) }) : text(WHO[row.step])}</small></span>
      <span className="sd-days"><b>{row.sure ? length(row.days) : text('unknown')}</b>{row.over > 0 ? <small data-over>{text('over', { days: length(row.over) })}</small> : row.usual != null && <small>{text('usual', { days: length(row.usual) })}</small>}</span>
    </li>)}</ul>
  </Card>;
}

/** The same steps over every order of the last year: the slowest one first to see, and what is waiting longest today. */
export function StepDaysReport() {
  useBoardText();
  const report = useReport<StepReport>('admin_step_days', {});
  if (!report) return null;
  const find = (list: StepReport['bulk'], step: string) => list.find(row => row.step === step), most = Math.max(...report.bulk.concat(report.sample).map(row => Number(row.days)), 1);
  const main = report.bulk.length ? report.bulk : report.sample, slowest = main.reduce<StepReport['bulk'][number] | null>((top, row) => !top || Number(row.days) > Number(top.days) ? row : top, null);
  const shown = STEPS.filter(step => find(report.bulk, step) || find(report.sample, step));
  return <section className="st2-card sd-report"><header><div><h2>{text('title')}</h2><p>{slowest ? text('slowest', { step: text(slowest.step), days: length(Number(slowest.days)) }) : text('reportHelp')}</p></div></header>
    {shown.length ? <table><thead><tr><th scope="col">{text('step')}</th><th scope="col">{text('bulk')}</th><th scope="col">{text('sample')}</th></tr></thead>
      <tbody>{shown.map(step => <tr key={step} data-slowest={step === slowest?.step || undefined}><th scope="row"><i data-step={step} aria-hidden />{text(step)}</th>{[find(report.bulk, step), find(report.sample, step)].map((row, i) => <td key={i}>{row ? <><span className="sd-meter" aria-hidden><i data-step={step} style={{ width: Number(row.days) / most * 100 + '%' }} /></span>{length(Number(row.days))}<small>{row.orders === 1 ? text('oneOrder') : text('orders', { n: row.orders })}</small></> : '—'}</td>)}</tr>)}</tbody></table>
      : <p className="st-empty">{text('empty')}</p>}
    {report.now.length > 0 && <><h3>{text('waiting')}</h3><ul className="sd-now">{report.now.map(row => <li key={row.id}><Link to={'/superadmin/orders/' + row.id}>{row.title}</Link><span>{text(row.step)}</span><b>{length((Date.now() - Date.parse(row.since)) / 864e5)}</b></li>)}</ul></>}
  </section>;
}
