import assert from'node:assert/strict';import fs from'node:fs/promises';import{transformWithEsbuild}from'vite';import{build}from'esbuild';import * as React from'react';import{renderToStaticMarkup}from'react-dom/server';import{localeMocks}from'./support/localeMocks.mjs';
const load=async(path,imports={})=>{const m={exports:{}};new Function('React','require','module','exports',(await transformWithEsbuild(await fs.readFile(path,'utf8'),path,{format:'cjs',jsx:'transform'})).code)(React,n=>{if(n in imports)return imports[n];if(n in localeMocks)return localeMocks[n];throw Error('Unexpected import '+n)},m,m.exports);return m.exports;};
// The snapshot every order is sent with, exactly as the Builder makes it.
const out='node_modules/.cache/order-specification-checks.mjs';
await build({stdin:{contents:"export {buildOrderSnapshot} from './src/app/lib/orderSnapshot';export {createPackagingState} from './src/app/data/packaging';export {recolouredSpecs} from './src/app/lib/reorderColour';export {designSummary,measurementTolerance} from './src/app/lib/designSummary';export {fitMeasurements} from './src/app/lib/builderMeasurementDefaults';",resolveDir:'.',loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:out,loader:{'.png':'text','.svg':'text','.jpg':'text','.webp':'text','.css':'empty'},logLevel:'error',define:{'import.meta.env':'{}','import.meta.glob':'__glob'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const __glob=()=>({});"}});
const {buildOrderSnapshot,createPackagingState,recolouredSpecs,designSummary,measurementTolerance,fitMeasurements}=await import('../'+out);
const layer={id:'original-layer',type:'image',content:'data:image/png;base64,'+Buffer.from('hello'.repeat(2000)).toString('base64'),x:12,y:25,width:130,height:90,rotation:15,flipHorizontal:true,opacity:0.8,cropTop:3,printMethod:'DTG'};
const state={garmentType:'tshirt',fit:'relaxed',measurementUnit:'in',measurements:{chestWidth:{m:'59'}},colors:[{hex:'#10B981',pantone:'3268C'}],fabricType:'french-terry',gsm:'236',hemType:'curved',cuffType:'ribbed',pocketType:'patch',zipType:'full',neckTrimColor:'#FFFFFF',stitchingColor:'#000000',fadingType:'heavy',stitchingType:'flatlock',extraDetails:{neck:'Do not stretch',labels:'Use soft backing',packaging:'Fold individually',referenceUploadNotes:'Check supplied PDF'},detailPositions:{neck:{top:'15%',left:'30%'}},labels:[{...layer,type:'text',content:'Care instructions'}],packaging:[layer],prints:[layer],labelType:'woven',packagingType:'bag',labelColor:'#FFFFFF',packagingColor:'#000000',tshirtLayerTransforms:{neck:{x:2}}};
const before=JSON.stringify(state),{specifications:saved,files}=await buildOrderSnapshot(state,'project');
assert.equal(JSON.stringify(state),before);assert.equal(saved.measurements.chestWidth.m,'59');assert.equal(saved.measurements.chestWidth.s,fitMeasurements.relaxed.chestWidth.s);
assert.equal(saved.measurementUnit,'cm');assert.equal(saved.displayMeasurementUnit,'in');assert.equal(saved.fabricType,'french-terry');assert.equal(saved.gsm,236);
assert.equal(saved.labels[0].text,'Care instructions');assert.equal(saved.packaging[0].flipHorizontal,true);assert.equal(saved.decoration[0].cropTop,3);assert.equal(saved.extraDetails.neck,'Do not stretch');
// A picture used twice travels once, byte for byte, and the design points at it.
assert.ok(!JSON.stringify(saved).includes('base64'));assert.equal(files.length,1);assert.equal(await files[0].text(),'hello'.repeat(2000));
const reference=saved.builderState.prints[0].content;assert.match(reference,/^ceriga-image:/);assert.equal(saved.builderState.packaging[0].content,reference);assert.equal(saved.imageFiles[reference.slice('ceriga-image:'.length)],files[0].name);
assert.equal(files[0].name,'artwork-1.png');
console.log('PASS the order keeps every choice, the measurements shown, and each picture once in its original bytes, without changing the design.');
// A factory prints from centimetres and a named file, and knows how far off a measurement may be.
const sized=designSummary((await buildOrderSnapshot({...state,prints:[],studioArtwork:[{...layer,side:'front',printSize:{widthCm:28,heightCm:12,placement:'Centre chest · top edge 8.0 cm below shoulder line · centred'}}]},'project')).specifications).artwork[0].details;
assert.deepEqual(sized,['DTG','28 × 12 cm','Centre chest · top edge 8.0 cm below shoulder line · centred','artwork-1.png']);
const exact=(await buildOrderSnapshot({...state,measurementTolerances:{chestWidth:{default:'2',m:'0.5'}}},'project')).specifications;
assert.deepEqual([measurementTolerance(exact,'chestWidth','m'),measurementTolerance(exact,'chestWidth','l'),measurementTolerance({},'chestWidth','m')],['0.5','2','']);
console.log('PASS prints carry their size, place and file name, and measurements their tolerance.');
// Ordering again in another colour: the factory's part list, swatch and codes all change together.
const first=(await buildOrderSnapshot({...state,partColors:{base:'#10B981',bodyHem:'#111111',sleeveLeft:'#10b981'},materialSpecs:{'colour:base':'3268 C','colour:bodyHem':'Black C'}},'project')).specifications;
const kept=JSON.stringify(first),again=recolouredSpecs(first,{hex:'#AA2233',name:'Cherry'}),seen=designSummary(again);
assert.equal(JSON.stringify(first),kept);assert.equal(seen.colours[0].hex.toUpperCase(),'#AA2233');assert.equal(seen.colours[0].name,'Cherry');
assert.deepEqual(again.builderState.partColors,{base:'#AA2233',bodyHem:'#111111',sleeveLeft:'#AA2233'});assert.deepEqual(again.builderState.materialSpecs,{'colour:bodyHem':'Black C'});assert.ok(!/10B981|3268/i.test(JSON.stringify(seen)));
console.log('PASS a reorder in another colour changes every part that was in the old one and keeps contrast parts.');
// Packaging from its studio reaches the factory's page in plain rows, for a garment and on its own; the design's untouched default stays out.
const packed=createPackagingState('clear');packed.designs.clear={...packed.designs.clear,dimensionsConfirmed:true,notes:'Warm grey print'};
const boxed=designSummary((await buildOrderSnapshot({...state,packagingDesign:packed},'project')).specifications).packagingRows;
assert.ok(boxed.some(row=>row.value==='Warm grey print'));assert.ok(boxed.some(row=>row.label==='Dimensions'&&/mm/.test(row.value)));
assert.deepEqual(designSummary({builderState:{packagingDesign:packed}}).packagingRows.map(row=>row.value).includes('Warm grey print'),true);
assert.deepEqual(designSummary({builderState:{packagingDesign:{active:'x',designs:{}}}}).packagingRows,[]);
console.log('PASS a packaging design is listed for the factory.');
// A project redrawn in the artwork studio still holds its older prints; the factory must see only what the canvas shows.
const redrawn=(await buildOrderSnapshot({...state,prints:[{...layer,type:'text',content:'Old slogan'}],studioArtwork:[{...layer,id:'new',type:'text',content:'New slogan',side:'back',printMethod:'Embroidery'}]},'project')).specifications,titles=specs=>designSummary(specs).artwork.map(item=>item.title);
assert.deepEqual(titles(redrawn),['New slogan']);assert.deepEqual(redrawn.requiredCapabilities,['Embroidery']);assert.ok(designSummary(redrawn).artwork[0].details.includes('Embroidery'));assert.deepEqual(titles({...redrawn,decoration:[{type:'text',text:'Old slogan'}]}),['New slogan']);
assert.deepEqual(titles((await buildOrderSnapshot({...state,studioArtwork:[]},'project')).specifications),[]);
console.log('PASS the factory sees the artwork on the canvas, not older prints.');
let storageCalls=[],storageFailure=false,signedIn=true;
const {copyOrderFiles,uploadOrderFiles}=await load('src/app/lib/ordersDb.ts',{'./supabaseClient':{isSupabaseConfigured:true,getSupabase:()=>({auth:{getUser:async()=>({data:{user:signedIn?{id:'owner'}:null}})},storage:{from:bucket=>({copy:async(from,to)=>{storageCalls.push({bucket,from,to});return{error:storageFailure?{message:'Storage unavailable'}:null}},upload:async(path,file,config)=>{storageCalls.push({bucket,path,file,config});return{error:storageFailure?{message:'Storage unavailable'}:null}}})}})},'./requestErrors':{requestMessage:(error,fallback)=>error?.message||fallback}});
const copied=await copyOrderFiles('submitted',[{path:'owner/draft/reference.pdf',name:'reference.pdf'}]);assert.ok(copied[0].path.startsWith('owner/submitted/'));assert.equal(storageCalls[0].from,'owner/draft/reference.pdf');await assert.rejects(copyOrderFiles('submitted',[{path:'another-user/draft/reference.pdf',name:'reference.pdf'}]),/denied/);assert.equal(storageCalls.length,1);await uploadOrderFiles('submitted',[new File(['vector'],'reference.ai')]);assert.equal(storageCalls.at(-1).config.contentType,'application/postscript');storageFailure=true;await assert.rejects(copyOrderFiles('submitted',[{path:'owner/draft/reference.pdf',name:'reference.pdf'}]),/Storage unavailable/);signedIn=false;await assert.rejects(copyOrderFiles('submitted',[{path:'owner/draft/reference.pdf',name:'reference.pdf'}]),/signed in/);assert.deepEqual(await copyOrderFiles('submitted',[]),[]);
console.log('PASS reference copies retain actual source objects, use order-specific destinations, deny other owners, preserve AI MIME, and surface storage/auth failures.');

const OriginalReader=globalThis.FileReader;
globalThis.FileReader=class{readAsDataURL(file){setTimeout(()=>{if(file.name==='bad.png'){this.onerror();return;}this.result='data:image/png;base64,'+file.name;this.onload();},file.name==='first.png'?5:0);}};
try{
 const{readArtworkUploads}=await load('src/app/lib/readArtworkUploads.ts');
 assert.deepEqual(await readArtworkUploads([new File(['a'],'first.png'),new File(['b'],'second.png')]),['data:image/png;base64,first.png','data:image/png;base64,second.png']);
 await assert.rejects(readArtworkUploads([new File(['a'],'first.png'),new File(['b'],'bad.png')]),/could not be read/);
 assert.deepEqual(await readArtworkUploads([]),[]);
}finally{globalThis.FileReader=OriginalReader;}
console.log('PASS several uploads keep their order, and one failed read fails the batch.');
