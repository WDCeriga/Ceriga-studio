import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
const out='node_modules/.cache/ai-eval/wash-appearances';await mkdir(out,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage({viewport:{width:1200,height:950}});await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline renderer test'}));await p.goto('http://127.0.0.1:5173',{timeout:120000});
const rows=await p.evaluate(async()=>{
 const {washSvg,defaultGarmentWash,washTone}=await import('/src/app/data/garmentWash.ts');const {applyWashEdit}=await import('/src/app/data/washEdit.ts');
 const base='#8C465A',raw='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000000"><path d="M150 80H1898V1968H150Z"/></g></svg>',bounds={minX:150,minY:80,maxX:1898,maxY:1968};
 const results=[];for(const type of ['none','pigment','vintage','mineral','acid','stone','enzyme','garmentDye','overdye']){
  const wash=applyWashEdit(defaultGarmentWash(),{type,placement:'full',intensity:70,blend:85,contrast:65,spread:80,colour:'#D8A1AA',noise_scale:65,seed:17});
  const overlay=washSvg(raw,base,bounds,'base',wash,'front','check-'+type);
  if(type==='none'&&overlay)throw Error('No wash must not paint');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048" width="256" height="256"><path fill="'+base+'" d="M150 80H1898V1968H150Z"/>'+overlay+'</svg>';
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await img.decode();const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const {data}=ctx.getImageData(40,40,176,176);const diffs=[];for(let i=0;i<data.length;i+=4)diffs.push(Math.max(Math.abs(data[i]-140),Math.abs(data[i+1]-70),Math.abs(data[i+2]-90)));const mean=diffs.reduce((a,b)=>a+b)/diffs.length,variance=diffs.reduce((a,v)=>a+(v-mean)**2,0)/diffs.length;
  results.push({type,mean,variance,pixel:[...ctx.getImageData(128,128,1,1).data],image:c.toDataURL(),tone:washTone(base,wash)});
 }
 let rejected=false;try{applyWashEdit(undefined,{type:'pigment',blend:101})}catch{rejected=true}if(!rejected)throw Error('Native limits must apply');
 if(washSvg(raw,base,bounds,'base',applyWashEdit(undefined,{type:'pigment',intensity:0}),'front','zero'))throw Error('Zero intensity must not paint');
 return results;
});
const row=type=>rows.find(r=>r.type===type);assert.equal(row('none').mean,0);assert(row('pigment').mean>10,'pigment wash must visibly alter pixels');assert(row('enzyme').mean<row('pigment').mean*.5,'enzyme is restrained, not a dramatic bleaching effect');assert(row('acid').variance>row('pigment').variance,'acid discharge must be more broken/contrasty than pigment washdown');assert.notEqual(row('mineral').image,row('pigment').image);assert(row('overdye').pixel.slice(0,3).every((v,i)=>v<=[140,70,90][i]),'overdye cannot lighten the original colour');
await writeFile(out+'/metrics.json',JSON.stringify(rows.map(({image,...r})=>r),null,2));await p.setContent('<body style="background:#fff;font:14px Arial;display:grid;grid-template-columns:repeat(3,280px);gap:12px;padding:12px">'+rows.map(r=>'<div><strong>'+r.type+'</strong><br/><img width="256" height="256" src="'+r.image+'"/></div>').join('')+'</body>');await p.screenshot({path:out+'/profiles.png',fullPage:true});console.log('PASS native pixel-rendered wash families, visibility, enzyme restraint, acid contrast, no-wash/zero and darkening-only overdye. Paid calls: 0');
}finally{await b.close();}
