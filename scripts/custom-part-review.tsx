/** Dev-only: fits one uploaded part on every T-shirt fit beside the built-in garment.
 * /scripts/custom-part-review.html?image=/scripts/collar/refs/azure-standing-collar-1.png&category=collar&neck=Crew neck
 * Hood: ?image=/hoodie-inspect.png&category=hood&source=photo&garment=hoodie&fits=regular */
import React,{useCallback,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {TshirtSvgPreview} from '../src/app/components/builder/TshirtSvgPreview';
import {getDefaultGarmentSelection,getGarmentAssetsForFit,applyGarmentSelectionLinks,preloadGarmentSvgAssets,type GarmentAssetSelection,type ResolvedGarmentLayer} from '../src/app/data/garmentSvgCatalog';
import {acceptedAssetBundle,installCustomAsset,type CustomAssetCategory,type CustomAssetState} from '../src/app/data/customAssets';
import {customTargetMasks} from '../src/app/data/customAssetTargets';
import '../src/styles/index.css';
const params=new URLSearchParams(location.search);
const image=params.get('image')!,category=(params.get('category')??'collar') as CustomAssetCategory,source=params.get('source')??'drawing';
const neck=params.get('neck')??'Crew neck',view=(params.get('view')??'front') as 'front'|'back',fits=(params.get('fits')??'slim,regular,boxy,oversized').split(',');
const swap=params.get('swap'),detailType=params.get('detail')??'pocket',side=params.get('side')??'both',colour='#86a2c4',garment=(params.get('garment')??'tshirt') as 'tshirt'|'hoodie';
const imageData=fetch(image).then(r=>r.blob()).then(blob=>new Promise<string>(done=>{const reader=new FileReader();reader.onload=()=>done(String(reader.result).split(',')[1]);reader.readAsDataURL(blob);}));
let queue:Promise<unknown>=Promise.resolve();
async function upload(fit:string,layers:ResolvedGarmentLayer[],report:(text:string)=>void,confirm?:any):Promise<any>{
 const raw=(id:string)=>layers.find(layer=>layer.id===id)?.svgRaw;
 const targetMasks=category==='pocket'?undefined:await customTargetMasks({body:raw('base')!,neck:raw('neck'),inner:raw('innerBackNeck'),left:raw('sleeveLeft'),right:raw('sleeveRight'),leftCuff:raw('sleeveHemLeft'),rightCuff:raw('sleeveHemRight'),...(category==='hood'?{hood:raw('hood')}:{}),key:fit});
 (window as any).reviewMasks={...(window as any).reviewMasks,[fit]:targetMasks};
 const response=await fetch('/api/custom-assets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetMasks,image:await imageData,...(confirm?{isolationToken:confirm.isolationToken,confirmIsolation:true,isolationGuidance:confirm.isolation?.guidance}:{}),requestId:crypto.randomUUID(),category,contextCategory:category,...(category==='pocket'?{detailType}:{}),source,side:side==='right'?'right':'left',...(category==='sleeve'?{selectionMode:side,sleeveMode:'target-registration-v1'}:{}),crop:[0,0,1,1],garmentType:garment,fit,view})});
 let asset:any,pending:any;
 for(const line of (await response.text()).split('\n').filter(Boolean)){const message=JSON.parse(line);if(message.type==='error')throw new Error(message.error);if(message.type==='isolation')pending=message;if(message.type==='result')asset=message.asset;}
 if(pending&&!confirm){report('Confirming the proposed sleeve outline');return upload(fit,layers,report,pending);}
 if(!asset)throw new Error('No result');
 const definitions=acceptedAssetBundle(asset);if(asset.oppositeSleeve)definitions.push(...acceptedAssetBundle(asset.oppositeSleeve));
 (window as any).reviewAssets={...(window as any).reviewAssets,[fit]:asset};
 return definitions;
}
function Fit({fit}:{fit:string}){
 const [selection,setSelection]=useState<GarmentAssetSelection>(),[after,setAfter]=useState<GarmentAssetSelection>(),[layers,setLayers]=useState<ResolvedGarmentLayer[]>([]),[state,setState]=useState<CustomAssetState>(),[status,setStatus]=useState('Preparing'),[picked,setPicked]=useState<string|null>(null);
 useEffect(()=>{const base=getDefaultGarmentSelection(garment,fit),asset=garment==='tshirt'?getGarmentAssetsForFit('tshirt','Neck',fit).find(a=>a.displayName.toLowerCase().startsWith(neck.toLowerCase())):undefined;
  const next=applyGarmentSelectionLinks(garment,{...base,...(asset?{Neck:asset.id}:{})},fit);const later=swap?applyGarmentSelectionLinks(garment,{...next,hoodieSleeve:swap} as never,fit):next;void preloadGarmentSvgAssets([...Object.values(next),...Object.values(later)]).then(()=>{setSelection(next);setAfter(later);});},[fit]);
 const ready=useCallback((next:ResolvedGarmentLayer[])=>setLayers(next),[]);
 const started=React.useRef(false);
 useEffect(()=>{if(started.current||!layers.some(l=>l.id==='base')||category!=='sleeve'&&category!=='pocket'&&category!=='hood'&&!layers.some(l=>l.id==='neck'))return;
  const timer=setTimeout(()=>{started.current=true;setStatus('Processing');
   queue=queue.then(async()=>{const definitions=await upload(fit,layers,setStatus);setState(definitions.reduce((next,definition)=>installCustomAsset(next,definition,garment,fit,view,colour,{minX:500,minY:400,maxX:1548,maxY:1700} as never),{} as any));setStatus('Attached');}).catch(error=>setStatus('FAILED: '+error.message));},2500);
  return()=>clearTimeout(timer);},[layers,fit]);
 const shared={partColors:JSON.parse(params.get('colors')??'{}'),garmentType:garment,fit,color:colour,selection,detailView:view,stitchingColor:'#e2e7ee',tshirtStitching:{global:{color:'#e2e7ee'}} as never,className:'h-full w-full'};
 return <section data-fit={fit} data-status={status} data-picked={picked??''} style={{border:'1px solid #ddd',background:'white'}}><h2 style={{padding:8,fontSize:14}}>{fit} · {status}</h2>
  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr'}}>{selection&&<>
   <div data-native style={{height:620,position:'relative'}}><TshirtSvgPreview {...shared} garmentDetails={[]} onRegistrationLayersChange={ready}/></div>
   <div data-custom style={{height:620,position:'relative'}}><TshirtSvgPreview {...shared} selection={after??selection} garmentDetails={(state as any)?.garmentDetails?.map((d:any)=>({...d,selected:false}))??[]} customAssetState={state as never} selectedLayerId={picked} onSelectedLayerChange={setPicked}/></div></>}</div></section>;
}
createRoot(document.getElementById('root')!).render(<main style={{background:'#f1f3f5',color:'#18212b',padding:12,display:'grid',gap:12,fontFamily:'Arial'}}>{fits.map(fit=><Fit key={fit} fit={fit}/>)}</main>);
