// Native feature coverage only: compares saved state and tool traces with broad expectations.
// It does not measure silhouette, seam curvature, zip placement or perceptual similarity.
// CLI: node scripts/ai-eval/score-reference.mjs <spec.json> <run-dir>
import {readFile} from 'node:fs/promises';

const hsl=hex=>{
 const m=/^#?([0-9a-f]{6})$/i.exec(hex??'');if(!m)return null;
 const n=parseInt(m[1],16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2,d=max-min;
 let h=0;if(d){h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360}
 return {h,s:d?d/(1-Math.abs(2*l-1)):0,l};
};
const colourFits=(hex,want={})=>{
 const c=hsl(hex);if(!c)return false;
 if(want.hue&&(c.s<.06||c.h<want.hue[0]||c.h>want.hue[1]))return false;
 if(want.maxLightness!=null&&c.l>want.maxLightness)return false;
 if(want.minLightness!=null&&c.l<want.minLightness)return false;
 return true;
};

export async function scoreRun(spec,dir){
 const read=async name=>{try{return JSON.parse(await readFile(`${dir}/${name}`,'utf8'))}catch{return null}};
 const [stateRaw,panelsRaw,trace,runStatus]=await Promise.all([read('state.json'),read('panels.json'),read('trace.json'),read('run-status.json')]);
 const state=stateRaw?.data??{},garment=state.garment??{},panels=panelsRaw?.data??{},calls=trace??[];
 const e=spec.expect,checks=[];
 const check=(id,pass,detail='')=>checks.push({id,pass:Boolean(pass),detail});
 const part=id=>(garment.parts??[]).find(p=>p.id===id);
 const option=key=>(garment.options??[]).find(o=>o.key===key)?.current;
 const used=name=>calls.some(c=>c.name===name&&c.result?.ok!==false);

 check('finished',calls.length>0&&state.garment,'run produced a design');
 if(runStatus)check('run-complete',runStatus.complete===true,'capped or interrupted runs cannot pass');
 if(e.shoulder){const set=calls.find(c=>c.name==='set_garment_option'&&/Shoulder/i.test(c.arguments)&&c.result?.ok!==false);check('shoulder',set&&new RegExp(e.shoulder,'i').test(set.arguments),set?.arguments??'not set')}
 if(e.base)check('base-colour',colourFits(part('base')?.colour??garment.colour,e.base),`${e.base.name}: ${part('base')?.colour??garment.colour}`);
 if(e.sleeves)check('sleeve-colour',['sleeveLeft','sleeveRight'].every(id=>colourFits(part(id)?.colour,e.sleeves)),`${e.sleeves.name}: ${part('sleeveLeft')?.colour}/${part('sleeveRight')?.colour}`);
 if(e.lining)check('lining-colour',colourFits(part('hoodLining')?.colour,e.lining),`${e.lining.name}: ${part('hoodLining')?.colour}`);
 if(e.cuffs)check('cuff-colour',['sleeveHemLeft','sleeveHemRight'].every(id=>colourFits(part(id)?.colour,e.cuffs)),`${e.cuffs.name}: ${part('sleeveHemLeft')?.colour}`);
 for(const want of e.panels??[]){
  const rows=(panels.panels??[]).filter(p=>String(p.parent??'').startsWith(want.surface)&&p.parent!==want.surface+'Hem'&&!/Hem|Lining/.test(p.parent));
  const split=want.surface==='sleeve'?['sleeveLeft','sleeveRight'].every(s=>rows.filter(p=>p.parent===s).length>1):rows.length>1;
  const hit=rows.filter(p=>colourFits(p.colour,want));
  const enough=want.surface==='sleeve'?['sleeveLeft','sleeveRight'].every(s=>hit.some(p=>p.parent===s)):hit.length>=2;
  check(`panels-${want.surface}-seamed`,split,`${want.name}: ${rows.length} panels`);
  check(`panels-${want.surface}-coloured`,split&&enough,`${want.name}: ${hit.length} in the right colour`);
 }
 const details=garment.details??[];
 if(e.pockets){const p=details.filter(d=>d.type==='pocket'&&new RegExp(e.pockets.variant,'i').test(d.variant));const count=p.reduce((n,d)=>n+(/welt/.test(d.variant)&&/hoodie-welt/.test(d.variant)?2:1),0);check('pockets',count>=e.pockets.count,`${count} ${e.pockets.variant} pockets`)}
 if(e.zip){const z=details.filter(d=>d.type==='zip');check('zip-placed',z.length>=e.zip.min,`${z.length} zips`);const bad=calls.filter(c=>c.name==='edit_detail'&&/"zip"/.test(c.arguments)&&c.result?.ok===false).length;check('zip-first-try',bad===0,`${bad} rejected zip routes`)}
 if(e.hem)check('hem',option('hem:bodyHem')===e.hem,`hem ${option('hem:bodyHem')}`);
 if(e.labels){const l=state.labels?.labels??[];check('labels',l.length>=e.labels,`${l.length} labels: ${l.map(x=>x.category).join(', ')}`);check('labels-filled',l.some(x=>x.brand||x.composition),'brand or composition written on a label')}
 if(e.packaging){const p=state.packaging?.packaging;check('packaging-chosen',used('set_packaging_type'),p?.name??'');check('packaging-designed',(p?.elements??[]).length>0,`${(p?.elements??[]).length} printed elements`)}
 if(e.artwork){const n=state.artwork?.objects?.length??0;check('artwork',n>=e.artwork,`${n} artwork objects`)}
 const failed=calls.filter(c=>c.result?.ok===false);check('no-failed-calls',failed.length===0,failed.map(c=>`${c.name}: ${c.result.error}`).join(' | ').slice(0,300));
 const score=checks.filter(c=>c.pass).length/checks.length;
 return {id:spec.id,metric:'native-feature-coverage',visualFidelity:'not-assessed',score:Math.round(score*1000)/1000,status:checks.every(c=>c.pass)?'pass':'fail',checks,calls:calls.length};
}

if(process.argv[1]?.endsWith('score-reference.mjs')){
 const [specPath,dir]=process.argv.slice(2);
 const result=await scoreRun(JSON.parse(await readFile(specPath,'utf8')),dir);
 for(const c of result.checks)console.log(`${c.pass?'PASS':'FAIL'} ${c.id.padEnd(26)} ${c.detail}`);
 console.log(`\nNative feature coverage ${result.score} (${result.checks.filter(c=>c.pass).length}/${result.checks.length}); ${result.status}. Visual fidelity: not assessed.`);
}
