// Automatic learning loop for Ceriga AI (runs locally, against our own reference garments only; real API credit).
//
//   1. Baseline: run every reference in docs/ceriga-ai/references/ through the real AI and score it.
//   2. Turn failed checks into candidate lessons (LESSONS below).
//   3. For each candidate: add it to shared/assistant/approved-lessons.json, wait for the dev server to load it,
//      rerun every reference. Keep it only if the average score goes up and no reference gets worse; else remove it.
//   4. Repeat rounds until nothing improves (or MAX_ROUNDS), then write docs/ceriga-ai/LEARNING-REPORT.md.
//
// The score gate is the only gate: one noisy run can't teach the AI something wrong, because each arm is the mean
// of REPEATS runs per reference and a lesson must beat the current best on every reference.
//
// Usage: CERIGA_TEST_ORIGIN=http://127.0.0.1:5180 node scripts/ai-eval/learn-loop.mjs
// Env: CERIGA_LEARN_REPEATS (default 2), CERIGA_LEARN_ROUNDS (default 3)
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {scoreRun} from './score-reference.mjs';

const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5173';
if(process.env.CERIGA_ALLOW_LEARNING_LOOP!=='1'||process.env.CERIGA_ALLOW_PAID_EVAL!=='1')throw new Error('Learning loop disabled: it runs many paid evaluations and changes shared lessons. Explicitly enable CERIGA_ALLOW_LEARNING_LOOP=1 and CERIGA_ALLOW_PAID_EVAL=1 only after reviewing the run count and candidates. Prefer a single capped reference test.');
const REPEATS=Number(process.env.CERIGA_LEARN_REPEATS??2),MAX_ROUNDS=Number(process.env.CERIGA_LEARN_ROUNDS??3);
const LESSONS_PATH='shared/assistant/approved-lessons.json',WORK='node_modules/.cache/ai-eval/learn';
const log=(...a)=>console.log(new Date().toTimeString().slice(0,8),...a);

/** Candidate lessons, keyed by the check they target. Topics must be words a real request uses. */
const LESSONS={
 'panels-base-coloured':{rule:'After edit_panel_seam, colour every id in its new_panels with set_part_colour straight away: a seam alone leaves the new panel in the base colour. Contrast side inserts take the contrast colour; the remaining body keeps the body colour.',areas:['garment'],topics:['panels','panel','colour','blocked','construction']},
 'panels-sleeve-coloured':{rule:'Two-tone sleeves: add one seam on sleeveLeft and one on sleeveRight (not mirrored across surfaces), then colour both resulting strips. Check both sleeves have the same split before moving on.',areas:['garment'],topics:['panels','sleeve','sleeves','blocked']},
 'panels-base-seamed':{rule:'Colour-blocked body panels are real seams: read get_panelling, then edit_panel_seam on surface "base" from boundary to boundary (mirror:true for symmetric side inserts). Never fake panels with artwork shapes.',areas:['garment'],topics:['panels','panel','blocked','construction']},
 'panels-sleeve-seamed':{rule:'When the reference has a contrast strip on the sleeve, split each sleeve with edit_panel_seam on its own surface (sleeveLeft, sleeveRight) using the outline from get_panelling.',areas:['garment'],topics:['panels','sleeve','sleeves','blocked']},
 'zip-first-try':{rule:'Before placing a zip with native coordinates, take both ends from inside the base outline returned by get_panelling (at least 30 units in from the edge). A zip that starts at the hood opening starts on the body just below the hood seam, not on the hood.',areas:['garment'],topics:['zip','trims','construction','zipper']},
 'zip-placed':{rule:'Visible zips in a reference are real trims: add them with edit_detail type zip and native start/end coordinates read from get_detail_geometry and get_panelling.',areas:['garment'],topics:['zip','trims','construction']},
 'pockets':{rule:'Count the pockets in the reference and match the count and type with edit_detail; a paired welt variant already draws both sides.',areas:['garment'],topics:['pockets','pocket','trims','construction']},
 'packaging-chosen':{rule:'A complete product includes packaging even when the photo shows none: pick a template with set_packaging_type that suits the garment (a folded fleece ships in a polybag or mailer), not only notes.',areas:['packaging','garment'],topics:['packaging','complete','product']},
 'packaging-designed':{rule:'After choosing packaging, add at least the brand or product name and size with add_packaging_text so the packaging is designed, not blank. Use the brand kit name if one exists, otherwise the product name.',areas:['packaging','garment'],topics:['packaging','complete','product']},
 'labels':{rule:'A complete garment needs at least a main/neck label and a care label: create both with create_label.',areas:['labels','garment'],topics:['labels','label','complete','product']},
 'labels-filled':{rule:'Fill label fields you can stand behind (brand from the brand kit, fibre composition from the chosen fabric, size) instead of clearing them; mark unknown legal fields as to be confirmed in a note.',areas:['labels','garment'],topics:['labels','label','complete']},
 'artwork':{rule:'Recreate visible logos or marks as editable artwork (create_shape or create_text) at the matching position and size, with the right print method.',areas:['artwork','garment'],topics:['artwork','logo','complete','product']},
 'hem':{rule:'Match the body hem construction to the reference (a drawcord channel is the adjustable hem) with edit_hem.',areas:['garment'],topics:['hem','construction','trims']},
};

async function references(){
 const dir='docs/ceriga-ai/references';
 return Promise.all((await readdir(dir)).filter(f=>f.endsWith('.json')).map(async f=>JSON.parse(await readFile(`${dir}/${f}`,'utf8'))));
}
const status=async()=>{try{return await (await fetch(`${origin}/api/assistant/status`)).json()}catch{return null}};
async function waitForLessons(count){
 for(let i=0;i<120;i++){const s=await status();if(s?.ai&&s.lessons===count)return;await new Promise(r=>setTimeout(r,2000))}
 throw new Error(`Dev server did not load ${count} lessons`);
}
function runLive(spec,out){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['scripts/ai-eval/live-reference-hoodie.mjs',spec.photo].filter(Boolean),{env:{...process.env,CERIGA_TEST_ORIGIN:origin,CERIGA_EVAL_OUT:out,CERIGA_EVAL_PRODUCT:spec.product,CERIGA_EVAL_PROMPT:spec.prompt??''},stdio:['ignore','pipe','pipe']});
  let text='';child.stdout.on('data',d=>text+=d);child.stderr.on('data',d=>text+=d);
  child.on('close',code=>{writeFile(`${out}.log`,text).catch(()=>{});code===0?resolve():reject(new Error(`live run exited ${code}: ${text.slice(-400)}`))});
 });
}
/** Mean score per reference over REPEATS runs, plus the checks that failed in any run. */
async function evaluate(label,specs){
 const result={label,cases:[]};
 for(const spec of specs){
  const runs=[];
  for(let n=0;n<REPEATS;n++){
   const out=`${WORK}/${label}/${spec.id}-${n+1}`;await mkdir(out,{recursive:true});
   // A service outage or empty run says nothing about a lesson: retry it rather than score it.
   let ok=false;for(let attempt=1;attempt<=3&&!ok;attempt++){try{await runLive(spec,out);ok=true}catch(error){log(`  ${spec.id} run ${n+1} attempt ${attempt} invalid (${error.message.slice(0,120)}); retrying in 60 s`);await new Promise(r=>setTimeout(r,60000))}}
   try{if(!ok)throw new Error('no valid run after 3 attempts');runs.push(await scoreRun(spec,out))}catch(error){log(`  ${spec.id} run ${n+1} failed: ${error.message}`);runs.push({score:0,checks:[{id:'finished',pass:false,detail:error.message}]})}
   log(`  ${label} ${spec.id} run ${n+1}: ${runs.at(-1).score}`);
  }
  const failing=[...new Set(runs.flatMap(r=>r.checks.filter(c=>!c.pass).map(c=>c.id)))];
  result.cases.push({id:spec.id,score:runs.reduce((a,r)=>a+r.score,0)/runs.length,runs:runs.map(r=>r.score),failing});
 }
 result.mean=result.cases.reduce((a,c)=>a+c.score,0)/result.cases.length;
 return result;
}
const better=(next,best)=>next.mean>best.mean+1e-9&&best.cases.every(old=>(next.cases.find(c=>c.id===old.id)?.score??0)>=old.score-1e-9);

await mkdir(WORK,{recursive:true});
const specs=await references();
let approved=JSON.parse(await readFile(LESSONS_PATH,'utf8'));
const original=approved.length,history=[],tried=new Set(approved.map(l=>l.id));
log(`References: ${specs.map(s=>s.id).join(', ')} · ${REPEATS} runs each · ${approved.length} lessons already approved`);
await waitForLessons(approved.length);
let best=await evaluate('baseline',specs);
log(`Baseline mean ${best.mean.toFixed(3)}`);
history.push({step:'baseline',mean:best.mean,cases:best.cases});

for(let round=1;round<=MAX_ROUNDS;round++){
 const failing=[...new Set(best.cases.flatMap(c=>c.failing))];
 const candidates=failing.filter(id=>LESSONS[id]&&!tried.has(`auto-${id}`));
 if(!candidates.length){log('No new lessons to try.');break}
 let kept=0;
 for(const id of candidates){
  tried.add(`auto-${id}`);
  const lesson={id:`auto-${id}`,version:1,status:'approved',...LESSONS[id],evidence:best.cases.filter(c=>c.failing.includes(id)).map(c=>`${c.id}: failed ${id} at mean score ${c.score.toFixed(3)}`),date:new Date().toISOString().slice(0,10)};
  log(`Round ${round}: trying ${lesson.id}`);
  await writeFile(LESSONS_PATH,JSON.stringify([...approved,lesson],null,2)+'\n');
  await waitForLessons(approved.length+1);
  const next=await evaluate(`r${round}-${lesson.id}`,specs);
  const keep=better(next,best);
  history.push({step:lesson.id,round,mean:next.mean,cases:next.cases,kept:keep,rule:lesson.rule});
  if(keep){approved=[...approved,lesson];best=next;kept++;log(`  KEPT ${lesson.id}: mean ${next.mean.toFixed(3)}`)}
  else{await writeFile(LESSONS_PATH,JSON.stringify(approved,null,2)+'\n');await waitForLessons(approved.length);log(`  dropped ${lesson.id}: mean ${next.mean.toFixed(3)} vs ${best.mean.toFixed(3)}`)}
 }
 if(!kept){log('Scores stopped improving.');break}
}

await writeFile(`${WORK}/report.json`,JSON.stringify({at:new Date().toISOString(),repeats:REPEATS,history,approved},null,2));
const learned=approved.slice(original);
const md=`# Ceriga AI learning report

Generated ${new Date().toISOString().slice(0,16).replace('T',' ')} by \`scripts/ai-eval/learn-loop.mjs\` (${REPEATS} live runs per reference per step).
References: ${specs.map(s=>`\`${s.id}\``).join(', ')}.

**Baseline ${history[0].mean.toFixed(3)} → final ${best.mean.toFixed(3)}.** ${learned.length?`${learned.length} lesson${learned.length===1?'':'s'} learned.`:'No lesson improved the scores, so none were kept.'}

## Steps

| Step | Mean score | Result |
|---|---|---|
${history.map(h=>`| ${h.step} | ${h.mean.toFixed(3)} | ${h.step==='baseline'?'starting point':h.kept?'kept':'dropped'} |`).join('\n')}

## Lessons learned

${learned.length?learned.map(l=>`- **${l.id}**: ${l.rule}`).join('\n'):'None this time.'}

## Still failing

${best.cases.map(c=>`- ${c.id} (score ${c.score.toFixed(3)}): ${c.failing.join(', ')||'nothing'}`).join('\n')}
`;
await writeFile('docs/ceriga-ai/LEARNING-REPORT.md',md);
await writeFile('docs/ceriga-ai/LEARNINGS.md',`# Approved design lessons\n\nLessons in \`shared/assistant/approved-lessons.json\`, kept only because they raised live reference scores without making any reference worse. See LEARNING-REPORT.md.\n\n${approved.map(l=>`## ${l.id} v${l.version}\n\n${l.rule}\n\nEvidence: ${l.evidence.join('; ')}\n`).join('\n')||'None yet.\n'}`);
log(`Done. Mean ${history[0].mean.toFixed(3)} → ${best.mean.toFixed(3)}. Report: docs/ceriga-ai/LEARNING-REPORT.md`);
