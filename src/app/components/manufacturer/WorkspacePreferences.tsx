import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { activeLocale, languages, translateInterface as t, translateInterfaceLabel as label, type Language } from '../../i18n/i18n';
import { useLanguagePreference } from '../../i18n/LanguageProvider';
import { refreshAccountCurrency, setAccountCurrency, useCurrency } from '../../lib/accountCurrency';
import { SUPPORTED_CURRENCIES, type Currency } from '../../lib/currency';
import { formatFinanceMoney } from '../../lib/factoryFinance';
import { ordersCsv } from '../../lib/ordersBoard';
import { getSupabase } from '../../lib/supabaseClient';
import { ManufacturerSecurity } from './ManufacturerSecurity';
import { Choice, Feedback, PreferencesForm, h } from './SettingsControls';

const currencies=():[string,string][]=>SUPPORTED_CURRENCIES.map(code=>[code,code]);
export function AccountSettings(){
  const language=useLanguagePreference(), money=useCurrency(), {user}=useAuth();
  return <div className="mh-stack">
      <section className="mh-card"><h2>{t('manufacturerSettings.preferences')}</h2>
        {language&&<Choice title={t('common.language')} value={language.language} disabled={language.busy}
          choices={Object.entries(languages).map(([code,item])=>[code,item.label])} select={value=>void language.select(value as Language)}/>}
        {language?.error&&<Feedback error={t('common.languageError')}/>}
        <PreferencesForm section="units" defaults={{length:'cm',weight:'gsm'}}>{(values,set)=><>
        <Choice title={h('units')} choices={[[ 'cm','cm'],['in','in']]} value={values.length} select={v=>set('length',v)}/>
        <Choice title={h('weight')} choices={[['gsm','GSM'],['oz','oz / yd²']]} value={values.weight} select={v=>set('weight',v)}/>
        </>}</PreferencesForm>
        <Choice title={h('prices')} value={money.currency} choices={currencies()} disabled={!money.ready||money.saving}
          select={v=>void setAccountCurrency(v as Currency).catch(()=>undefined)}/>
        {(money.error||money.rateError)&&<Feedback error={money.error||money.rateError} retry={()=>void refreshAccountCurrency()}/>}
      </section>
    <section className="mh-card"><h2>{label('Sign in')}</h2><div className="mh-row">{label('Email')}<span>{user?.email}</span></div></section>
    <ManufacturerSecurity/>
  </div>;
}

const categories=['order','pricing','message','shipping','capacity','team','system'];
/** Emailed unless switched off, as the database does it. */
const emailed=['order','pricing','message','shipping'];
export function AlertSettings(){
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const {user}=useAuth();
  const defaults={...Object.fromEntries(categories.flatMap(k=>[[k,'on'],['email_'+k,emailed.includes(k)?'on':'off']])),quiet:'off',start:'19:00',end:'07:00',zone};
  return <PreferencesForm section="alerts" defaults={defaults}>{(values,set)=>{
    const toggle=(key:string,name:string)=><input type="checkbox" aria-label={name} checked={values[key]==='on'} onChange={e=>set(key,e.target.checked?'on':'off')}/>;
    return <>
      <section className="mh-card"><h2>{h('events')}</h2>
        <div className="mh-scroll"><table><thead><tr><th>{label('Event')}</th><th>{label('Email')}</th><th>{h('whatsapp')}</th><th>{h('badge')}</th></tr></thead>
          <tbody>{categories.map(key=>{
            const name=label(key[0].toUpperCase()+key.slice(1));
            return <tr key={key}><td>{name}</td><td>{toggle('email_'+key,name+' · '+label('Email'))}</td><td>—</td><td>{toggle(key,name)}</td></tr>;
          })}</tbody></table></div>
      </section>
      <section className="mh-card"><h2>{h('reach')}</h2>
        <div className="mh-row">{label('Email')}<small>{user?.email}</small></div>
        <div className="mh-row">{h('whatsapp')}<small>{h('offline')}</small></div>
        <div className="mh-row"><span>{h('quiet')}<small>{values.zone}</small></span><input role="switch" type="checkbox" checked={values.quiet==='on'} aria-label={h('quiet')} onChange={event=>set('quiet',event.target.checked?'on':'off')}/></div>
        {values.quiet==='on'&&<div className="mh-grid">{['start','end'].map(k=><label key={k}>{k==='start'?h('from'):h('to')}<input type="time" required value={values[k]} onChange={e=>set(k,e.target.value)}/></label>)}</div>}
      </section>
    </>;
  }}</PreferencesForm>;
}

type Transfer={currency:string;amount:string;order:string;date:string|null;status:'pending'|'received'};
function amounts(rows:Transfer[]){
  const sums=new Map<string,bigint>();
  for(const row of rows)sums.set(row.currency,(sums.get(row.currency)??0n)+BigInt(row.amount));
  return [...sums].map(([key,cents])=>formatFinanceMoney(cents.toString(),key,activeLocale())).join(' · ')||'—';
}
function statement(month:string,rows:Transfer[]){
  const csv=ordersCsv([[label('Date'),label('Order'),label('Currency'),t('factoryNetwork.amount')],...rows.map(r=>[r.date!,r.order,r.currency,(BigInt(r.amount)/100n).toString()+'.'+r.amount.padStart(2,'0').slice(-2)])]);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  link.download='Ceriga-'+month+'.csv'; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
export function BillingSettings(){
  const {access}=useFactoryAccess();
  const [rows,load]=useState<Transfer[]>(),[error,fail]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{
    let current=true;
    async function read(){
      fail('');load(undefined);
      const result=await getSupabase().rpc('factory_statement_rows',{p_factory:access?.factoryId});
      if(result.error?.code==='PGRST202')throw Error(h('pending'));
      if(result.error||!Array.isArray(result.data))throw Error(result.error?.message||t('manufacturerSettings.loadError'));
      if(current)load(result.data);
    }
    void read().catch(e=>{if(current)fail(e.message);});
    return ()=>{current=false;};
  },[access?.factoryId,attempt]);
  const paid=rows?.filter(r=>r.status==='received'&&r.date)??[];
  const pending=rows?.filter(r=>r.status==='pending')??[];
  const today=new Date().toISOString().slice(0,10);
  const next=pending.flatMap(r=>r.date&&r.date>=today?[r.date]:[]).sort()[0];
  const months=[...new Set(paid.map(r=>r.date!.slice(0,7)))].sort().reverse();
  return <div className="mh-stack">
    {error===h('pending')?null:error?<Feedback error={error} retry={()=>retry(v=>v+1)}/>:!rows?<p role="status">{t('common.loading')}</p>:
      <div className="mh-metrics">{[
        [t('factoryNetwork.owed'),amounts(pending)],
        [t('factoryNetwork.nextPayout'),next?new Date(next+'T12:00:00').toLocaleDateString(activeLocale(),{day:'numeric',month:'short'}):'—'],
        [t('factoryNetwork.receivedYear'),amounts(paid.filter(r=>r.date!.startsWith(today.slice(0,4))))],
      ].map(([title,value])=><section className="mh-card" key={title}><small>{title}</small><strong>{value}</strong></section>)}</div>}
    <section className="mh-card"><h2>{h('bank')}</h2><small>{h('offline')}</small></section>
    <PreferencesForm section="billing" readonly={!access?.permissions.includes('settings')}>{(values,set)=><>
      <section className="mh-card"><h2>{h('payment')}</h2>
        <Choice title={h('currency')} choices={currencies()} value={values.currency} select={v=>set('currency',v)}/>
        <Choice title={h('timing')} choices={['afterDelivery','fortnightly'].map(k=>[k,h(k)])} value={values.schedule} select={v=>set('schedule',v)}/>
        <small>{h('billingHelp')}</small>
      </section>
      <section className="mh-card"><h2>{h('billing')}</h2><div className="mh-grid">
        {Object.entries({legalName:'legal',taxId:'tax',address:'address',email:'receipts'}).map(([k,name])=><label key={k}>{h(name)}
          <input type={k==='email'?'email':'text'} maxLength={500} value={values[k]??''} onChange={e=>set(k,e.target.value)}/></label>)}
      </div></section>
    </>}</PreferencesForm>
    {rows&&<section className="mh-card"><h2>{h('statements')}</h2>
      {!months.length?<small>{t('factoryNetwork.noPayments')}</small>:months.map(month=>{
        const group=paid.filter(r=>r.date!.startsWith(month));
        return <div className="mh-row" key={month}><b>{new Date(month+'-01T12:00:00').toLocaleDateString(activeLocale(),{year:'numeric',month:'long'})}</b>
          <span>{group.length} · {amounts(group)}</span><button className="mh-btn" onClick={()=>statement(month,group)}>{h('download')}</button></div>;
      })}
    </section>}
  </div>;
}
