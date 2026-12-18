import {getSupabase} from './supabaseClient';
export type AiCreditBalance={mode:'preview'|'enforced';available:number;reserved:number;usedThisMonth:number;dailyActionLimit:number|null;monthlyCreditLimit:number|null;todayActions:number;history:{kind:'grant'|'reserve'|'settle'|'release'|'refund';credits:number;created_at:string}[];actions:{action:string;credits:number|null;dailyLimit:number}[]};
function checked(value:unknown):AiCreditBalance{
 const v=value as AiCreditBalance;
 if(!v||!['preview','enforced'].includes(v.mode)||![v.available,v.reserved,v.usedThisMonth,v.todayActions].every(n=>Number.isSafeInteger(n)&&n>=0)||!Array.isArray(v.history)||!Array.isArray(v.actions))throw Error('AI credit details could not be loaded.');
 return v;
}
export async function loadAiCredits(){const {data,error}=await getSupabase().rpc('ai_credit_balance');if(error)throw Error(error.message);return checked(data);}
export async function saveAiSpendingLimits(daily:number|null,monthly:number|null){
 if([daily,monthly].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0)))throw Error('Limits must be whole numbers, or leave them blank.');
 const {data,error}=await getSupabase().rpc('set_ai_spending_limits',{p_daily:daily,p_monthly:monthly});if(error)throw Error(error.message);return checked(data);
}

/** The customer billing screen: balance, prices, limits, request history and credits added, for the signed-in account only. */
export type AiBillingStatus='succeeded'|'failed'|'cancelled'|'expired'|'refunded'|'accepted'|'active';
export type AiBillingOverview={mode:'preview'|'enforced';available:number;reserved:number;usedThisMonth:number;refundedThisMonth:number;
 nextExpiry:{at:string;credits:number}|null;monthResetsAt:string;dayResetsAt:string;
 limits:{dailyActions:number|null;monthlyCredits:number|null;todayActions:number;monthCredits:number};
 prices:{kind:string;credits:number|null;dailyLimit:number;usedToday:number}[];
 requests:{id:string;kind:string;views:string[];createdAt:string;finishedAt:string|null;status:AiBillingStatus;credits:number;charged:boolean;enforced:boolean}[];
 grants:{kind:'plan'|'topup'|'welcome'|'added';credits:number;createdAt:string;expiresAt:string}[]};
export async function loadAiBilling():Promise<AiBillingOverview>{
 const {data,error}=await getSupabase().rpc('ai_billing_overview');if(error)throw Error(error.message);
 const v=data as AiBillingOverview;
 if(!v||!['preview','enforced'].includes(v.mode)||![v.available,v.reserved,v.usedThisMonth,v.refundedThisMonth].every(n=>Number.isSafeInteger(n)&&n>=0)||!v.limits||![v.prices,v.requests,v.grants].every(Array.isArray))throw Error('Your credit details could not be loaded.');
 return v;
}
