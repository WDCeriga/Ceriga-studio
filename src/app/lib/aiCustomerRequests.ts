import {getSupabase} from './supabaseClient';
import {toast} from 'sonner';
export const AI_REQUEST_LABELS={support_chat:'Ask support',assistant:'Ceriga AI request',artwork_image:'Generate artwork',real_view:'Generate Real view',custom_part:'Create a custom part',photo_mockup:'Photo to editable mockup',photo_regions:'Find garment parts',techpack_analysis:'Analyse your design or tech pack',techpack_review:'Review tech-pack details',techpack_submit:'Check tech-pack submission'} as const;
export type AiRequestKind=keyof typeof AI_REQUEST_LABELS;
export type AiQuote={id:string;kind:AiRequestKind;status:string;credits:number;enforced:boolean;expiresAt:string;available:number;views?:string[]};
export type AiCustomerRequest={id:string;kind:AiRequestKind;close:()=>Promise<void>};
export type AiPricePrompt={key:string;owner:string;quote:AiQuote;busy:boolean;error:string;signal?:AbortSignal;cancelled:boolean;resolve:(value:AiCustomerRequest)=>void;reject:(reason:Error)=>void;abort:()=>void};
const signalRequests=new WeakMap<AbortSignal,AiCustomerRequest>();
export const aiRequestForSignal=(signal:AbortSignal|undefined)=>signal?signalRequests.get(signal):undefined;
let revision=0;let queue:AiPricePrompt[]=[];const listeners=new Set<()=>void>();
const emit=()=>{revision++;listeners.forEach(listener=>listener());};
export const subscribeAiPrices=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export const aiPriceSnapshot=()=>revision;
export const currentAiPricePrompt=()=>queue[0]??null;
const stopped=()=>new DOMException('Request cancelled before AI work started.','AbortError');
/** Plain explanations for the server's AI limits, shown wherever a request is stopped. Unknown messages pass through. */
const LIMIT_EXPLANATIONS:[RegExp,string][]=[
 [/not enough ai credits/i,'You don’t have enough credits for this. Add credits to continue; designing, saving and exporting keep working.'],
 [/daily limit reached for this ai action/i,'You’ve reached today’s limit for this AI action. It resets at midnight UTC; other AI actions still work.'],
 [/your daily ai limit has been reached/i,'You’ve reached the daily AI limit you set. Change it in Credits & usage, or wait until midnight UTC.'],
 [/your monthly credit limit has been reached/i,'You’ve reached the monthly credit limit you set. Change it in Credits & usage, or wait for next month.'],
 [/(monthly ai spending ceiling|spending protection paused|cost ceiling is not configured)/i,'AI is paused for a moment to protect against unexpected costs. Nothing was charged. Please try again later.'],
 [/verify your email/i,'Verify your email address to use AI. Check your inbox for the link.'],
 [/too many (open )?price reviews/i,'Too many AI requests are waiting. Finish or close one, then try again.'],
];
export function explainAiLimit(message:string){for(const[pattern,text]of LIMIT_EXPLANATIONS)if(pattern.test(message))return text;return message;}
export function isAiLimitMessage(message:string){return LIMIT_EXPLANATIONS.some(([pattern])=>pattern.test(message));}
async function rpc(name:string,args:Record<string,unknown>){const{data,error}=await getSupabase().rpc(name,args);if(error)throw Error(explainAiLimit(error.message));return data;}
function quote(value:unknown):AiQuote{const q=value as AiQuote;if(!q||!AI_REQUEST_LABELS[q.kind]||typeof q.id!=='string'||!Number.isSafeInteger(q.credits)||q.credits<0||!Number.isSafeInteger(q.available)||q.available<0||typeof q.enforced!=='boolean'||!Number.isFinite(Date.parse(q.expiresAt)))throw Error('The credit price could not be verified. Please retry.');return q;}
function remove(entry:AiPricePrompt){queue=queue.filter(item=>item.key!==entry.key);emit();}
export function reportAiCreditIssue(){toast.error('The AI credit update could not be confirmed. Check AI usage; unfinished holds expire automatically.');}
async function cancelQuote(id:string){await rpc('cancel_ai_customer_request',{p_id:id});}
export function cancelAiPrice(entry:AiPricePrompt){if(entry.cancelled)return;entry.cancelled=true;entry.signal?.removeEventListener('abort',entry.abort);remove(entry);entry.reject(stopped());void cancelQuote(entry.quote.id).catch(reportAiCreditIssue);}
export async function refreshAiPrice(entry:AiPricePrompt){if(entry.busy)return;entry.busy=true;entry.error='';emit();try{await cancelQuote(entry.quote.id);const next=quote(await rpc('quote_ai_customer_request',{p_kind:entry.quote.kind,p_key:crypto.randomUUID(),p_views:entry.quote.views??['front']}));if(entry.cancelled){await cancelQuote(next.id);return;}entry.quote=next;}catch(error){entry.error=error instanceof Error?error.message:'The price could not be refreshed.';}finally{entry.busy=false;queue=[...queue];emit();}}
export async function approveAiPrice(entry:AiPricePrompt){if(entry.busy||entry.cancelled)return;entry.busy=true;entry.error='';queue=[...queue];emit();try{
 const accepted=quote(await rpc('accept_ai_customer_request',{p_id:entry.quote.id,p_expected:entry.quote.credits}));
 if(entry.cancelled||entry.signal?.aborted){await cancelQuote(accepted.id);return;}
 if(accepted.id!==entry.quote.id||accepted.credits!==entry.quote.credits||accepted.enforced!==entry.quote.enforced||!['accepted','active'].includes(accepted.status))throw Error('The price changed. Review it again before continuing.');
 entry.signal?.removeEventListener('abort',entry.abort);remove(entry);
 let closing:Promise<void>|undefined;const close=()=>closing??=cancelQuote(accepted.id);
 const abort=()=>{void close().catch(reportAiCreditIssue);};entry.signal?.addEventListener('abort',abort,{once:true});
 const handle:AiCustomerRequest={id:accepted.id,kind:accepted.kind,close:async()=>{entry.signal?.removeEventListener('abort',abort);if(entry.signal&&signalRequests.get(entry.signal)===handle)signalRequests.delete(entry.signal);await close();}};
 if(entry.signal)signalRequests.set(entry.signal,handle);entry.resolve(handle);
 }catch(error){if(!entry.cancelled){entry.error=error instanceof Error?error.message:'The price could not be confirmed.';entry.busy=false;queue=[...queue];emit();}}
}
/** Server quotes are account-bound and must be accepted before provider work. No price is invented locally. */
export async function confirmAiRequest(kind:AiRequestKind,signal?:AbortSignal,views:('front'|'back')[]=['front']):Promise<AiCustomerRequest>{
 if(signal?.aborted)throw stopped();const{data}=await getSupabase().auth.getSession();const owner=data.session?.user.id;if(!owner)throw Error('Sign in to review AI credit prices.');
 const value=quote(await rpc('quote_ai_customer_request',{p_kind:kind,p_key:crypto.randomUUID(),p_views:views}));
 if(signal?.aborted){await cancelQuote(value.id);throw stopped();}
 return new Promise((resolve,reject)=>{const entry:AiPricePrompt={key:crypto.randomUUID(),owner,quote:value,busy:false,error:'',signal,cancelled:false,resolve,reject,abort:()=>{}};entry.abort=()=>cancelAiPrice(entry);signal?.addEventListener('abort',entry.abort,{once:true});
  // Free support chat: no price to review, so accept it straight away (the server still checks the quote, the account and its limits).
  // If that fails, the prompt appears with the reason instead of the chat waiting silently.
  if(value.kind==='support_chat'&&value.credits===0){void approveAiPrice(entry).then(()=>{if(entry.error&&!entry.cancelled){queue=[...queue,entry];emit();}});return;}
  queue=[...queue,entry];emit();});
}
export async function closeAiRequest(request:AiCustomerRequest|undefined){if(request)await request.close().catch(reportAiCreditIssue);}
