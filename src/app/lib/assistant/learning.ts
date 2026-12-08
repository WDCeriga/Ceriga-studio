import {TOOL_BY_NAME} from '../../../../shared/assistant/tools';
import {getSupabase,isSupabaseConfigured} from '../supabaseClient';
const CONSENT='ceriga.ai.learning-consent.v1', STORE='ceriga.ai.traces.v1';
const scopeKey=(owner='local')=>{let hash=2166136261;for(const c of owner)hash=Math.imul(hash^c.charCodeAt(0),16777619);return (hash>>>0).toString(16)};
const consentKey=(owner='local')=>CONSENT+':'+scopeKey(owner),storeKey=(owner='local')=>STORE+':'+scopeKey(owner);
export const learningConsent=(owner='local')=>{try{return localStorage.getItem(consentKey(owner))==='yes'}catch{return false}};
export function setLearningConsent(value:boolean,owner='local'){try{localStorage.setItem(consentKey(owner),value?'yes':'no');if(!value)localStorage.removeItem(storeKey(owner));}catch{/* Optional feedback never blocks settings. */}}
// Raw messages, artwork text, names, ids, files, URLs and images never enter telemetry.
const TERMS=['pattern','plaid','check','stripe','camo','colourway','winter','premium','fabric','hood','sleeve','pocket','label','packaging','text','logo','back','front','no','instead','wrong','meant'];
export const requestTopics=(request:string)=>TERMS.filter(term=>request.toLowerCase().split(/[^a-z]+/).includes(term));
export type AiTrace={id:string;version:1;at:string;request:string[];area:string;tools:{name:string;arguments:Record<string,unknown>;ok:boolean}[];status:string;score?:number;feedback?:'undo'|'correction'|'retry'};
const SAFE=new Set(['colour','ground','fill','stroke','repeat_cm','stripe_cm','rotation','scale','opacity','both_sides','keep_collar_plain','width','height','x','y','dx','dy']);
export function traceArguments(args:Record<string,unknown>){return Object.fromEntries(Object.entries(args).filter(([key,value])=>SAFE.has(key)&&(typeof value==='number'&&Number.isFinite(value)||typeof value==='boolean'||typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value))));}
const read=(owner='local'):AiTrace[]=>{try{return JSON.parse(localStorage.getItem(storeKey(owner))??'[]')}catch{return []}};
export function redactTrace(trace:AiTrace):AiTrace{
 const status=['completed','no-commit','stopped','failed'].includes(trace.status)?trace.status:'failed';
 return {id:/^[a-f0-9-]{8,40}$/i.test(trace.id)?trace.id:crypto.randomUUID(),version:1,at:Number.isFinite(Date.parse(trace.at))?new Date(trace.at).toISOString():new Date().toISOString(),
 request:[...new Set(trace.request.filter(term=>TERMS.includes(term)))],area:['garment','artwork','labels','packaging'].includes(trace.area)?trace.area:'garment',
 tools:trace.tools.filter(tool=>TOOL_BY_NAME.has(tool.name)).slice(0,120).map(tool=>({name:tool.name,arguments:traceArguments(tool.arguments),ok:tool.ok===true})),status,
 ...(typeof trace.score==='number'&&Number.isFinite(trace.score)?{score:Math.max(0,Math.min(100,trace.score))}:{}),
 ...(['undo','correction','retry'].includes(trace.feedback??'')?{feedback:trace.feedback}:{})};
}
export async function saveAiTrace(trace:AiTrace,owner='local'){
 trace=redactTrace(trace);
 if(!learningConsent(owner))return;
 try{localStorage.setItem(storeKey(owner),JSON.stringify([...read(owner).filter(row=>row.id!==trace.id),trace].slice(-100)));}catch{/* Learning must never interrupt editing. */}
 if(isSupabaseConfigured){try{const client=getSupabase();const {data}=await client.auth.getUser();if(!data.user||!learningConsent(owner)||data.user.id!==owner)return;await client.from('ai_traces').upsert({id:data.user.id+':'+trace.id,owner_id:data.user.id,trace});}catch{/* Local trace remains available when sync is unavailable. */}}
}
export function markTrace(id:string,feedback:AiTrace['feedback'],owner='local'){if(!learningConsent(owner))return;const trace=read(owner).find(row=>row.id===id);if(trace)void saveAiTrace({...trace,feedback},owner);}

export async function clearLearningTraces(owner='local'){
 localStorage.removeItem(storeKey(owner));
 if(isSupabaseConfigured){const client=getSupabase();const {data}=await client.auth.getUser();if(data.user&&data.user.id===owner){const result=await client.from('ai_traces').delete().eq('owner_id',data.user.id);if(result.error)throw new Error('Local feedback was cleared. Synced feedback could not be deleted; please retry.');}}
}
