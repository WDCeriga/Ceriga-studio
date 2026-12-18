/** Server-only provider metering. Never records prompts, images, headers or API keys. */
export type AiUsageRecord = {
  request_id:string; invocation_id:string; user_id:string; action:string; provider:'openai';
  provider_request_id:string|null; model:string; status:'succeeded'|'failed'|'incomplete'|'cancelled'|'unknown';
  input_tokens:number|null; cached_input_tokens:number|null; output_tokens:number|null; image_count:number|null;
  cost_usd:number|null; cost_basis:'unpriced'|'token_estimate'; pricing_rates:{input:number;cachedInput:number;output:number;unit:string}|null; http_status:number|null; duration_ms:number; started_at:string;
};
type Rate={input:number;cachedInput:number;output:number};
export type AiRateCard=Record<string,Rate>;
const whole=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
export function parseAiRateCard(raw:string|undefined):AiRateCard {
  if(!raw)return {};
  const parsed=JSON.parse(raw);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('AI rate card must be an object.');
  for(const value of Object.values(parsed)) {
    const r=value as Rate;
    if(!r||[r.input,r.cachedInput,r.output].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||r.cachedInput>r.input)throw Error('Invalid AI token rates.');
  }
  return parsed;
}
export function aiUsageFields(payload:any,model:string,images:boolean,rates:AiRateCard) {
  const usage=payload?.usage;
  const input=whole(usage?.input_tokens??usage?.prompt_tokens),output=whole(usage?.output_tokens??usage?.completion_tokens);
  const cached=whole(usage?.input_tokens_details?.cached_tokens??usage?.prompt_tokens_details?.cached_tokens);
  const rate=rates[model];
  // Image billing has modality-specific rates. Never price it using text-token rates.
  const cost=!images&&rate&&input!==null&&output!==null&&cached!==null&&cached<=input
    ? ((input-cached)*rate.input+cached*rate.cachedInput+output*rate.output)/1_000_000 : null;
  return {input_tokens:input,cached_input_tokens:cached,output_tokens:output,
    image_count:images&&Array.isArray(payload?.data)?payload.data.length:null,
    cost_usd:cost,pricing_rates:cost===null?null:{input:rate.input,cachedInput:rate.cachedInput,output:rate.output,unit:'usd_per_million_tokens'},cost_basis:cost===null?'unpriced' as const:'token_estimate' as const};
}
/** Each provider attempt gets a separate row, including optional-parameter retries. flush() awaits all writes. */
export function createAiUsageMeter(context:{userId:string;action:string;invocationId?:string},
  write:(row:AiUsageRecord)=>Promise<void>,rates:AiRateCard={},upstream:typeof fetch=fetch) {
  const invocationId=context.invocationId??crypto.randomUUID();const pending=new Set<Promise<void>>();
  const tracked=(task:Promise<void>)=>{pending.add(task);void task.finally(()=>pending.delete(task)).catch(()=>{});};
  const meteredFetch:typeof fetch=async(input,init)=>{
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    if(!/^https:\/\/api\.openai\.com\/v1\/(responses|images\/(edits|generations))$/.test(url))throw Error('Unsupported metered AI endpoint.');
    const images=url.includes('/images/');let model='unknown';
    if(typeof init?.body==='string'){try{model=JSON.parse(init.body).model??model;}catch{/* Provider handles invalid bodies. */}}
    else if(init?.body instanceof FormData)model=String(init.body.get('model')??model);
    const start=Date.now();const requestId=crypto.randomUUID();let written=false;
    const record=async(response:Response|null,payload:any,status:AiUsageRecord['status'])=>{
      if(written)return;written=true;
      try{await write({request_id:requestId,invocation_id:invocationId,user_id:context.userId,action:context.action,provider:'openai',
        provider_request_id:response?.headers.get('x-request-id')??null,model:String(payload?.model??model).slice(0,200),status,
        ...aiUsageFields(payload,String(payload?.model??model),images,rates),http_status:response?.status??null,
        duration_ms:Date.now()-start,started_at:new Date(start).toISOString()});}
      catch{console.error('[ai-usage] Persistence failed',JSON.stringify({requestId,invocationId,action:context.action}));}
    };
    let response:Response;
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
                if(['response.completed','response.incomplete','response.failed'].includes(event.type)){
                  payload=event.response;status=event.type==='response.completed'?'succeeded':event.type==='response.incomplete'?'incomplete':'failed';
                  void reader.cancel().catch(()=>{});return;
                }else if(event.type==='error')status='failed';
              }catch{/* Ignore non-JSON stream events. */}
            }
            if(buffer.length>2_000_000){status='unknown';void reader.cancel().catch(()=>{});break;}
          }
        }catch{if(status!=='cancelled')status='failed';}
        finally{init?.signal?.removeEventListener('abort',abort);await record(response,payload,status);}
      })();tracked(task);
    }
    return response;
  };
  return {fetch:meteredFetch,flush:async()=>{while(pending.size)await Promise.allSettled([...pending]);}};
}
