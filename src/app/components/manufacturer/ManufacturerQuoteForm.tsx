import {quoteDraftReady} from '../../lib/quoteDraftReady';
import {fetchLastQuote,lastTierFor,sameParcel,type LastQuote} from '../../lib/lastQuote';
import {QuoteValidityPicker} from './QuoteValidityPicker';
import {quoteValidityDate} from '../../lib/quoteValidity';
import {getSupabase} from '../../lib/supabaseClient';
import {getOrder} from '../../lib/ordersDb';
import {fetchComparisonRequests,submitCheckedFactoryQuote,submitFactoryQuoteWorkspace,type FactoryQuoteTerms,type FactoryQuotePreview} from '../../lib/manufacturerQuote';
import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import {shippingDraft,type ShippingDraft} from '../freight/ShippingFields';
import { useManufacturerPricing } from '../../data/manufacturerPricing';
import { onboardingLeadDays } from '../../data/manufacturerLeadTimes';
import { readSavedOnboardingLeadTimes, useManufacturerLeadTimes } from '../../hooks/useManufacturerLeadTimes';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UserOrder } from '../../data/userOrders';
import { customerQuoteOptions } from '../../data/customerQuoteOptions';
import type { ManufacturerQuoteTierRow } from '../../lib/ordersDb';
import { rejectOrderQuotation, respondToComparison, submitManufacturerQuote } from '../../lib/manufacturerQuote';
import { ALL_SHIPPING_METHODS } from '../../data/manufacturerOnboardingTypes';
import { OrderQuoteSheet } from './order/OrderQuoteSheet';
import { amountToCents,isCurrency,formatMoney, type Currency } from '../../lib/currency';

type Draft = { id: string; kind: 'sample' | 'bulk'; label: string; quantity: number; unitPrice: string; days: string };
export function ManufacturerQuoteForm({ order, onSubmitted, onRejected,onSkip,comparison=false,appearance='dark',formId,phase='build',onReview,onEdit,onPreview,onBusy,initialTerms,today,onDraftRestored,capacity }: {
  comparison?:boolean;appearance?:'light'|'dark'|'figma'|'order';order:UserOrder;onSubmitted:(tiers:ManufacturerQuoteTierRow[])=>void;onRejected:(reason:string)=>void;onSkip?:()=>void;
  formId?:string;phase?:'build'|'review';onReview?:()=>void;onEdit?:()=>void;onPreview?:(preview:FactoryQuotePreview)=>void;onBusy?:(busy:boolean)=>void;initialTerms?:FactoryQuoteTerms;today?:string;onDraftRestored?:(complete:boolean)=>void;
  /** Spare units this month, shown beside the quantities on the order page. */
  capacity?:(wanted:number)=>{left:number;booked:number;fits:boolean}|null;
}) {
  const {t}=useCerigaTranslation();
  // These two send the validity date, the notes and what the price covers with the quotation.
  const withTerms=appearance==='figma'||appearance==='order';

  const {currency: preferredCurrency,ready: currencyReady,error: currencyError,saving: currencySaving} = useManufacturerPricing();
  const [draftCurrency,setDraftCurrency] = useState<Currency | null>(() => order.manufacturerQuote?.length ? order.manufacturerQuote[0].currency || null : null);
  const uncertainCurrency=Boolean(order.manufacturerQuote?.length&&!isCurrency(order.manufacturerQuote[0].currency));
  const currency = draftCurrency ?? preferredCurrency;
  const [rows, setRows] = useState<Draft[]>(() => customerQuoteOptions(order).map(option => {
    const previous = order.manufacturerQuote?.find(t => t.id === option.id);
    const unit = previous?.unitPriceCents ?? (previous && previous.totalUnits > 0 ? previous.manufacturerQuoteCents / previous.totalUnits : undefined);
    return { ...option, unitPrice: unit ? (unit / 100).toFixed(2) : '', days: previous?.leadTimeDays ? String(previous.leadTimeDays) : onboardingLeadDays(readSavedOnboardingLeadTimes(), option.kind) };
  }));
  const [shipping,setShipping]=useState<Record<string,Partial<ShippingDraft>>>(()=>Object.fromEntries(customerQuoteOptions(order).map(o=>[o.id,(() => { const terms = order.manufacturerQuote?.find(t => t.id === o.id)?.shipping; return terms ? shippingDraft(terms, preferredCurrency) : {}; })()])));
  const touchedDays = useRef(new Set<number>());
  const {profile: leadTimes,error: leadTimeError} = useManufacturerLeadTimes();
  useEffect(() => {
    if(!leadTimes) return;
    setRows(previous => previous.map((row,index) => {
      if(touchedDays.current.has(index) || order.manufacturerQuote?.some(tier=>tier.id===row.id && tier.leadTimeDays)) return row;
      return { ...row, days: onboardingLeadDays(leadTimes,row.kind) || row.days };
    }));
  }, [leadTimes, order.id]);
  // A factory that has not saved its own methods still has to be able to quote.
  const shippingMethods: string[] = leadTimes?.shippingMethods?.length ? leadTimes.shippingMethods : ALL_SHIPPING_METHODS;
  const shippingFor = (id: string) => {
    const draft = shipping[id] ?? {};
    const method = draft.method ?? shippingMethods[0] ?? '';
    return {
      priceCents: draft.currency === preferredCurrency ? draft.priceCents ?? '' : '',
      provider: (draft.provider ?? leadTimes?.shippingProvidersByMethod?.[method] ?? leadTimes?.shippingProvider)
        ?.trim() || 'Not specified',
      method: shippingMethods.includes(method) ? method : '',
      origin: leadTimes?.country?.trim() || draft.origin || '',
      destination: order.delivery?.country?.trim() || draft.destination || '',
    };
  };
  const updateShipping = (id: string, key: 'priceCents' | 'method', value: string) => {
    dirtyDraft.current=true;unsavedDraft.current=true;setSent(false);
    setShipping(previous => ({ ...previous, [id]: {
      ...previous[id],
      ...(key === 'method' ? { provider: undefined } : {}),
      [key]: value,
      ...(key === 'priceCents' ? { currency: preferredCurrency } : {}),
    } }));
  };
  const savingLock=useRef(false);
  const [saving, setSaving] = useState(false);
  useEffect(()=>{onBusy?.(saving);},[saving,onBusy]);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [comments, setComments] = useState(initialTerms?.notes??'');
  const [validUntil,setValidUntil]=useState(initialTerms?.validUntil||quoteValidityDate(today));
  const canQuote = ['submitted', 'awaiting_payment'].includes(order.status) && ['new', 'reviewing', 'clarifying', 'quoted'].includes(order.factoryStatus || 'new');
  const [expected,setExpected]=useState(()=>({at:order.quotedAt??null,status:order.factoryStatus??'new'}));
  const [stale,setStale]=useState(false),[draftFeedback,setDraftFeedback]=useState('');
  const [includes,setIncludes]=useState<string[]>(initialTerms?.includes??[]);
  const [savedAt,setSavedAt]=useState<string|null>(null);
  const dirtyDraft=useRef(false),draftRevision=useRef(0),draftLock=useRef(false);
  const unsavedDraft=useRef(false);
  useEffect(()=>{if(initialTerms&&!dirtyDraft.current){setComments(initialTerms.notes);setIncludes(initialTerms.includes??[]);setValidUntil(initialTerms.validUntil||quoteValidityDate(today));}},[initialTerms?.at]);
  useEffect(()=>{if(!dirtyDraft.current&&!initialTerms?.validUntil)setValidUntil(quoteValidityDate(today));},[today]);
  useEffect(()=>{onPreview?.({options:rows.map(row=>({id:row.id,label:row.label,quantity:row.quantity,unitCents:amountToCents(row.unitPrice),shippingCents:amountToCents(shippingFor(row.id).priceCents),days:row.days})),currency,shippingCurrency:preferredCurrency,validUntil,notes:comments});},[rows,shipping,currency,preferredCurrency,validUntil,comments,onPreview,leadTimes]);
  useEffect(()=>{
    const current={at:order.quotedAt??null,status:order.factoryStatus??'new'};
    if(!(sent&&!dirtyDraft.current)&&JSON.stringify(current)!==JSON.stringify(expected))setStale(true);
  },[order.quotedAt,order.factoryStatus]);
  useEffect(()=>{
    let active=true;if(!canQuote){onDraftRestored?.(Boolean(order.manufacturerQuote?.length));return;}
    void Promise.resolve(getSupabase().rpc('factory_quote_draft',{p_order:order.id}).then(({data,error})=>{
      if(!active)return;if(error){setError(error.message);onDraftRestored?.(false);return;}if(!data){if(!dirtyDraft.current)onDraftRestored?.(Boolean(order.manufacturerQuote?.length));return;}
      draftRevision.current=data.revision;
      if(dirtyDraft.current)return;
      const payload=data.payload;
      setRows(current=>current.map(row=>{const saved=payload.rows?.find((item:Draft)=>item.id===row.id);return saved?{...row,unitPrice:String(saved.unitPrice??''),days:String(saved.days??'')}:row;}));
      payload.rows?.forEach((_:Draft,index:number)=>touchedDays.current.add(index));
      setShipping(payload.shipping??{});setDraftCurrency(isCurrency(payload.currency)?payload.currency:null);setComments(payload.comments??'');setIncludes(Array.isArray(payload.includes)?payload.includes:[]);setSavedAt(data.updated_at??null);setValidUntil(payload.validUntil||quoteValidityDate(today));
      dirtyDraft.current=true;
      if(JSON.stringify(data.base_revision)!==JSON.stringify(expected))setStale(true);
      onDraftRestored?.(quoteDraftReady(payload,customerQuoteOptions(order),today));
      setDraftFeedback(cerigaTranslate('interface.text_be997844b2a8950f'));
    })).catch(cause=>{if(active){setError(cause.message);onDraftRestored?.(false);}}).finally(()=>{if(active)setDraftChecked(true);});
    return()=>{active=false;};
  },[order.id]);
  // A repeat order starts from this factory's own last quotation, unless there is already a draft or a price.
  const [last,setLast]=useState<LastQuote|null>(null),[draftChecked,setDraftChecked]=useState(false);
  useEffect(()=>{
    let active=true;setLast(null);
    if(canQuote&&!comparison&&!order.manufacturerQuote?.length)void fetchLastQuote(order.id).then(found=>{if(active&&found?.tiers.length)setLast(found);}).catch(()=>undefined);
    return()=>{active=false;};
  },[order.id]);
  useEffect(()=>{
    if(!last||!draftChecked||dirtyDraft.current)return;
    const first=last.tiers.find(tier=>tier.unitPriceCents&&isCurrency(tier.currency));
    if(!first)return;
    setDraftCurrency(first.currency as Currency);
    setRows(current=>current.map((row,index)=>{
      const tier=lastTierFor(last,row.kind,row.quantity);if(!tier||tier.currency!==first.currency)return row;
      if(tier.leadTimeDays)touchedDays.current.add(index);
      return{...row,unitPrice:row.unitPrice||(tier.unitPriceCents!/100).toFixed(2),days:tier.leadTimeDays?String(tier.leadTimeDays):row.days};
    }));
    setShipping(current=>Object.fromEntries(rows.map(row=>{
      const tier=lastTierFor(last,row.kind,row.quantity);
      return [row.id,tier?{...(tier.method?{method:tier.method}:{}),...(tier.shippingCents!=null&&isCurrency(tier.shippingCurrency)&&sameParcel(tier.units,row.quantity)?{priceCents:(tier.shippingCents/100).toFixed(2),currency:tier.shippingCurrency}:{}),...current[row.id]}:current[row.id]??{}];
    })));
  },[last,draftChecked]);
  const saveDraft=async()=>{
    if(draftLock.current||savingLock.current)return false;draftLock.current=true;setSaving(true);setError('');setDraftFeedback('');
    try{
      const {data,error}=await getSupabase().rpc('factory_quote_draft',{p_order:order.id,p_action:'save',p_expected:draftRevision.current,p_base:expected,p_data:{rows,shipping,currency,comments,...(withTerms?{validUntil}:{}),...(appearance==='order'?{includes}:{})}});
      if(error||!data)throw new Error(error?.message??'The database did not confirm this action.');
      draftRevision.current=data.revision;unsavedDraft.current=false;setSavedAt(data.updated_at??new Date().toISOString());setDraftFeedback(cerigaTranslate('interface.text_be997844b2a8950f'));return true;
    }catch(cause){setError(cause instanceof Error?cause.message:'The request could not be completed.');return false;}finally{draftLock.current=false;setSaving(false);}
  };
  const adoptLatest=async(keep:boolean)=>{
    if(savingLock.current||draftLock.current)return;draftLock.current=true;setSaving(true);setError('');
    try{
      const latest=comparison?(await fetchComparisonRequests(order.id))[0]:await getOrder(order.id);
      if(!latest)throw new Error('This order is unavailable.');
      const choices=customerQuoteOptions(latest);
      setRows(previous=>choices.map(option=>{
        const saved=keep?previous.find(row=>row.id===option.id):undefined;
        const quote=latest.manufacturerQuote?.find(tier=>tier.id===option.id);
        const unit=quote?.unitPriceCents??(quote&&quote.totalUnits>0?quote.manufacturerQuoteCents/quote.totalUnits:undefined);
        return {...option,unitPrice:saved?.unitPrice??(unit?(unit/100).toFixed(2):''),days:saved?.days??(quote?.leadTimeDays?String(quote.leadTimeDays):'')};
      }));
      if(!keep){setShipping(Object.fromEntries(choices.map(option=>{const terms=latest.manufacturerQuote?.find(tier=>tier.id===option.id)?.shipping;return [option.id,terms?shippingDraft(terms,preferredCurrency):{}];})));setComments('');setIncludes([]);setDraftCurrency(latest.manufacturerQuote?.[0]?.currency??null);}
      setExpected({at:latest.quotedAt??null,status:latest.factoryStatus??'new'});setStale(false);dirtyDraft.current=keep;unsavedDraft.current=keep;onEdit?.();
      window.dispatchEvent(new Event('ceriga-orders-updated'));
    }catch(cause){setError(cause instanceof Error?cause.message:'The request could not be completed.');}finally{draftLock.current=false;setSaving(false);}
  };

  const update = (index: number, field: 'unitPrice' | 'days', value: string) => { dirtyDraft.current=true; unsavedDraft.current=true; if(field==='unitPrice') setDraftCurrency(currency); if(field==='days') touchedDays.current.add(index); setSent(false); setRows(previous => previous.map((row, i) => i === index ? { ...row, [field]: value } : row)); };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (savingLock.current||draftLock.current) return; setError('');
    if(stale){setError(cerigaTranslate('workflow.draftConflict'));return;}
    if(uncertainCurrency){setError('This historical quotation has no verified currency. Ask Ceriga to request a revised quotation.');return;}
    if(!currencyReady || currencySaving || currencyError){setError('Load and save your account currency in Settings before submitting.');return;}
    if(withTerms&&(!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)||(today&&validUntil<today))){setError(t('manufacturerQuotes.validityError'));return;}
    if (!rows.length) { setError('Customer quantity is missing. Ask Ceriga to complete it.'); return; }
    if (rows.some(row => !row.id?.trim()) || new Set(rows.map(row => row.id)).size !== rows.length) {
      setError('Some quantity options could not be identified. Refresh this order. If the issue persists, ask Ceriga to check the order.');
      return;
    }
    const tiers: ManufacturerQuoteTierRow[] = [];
    try {
    for (const row of rows) {
      const unitCents = (amountToCents(row.unitPrice)??NaN);
      if (!Number.isInteger(row.quantity) || row.quantity <= 0 || row.quantity > 100000000 || !/^\d+(\.\d{1,2})?$/.test(row.unitPrice) || unitCents <= 0 || unitCents * row.quantity > 100000000000 || !/^[1-9]\d*$/.test(row.days) || Number(row.days) > 3650) { setError(cerigaTranslate("interface.text_a28bee751075c4de",{value0:(row.label)})); return; }
      const delivery = shippingFor(row.id);
      const shippingCents = amountToCents(delivery.priceCents);
      if (!delivery.origin.trim() || !delivery.destination.trim()) {
        setError('Shipping needs a factory country and a delivery country. Check your factory profile or ask Ceriga to update the order.');
        return;
      }
      if (shippingCents == null || shippingCents < 0 || shippingCents > 100000000000 ||
          !shippingMethods.includes(delivery.method)) {
        setError(cerigaTranslate("interface.text_ab60a8ebd40bd7f6",{value0:(row.label)}));
        return;
      }
      tiers.push({ id: row.id, kind: row.kind, label: row.label, totalUnits: row.quantity, unitPriceCents: unitCents, manufacturerQuoteCents: unitCents * row.quantity, currency, leadTimeDays: Number(row.days),shipping: { ...delivery, priceCents: shippingCents, currency: preferredCurrency } });
    }
    } catch(cause) {setError(cause instanceof Error?cause.message:cerigaTranslate("interface.text_5bf2b1168483d542"));return;}
    if(appearance==='figma'&&phase==='build'){onReview?.();return;}
    savingLock.current=true;setSaving(true);
    try {
      if(withTerms)await submitFactoryQuoteWorkspace(order.id,tiers,expected,comparison,{validUntil,notes:comments,includes});
      else await submitCheckedFactoryQuote(order.id,tiers,expected,comparison,comments);
      dirtyDraft.current=false;unsavedDraft.current=false;draftRevision.current=0;setSavedAt(null);
      onSubmitted(tiers); setSent(true);
      void (comparison?fetchComparisonRequests(order.id).then(rows=>rows[0]):getOrder(order.id)).then(persisted=>{
        if(persisted)setExpected({at:persisted.quotedAt??null,status:persisted.factoryStatus??'new'});
      }).catch(cause=>setError(cause.message));
    }
    catch (cause) { if((cause as {code?:string})?.code==='40001')setStale(true);setError(cause instanceof Error ? cause.message : cerigaTranslate("interface.text_18a15066df1cb84e")); }
    finally { savingLock.current=false;setSaving(false); }
  };
  const decline = async () => {
    if (saving) return;
    if (reason.trim().length < 3) { setError('Please enter a reason for declining.'); return; }
    setSaving(true); setError('');
    try {
      if (comparison) await respondToComparison(order.id, [], reason, true);
      else await rejectOrderQuotation(order.id, reason);
      onRejected(reason.trim()); setRejecting(false);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : cerigaTranslate("interface.text_30582c5333579ad3")); }
    finally { setSaving(false); }
  };
  const skip = async () => { if(savingLock.current||draftLock.current||saving)return; if(withTerms&&unsavedDraft.current&&!(await saveDraft()))return;onSkip?.(); };
  if(appearance==='order'){
    const touch=()=>{dirtyDraft.current=true;unsavedDraft.current=true;setSent(false);};
    const locked=uncertainCurrency||saving||!currencyReady||currencySaving||Boolean(currencyError);
    return <OrderQuoteSheet order={order} rows={rows} currency={currency} shippingCurrency={preferredCurrency} canQuote={canQuote} locked={locked} saving={saving} stale={stale} sent={sent}
      error={error} warnings={[uncertainCurrency&&cerigaTranslate('interface.text_524d55c2700d0b86'),currencyError&&cerigaTranslateLabel(currencyError),leadTimeError&&cerigaTranslateLabel(leadTimeError)].filter(Boolean) as string[]}
      unsaved={unsavedDraft.current} savedAt={savedAt} methods={shippingMethods} shippingFor={shippingFor} today={today} validUntil={validUntil} includes={includes} notes={comments} capacity={capacity} last={last}
      onRow={update} onShipping={updateShipping} onValidUntil={value=>{touch();setValidUntil(value);}} onNotes={value=>{touch();setComments(value);}}
      onInclude={key=>{touch();setIncludes(previous=>previous.includes(key)?previous.filter(item=>item!==key):[...previous,key]);}}
      onSave={()=>void saveDraft()} onSubmit={submit} onLatest={keep=>void adoptLatest(keep)}
      declining={rejecting} reason={reason} onDeclining={setRejecting} onReason={setReason} onDecline={()=>void decline()}/>;
  }
  const inputClass = 'mt-2 h-11 w-full rounded-lg border border-white/15 bg-black/25 px-3 text-sm text-white disabled:opacity-60';
  return <section className={appearance!=='dark'?"quotation-form quotation-form-light"+(appearance==='figma'?' quotation-form-figma':''):"rounded-2xl border border-[#252528] bg-[#111113] p-5 sm:p-6"}>
    <h2 className="text-lg font-semibold">{appearance==='figma'?t(phase==='review'?'manufacturerQuotes.reviewQuote':'manufacturerQuotes.pricing'):cerigaTranslate("interface.text_b7b12c58fb12a850")}</h2>
    <p className="mt-1 text-sm text-white/50">{cerigaTranslate("interface.text_047c3de6267b4b15")}</p>
    {order.factoryStatus === 'quoted' && <p className="mt-3 text-sm text-emerald-300">{cerigaTranslate("interface.text_79136d44de58d9c4")}</p>}
    {order.factoryRejectReason && <p className="mt-3 whitespace-pre-wrap rounded-lg border border-amber-400/20 p-3 text-sm text-amber-200">{order.factoryStatus === 'rejected' ? cerigaTranslate("interface.text_85be99c92549ca81") : cerigaTranslate("interface.text_fc69d297834dcb5d")}{order.factoryRejectReason}</p>}
    {!currencyReady && <p className="mt-2 text-sm text-white/50">{cerigaTranslate("interface.text_9906cadbcb677ce9")}</p>}
    {uncertainCurrency&&<p role="alert" className="text-sm text-amber-200">{cerigaTranslate("interface.text_524d55c2700d0b86")}</p>}{currencyError && <p role="alert" className="mt-2 text-sm text-amber-200">{cerigaTranslateLabel(currencyError)}{" "}{cerigaTranslate("interface.text_266f84c1729fddf3")}</p>}
    {draftCurrency && draftCurrency !== preferredCurrency && <p className="mt-2 text-xs text-white/50">{cerigaTranslate("interface.text_529ef2940dc6bf0d")}{" "}{draftCurrency}{" "}{cerigaTranslate("interface.text_413879a1bc7eea60")}{" "}{preferredCurrency}.</p>}
    {leadTimeError && <p role="alert" className="mt-2 text-sm text-amber-200">{cerigaTranslateLabel(leadTimeError)}{" "}{cerigaTranslate("interface.text_81ae99e01e7f44ee")}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-300">{cerigaTranslateLabel(error)}</p>}
    {stale&&<div role="alert" className="quote-stale-warning"><p>{cerigaTranslate('workflow.draftConflict')}</p><button type="button" disabled={saving} onClick={()=>void adoptLatest(true)}>{cerigaTranslate('workflow.keepDraft')}</button><button type="button" disabled={saving} onClick={()=>void adoptLatest(false)}>{cerigaTranslate('workflow.loadLatest')}</button></div>}
    {draftFeedback&&<p role="status">{draftFeedback}</p>}
    {canQuote&&appearance!=='figma'&&<button type="button" className="quote-save-draft" disabled={saving||stale} onClick={()=>void saveDraft()}>{cerigaTranslate('adminOrders.saveDraft')}</button>}
    {canQuote ? <form id={formId} onSubmit={submit} className="mt-5 space-y-5">
      {!rows.length && <p className="text-sm text-amber-200">{cerigaTranslate("interface.text_8da1af6b3efeae82")}</p>}
      <fieldset hidden={appearance==='figma'&&phase==='review'} disabled={uncertainCurrency || saving || !currencyReady || currencySaving || Boolean(currencyError)} className="space-y-4 disabled:opacity-60">
        <legend className="sr-only">{cerigaTranslate("interface.text_4dc56cfada8c465f")}</legend>
        {rows.map((row, index) => <div key={row.id} className="quotation-option rounded-xl border border-white/10 p-4">
          <div className="quote-option-heading"><h3 className="font-medium">{cerigaTranslateLabel(row.label)}</h3><span>{row.quantity.toLocaleString(cerigaLocale())} {row.quantity === 1 ? cerigaTranslate("interface.text_385cfdbc00ec3203") : cerigaTranslate("interface.text_c981a30c0e7b420b")}</span></div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="text-xs text-white/60">{cerigaTranslate("interface.text_244a76f1b0ed1c8d")}{currency})<input aria-label={cerigaTranslate("interface.text_776fea8cfc31730e",{value0:(row.label)})} className={inputClass} type="number" min="0.01" max="1000000000" step="0.01" required placeholder="0.00" value={row.unitPrice} onChange={e => update(index, 'unitPrice', e.target.value)} /></label>
            <label className="text-xs text-white/60">{cerigaTranslate("interface.text_64bddb6b0473cc8f")}<input aria-label={cerigaTranslate("interface.text_ef39ef6bd0db8ccd",{value0:(row.label)})} className={inputClass} type="number" min="1" max="3650" step="1" required value={row.days} onChange={e => update(index, 'days', e.target.value)} /></label>
            <label className="text-xs text-white/60">{cerigaTranslate("interface.text_8c989c6a4ae3c29c")}<select className={inputClass} required disabled={!shippingMethods.length}
                value={shippingFor(row.id).method}
                onChange={event => updateShipping(row.id, 'method', event.target.value)}>
                <option value="" disabled>{shippingMethods.length ? cerigaTranslate("interface.text_8220df363aac17a5") : cerigaTranslate("interface.text_f6693860c2575404")}</option>
                {shippingMethods.map(method => <option key={method} value={method}>{cerigaTranslateLabel(method)}</option>)}
              </select>
            </label>
            <label className="text-xs text-white/60">{cerigaTranslate("interface.text_9ccd9b5d244fef7a")}{preferredCurrency})
              <input className={inputClass} required type="number" min={0} step="0.01" placeholder="0.00"
                value={shippingFor(row.id).priceCents}
                onChange={event => updateShipping(row.id, 'priceCents', event.target.value)}/>
            </label>
          </div>
          {!shippingMethods.length && <p className="mt-2 text-xs text-white/60">{cerigaTranslate("interface.text_b2f94701fd0e2dd5")}</p>}
          {row.quantity > 0 && Number(row.unitPrice) > 0 && <p className="mt-3 text-sm text-emerald-300" aria-live="polite" data-quote-total><span>{cerigaTranslate("interface.text_d8ecb2b23b14cfb3")}</span><strong>{formatMoney(Math.round(Number(row.unitPrice) * 100) * row.quantity, currency)}</strong></p>}
        </div>)}
      {appearance==='figma'&&<div className="fq-terms"><h3>{t('manufacturerQuotes.quoteTerms')}</h3><QuoteValidityPicker value={validUntil} today={today} onChange={value=>{dirtyDraft.current=true;unsavedDraft.current=true;setSent(false);setValidUntil(value);}}/></div>}
      </fieldset>
      {appearance==='figma'&&phase==='review'&&<div className="fq-review"><button type="button" className="fq-outline" onClick={onEdit}>{t('manufacturerQuotes.editQuote')}</button><div className="fq-review-scroll"><table><thead><tr><th>{t('manufacturerQuotes.option')}</th><th>{t('orders.quantity')}</th><th>{t('manufacturerQuotes.unitPrice')}</th><th>{t('nav.shipping')}</th><th>{t('manufacturerQuotes.leadTime')}</th><th>{t('manufacturerQuotes.total')}</th></tr></thead><tbody>{rows.map(row=>{const unit=amountToCents(row.unitPrice),ship=amountToCents(shippingFor(row.id).priceCents);return <tr key={row.id}><th scope="row">{cerigaTranslateLabel(row.label)}</th><td>{row.quantity.toLocaleString(cerigaLocale())}</td><td>{unit==null?'—':formatMoney(unit,currency)}</td><td>{ship==null?'—':formatMoney(ship,preferredCurrency)}</td><td>{row.days} {t('manufacturerQuotes.days')}</td><td>{unit!=null&&ship!=null&&currency===preferredCurrency?formatMoney(unit*row.quantity+ship,currency):'—'}</td></tr>;})}</tbody></table></div><p>{t('manufacturerQuotes.validUntil')}: {validUntil||t('manufacturerOrders.notRecorded')}</p>{comments&&<p className="fq-review-notes">{comments}</p>}<p>{t('manufacturerQuotes.confirmReview')}</p></div>}
      {sent && <p role="status" className="text-sm text-emerald-300">{cerigaTranslate("interface.text_99e7361e2b15393f")}</p>}
      <div className="manufacturer-quote-actions">{appearance==='figma'&&<button type="button" className="quote-save-draft" disabled={saving||stale} onClick={()=>void saveDraft()}>{t('adminOrders.saveDraft')}</button>}<button disabled={uncertainCurrency || saving || sent || !rows.length || !currencyReady || currencySaving || Boolean(currencyError)} type="submit" className="min-h-11 w-full rounded-lg bg-[#CC2D24] px-5 py-3 text-sm font-semibold disabled:opacity-50 sm:w-auto">{saving ? cerigaTranslate("interface.text_49195f559e4a9f5b") : appearance==='figma'?t(phase==='review'?'manufacturerQuotes.sendQuote':'manufacturerQuotes.reviewQuote'):order.factoryStatus === 'quoted' ? cerigaTranslate("interface.text_e47f6ca9f749d1d1") : cerigaTranslate("interface.text_b16cd70eb7474a11")}</button>{onSkip && <button type="button" className="manufacturer-quote-skip" disabled={saving} onClick={()=>void skip()}>{cerigaTranslate("interface.text_b58eb52c8810b978")}</button>}</div>
      {comparison && appearance!=='figma' && <label className="block text-sm">{cerigaTranslate("interface.text_0fb1d035059704fc")}<textarea className="mt-2 w-full rounded border p-2" maxLength={2000} value={comments}
          onChange={event => {dirtyDraft.current=true;setComments(event.target.value);setSent(false);}} />
      </label>}
    </form> : <p className="mt-4 text-sm text-white/50">{cerigaTranslate("interface.text_24b225a56af2e767")}</p>}
    {canQuote && <div className="mt-5 border-t border-white/10 pt-4">
      <button type="button" disabled={saving} onClick={() => setRejecting(value => !value)} className="text-sm text-red-300 underline">{cerigaTranslate("interface.text_9b38a0276be7f213")}</button>
      {rejecting && <div className="mt-3 space-y-3"><label className="block text-sm text-white/60">{cerigaTranslate("interface.text_5f3b146045d55148")}<textarea maxLength={2000} disabled={saving} value={reason} onChange={e => setReason(e.target.value)} className="mt-2 block min-h-24 w-full rounded-lg border border-white/15 bg-black/25 p-3 text-white" /></label><button type="button" disabled={saving} onClick={() => void decline()} className="rounded-lg border border-red-400/40 px-4 py-2 text-sm text-red-300">{saving ? cerigaTranslate("common.saving") : cerigaTranslate("interface.text_73220c091fc01ae8")}</button></div>}
    </div>}
  </section>;
}
