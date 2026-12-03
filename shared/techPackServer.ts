import {answerKey,parseTechPackAnalysis,reviewAnswerLocally,type AnswerReviewItem,type TechPackDraft} from './techPackIntake.ts';
import type {TechPackAnalysisProvider} from './techPackProvider.ts';
import {intakeFindings,findingAnswerKey,selectedSuggestion} from './techPackSuggestions.ts';

/**
 * Checks customer answers on the server. Reviews are produced here, never trusted from the browser:
 * an answer keeps its verdict only while its text and choice are unchanged since `checked`.
 * With OpenAI configured it judges the answers; otherwise the rule-based check is used.
 */
export async function reviewAnswersOnServer(provider:TechPackAnalysisProvider|null,analysis:ReturnType<typeof parseTechPackAnalysis>,submitted:TechPackDraft['answers'],checked:TechPackDraft['answers']){
  const answers:TechPackDraft['answers']={};
  const pending:{styleId:string;id:AnswerReviewItem['id'];questionId?:string;key:string}[]=[];
  for(const style of analysis.styles)for(const finding of intakeFindings(style,submitted)){
    const key=findingAnswerKey(style.id,finding),raw=submitted?.[key];
    if(!raw||typeof raw.text!=='string'||!['provided','please_advise','not_applicable'].includes(raw.choice))continue;
    const answer={choice:raw.choice,text:raw.text.slice(0,12000),confirmed:raw.confirmed===true,optionId:typeof raw.optionId==='string'?raw.optionId:undefined};
    const prior=checked?.[key]?.review;
    if(answer.confirmed&&(answer.choice==='please_advise'||selectedSuggestion(finding,answer)||answer.choice==='not_applicable'&&(finding.importance==='optional'))){
      answers[key]={...answer,review:{status:'ok',followUp:'',checkedText:answer.text,checkedChoice:answer.choice}};
    }else if(prior&&prior.checkedText===answer.text&&prior.checkedChoice===answer.choice)answers[key]={...answer,review:prior};
    else if(answer.confirmed&&answer.text.trim()&&(prior?.followUpCount??(prior?.status==='needs_more'?1:0))>=1){
      answers[key]={...answer,review:{status:'ok',followUp:'',checkedText:answer.text,checkedChoice:answer.choice,followUpCount:1,cerigaToConfirm:true}};
    }else{answers[key]=answer;if(answer.confirmed&&answer.text.trim())pending.push({styleId:style.id,id:finding.id,questionId:finding.detailId,key});}
  }
  if(!pending.length)return answers;
  const ai=provider?.reviewAnswers?await provider.reviewAnswers({analysis,answers:Object.fromEntries(pending.map(p=>[p.key,answers[p.key]])),signal:AbortSignal.timeout(90000)}):null;
  for(const p of pending){
    const key=p.key,answer=answers[key];
    const verdict=ai?.find(item=>item.styleId===p.styleId&&item.id===p.id&&(item.questionId??'')===(p.questionId??''))??(ai?null:reviewAnswerLocally(p.id,answer));
    if(!verdict||!['ok','needs_more'].includes(verdict.status))throw new Error('Your answers could not be checked. Please retry.');
    answers[key]={...answer,review:{status:verdict.status,followUp:String(verdict.followUp??'').slice(0,600),checkedText:answer.text,checkedChoice:answer.choice,followUpCount:verdict.status==='needs_more'?1:0}};
  }
  return answers;
}
