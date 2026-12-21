import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { getSupabase } from '../../lib/supabaseClient';
import { activeLocale, translateInterface as t, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { MaterialCost } from '../materials/MaterialCost';
import { parseFactoryFinance, parseFactoryCost, formatFinanceMoney, type FactoryFinanceReport, type FinanceOrder } from '../../lib/factoryFinance';
const text = (key: string, values?: Record<string, unknown>) => t('factoryFinance.' + key as TranslationKey, values);
export function ManufacturerFinanceStatistics({
  days,
  garment,
  type,
  unverifiedReleases,
  refreshKey = 0,
  costsOnly = false,
  onSaved
}: {
  /** Shows only the orders and their cost form (used by the Statistics page). */
  costsOnly?: boolean;
  onSaved?: () => void;
  days: number;
  garment: string;
  type: string;
  refreshKey?: number;
  unverifiedReleases?:number;
}) {
  useCerigaTranslation();
  const {
      user
    } = useAuth(),
    {
      access
    } = useFactoryAccess();
  const [snapshot, setSnapshot] = useState<{
      key: string;
      data: FactoryFinanceReport;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [currency, setCurrency] = useState(''),
    [tick, setTick] = useState(0),
    [editing, setEditing] = useState<FinanceOrder | null>(null),
    [production, setProduction] = useState(''),
    [fees, setFees] = useState(''),
    [complete, setComplete] = useState(false),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState(''),
    [saved, setSaved] = useState(false);
  const permitted = !!access?.permissions.includes('analytics') && !!access?.permissions.includes('view_financial');
  const key = JSON.stringify([user?.id, access?.factoryId, access?.permissions, days, garment, type]),
    scope = useRef(key);
  scope.current = key;
  const data = snapshot?.key === key && permitted ? snapshot.data : null;
  useEffect(() => {
    setEditing(null);
    setSaving(false);
    setSaved(false);
    setSaveError('');
  }, [key]);
  useEffect(() => {
    let active = true,
      inFlight = false;
    const abort = new AbortController();
    if (!permitted || !user || !access?.factoryId) return;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      setBusy(true);
      setError(false);
      try {
        const result = await getSupabase().rpc('factory_finance_report', {
          p_days: days,
          p_garment: garment,
          p_type: type
        }).abortSignal(abort.signal);
        if (result.error) throw result.error;
        const next = parseFactoryFinance(result.data);
        if (active && scope.current === key) setSnapshot({
          key,
          data: next
        });
      } catch {
        if (active && scope.current === key) setError(true);
      } finally {
        inFlight = false;
        if (active && scope.current === key) setBusy(false);
      }
    };
    void load();
    const refresh = () => {
      if (document.visibilityState === 'visible') void load();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('ceriga-finance-updated', refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      active = false;
      abort.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('ceriga-finance-updated', refresh);
    };
  }, [key, tick, permitted, refreshKey]);
  const locale = activeLocale(),
    n = (v: number) => new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1
    }).format(v),
    date = (v: string) => new Date(v).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...(/^\d{4}-\d{2}-\d{2}$/.test(v) ? {
        timeZone: 'UTC'
      } : {})
    }),
    money = (c: string | null, cur: string) => formatFinanceMoney(c, cur, locale);
  const selected = data?.summary.find(s => s.currency === currency) ?? data?.summary[0];
  const card = (label: string, value: ReactNode, note: ReactNode) => <section className="fs-kpi"><h2>{text(label)}</h2><strong>{value}</strong><p>{note}</p></section>;
  const edit = (o: FinanceOrder) => {
    setEditing(o);
    setProduction(o.costs ? (Number(o.costs.productionCents) / 100).toFixed(2) : '');
    setFees(o.costs ? (Number(o.costs.feeCents) / 100).toFixed(2) : '');
    setComplete(o.costs?.complete ?? false);
    setSaveError('');
    setSaved(false);
  };
  const save = async () => {
    if (!editing || saving) return;
    const pc = parseFactoryCost(production),
      fc = parseFactoryCost(fees);
    if (pc === null || fc === null) {
      setSaveError('invalidCosts');
      return;
    }
    const requested = key;
    setSaving(true);
    setSaveError('');
    try {
      const result = await getSupabase().rpc('factory_record_order_costs', {
        p_order: editing.id,
        p_currency: editing.currency,
        p_production: pc,
        p_fees: fc,
        p_complete: complete,
        p_revision: editing.costs?.revision ?? 0
      });
      if (result.error) throw result.error;
      if (!result.data || result.data.order_id !== editing.id || result.data.revision !== (editing.costs?.revision ?? 0) + 1) throw Error('Invalid cost receipt');
      if (scope.current === requested) {
        setEditing(null);
        setSaved(true);
        setTick(v => v + 1);
        onSaved?.();
      }
    } catch (cause) {
      if (scope.current === requested) setSaveError((cause as {
        code?: string;
      })?.code === '40001' ? 'changed' : 'saveFailed');
    } finally {
      if (scope.current === requested) setSaving(false);
    }
  };
  if (!permitted) return null;
  return <div className="fs-finance-dashboard">
 {error && <div role="alert" className="fs-error"><span>{text('failed')}{data && <small>{text('stale')}</small>}</span><button onClick={() => setTick(v => v + 1)} disabled={busy}>{text('retry')}</button></div>}
 {!data || !selected ? <p className="fs-loading" role="status">{error ? text('unavailable') : text('loading')}</p> : <>
 <div className="fs-finance-toolbar"><p className="fs-intro">{text('basis')}{!!unverifiedReleases&&<> {t('statisticsActivity.unverified',{count:unverifiedReleases})}</>}</p><label>{text('currency')}<select value={selected.currency} onChange={e => setCurrency(e.target.value)}>{data.summary.map(s => <option key={s.currency} value={s.currency}>{String(s.currency)}</option>)}</select></label></div>
 {!costsOnly && <>
 <div className="fs-kpis">{card('orderValue', money(selected.orderValueCents, selected.currency), text('confirmedCount', {
          count: selected.confirmedOrders
        }))}{card('received', data.payoutsConfigured ? money(selected.receivedCents, selected.currency) : text('notConnected'), data.payoutsConfigured ? text('receivedNote') : text('providerMissing'))}{card('pending', data.payoutsConfigured ? money(selected.pendingCents, selected.currency) : text('notConnected'), selected.nextPayoutDate ? text('nextDate', {
          date: date(selected.nextPayoutDate)
        }) : text('dateUnknown'))}</div>
 <div className="fs-kpis">{card('profit', money(selected.profitCents, selected.currency), text('coverage', {
          recorded: selected.costedOrders,
          total: selected.confirmedOrders
        }))}{card('margin', selected.marginPercent === null ? '—' : n(selected.marginPercent) + '%', text('marginNote'))}{card('monthly', money(selected.monthToDateCents, selected.currency), <>{text('previous', {
            value: money(selected.previousMonthToDateCents, selected.currency)
          })}</>)}</div>
 <div className="fs-columns"> <section className="fs-panel"><header><div><h2>{text('monthlyTrend')}</h2><p>{text('trendNote')}</p></div><span className="fs-finance-change">{BigInt(selected.previousMonthToDateCents) > 0n ? text('monthChange', {
                percent: n(Number(BigInt(selected.monthToDateCents) - BigInt(selected.previousMonthToDateCents)) / Number(selected.previousMonthToDateCents) * 100)
              }) : text('noPrevious')}</span></header><div className="fs-bars">{selected.months.map((m, i) => {
              const peak = Math.max(1, ...selected.months.map(x => Number(x.cents)));
              return <div key={m.month}><div><span>{new Date(m.month).toLocaleDateString(locale, {
                      month: 'short',
                      year: 'numeric',
                      timeZone: 'UTC'
                    })}</span><strong>{money(m.cents, selected.currency)}</strong></div><div className="fs-track"><span className={i === selected.months.length - 1 ? 'fs-bar-primary' : ''} style={{
                    width: `${Number(m.cents) / peak * 100}%`
                  }} /></div></div>;
            })}</div></section>
 <section className="fs-panel"><header><div><h2>{text('average')}</h2><p>{text('averageNote')}</p></div></header><dl className="fs-finance-averages">{selected.averages.map(a => <div key={a.kind}><dt>{text(a.kind)}</dt><dd>{money(a.averageCents, selected.currency)}<small>{text('confirmedCount', {
                    count: a.orders
                  })}</small></dd></div>)}</dl><p className="fs-note">{text('repeatNote')}</p></section></div>
 {data.payoutsConfigured && <section className="fs-panel"><header><div><h2>{text('payouts')}</h2><p>{text('payoutNote')}</p></div></header><div className="fs-table-wrap"><table><thead><tr>{['order', 'amount', 'status', 'expected', 'receivedDate'].map(v => <th key={v}>{text(v)}</th>)}</tr></thead><tbody>{data.payouts.filter(p => p.currency === selected.currency).map((p, i) => <tr key={i}><td>{p.orderId.slice(0, 8)}</td><td>{money(p.amountCents, p.currency)}</td><td>{text(p.status)}</td><td>{p.expectedOn ? date(p.expectedOn) : '—'}</td><td>{p.receivedAt ? date(p.receivedAt) : '—'}</td></tr>)}</tbody></table></div></section>}
 </>}
 <section className="fs-panel"><header><div><h2>{text('orders')}</h2><p>{text('ordersNote')}</p></div></header>{saved && <p role="status" className="fs-note">{text('saved')}</p>}{data.orders.filter(o => o.currency === selected.currency).length ? <div className="fs-table-wrap"><table><thead><tr>{['order', 'type', 'orderValue', 'productionCost', 'fees', 'profit', 'costs'].map(v => <th key={v}>{text(v)}</th>)}</tr></thead><tbody>{data.orders.filter(o => o.currency === selected.currency).map(o => <tr key={o.id}><td>{access?.permissions.includes('view_orders') ? <Link className="fs-link" to={'/manufacturer/orders/' + o.id}>{o.id.slice(0, 8)}</Link> : o.id.slice(0, 8)}<small className="fs-finance-date">{date(o.confirmedAt)}</small></td><td>{text(o.kind)}</td><td>{money(o.valueCents, o.currency)}</td><td>{money(o.costs?.productionCents ?? null, o.currency)}</td><td>{money(o.costs?.feeCents ?? null, o.currency)}</td><td>{money(o.profitCents, o.currency)}</td><td><button className="fs-cost-action" onClick={() => edit(o)} disabled={saving}>{o.costs ? text('editCosts') : text('recordCosts')}</button></td></tr>)}</tbody></table></div> : <p className="fs-empty">{text('empty')}</p>}
 {editing && <form className="fs-cost-editor" onSubmit={e => {
          e.preventDefault();
          void save();
        }} aria-label={text('costEditor')}><header><h3>{text('costFor', {
                order: editing.id.slice(0, 8)
              })}</h3><span>{editing.currency}</span></header><div className="fs-cost-fields"><label>{text('productionCost')}<input autoFocus inputMode="decimal" maxLength={16} autoComplete="off" value={production} onChange={e => setProduction(e.target.value)} disabled={saving} required /></label><label>{text('fees')}<input inputMode="decimal" maxLength={16} autoComplete="off" value={fees} onChange={e => setFees(e.target.value)} disabled={saving} required /></label></div><label className="fs-cost-complete"><input type="checkbox" checked={complete} onChange={e => setComplete(e.target.checked)} disabled={saving} />{text('complete')}</label><p className="fs-note">{text('costNote')}</p><MaterialCost orderId={editing.id} onUse={setProduction} />{saveError && <p role="alert" className="fs-cost-error">{text(saveError)}</p>}<footer><button type="submit" disabled={saving}>{saving ? text('saving') : text('save')}</button><button type="button" onClick={() => setEditing(null)} disabled={saving}>{text('cancel')}</button></footer></form>}
 </section>{data.excludedOrders > 0 && <p className="fs-note">{text('excluded', {
          count: data.excludedOrders
        })}</p>}<details className="fs-finance-definitions"><summary>{t('interface.text_709dd1a3060d6a45')}</summary><p className="fs-note">{text('profitNote')}</p></details>
 </>}
 </div>;
}
