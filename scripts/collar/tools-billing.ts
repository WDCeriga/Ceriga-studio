import {createServer, type IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createAiUsageMeter, parseAiRateCard, VERIFIED_AI_RATES} from '../../shared/aiUsage';

type Env=Record<string,string|undefined>;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
/** Authenticate every upload, including isolation confirmation/deletion. Never accept a browser user id. */
export async function toolsOwner(req:IncomingMessage,env:Env,upstream:typeof fetch=fetch){
 const url=(env.SUPABASE_URL||env.VITE_SUPABASE_URL||'').replace(/\/+$/,'');
 const key=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY||'';
 const authorization=req.headers.authorization;
 if(!url||!key||!authorization?.startsWith('Bearer ')||authorization===`Bearer ${key}`)throw Error('Sign in to use photo tools.');
 const response=await upstream(`${url}/auth/v1/user`,{headers:{apikey:key,Authorization:authorization},signal:AbortSignal.timeout(10000)});
 const user=await response.json();
 if(!response.ok||!uuid.test(user.id||''))throw Error('Sign in again to use photo tools.');
 return String(user.id);
}
/** Each Python stage gets an unguessable loopback proxy. Python never receives provider/database credentials.
 * Reservations start lazily on the first uncached provider call; local tracing and cache hits are free.
 * All retries share the stage reservation. Unknown/cancelled costs retain the conservative budget bound.
 */
export async function toolsBilling(req:IncomingMessage,env:Env,action:'custom_part'|'photo_to_mockup',owner?:string,upstream:typeof fetch=fetch,view:'front'|'back'='front'){
 const userId=owner||await toolsOwner(req,env,upstream);
 const url=(env.SUPABASE_URL||env.VITE_SUPABASE_URL||'').replace(/\/+$/,'');
 const secret=env.SUPABASE_SERVICE_ROLE_KEY||'';
 const customerRequest=req.headers['x-ceriga-customer-request-id'];
 if(customerRequest!=null&&(typeof customerRequest!=='string'||!uuid.test(customerRequest)))throw Error('Invalid customer request.');
 const stage=action==='custom_part'?'custom_part':req.url?.startsWith('/api/garment-construction-regions')?'photo_regions:'+view:'photo_trace:'+view;
 const token=randomUUID();let closed=false,calls=0,reservation:any=null,meter:ReturnType<typeof createAiUsageMeter>|undefined;
 let starting:Promise<void>|undefined;const abort=new AbortController();
 const rpc=async(name:string,args:unknown)=>{
  if(!secret)throw Error('Photo tool spending protection is not configured. Please contact Ceriga.');
  const r=await upstream(`${url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:secret,Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
  const value=await r.json();if(!r.ok)throw Error(value.message||'AI spending protection is unavailable.');return value;
 };
 const finishReservation=async(success:boolean,terminal=true)=>{
  await meter?.flush();
  if(reservation)await rpc('finish_ai_credits',{p_reservation:reservation.id,p_success:success&&!!meter?.attempts,p_attempted:!!meter?.attempts});
  if(customerRequest)await rpc('complete_ai_customer_request',{p_user:userId,p_id:customerRequest,p_success:success,p_stage:terminal?stage:'custom_preview'});
 };
 const start=()=>starting??=(async()=>{
  const key=req.headers['x-ceriga-request-id'];
  const args={p_user:userId,p_request:typeof key==='string'&&uuid.test(key)?key:randomUUID(),p_action:action};
  reservation=customerRequest?await rpc('reserve_ai_credits_v2',{...args,p_customer_request:customerRequest,p_billing_only:false,p_stage:stage}):await rpc('reserve_ai_credits',args);
  if(reservation.duplicate){reservation=null;throw Error('This upload has already started or finished. No second charge was made.');}
  // Pricing is provisional. Fail closed if charging is enabled before a quotation UI is available.
  if(!customerRequest&&reservation.enforced&&reservation.credits>0){await finishReservation(false);throw Error('Review the credit cost before starting this upload.');}
  let rates=VERIFIED_AI_RATES;if(env.CERIGA_AI_RATE_CARD)rates=parseAiRateCard(env.CERIGA_AI_RATE_CARD);
  meter=createAiUsageMeter({userId,action,invocationId:reservation.id,requireKnownPricing:true},async row=>{
   const r=await upstream(`${url}/rest/v1/ai_usage_events?on_conflict=request_id`,{method:'POST',headers:{apikey:secret,Authorization:`Bearer ${secret}`,'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(row),signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error('Usage could not be saved.');
  },rates,upstream);
 })();
 const active=new Set<Promise<void>>();
 const server=createServer(async(incoming,outgoing)=>{
  let complete!:()=>void;const completed=new Promise<void>(resolve=>{complete=resolve;});active.add(completed);
  try{
   if(closed||incoming.method!=='POST'||!incoming.url?.startsWith(`/${token}/v1/`))throw Error('Invalid AI tool session.');
   const path=incoming.url.slice(token.length+1);
   if(!['/v1/responses','/v1/images/edits'].includes(path))throw Error('Unsupported photo tool request.');
   const chunks:Buffer[]=[];let size=0;for await(const chunk of incoming){size+=chunk.length;if(size>18*1024*1024)throw Error('AI input is too large.');chunks.push(Buffer.from(chunk));}
   const contentType=incoming.headers['content-type']||'';const bytes=Buffer.concat(chunks);
   let body:string|FormData;
   if(path==='/v1/responses'){
    const payload=JSON.parse(bytes.toString('utf8'));payload.service_tier='default';
    let images=0;const text=JSON.stringify(payload,(name,value)=>{
     if(name==='image_url'&&typeof value==='string'){images++;if(!value.startsWith('data:image/'))throw Error('Use an uploaded reference image.');return '[uploaded image]';}return value;
    });
    if(images>4||Buffer.byteLength(text)>64000)throw Error('This AI stage has too much reference information. Use a tighter crop or shorter instructions.');
    if(payload.tools?.length)throw Error('External AI tools are not enabled for photo processing.');
    payload.max_output_tokens=Math.min(Number(payload.max_output_tokens)||32768,32768);
    body=JSON.stringify(payload);
   }else{
    body=await new Response(bytes,{headers:{'Content-Type':contentType}}).formData();
    body.set('n','1');body.set('size','1024x1024');
   }
   if(!env.OPENAI_API_KEY)throw Error('The photo tool provider is not configured.');
   await start();if(closed)throw Error('This upload was cancelled.');
   if(++calls>8)throw Error('This upload reached its AI safety limit. Try a clearer crop.');
   const result=await meter!.fetch(`https://api.openai.com${path}`,{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,...(typeof body==='string'?{'Content-Type':'application/json'}:{})},body,signal:abort.signal});
   if(!result.ok){await result.body?.cancel();outgoing.statusCode=result.status;outgoing.setHeader('Content-Type','application/json');outgoing.end(JSON.stringify({error:{message:'The AI provider could not complete this step. Please retry.'}}));return;}
   outgoing.statusCode=result.status;outgoing.setHeader('Content-Type',result.headers.get('content-type')||'application/json');
   if(result.body)for await(const chunk of result.body as any){if(outgoing.destroyed)break;outgoing.write(chunk);}
   outgoing.end();
  }catch(error){if(!outgoing.headersSent){outgoing.statusCode=429;outgoing.setHeader('Content-Type','application/json');}outgoing.end(JSON.stringify({error:{message:error instanceof Error?error.message:'Photo tools failed.'}}));}
  finally{complete();active.delete(completed);}
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const address=server.address();if(!address||typeof address==='string')throw Error('Could not start protected photo tools.');
 const childEnv={...env,OPENAI_API_KEY:'ceriga-protected-tool',CERIGA_OPENAI_PROXY:`http://127.0.0.1:${address.port}/${token}`};
 for(const name of Object.keys(childEnv))if(/SERVICE_ROLE|SECRET|API_KEY|ACCESS_TOKEN/i.test(name)&&name!=='OPENAI_API_KEY')delete childEnv[name];
 let finishing:Promise<void>|undefined;
 const expiry=setTimeout(()=>{void finish(false).catch(()=>console.error('[tools] Expired credit hold could not be released.'));},13*60_000);expiry.unref();
 function finish(success:boolean,terminal=true){return finishing??=(async()=>{
  closed=true;clearTimeout(expiry);abort.abort();server.close();server.closeAllConnections();
  try{await starting;}catch{/* A reservation may have been held before a later guard failed. */}
  await Promise.allSettled([...active]);
  await finishReservation(success,terminal);
 })();}

 return {userId,env:childEnv,finish,cancel:async()=>{if(customerRequest)await rpc('complete_ai_customer_request',{p_user:userId,p_id:customerRequest,p_success:false,p_stage:'cancel'});}};
}
