import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage();
 await page.route('**/api/**',r=>r.fulfill({status:403,body:'Offline seam verification'}));
 await page.goto('http://127.0.0.1:5173',{waitUntil:'domcontentloaded',timeout:90000});
 const results=await page.evaluate(async()=>{
  const {sleeveHemStitchRow}=await import('/src/app/data/hemStitchGeometry.ts');
  const distance=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
  return [0,.28,-.45,1.1].flatMap(angle=>[false,true].map(taper=>{
   const ring=[{x:0,y:0},{x:180,y:0},{x:taper?165:180,y:25},{x:taper?12:0,y:25}].map(p=>({x:300+p.x*Math.cos(angle)-p.y*Math.sin(angle),y:300+p.x*Math.sin(angle)+p.y*Math.cos(angle)}));
   const row=sleeveHemStitchRow(ring);
   return {angle,taper,count:row.length,gaps:row.map(p=>Math.min(...ring.map((a,i)=>distance(p,a,ring[(i+1)%ring.length]))))};
  }));
 });
 for(const result of results){assert.equal(result.count,2);assert(result.gaps.every(g=>g<1e-7),JSON.stringify(result));}
 console.log('PASS: sleeve stitch rows reach both fabric edges on straight, tapered and rotated hems; no API calls.',results);
}finally{await browser.close();}
