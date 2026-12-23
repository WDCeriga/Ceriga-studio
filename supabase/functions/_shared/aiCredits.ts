import type {SupabaseClient} from 'npm:@supabase/supabase-js@2';
export class AiCreditError extends Error{constructor(message:string,public status=429){super(message);}}
/** Identity, price, budget and final state are server-owned. requestId is only an idempotency key. */
export async function completeCustomerRequest(db:SupabaseClient,userId:string,requestId:unknown,success:boolean,stage:string){
 if(requestId==null)return;
 if(typeof requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(requestId))throw new AiCreditError('Invalid customer request.',400);
 const result=await db.rpc('complete_ai_customer_request',{p_user:userId,p_id:requestId,p_success:success,p_stage:stage});
 if(result.error)throw new AiCreditError(result.error.message||'The request credit update could not be confirmed.',503);
 return (result.data as {status?:string}|null)?.status;
}
/** A finished result is only handed over while its request still counts: never after a cancel, failure or expiry. */
const ENDED=new Set(['failed','cancelled','expired']);
export async function reserveAiAction(db:SupabaseClient,userId:string,action:string,requestId:unknown,maxCredits?:unknown,customerRequestId?:unknown,stage=action){
 const key=typeof requestId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId)?requestId:crypto.randomUUID();
 if(customerRequestId!=null&&(typeof customerRequestId!=='string'||!/^[a-f0-9-]{36}$/i.test(customerRequestId)))throw new AiCreditError('Invalid customer request.',400);
 const {data,error}=customerRequestId?await db.rpc('reserve_ai_credits_v2',{p_user:userId,p_request:key,p_action:action,p_customer_request:customerRequestId,p_billing_only:false,p_stage:stage}):await db.rpc('reserve_ai_credits',{p_user:userId,p_request:key,p_action:action});
 if(error||!data)throw new AiCreditError(error?.message||'AI spending protection is unavailable. Please retry.',error?.code==='42501'?403:error?.code==='P0001'?429:503);
 if(data.duplicate)throw new AiCreditError('This AI request is already being processed or has finished. No second charge was made.',409);
 const finish=async(success:boolean,attempted:boolean,completedStage=stage)=>{
  const result=await db.rpc('finish_ai_credits',{p_reservation:data.id,p_success:success&&attempted,p_attempted:attempted});
  if(result.error)throw new AiCreditError('The credit update could not be confirmed. Any unfinished hold will expire automatically.',503);
  const request=await completeCustomerRequest(db,userId,customerRequestId,success,completedStage);
  return {hold:(result.data as {status?:string}|null)?.status,request};
 };
 // A paid request needs an explicit price acknowledgement; old clients cannot silently begin spending.
 if(!customerRequestId&&data.enforced&&data.credits>0){
  await finish(false,false);throw new AiCreditError('Review the credit cost before starting this action.',402);
 }
 return {id:String(data.id),credits:Number(data.credits),budgeted:Boolean(data.budgeted),finish,
  async run<T>(work:()=>Promise<T>,attempts:()=>number){
   let result:T;try{result=await work();}catch(error){await finish(false,attempts()>0);throw error;}
   const outcome=await finish(true,attempts()>0);
   // Stopped, failed or expired while the provider was working: nothing is charged, so nothing is handed over.
   if((outcome.hold&&outcome.hold!=='settled')||(outcome.request&&ENDED.has(outcome.request)))throw new AiCreditError('This request was stopped before it finished. Nothing was charged.',409);
   return result;
  }};
}
