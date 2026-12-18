import {createAiUsageMeter,parseAiRateCard,VERIFIED_AI_RATES} from '../../../shared/aiUsage.ts';
import type {SupabaseClient} from 'npm:@supabase/supabase-js@2';
/** Uses only the server service-role client. Browser-supplied identity and costs are never accepted. */
export function edgeAiUsage(db:SupabaseClient,userId:string,action:string,invocationId?:string,requireKnownPricing=false){
 let rates=VERIFIED_AI_RATES;
 try{const raw=Deno.env.get('CERIGA_AI_RATE_CARD');if(raw)rates=parseAiRateCard(raw);}catch{rates={};console.error('[ai-usage] Invalid rate card; calls will be marked unpriced.');}
 return createAiUsageMeter({userId,action,invocationId,requireKnownPricing},async row=>{
  const {error}=await db.from('ai_usage_events').upsert(row,{onConflict:'request_id',ignoreDuplicates:true});
  if(error)throw Error('Usage could not be persisted.');
 },rates);
}
