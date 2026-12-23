import {confirmAiRequest,closeAiRequest} from './aiCustomerRequests';
import {getSupabase,isSupabaseConfigured} from './supabaseClient';
import {testReviewPdf} from './testTechPackReview';
import {MAX_TECH_PACK_BYTES,answerKey,answersAwaitingReview,parseTechPackAnalysis,readyToSubmit,reviewAnswerLocally,type TechPackAnalysis,type TechPackDraft} from '../../../shared/techPackIntake';
import {findingAnswerKey} from '../../../shared/techPackSuggestions';

/**
 * Where the check runs:
 *  'ai-local'  the dev server has OPENAI_API_KEY (scripts/tech-pack-vite-plugin.ts). Results stay on this device.
 *  'ai-remote' Supabase is configured: the tech-pack-intake function checks with OpenAI and receives submissions.
 *  'test'      neither: PDF text is checked on this device with rules.
 */
export type TechPackCheckMode='ai-local'|'ai-remote'|'test';
let localAi:Promise<boolean>|null=null;
function localAiAvailable(){
  if(!import.meta.env.DEV||isSupabaseConfigured)return Promise.resolve(false);
  localAi??=fetch('/api/tech-pack/status').then(r=>r.ok?r.json():{ai:false}).then(body=>Boolean(body.ai)).catch(()=>false);
  return localAi;
}
export async function techPackCheckMode():Promise<TechPackCheckMode>{
  return await localAiAvailable()?'ai-local':isSupabaseConfigured?'ai-remote':'test';
}
async function base64(file:Blob){
  const bytes=new Uint8Array(await file.arrayBuffer());let out='';
  for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(out);
}
async function localAiRequest(action:'analyse'|'review',body:Record<string,unknown>){
  const response=await fetch('/api/tech-pack/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error??'The AI check could not be completed. Please retry.');
  return result;
}

export type StoredTechPack={draft:TechPackDraft;file:Blob;attachmentFiles?:Record<string,Blob>;printFiles?:Record<string,Blob>};
function database():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('ceriga-tech-pack-intake',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
    request.onerror=()=>reject(new Error('This browser could not save the draft.'));
    request.onsuccess=()=>resolve(request.result);
  });
}
export async function loadTechPackDraft(owner:string):Promise<StoredTechPack|undefined>{
  const db=await database();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('drafts','readonly');
    const request=transaction.objectStore('drafts').get(owner);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(new Error('The saved draft could not be opened.'));
    transaction.oncomplete=()=>db.close();
  });
}
export async function saveTechPackDraft(owner:string,value:StoredTechPack){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('drafts','readwrite');
    transaction.objectStore('drafts').put(value,owner);
    transaction.oncomplete=()=>{db.close();resolve();};
    transaction.onerror=()=>{db.close();reject(new Error('The browser could not save this draft. Keep this page open and try again.'));};
    transaction.onabort=transaction.onerror;
  });
}
export async function clearTechPackDraft(owner:string){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').delete(owner);
    tx.oncomplete=()=>{db.close();resolve();};
    tx.onerror=()=>{db.close();reject(new Error('The saved draft could not be cleared.'));};
  });
}
export async function validateTechPackPdf(file:File){
  if(!file.name.toLowerCase().endsWith('.pdf'))throw new Error('Upload your complete tech pack as a PDF.');
  if(!file.size||file.size>MAX_TECH_PACK_BYTES)throw new Error('Choose a PDF under 20 MB.');
  if(!new TextDecoder().decode(await file.slice(0,1024).arrayBuffer()).includes('%PDF-'))throw new Error('This file is not a readable PDF.');
}
async function invoke(input:Record<string,unknown>){
  const billing=await confirmAiRequest(input.action==='review'?'techpack_review':input.action==='submit'?'techpack_submit':'techpack_analysis');try{
  const {data,error}=await getSupabase().functions.invoke('tech-pack-intake',{body:{...input,requestId:crypto.randomUUID(),customerRequestId:billing.id}});
  if(error){
    const context=(error as {context?:Response}).context;
    const body=await context?.json().catch(()=>null);
    throw new Error(body?.error??'The tech-pack service could not be reached. Your draft is saved on this device.');
  }
  if(data.error)throw new Error(data.error);
  return data;
  }finally{await closeAiRequest(billing);}
}
export async function uploadTechPack(draft:TechPackDraft,file:Blob){
  const db=getSupabase();
  const {data:{user}}=await db.auth.getUser();
  if(!user)throw new Error('Sign in to upload and submit your tech pack.');
  const path=user.id+'/'+draft.id+'/techpack.pdf';
  const {data:existing,error:lookupError}=await db.from('tech_pack_requests').select('id').eq('id',draft.id).maybeSingle();
  if(lookupError)throw new Error('Tech-pack storage is not set up yet. Your draft is saved on this device.');
  if(existing)return;
  const {error:uploadError}=await db.storage.from('tech-packs').upload(path,file,{contentType:'application/pdf',upsert:false});
  if(uploadError&&!/already exists|duplicate/i.test(uploadError.message))throw new Error('The PDF could not be uploaded. Please try again.');
  const {error}=await db.from('tech_pack_requests').insert({id:draft.id,user_id:user.id,filename:draft.filename,storage_path:path,purpose:draft.purpose});
  if(error)throw new Error('The uploaded file could not be linked to your request. Please retry.');
}
export async function analyseUploadedTechPack(draft:TechPackDraft,file:Blob,options:{designSpec?:boolean}={}):Promise<{analysis:TechPackAnalysis;remote:boolean}>{
  const mode=await techPackCheckMode();
  const parseForFlow=(raw:unknown)=>{const analysis=parseTechPackAnalysis(raw);if(options.designSpec&&analysis.mode==='ai'&&analysis.styles.some(style=>!style.designFields))throw new Error('The structured design reader needs its server update. Your designs are safe; you can fill the fields manually.');return analysis};
  if(mode==='ai-local'){
    const result=await localAiRequest('analyse',{pdfBase64:await base64(file),filename:draft.filename,purpose:draft.purpose,designSpec:options.designSpec===true});
    return {analysis:parseForFlow(result.analysis),remote:false};
  }
  if(mode==='ai-remote'){
    try{
      await uploadTechPack(draft,file);
      const result=await invoke({id:draft.id,action:'analyse',designSpec:options.designSpec===true});
      return {analysis:parseForFlow(result.analysis),remote:true};
    }catch(error){
      // Until the function and its tables are deployed, keep the flow usable with the on-device check.
      if(!(error instanceof Error)||!/not (?:configured|set up)/i.test(error.message))throw error;
    }
  }
  const analysis=await testReviewPdf(file,{purpose:draft.purpose});return{analysis:options.designSpec?{...analysis,styles:analysis.styles.map(style=>({...style,designFields:{values:[],measurementArrows:[]}}))}:analysis,remote:false};
}
/**
 * Checks every answer that changed since its last check. Test mode uses the rule-based check on this device;
 * AI mode asks the tech-pack-intake function, which records the checked answers so submission can't skip this step.
 */
export async function reviewTechPackAnswers(draft:TechPackDraft):Promise<TechPackDraft['answers']>{
  const pending=answersAwaitingReview(draft);
  if(!pending.length)return draft.answers;
  if(draft.analysis?.mode==='test'){
    const answers={...draft.answers};
    for(const {style,finding,answer} of pending){
      const repeated=(answer.review?.followUpCount??(answer.review?.status==='needs_more'?1:0))>=1;
      const verdict=repeated?{status:'ok' as const,followUp:'',cerigaToConfirm:true}:reviewAnswerLocally(finding.id,answer);
      answers[findingAnswerKey(style.id,finding)]={...answer,review:{...verdict,followUpCount:repeated||verdict.status==='needs_more'?1:0,checkedText:answer.text,checkedChoice:answer.choice}};
    }
    return answers;
  }
  const result=draft.remote?await invoke({id:draft.id,action:'review',answers:draft.answers}):await localAiRequest('review',{analysis:draft.analysis,answers:draft.answers});
  if(!result.answers||typeof result.answers!=='object')throw new Error('Your answers could not be checked. Please retry.');
  return result.answers as TechPackDraft['answers'];
}
/** Kept prints go to the request's private folder next to the PDF. Returns the prints with their storage paths. */
async function uploadPrints(draft:TechPackDraft,files:Record<string,Blob>){
  const kept=(draft.prints??[]).filter(p=>p.kept);
  if(!kept.length)return [];
  const db=getSupabase();
  const {data:{user}}=await db.auth.getUser();
  if(!user)throw new Error('Sign in to send your prints.');
  const out=[];
  for(const print of kept){
    const blob=files[print.id];
    if(!blob)throw new Error(`${print.filename} is missing on this device. Remove it or add it again.`);
    const ext=print.mime==='image/jpeg'?'jpg':print.mime==='image/webp'?'webp':'png';
    const path=`${user.id}/${draft.id}/prints/${print.id}.${ext}`;
    const {error}=await db.storage.from('tech-packs').upload(path,blob,{contentType:print.mime,upsert:true});
    if(error)throw new Error(`${print.filename} could not be uploaded. Please try again.`);
    let svgPath:string|undefined;
    if(print.svgId&&files[print.svgId]){
      svgPath=`${user.id}/${draft.id}/prints/${print.id}.svg`;
      const {error:svgError}=await db.storage.from('tech-packs').upload(svgPath,files[print.svgId],{contentType:'image/svg+xml',upsert:true});
      if(svgError)throw new Error(`${print.filename} (vector) could not be uploaded. Please try again.`);
    }
    out.push({...print,path,svgPath});
  }
  return out;
}
export async function submitTechPack(draft:TechPackDraft,file:Blob,printFiles:Record<string,Blob>={}){
  if(!draft.analysis||!readyToSubmit(draft)||!draft.consent||!draft.contactName.trim()||!/^\S+@\S+\.\S+$/.test(draft.email))throw new Error('Review every requirement and confirm your contact details first.');
  // Test mode and local AI testing keep the submission on this device.
  if(draft.analysis.mode==='test'||!draft.remote)return new Date().toISOString();
  if(draft.attachments?.length)throw new Error('Supporting-file delivery is not connected yet. Your PDF, images and review remain saved on this device.');
  if(!isSupabaseConfigured)throw new Error('Submission to Ceriga is not connected yet. Your completed review is saved on this device.');
  await uploadTechPack(draft,file);
  const prints=await uploadPrints(draft,printFiles);
  const result=await invoke({...draft,prints,action:'submit'});
  if(typeof result.submittedAt!=='string')throw new Error('Submission could not be confirmed. Please retry.');
  return result.submittedAt as string;
}
export async function signedTechPackUrl(path:string){
  const {data,error}=await getSupabase().storage.from('tech-packs').createSignedUrl(path,300);
  if(error)throw new Error('The original PDF could not be opened.');
  return data.signedUrl;
}
