import {useEffect,useState,useSyncExternalStore} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {ArrowRight,LoaderCircle,Wallet,X} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {AppLink} from './AppLink';
import {explainAiLimit,isAiLimitMessage,AI_REQUEST_LABELS,aiPriceSnapshot,currentAiPricePrompt,approveAiPrice,cancelAiPrice,refreshAiPrice,subscribeAiPrices,type AiQuote} from '../lib/aiCustomerRequests';
import '../../styles/ai-price-review.css';
export function AiPriceReview({quote,busy,error,onAccept,onCancel,onRefresh}:{quote:AiQuote;busy:boolean;error:string;onAccept:()=>void;onCancel:()=>void;onRefresh:()=>void}){
 const[now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const expired=Date.parse(quote.expiresAt)<=now;const insufficient=quote.enforced&&quote.credits>quote.available;
 return <Dialog.Root open onOpenChange={open=>{if(!open)onCancel();}}><Dialog.Portal><Dialog.Overlay className="ai-price-backdrop"/><Dialog.Content className="ai-price-review" aria-labelledby="ai-price-title" aria-describedby="ai-price-description">
  <button className="ai-price-close" type="button" aria-label="Cancel price review" onClick={onCancel}><X size={18}/></button>
  <div className="ai-price-icon"><Wallet size={22}/></div><p className="ai-price-eyebrow">ONE REQUEST · ONE PRICE</p>
  <Dialog.Title id="ai-price-title">{AI_REQUEST_LABELS[quote.kind]}</Dialog.Title>
  <Dialog.Description id="ai-price-description">Review the credit cost before we start. Automatic retries are included.{quote.kind==='photo_mockup'&&quote.views?.length===2?' Both front and back are included.':''}</Dialog.Description>
  <div className="ai-price-summary"><div><span>Credit cost</span><strong>{quote.credits}<small> credits</small></strong></div><div><span>Your balance</span><span>{quote.available.toLocaleString()} credits</span></div></div>
  {!quote.enforced&&<p className="ai-price-free"><span/>Currently free. Credit charging is switched off.</p>}
  <p className="ai-price-note">If no AI processing is needed, this request is free. Failed or stopped requests release their credit hold.</p>
  {(error||expired||insufficient)&&<div className="ai-price-error" role="alert">{error?explainAiLimit(error):expired?'This price review expired. Refresh it before continuing.':explainAiLimit('Not enough AI credits')}{(insufficient||isAiLimitMessage(error))&&<AppLink to="/settings/ai-usage" keepPage onClick={onCancel}>Credits &amp; usage</AppLink>}<button type="button" disabled={busy} onClick={onRefresh}>Refresh price</button></div>}
  <div className="ai-price-actions"><button type="button" disabled={busy} onClick={onCancel}>Cancel</button><button type="button" className="ai-price-confirm" disabled={busy||expired||insufficient||!!error} onClick={onAccept}>{busy?<><LoaderCircle size={16} className="ai-price-spin"/>Confirming…</>:<>{quote.credits>0?`Use ${quote.credits} credits`:'Continue for free'}<ArrowRight size={16}/></>}</button></div>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function AiPriceConfirmationHost(){useSyncExternalStore(subscribeAiPrices,aiPriceSnapshot,()=>0);const entry=currentAiPricePrompt();const{user}=useAuth();
 useEffect(()=>{if(entry&&entry.owner!==user?.id)cancelAiPrice(entry);},[entry?.key,user?.id]);
 if(!entry||entry.owner!==user?.id)return null;
 return <AiPriceReview key={entry.key} quote={entry.quote} busy={entry.busy} error={entry.error} onAccept={()=>void approveAiPrice(entry)} onCancel={()=>cancelAiPrice(entry)} onRefresh={()=>void refreshAiPrice(entry)}/>;
}
