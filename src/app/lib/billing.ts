import {getSupabase} from './supabaseClient';

/** Plans and credit packs (server catalogue) and the signed-in customer's plan. Payment runs on Stripe's own pages. */
export type BillingProduct={code:string;kind:'plan'|'topup';name:string;amountCents:number;currency:string;credits:number;carryMonths:number;validMonths:number};
export type BillingPlan={products:BillingProduct[];subscription:{product:string;status:string;periodEnd:string|null;cancelAtPeriodEnd:boolean}|null;hasCustomer:boolean};

export async function loadBillingPlan():Promise<BillingPlan>{
 const {data,error}=await getSupabase().rpc('billing_plan_overview');
 if(error)throw Error(error.message);
 const v=data as BillingPlan;if(!v||!Array.isArray(v.products))throw Error('Plans could not be loaded.');
 return v;
}
export const formatPrice=(cents:number,currency:string)=>new Intl.NumberFormat(undefined,{style:'currency',currency:currency.toUpperCase(),minimumFractionDigits:cents%100?2:0}).format(cents/100);

/** Opens Stripe Checkout for a plan or credit pack, or the Stripe customer portal. */
export async function openBilling(action:'checkout'|'portal',product?:string){
 const result=await getSupabase().functions.invoke('billing',{body:{action,product}});
 const message='Payments are unavailable right now. Please try again.';
 if(result.error){const body=await (result.error as {context?:Response}).context?.json?.().catch(()=>null) as {error?:string}|null;throw Error(body?.error??message);}
 const url=(result.data as {url?:string}|null)?.url;
 if(!url||!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url))throw Error(message);
 window.location.assign(url);
}
