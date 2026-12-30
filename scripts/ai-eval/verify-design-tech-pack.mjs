/** Uploaded and generated designs must export the same tech pack document as the Builder. Needs the dev server (CERIGA_TEST_ORIGIN).
 * Pass `upload` or `own` to check one flow. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=await import('../support/browser.mjs');
const out='node_modules/.cache/ai-eval/design-tech-pack';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CERIGA_CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const flows=process.argv[2]?[process.argv[2]]:['upload','own'];
const page=await browser.newPage({viewport:{width:1200,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
const save=async(name,base64)=>{const bytes=Buffer.from(base64,'base64');await writeFile(`${out}/${name}.pdf`,bytes);return(bytes.toString('latin1').match(/\/Type \/Page\b/g)??[]).length};
try{
 await page.route('**/api/**',r=>r.fulfill({status:403,body:'Offline design flow test'}));
 await page.goto((process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5182')+'/artwork-studies',{waitUntil:'domcontentloaded',timeout:90000});
 await page.evaluate(()=>{window.asBase64=async blob=>{let binary='';for(const byte of new Uint8Array(await blob.arrayBuffer()))binary+=String.fromCharCode(byte);return btoa(binary)}});
 if(flows.includes('upload')){
  const result=await page.evaluate(async()=>{
   const {makeState}=await import('/scripts/ai-eval/design-flow-harness.tsx'),state=await makeState();
   const {designTechPackChecks,invalidateDesignConfirmation,designConfirmationKey}=await import('/src/app/lib/designTechPack.ts');
   const notes={designFabric:'100% cotton jersey, 240 GSM',designConstruction:'Double-fold hems',measurements:'Regular fit','designPrint:graphic':'White water-based ink'};
   for(const section of ['Materials & Colour','Fit & Measurements','Construction','Artwork & Graphics'])notes[designConfirmationKey(section)]='yes';
   const reviewed={...state,extraDetails:notes,studioArtwork:state.studioArtwork.map(item=>({...item,printMethod:'Screen Print'}))};
   const {importedTechPackSource}=await import('/src/app/lib/techPack/importedSource.ts'),{buildTechPackSpec}=await import('/src/app/lib/techPack/spec.ts');
   const {techPackAssets,printableReferences}=await import('/src/app/lib/techPack/assets.tsx'),{renderTechPack}=await import('/src/app/lib/techPack/render.ts');
   const source=importedTechPackSource(reviewed,'Design upload'),spec=await printableReferences(buildTechPackSpec(source,{unit:'cm'}));
   const settings={length:'standard',brandName:'Test',noLogo:true,accent:'#171717',styleNumber:'T1',season:'',preparedFor:'',contact:'',paper:'A4',unit:'cm',includeQuantities:true,includeSignOff:true,confidential:true,status:'For sampling',version:1};
   const assets=await techPackAssets({state:reviewed,artwork:spec.artwork.map(item=>item.element),details:spec.details,length:'standard'});
   const pack=renderTechPack({spec,settings,assets,date:new Date(),history:[]});
   const changed=invalidateDesignConfirmation(reviewed,{...reviewed,gsm:'280'}),ordinary={...reviewed,designMode:false};
   return{checks:designTechPackChecks(reviewed).map(c=>c.confirmed),changed:designTechPackChecks(changed).map(c=>c.confirmed),untouched:invalidateDesignConfirmation(ordinary,{...ordinary,gsm:'280'}).extraDetails===ordinary.extraDetails,parts:source.parts.length,artwork:spec.artwork.length,pdf:await window.asBase64(pack.blob)};
  });
  const pages=await save('upload',result.pdf);
  assert(result.checks.every(Boolean));assert.equal(result.changed[0]&&result.changed[1]&&result.changed[2],false);assert(result.untouched);
  assert(result.parts>0&&result.artwork===1);assert(pages>=6,'upload pages '+pages);console.log(`PASS uploaded garment: ${pages} pages; confirmations kept and reset.`);
 }
 if(flows.includes('own')){
  const pages=await save('own',await page.evaluate(async()=>{
   const {newDesignSpec}=await import('/src/app/lib/designSpec.ts'),{designSpecPack}=await import('/src/app/lib/designSpecTechPack.ts');
   const canvas=document.createElement('canvas');canvas.width=600;canvas.height=800;const g=canvas.getContext('2d');g.fillStyle='#315';g.fillRect(100,100,400,600);
   const doc=newDesignSpec('Front only');doc.sizes=['S','M'];doc.baseSize='M';doc.images=[{id:'f',view:'front',name:'front.webp',src:canvas.toDataURL('image/webp'),width:600,height:800}];
   doc.measurements=[{id:'m',label:'Half chest',values:{M:'54'},tolerance:'1',annotation:{imageId:'f',start:{x:.2,y:.4},end:{x:.8,y:.4}}}];
   return window.asBase64((await designSpecPack(doc)).blob);
  }));
  assert(pages>=5,'own pages '+pages);console.log(`PASS own pictures: ${pages} pages.`);
 }
 assert.equal(errors.length,0,errors.join(' / '));
}finally{await browser.close()}
