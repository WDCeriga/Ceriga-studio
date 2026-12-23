import assert from'node:assert/strict';import fs from'node:fs/promises';import{pathToFileURL}from'node:url';import{resolve}from'node:path';import{createServer}from'vite';
const{chromium,webkit}=await import(pathToFileURL(process.env.CERIGA_PLAYWRIGHT_MODULE||resolve('node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs')).href);
const server=await createServer({server:{host:'127.0.0.1',port:5198,strictPort:true}});await server.listen();
const base=process.env.CERIGA_PERFORMANCE_URL||'http://127.0.0.1:5198';const results=[];
try{for(const engine of[chromium,webkit]){const browser=await engine.launch({headless:true,...(engine===chromium&&process.platform==='win32'?{executablePath:process.env.CHROME_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});try{
for(const[width,height]of[[1280,720],[1440,900],[1920,1080],[768,1024],[820,1180],[1024,768],[1180,820]]){const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,hasTouch:width<1200,isMobile:engine===webkit});const errors=[];page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));await page.route('https://**/*',r=>r.abort());await page.goto(base+'/scripts/support/studio-performance.html',{waitUntil:'domcontentloaded',timeout:90000});await page.waitForFunction(()=>window.perfProbe);await page.waitForTimeout(140);await page.waitForFunction(()=>document.querySelector('[data-image-filter]')?.getAttribute('data-image-filter-pending')==='false');
const dimensions=()=>page.locator('canvas').evaluate(c=>({width:c.width,height:c.height}));const preview=await dimensions();assert(preview.width<=512,'small artwork must use screen-sized pixels');
await page.getByRole('button',{name:'thumbnail',exact:true}).click();await page.waitForFunction(()=>document.querySelector('canvas')?.width===96);const thumbnail=await dimensions();
await page.getByRole('button',{name:'export',exact:true}).click();await page.waitForFunction(()=>document.querySelector('canvas')?.width===2048,null,{timeout:20000});const exported=await dimensions();
await page.getByRole('button',{name:'error',exact:true}).click();await page.getByRole('heading',{name:'Refresh to continue'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);const reload=await page.getByRole('button',{name:'Reload page'}).boundingBox();assert(reload.height>=44);
if(width===820)await page.screenshot({path:'performance-recovery-'+engine.name()+'.png'});assert.deepEqual(errors,[]);results.push({engine:engine.name(),width,height,preview,thumbnail,exported});await page.close();console.log('PASS',engine.name(),width,height);
}
}finally{await browser.close()}}
}finally{await server.close()}
await fs.writeFile('performance-device-results.json',JSON.stringify(results,null,2));
