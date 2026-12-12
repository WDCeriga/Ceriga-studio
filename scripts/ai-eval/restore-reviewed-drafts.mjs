import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
// Restore recorded review settings onto recovered native documents. No model calls.
const root='public/ai-test-studies/drafts/';
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const cases=[
 ['colourblock','Colour-block thermal — reviewed draft',(await read('node_modules/.cache/ai-eval/colourblock-corrected/results.json')).find(r=>r.id==='final').result.data],
 ['1974','1974 thermal — reviewed draft',(await read('node_modules/.cache/ai-eval/1974-corrected/results.json'))['final-state'].data],
 ['plum','Plum panel hoodie — reviewed remake',(await read('node_modules/.cache/ai-eval/hoodie-remade/results.json'))['final-state'].data],
];
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const p=await b.newPage();await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline review restoration'}));
 await p.goto('http://127.0.0.1:5173/artwork-studies',{waitUntil:'domcontentloaded',timeout:120000});
 for(const [key,name,review]of cases){
  const draft=await read(root+key+'-original.json');
  const result=await p.evaluate(async({key,draft,review})=>{
   const {applyWashEdit}=await import('/src/app/data/washEdit.ts');
   const {fitTextInk}=await import('/src/app/lib/assistant/fitTextInk.ts');
   const {ensureStudioFont}=await import('/src/app/lib/studioFontCatalog.ts');
   const state=structuredClone(draft.state),objects=review.artwork.objects;
   if(key==='colourblock'){
    state.garmentWash=applyWashEdit(state.garmentWash,{type:'pigment',placement:'center',intensity:72,blend:95,spread:83,softness:83,contrast:38,noise_scale:53,colour:'#E9A9B2'});
    state.fabricTextureIntensity={...state.fabricTextureIntensity,garment:42};
   }
   if(key==='1974'){
    state.visualWidthPercent=12;state.torsoCrop=16;
    const styles=state.tshirtHemStyles??{};styles.editing??={};styles.editing.regions??={};
    for(const id of ['bodyHem','sleeveHemLeft','sleeveHemRight'])styles.editing.regions[id]={...styles.editing.regions[id],construction:'raw',finish:'none'};
    state.tshirtHemStyles=styles;
   }
   if(key==='plum'){
    state.tshirtStitching=review.garment.controls.stitching;
    state.fabricTextureIntensity=review.garment.controls.texture;
    state.partColors={...state.partColors,sleeveHemRight:'#534F50'};
    for(const seam of state.panellingSeams??[])Object.assign(seam,{finish:'piping',threadColour:'#B5C58E',seamColour:'#B5C58E',finishWidth:1.3});
    state.tshirtHemStyles??={};state.tshirtHemStyles.editing??={};state.tshirtHemStyles.editing.regions??={};
    for(const hem of review.garment.controls.hems)state.tshirtHemStyles.editing.regions[hem.id]={...state.tshirtHemStyles.editing.regions[hem.id],...hem.settings,edgeWear:hem.edge_wear};
    if(Array.isArray(review.garment.details))state.garmentDetails=review.garment.details;
   }
   const matched=[];
   state.studioArtwork=await Promise.all(state.studioArtwork.map(async element=>{
    const nameKey=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const saved=objects.find(o=>nameKey(o.name)===nameKey(element.layerName)&&o.type===element.type);
    if(!saved)throw new Error('Missing reviewed native object: '+element.layerName);
    matched.push(element.id);
    let next={...element,layerName:saved.name};for(const property of ['x','y','width','height','rotation','opacity'])if(typeof saved[property]==='number')next[property]=saved[property];
    if(saved.text!==undefined)next.content=saved.text;
    if(saved.colour)next.color=saved.colour;
    if(saved.fill)Object.assign(next,{color:saved.fill,shapeFillColor:saved.fill});
    if(saved.font)next.fontFamily=saved.font;
    if(saved.weight)next.fontWeight=saved.weight;
    if(key==='1974'&&next.type==='text'){
     next.textEffects=(next.textEffects??[]).filter(effect=>effect.type!=='pixelated').map(effect=>effect.type==='distressed'?{...effect,intensity:next.content==='1974'?38:56,settings:{...effect.settings,amount:next.content==='1974'?38:56,size:1,density:61,roughness:90}}:effect.type==='grain'?{...effect,intensity:18,settings:{...effect.settings,amount:18,size:.6,density:45}}:effect);
    }
    if(key==='colourblock'&&next.layerName==='Charcoal sleeve lettering')Object.assign(next,{garmentClipPart:'sleeveRight',garmentAnchorPart:'sleeveRight',garmentAllowEdgeWrap:true});
    if(key==='1974'&&/Sleeve print|sleeve.*fragment/i.test(next.layerName??'')){const part=/Sleeve print/.test(next.layerName)?'sleeveRight':'sleeveLeft';Object.assign(next,{garmentClipPart:part,garmentAnchorPart:part,garmentAllowEdgeWrap:true});}
    if(next.type==='text'&&/^[\x20-\x7e]*$/.test(next.content)){await ensureStudioFont(next.fontFamily);next=await fitTextInk(next);}
    return next;
   }));
   // Reviewed placements are already expressed in the target layout, not the old source layout.
   delete state.artworkLayoutFrames;delete state.garmentLayoutFrames;
   state.printsLayerSelectedId=null;
   return {state,matched:matched.length};
  },{key,draft,review});
  const id=key==='plum'?'plum-remade':key+'-corrected';
  await writeFile(root+id+'.json',JSON.stringify({...draft,id,name,restoration:'Native source plus saved review settings and object frames; current renderer.',state:result.state}));
  console.log('RESTORED',id,'native objects',result.matched);
 }
 const trousers=await read(root+'trousers-original.json');await writeFile(root+'trousers-corrected.json',JSON.stringify({...trousers,id:'trousers-corrected',name:'Panel trousers — colour retention fix',restoration:'Saved native test actions on the corrected panel renderer.'}));
}finally{await b.close();}
