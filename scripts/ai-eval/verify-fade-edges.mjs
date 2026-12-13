import assert from 'node:assert/strict';import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage();await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline edge contract'}));await p.goto('http://127.0.0.1:5173',{timeout:120000});const result=await p.evaluate(async()=>{
 const {hemEdgeCuts,withHemEdgeWear,hemWearColour}=await import('/src/app/data/hemEdgeWear.ts');const {placeArtwork}=await import('/src/app/lib/assistant/artworkOps.ts');
 if(hemWearColour('edgeWearKnit-sleeveHemLeft',{sleeveLeft:'#009966'},'#D07581')!=='#009966')throw Error('Cuff remnants must use the sleeve colour');
 const frame={ux:1,uy:0,nx:0,ny:1,left:0,right:400,top:100,bottom:132};
 const mark={at:.5,radius:.05,depth:.7,fray:94,seed:153};const heavy=hemEdgeCuts(frame,[mark]),light=hemEdgeCuts(frame,[{...mark,fray:25}]);
 if(!heavy.remnants.length||light.remnants.length)throw Error('Heavy and light fray must differ');if(JSON.stringify(heavy)!==JSON.stringify(hemEdgeCuts(frame,[mark])))throw Error('Fray must not shimmer between renders');
 if(!heavy.cuts[0][0].some(p=>p[1]<132))throw Error('Must cut actual edge');
 const raw='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000"><path d="M0 0H400V132H0Z"/></g></svg>',hemRaw='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000"><path d="M0 100H400V132H0Z"/></g></svg>';
 const layers=withHemEdgeWear([{id:'base',kind:'solid',svgRaw:raw,zIndex:1},{id:'bodyHem',kind:'detail',svgRaw:hemRaw,zIndex:2}],{editing:{regions:{bodyHem:{edgeWear:[mark]}}}});
 if(!layers.find(l=>l.id==='base').svgRaw.includes('data-hem-loose-knit')||layers.find(l=>l.id==='bodyHem').svgRaw.includes('data-hem-loose-knit'))throw Error('Raw knit remnants must inherit the coloured body material, not construction ink');
 const scene={side:'front',sided:true,area:{x:0,y:0,width:400,height:600},unitsPerCm:10,parts:{sleeveRight:{x:300,y:0,width:120,height:500}}};
 const element={id:'word',type:'text',content:'LOS ANGELES.',x:0,y:0,width:200,height:28,rotation:0};
 const clipped=placeArtwork([element],scene,{id:'word',part:'sleeveRight',x_fraction:.55,y_fraction:.44,width_fraction:1.75,rotation:77}).elements[0];
 const free=placeArtwork([element],scene,{id:'word',part:'sleeveRight',clip_to_part:false}).elements[0];
 if(clipped.garmentClipPart!=='sleeveRight'||free.garmentClipPart!==undefined)throw Error('Real-piece clipping must be explicit and reversible');
 return {remnants:heavy.remnants.length,clipped:clipped.garmentClipPart,identity:clipped.id};
});assert.equal(result.identity,'word');console.log('PASS real edge cuts, deterministic dyed-knit remnants, low-fray retention, editable sleeve clipping and opt-out. Paid calls: 0');}finally{await b.close();}
