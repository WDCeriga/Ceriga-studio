import type {SupabaseClient} from 'npm:@supabase/supabase-js@2';
export class AiCreditError extends Error{constructor(message:string,public status=429){super(message);}}
/** Identity, price, budget and final state are server-owned. requestId is only an idempotency key. */
export async function reserveAiAction(db:SupabaseClient,userId:string,action:string,requestId:unknown,maxCredits?:unknown){
 const key=typeof requestId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId)?requestId:crypto.randomUUID();
 const {data,error}=await db.rpc('reserve_ai_credits',{p_user:userId,p_request:key,p_action:action});
 if(error||!data)throw new AiCreditError(error?.message||'AI spending protection is unavailable. Please retry.',error?.code==='42501'?403:error?.code==='P0001'?429:503);
 if(data.duplicate)throw new AiCreditError('This AI request is already being processed or has finished. No second charge was made.',409);
 const finish=async(success:boolean,attempted:boolean)=>{
  const result=await db.rpc('finish_ai_credits',{p_reservation:data.id,p_success:success&&attempted,p_attempted:attempted});
  if(result.error)throw new AiCreditError('The credit update could not be confirmed. Any unfinished hold will expire automatically.',503);
 };
 // A paid request needs an explicit price acknowledgement; old clients cannot silently begin spending.
 if(data.enforced&&data.credits>0&&(!Number.isSafeInteger(maxCredits)||Number(maxCredits)<data.credits)){
  await finish(false,false);throw new AiCreditError('Review the credit cost before starting this action.',402);
 }
 return {id:String(data.id),credits:Number(data.credits),budgeted:Boolean(data.budgeted),finish,
  async run<T>(work:()=>Promise<T>,attempts:()=>number){
   let result:T;try{result=await work();}catch(error){await finish(false,attempts()>0);throw error;}
   await finish(true,attempts()>0);return result;
  }};
}
