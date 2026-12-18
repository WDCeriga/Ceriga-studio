import {useEffect,useState} from 'react';
import {activeLocale,useCerigaTranslation} from '../../i18n/i18n';
import {loadFactoryQuoteWorkspace,type FactoryQuoteTerms} from '../../lib/manufacturerQuote';

/** Supplier notes belong to their submitted revision, never to the customer price. */
export function ManufacturerQuotationTerms({orderId}:{orderId:string}){
 const {t,label}=useCerigaTranslation();
 const [state,setState]=useState<{id:string;terms:FactoryQuoteTerms[];error?:string}>();
 useEffect(()=>{let active=true;const refresh=()=>void loadFactoryQuoteWorkspace(orderId).then(data=>{if(active)setState({id:orderId,terms:data.terms});}).catch(error=>{if(active)setState({id:orderId,terms:[],error:error.message});});refresh();window.addEventListener('ceriga-orders-updated',refresh);return()=>{active=false;window.removeEventListener('ceriga-orders-updated',refresh);};},[orderId]);
 if(state?.id!==orderId)return null;
 if(state.error)return <p role="alert">{label(state.error)}</p>;
 if(!state.terms.length)return null;
 return <div className="space-y-3 my-4">{state.terms.map(term=><section key={term.factoryId+term.at} className="rounded-lg border border-gray-200 p-3 text-sm"><strong>{term.factoryName}</strong><p>{t('manufacturerQuotes.validUntil')}: {new Date(term.validUntil+'T12:00:00').toLocaleDateString(activeLocale(),{day:'numeric',month:'short',year:'numeric'})}</p>{Boolean(term.includes?.length)&&<p>{t('orderPage.included')}: {term.includes!.map(key=>t(('orderPage.include_'+key) as 'orderPage.include_fabric')).join(', ')}</p>}{term.notes&&<><p className="mt-2 text-xs text-gray-500">{t('manufacturerQuotes.notesForCeriga')}</p><p className="whitespace-pre-wrap break-words">{term.notes}</p></>}</section>)}</div>;
}
