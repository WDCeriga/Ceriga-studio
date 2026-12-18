import {reserveAiAction,completeCustomerRequest,AiCreditError} from '../_shared/aiCredits.ts';
import {edgeAiUsage} from '../_shared/aiUsage.ts';
import {createClient} from 'npm:@supabase/supabase-js@2';
import {getTechPackProvider} from '../../../shared/techPackProvider.ts';
import {parseTechPackAnalysis,readyToSubmit,type TechPackAnalysis,type TechPackDraft} from '../../../shared/techPackIntake.ts';
import {reviewAnswersOnServer} from '../../../shared/techPackServer.ts';
// Set with: supabase secrets set OPENAI_API_KEY=... (never in the browser app). OPENAI_MODEL is optional.
const openai={apiKey:Deno.env.get('OPENAI_API_KEY')??'',model:Deno.env.get('OPENAI_MODEL')||undefined};


const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});

/**
 * A submitted tech pack becomes an order on the admin side, created as the customer (create_customer_order checks
 * the signed-in user). The PDF and prints stay in the private tech-packs bucket; superadmins can read them.
 */
async function createIntakeOrder(session:ReturnType<typeof createClient>,db:ReturnType<typeof createClient>,row:Record<string,any>,analysis:TechPackAnalysis){
  try{
    const style=analysis.styles[0];
    const garmentNames:Record<string,string>={tshirt:'T-shirt',hoodie:'Hoodie',trousers:'Joggers',tanktop:'Tank top',other:'Garment'};
    const name=String(style?.name||row.filename||'Tech pack').replace(/\.pdf$/i,'').slice(0,300)||'Tech pack';
    const {data,error}=await session.rpc('create_customer_order',{p_input:{
      kind:'production',product_name:name,garment_type:garmentNames[style?.garment??'other']??'Garment',
      contact_name:String(row.contact_name??'').slice(0,200),contact_email:String(row.email??'').slice(0,254),
      quote_request:{notes:String(row.notes??'').slice(0,12000)||undefined,quantity:row.purpose==='sample'?'Sample':undefined},
      specifications:{schemaVersion:3,source:'tech-pack',techPackRequestId:row.id,purpose:row.purpose,techPackPath:row.storage_path,
        techPackFilename:row.filename,prints:row.prints??[],answers:row.answers??{},analysis},
    }});
    if(error||!data)throw error??new Error('No order returned');
    const orderId=(data as {id:string}).id;
    await db.from('tech_pack_requests').update({order_id:orderId}).eq('id',row.id);
    return orderId;
  }catch(error){
    console.error('[tech-pack-intake] order not created',error);
    return null;
  }
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'Use POST.'},405);
  let credits:Awaited<ReturnType<typeof reserveAiAction>>|null=null;let meter:ReturnType<typeof edgeAiUsage>|null=null;let successful=false;let finishFree:(()=>Promise<void>)|undefined;
  const respond=(value:unknown,status=200)=>{successful=status<400;return reply(value,status);};
  try{
    const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
    const authorization=request.headers.get('Authorization')??'';
    const session=createClient(url,anon,{global:{headers:{Authorization:authorization}}});
    const {data:identity,error:authError}=await session.auth.getUser();
    if(authError||!identity.user)return respond({error:'Please sign in to continue.'},401);
    const input=await request.json();
    if(!/^[a-f0-9-]{36}$/i.test(input.id??''))return respond({error:'Invalid request.'},400);
    const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const action=input.action==='review'?'techpack_review':input.action==='submit'?'techpack_submit':'techpack_analysis';
    finishFree=()=>completeCustomerRequest(db,identity.user.id,input.customerRequestId,successful,action);
    const meteredFetch:typeof fetch=async(...args)=>{
      if(!credits){credits=await reserveAiAction(db,identity.user.id,action,input.requestId,input.maxCredits,input.customerRequestId,action);meter=edgeAiUsage(db,identity.user.id,action,credits.id,credits.budgeted);}
      return meter!.fetch(...args);
    };
    const meteredOpenai={...openai,fetchImpl:meteredFetch};
    const {data:row,error}=await db.from('tech_pack_requests').select('*').eq('id',input.id).eq('user_id',identity.user.id).single();
    if(error||!row)return respond({error:'Tech pack not found.'},404);
    if(input.action==='review'){
      if(row.status!=='review'||!row.analysis)return respond({error:'Analyse your PDF first.'},400);
      const answers=await reviewAnswersOnServer(getTechPackProvider(meteredOpenai),parseTechPackAnalysis(row.analysis),input.answers,row.answers_checked??{});
      const {error:saveError}=await db.from('tech_pack_requests').update({answers,answers_checked:answers}).eq('id',row.id).eq('status','review');
      if(saveError)return respond({error:'Your answers could not be saved. Please retry.'},409);
      return respond({answers});
    }
    if(input.action==='submit'){
      if(row.status==='submitted'){
        // A retry after a failed order step finishes the order without resubmitting.
        const orderId=row.order_id??await createIntakeOrder(session,db,row,parseTechPackAnalysis(row.analysis));
        return respond({submittedAt:row.submitted_at,id:row.id,orderId});
      }
      if(!row.analysis||row.analysis.mode==='test')return respond({error:'Analyse and review your PDF first.'},400);
      const analysis=parseTechPackAnalysis(row.analysis);
      // Revalidate choices against server-owned suggestions. Only changed typed answers use AI.
      const answers=await reviewAnswersOnServer(getTechPackProvider(meteredOpenai),analysis,input.answers??{},row.answers_checked??{});
      if(!readyToSubmit({analysis,answers,purpose:input.purpose==='sample'?'sample':'quote'}))return respond({error:'Check your answers before submitting.'},400);
      if(input.consent!==true||typeof input.contactName!=='string'||!input.contactName.trim()||
        typeof input.email!=='string'||!/^\S+@\S+\.\S+$/.test(input.email))return respond({error:'Add your contact details and confirm the review.'},400);
      // Prints were uploaded by the customer into this request's own folder; keep only well-formed entries there.
      const folder=`${row.user_id}/${row.id}/prints/`;
      const prints=(Array.isArray(input.prints)?input.prints:[]).slice(0,40).filter((p:Record<string,unknown>)=>p&&typeof p.path==='string'&&p.path.startsWith(folder)&&!p.path.includes('..')&&/\.(png|jpg|webp)$/.test(p.path))
        .map((p:Record<string,unknown>)=>({path:p.path,svgPath:typeof p.svgPath==='string'&&p.svgPath.startsWith(folder)&&!p.svgPath.includes('..')&&p.svgPath.endsWith('.svg')?p.svgPath:null,widthCm:Number(p.widthCm)||null,dpi:Number(p.dpi)||null,filename:String(p.filename??'').slice(0,200),mime:String(p.mime??''),width:Number(p.width)||0,height:Number(p.height)||0,page:Number(p.page)||null,source:['pdf','vector','area','page','upload'].includes(String(p.source))?p.source:'upload'}));
      const submittedAt=new Date().toISOString();
      const {data:updated,error:saveError}=await db.from('tech_pack_requests').update({
        answers,contact_name:input.contactName.slice(0,200),email:input.email.slice(0,254),
        notes:typeof input.notes==='string'?input.notes.slice(0,12000):'',purpose:input.purpose==='sample'?'sample':'quote',
        status:'submitted',submitted_at:submittedAt,prints,
      }).eq('id',row.id).eq('status','review').select('id,submitted_at').maybeSingle();
      if(saveError||!updated)return respond({error:'This request changed. Refresh before submitting.'},409);
      const orderId=await createIntakeOrder(session,db,{...row,answers,purpose:input.purpose==='sample'?'sample':'quote',contact_name:input.contactName,email:input.email,notes:input.notes,prints},analysis);
      return respond({id:updated.id,submittedAt:updated.submitted_at,orderId});
    }
    if(input.action!=='analyse')return respond({error:'Unknown action.'},400);
    if(row.analysis&&(input.designSpec!==true||row.analysis.styles?.every((style:{designFields?:unknown})=>style.designFields)))return respond({analysis:row.analysis});
    if(row.status==='submitted')return respond({error:'This request is already submitted.'},409);
    const provider=getTechPackProvider(meteredOpenai);
    if(!provider)return respond({error:'PDF analysis is not configured yet. Your uploaded draft is saved.'},503);
    const stale=row.status==='analysing'&&Date.now()-Date.parse(row.analysis_started_at??row.created_at)>5*60*1000;
    if(row.status==='analysing'&&!stale)return respond({error:'This PDF is already being analysed. Try again shortly.'},409);
    const startedAt=new Date().toISOString();
    let claim=db.from('tech_pack_requests').update({status:'analysing',analysis_started_at:startedAt}).eq('id',row.id).eq('status',row.status);
    if(row.analysis_started_at)claim=claim.eq('analysis_started_at',row.analysis_started_at);
    const {data:locked}=await claim.select('id').maybeSingle();
    if(!locked)return respond({error:'Analysis is already running.'},409);
    try{
      const {data:file,error:fileError}=await db.storage.from('tech-packs').download(row.storage_path);
      if(fileError||!file)throw new Error('The uploaded PDF could not be opened.');
      const analysis=parseTechPackAnalysis(await provider.analyse({pdf:new Uint8Array(await file.arrayBuffer()),filename:row.filename,purpose:row.purpose,designSpec:input.designSpec===true,signal:AbortSignal.timeout(140000)}));
      analysis.mode='ai';
      const {error:saveError}=await db.from('tech_pack_requests').update({analysis,status:'review'}).eq('id',row.id).eq('status','analysing').eq('analysis_started_at',startedAt);
      if(saveError)throw new Error('The analysis could not be saved. Please retry.');
      return respond({analysis});
    }catch(error){
      await db.from('tech_pack_requests').update({status:'draft'}).eq('id',row.id).eq('status','analysing').eq('analysis_started_at',startedAt);
      throw error;
    }
  }catch(error){
    return respond({error:error instanceof Error?error.message:'The request could not be completed.'},error instanceof AiCreditError?error.status:400);
  }finally{
    if(credits){
      await meter?.flush();
      try{await credits.finish(successful,(meter?.attempts??0)>0);}catch{return reply({error:'The credit update could not be confirmed. Any unfinished hold will expire automatically.'},503);}
    }else if(finishFree){try{await finishFree();}catch{return reply({error:'The request credit update could not be confirmed.'},503);}}
  }
});
