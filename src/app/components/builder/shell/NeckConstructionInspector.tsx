import {type ReactNode} from 'react';
import {Check,ArrowUpRight,Focus,Shirt,Ruler} from 'lucide-react';
import {MaterialTexture} from './MaterialSelect';
import type {NeckFinish} from '../../../data/tshirtNeckFinish';
import './neck-construction.css';
function NeckIllustration({name}:{name:string}){
 const lower=name.toLowerCase(),deep=/deep/.test(lower),v=/v-neck|v neck/.test(lower),polo=/polo/.test(lower),scoop=/scoop/.test(lower),thin=/thin/.test(lower);
 const inner=v?`M28 13Q36 ${deep?39:28} 50 ${deep?48:37}Q64 ${deep?39:28} 72 13`:scoop?'M26 12C27 51 73 51 74 12':'M28 13C32 37 68 37 72 13';
 const outer=v?`M23 11Q32 ${deep?43:33} 50 ${deep?53:44}Q68 ${deep?43:33} 77 11`:scoop?'M21 10C23 58 77 58 79 10':thin?'M25 12C29 42 71 42 75 12':'M22 10C26 48 74 48 78 10';
 return <svg viewBox="0 0 100 62" fill="none" aria-hidden="true"><path d="M6 25Q15 18 24 12Q50 19 76 12Q85 18 94 25" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>{polo?<><path d="M25 10L37 5L50 18L63 5L75 10L69 31L54 23L50 18L46 23L31 31Z" fill="#f5f6f5" stroke="currentColor" strokeWidth="1.5"/><path d="M46 23V55H54V23M50 33V35M50 44V46" stroke="currentColor" strokeWidth="1.2"/></>:<><path d={outer} fill="#f1f3f6" stroke="currentColor" strokeWidth="1.7"/><path d={inner} fill="white" stroke="currentColor" strokeWidth="1.1"/><path d="M28 13Q50 20 72 13" stroke="currentColor" strokeWidth="1" opacity=".5"/></>}</svg>
}
export function NeckChoiceGrid({ choices, selected, onSelect }: {
 choices: { id: string; name: string; thumbnail?: string }[];
 selected: string;
 onSelect: (id: string) => void;
}) {
 return <div className="neck-shape-grid">{choices.map(choice =>
  <button key={choice.id} type="button" aria-pressed={selected === choice.id} onClick={() => onSelect(choice.id)}>
   {choice.thumbnail ? <img className="hoodie-neck-choice-art" src={choice.thumbnail} alt="" /> : <NeckIllustration name={choice.name} />}
   <span>{choice.name}</span>
   {selected === choice.id && <Check className="neck-choice-check" size={12} />}
  </button>
 )}</div>;
}
export function NeckConstructionInspector({choices,selected,onSelect,finish,onFinish,customControls,notes,onNotes,opening,drop,size,unit,fabricId,fabricName,colour,onMaterials,onMeasurements,closeUp,onCloseUp,canFinish,customSupported,onPreview,ribWidth}:{ribWidth?:ReactNode;onPreview?:(id:string|null)=>void;choices:{id:string;name:string}[];selected:string;onSelect:(id:string)=>void;finish:NeckFinish;onFinish:(v:NeckFinish)=>void;customControls:ReactNode;notes:string;onNotes:(v:string)=>void;opening:string;drop:string;size:string;unit:string;fabricId?:string;fabricName:string;colour:string;onMaterials:()=>void;onMeasurements:()=>void;closeUp:boolean;onCloseUp:()=>void;canFinish:boolean;customSupported:boolean}){
 const ordered=choices.slice().sort((a,b)=>{const rank=(name:string)=>{const n=name.toLowerCase();return /thin/.test(n)?1:/deep/.test(n)?3:/v-neck|v neck/.test(n)?2:/scoop/.test(n)?4:/polo/.test(n)?5:/crew/.test(n)?0:6};return rank(a.name)-rank(b.name)});
 const current=choices.find(c=>c.id===selected),polo=/polo/i.test(current?.name??'');
 return <div className="neck-construction-editor materials-editor"><header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Neck & collar</h2><p>Shape the neckline. Refine the finish.</p></header><div className="neck-selected-summary"><span><small>CURRENT NECKLINE</small><strong>{current?.name??'Custom neck'}</strong></span><button aria-pressed={closeUp} onClick={onCloseUp}><Focus size={14}/>{closeUp?'Full garment':'Close-up'}</button></div><details open className="material-section-disclosure"><summary>Neck shape</summary><NeckChoiceGrid choices={ordered} selected={selected} onSelect={id=>{onPreview?.(null);onSelect(id)}}/>{customSupported&&<div className="neck-custom-controls">{customControls}<p className="material-caption">Draw a neckline from a photo.</p></div>}</details><NeckFinishSections finish={finish} onFinish={onFinish} opening={opening} drop={drop} size={size} unit={unit} fabricId={fabricId} fabricName={fabricName} colour={colour} onMaterials={onMaterials} onMeasurements={onMeasurements} canFinish={canFinish} polo={polo} ribWidth={ribWidth} /></div>
}

export function NeckFinishSections({finish,onFinish,opening,drop,size,unit,fabricId,fabricName,colour,onMaterials,onMeasurements,canFinish,polo,ribWidth}:{ribWidth?:ReactNode;finish:NeckFinish;onFinish:(v:NeckFinish)=>void;opening:string;drop:string;size:string;unit:string;fabricId?:string;fabricName:string;colour:string;onMaterials:()=>void;onMeasurements:()=>void;canFinish:boolean;polo:boolean}) {
 return <>{canFinish&&<details open className="material-section-disclosure"><summary>Neck finish</summary><div className="neck-finish-grid">{([{id:'ribbed',name:'Ribbed',sub:'Textured band'},{id:'clean',name:'Smooth band',sub:'No rib lines'},{id:'raw',name:'Raw opening',sub:'Without a band'}] as const).map(f=><button key={f.id} disabled={polo&&f.id==='raw'} aria-pressed={finish===f.id} onClick={()=>onFinish(f.id)}><span className={'neck-finish-sample neck-finish-'+f.id}/><strong>{f.name}</strong><small>{f.sub}</small></button>)}</div>{polo&&<p className="material-caption">The polo collar keeps its band; choose ribbed or smooth.</p>}</details>}{ribWidth}<details open className="material-section-disclosure"><summary>Measurements</summary><div className="neck-measurement-heading"><Ruler size={13}/><span>Size {size.toUpperCase()}</span><button onClick={onMeasurements}>Edit measurements<ArrowUpRight size={11}/></button></div><div className="neck-measurement-grid"><div><span>Neck opening</span><strong>{opening}<small>{unit}</small></strong></div><div><span>Neck drop</span><strong>{drop}<small>{unit}</small></strong></div></div></details><details open className="material-section-disclosure"><summary>Material & colour</summary><button className="neck-material-link" onClick={onMaterials}>{fabricId?<MaterialTexture fabricId={fabricId}/>:<Shirt size={24}/>}<span><strong>{fabricName}</strong><small>Neck trim · edit material & colour</small></span><i style={{background:colour}}/><ArrowUpRight size={14}/></button></details></>;
}
