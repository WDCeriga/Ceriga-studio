import {createClient} from 'npm:@supabase/supabase-js@2';
import {reserveAiAction,AiCreditError} from '../_shared/aiCredits.ts';
import {createAiUsageMeter} from '../../../shared/aiUsage.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{...cors,'Content-Type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return json(405,'Method not allowed');
 const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,key=Deno.env.get('OPENROUTER_API_KEY');
 try{
  const session=createClient(url,anon,{global:{headers:{Authorization:req.headers.get('authorization')??''}}});
  const {data:identity,error}=await session.auth.getUser();if(error||!identity.user)return json(401,'Sign in to use support');
  if(!key)return json(503,'Support AI has not been configured');
  const raw=await req.text();if(raw.length>250000)return json(413,'Conversation is too large');const input=JSON.parse(raw);
  const models=Array.isArray(input.models)?input.models:[input.model];
  if(!models.length||models.length>3||models.some((m:unknown)=>typeof m!=='string'||!/^[a-z0-9][a-z0-9._/-]*:free$/i.test(m)||m.length>150)||!Array.isArray(input.messages)||input.messages.length>32||input.messages.some((m:any)=>!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'&&!Array.isArray(m.content)))return json(400,'Invalid conversation');
  const db=createClient(url,service);
  const credits=await reserveAiAction(db,identity.user.id,'support_chat',input.requestId,undefined,input.customerRequestId,'support_chat');
  const meter=createAiUsageMeter({userId:identity.user.id,action:'support_chat',invocationId:credits.id,provider:'openrouter'},async row=>{
   const {error}=await db.from('ai_usage_events').upsert(row,{onConflict:'request_id',ignoreDuplicates:true});if(error)throw Error('Usage could not be saved.');
  });
  const abort=new AbortController();let cancelled=false;
  const stream=new ReadableStream({cancel(){cancelled=true;abort.abort();},async start(controller){
   let success=false;
   try{
    const signal=AbortSignal.any([req.signal,abort.signal,AbortSignal.timeout(90000)]);
    for(const model of models){
     const response=await meter.fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','X-Title':'Ceriga Studio'},body:JSON.stringify({model,messages:input.messages,stream:true,max_tokens:1200,temperature:0.4,usage:{include:true},provider:{allow_fallbacks:false},plugins:[]}),signal});
     if(!response.ok){await response.body?.cancel();if(signal.aborted)break;continue;}
     const reader=response.body?.getReader();let text='',buffer='',finished=false,providerError=false;const decoder=new TextDecoder();
     while(reader){const {done,value}=await reader.read();if(done)break;text+=decoder.decode(value,{stream:true});buffer=text;
      if(text.length>200000){await reader.cancel();throw Error('Support response exceeded its limit.');}
     }
     for(const line of buffer.split('\n')){if(!line.startsWith('data:'))continue;try{const event=JSON.parse(line.slice(5));if(event.error)providerError=true;if(event.choices?.some((choice:any)=>choice.finish_reason&&choice.finish_reason!=='error'))finished=true;}catch{/* SSE delimiters. */}}
     if(providerError||!finished)continue;
     // Persist usage and settle before reporting completion; all model fallbacks share one request.
     await meter.flush();await credits.finish(true,meter.attempts>0);success=true;
     if(!cancelled)controller.enqueue(new TextEncoder().encode(text));break;
    }
    if(!success)throw Error('Support AI could not complete this request. Please retry.');
   }catch(error){if(!cancelled)controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify({error:{message:error instanceof Error?error.message:'Support AI is unavailable.'}})+'\n\n'));}
   finally{await meter.flush();if(!success){try{await credits.finish(false,meter.attempts>0);}catch{/* Hold expires; never assert a refund succeeded. */}}if(!cancelled)controller.close();}
  }});
  return new Response(stream,{headers:{...cors,'Content-Type':'text/event-stream','Cache-Control':'no-cache'}});
 }catch(error){return json(error instanceof AiCreditError?error.status:503,error instanceof AiCreditError?error.message:'Support AI is temporarily unavailable');}
});
