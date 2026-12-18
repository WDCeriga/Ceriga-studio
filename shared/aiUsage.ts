/** Server-only provider metering. Never records prompts, images, headers or API keys. */
export type AiUsageRecord = {
  request_id:string; invocation_id:string; user_id:string; action:string; provider:'openai'|'openrouter';
  provider_request_id:string|null; model:string; status:'succeeded'|'failed'|'incomplete'|'cancelled'|'unknown';
  input_tokens:number|null; cached_input_tokens:number|null; output_tokens:number|null; image_count:number|null;
  cost_usd:number|null; cost_basis:'unpriced'|'token_estimate'|'rejected_request'|'provider_reported'; pricing_rates:{input:number;cachedInput:number;output:number;unit:string}|null; http_status:number|null; duration_ms:number; started_at:string;
};
type Rate={input:number;cachedInput:number;output:number;kind?:'text'|'image-conservative';long?:{input:number;cachedInput:number;output:number};threshold?:number};
export type AiRateCard=Record<string,Rate>;
/** Standard public rates checked 2026-12-18: https://developers.openai.com/api/docs/pricing
 * Image input uses the highest input modality rate, deliberately overestimating text/cached input. */
export const VERIFIED_AI_RATES:AiRateCard={
 'gpt-6.2-astra':{input:8,cachedInput:0.4,output:40,threshold:272000,long:{input:16,cachedInput:0.8,output:60}},
 'gpt-6.2-sol':{input:2,cachedInput:0.1,output:10,threshold:272000,long:{input:4,cachedInput:0.2,output:15}},
 'gpt-image-2.6-sunburst':{input:8,cachedInput:8,output:30,kind:'image-conservative'},
};
const whole=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
export function parseAiRateCard(raw:string|undefined):AiRateCard {
  if(!raw)return {};
  const parsed=JSON.parse(raw);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('AI rate card must be an object.');
  for(const value of Object.values(parsed)) {
    const r=value as Rate;
    if(!r||[r.input,r.cachedInput,r.output,...(r.long?[r.long.input,r.long.cachedInput,r.long.output]:[])].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||r.cachedInput>r.input||(r.kind&&!['text','image-conservative'].includes(r.kind))||(r.long&&(!Number.isSafeInteger(r.threshold)||Number(r.threshold)<1||r.long.cachedInput>r.long.input)))throw Error('Invalid AI token rates.');
  }
  return parsed;
}
export function aiUsageFields(payload:any,model:string,images:boolean,rates:AiRateCard) {
  const usage=payload?.usage;
  const input=whole(usage?.input_tokens??usage?.prompt_tokens),output=whole(usage?.output_tokens??usage?.completion_tokens);
  const cached=whole(usage?.input_tokens_details?.cached_tokens??usage?.prompt_tokens_details?.cached_tokens);
  const configured=rates[model];
  const rate=configured&&input!==null&&configured.long&&input>Number(configured.threshold)?configured.long:configured;
  const standard=payload?.service_tier===undefined||['default','standard'].includes(payload.service_tier);
  const imageRate=images&&configured?.kind==='image-conservative';
  const textRate=!images&&configured?.kind!=='image-conservative';
  const cost=standard&&rate&&input!==null&&output!==null
    ? imageRate?(input*rate.input+output*rate.output)/1_000_000
      : textRate&&cached!==null&&cached<=input?((input-cached)*rate.input+cached*rate.cachedInput+output*rate.output)/1_000_000:null
    :null;
  return {input_tokens:input,cached_input_tokens:cached,output_tokens:output,
    image_count:images&&Array.isArray(payload?.data)?payload.data.length:null,
    cost_usd:cost,pricing_rates:cost===null?null:{input:rate.input,cachedInput:rate.cachedInput,output:rate.output,unit:imageRate?'conservative_image_usd_per_million_tokens':'usd_per_million_tokens'},cost_basis:cost===null?'unpriced' as const:'token_estimate' as const};
}
/** Each provider attempt gets a separate row, including optional-parameter retries. flush() awaits all writes. */
export function createAiUsageMeter(context:{userId:string;action:string;invocationId?:string;requireKnownPricing?:boolean;provider?:'openai'|'openrouter'},
  write:(row:AiUsageRecord)=>Promise<void>,rates:AiRateCard={},upstream:typeof fetch=fetch) {
  let attempts=0;
  const invocationId=context.invocationId??crypto.randomUUID();const pending=new Set<Promise<void>>();
  const tracked=(task:Promise<void>)=>{pending.add(task);void task.finally(()=>pending.delete(task)).catch(()=>{});};
  const meteredFetch:typeof fetch=async(input,init)=>{
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    const router=context.provider==='openrouter';
    if(router?url!=='https://openrouter.ai/api/v1/chat/completions':!/^https:\/\/api\.openai\.com\/v1\/(responses|images\/(edits|generations))$/.test(url))throw Error('Unsupported metered AI endpoint.');
    const images=url.includes('/images/');let model='unknown';
    if(typeof init?.body==='string'){try{model=JSON.parse(init.body).model??model;}catch{/* Provider handles invalid bodies. */}}
    else if(init?.body instanceof FormData)model=String(init.body.get('model')??model);
    if(router&&!/^[a-z0-9][a-z0-9._/-]*:free$/i.test(model))throw Error('Only free support models are enabled.');
    if(!router&&context.requireKnownPricing&&!rates[model])throw Error('This AI model does not have a verified budget rate yet. Ask Ceriga to configure it before continuing.');
    const start=Date.now();const requestId=crypto.randomUUID();let written=false;
    const record=async(response:Response|null,payload:any,status:AiUsageRecord['status'])=>{
      if(written)return;written=true;
      try{await write({request_id:requestId,invocation_id:invocationId,user_id:context.userId,action:context.action,provider:router?'openrouter':'openai',
        provider_request_id:response?.headers.get('x-request-id')??null,model:String(payload?.model??model).slice(0,200),status,
        ...usageFields(response,payload,status),http_status:response?.status??null,
        duration_ms:Date.now()-start,started_at:new Date(start).toISOString()});}
      catch{console.error('[ai-usage] Persistence failed',JSON.stringify({requestId,invocationId,action:context.action}));}
    };
    const usageFields=(response:Response|null,payload:any,status:AiUsageRecord['status'])=>{
      const fields=aiUsageFields(payload,String(payload?.model??model),images,rates);
      // Validation/auth rejection before inference is distinct from lost or incomplete usage.
      const rejected=response&&[400,401,403,404,413,422].includes(response.status)&&status==='failed'&&payload?.error&&fields.input_tokens===null&&fields.output_tokens===null&&!payload?.data?.length;
      if(rejected)return {...fields,cost_usd:0,cost_basis:'rejected_request' as const,pricing_rates:null};
      if(router){const cost=payload?.usage?.cost;return {...fields,cost_usd:typeof cost==='number'&&Number.isFinite(cost)&&cost>=0?cost:null,cost_basis:typeof cost==='number'&&Number.isFinite(cost)&&cost>=0?'provider_reported' as const:'unpriced' as const,pricing_rates:null};}
      return fields;
    };
    let response:Response;
    attempts++;
    try{response=await upstream(input,init);}catch(error){await record(null,null,init?.signal?.aborted?'cancelled':'failed');throw error;}
    if(!response.headers.get('content-type')?.includes('text/event-stream')){
      const payload=await response.clone().json().catch(()=>null);
      await record(response,payload,!response.ok||payload?.error?'failed':payload?.status==='incomplete'?'incomplete':!payload?'unknown':'succeeded');
    }else{
      const copy=response.clone();
      const task=(async()=>{
        const reader=copy.body?.getReader();let payload:any=null,status:AiUsageRecord['status']='unknown',buffer='';
        const decoder=new TextDecoder();
        const abort=()=>{status='cancelled';void reader?.cancel().catch(()=>{});};
        init?.signal?.addEventListener('abort',abort,{once:true});
        try{
          if(init?.signal?.aborted)abort();
          while(reader){
            const {done,value}=await reader.read();if(done)break;
            buffer+=decoder.decode(value,{stream:true});buffer=buffer.replace(/\r\n/g,'\n');
            let end:number;
            while((end=buffer.indexOf('\n\n'))>=0){
              const block=buffer.slice(0,end);buffer=buffer.slice(end+2);
              const data=block.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
              if(!data||data==='[DONE]')continue;
              try{const event=JSON.parse(data);
                if(router){if(event.usage)payload={...event,model:event.model??model};if(event.choices?.some((choice:any)=>choice.finish_reason))status='succeeded';if(event.error)status='failed';}
                if(['response.completed','response.incomplete','response.failed'].includes(event.type)){
                  payload=event.response;status=event.type==='response.completed'?'succeeded':event.type==='response.incomplete'?'incomplete':'failed';
                  void reader.cancel().catch(()=>{});return;
                }else if(event.type==='error')status='failed';
              }catch{/* Ignore non-JSON stream events. */}
            }
            if(buffer.length>2_000_000){status='unknown';void reader.cancel().catch(()=>{});break;}
          }
        }catch{status=init?.signal?.aborted?'cancelled':'failed';}
        finally{init?.signal?.removeEventListener('abort',abort);await record(response,payload,status);}
      })();tracked(task);
    }
    return response;
  };
  return {fetch:meteredFetch,get attempts(){return attempts;},flush:async()=>{while(pending.size)await Promise.allSettled([...pending]);}};
}
