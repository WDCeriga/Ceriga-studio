import {getSupabase,isSupabaseConfigured} from './supabaseClient';
import {testReviewPdf} from './testTechPackReview';
import {MAX_TECH_PACK_BYTES,answerKey,answersAwaitingReview,readyToSubmit,reviewAnswerLocally,type TechPackDraft} from '../../../shared/techPackIntake';

export type StoredTechPack={draft:TechPackDraft;file:Blob;attachmentFiles?:Record<string,Blob>};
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
  const {data,error}=await getSupabase().functions.invoke('tech-pack-intake',{body:input});
  if(error){
    const context=(error as {context?:Response}).context;
    const body=await context?.json().catch(()=>null);
    throw new Error(body?.error??'The tech-pack service could not be reached. Your draft is saved on this device.');
  }
  if(data.error)throw new Error(data.error);
  return data;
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
export async function analyseUploadedTechPack(_draft:TechPackDraft,file:Blob){
  return {analysis:await testReviewPdf(file,{purpose:_draft.purpose}),remote:false};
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
    for(const {style,finding,answer} of pending)answers[answerKey(style.id,finding.id)]={...answer,review:{...reviewAnswerLocally(finding.id,answer),checkedText:answer.text,checkedChoice:answer.choice}};
    return answers;
  }
  const result=await invoke({id:draft.id,action:'review',answers:draft.answers});
  if(!result.answers||typeof result.answers!=='object')throw new Error('Your answers could not be checked. Please retry.');
  return result.answers as TechPackDraft['answers'];
}
export async function submitTechPack(draft:TechPackDraft,file:Blob){
  if(!draft.analysis||!readyToSubmit(draft)||!draft.consent||!draft.contactName.trim()||!/^\S+@\S+\.\S+$/.test(draft.email))throw new Error('Review every requirement and confirm your contact details first.');
  if(draft.analysis.mode==='test')return new Date().toISOString();
  if(draft.attachments?.length)throw new Error('Supporting-file delivery is not connected yet. Your PDF, images and review remain saved on this device.');
  if(!isSupabaseConfigured)throw new Error('Submission to Ceriga is not connected yet. Your completed review is saved on this device.');
  await uploadTechPack(draft,file);
  const result=await invoke({...draft,action:'submit'});
  if(typeof result.submittedAt!=='string')throw new Error('Submission could not be confirmed. Please retry.');
  return result.submittedAt as string;
}
export async function signedTechPackUrl(path:string){
  const {data,error}=await getSupabase().storage.from('tech-packs').createSignedUrl(path,300);
  if(error)throw new Error('The original PDF could not be opened.');
  return data.signedUrl;
}
