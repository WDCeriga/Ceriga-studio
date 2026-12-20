import { useState } from 'react';
import { Check, Search } from 'lucide-react';
import { activeLocale } from '../../../i18n/i18n';
import { amountToCents, currencySymbol, formatMoney, SUPPORTED_CURRENCIES } from '../../../lib/currency';
import { useManufacturerPricing } from '../../../data/manufacturerPricing';
import { normalizePricing } from '../../../data/manufacturerPricingModel';
import { DEFAULT_MATERIALS, type GarmentDetail, type GarmentPriceKey, type PricingStructure } from '../../../data/manufacturerOnboardingTypes';
import { garmentReviewError, isGarmentConfirmed } from '../../../data/manufacturerGarmentDefaults';
import {
  answersPatch, capabilityAnswer, chosenGarments, DECORATION_GROUPS, DESIGN_QUESTIONS, FABRIC_FAMILIES, FACTORY_KINDS, GARMENT_CATALOGUE, GARMENT_CLOSURES, GARMENT_FITS, GARMENT_GROUPS, GARMENT_LININGS, GARMENT_PADDING, GARMENT_SIZES,
  garmentInfo, garmentMoqPatch, garmentPreset, garmentsPatch, isOuterGarment, LANGUAGES, PAPERWORK, PRICE_INCLUDES, SHIP_METHODS, SHIP_REGIONS, type YesNoAsk,
} from '../../../data/factorySetup';
import { Aside, CapabilityGroups, Card, Chips, ErrorText, Field, Head, NumberField, Segmented, useSetup, useText } from './parts';

const digitsOf = (text: string, length: number) => Number(text.replace(/\D/g, '').slice(0, length)) || undefined;
function useValue() {
  const { setup, save } = useSetup();
  const set = (key: string, text: string) => save({ values: { ...setup.values, [key]: text } });
  return {
    text: (key: string) => ({ value: setup.values[key] ?? '', onChange: (text: string) => set(key, text) }),
    number: (key: string) => ({ value: Number(setup.values[key]) || undefined, onChange: (n?: number) => set(key, n ? String(n) : '') }),
  };
}

export function FactoryScreen() {
  const { profile, change } = useSetup(), { say, l } = useText(), value = useValue();
  const field = (key: 'factoryName' | 'country' | 'city' | 'website' | 'contactName' | 'contactEmail' | 'contactPhone') => ({ name: key, value: profile[key] ?? '', onChange: (text: string) => change({ [key]: text }) });
  const kinds = FACTORY_KINDS.map(([id]) => id as string), labelOf = (id: string) => FACTORY_KINDS.find(([key]) => key === id)?.[1] ?? id, types = profile.manufacturerTypes as string[];
  const describe = () => {
    const made = chosenGarments(profile).slice(0, 4).map(name => l(name)), place = [profile.city, profile.country].filter(Boolean).join(', ');
    return [say('writeIntro', { name: profile.factoryName || say('thisFactory'), kind: types.slice(0, 2).map(id => l(labelOf(id))).join(', ') || say('thisFactory'), place: place || '…' }),
      made.length ? say('writeMake', { garments: made.join(', ') }) : '', profile.monthlyCapacity ? say('writeCapacity', { count: profile.monthlyCapacity.toLocaleString(activeLocale()) }) : ''].filter(Boolean).join(' ');
  };
  const toggle = (id: string) => change({ manufacturerTypes: (types.includes(id) ? types.filter(item => item !== id) : [...types, id]) as never });
  return <><Head title={say('factoryTitle')} text={say('factoryText')} /><div className="fs-columns"><div>
    <Card title={say('company')}><div className="fs-fields">
      <Field required label={say('factoryName')} {...field('factoryName')} /><Field label={say('legalName')} {...value.text('legalName')} />
      <Field required label={say('country')} {...field('country')} /><Field required label={say('city')} {...field('city')} />
      <NumberField label={say('yearsInBusiness')} value={profile.yearsInOperation} onChange={n => change({ yearsInOperation: n })} /><Field label={say('website')} {...field('website')} /></div></Card>
    <Card title={say('kindTitle')} hint={say('chooseAll')}><div className="fs-chips" role="group" aria-label={say('kindTitle')}>{[...kinds, ...types.filter(id => !kinds.includes(id))].map(id =>
      <button type="button" key={id} aria-pressed={types.includes(id)} onClick={() => toggle(id)}>{types.includes(id) && <Check size={13} aria-hidden />}{l(labelOf(id))}</button>)}</div><ErrorText name="manufacturerTypes" /></Card>
    <Card title={say('size')}><div className="fs-fields is-three"><NumberField label={say('people')} value={profile.employeeCount} onChange={n => change({ employeeCount: n })} /><NumberField label={say('machines')} {...value.number('machines')} /><NumberField label={say('floorArea')} suffix="m²" {...value.number('floorArea')} /></div></Card>
    <Card title={say('contactTitle')}><div className="fs-fields">
      <Field required label={say('contactName')} {...field('contactName')} /><Field label={say('contactRole')} {...value.text('contactRole')} />
      <Field required type="email" label={say('contactEmail')} {...field('contactEmail')} /><Field required type="tel" label={say('contactPhone')} {...field('contactPhone')} />
      <Field type="select" label={say('contactBy')} list={['Email', 'WhatsApp', 'WeChat', 'Phone']} {...value.text('contactBy')} /></div>
      <h3>{say('languages')}</h3><Chips label={say('languages')} options={LANGUAGES} value={profile.supportedLanguages ?? []} onChange={supportedLanguages => change({ supportedLanguages })} custom={say('addLanguage')} /></Card>
    <Card title={say('descriptionTitle')} action={<button type="button" className="fs-button" onClick={() => change({ companyDescription: describe() })}>{say('writeForMe')}</button>}>
      <Field wide type="textarea" label={say('descriptionLabel')} hint={say('descriptionHint')} value={profile.companyDescription ?? ''} onChange={companyDescription => change({ companyDescription })} /></Card>
  </div><Aside step="factory" title={say('whyAsk')} text={say('factoryWhy')}><Card title={say('previewTitle')}><div className="fs-preview"><b>{profile.factoryName || say('factoryName')}</b><small>{[profile.city, profile.country].filter(Boolean).join(', ')}</small>
    <p>{profile.companyDescription || say('previewEmpty')}</p><div className="fs-tags">{chosenGarments(profile).slice(0, 4).map(name => <i className="fs-tag" key={name}>{l(name)}</i>)}</div></div></Card></Aside></div></>;
}

export function MakeScreen() {
  const { profile, setup, change, save } = useSetup(), { say, l } = useText(), [search, setSearch] = useState('');
  const chosen = chosenGarments(profile), known = GARMENT_CATALOGUE.map(item => item.name), find = search.trim().toLowerCase();
  const set = (names: string[]) => change(garmentsPatch(profile, names));
  type Question = typeof DESIGN_QUESTIONS[number];
  const answer = (question: Question, value: YesNoAsk) => 'capability' in question
    ? change({ ...answersPatch(profile, [question.capability], value === 'yes' ? 'in_house' : value), factorySetup: { ...setup, answers: { ...setup.answers, [question.key]: value } } })
    : save({ answers: { ...setup.answers, [question.key]: value } });
  const current = (question: Question): YesNoAsk | undefined => {
    if (!('capability' in question)) return setup.answers[question.key];
    const source = capabilityAnswer(profile, question.capability);
    return source === 'in_house' || source === 'outsourced' ? 'yes' : source;
  };
  return <><Head title={say('makeTitle')} text={say('makeText')} /><div className="fs-columns"><div>
    <Card title={say('garmentsTitle')} hint={say('garmentsHint')}><label className="fs-search"><Search size={14} aria-hidden /><input type="search" aria-label={say('searchGarments')} placeholder={say('searchGarments')} value={search} onChange={event => setSearch(event.target.value)} /></label><ErrorText name="garments" />
      {GARMENT_GROUPS.map(group => {
        const names = GARMENT_CATALOGUE.filter(item => item.group === group && (!find || item.name.toLowerCase().includes(find) || l(item.name).toLowerCase().includes(find))).map(item => item.name);
        return names.length ? <div key={group}><h3>{l(group)}</h3><Chips label={l(group)} options={names} value={chosen.filter(name => names.includes(name))} tag={name => garmentInfo(name)?.builder ? say('builder') : undefined} onChange={next => set([...chosen.filter(name => !names.includes(name)), ...next])} /></div> : null;
      })}
      <h3>{say('somethingElse')}</h3><Chips label={say('somethingElse')} options={[]} value={chosen.filter(name => !known.includes(name))} onChange={next => set([...chosen.filter(name => known.includes(name)), ...next])} custom={say('addGarment')} /></Card>
    <Card title={say('fabricsTitle')} hint={say('fabricsHint')}><Chips label={say('fabricsTitle')} options={FABRIC_FAMILIES} value={setup.lists.fabrics ?? []} onChange={fabrics => save({ lists: { ...setup.lists, fabrics } })} custom={say('addFabric')} /></Card>
    <Card title={say('designTitle')} hint={say('designHint')}><div className="fs-rows">{DESIGN_QUESTIONS.map(question => <div key={question.key}><span>{l(question.label)}</span>
      <Segmented<YesNoAsk> compact label={l(question.label)} value={current(question)} options={[['yes', say('yes')], ['no', say('no')], ['ask', say('ask')]]} onChange={value => answer(question, value)} /></div>)}</div></Card>
  </div><Aside match step="make" title={say('techPackTitle')} text={say('techPackText')} /></div></>;
}

export function GarmentsScreen() {
  const { profile, change, go } = useSetup(), { say, l } = useText(), [picked, setPicked] = useState('');
  const chosen = chosenGarments(profile), waiting = chosen.filter(name => !isGarmentConfirmed(profile.garmentDetails[name])), name = chosen.includes(picked) ? picked : waiting[0] ?? chosen[0];
  if (!name) return <><Head title={say('detailsTitle')} text={say('detailsText')} /><Card><p>{say('errGarment')}</p><button type="button" className="fs-primary" onClick={() => go('make')}>{say('step_make')}</button></Card></>;
  const detail: GarmentDetail = profile.garmentDetails[name] ?? garmentPreset(name), preset = garmentPreset(name), problem = garmentReviewError(detail);
  const copyFrom = chosen.find(other => other !== name && isGarmentConfirmed(profile.garmentDetails[other])), all = [...(detail.materials ?? []), ...(detail.customMaterials ?? [])];
  // Any change asks for a new confirmation; only the button confirms.
  const set = (patch: Partial<GarmentDetail>) => change(garmentsPatch(profile, chosen, { [name]: { ...detail, confirmed: false, ...patch } }));
  const confirm = () => { if (problem) return; set({ confirmed: true }); setPicked(waiting.find(other => other !== name) ?? name); };
  const copy = () => { const { materials, customMaterials, minGsm, maxGsm, fits, sizes, constructionDetails } = profile.garmentDetails[copyFrom!]; set({ materials, customMaterials, minGsm, maxGsm, fits, sizes, constructionDetails }); };
  return <><Head title={say('detailsTitle')} text={say('detailsText')} /><div className="fs-columns"><div>
    <div className="fs-chips" role="group" aria-label={say('garmentsTitle')}>{chosen.map(item => <button type="button" key={item} aria-pressed={item === name} onClick={() => setPicked(item)}>{isGarmentConfirmed(profile.garmentDetails[item]) && <Check size={13} aria-hidden />}{l(item)}</button>)}</div>
    <Card title={l(name)} hint={detail.confirmed ? say('confirmed') : say('presetHint')} action={<div className="fs-actions-row">{copyFrom && <button type="button" className="fs-button" onClick={copy}>{say('copyFrom', { name: l(copyFrom) })}</button>}<button type="button" className="fs-link" onClick={() => set(garmentPreset(name))}>{say('usePreset')}</button></div>}>
      <h3>{say('styles')}</h3><Chips label={say('styles')} options={preset.styles} value={[...detail.styles, ...(detail.customStyles ?? [])]} onChange={styles => set({ styles, customStyles: [] })} custom={say('addStyle')} />
      <h3>{say('fabrics')}</h3><Chips label={say('fabrics')} options={[...new Set([...preset.materials, ...DEFAULT_MATERIALS])]} value={all} onChange={materials => set({ materials, customMaterials: [] })} custom={say('addFabric')} />
      <div className="fs-fields is-three"><NumberField label={say('gsmMin')} suffix="GSM" value={detail.minGsm} onChange={minGsm => set({ minGsm })} /><NumberField label={say('gsmMax')} suffix="GSM" value={detail.maxGsm} onChange={maxGsm => set({ maxGsm })} /><NumberField label={say('minimumOrder')} hint={say('minimumInherit')} value={profile.garmentMoqOverrides?.[name]} onChange={moq => change(garmentMoqPatch(profile, name, moq))} /></div>
      <h3>{say('fits')}</h3><Chips label={say('fits')} options={GARMENT_FITS} value={detail.fits ?? []} onChange={fits => set({ fits })} />
      <h3>{say('sizes')}</h3><Chips label={say('sizes')} options={GARMENT_SIZES} value={detail.sizes ?? []} onChange={sizes => set({ sizes })} custom={say('addSize')} />
      {isOuterGarment(name) && <><h3>{say('lining')}</h3><Chips label={say('lining')} options={GARMENT_LININGS} value={detail.linings ?? []} onChange={linings => set({ linings })} />
        <h3>{say('closures')}</h3><Chips label={say('closures')} options={GARMENT_CLOSURES} value={detail.closures ?? []} onChange={closures => set({ closures })} />
        <h3>{say('padding')}</h3><Chips label={say('padding')} options={GARMENT_PADDING} value={detail.padding ?? []} onChange={padding => set({ padding })} /></>}
      {problem && <p className="fs-error" role="alert">{l(problem)}</p>}<button type="button" className="fs-primary" disabled={!!problem || detail.confirmed} onClick={confirm}>{detail.confirmed ? say('confirmed') : say('looksRight')}</button></Card>
    {chosen.length > 1 && <Card title={say('otherGarments')}><ul className="fs-review">{chosen.filter(item => item !== name).map(item => { const ok = isGarmentConfirmed(profile.garmentDetails[item]); return <li key={item}>
      <div><b>{l(item)}</b><small>{(profile.garmentDetails[item]?.materials ?? []).slice(0, 3).map(material => l(material)).join(', ')}</small></div><i className={'fs-tag' + (ok ? ' is-good' : ' is-warn')}>{ok ? say('confirmed') : say('toCheck')}</i>
      <button type="button" className="fs-link" aria-label={say('editNamed', { name: l(item) })} onClick={() => { setPicked(item); window.scrollTo({ top: 0 }); }}>{say('edit')}</button></li>; })}</ul></Card>}
  </div><Aside match><Card title={say('garmentsConfirmed', { done: chosen.length - waiting.length, total: chosen.length })}><div className="fs-bar" aria-hidden><i style={{ width: (chosen.length - waiting.length) / chosen.length * 100 + '%' }} /></div><p className="fs-muted">{say('detailsWhy')}</p></Card></Aside></div></>;
}

export function Legend() {
  const { say } = useText();
  return <dl className="fs-legend">{['inHouse', 'outsourced', 'no', 'ask'].map(key => <div key={key}><dt>{say(key)}</dt><dd>{say(key + 'Means')}</dd></div>)}</dl>;
}
export function DecorationScreen() {
  const { say } = useText();
  return <><Head title={say('decorationTitle')} text={say('decorationText')} /><div className="fs-columns"><div><Legend /><ErrorText name="decoration" /><CapabilityGroups groups={DECORATION_GROUPS} minimums /></div><Aside match step="decoration" title={say('changeLater')} text={say('changeLaterText')} /></div></>;
}

const TIERS = [100, 500, 1000];
const PRICE_KEYS: Record<string, GarmentPriceKey> = { Hoodies: 'hoodie', 'T-shirts': 'tshirt', Sweatshirts: 'sweatshirt', Joggers: 'jogger' };
const centsOf = (text: string) => text.trim() ? amountToCents(text.trim().replace(',', '.')) : null;
function Prices() {
  const { profile, change } = useSetup(), { say, l } = useText(), account = useManufacturerPricing(), [drafts, setDrafts] = useState<Record<string, string>>({});
  const pricing: PricingStructure = { ...normalizePricing(profile.pricing), preferredCurrency: account.currency }, currency = pricing.preferredCurrency, garments = chosenGarments(profile);
  const set = (patch: Partial<PricingStructure>) => change({ pricing: { ...pricing, ...patch } });
  const draft = (key: string, text?: string) => setDrafts(({ [key]: _, ...rest }) => text === undefined ? rest : { ...rest, [key]: text });
  const price = (name: string, index: number, text: string) => {
    draft(name + index, text);
    const cents = centsOf(text); if (cents === undefined) return; // Still typing.
    const saved = pricing.guidePrices?.[name], values = TIERS.map((_, at) => at === index ? cents : saved?.currency === currency ? saved.cents[at] ?? null : null), filled = values.filter((n): n is number => n !== null);
    const guidePrices = { ...pricing.guidePrices, [name]: { currency, cents: values } }; if (!filled.length) delete guidePrices[name];
    // Four garments also have an older price range that quotations read.
    const key = PRICE_KEYS[name], book = { ...pricing.priceBooks?.[currency] };
    if (key && filled.length) book[key] = { currency, minCents: Math.min(...filled), maxCents: Math.max(...filled) }; else if (key) delete book[key];
    set({ guidePrices, ...(key ? { priceBooks: { ...pricing.priceBooks, [currency]: book } } : {}) });
  };
  const fee = pricing.flatSampleFeeByCurrency?.[currency];
  return <><Card title={say('pricesTitle')} hint={say('pricesHint')} action={<label className="fs-inline">{say('currency')}<select value={currency} disabled={account.saving} onChange={event => void account.updatePricing({ ...pricing, preferredCurrency: event.target.value as never }).catch(() => undefined)}>{SUPPORTED_CURRENCIES.map(code => <option key={code} value={code}>{String(code)}</option>)}</select></label>}>
    {account.error && <p className="fs-error" role="alert">{l(account.error)}</p>}
    {garments.length ? <div className="fs-scroll"><table className="fs-table"><thead><tr><th scope="col">{say('garment')}</th>{TIERS.map(units => <th scope="col" key={units}>{say('units', { count: units })}</th>)}</tr></thead><tbody>{garments.map(name => {
      const row = pricing.guidePrices?.[name];
      return <tr key={name}><th scope="row">{l(name)}{row && row.currency !== currency && <small>{row.cents.filter((n): n is number => n !== null).map(n => formatMoney(n, row.currency)).join(' · ')}</small>}</th>{TIERS.map((units, index) => {
        const cents = row?.currency === currency ? row.cents[index] : null;
        return <td key={units}><span className="fs-input"><i>{currencySymbol(currency)}</i><input inputMode="decimal" aria-label={say('priceFor', { name: l(name), count: units })} value={drafts[name + index] ?? (cents == null ? '' : (cents / 100).toFixed(2))} onChange={event => price(name, index, event.target.value)} onBlur={() => draft(name + index)} /></span></td>;
      })}</tr>;
    })}</tbody></table></div> : <p className="fs-muted">{say('pricesNoGarments')}</p>}<ErrorText name="pricing" /></Card>
    <Card title={say('samplesTitle')}><Segmented label={say('samplesTitle')} value={pricing.samplePricingApproach} options={[['flat_fee', say('flatFee')], ['multiplier_2x', say('twoTimes')], ['multiplier_3x', say('threeTimes')], ['custom_quote', say('quoteEach')]]} onChange={samplePricingApproach => set({ samplePricingApproach })} />
      <div className="fs-fields">{pricing.samplePricingApproach === 'flat_fee' && <Field label={say('sampleFee')} suffix={currency} value={drafts.fee ?? (fee === undefined ? '' : String(fee / 100))} onChange={text => { draft('fee', text); const cents = centsOf(text); if (cents !== undefined) set({ flatSampleFeeByCurrency: { ...pricing.flatSampleFeeByCurrency, [currency]: cents ?? undefined } }); }} />}
        <NumberField label={say('deposit')} suffix="%" value={pricing.depositPercent} onChange={n => set({ depositPercent: n === undefined ? undefined : Math.min(100, n) })} /></div>
      <h3>{say('priceIncludes')}</h3><Chips label={say('priceIncludes')} options={PRICE_INCLUDES} value={pricing.includes ?? []} onChange={includes => set({ includes })} /></Card></>;
}
export function CapacityScreen() {
  const { profile, setup, change, save, can, errors } = useSetup(), { say, l } = useText(), value = useValue(), [extra, setExtra] = useState<string[]>([]);
  const garments = chosenGarments(profile), rows = [...new Set([...garments.filter(name => profile.garmentMoqOverrides?.[name]), ...extra.filter(name => garments.includes(name))])];
  const booked = profile.monthlyCapacity && profile.currentAvailableMonthlyCapacity !== undefined ? Math.round((1 - profile.currentAvailableMonthlyCapacity / profile.monthlyCapacity) * 100) : undefined;
  const available = (capacity: number, percent?: number) => ({ currentAvailableMonthlyCapacity: percent === undefined ? undefined : Math.round(capacity * (1 - percent / 100)) });
  const lead = (kind: 'sample' | 'bulk') => <div className="fs-field"><b>{say(kind + 'Lead')}<em aria-hidden> *</em></b><div className="fs-range">{(['Min', 'Max'] as const).map(side => <span className="fs-input" key={side}>
    <input inputMode="numeric" aria-label={say(kind + 'Lead') + ' · ' + say('lead' + side)} aria-invalid={!!errors[kind + 'Lead'] || undefined} placeholder={say('lead' + side)} value={profile[`${kind}LeadTime${side}Days`] || ''} onChange={event => change({ [`${kind}LeadTime${side}Days`]: digitsOf(event.target.value, 4) ?? 0 })} /><i>{say('daysUnit')}</i></span>)}</div><ErrorText name={kind + 'Lead'} /></div>;
  return <><Head title={say('capacityTitle')} text={say('capacityText')} /><div className="fs-columns"><div>
    <Card title={say('minimumsTitle')}><div className="fs-fields is-three"><NumberField required name="generalMoq" label={say('bulkMinimum')} value={profile.generalMoq} onChange={n => change({ generalMoq: n ?? 0 })} /><NumberField label={say('colourMinimum')} {...value.number('minimumPerColour')} /><NumberField label={say('samplesPerStyle')} {...value.number('samplesPerStyle')} /></div>
      <h3>{say('garmentMinimums')}</h3>{rows.map(name => <div className="fs-line" key={name}><span>{l(name)}</span><input inputMode="numeric" aria-label={say('minimumFor', { name: l(name) })} value={profile.garmentMoqOverrides?.[name] ?? ''} onChange={event => { if (!extra.includes(name)) setExtra([...extra, name]); change(garmentMoqPatch(profile, name, digitsOf(event.target.value, 7))); }} />
        <button type="button" className="fs-link" aria-label={say('removeNamed', { name: l(name) })} onClick={() => { setExtra(extra.filter(item => item !== name)); change(garmentMoqPatch(profile, name)); }}>{say('remove')}</button></div>)}
      {garments.length > rows.length && <select className="fs-select" aria-label={say('addGarmentMinimum')} value="" onChange={event => event.target.value && setExtra([...extra, event.target.value])}><option value="">{say('addGarmentMinimum')}</option>{garments.filter(name => !rows.includes(name)).map(name => <option key={name} value={name}>{l(name)}</option>)}</select>}</Card>
    <Card title={say('capacityLead')}><div className="fs-fields is-three"><NumberField required name="monthlyCapacity" label={say('monthlyCapacity')} value={profile.monthlyCapacity} onChange={n => change({ monthlyCapacity: n ?? 0, ...available(n ?? 0, booked) })} /><NumberField name="maxSingleOrderQuantity" label={say('largestOrder')} value={profile.maxSingleOrderQuantity} onChange={n => change({ maxSingleOrderQuantity: n })} />
      <Field label={say('bookedNext')} suffix="%" value={booked === undefined ? '' : String(booked)} disabled={!profile.monthlyCapacity} onChange={text => { const digits = text.replace(/\D/g, '').slice(0, 3); change(available(profile.monthlyCapacity, digits ? Math.min(100, Number(digits)) : undefined)); }} /></div>
      <div className="fs-fields">{lead('sample')}{lead('bulk')}</div>
      <div className="fs-rows"><div><span>{say('rush')}</span><Segmented<YesNoAsk> compact label={say('rush')} value={setup.answers.rush} options={[['yes', say('yes')], ['no', say('no')], ['ask', say('ask')]]} onChange={rush => save({ answers: { ...setup.answers, rush } })} /></div></div></Card>
    {can('view_financial') ? <Prices /> : <Card title={say('pricesTitle')}><p className="fs-muted">{say('pricesNoAccess')}</p></Card>}
  </div><Aside match step="capacity" title={say('keepRight')} text={say('keepRightText')} /></div></>;
}

export function ShippingScreen() {
  const { profile, setup, change, save } = useSetup(), { say, l } = useText(), value = useValue(), places = profile.shippingDestinations, known = SHIP_REGIONS.map(region => region.id as string);
  const other = places.filter(name => !known.includes(name)), methods = profile.shippingMethods as string[], legacy = methods.filter(id => !SHIP_METHODS.some(([key]) => key === id));
  const toggle = (id: string) => change({ shippingDestinations: places.includes(id) ? places.filter(item => item !== id) : [...places, id] });
  const region = (id: string, patch: { days?: number; duties?: string }) => save({ regions: { ...setup.regions, [id]: { ...setup.regions[id], ...patch } } });
  return <><Head title={say('shippingTitle')} text={say('shippingText')} /><div className="fs-columns"><div>
    <Card title={say('dispatchTitle')}><div className="fs-fields"><Field label={say('dispatchAddress')} value={profile.addressLine ?? ''} onChange={addressLine => change({ addressLine })} /><Field label={say('nearestPort')} {...value.text('nearestPort')} /></div></Card>
    <Card title={say('regionsTitle')} hint={say('regionsHint')}><ErrorText name="destinations" /><div className="fs-regions">{SHIP_REGIONS.map(({ id, label }) => { const on = places.includes(id), name = l(label); return <div key={id} data-on={on || undefined}><label><input type="checkbox" role="switch" checked={on} onChange={() => toggle(id)} /><span>{name}</span></label>
      {on && <><span className="fs-input"><input inputMode="numeric" aria-label={say('transitFor', { name })} placeholder={say('transit')} value={setup.regions[id]?.days ?? ''} onChange={event => region(id, { days: digitsOf(event.target.value, 3) })} /><i>{say('daysUnit')}</i></span>
        <select aria-label={say('dutiesFor', { name })} value={setup.regions[id]?.duties ?? ''} onChange={event => region(id, { duties: event.target.value || undefined })}><option value="">{say('dutiesAsk')}</option><option value="DDP">{say('dutiesDdp')}</option><option value="DAP">{say('dutiesDap')}</option></select></>}</div>; })}</div>
      {other.length > 0 && <><h3>{say('otherDestinations')}</h3><Chips label={say('otherDestinations')} options={[]} value={other} onChange={next => change({ shippingDestinations: [...places.filter(name => known.includes(name)), ...next] })} /></>}</Card>
    <Card title={say('methodsTitle')}><ErrorText name="methods" /><div className="fs-chips" role="group" aria-label={say('methodsTitle')}>{[...SHIP_METHODS, ...legacy.map(id => [id, id] as const)].map(([id, label]) =>
      <button type="button" key={id} aria-pressed={methods.includes(id)} onClick={() => change({ shippingMethods: (methods.includes(id) ? methods.filter(item => item !== id) : [...methods, id]) as never })}>{methods.includes(id) && <Check size={13} aria-hidden />}{l(label)}</button>)}</div>
      <h3>{say('whoBooks')}</h3><Segmented label={say('whoBooks')} value={setup.values.bookedBy} options={[['ceriga', say('bookCeriga')], ['factory', say('bookFactory')], ['either', say('bookEither')]]} onChange={bookedBy => save({ values: { ...setup.values, bookedBy } })} /></Card>
    <Card title={say('paperworkTitle')}><Chips label={say('paperworkTitle')} options={PAPERWORK} value={setup.lists.paperwork ?? []} onChange={paperwork => save({ lists: { ...setup.lists, paperwork } })} /></Card>
  </div><Aside match step="shipping" title={say('whyAsk')} text={say('shippingWhy')} /></div></>;
}
