import assert from'node:assert/strict';import fs from'node:fs/promises';import{realpathSync}from'node:fs';import{pathToFileURL}from'node:url';import{resolve}from'node:path';import{createServer}from'vite';
const{chromium}=await import('./support/browser.mjs');
const server=await createServer({server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[process.cwd(),realpathSync(resolve('node_modules'))]}}});await server.listen();const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:process.env.CHROME_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})}),results=[];
try{for(const[width,height,touch]of[[1280,720,false],[1440,900,false],[1920,1080,false],[768,1024,true],[820,1180,true],[1024,768,true],[1180,820,true]]){
const context=await browser.newContext({viewport:{width,height},screen:{width,height},deviceScaleFactor:touch?2:1,hasTouch:touch});await context.addInitScript(touch=>{localStorage.setItem('user',JSON.stringify({email:'performance@example.invalid',name:'Performance',role:'brand'}));localStorage.setItem('ceriga_onboarding_done','true');localStorage.setItem('ceriga_language','en');if(touch)localStorage.setItem('ceriga.device','tablet');},touch);await context.route('https://**/*',r=>r.request().url().includes('.supabase.co/')?r.fallback():r.abort());const page=await context.newPage();page.setDefaultTimeout(90000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
for(const[route,selector]of[
...['ts-001','hd-001','tr-001','tk-001'].map(id=>['/builder/'+id+'?builder=redesign&section=artwork','.ceriga-builder-shell']),['/artwork','[data-asset-workspace-header],[data-asset-workspace=true]'],['/labels','.lbx'],['/packaging','.pk'],['/studio/design-tech-pack','.ds'],['/studio/tech-pack','.tpx']]){
const start=performance.now();await page.goto('http://127.0.0.1:5199'+route,{waitUntil:'domcontentloaded'});await page.locator(selector).first().waitFor({state:'attached'});if(route==='/studio/design-tech-pack'){await page.getByRole('button',{name:/Complete my tech pack/}).click();await page.locator('.ds-layout').waitFor();}
await page.waitForTimeout(150);assert.equal(await page.locator('.ceriga-recovery').count(),0,route+' should render');const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3);assert.equal(overflow,false,route+' horizontal page overflow at '+width);results.push({width,height,route,readyMs:Math.round(performance.now()-start)});console.log('PASS',width,height,route);
if(route.includes('hd-001')){
const shell=page.locator('.ceriga-builder-shell'),bar=touch&&width<height?page.locator('.tablet-drawer-bar'):page.getByRole('separator',{name:'Resize inspector'});if(await bar.isVisible()){const box=await bar.boundingBox();const before=await shell.getAttribute('style');await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+(touch?0:-35),box.y+box.height/2+(touch?-70:0),{steps:12});await page.mouse.up();assert.equal(await shell.evaluate(n=>n.style.getPropertyValue('--builder-live-inspector-width')||n.style.getPropertyValue('--tablet-live-drawer-h')),'','resize must clean transient styles');}
await page.screenshot({path:'performance-builder-'+width+'x'+height+'.png'});
}
}
assert.deepEqual(errors,[],'no editor runtime errors');await context.close();
}
await fs.writeFile('performance-flow-results.json',JSON.stringify(results,null,2));
}finally{await browser.close();await server.close()}
