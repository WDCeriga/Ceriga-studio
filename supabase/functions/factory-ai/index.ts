import {createClient} from 'npm:@supabase/supabase-js@2';
import {edgeAiUsage} from '../_shared/aiUsage.ts';
import {assistantModelConfig} from '../../../shared/assistant/models.ts';
import {isCardLanguage,JOB_CARD_SCHEMA,jobCardPrompt,orderFacts,PHOTO_CHECK_SCHEMA,photoCheckPrompt,readJobCard,readPhotoCheck} from '../../../shared/factoryAi.ts';

/**
 * Ceriga AI for factories. Body: { action: 'card' | 'photos', orderId, factoryId, language, photoIds?, start }.
 * start=false only returns a saved answer and never costs anything. The database decides who may ask (factory_ai_begin),
 * keeps one answer per order, language and version, and limits each factory per day. Customers' names, addresses and links are not sent.
 */
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Cache-Control':'private, no-store'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
class Refused extends Error{constructor(message:string,public status=400){super(message);}}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'Use POST.'},405);
  let undo:(()=>Promise<unknown>)|null=null;
  try{
    const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
    const orderId=String(body?.orderId??''),factoryId=String(body?.factoryId??''),action=body?.action,language=body?.language;
    if(!uuid.test(orderId)||!uuid.test(factoryId)||(action!=='card'&&action!=='photos')||!isCardLanguage(language))throw new Refused('Invalid request.');
    const url=Deno.env.get('SUPABASE_URL')!;
    const actor=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:request.headers.get('Authorization')??'','x-ceriga-factory':factoryId}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:identity,error:authError}=await actor.auth.getUser();
    if(authError||!identity.user)throw new Refused('Sign in required.',401);
    const detail=await actor.rpc('factory_order_history_detail',{p_order:orderId});
    if(detail.error||!detail.data)throw new Refused('This order cannot be read yet.',403);
    // The card shows these pictures above the steps, so the steps can point to them.
    const files=action==='card'?await actor.rpc('factory_order_detail_assets',{p_order:orderId}):{data:null};
    const artwork=((files.data??[]) as {role?:string;type?:string}[]).filter(file=>file.role==='artwork'&&/^image\/(png|jpeg|webp)$/.test(file.type??'')).length;
    const facts=orderFacts({...(artwork?{artworkPicturesOnThisCard:Math.min(artwork,6)}:{}),product:detail.data.order?.title,run:detail.data.order?.run_type,units:detail.data.order?.units,specification:detail.data.specification});
    const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});

    type Picture={bucket:string;path:string};
    let photos:Picture[]=[],key=language+':'+(await digest(JSON.stringify(facts??null))).slice(0,40);
    if(action==='photos'){
      const ids=[...new Set(Array.isArray(body?.photoIds)?body!.photoIds.map(String):[])].filter(id=>uuid.test(id)).slice(0,4).sort();
      const listed=await actor.rpc('order_progress_photo_list',{p_order:orderId});
      if(listed.error)throw new Refused('Photo access denied.',403);
      photos=ids.flatMap(id=>(listed.data as (Picture&{id:string})[]).filter(photo=>photo.id===id));
      if(!photos.length)throw new Refused('Choose a photo first.');
      key=language+':'+(await digest(photos.map(photo=>photo.path).join('|')+key)).slice(0,40);
    }
    const booking=await actor.rpc('factory_ai_begin',{p_order:orderId,p_kind:action,p_key:key,p_start:body?.start!==false});
    if(booking.error)throw new Refused(booking.error.message,booking.error.code==='42501'?403:429);
    if(!booking.data?.id)return reply({result:booking.data?.result??null,at:booking.data?.at??null});
    // A booking that never reached the AI does not count towards the day.
    undo=()=>db.from('factory_ai_notes').delete().eq('id',booking.data.id);
    const config=assistantModelConfig(name=>Deno.env.get(name));
    if(!config)throw new Refused('Ceriga AI is not set up yet.',503);
    if(!facts)throw new Refused('This order has no details to work from yet.');

    const content:Record<string,unknown>[]=[{type:'input_text',text:'The order, as data:\n'+JSON.stringify(facts).slice(0,60000)}];
    let artworkOnly=false;
    if(action==='photos'){
      const picture=async({bucket,path}:Picture)=>{
        const files=db.storage.from(bucket);
        let file=await files.download(path,{transform:{width:1024,height:1024,resize:'contain'}});
        if(file.error||!file.data)file=await files.download(path);
        if(file.error||!file.data||file.data.size>8e6||!/^image\/(png|jpeg|webp)$/.test(file.data.type))return null;
        const bytes=new Uint8Array(await file.data.arrayBuffer());let binary='';
        for(let at=0;at<bytes.length;at+=32768)binary+=String.fromCharCode(...bytes.subarray(at,at+32768));
        return {type:'input_image',image_url:'data:'+file.data.type+';base64,'+btoa(binary),detail:'high'};
      };
      // Only documents this factory may open, checked by the database as the signed-in person.
      const allowed=await actor.rpc('factory_order_documents_list',{p_order:orderId});
      const ids=((allowed.data??[]) as {id:string}[]).map(item=>item.id);
      const documents=ids.length?await db.from('factory_order_documents').select('storage_path').in('id',ids).eq('order_id',orderId).eq('manufacturer_id',factoryId):{data:[]};
      const designs=((documents.data??[]) as {storage_path:string}[]).map(row=>row.storage_path).filter(path=>/\.(png|jpe?g|webp)$/i.test(path)).sort();
      // Older orders were saved without a picture of the garment. Their artwork can still be compared.
      const named=(name:RegExp)=>designs.filter(path=>name.test(path.split('/').pop()??'')).slice(0,2);
      let chosen=named(/mockup|garment-front|garment-back/i);if(!chosen.length){chosen=named(/artwork/i);artworkOnly=true;}
      const design=(await Promise.all(chosen.map(path=>picture({bucket:'order-uploads',path})))).filter(Boolean) as Record<string,unknown>[];
      if(!design.length)throw new Refused('This order has no design picture to compare with.');
      const taken=await Promise.all(photos.map(picture));
      if(taken.some(item=>!item))throw new Refused('A photo could not be opened. Try another one.');
      content.push({type:'input_text',text:artworkOnly?'The approved artwork:':'The approved design:'},...design,...taken.flatMap((item,index)=>[{type:'input_text',text:'Factory photo '+(index+1)+':'},item!]));
    }
    const meter=edgeAiUsage(db,identity.user.id,action==='card'?'factory_job_card':'factory_photo_check',booking.data.id);
    const release=undo;undo=null;
    let answer:Response;
    try{
      answer=await meter.fetch('https://api.openai.com/v1/responses',{method:'POST',signal:AbortSignal.timeout(110000),headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},
        body:JSON.stringify({model:Deno.env.get('CERIGA_FACTORY_AI_MODEL')?.trim()||config.chatModel,store:false,service_tier:'default',...(config.reasoning==='none'?{}:{reasoning:{effort:'low'}}),max_output_tokens:6000,
          instructions:action==='card'?jobCardPrompt(language):photoCheckPrompt(language,artworkOnly),
          text:{format:{type:'json_schema',name:action==='card'?'job_card':'photo_check',strict:true,schema:action==='card'?JOB_CARD_SCHEMA:PHOTO_CHECK_SCHEMA}},
          input:[{role:'user',content}]})});
    }catch{throw new Refused('Ceriga AI took too long. Try again.',504);}
    const output=await answer.json().catch(()=>null) as {status?:string;error?:{code?:string|null;type?:string}|null;output?:{type:string;content?:{type:string;text?:string}[]}[]}|null;
    await meter.flush();
    if(answer.status===401||answer.status===403){
      // The saved key was refused, so nothing was charged: free the booking. Only the reason and the key's shape are logged, never the key.
      undo=release;const key=config.apiKey;
      console.error('[factory-ai] key refused',answer.status,output?.error?.code??output?.error?.type??'no reason',JSON.stringify({startsRight:key.startsWith('sk-'),length:key.length,plain:/^[\w-]+$/.test(key)}));
      throw new Refused('Ceriga AI is not connected right now. Please tell Ceriga.',503);
    }
    if(!answer.ok||!output||output.status==='incomplete'){console.error('[factory-ai]',answer.status);throw new Refused('Ceriga AI could not finish this. Try again in a minute.',502);}
    const words=(output.output??[]).filter(item=>item.type==='message').flatMap(item=>item.content??[]).filter(part=>part.type==='output_text').map(part=>part.text??'').join('');
    let parsed:unknown;try{parsed=JSON.parse(words);}catch{throw new Refused('Ceriga AI could not finish this. Try again in a minute.',502);}
    const result=action==='card'?readJobCard(parsed):readPhotoCheck(parsed,photos.length);
    const saved=await db.from('factory_ai_notes').update({result}).eq('id',booking.data.id);
    if(saved.error)console.error('[factory-ai] not saved',saved.error.message);
    return reply({result,at:new Date().toISOString()});
  }catch(error){
    if(undo)await undo().then(()=>undefined,()=>undefined);
    if(!(error instanceof Refused))console.error('[factory-ai]',error);
    return reply({error:error instanceof Refused?error.message:'Ceriga AI could not finish this. Try again in a minute.'},error instanceof Refused?error.status:500);
  }
});
