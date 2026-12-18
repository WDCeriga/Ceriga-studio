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
