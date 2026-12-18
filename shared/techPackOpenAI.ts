import {DESIGN_SPEC_EXTRACTION_PROMPT} from './designSpecAnalysis.ts';
import {ANSWER_REVIEW_OUTPUT_SCHEMA,ANSWER_REVIEW_PROMPT,DESIGN_SPEC_ANALYSIS_OUTPUT_SCHEMA,TECH_PACK_ANALYSIS_OUTPUT_SCHEMA,TECH_PACK_CHECKLIST,TECH_PACK_PROMPT,type AnswerReviewItem,type TechPackAnalysis} from './techPackIntake.ts';
import type {TechPackAnalysisProvider} from './techPackProvider.ts';
import {intakeFindings,findingAnswerKey} from './techPackSuggestions.ts';

/**
 * OpenAI for tech-pack intake, through the Responses API. Runs on a server only: the Supabase Edge
 * Function in production, the Vite dev endpoint when testing locally. Uses fetch, so it works under Node and Deno.
 * OPENAI_API_KEY is required; OPENAI_MODEL overrides the model.
 */
export const TECH_PACK_OPENAI_MODEL='gpt-6.2-astra';
export type OpenAIConfig={apiKey:string;model?:string;fetchImpl?:typeof fetch;onUsage?:(metric:{model:string;elapsedMs:number;usage:unknown;at:string})=>void|Promise<void>};

function base64(bytes:Uint8Array){
  let out='';
  for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(out);
}
type ResponsePart={type:string;text?:string;refusal?:string};
type ResponseBody={status?:string;incomplete_details?:{reason?:string}|null;error?:{message?:string}|null;output?:{type:string;content?:ResponsePart[]}[]};

/** One structured-output request to /v1/responses. Returns the parsed JSON. */
async function respond(config:OpenAIConfig,body:Record<string,unknown>,signal:AbortSignal,fetchImpl:typeof fetch=fetch):Promise<unknown>{
  const started=Date.now();
  let response:Response;
  try{
    response=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',signal,
      headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({model:config.model||TECH_PACK_OPENAI_MODEL,store:false,service_tier:'default',...body})});
  }catch(error){
    if((error as Error)?.name==='TimeoutError'||(error as Error)?.name==='AbortError')throw new Error('The check took too long. Please retry.');
    throw new Error('OpenAI could not be reached. Check the connection and retry.');
  }
  const result=await response.json().catch(()=>null) as ResponseBody|null;
  if(!response.ok){
    if(response.status===401)throw new Error('The OpenAI API key was rejected. Check OPENAI_API_KEY.');
    if(response.status===429)throw new Error('OpenAI is rate limited or out of credit. Check your OpenAI billing, wait a moment and retry.');
    throw new Error('OpenAI could not complete the check'+(result?.error?.message?': '+result.error.message.slice(0,200):'.'));
  }
  if(!result)throw new Error('OpenAI returned an unreadable reply. Please retry.');
  await config.onUsage?.({model:config.model||TECH_PACK_OPENAI_MODEL,elapsedMs:Date.now()-started,usage:(result as ResponseBody&{usage?:unknown}).usage??null,at:new Date().toISOString()});
  const parts=(result.output??[]).filter(item=>item.type==='message').flatMap(item=>item.content??[]);
  if(parts.some(part=>part.type==='refusal'))throw new Error('The PDF could not be reviewed automatically. Ask Ceriga to review it, or try another file.');
  if(result.status==='incomplete')throw new Error(result.incomplete_details?.reason==='max_output_tokens'?'This tech pack is too long to review in one go. Split it into fewer styles and try again.':'The review stopped early. Please retry.');
  const text=parts.filter(part=>part.type==='output_text').map(part=>part.text??'').join('');
  try{return JSON.parse(text);}catch{throw new Error('The review came back incomplete. Please retry.');}
}

export function openAiTechPackProvider(config:OpenAIConfig,fetchImpl:typeof fetch=config.fetchImpl??fetch):TechPackAnalysisProvider{
  return {
    async analyse({pdf,filename,purpose,designSpec,attachments,signal}){
      const images=(attachments??[]).filter(a=>a.mime.startsWith('image/')).slice(0,12);
      const raw=await respond(config,{
        instructions:TECH_PACK_PROMPT+(designSpec?'\n'+DESIGN_SPEC_EXTRACTION_PROMPT:''),
        reasoning:{effort:'medium'},
        max_output_tokens:32000,
        text:{format:{type:'json_schema',name:'tech_pack_analysis',strict:true,schema:designSpec?DESIGN_SPEC_ANALYSIS_OUTPUT_SCHEMA:TECH_PACK_ANALYSIS_OUTPUT_SCHEMA}},
        input:[{role:'user',content:[
          {type:'input_file',filename:filename.slice(0,200)||'techpack.pdf',file_data:'data:application/pdf;base64,'+base64(pdf)},
          ...images.flatMap(image=>[{type:'input_text',text:`Supporting image for ${image.styleId}, requirement ${image.requirementId}: ${image.filename}`},{type:'input_image',image_url:`data:${image.mime};base64,${base64(image.data)}`}]),
          {type:'input_text',text:`Request type: ${purpose==='sample'?'a sample':'a production quote'}. Review the attached tech pack against the checklist and return the JSON.`},
        ]}],
      },signal,fetchImpl) as Omit<TechPackAnalysis,'version'|'mode'>;
      return {...raw,version:1,mode:'ai'} as TechPackAnalysis;
    },
    async reviewAnswers({analysis,answers,signal}){
      const items=analysis.styles.flatMap(style=>intakeFindings(style,answers).flatMap(finding=>{
        const answer=answers[findingAnswerKey(style.id,finding)];
        if(!answer)return [];
        return [{styleId:style.id,id:finding.id,questionId:finding.detailId??'',style:style.name,requirement:TECH_PACK_CHECKLIST.find(rule=>rule.id===finding.id)?.label,
          foundInPdf:finding.value,status:finding.status,question:finding.question,answerType:answer.choice,answer:answer.text}];
      }));
      if(!items.length)return [];
      const raw=await respond(config,{
        instructions:ANSWER_REVIEW_PROMPT,
        reasoning:{effort:'low'},
        max_output_tokens:8000,
        text:{format:{type:'json_schema',name:'answer_review',strict:true,schema:ANSWER_REVIEW_OUTPUT_SCHEMA}},
        input:[{role:'user',content:[{type:'input_text',text:'Items to check:\n'+JSON.stringify(items,null,1)}]}],
      },signal,fetchImpl) as {reviews:AnswerReviewItem[]};
      return Array.isArray(raw.reviews)?raw.reviews:[];
    },
  };
}
