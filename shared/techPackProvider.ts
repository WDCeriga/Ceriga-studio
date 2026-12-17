import type {AnswerReviewItem,TechPackAnalysis,TechPackDraft} from './techPackIntake.ts';
import {openAiTechPackProvider,type OpenAIConfig} from './techPackOpenAI.ts';

/**
 * OpenAI is wired in techPackOpenAI.ts. Called only on the server (the tech-pack-intake Edge Function), never in the browser.
 * The prompts and output schemas are ready in techPackIntake.ts:
 *   analyse       -> system TECH_PACK_PROMPT, output_config.format TECH_PACK_ANALYSIS_OUTPUT_SCHEMA, the PDF as a base64 document block
 *   reviewAnswers -> system ANSWER_REVIEW_PROMPT, output_config.format ANSWER_REVIEW_OUTPUT_SCHEMA, one text item per answer plus any images
 * Return parsed JSON; the function validates it before saving.
 */
export interface TechPackAnalysisProvider {
  analyse(input:{pdf:Uint8Array;filename:string;purpose?:'sample'|'quote';designSpec?:boolean;attachments?:{filename:string;mime:string;styleId:string;requirementId:string;data:Uint8Array}[];signal:AbortSignal}):Promise<TechPackAnalysis>;
  /** Optional. Without it the function uses the rule-based check (reviewAnswerLocally). */
  reviewAnswers?(input:{analysis:TechPackAnalysis;answers:TechPackDraft['answers'];signal:AbortSignal}):Promise<AnswerReviewItem[]>;
}
/** OpenAI when the server has OPENAI_API_KEY, otherwise none (the rule-based check is used). */
export function getTechPackProvider(config?:OpenAIConfig|null):TechPackAnalysisProvider|null{
  return config?.apiKey?openAiTechPackProvider(config):null;
}
