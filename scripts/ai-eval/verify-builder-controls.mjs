// Local, deterministic browser integration test. All assistant calls are intercepted: no API spend.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../support/browser.mjs';

const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5182';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
await mkdir('node_modules/.cache/ai-eval',{recursive:true});
try{
 for(const [product,family] of [['ts-001','tshirt'],['hd-001','hoodie'],['tk-001','tank'],['tr-001','trousers']]){
  if(process.env.CERIGA_TEST_FAMILY&&!process.env.CERIGA_TEST_FAMILY.split(',').includes(family))continue;
  const page=await browser.newPage({viewport:{width:1600,height:1000}});
  await page.addInitScript(()=>localStorage.setItem('user',JSON.stringify({email:'builder-controls-test@example.com',name:'Builder controls test'})));
  await page.route('**/api/assistant/status',route=>route.fulfill({json:{ai:true}}));
  page.on('console',message=>{if(message.text().includes('[garment-pattern-mask]'))console.log(message.text());});
  page.on('pageerror',error=>console.log('PAGE ERROR '+error.stack?.split('\n').slice(0,4).join(' | ')));
  const results=new Map();let step=0;
  const garment=()=>results.get('initial')?.data?.garment;
  const newer=[
   // Everything the newer pages can do: looks, placed fades, new stitches, drawn lines and every remaining setting.
   ['wash-look','set_wash',()=>({look:'sunbaked',print_fade:30,thread_fade:40})],
   ['fade-add','edit_placed_fade',()=>({action:'add',look:'dip',view:'both',colours:['#335577'],strength:65})],
   ['fade-edit','edit_placed_fade',()=>({action:'update',id:results.get('fade-add').data.id,rotation:180,softness:80})],
   ['stitch-look','edit_stitching',()=>({region:'all',look:'workwear'})],
   ['stitch-new','edit_stitching',()=>({region:'side',style:'sashiko',colour:'#F4F1EA',second_colour:'#CC3344',thickness:1.2,sheen:'shiny',bartacks:true,loose_ends:true})],
   ['stitch-hide','edit_stitching',()=>({region:'all',show:false})],
   ...(family==='hoodie'?[['hood-stitch','edit_stitching',()=>({region:'hood',style:'blanket',colour:'#F4F1EA'})],['hood-down','set_garment_option',()=>({option:'hoodiePosition',value:'relaxed'})]]:[]),
   ['line-add','edit_stitch_line',()=>({action:'add',view:'front',points:[{x:.3,y:.4},{x:.5,y:.45},{x:.7,y:.4}],style:'saddle',colour:'#F4F1EA',mirror:false})],
   ['line-edit','edit_stitch_line',()=>({action:'update',id:results.get('line-add').data.id,straight:true,thickness:1.3})],
   ['patch-add','edit_detail',()=>({action:'add',type:'patch',view:'front'})],
   ['patch-read','get_settings',()=>({item:'trim',id:results.get('patch-add').data.id})],
   ['patch-change','change_settings',()=>({item:'trim',id:results.get('patch-add').data.id,changes:{text:'CERIGA',text2:'EST 27',text2Y:30,textOutline:2,stitchInset:4,textureAngle:20,scaleX:1.2,lockProportions:false}})],
   ['label-add','create_label',()=>({category:'neck'})],
   ['label-read','get_settings',()=>({item:'label',id:results.get('label-add').data.label_id})],
   ['label-change','change_settings',()=>({item:'label',id:results.get('label-add').data.label_id,changes:{edgeToEdge:true,lineSpacing:1.4,offsetYmm:5}})],
   ['pack-change','change_settings',()=>({item:'packaging',changes:{brandText:'CERIGA',interior:'#ccbbaa'}})],
   ['measure-read','get_settings',()=>({item:'measurement'})],
   ['measure-add','change_settings',()=>({item:'measurement',id:'new',changes:{name:'Print drop',cm:12,x1:.5,y1:.1,x2:.5,y2:.3,tolerance:.5}})],
   ['measure-edit','change_settings',()=>({item:'measurement',id:results.get('measure-add').data.id,changes:{name:'Logo drop',cm:14}})],
   ['bad-setting','change_settings',()=>({item:'packaging',changes:{nonsense:1}})],
   ['open','open_page',()=>({page:'wash'})],
   ['state','get_design_state',()=>({detail:'full'})],
  ];
  // CERIGA_TEST_PART=controls or settings runs one half, so the two can run side by side.
  const controlCases=[
   ['initial','get_design_state',()=>({detail:'full'})],
   ['construction','set_garment_option',()=>family==='tshirt'?{option:'neck_finish',value:'clean'}:family==='hoodie'?{option:'hem:bodyHem',value:'adjustable'}:family==='tank'?{option:'tankNeckFinish',value:'self'}:{option:'pantsFly',value:'none'}],
   ['hem','edit_hem',()=>({region:garment().controls.hems[0].id,construction:'rib',depth_cm:4})],
   ['stitch','edit_stitching',()=>({region:'side',style:'piping',piping_width_mm:2,density:10,spacing_mm:6,thread:'heavy',colour:'#112233'})],
   ['material','edit_material_settings',()=>({texture:35,interior_colour:'#445566'})],
   ['grading','edit_grading',()=>({base_size:'l',compare:false})],
   ['length','edit_fit_dimensions',()=>family==='tank'||family==='trousers'?{length_adjust_cm:2.5}:{body_crop_percent:10}],
   ['edge','edit_hem_edge_wear',()=>({region:garment().controls.hems[0].id,mode:'paint',marks:[{at:.4,radius:.05,depth:.5,fray:80,seed:42}]})],
   ['hem-switch','edit_hem',()=>({region:garment().controls.hems[0].id,construction:'single-fold'})],
   ['hem-return','edit_hem',()=>({region:garment().controls.hems[0].id,construction:'rib'})],
   ['prepare-artwork','view_design',()=>({side:'front'})],
   ['prepared','get_design_state',()=>({detail:'full'})],
   ['logo','create_text',()=>{const r=results.get('prepared').data.artwork.print_area;return {text:'KEEP',height_cm:3,x:r.x+r.width*.5,y:r.y+r.height*.82};}],
   ['fit-change','set_fit',()=>({fit:garment().fits.at(-1)})],
   ['crop-change','edit_fit_dimensions',()=>family==='tank'||family==='trousers'?{length_adjust_cm:-5}:{body_crop_percent:25}],
   ['state','get_design_state',()=>({detail:'full'})],
   ['view','view_design',()=>({side:'front'})],
  ];
  const part=process.env.CERIGA_TEST_PART,cases=part==='settings'?newer:controlCases;
  await page.route('**/api/assistant/step',async route=>{
   const input=route.request().postDataJSON().input;
   for(const row of input){
    if(row.type!=='function_call_output')continue;
    try{
     const value=JSON.parse(typeof row.output==='string'?row.output:row.output.find(part=>part.type==='input_text').text);
     if(Array.isArray(row.output))value.hasImage=row.output.some(part=>part.type==='input_image');
     results.set(row.call_id,value);
    }catch{/* Old pruned views are not part of this fixture's assertions. */}
   }
   for(const [id] of cases.slice(0,step))if(id!=='bad-setting'&&results.get(id)?.ok===false)throw new Error(`${family} ${id}: ${results.get(id).error}`);
   const item=cases[step++];console.log(family+' '+(item?.[0]??'done'));
   if(item?.[0]==='state'&&part!=='settings')await page.waitForFunction(()=>document.querySelector('[data-ai-canvas-host]')?.getAttribute('data-garment-layout-ready')==='true',{},{timeout:20000});
   const call=item?{type:'function_call',call_id:item[0],name:item[1],arguments:JSON.stringify(item[2]())}:null;
   const events=call?[{...call,type:'tool'},{type:'done',output:[call]}]:[{type:'text',delta:'Builder controls fixture completed.'},{type:'done',output:[]}];
   await route.fulfill({contentType:'application/x-ndjson',body:events.map(event=>JSON.stringify(event)).join('\n')+'\n'});
  });
  try{
   await page.goto(`${origin}/builder/${product}?builder=redesign`,{timeout:240000});
   const trigger=page.getByRole('button',{name:'Ceriga AI',exact:true});await trigger.waitFor({timeout:240000});await trigger.click();
   await page.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Local test of native controls with supplied fixture values.');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   await page.getByText('Builder controls fixture completed.',{exact:true}).waitFor({timeout:240000});
   await writeFile(`node_modules/.cache/ai-eval/${family}-controls.json`,JSON.stringify(Object.fromEntries(results),null,2));
   for(const [id]of cases)if(id!=='bad-setting')assert.equal(results.get(id)?.ok,true,`${family} ${id}: ${results.get(id)?.error}`);
   if(part==='settings'){
   assert.match(results.get('bad-setting').error,/not a setting here/);
   const made=results.get('state').data.garment,placed=made.wash.placed_fades.find(f=>f.id===results.get('fade-add').data.id),drawn=made.controls.stitching.lines.find(l=>l.id===results.get('line-add').data.id);
   assert.equal(placed.rotation,180);assert.equal(placed.softness,80);assert.equal(made.wash.print_fade,30);assert.equal(made.wash.thread_fade,40);assert(made.wash.placed_fades.length>1);
   assert.equal(drawn.straight,true);assert.equal(drawn.settings.style,'saddle');assert.equal(drawn.settings.weight,1.3);assert(!made.controls.stitching.hidden);
   const side=made.controls.stitching.side;assert.equal(side.style,'sashiko');assert.equal(side.color2,'#CC3344');assert.equal(side.bartacks,true);
   if(family==='hoodie')assert(made.controls.stitching.added.includes('hood'));
   const own=made.measurements_cm.points.find(m=>m.id===results.get('measure-add').data.id);assert.equal(own.label,'Logo drop');
   await page.screenshot({path:`node_modules/.cache/ai-eval/${family}-settings.png`});
   console.log(`PASS ${family}: looks, placed fades, stitching, drawn lines and every remaining setting.`);continue;
   }
   const controls=results.get('state').data.garment.controls;
   assert.equal(controls.texture.garment,35);assert.equal(controls.interior.colour,'#445566');
   assert.equal(controls.stitching.side.style,'piping');assert.equal(controls.stitching.side.pipingWidthMm,2);assert.equal(controls.hems[0].edge_wear.length,1);assert.equal(controls.stitching.side.thread,'heavy');
   assert.equal(controls.grading.baseSize,'l');assert.equal(controls.grading.compare.enabled,false);
   const logo=results.get('state').data.artwork.objects.find(o=>o.id===results.get('logo').data.id);assert(logo,`${family} artwork id survives fit/crop`);
   assert(logo.width>0&&logo.height>0,`${family} artwork remains visible`);
   assert(results.get('view').hasImage,`${family} sends a real canvas image`);
   assert(await page.locator('svg[data-hem-edge-frame]').count()>0,`${family} real edge geometry is cut`);
   await page.screenshot({path:`node_modules/.cache/ai-eval/${family}-controls.png`});
   await page.getByRole('button',{name:'Close Ceriga AI',exact:true}).click();
   const back=page.getByRole('button',{name:'Back to tools',exact:true});if(await back.isVisible())await back.click();
   await page.getByRole('button',{name:/^Finishes & texture/}).click();
   await page.getByRole('button',{name:'Hem distressing',exact:true}).click();
   const paint=page.getByRole('button',{name:'Tear & fray',exact:true});await paint.click();
   const edge=await page.locator('svg[data-hem-edge-frame]').first().evaluate(svg=>{const f=JSON.parse(svg.getAttribute('data-hem-edge-frame')),t=f.left+(f.right-f.left)*.65,p=new DOMPoint(t*f.ux+(f.bottom-.5)*f.nx,t*f.uy+(f.bottom-.5)*f.ny).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y,d:svg.querySelector('path[data-hem-edge-material]')?.getAttribute('d')};});
   await page.mouse.move(edge.x,edge.y);await page.mouse.down();await page.mouse.move(edge.x+5,edge.y,{steps:3});await page.mouse.up();
   await page.waitForFunction(old=>document.querySelector('svg[data-hem-edge-frame] path[data-hem-edge-material]')?.getAttribute('d')!==old,edge.d,{timeout:10000});
   await page.getByRole('button',{name:'Reset painted edge wear',exact:true}).click();
   await page.locator('svg[data-hem-edge-frame]').waitFor({state:'detached',timeout:10000});
   console.log(`PASS ${family}: construction, hem, stitching, material, grading, length and canvas image.`);
  }catch(error){await page.screenshot({path:`node_modules/.cache/ai-eval/${family}-controls-error.png`}).catch(()=>{});throw error;}finally{await page.close();}
 }
}finally{await browser.close();}
