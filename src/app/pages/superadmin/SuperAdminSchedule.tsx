import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterfaceLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { assignHref } from '../../lib/ordersLinks';
import { SETUP_GROUPS } from '../../data/factorySetup';
import { addDays, count, csvDownload, daysBetween, dayShort, decorationAreas, factoryLoad, garmentKey, garmentLabel, lateLabel, orderName, orderRef, planFactory, rangeLabel, riskReason, s, stageLabel, unitsBetween, virtualOrder, weekStart, type Area, type FactoryFacts, type LogEntry, type Plan, type PlannedOrder, type StageKey } from '../../lib/schedule';
import { Kpi } from '../../components/dashboard/statisticsParts';
import { fabricReady, m as stockText, type Fabric, type Stock } from '../../lib/materials';
import { DECORATION_WORDS, distinctGarments, FitFields, type FitInput } from '../../components/schedule/FitCheck';
import { Btn, changeText, Gantt, Heat, Labeled, Loading, StageLegend, Stepper, Views, weeksFrom, type RowGroup } from '../../components/schedule/scheduleParts';

/** Superadmin Schedule (Figma "SA · 01–03"): read-only across factories. Factories plan their own work. */
const VIEWS = ['network', 'timeline', 'room'] as const;
type View = typeof VIEWS[number];
export type NetworkFactory = FactoryFacts & { capabilities: string[]; regions: string[] | null; setup: string[]; verified: boolean; record: { orders: number; onTime: number } };
type OpenOrder = { id: string; name: string; garment: string; units: number | null; country: string; decoration: string[] };
type Network = { staleDays: number; factories: NetworkFactory[]; openOrders: OpenOrder[] };
type Entry = { facts: NetworkFactory; plan: Plan };
const WEEKS = 8, isNetwork = (value: unknown): value is Network => { const data = value as Network | null; return !!data && Array.isArray(data.factories) && Array.isArray(data.openOrders) && data.factories.every(item => !!item.rules && Array.isArray(item.orders)); };
const hasCapacity = (facts: FactoryFacts) => facts.monthly > 0 || facts.rules.method === 'lines';
const today = () => new Date().toISOString().slice(0, 10);
const levelOf = (facts: NetworkFactory) => facts.verified ? 'verified' : SETUP_GROUPS[1].steps.every(step => step === 'lines' || facts.setup.includes(step)) ? 'full' : 'ready';
const place = (facts: FactoryFacts) => [facts.city, facts.country].filter(Boolean).join(', ');
const running = (entry: Entry) => entry.plan.orders.filter(order => order.fact.state !== 'quote');

export function SuperAdminSchedule() {
  useCerigaTranslation();
  const { user } = useAuth(), [params, setParams] = useSearchParams(), wanted = params.get('view') ?? '', view = (VIEWS as readonly string[]).includes(wanted) ? wanted as View : 'network';
  const [data, setData] = useState<{ user: string; network: Network } | null>(null), [error, setError] = useState(false), [from, setFrom] = useState(''), [atRisk, setAtRisk] = useState(false), identity = useRef('');
  const [filters, setFilters] = useState({ country: '', garment: '', capability: '', level: '' });
  identity.current = user?.id ?? '';
  const load = useCallback(async () => {
    const asked = identity.current; if (!asked || !isSupabaseConfigured) { setError(true); return; }
    const { data: result, error: failed } = await getSupabase().rpc('admin_schedule');
    if (asked !== identity.current) return;
    if (failed || !isNetwork(result)) setError(true); else { setError(false); setData({ user: asked, network: result }); }
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    void load(); const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener('focus', refresh); window.addEventListener('ceriga-orders-updated', refresh); const timer = setInterval(refresh, 180000);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('ceriga-orders-updated', refresh); };
  }, [user?.id, load]);
  const network = data && data.user === user?.id ? data.network : null;
  const all = useMemo<Entry[]>(() => (network?.factories ?? []).map(facts => ({ facts, plan: planFactory(facts) })), [network]);
  const shown = all.filter(({ facts }) => (!filters.country || facts.country === filters.country) && (!filters.garment || facts.garments.some(name => garmentKey(name) === filters.garment)) && (!filters.capability || facts.capabilities.includes(filters.capability)) && (!filters.level || levelOf(facts) === filters.level));
  const start = from || weekStart(today()), unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const select = (key: keyof typeof filters, label: string, options: [string, string][]) => options.length > 0 && <select key={key} className="sa-input sa-select" aria-label={label} value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value })}><option value="">{label}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>;
  const exportCsv = () => {
    const weeks = weeksFrom(start, WEEKS);
    csvDownload('factory-capacity-' + today(), [[s('factory'), s('country'), s('method'), s('ordersColumn'), ...weeks], ...shown.map(({ facts, plan }) => [facts.name, facts.country, s('method_' + facts.rules.method), running({ facts, plan }).length, ...weeks.map(week => hasCapacity(facts) ? factoryLoad(plan, week, addDays(week, 6)) ?? s('closed') : '')])]);
  };
  return <div className="sa-page admin-statistics st2 sc-page" aria-busy={!network && !error}>
    <p className="sa-crumb">{s('operations')}<span aria-hidden> / </span>{s('title')}</p>
    <header className="sa-page-head"><div><h1>{s('title')}</h1><p className="sa-page-sub">{s('networkSubtitle')}</p></div>{network && <div className="sa-page-actions">{view === 'timeline' && <Btn aria-pressed={atRisk} onClick={() => setAtRisk(!atRisk)}>{s('onlyAtRisk')}</Btn>}{view === 'network' && <Btn onClick={exportCsv}><Download size={14} aria-hidden />{s('export')}</Btn>}</div>}</header>
    {error && <div className="st-error" role="alert"><span>{s('loadFailed')}</span><button type="button" onClick={() => void load()}>{s('retry')}</button></div>}
    {!network ? !error && <Loading /> : <>
      <Views views={VIEWS} value={view} onChange={next => setParams(current => { const copy = new URLSearchParams(current); copy.set('view', next); return copy; }, { replace: true })}>
        {view !== 'room' && <Stepper text={rangeLabel(start, addDays(start, WEEKS * 7 - 1))} back={s('previousWeeks')} next={s('nextWeeks')} onBack={() => setFrom(addDays(start, -28))} onNext={() => setFrom(addDays(start, 28))} onToday={() => setFrom('')} />}</Views>
      {view !== 'room' && <div className="sc-filters">{select('country', s('allCountries'), unique(all.map(item => item.facts.country)).map(name => [name, name]))}{select('garment', s('allGarments'), distinctGarments(all.flatMap(item => item.facts.garments)).sort().map(name => [garmentKey(name), garmentLabel(name)]))}
        {select('capability', s('allCapabilities'), unique(all.flatMap(item => item.facts.capabilities)).map(name => [name, translateInterfaceLabel(name)]))}{select('level', s('allLevels'), ['ready', 'full', 'verified'].map(id => [id, s('level_' + id)]))}</div>}
      {view === 'network' && <NetworkCapacity entries={shown} total={all.length} start={start} staleDays={network.staleDays} reload={load} />}
      {view === 'timeline' && <NetworkTimeline entries={shown} start={start} atRisk={atRisk} />}
      {view === 'room' && <FindRoom entries={all} orders={network.openOrders} />}
    </>}
  </div>;
}

function NetworkCapacity({ entries, total, start, staleDays, reload }: { entries: Entry[]; total: number; start: string; staleDays: number; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(''), weeks = weeksFrom(start, WEEKS), counted = entries.filter(entry => hasCapacity(entry.facts));
  const free = counted.reduce((sum, { facts, plan }) => { const load = unitsBetween(facts, plan, facts.today, addDays(facts.today, 30)); return sum + Math.max(0, load.possible - load.booked); }, 0);
  const busyNow = counted.filter(({ facts, plan }) => (factoryLoad(plan, facts.today, addDays(facts.today, 13)) ?? 0) >= 90), orders = entries.flatMap(running), late = orders.filter(order => order.risk === 'late'), lines = entries.filter(entry => entry.facts.rules.method === 'lines').length;
  const coming = counted.flatMap(({ facts, plan }) => {
    const items: { key: string; tone: 'bad' | 'warn' | 'good'; tag: string; text: string }[] = [], first = weeksFrom(weekStart(facts.today), WEEKS).find(week => (factoryLoad(plan, week, addDays(week, 6)) ?? 0) >= 90), closure = facts.closures.find(item => item.end >= facts.today && item.start <= addDays(facts.today, 45)), month = factoryLoad(plan, facts.today, addDays(facts.today, 30));
    if (first) items.push({ key: facts.id + 'full', tone: 'bad', tag: s('nearlyFull'), text: s('nearlyFullText', { name: facts.name, date: dayShort(first), value: factoryLoad(plan, first, addDays(first, 6)) }) });
    if (closure) items.push({ key: facts.id + 'closed', tone: 'warn', tag: s('closed'), text: s('closedText', { name: facts.name, date: rangeLabel(closure.start, closure.end) }) });
    if (!first && month !== null && month < 40) { const load = unitsBetween(facts, plan, facts.today, addDays(facts.today, 30)); items.push({ key: facts.id + 'room', tone: 'good', tag: s('hasRoom'), text: s('hasRoomText', { name: facts.name, value: count(Math.max(0, load.possible - load.booked)) }) }); }
    return items;
  }).slice(0, 10);
  const stale = entries.filter(({ facts }) => !facts.rules.confirmedAt || Date.now() - Date.parse(facts.rules.confirmedAt) > staleDays * 864e5), age = (at: string) => Math.floor((Date.now() - Date.parse(at)) / 864e5), waiting = stale.filter(({ facts }) => !facts.rules.askedAt || Date.now() - Date.parse(facts.rules.askedAt) > 864e5);
  const ask = async (ids: string[]) => {
    setBusy(ids.join()); const { data, error } = await getSupabase().rpc('admin_schedule_ask_capacity', { p_factories: ids });
    if (error) toast.error(translateInterfaceLabel(error.message)); else { toast.success(s('askedCount', { count: Number(data) })); await reload(); }
    setBusy('');
  };
  return <><div className="st2-kpis sc-kpis"><Kpi label={s('kpiFree')} value={count(free)} help={s('unitsAcross', { count: counted.length })} /><Kpi label={s('kpiBusy')} value={count(busyNow.length)} help={s('nextTwoWeeks')} /><Kpi label={s('kpiNetworkOrders')} value={count(orders.length)} help={s('units', { count: orders.reduce((n, order) => n + (order.fact.units ?? 0), 0), value: count(orders.reduce((n, order) => n + (order.fact.units ?? 0), 0)) })} />
    <Kpi label={s('kpiRisk')} value={<span className={late.length ? 'st2-bad' : ''}>{count(late.length)}</span>} /><Kpi label={s('kpiPerLine')} value={s('usedOf', { used: lines, total: entries.length })} help={s('othersMonthly')} /></div>
    <section className="st2-card"><header><div><h2>{s('networkHeat')}</h2><p>{s('networkHeatHelp')}</p></div></header>
      <Heat weeks={weeks} label={s('networkHeat')} empty={s(total ? 'noFactoriesFilter' : 'noFactories')} rows={entries.map(({ facts, plan }) => ({ key: facts.id, name: <Link to={'/superadmin/manufacturers/' + facts.id}>{facts.name}</Link>, help: [place(facts), s(hasCapacity(facts) ? 'method_' + facts.rules.method : 'capacityNotSet')].filter(Boolean).join(' · '), values: weeks.map(week => hasCapacity(facts) ? { value: factoryLoad(plan, week, addDays(week, 6)) } : { value: null, text: '?' }) }))} /></section>
    <div className="st2-grid mf-half sc-below"><section className="st2-card"><header><div><h2>{s('comingUp')}</h2></div></header>{!coming.length ? <p className="st-empty">{s('nothingComing')}</p> : <ul className="sc-coming">{coming.map(item => <li key={item.key}><span className={'st2-tag st2-tag-' + item.tone}>{item.tag}</span>{item.text}</li>)}</ul>}</section>
      <section className="st2-card"><header><div><h2>{s('staleTitle')}</h2><p>{s('staleHelp', { count: staleDays })}</p></div>{waiting.length > 1 && <Btn disabled={!!busy} onClick={() => void ask(waiting.map(entry => entry.facts.id))}>{s('askAll', { count: waiting.length })}</Btn>}</header>
        {!stale.length ? <p className="st-empty">{s('allConfirmed')}</p> : <dl className="st2-rows">{stale.map(({ facts }) => <div key={facts.id}><dt>{facts.name}</dt><dd><small>{facts.rules.confirmedAt ? s('confirmedAgo', { count: age(facts.rules.confirmedAt) }) : s('neverConfirmed')}</small>{waiting.some(entry => entry.facts.id === facts.id) ? <button type="button" className="st2-link" disabled={!!busy} aria-label={s('askNamed', { name: facts.name })} onClick={() => void ask([facts.id])}>{s('ask')}</button> : <span className="st-outcome">{s('asked')}</span>}</dd></div>)}</dl>}</section></div></>;
}

function NetworkTimeline({ entries, start, atRisk }: { entries: Entry[]; start: string; atRisk: boolean }) {
  const groups: RowGroup[] = entries.flatMap(({ facts, plan }) => {
    const orders = plan.orders.filter(order => !order.tentative && (!atRisk || order.risk)).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
    const load = hasCapacity(facts) ? factoryLoad(plan, facts.today, addDays(facts.today, 13)) : null;
    return orders.length ? [{ key: facts.id, title: facts.name, extra: [place(facts), load !== null && s('bookedSoon', { value: load })].filter(Boolean).join(' · '), rows: orders.map(order => ({ order, facts, line: facts.lines.find(line => line.id === order.lineId)?.name })) }] : [];
  });
  const log = entries.flatMap(({ facts }) => facts.log.map(item => ({ ...item, factory: facts.name }))).sort((a, b) => b.at.localeCompare(a.at)), missing = entries.flatMap(({ facts, plan }) => plan.orders.filter(order => order.risk === 'late').map(order => ({ facts, order }))).sort((a, b) => b.order.late! - a.order.late!);
  const what = (item: LogEntry) => changeText(item);
  return <><section className="st2-card sc-gap"><header><div><h2>{s('networkOrders')}</h2><p>{s('networkOrdersHelp')}</p></div></header><StageLegend /><Gantt groups={groups} from={start} weeks={WEEKS} today={today()} empty={s(atRisk ? 'nothingAtRisk' : 'noNetworkOrders')} /></section>
    <div className="st2-grid st2-grid-wide sc-below"><section className="st2-card"><header><div><h2>{s('dateChanges')}</h2><p>{s('networkChangesHelp')}</p></div>{log.length > 0 && <Btn onClick={() => csvDownload('schedule-changes-' + today(), [[s('col_when'), s('order'), s('factory'), s('change'), s('reason'), s('col_who'), s('missesDue')], ...log.map(item => [item.at, item.order, item.factory, what(item), item.reason, item.who, item.missesDue ? s('yes') : ''])])}>{s('exportLog')}</Btn>}</header>
      {!log.length ? <p className="st-empty">{s('noChanges')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{s('col_when')}</th><th scope="col">{s('orderFactory')}</th><th scope="col">{s('change')}</th><th scope="col">{s('reason')}</th></tr></thead><tbody>{log.slice(0, 30).map(item => <tr key={item.id}><td>{dayShort(item.at)}</td><th scope="row">{item.orderId ? <Link to={'/superadmin/orders/' + item.orderId}>{item.order || s('delivery')}</Link> : s('delivery')}<small className="sc-sub">{item.factory}</small></th><td>{what(item)}{item.missesDue && <em className="sc-miss">{s('missesDue')}</em>}</td><td>{item.reason || '—'}</td></tr>)}</tbody></table></div>}</section>
      <section className="st2-card"><header><div><h2>{s('willMiss')}{missing.length > 0 && <b className="sc-count">{missing.length}</b>}</h2></div></header>{!missing.length ? <p className="st-empty">{s('noneMissing')}</p> : <ul className="sc-list">{missing.map(({ facts, order }) => <li key={facts.id + order.key}><span><Link to={'/superadmin/orders/' + order.id}><b>{orderName(order)}</b></Link><small>{[orderRef(order), facts.name, order.due && s('dueOn', { date: dayShort(order.due) })].filter(Boolean).join(' · ')}</small><small>{riskReason(order, facts)}</small></span><span className="st2-tag st2-tag-bad">{lateLabel(order.late)}</span></li>)}</ul>}<p className="st2-foot">{s('neverContacts')}</p></section></div></>;
}

type Candidate = { facts: NetworkFactory; order: PlannedOrder; spare: number | null; before: number | null; after: number | null };
/** Tries the work in every factory's own plan. Nothing is saved. */
export function findRoom(entries: Entry[], input: FitInput, region: string) {
  const able: Candidate[] = [], unable: { facts: NetworkFactory; reason: string }[] = [], key = garmentKey(input.garment), area = input.decoration as Area | '';
  for (const { facts, plan } of entries) {
    const no = (reason: string) => { unable.push({ facts, reason }); };
    if (!facts.garments.some(name => garmentKey(name) === key) && !facts.lines.some(line => line.garments.some(name => garmentKey(name) === key))) { no(s('noGarment', { name: garmentLabel(input.garment) })); continue; }
    if (area && !facts.lines.some(line => line.area === area) && !facts.partners.some(item => item.service === area) && !decorationAreas(facts.capabilities).includes(area)) { no(s('noDecoration', { name: stageLabel(area as StageKey) })); continue; }
    if (region && facts.regions?.length && !facts.regions.includes(region)) { no(s('noRegion', { name: translateInterfaceLabel(region) })); continue; }
    if (!hasCapacity(facts)) { no(s('capacityNotSet')); continue; }
    const next = planFactory(facts, { extra: [virtualOrder({ garment: input.garment, units: Number(input.units), decoration: area ? [DECORATION_WORDS[area]] : [], dueOn: input.needed || null, today: facts.today })] }), order = next.orders.find(item => item.key === 'new')!;
    if (!order.finish) { no(s('fitNever')); continue; }
    const spare = input.needed ? daysBetween(order.finish, input.needed) : null, sewing = order.stages.find(stage => stage.key === 'sewing')!;
    if (spare !== null && spare < 0) { no(s('tooLate', { date: dayShort(order.finish), count: -spare })); continue; }
    const first = weekStart(sewing.start), last = addDays(weekStart(sewing.end), 6);
    able.push({ facts, order, spare, before: factoryLoad(plan, first, last), after: factoryLoad(next, first, last) });
  }
  return { able: able.sort((a, b) => a.order.finish!.localeCompare(b.order.finish!) || Number(a.order.estimate) - Number(b.order.estimate)), unable };
}
function FindRoom({ entries, orders }: { entries: Entry[]; orders: OpenOrder[] }) {
  const garments = distinctGarments(entries.flatMap(entry => [...entry.facts.garments, ...entry.facts.lines.flatMap(line => line.garments)])).sort(), regions = [...new Set(entries.flatMap(entry => entry.facts.regions ?? []))].sort();
  const [input, setInput] = useState<FitInput>({ garment: '', units: '', decoration: '', needed: '' }), [region, setRegion] = useState(''), [order, setOrder] = useState(''), [asked, setAsked] = useState<{ input: FitInput; region: string; order: string } | null>(null);
  const result = useMemo(() => asked && findRoom(entries, asked.input, asked.region), [asked, entries]), best = result?.able.find(item => !item.order.estimate) ?? result?.able[0];
  // Factories that track stock: whether they could start the chosen order without waiting for fabric.
  const [network, setNetwork] = useState<{ factories: Stock[]; orders: { id: string; garment: string; fabric: Fabric; units: number | null; weighted: number | null }[] } | null>(null);
  useEffect(() => { void getSupabase().rpc('admin_stock_network').then(({ data, error }) => { if (!error && data) setNetwork(data); }); }, []);
  const wanted = asked?.order ? network?.orders.find(item => item.id === asked.order) : undefined, fabricFor = (factory: string) => { const facts = wanted && network?.factories.find(item => item.factoryId === factory); return facts ? fabricReady(facts, wanted) : null; };
  const choose = (id: string) => { setOrder(id); setAsked(null); const from = orders.find(item => item.id === id); if (from) setInput({ ...input, garment: from.garment, units: String(from.units ?? ''), decoration: decorationAreas(from.decoration)[0] ?? '' }); };
  return <><section className="st2-card sc-gap"><header><div><h2>{s('roomTitle')}</h2><p>{s('roomHelp')}</p></div></header><form onSubmit={(event: FormEvent) => { event.preventDefault(); setAsked({ input, region, order }); }}>
      <FitFields value={input} garments={garments} today={today()} onChange={value => { setInput(value); setAsked(null); }} />
      <div className="sc-fields"><Labeled label={s('shipsTo')}><select className="sa-input sa-select" value={region} onChange={event => { setRegion(event.target.value); setAsked(null); }}><option value="">{s('anywhere')}</option>{regions.map(name => <option key={name} value={name}>{translateInterfaceLabel(name)}</option>)}</select></Labeled>
        <Labeled label={s('fromOrder')}><select className="sa-input sa-select" value={order} onChange={event => choose(event.target.value)}><option value="">{s(orders.length ? 'chooseOrder' : 'noOpenOrders')}</option>{orders.map(item => <option key={item.id} value={item.id}>{[item.name, item.units && s('units', { count: item.units, value: count(item.units) })].filter(Boolean).join(' · ')}</option>)}</select></Labeled></div>
      <button type="submit" className="sa-btn sa-btn-primary">{s('findRoom')}</button></form></section>
    {result && <section className="st2-card sc-gap" aria-live="polite"><header><div><h2>{s('canDo', { count: result.able.length })}</h2><p>{s('canDoHelp')}</p></div></header>
      {!result.able.length ? <p className="st-empty">{s('nobodyFits')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr>{['factory', 'onTimeRate', 'starts', 'finishesColumn', 'capacityUsed', 'howSure'].map(id => <th key={id} scope="col">{s(id)}</th>)}{wanted && <th scope="col">{stockText('fabricColumn')}</th>}<th scope="col"><span className="sr-only">{s('assign')}</span></th></tr></thead><tbody>{result.able.map(item => <tr key={item.facts.id}>
        <th scope="row"><Link to={'/superadmin/manufacturers/' + item.facts.id}>{item.facts.name}</Link><small className="sc-sub">{place(item.facts)}</small></th><td>{item.facts.record.orders ? Math.round(item.facts.record.onTime / item.facts.record.orders * 100) + '%' : s('noRecord')}</td><td>{dayShort(item.order.start)}</td><td>{dayShort(item.order.finish)}{item.spare !== null && <small className="sc-sub">{s('daysSpare', { count: item.spare })}</small>}</td>
        <td>{(item.before ?? 0) + '% → ' + (item.after ?? 0) + '%'}</td><td><span className={'st2-tag st2-tag-' + (item.order.estimate ? 'warn' : 'good')}>{s(item.order.estimate ? 'estimate' : 'perLine')}</span>{item === best && <span className="st-outcome">{s('recommended')}</span>}</td>{wanted && <td>{(ready => ready === null ? <span className="sc-sub">{stockText('fabricUnknown')}</span> : <span className={'st2-tag st2-tag-' + (ready ? 'good' : 'warn')}>{stockText(ready ? 'fabricInStock' : 'fabricWait')}</span>)(fabricFor(item.facts.id))}</td>}<td>{asked!.order && <Link className="sa-btn sa-btn-outline" to={assignHref(asked!.order)}>{s('assign')}</Link>}</td></tr>)}</tbody></table></div>}
      {!asked!.order && result.able.length > 0 && <p className="st2-foot">{s('assignHint')}</p>}</section>}
    <div className="st2-grid mf-half sc-below">{result && <section className="st2-card"><header><div><h2>{s('cannot')}</h2></div></header>{!result.unable.length ? <p className="st-empty">{s('everyoneCan')}</p> : <dl className="st2-rows">{result.unable.map(item => <div key={item.facts.id}><dt>{item.facts.name}</dt><dd><small>{item.reason}</small></dd></div>)}</dl>}</section>}
      <section className="st2-card"><header><div><h2>{s('sureTitle')}</h2></div></header><dl className="sc-explain"><div><dt><span className="st2-tag st2-tag-good">{s('perLine')}</span></dt><dd>{s('surePerLine')}</dd></div><div><dt><span className="st2-tag st2-tag-warn">{s('estimate')}</span></dt><dd>{s('sureEstimate')}</dd></div><div><dt><span className="st-outcome">{s('recommended')}</span></dt><dd>{s('sureRecommended')}</dd></div></dl></section></div></>;
}
