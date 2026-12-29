import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { getSupabase } from '../../../lib/supabaseClient';
import { getAlibabaConnectionStatus, type AlibabaConnectionStatus } from '../../../lib/alibabaChat';
import { loadWorkspaceSettings, saveWorkspaceSettings, type WorkspaceSettings } from '../../../lib/adminSettings';
import {
  deletePlanItem, loadCurrencies, loadIntegrationsV2, loadPlans, loadSetting, saveCoupon, saveCreditCost, savePlan, saveSetting, saveTopup,
  type AccountDefaults, type CompanySettings, type Coupon, type CurrencyOverview, type IntegrationsV2, type MatchingRules, type Plan, type PlansOverview, type RankFactor, type RatingRules,
} from '../../../lib/adminSettingsV2';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { MatchingSettings } from '../../../components/superadmin/MatchingSettings';
import { AutoField, Card, Head, Loading, Pill, Problem, Row, Segmented, Toggle, dateLabel, errorText, money, saveOrThrow, ss, useSave } from './parts';
import type { Section } from '../SuperAdminSettings';

const optional = (key: string, fallback: string) => { const text = ss(key); return text === 'saSettings.' + key ? fallback : text; };
const humanize = (key: string) => key.replace(/^request:/, '').replace(/[_:]/g, ' ').replace(/^./, c => c.toUpperCase());
const LANGUAGES: [string, string][] = [['en', 'English'], ['pt', 'Português'], ['tr', 'Türkçe'], ['zh-CN', '中文'], ['es', 'Español'], ['fr', 'Français']];
const CURRENCIES = ['GBP', 'EUR', 'USD'] as const;

/* ---------- 04 Company & regional ---------- */
export function CompanySection() {
  const save = useSave();
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [defaults, setDefaults] = useState<AccountDefaults | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSettings | null>(null);
  const [currencies, setCurrencies] = useState<CurrencyOverview | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    Promise.all([loadSetting('company'), loadSetting('account_defaults'), loadWorkspaceSettings()]).then(([a, b, c]) => { if (live) { setCompany(a); setDefaults(b); setWorkspace(c); } }, cause => { if (live) setError(errorText(cause)); });
    loadCurrencies().then(value => { if (live) setCurrencies(value); }, () => { if (live) setCurrencies({ rates: null, rateDate: null, provider: '', error: ss('ratesUnavailable') }); });
    return () => { live = false; };
  }, [reload]);
  const putCompany = (field: keyof CompanySettings) => (value: string) => saveOrThrow(save, () => saveSetting('company', { [field]: value.trim() })).then(setCompany);
  const putDefaults = (value: Partial<AccountDefaults>) => saveOrThrow(save, () => saveSetting('account_defaults', value)).then(setDefaults).catch(() => undefined);
  const putWorkspace = (value: Partial<WorkspaceSettings>) => workspace && saveOrThrow(save, () => saveWorkspaceSettings({ ...workspace, ...value })).then(setWorkspace).catch(() => undefined);
  const rate = (code: string) => { const rates = currencies?.rates, base = workspace?.currency; if (!rates || !base || code === base) return '—'; return `1 ${base} = ${(rates[code] / rates[base]).toFixed(4)} ${code}`; };
  return <>
    <Head title={ss('nav_company')} sub={ss('sub_company')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!company || !defaults || !workspace ? !error && <Loading /> : <>
      <Card title={ss('company')}>
        <div className="ss-grid">
          <AutoField label={ss('legalName')} value={company.legalName} onSave={putCompany('legalName')} />
          <AutoField label={ss('companyNumber')} value={company.companyNumber} onSave={putCompany('companyNumber')} />
          <AutoField label={ss('vatNumber')} value={company.vatNumber} onSave={putCompany('vatNumber')} />
          <AutoField label={ss('address')} value={company.address} maxLength={300} onSave={putCompany('address')} />
          <AutoField label={ss('supportEmail')} value={company.supportEmail} type="email" inputMode="email" onSave={putCompany('supportEmail')} />
          <AutoField label={ss('workingHours')} value={company.workingHours} placeholder={ss('workingHoursExample')} onSave={putCompany('workingHours')} />
        </div>
      </Card>
      <Card title={ss('currencies')} help={currencies?.rateDate ? ss('ratesFrom', { provider: currencies.provider, date: dateLabel(currencies.rateDate) }) : currencies?.error ?? undefined}>
        <div className="ss-table-wrap"><table className="ss-table">
          <thead><tr><th scope="col">{ss('currency')}</th><th scope="col">{ss('usedBy')}</th><th scope="col">{ss('rate')}</th><th scope="col"><span className="sr-only">{ss('status')}</span></th></tr></thead>
          <tbody>{CURRENCIES.map(code => <tr key={code}>
            <th scope="row">{code}{workspace.currency === code && <> <span className="ss-muted">({ss('base')})</span></>}</th>
            <td>{ss('usedBy_' + code)}</td><td>{rate(code)}</td>
            <td className="ss-end">{workspace.currency === code ? <Pill tone="good">{ss('reporting')}</Pill> : <button type="button" className="ss-btn" onClick={() => void putWorkspace({ currency: code })}>{ss('makeBase')}</button>}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="ss-help ss-foot">{ss('currencyNote')}</p>
      </Card>
      <Card title={ss('newAccounts')}>
        <Row label={ss('measurements')} help={ss('notInUse')}><Segmented label={ss('measurements')} value={defaults.measurements} options={[['cm', 'cm'], ['inches', ss('inches')]]} onChange={value => void putDefaults({ measurements: value })} /></Row>
        <Row label={ss('fabricWeight')} help={ss('notInUse')}><Segmented label={ss('fabricWeight')} value={defaults.fabricWeight} options={[['gsm', 'GSM'], ['oz', 'oz / yd²']]} onChange={value => void putDefaults({ fabricWeight: value })} /></Row>
        <Row label={ss('languagesOffered')} help={ss('languagesHelp') + ' ' + ss('notInUse')}>
          <div className="ss-seg ss-seg-multi" role="group" aria-label={ss('languagesOffered')}>{LANGUAGES.map(([code, label]) => {
            const on = defaults.languages.includes(code);
            return <button key={code} type="button" lang={code} aria-pressed={on} disabled={code === 'en'}
              onClick={() => void putDefaults({ languages: on ? defaults.languages.filter(item => item !== code) : [...defaults.languages, code] })}>{label}</button>;
          })}</div>
        </Row>
        <Row label={ss('defaultLanguage')}>
          <select className="ss-select" aria-label={ss('defaultLanguage')} value={workspace.language} onChange={event => void putWorkspace({ language: event.target.value })}>
            {LANGUAGES.map(([code, label]) => <option key={code} value={code} lang={code}>{label}</option>)}</select>
        </Row>
        <Row label={ss('workspaceName')}><AutoField label={ss('workspaceName')} value={workspace.name} maxLength={80} onSave={value => saveOrThrow(save, () => saveWorkspaceSettings({ ...workspace, name: value.trim() })).then(setWorkspace)} /></Row>
      </Card>
    </>}
  </>;
}

/* ---------- 05 Plans & AI credits ---------- */
const emptyPlan = { name: '', price: '', credits: '', carry: '0', currency: 'EUR' };
const UNIT: Record<string, string> = { real_view: 'perSide', photo_mockup: 'perView' };
export function PlansSection() {
  const save = useSave();
  const [data, setData] = useState<PlansOverview | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [planForm, setPlanForm] = useState<(typeof emptyPlan & { id?: string }) | null>(null);
  const [topup, setTopup] = useState<{ credits: string; price: string } | null>(null);
  const [coupon, setCoupon] = useState<{ code: string; kind: Coupon['kind']; amount: string; months: string; planId: string; endsOn: string } | null>(null);
  const [removing, setRemoving] = useState<{ kind: 'plan' | 'topup'; id: string; name: string; open: boolean } | null>(null);
  const [formError, setFormError] = useState('');
  useEffect(() => { let live = true; setError(''); loadPlans().then(value => { if (live) setData(value); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [reload]);
  async function submit(event: FormEvent, work: () => Promise<PlansOverview>, close: () => void) {
    event.preventDefault(); setFormError('');
    try { setData(await saveOrThrow(save, work)); close(); } catch (cause) { setFormError(errorText(cause)); }
  }
  const remove = (kind: 'plan' | 'topup' | 'coupon', id: string) => void saveOrThrow(save, () => deletePlanItem(kind, id)).then(setData).catch(() => undefined);
  const editPlan = (plan: Plan) => { setFormError(''); setPlanForm({ id: plan.id, name: plan.name, price: String(plan.priceCents / 100), credits: String(plan.credits), carry: String(plan.carryMonths), currency: plan.currency }); };
  const cents = (value: string) => Math.round(Number(value.replace(',', '.')) * 100);
  const packCurrency = data?.topups[0]?.currency ?? 'EUR';
  const packMonths = [...new Set(data?.topups.map(item => item.validMonths))];
  return <>
    <Head title={ss('nav_plans')} sub={ss('sub_plans')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!data ? !error && <Loading /> : <>
      {data.paymentsMode !== 'live' && <div className="ss-banner" role="note"><div><strong>{ss(data.paymentsMode === 'test' ? 'paymentsTestTitle' : 'notLiveTitle')}</strong><p>{ss(data.paymentsMode === 'test' ? 'paymentsTestHelp' : 'notLiveHelp')}</p></div></div>}
      {!data.charging && <div className="ss-banner" role="note"><div><strong>{ss('aiFreeTitle')}</strong><p>{ss('aiFreeHelp')}</p></div></div>}
      <Card title={ss('plans')} help={ss('plansHelp')} action={<button type="button" className="ss-btn" onClick={() => { setFormError(''); setPlanForm({ ...emptyPlan }); }}><Plus size={13} aria-hidden />{ss('addPlan')}</button>}>
        {!data.plans.length && !planForm ? <p className="ss-muted">{ss('noPlans')}</p> : <div className="ss-table-wrap"><table className="ss-table">
          <thead><tr><th scope="col">{ss('plan')}</th><th scope="col" className="ss-num">{ss('price')}</th><th scope="col" className="ss-num">{ss('creditsMonth')}</th><th scope="col">{ss('carryOver')}</th><th scope="col" className="ss-num">{ss('subscribers')}</th><th scope="col"><span className="sr-only">{ss('actions')}</span></th></tr></thead>
          <tbody>{data.plans.map(plan => <tr key={plan.id}>
            <th scope="row">{plan.name}</th><td className="ss-num">{ss('perMonth', { price: money(plan.priceCents, plan.currency) })}</td>
            <td className="ss-num">{plan.credits.toLocaleString()}</td><td>{plan.carryMonths ? ss('carryMonths', { count: plan.carryMonths }) : ss('carryNone')}</td>
            <td className="ss-num">{plan.subscribers.toLocaleString()}</td>
            <td className="ss-end"><button type="button" className="ss-link" aria-label={ss('editNamed', { name: plan.name })} onClick={() => editPlan(plan)}>{ss('edit')}</button>
              <button type="button" className="ss-icon" aria-label={ss('offSaleNamed', { name: plan.name })} onClick={() => setRemoving({ kind: 'plan', id: plan.id, name: plan.name, open: true })}><Trash2 size={13} aria-hidden /></button></td>
          </tr>)}</tbody>
        </table></div>}
        {planForm && <form className="ss-form" onSubmit={event => void submit(event, () => savePlan({ id: planForm.id, name: planForm.name, priceCents: cents(planForm.price), currency: planForm.currency, credits: Number(planForm.credits), carryMonths: Number(planForm.carry || 0) }), () => setPlanForm(null))}>
          {(['name', 'price', 'credits', 'carry'] as const).map(key => <label key={key} className="ss-field"><span>{ss('planField_' + key, { currency: planForm.currency })}</span>
            <input className="ss-input" required inputMode={key === 'name' ? 'text' : key === 'price' ? 'decimal' : 'numeric'} value={planForm[key]} onChange={event => setPlanForm({ ...planForm, [key]: event.target.value })} /></label>)}
          <div className="ss-form-actions">{formError && <p role="alert" className="ss-field-error">{formError}</p>}<button type="button" className="ss-btn" onClick={() => setPlanForm(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{ss('savePlan')}</button></div>
        </form>}
      </Card>
      <div className="ss-two">
        <Card title={ss('creditCost')} help={ss('creditCostHelp')}>
          <div className="ss-table-wrap"><table className="ss-table">
            <thead><tr><th scope="col">{ss('action')}</th><th scope="col" className="ss-num">{ss('credits')}</th><th scope="col" className="ss-num">{ss('ourCost')}</th></tr></thead>
            <tbody>{data.costs.map(cost => { const kind = cost.action.replace(/^request:/, ''), name = optional('ai_' + kind, humanize(kind)); return <tr key={cost.action}>
              <th scope="row">{name}{cost.credits === 0 ? <span className="ss-muted"> · {ss('free')}</span> : UNIT[kind] && <span className="ss-muted"> · {ss(UNIT[kind])}</span>}</th>
              <td className="ss-num"><AutoField label={ss('creditsFor', { action: name })} value={String(cost.credits)} inputMode="numeric" maxLength={4}
                onSave={value => saveOrThrow(save, () => saveCreditCost(cost.action, Number(value))).then(setData)} /></td>
              <td className="ss-num" title={ss('usesLast90', { count: cost.uses })}>{cost.avgCostUsd == null ? '—' : '$' + cost.avgCostUsd.toFixed(3)}</td>
            </tr>; })}</tbody>
          </table></div>
        </Card>
        <Card title={ss('creditPacks')} help={packMonths.length === 1 ? ss('packsLast', { count: packMonths[0] }) : undefined}>
          {!data.topups.length && !topup && <p className="ss-muted">{ss('noPacks')}</p>}
          {data.topups.map(item => { const name = ss('creditsCount', { count: item.credits.toLocaleString() }); return <Row key={item.id} label={name}>
            <strong>{money(item.priceCents, item.currency)}</strong><button type="button" className="ss-icon" aria-label={ss('offSaleNamed', { name })} onClick={() => setRemoving({ kind: 'topup', id: item.id, name, open: true })}><Trash2 size={13} aria-hidden /></button></Row>; })}
          {topup ? <form className="ss-form ss-form-inline" onSubmit={event => void submit(event, () => saveTopup(Number(topup.credits), cents(topup.price), packCurrency), () => setTopup(null))}>
            <label className="ss-field"><span>{ss('credits')}</span><input className="ss-input" required inputMode="numeric" value={topup.credits} onChange={event => setTopup({ ...topup, credits: event.target.value })} /></label>
            <label className="ss-field"><span>{ss('priceIn', { currency: packCurrency })}</span><input className="ss-input" required inputMode="decimal" value={topup.price} onChange={event => setTopup({ ...topup, price: event.target.value })} /></label>
            <div className="ss-form-actions">{formError && <p role="alert" className="ss-field-error">{formError}</p>}<button type="button" className="ss-btn" onClick={() => setTopup(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{ss('add')}</button></div>
          </form> : <button type="button" className="ss-link" onClick={() => { setFormError(''); setTopup({ credits: '', price: '' }); }}><Plus size={12} aria-hidden />{ss('addTopup')}</button>}
        </Card>
      </div>
      <ConfirmDialog open={!!removing?.open} onOpenChange={open => { if (!open) setRemoving(current => current && { ...current, open: false }); }} tone="danger" title={ss('offSaleTitle', { name: removing?.name ?? '' })}
        description={ss(removing?.kind === 'plan' ? 'offSalePlanHelp' : 'offSalePackHelp')} confirmLabel={ss('offSale')} cancelLabel={ss('cancel')} onConfirm={() => { if (removing) remove(removing.kind, removing.id); }} />
      <Card title={ss('coupons')} help={ss('couponsHelp')} action={<button type="button" className="ss-btn" onClick={() => { setFormError(''); setCoupon({ code: '', kind: 'percent', amount: '20', months: '3', planId: '', endsOn: '' }); }}><Plus size={13} aria-hidden />{ss('newCoupon')}</button>}>
        {!data.coupons.length && !coupon ? <p className="ss-muted">{ss('noCoupons')}</p> : <div className="ss-table-wrap"><table className="ss-table">
          <thead><tr><th scope="col">{ss('code')}</th><th scope="col">{ss('discount')}</th><th scope="col" className="ss-num">{ss('used')}</th><th scope="col">{ss('ends')}</th><th scope="col"><span className="sr-only">{ss('actions')}</span></th></tr></thead>
          <tbody>{data.coupons.map(item => <tr key={item.id}>
            <th scope="row">{item.code}</th>
            <td>{item.kind === 'percent' ? ss('percentFor', { amount: item.amount, months: item.months }) : ss('freeMonths', { months: item.amount, plan: item.plan ?? ss('anyPlan') })}</td>
            <td className="ss-num">{item.used}</td><td>{item.endsOn ? dateLabel(item.endsOn) : '—'}</td>
            <td className="ss-end"><button type="button" className="ss-icon" aria-label={ss('deleteNamed', { name: item.code })} onClick={() => remove('coupon', item.id)}><Trash2 size={13} aria-hidden /></button></td>
          </tr>)}</tbody>
        </table></div>}
        {coupon && <form className="ss-form" onSubmit={event => void submit(event, () => saveCoupon({ code: coupon.code, kind: coupon.kind, amount: Number(coupon.amount), months: Number(coupon.months), planId: coupon.planId || undefined, endsOn: coupon.endsOn || undefined }), () => setCoupon(null))}>
          <label className="ss-field"><span>{ss('code')}</span><input className="ss-input" required maxLength={24} value={coupon.code} onChange={event => setCoupon({ ...coupon, code: event.target.value.toUpperCase() })} /></label>
          <label className="ss-field"><span>{ss('discountType')}</span><select className="ss-select" value={coupon.kind} onChange={event => setCoupon({ ...coupon, kind: event.target.value as Coupon['kind'] })}><option value="percent">{ss('kind_percent')}</option><option value="free_months">{ss('kind_free_months')}</option></select></label>
          <label className="ss-field"><span>{coupon.kind === 'percent' ? ss('percentOff') : ss('freeMonthsCount')}</span><input className="ss-input" required inputMode="numeric" value={coupon.amount} onChange={event => setCoupon({ ...coupon, amount: event.target.value })} /></label>
          {coupon.kind === 'percent' ? <label className="ss-field"><span>{ss('forMonths')}</span><input className="ss-input" required inputMode="numeric" value={coupon.months} onChange={event => setCoupon({ ...coupon, months: event.target.value })} /></label>
            : <label className="ss-field"><span>{ss('plan')}</span><select className="ss-select" value={coupon.planId} onChange={event => setCoupon({ ...coupon, planId: event.target.value })}><option value="">{ss('anyPlan')}</option>{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>}
          <label className="ss-field"><span>{ss('ends')}</span><input className="ss-input" type="date" value={coupon.endsOn} onChange={event => setCoupon({ ...coupon, endsOn: event.target.value })} /></label>
          <div className="ss-form-actions">{formError && <p role="alert" className="ss-field-error">{formError}</p>}<button type="button" className="ss-btn" onClick={() => setCoupon(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{ss('saveCoupon')}</button></div>
        </form>}
      </Card>
    </>}
  </>;
}

/* ---------- 06 Matching & assignment ---------- */
export function MatchingSection({ go }: { go: (section: Section) => void }) {
  const save = useSave();
  const [rules, setRules] = useState<MatchingRules | null>(null);
  const [mode, setMode] = useState<'automatic' | 'manual' | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    Promise.all([loadSetting('matching_rules'), getSupabase().rpc('admin_assignment_mode')]).then(([value, result]) => {
      if (!live) return; if (result.error) throw result.error; setRules(value); setMode(result.data === 'automatic' ? 'automatic' : 'manual');
    }).catch(cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  const put = (value: Partial<MatchingRules>) => saveOrThrow(save, () => saveSetting('matching_rules', value)).then(next => { setRules(next); return next; });
  const quiet = (value: Partial<MatchingRules>) => void put(value).catch(() => undefined);
  const move = (index: number, by: number) => { if (!rules) return; const next = [...rules.ranking]; const [item] = next.splice(index, 1); next.splice(index + by, 0, item); quiet({ ranking: next }); };
  async function setAuto(on: boolean) {
    const next = on ? 'automatic' : 'manual';
    const saved = await save(async () => { const { data, error: cause } = await getSupabase().rpc('admin_assignment_mode', { p_mode: next }); if (cause) throw cause; return data as string; });
    if (saved) setMode(saved === 'automatic' ? 'automatic' : 'manual');
  }
  const number = (key: 'quoteHours' | 'remindHours' | 'capacityStaleDays' | 'askReminderHours', suffix: string) => rules &&
    <AutoField label={ss('m_' + key)} value={String(rules[key])} inputMode="numeric" maxLength={3} suffix={suffix} onSave={value => put({ [key]: Number(value) })} />;
  return <>
    <Head title={ss('nav_matching')} sub={ss('sub_matching')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!rules || !mode ? !error && <Loading /> : <>
      <Card title={ss('whoAssigned')} help={ss('notInUse')}>
        <Row label={ss('minLevel')}><Segmented label={ss('minLevel')} value={rules.minLevel} options={[['ready', ss('level_ready')], ['full', ss('level_full')], ['verified', ss('level_verified')]]} onChange={value => quiet({ minLevel: value })} /></Row>
        <Row label={ss('unknownAnswers')}><Segmented label={ss('unknownAnswers')} value={rules.unknown} options={[['warning', ss('warning')], ['exclude', ss('exclude')]]} onChange={value => quiet({ unknown: value })} /></Row>
        <Row label={ss('saidNo')}><Segmented label={ss('saidNo')} value={rules.saidNo} options={[['exclude', ss('exclude')], ['warning', ss('warning')]]} onChange={value => quiet({ saidNo: value })} /></Row>
        <Row label={ss('excludePaused')}><Toggle label={ss('excludePaused')} checked={rules.excludePaused} onChange={value => quiet({ excludePaused: value })} /></Row>
      </Card>
      <Card title={ss('ranking')} help={ss('notInUse')}>
        <ol className="ss-rank">{rules.ranking.map((factor: RankFactor, index) => <li key={factor}>
          <span>{index + 1}. {ss('rank_' + factor)}</span>
          {factor === 'rating' && <button type="button" className="ss-link" onClick={() => go('rating')}>{ss('ratingSettings')} →</button>}
          <span className="ss-rank-moves">
            <button type="button" className="ss-icon" disabled={index === 0} aria-label={ss('moveUp', { name: ss('rank_' + factor) })} onClick={() => move(index, -1)}><ArrowUp size={13} aria-hidden /></button>
            <button type="button" className="ss-icon" disabled={index === rules.ranking.length - 1} aria-label={ss('moveDown', { name: ss('rank_' + factor) })} onClick={() => move(index, 1)}><ArrowDown size={13} aria-hidden /></button>
          </span>
        </li>)}</ol>
      </Card>
      <Card title={ss('quotesFreshness')} help={ss('notInUseMatching')}>
        <div className="ss-grid">{number('quoteHours', ss('hours'))}{number('remindHours', ss('hours'))}{number('capacityStaleDays', ss('days'))}{number('askReminderHours', ss('hours'))}</div>
        <Row label={ss('suggestSecond')}><Toggle label={ss('suggestSecond')} checked={rules.suggestSecond} onChange={value => quiet({ suggestSecond: value })} /></Row>
        <Row label={ss('autoAssign')} help={mode === 'automatic' ? ss('autoAssignOn') : ss('autoAssignOff')}><Toggle label={ss('autoAssign')} checked={mode === 'automatic'} onChange={value => void setAuto(value)} /></Row>
      </Card>
      <div className="ss-advanced"><MatchingSettings /></div>
    </>}
  </>;
}

/* ---------- 07 Manufacturer rating ---------- */
const FACTORS = ['quality', 'delivery', 'reviews', 'speed', 'price', 'communication', 'variety', 'production', 'reliability', 'verification'] as const;
type Weights = Record<(typeof FACTORS)[number], number>;
export function RatingSection() {
  const save = useSave();
  const [weights, setWeights] = useState<Weights | null | undefined>(undefined);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [rules, setRules] = useState<RatingRules | null>(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    Promise.all([getSupabase().from('platform_settings').select('value').eq('key', 'factory_rating_weights').maybeSingle(), loadSetting('factory_rating_rules')]).then(([result, value]) => {
      if (!live) return; if (result.error) throw result.error; setWeights((result.data?.value as Weights | undefined) ?? null); setRules(value);
    }).catch(cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  const total = draft ? FACTORS.reduce((sum, key) => sum + (Number(draft[key]) || 0), 0) : 100;
  async function saveWeights(event: FormEvent) {
    event.preventDefault(); if (!draft || !weights) return; setFormError('');
    const next = Object.fromEntries(FACTORS.map(key => [key, Number(draft[key])])) as Weights;
    try {
      await saveOrThrow(save, async () => { const { error: cause } = await getSupabase().rpc('save_factory_weights', { p_weights: next, p_previous: weights }); if (cause) throw cause; });
      setWeights(next); setDraft(null);
    } catch (cause) { setFormError(errorText(cause)); }
  }
  const put = (value: Partial<RatingRules>) => saveOrThrow(save, () => saveSetting('factory_rating_rules', value)).then(next => { setRules(next); return next; });
  const quiet = (value: Partial<RatingRules>) => void put(value).catch(() => undefined);
  const max = weights ? Math.max(...FACTORS.map(key => weights[key] ?? 0), 1) : 1;
  return <>
    <Head title={ss('nav_rating')} sub={ss('sub_rating')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {weights === undefined || !rules ? !error && <Loading /> : <div className="ss-two ss-two-wide">
      <Card title={ss('weights')} help={ss('weightsTotal', { total: draft ? total : 100 })}
        action={weights && !draft && <button type="button" className="ss-btn" onClick={() => setDraft(Object.fromEntries(FACTORS.map(key => [key, String(weights[key] ?? 0)])))}>{ss('editWeights')}</button>}>
        {!weights ? <p className="ss-muted">{ss('weightsMissing')}</p> : draft ? <form className="ss-weights-form" onSubmit={event => void saveWeights(event)}>
          {FACTORS.map(key => <label key={key} className="ss-weight-edit"><span>{ss('factor_' + key)}</span><input className="ss-input" inputMode="numeric" maxLength={3} value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value.replace(/\D/g, '') })} /><em>%</em></label>)}
          {total !== 100 && <p role="alert" className="ss-field-error">{ss('weightsMustTotal', { total })}</p>}
          {formError && <p role="alert" className="ss-field-error">{formError}</p>}
          <div className="ss-form-actions"><button type="button" className="ss-btn" onClick={() => setDraft(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark" disabled={total !== 100}>{ss('saveWeights')}</button></div>
        </form> : <ul className="ss-bars">{FACTORS.map(key => <li key={key}><span>{ss('factor_' + key)}</span><span className="ss-bar"><i style={{ width: `${((weights[key] ?? 0) / max) * 100}%` }} /></span><strong>{weights[key] ?? 0}%</strong></li>)}</ul>}
      </Card>
      <div className="ss-stack">
        <Card title={ss('rules')} help={ss('notInUse')}>
          <Row label={ss('ordersNeeded')}><select className="ss-select" aria-label={ss('ordersNeeded')} value={rules.ordersNeeded} onChange={event => quiet({ ordersNeeded: Number(event.target.value) })}>{[1, 2, 3, 5, 10].map(n => <option key={n} value={n}>{ss('finishedCount', { count: n })}</option>)}</select></Row>
          <Row label={ss('timeWindow')}><select className="ss-select" aria-label={ss('timeWindow')} value={rules.windowMonths} onChange={event => quiet({ windowMonths: Number(event.target.value) })}>{[3, 6, 12, 24].map(n => <option key={n} value={n}>{ss('lastMonths', { count: n })}</option>)}</select></Row>
          <Row label={ss('recentCount')}><select className="ss-select" aria-label={ss('recentCount')} value={`${rules.recentBoost}|${rules.recentDays}`} onChange={event => { const [boost, days] = event.target.value.split('|').map(Number); quiet({ recentBoost: boost, recentDays: days }); }}>
            {[[1, 90], [1.5, 90], [2, 90], [1.5, 180]].map(([boost, days]) => <option key={boost + '|' + days} value={boost + '|' + days}>{boost === 1 ? ss('noBoost') : ss('boost', { boost, days })}</option>)}</select></Row>
          <Row label={ss('reviewRequest')}><select className="ss-select" aria-label={ss('reviewRequest')} value={rules.reviewRequestDays} onChange={event => quiet({ reviewRequestDays: Number(event.target.value) })}>{[0, 1, 2, 7, 14].map(n => <option key={n} value={n}>{n ? ss('daysAfterDelivery', { count: n }) : ss('onDelivery')}</option>)}</select></Row>
          <Row label={ss('warnWhen')}><span className="ss-inline-field"><AutoField label={ss('warnBelow')} value={String(rules.warnBelow)} inputMode="numeric" maxLength={2} onSave={value => put({ warnBelow: Number(value) })} />
            <select className="ss-select" aria-label={ss('warnMonths')} value={rules.warnMonths} onChange={event => quiet({ warnMonths: Number(event.target.value) })}>{[1, 2, 3, 6].map(n => <option key={n} value={n}>{ss('forMonthsCount', { count: n })}</option>)}</select></span></Row>
        </Card>
        <Card title={ss('whoSees')} help={ss('notInUse')}>
          <Row label={ss('brandsSeeStars')}><Toggle label={ss('brandsSeeStars')} checked={rules.brandsSeeStars} onChange={value => quiet({ brandsSeeStars: value })} /></Row>
          <Row label={ss('brandsSeeScore')}><Toggle label={ss('brandsSeeScore')} checked={rules.brandsSeeScore} onChange={value => quiet({ brandsSeeScore: value })} /></Row>
          <Row label={ss('factoriesSeeScore')}><Toggle label={ss('factoriesSeeScore')} checked={rules.factoriesSeeScore} onChange={value => quiet({ factoriesSeeScore: value })} /></Row>
        </Card>
      </div>
    </div>}
  </>;
}

/* ---------- 08 Integrations ---------- */
const ALIBABA_DEVELOPER_HOST = 'developer.alibaba.com'; // Domain name, not interface text.
type ServiceId = 'email' | 'payments' | 'shipping' | 'alibaba' | 'ai' | 'slack' | 'whatsapp';
export function IntegrationsSection() {
  const [overview, setOverview] = useState<IntegrationsV2 | null>(null);
  const [alibaba, setAlibaba] = useState<AlibabaConnectionStatus | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<ServiceId | ''>('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    loadIntegrationsV2().then(value => { if (live) setOverview(value); }, cause => { if (live) setError(errorText(cause)); });
    getAlibabaConnectionStatus().then(value => { if (live) setAlibaba(value); }, cause => { if (live) setAlibaba({ configured: false, reason: 'error', message: errorText(cause) } as AlibabaConnectionStatus); });
    return () => { live = false; };
  }, [reload]);
  const alibabaProblem = alibaba && !alibaba.configured ? alibaba as { reason: string; message?: string } : null;
  const state = (id: ServiceId): [string, 'good' | 'warn' | 'neutral' | 'bad'] => {
    if (id === 'alibaba') return !alibaba ? [ss('checking'), 'neutral'] : alibaba.configured ? [ss('connected'), 'good'] : alibabaProblem?.reason === 'error' ? [ss('checkFailed'), 'bad'] : [ss('notConnected'), 'neutral'];
    if (!overview) return [ss('checking'), 'neutral'];
    if (id === 'payments') return overview.paymentsMode === 'live' ? [ss('connected'), 'good'] : [ss(overview.paymentsMode === 'test' ? 'testMode' : 'notLive'), 'warn'];
    return overview[id] ? [ss('connected'), 'good'] : [ss('notConnected'), 'neutral'];
  };
  const help = (id: ServiceId) => id === 'ai' && overview ? ss('svcHelp_ai') + ' · ' + ss('aiThisMonth', { amount: '$' + overview.aiSpendUsd.toFixed(2), count: overview.aiRequests }) : ss('svcHelp_' + id);
  const detail = (id: ServiceId) => {
    if (id === 'email') return <p>{overview?.email ? ss('emailDetailOn') : ss('emailDetailOff')} {overview?.taskReminders ? ss('remindersOn') : ss('remindersOff')}</p>;
    if (id === 'alibaba') return <><p>{alibaba?.configured ? ss('alibabaOn', { account: (alibaba as { accountId?: string }).accountId || '' }) : ss('alibabaOff')}</p>
      {alibabaProblem?.message && <p className="ss-muted">{alibabaProblem.message}</p>}
      <p>{ss('alibabaSteps')} <a href="https://developer.alibaba.com" target="_blank" rel="noopener noreferrer">{ALIBABA_DEVELOPER_HOST}</a></p>
      <Link className="ss-btn" to="/superadmin/messages">{ss('openMessages')}</Link></>;
    if (id === 'payments') return <><p>{ss('svcDetail_payments_' + (overview?.paymentsMode ?? 'none'))}</p><Link className="ss-btn" to="/superadmin/settings?section=plans">{ss('nav_plans')}</Link></>;
    return <p>{ss('svcDetail_' + id)}</p>;
  };
  const services: ServiceId[] = ['email', 'payments', 'shipping', 'alibaba', 'ai', 'slack', 'whatsapp'];
  return <>
    <Head title={ss('nav_integrations')} sub={ss('sub_integrations')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    <Card title={ss('connectedServices')} action={<button type="button" className="ss-btn" onClick={() => setReload(v => v + 1)}>{ss('checkAgain')}</button>}>
      <ul className="ss-services">{services.map(id => { const [label, tone] = state(id); return <li key={id}>
        <div className="ss-service">
          <span className="ss-service-icon" aria-hidden>{ss('svc_' + id).charAt(0)}</span>
          <div className="ss-row-text"><strong>{ss('svc_' + id)}</strong><small>{help(id)}</small></div>
          <Pill tone={tone}>{label}</Pill>
          <button type="button" className="ss-btn" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>{open === id ? ss('close') : ss('details')}</button>
        </div>
        {open === id && <div className="ss-service-detail">{detail(id)}</div>}
      </li>; })}</ul>
    </Card>
    <Card title={ss('webhooks')} help={ss('forDevelopers')}><p className="ss-muted">{ss('noWebhooks')}</p></Card>
  </>;
}
