/** Dev-only: imported garments as the Builder draws them. ?items=/path/front.json,/path/back.json&colour=#3a3b42 */
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {TshirtSvgPreview} from '../src/app/components/builder/TshirtSvgPreview';
import {getDefaultGarmentSelection} from '../src/app/data/garmentSvgCatalog';
import {normalizeImportedGarment,type ImportedGarment} from '../src/app/data/importedGarment';
import '../src/styles/index.css';
const params=new URLSearchParams(location.search),items=(params.get('items')??'').split(','),colour=params.get('colour')??'#3a3b42',removed=(params.get('removed')??'').split(',').filter(Boolean),moves=JSON.parse(params.get('moves')??'{}');
function Item({path}:{path:string}){
 const [garment,setGarment]=useState<ImportedGarment>();
 const [transforms,setTransforms]=useState<Record<string,never>>(moves);
 const [selected,setSelected]=useState<string|null>(params.get('select'));
 useEffect(()=>{void fetch(path).then(r=>r.json()).then(raw=>setGarment(normalizeImportedGarment({...raw,accepted:true,reviewed:true,removedRegions:removed})));},[path]);
 if(!garment)return <p>Loading</p>;
 const colours=Object.fromEntries(garment.parts.filter(p=>p.colorable).map(p=>[p.id,colour]));
 const inside=/\b(inner|inside|lining)\b/i;for(const part of garment.parts)if(inside.test(part.name))delete colours[part.id];
 for(const part of garment.parts)if(part.colorable)part.color=colour;
 return <div data-item style={{height:620,position:'relative',background:'repeating-conic-gradient(#222 0 25%,#151515 0 50%) 0 0/26px 26px'}}><TshirtSvgPreview selection={getDefaultGarmentSelection('tshirt','regular')} garmentType="tshirt" fit="regular" color={colour} partColors={colours} detailView={garment.manifest.view as never} garmentDetails={[]} layerTransforms={transforms} selectedLayerId={selected} onSelectedLayerChange={setSelected as never} onLayerTransformChange={(id:string,t:never)=>setTransforms(p=>({...p,[id]:t}))} customAssetState={{importedGarment:garment} as never} className="h-full w-full"/></div>;
}
createRoot(document.getElementById('root')!).render(<main style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>{items.map(path=><Item key={path} path={path}/>)}</main>);
