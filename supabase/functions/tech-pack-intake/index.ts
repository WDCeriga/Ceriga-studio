import {createClient} from 'npm:@supabase/supabase-js@2';
import {getTechPackProvider} from '../../../shared/techPackProvider.ts';
import {parseTechPackAnalysis,readyToSubmit,reviewAnswerLocally,answerKey,type AnswerReviewItem,type TechPackDraft} from '../../../shared/techPackIntake.ts';

/** Reviews are produced here, never trusted from the browser. An answer keeps its verdict only while its text and choice are unchanged. */
async function reviewOnServer(analysis:ReturnType<typeof parseTechPackAnalysis>,submitted:TechPackDraft['answers'],checked:TechPackDraft['answers']){
  const answers:TechPackDraft['answers']={};
  const pending:{styleId:string;id:AnswerReviewItem['id']}[]=[];
  for(const style of analysis.styles)for(const finding of style.findings){
    const key=answerKey(style.id,finding.id),raw=submitted?.[key];
    if(!raw||typeof raw.text!=='string'||!['provided','please_advise','not_applicable'].includes(raw.choice))continue;
    const answer={choice:raw.choice,text:raw.text.slice(0,12000),confirmed:raw.confirmed===true};
    const prior=checked?.[key]?.review;
    if(prior&&prior.checkedText===answer.text&&prior.checkedChoice===answer.choice)answers[key]={...answer,review:prior};
    else{answers[key]=answer;if(answer.confirmed&&answer.text.trim())pending.push({styleId:style.id,id:finding.id});}
  }
  if(!pending.length)return answers;
  const provider=getTechPackProvider();
  const ai=provider?.reviewAnswers?await provider.reviewAnswers({analysis,answers:Object.fromEntries(pending.map(p=>[answerKey(p.styleId,p.id),answers[answerKey(p.styleId,p.id)]])),signal:AbortSignal.timeout(90000)}):null;
  for(const p of pending){
    const key=answerKey(p.styleId,p.id),answer=answers[key];
    const verdict=ai?.find(item=>item.styleId===p.styleId&&item.id===p.id)??(ai?null:reviewAnswerLocally(p.id,answer));
    if(!verdict||!['ok','needs_more'].includes(verdict.status))throw new Error('Your answers could not be checked. Please retry.');
    answers[key]={...answer,review:{status:verdict.status,followUp:String(verdict.followUp??'').slice(0,600),checkedText:answer.text,checkedChoice:answer.choice}};
  }
  return answers;
}
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});
Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'Use POST.'},405);
  try{
    const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
    const authorization=request.headers.get('Authorization')??'';
    const session=createClient(url,anon,{global:{headers:{Authorization:authorization}}});
    const {data:identity,error:authError}=await session.auth.getUser();
    if(authError||!identity.user)return reply({error:'Please sign in to continue.'},401);
    const input=await request.json();
    if(!/^[a-f0-9-]{36}$/i.test(input.id??''))return reply({error:'Invalid request.'},400);
    const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const {data:row,error}=await db.from('tech_pack_requests').select('*').eq('id',input.id).eq('user_id',identity.user.id).single();
    if(error||!row)return reply({error:'Tech pack not found.'},404);
    if(input.action==='review'){
      if(row.status!=='review'||!row.analysis)return reply({error:'Analyse your PDF first.'},400);
      const answers=await reviewOnServer(parseTechPackAnalysis(row.analysis),input.answers,row.answers_checked??{});
      const {error:saveError}=await db.from('tech_pack_requests').update({answers,answers_checked:answers}).eq('id',row.id).eq('status','review');
      if(saveError)return reply({error:'Your answers could not be saved. Please retry.'},409);
      return reply({answers});
    }
    if(input.action==='submit'){
      if(row.status==='submitted')return reply({submittedAt:row.submitted_at,id:row.id});
      if(!row.analysis||row.analysis.mode==='test')return reply({error:'Analyse and review your PDF first.'},400);
      const answers=row.answers_checked as TechPackDraft['answers']|null;
      const analysis=parseTechPackAnalysis(row.analysis);
      if(!answers||JSON.stringify(answers)!==JSON.stringify(input.answers)||!readyToSubmit({analysis,answers}))return reply({error:'Check your answers before submitting.'},400);
      if(input.consent!==true||typeof input.contactName!=='string'||!input.contactName.trim()||
        typeof input.email!=='string'||!/^\S+@\S+\.\S+$/.test(input.email))return reply({error:'Add your contact details and confirm the review.'},400);
      const submittedAt=new Date().toISOString();
      const {data:updated,error:saveError}=await db.from('tech_pack_requests').update({
        answers,contact_name:input.contactName.slice(0,200),email:input.email.slice(0,254),
        notes:typeof input.notes==='string'?input.notes.slice(0,12000):'',purpose:input.purpose==='sample'?'sample':'quote',
        status:'submitted',submitted_at:submittedAt,
      }).eq('id',row.id).eq('status','review').select('id,submitted_at').maybeSingle();
      if(saveError||!updated)return reply({error:'This request changed. Refresh before submitting.'},409);
      return reply({id:updated.id,submittedAt:updated.submitted_at});
    }
    if(input.action!=='analyse')return reply({error:'Unknown action.'},400);
    if(row.analysis)return reply({analysis:row.analysis});
    if(row.status==='submitted')return reply({error:'This request is already submitted.'},409);
    const provider=getTechPackProvider();
    if(!provider)return reply({error:'PDF analysis is not configured yet. Your uploaded draft is saved.'},503);
    const stale=row.status==='analysing'&&Date.now()-Date.parse(row.analysis_started_at??row.created_at)>5*60*1000;
    if(row.status==='analysing'&&!stale)return reply({error:'This PDF is already being analysed. Try again shortly.'},409);
    const startedAt=new Date().toISOString();
    let claim=db.from('tech_pack_requests').update({status:'analysing',analysis_started_at:startedAt}).eq('id',row.id).eq('status',row.status);
    if(row.analysis_started_at)claim=claim.eq('analysis_started_at',row.analysis_started_at);
    const {data:locked}=await claim.select('id').maybeSingle();
    if(!locked)return reply({error:'Analysis is already running.'},409);
    try{
      const {data:file,error:fileError}=await db.storage.from('tech-packs').download(row.storage_path);
      if(fileError||!file)throw new Error('The uploaded PDF could not be opened.');
      const analysis=parseTechPackAnalysis(await provider.analyse({pdf:new Uint8Array(await file.arrayBuffer()),filename:row.filename,signal:AbortSignal.timeout(110000)}));
      analysis.mode='ai';
      const {error:saveError}=await db.from('tech_pack_requests').update({analysis,status:'review'}).eq('id',row.id).eq('status','analysing').eq('analysis_started_at',startedAt);
      if(saveError)throw new Error('The analysis could not be saved. Please retry.');
      return reply({analysis});
    }catch(error){
      await db.from('tech_pack_requests').update({status:'draft'}).eq('id',row.id).eq('status','analysing').eq('analysis_started_at',startedAt);
      throw error;
    }
  }catch(error){
    return reply({error:error instanceof Error?error.message:'The request could not be completed.'},400);
  }
});
