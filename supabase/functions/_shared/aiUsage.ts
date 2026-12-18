import {createAiUsageMeter,parseAiRateCard} from '../../../shared/aiUsage.ts';
import type {SupabaseClient} from 'npm:@supabase/supabase-js@2';
/** Uses only the server service-role client. Browser-supplied identity and costs are never accepted. */
export function edgeAiUsage(db:SupabaseClient,userId:string,action:string){
 let rates={};
 try{rates=parseAiRateCard(Deno.env.get('CERIGA_AI_RATE_CARD'));}catch{console.error('[ai-usage] Invalid rate card; calls will be marked unpriced.');}
 return createAiUsageMeter({userId,action},async row=>{
  const {error}=await db.from('ai_usage_events').upsert(row,{onConflict:'request_id',ignoreDuplicates:true});
  if(error)throw Error('Usage could not be persisted.');
 },rates);
}
