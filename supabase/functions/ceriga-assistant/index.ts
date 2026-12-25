import {reserveAiAction,completeCustomerRequest,AiCreditError} from '../_shared/aiCredits.ts';
import {edgeAiUsage} from '../_shared/aiUsage.ts';
import {createClient} from 'npm:@supabase/supabase-js@2';
import {assistantModelConfig} from '../../../shared/assistant/models.ts';
import {AssistantRequestError,editAssistantImage,generateAssistantImage,generateGarmentRender,sanitiseTurn,streamAssistantStep} from '../../../shared/assistant/server.ts';

/**
 * Ceriga AI in production. Signed-in customers only; the browser never sees the OpenAI key.
 * Set with: supabase secrets set OPENAI_API_KEY=... (optional CERIGA_AI_MODEL, CERIGA_AI_REASONING, OPENAI_IMAGE_MODEL).
 * Body: { action: 'status' | 'step' | 'image' | 'edit' | 'render' | 'finish', ... }. 'edit' changes part of an existing picture. 'render' = Real view (limited per account per day). 'step' streams NDJSON events.
 * The function holds no project data: the browser sends only the conversation and a summary of the open design.
 */
const config=assistantModelConfig(name=>Deno.env.get(name));
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'Use POST.'},405);
  try{
    const session=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:request.headers.get('Authorization')??''}}});
    const {data:identity,error:authError}=await session.auth.getUser();
    if(authError||!identity.user)return reply({error:'Sign in to use Ceriga AI.'},401);
    const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
    if(!body)return reply({error:'Invalid request.'},400);
    if(body.action==='status')return reply({ai:Boolean(config),model:config?.chatModel??null,deferredCompletion:true});
    const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    if(body.action==='finish'){
      if(typeof body.customerRequestId!=='string'||!/^[a-f0-9-]{36}$/i.test(body.customerRequestId))return reply({error:'Invalid customer request.'},400);
      const {data:owned,error}=await db.from('ai_customer_requests').select('kind').eq('id',body.customerRequestId).maybeSingle();
      if(error)throw new AiCreditError('The request credit update could not be confirmed.',503);
      if(owned?.kind!=='assistant')return reply({error:'Invalid assistant request.'},400);
      // The existing RPC verifies account ownership, outstanding work, expiry and settlement.
      const status=await completeCustomerRequest(db,identity.user.id,body.customerRequestId,true,'assistant_final');
      if(status!=='succeeded')throw new AiCreditError('This request stopped before it finished. Your design changes are kept.',409);
      return reply({status});
    }
    if(!config)return reply({error:'Ceriga AI is not set up yet.'},503);
    const action=body.action==='render'?'real_view':body.action==='image'||body.action==='edit'?'artwork_image':'assistant_step';
    if(!['step','image','edit','render'].includes(String(body.action)))return reply({error:'Unknown action.'},400);
    const turn=body.action==='step'?sanitiseTurn(body,config.vision):null;
    const credits=await reserveAiAction(db,identity.user.id,action,body.requestId,body.maxCredits,body.customerRequestId,action);
    const meter=edgeAiUsage(db,identity.user.id,action,credits.id,credits.budgeted);
    const meteredConfig={...config,fetchImpl:meter.fetch};
    if(body.action==='image')return reply(await credits.run(async()=>{try{return await generateAssistantImage(meteredConfig,body,AbortSignal.any([request.signal,AbortSignal.timeout(150000)]));}finally{await meter.flush();}},()=>meter.attempts));
    if(body.action==='edit')return reply(await credits.run(async()=>{try{return await editAssistantImage(meteredConfig,body,AbortSignal.any([request.signal,AbortSignal.timeout(150000)]));}finally{await meter.flush();}},()=>meter.attempts));
    if(body.action==='render'){
      const result=await credits.run(async()=>{try{return await generateGarmentRender(meteredConfig,body,AbortSignal.any([request.signal,AbortSignal.timeout(170000)]));}finally{await meter.flush();}},()=>meter.attempts);
      await session.from('garment_renders').insert({view:body.view==='back'?'back':'front'});
      return reply(result);
    }
    const encoder=new TextEncoder();
    const disconnected=new AbortController();let cancelled=false,completed=false,failed=false,finalReply=false;
    const stream=new ReadableStream({
      cancel(){cancelled=true;disconnected.abort();},
      async start(controller){
        try{
          await streamAssistantStep(meteredConfig,turn!,event=>{
            if(event.type==='error')failed=true;
            if(event.type==='done'){completed=true;finalReply=Array.isArray(event.output)&&!event.output.some((item:any)=>item.type==='function_call')&&event.output.some((item:any)=>item.type==='message');if(JSON.stringify(event.output).includes('\"type\":\"refusal\"'))failed=true;}
            if(!cancelled)controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));},
            AbortSignal.any([request.signal,disconnected.signal,AbortSignal.timeout(180000)]));
        }finally{
          await meter.flush();
          try{await credits.finish(completed&&!failed&&!cancelled,meter.attempts>0,finalReply&&body.deferCompletion!==true?'assistant_final':'assistant_step');}catch(error){if(!cancelled)controller.enqueue(encoder.encode(JSON.stringify({type:'error',message:error instanceof Error?error.message:'Credit update unavailable.'})+'\n'));}
          if(!cancelled)controller.close();
        }
      }
    });
    return new Response(stream,{headers:{...cors,'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-cache'}});
  }catch(error){
    return reply({error:error instanceof Error?error.message:'The request failed.'},error instanceof AssistantRequestError||error instanceof AiCreditError?error.status:500);
  }
});
