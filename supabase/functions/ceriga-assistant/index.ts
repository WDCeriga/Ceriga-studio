import {edgeAiUsage} from '../_shared/aiUsage.ts';
import {createClient} from 'npm:@supabase/supabase-js@2';
import {assistantModelConfig} from '../../../shared/assistant/models.ts';
import {AssistantRequestError,generateAssistantImage,generateGarmentRender,sanitiseTurn,streamAssistantStep} from '../../../shared/assistant/server.ts';

/**
 * Ceriga AI in production. Signed-in customers only; the browser never sees the OpenAI key.
 * Set with: supabase secrets set OPENAI_API_KEY=... (optional CERIGA_AI_MODEL, CERIGA_AI_REASONING, OPENAI_IMAGE_MODEL).
 * Body: { action: 'status' | 'step' | 'image' | 'render', ... }. 'render' = Real view (limited per account per day). 'step' streams NDJSON events.
 * The function holds no project data: the browser sends only the conversation and a summary of the open design.
 */
const config=assistantModelConfig(name=>Deno.env.get(name));
const RENDER_DAILY_LIMIT=Number(Deno.env.get('CERIGA_RENDER_DAILY_LIMIT')??'20')||20;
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
    if(body.action==='status')return reply({ai:Boolean(config),model:config?.chatModel??null});
    if(!config)return reply({error:'Ceriga AI is not set up yet.'},503);
    const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const action=body.action==='render'?'real_view':body.action==='image'?'artwork_image':'assistant_step';
    const meter=edgeAiUsage(db,identity.user.id,action);
    const meteredConfig={...config,fetchImpl:meter.fetch};
    if(body.action==='image')return reply(await generateAssistantImage(meteredConfig,body,AbortSignal.any([request.signal,AbortSignal.timeout(150000)])));
    if(body.action==='render'){
      // Real view photos are the most expensive call: cap them per account per day (the table is owner-only by RLS).
      const since=new Date(Date.now()-86400000).toISOString();
      const {count}=await session.from('garment_renders').select('id',{count:'exact',head:true}).gte('created_at',since);
      if((count??0)>=RENDER_DAILY_LIMIT)return reply({error:`You've made ${RENDER_DAILY_LIMIT} real views today. More are available tomorrow.`,limit:RENDER_DAILY_LIMIT},429);
      const result=await generateGarmentRender(meteredConfig,body,AbortSignal.any([request.signal,AbortSignal.timeout(170000)]));
      await session.from('garment_renders').insert({view:body.view==='back'?'back':'front'});
      return reply({...result,used:(count??0)+1,limit:RENDER_DAILY_LIMIT});
    }
    if(body.action!=='step')return reply({error:'Unknown action.'},400);
    const turn=sanitiseTurn(body,config.vision);
    const encoder=new TextEncoder();
    const disconnected=new AbortController();let cancelled=false;
    const stream=new ReadableStream({
      cancel(){cancelled=true;disconnected.abort();},
      async start(controller){
        try{
          await streamAssistantStep(meteredConfig,turn,event=>{if(!cancelled)controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));},
            AbortSignal.any([request.signal,disconnected.signal,AbortSignal.timeout(180000)]));
        }finally{
          await meter.flush();
          if(!cancelled)controller.close();
        }
      }
    });
    return new Response(stream,{headers:{...cors,'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-cache'}});
  }catch(error){
    return reply({error:error instanceof Error?error.message:'The request failed.'},error instanceof AssistantRequestError?error.status:500);
  }
});
