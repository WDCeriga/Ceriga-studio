import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
// Checks the OpenAI request shape and reply handling with a fake fetch, so no API key or credit is needed.
await mkdir('node_modules/.cache/tech-pack-openai',{recursive:true});
await build({entryPoints:['shared/techPackOpenAI.ts','shared/techPackServer.ts','shared/techPackIntake.ts'],outdir:'node_modules/.cache/tech-pack-openai',outbase:'.',bundle:true,platform:'node',format:'esm',logLevel:'error'});
const {openAiTechPackProvider,TECH_PACK_OPENAI_MODEL}=await import('../node_modules/.cache/tech-pack-openai/shared/techPackOpenAI.js');
const {reviewAnswersOnServer}=await import('../node_modules/.cache/tech-pack-openai/shared/techPackServer.js');
const intake=await import('../node_modules/.cache/tech-pack-openai/shared/techPackIntake.js');

// Strict structured outputs need every object closed with all fields required.
const closed=schema=>schema.type!=='object'||(schema.additionalProperties===false&&JSON.stringify([...schema.required].sort())===JSON.stringify(Object.keys(schema.properties).sort())&&Object.values(schema.properties).every(p=>closed(p.items??p)));
assert.ok(closed(intake.TECH_PACK_ANALYSIS_OUTPUT_SCHEMA));
assert.ok(closed(intake.ANSWER_REVIEW_OUTPUT_SCHEMA));

const findings=intake.TECH_PACK_CHECKLIST.map(rule=>({id:rule.id,status:rule.id==='materials'?'missing':'found',value:rule.id==='materials'?'':'Spec on page 1',question:rule.id==='materials'?'What is the fabric and weight?':'',importance:rule.required?'required':'optional',missingDetails:[],evidence:rule.id==='materials'?[]:[{page:1,quote:'Spec'}]}));
const ok=json=>({status:'completed',output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const calls=[];
const fakeFetch=replies=>async(url,init)=>{calls.push({url,init,body:JSON.parse(init.body)});const next=replies.shift();return new Response(JSON.stringify(next.http?next.body:next),{status:next.http??200,headers:{'Content-Type':'application/json'}});};

const provider=openAiTechPackProvider({apiKey:'sk-test'},fakeFetch([ok({summary:'One hoodie.',pageCount:2,styles:[{name:'Hoodie',garment:'hoodie',findings}]})]));
const raw=await provider.analyse({pdf:new TextEncoder().encode('%PDF-1.7 test'),filename:'hoodie.pdf',purpose:'sample',signal:AbortSignal.timeout(1000)});
const {url,init,body}=calls[0];
assert.equal(url,'https://api.openai.com/v1/responses');
assert.equal(init.headers.Authorization,'Bearer sk-test');
assert.equal(body.model,TECH_PACK_OPENAI_MODEL);
assert.equal(body.model,'gpt-6.2-astra');
assert.equal(body.store,false,'customer tech packs are not stored by OpenAI for later retrieval');
assert.equal(body.instructions,intake.TECH_PACK_PROMPT);
assert.equal(body.text.format.type,'json_schema');assert.equal(body.text.format.strict,true);
assert.deepEqual(body.text.format.schema,intake.TECH_PACK_ANALYSIS_OUTPUT_SCHEMA);
const file=body.input[0].content[0];
assert.equal(file.type,'input_file');assert.equal(file.filename,'hoodie.pdf');
assert.equal(Buffer.from(file.file_data.replace('data:application/pdf;base64,',''),'base64').toString(),'%PDF-1.7 test');
assert.match(body.input[0].content.at(-1).text,/a sample/);
const analysis=intake.parseTechPackAnalysis(raw);
assert.equal(analysis.mode,'ai');
assert.equal(intake.outstandingFindings({analysis,answers:{}}).length,1);

// Model override, refusals, truncation, bad keys and empty credit become plain messages.
calls.length=0;
await openAiTechPackProvider({apiKey:'k',model:'gpt-6.2-sol'},fakeFetch([ok({summary:'x',pageCount:1,styles:[{name:'x',garment:'other',findings}]})])).analyse({pdf:new Uint8Array([37]),filename:'x.pdf',signal:AbortSignal.timeout(1000)});
assert.equal(calls[0].body.model,'gpt-6.2-sol');
const fail=async(reply,pattern)=>assert.rejects(openAiTechPackProvider({apiKey:'k'},fakeFetch([reply])).analyse({pdf:new Uint8Array([37]),filename:'x.pdf',signal:AbortSignal.timeout(1000)}),pattern);
await fail({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]},/could not be reviewed/);
await fail({status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[]},/too long/);
await fail({http:401,body:{error:{message:'bad key'}}},/key was rejected/);
await fail({http:429,body:{error:{message:'quota'}}},/out of credit/);
await fail({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"oops'}]}]},/incomplete/);

// Answer check: OpenAI's verdicts apply, forged browser verdicts are ignored, unchanged answers aren't resent.
calls.length=0;
const key='style-1.materials';
const answers={[key]:{choice:'provided',text:'soft fabric',confirmed:true,review:{status:'ok',followUp:'',checkedText:'forged',checkedChoice:'provided'}}};
const reviewer=openAiTechPackProvider({apiKey:'k'},fakeFetch([ok({reviews:[{styleId:'style-1',id:'materials',status:'needs_more',followUp:'Name the fabric and its GSM.'}]})]));
const result=await reviewAnswersOnServer(reviewer,analysis,answers,{});
assert.equal(result[key].review.status,'needs_more');
assert.equal(result[key].review.followUp,'Name the fabric and its GSM.');
assert.deepEqual(calls[0].body.text.format.schema,intake.ANSWER_REVIEW_OUTPUT_SCHEMA);
assert.match(calls[0].body.input[0].content[0].text,/soft fabric/);
await reviewAnswersOnServer(openAiTechPackProvider({apiKey:'k'},fakeFetch([])),analysis,result,result);
assert.equal(calls.length,1,'unchanged answers are not sent again');
console.log('PASS OpenAI wiring: model, PDF, strict structured output, errors and server-side answer checks.');

// Current flow: atomic questions and validated suggestions need no extra inference.
await build({entryPoints:['shared/techPackSuggestions.ts'],outdir:'node_modules/.cache/tech-pack-openai',outbase:'.',bundle:true,platform:'node',format:'esm',logLevel:'error'});
const {intakeFindings,findingAnswerKey}=await import('../node_modules/.cache/tech-pack-openai/shared/techPackSuggestions.js');
const atomic=intakeFindings(analysis.styles[0]).find(f=>f.id==='materials');
assert.equal(atomic.options.length,4);
assert.match(atomic.options[0].value,/350 GSM/,'hoodie-specific fabric suggestions');
const atomicKey=findingAnswerKey('style-1',atomic),option=atomic.options[0];
const chosen={[atomicKey]:{choice:'provided',text:option.value,optionId:option.id,confirmed:true}};
const noInference={reviewAnswers:async()=>{throw new Error('Suggestions and advice must not use AI');}};
const chosenChecked=await reviewAnswersOnServer(noInference,analysis,chosen,{});
assert.equal(chosenChecked[atomicKey].review.status,'ok');
assert.equal(intake.readyToSubmit({analysis,answers:chosen}),true);
const advise={[atomicKey]:{choice:'please_advise',text:'',confirmed:true}};
assert.equal(intake.readyToSubmit({analysis,answers:advise}),true);
assert.equal((await reviewAnswersOnServer(noInference,analysis,advise,{}))[atomicKey].review.status,'ok');
let typedCalls=0;
const needsMore={reviewAnswers:async()=>{typedCalls++;return [{styleId:'style-1',id:'materials',questionId:atomic.detailId,status:'needs_more',followUp:'Choose a fabric below.'}];}};
const first=await reviewAnswersOnServer(needsMore,analysis,{[atomicKey]:{choice:'provided',text:'nice soft fabric',confirmed:true}},{});
assert.equal(first[atomicKey].review.followUpCount,1);
const second=await reviewAnswersOnServer(needsMore,analysis,{[atomicKey]:{...first[atomicKey],text:'Still a soft fabric, please'}},first);
assert.equal(typedCalls,1,'Only one follow-up, no repeated inference');
assert.equal(second[atomicKey].review.status,'ok');
assert.equal(second[atomicKey].review.cerigaToConfirm,true);
assert.equal(intake.readyToSubmit({analysis,answers:second}),true);
const edited={[atomicKey]:{...chosen[atomicKey],text:'my own changed fabric'}};
assert.equal(intake.answersAwaitingReview({analysis,answers:edited}).length,1,'Editing a choice becomes a typed answer');
assert.equal(intake.parseTechPackAnalysis({...raw,styles:raw.styles.map(s=>({...s,findings:s.findings.map(f=>({...f,questions:[{question:'Bad data',options:null}]}))}))}).styles.length,1);
console.log('PASS friendly intake: atomic questions, garment-specific choices, no-call suggestions/advice, edited-choice review, one-follow-up limit and old drafts.');
