import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const modulePath=process.env.CERIGA_PLAYWRIGHT_MODULE||resolve('node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs');
const {chromium}=await import(pathToFileURL(modulePath).href);
const outfile='node_modules/.cache/import-mask-browser.js';
await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {useEffect,useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
import {useGarmentPatternTargets} from './src/app/components/builder/printsStudio/useGarmentPatternTargets';
import {useGarmentDrawingMask} from './src/app/components/builder/printsStudio/useGarmentDrawingMask';
function Probe(){const zone=useRef(null),[el,setEl]=useState(null),mask=useGarmentDrawingMask(el,'front'),targets=useGarmentPatternTargets(el,'front');
useEffect(()=>setEl(zone.current),[]);useEffect(()=>{window.maskReady=Boolean(mask)&&targets.length>0},[mask,targets]);
return <div data-design-canvas><div data-print-garment-preview style={{position:'absolute',width:400,height:400}}><div data-layer-id="body"><svg width="400" height="400" viewBox="0 0 400 400"><path data-body d="M50 30L350 30L350 370L50 370Z" fill="#253054"/></svg></div></div><div ref={zone} style={{width:400,height:400,position:'relative'}}/></div>}
createRoot(document.getElementById('root')).render(<Probe/>);`},bundle:true,format:'iife',outfile,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'}});
const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
try{
 const page=await browser.newPage();await page.route('**/*',r=>r.abort());await page.setContent('<div id="root"></div>');
 await page.evaluate(()=>{window.encodes=0;const old=HTMLCanvasElement.prototype.toDataURL;HTMLCanvasElement.prototype.toDataURL=function(...args){window.encodes++;return old.apply(this,args)}});
 await page.addScriptTag({path:outfile});await page.waitForFunction(()=>window.maskReady);await page.waitForTimeout(200);
 const count=()=>page.evaluate(()=>window.encodes),initial=await count();
 for(let i=0;i<12;i++){await page.evaluate(i=>document.querySelector('[data-body]').setAttribute('fill',i%2?'#253054':'#aabbcc'),i);await page.waitForTimeout(70)}
 await page.waitForTimeout(200);assert.equal(await count(),initial,'colour edits must not rasterise/encode a new garment mask');
 await page.evaluate(()=>document.querySelector('[data-body]').setAttribute('d','M75 30L325 30L325 370L75 370Z'));
 await page.waitForFunction(n=>window.encodes>=n+2,initial);assert.equal(await count(),initial+2,'shape edits must refresh the clipping mask');
 const afterShape=await count();await page.evaluate(()=>document.querySelector('[data-print-garment-preview] svg').setAttribute('viewBox','0 0 500 500'));
 await page.waitForFunction(n=>window.encodes>=n+2,afterShape);
 console.log('PASS imported-design clipping and part masks: 12 colour edits cause zero rebuilds; path and viewBox edits refresh clipping. No network or AI requests.');
}finally{await browser.close()}
