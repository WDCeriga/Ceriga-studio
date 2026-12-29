import {addAreas,createArea,surfaceAreas} from '../../../lib/surfaceAreas';
import {tonesFor} from '../../../lib/surfaceColours';
import { ILLUSTRATOR_ACCEPT } from '../../../lib/illustrator';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {Plus} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {ScanCodeForm} from './ScanCodes';
import {newCode} from '../../../lib/scanCodeElement';
import type {ScanCode} from '../../../lib/scanCodes';
import type {DesignElement} from '../PrintStudioEditor';
import type {SurfaceArtwork} from '../../../lib/artworkSurface';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import { friendlyError } from '../../../lib/friendlyError';

/** One insertion menu for every physical surface. */
export function SurfaceAddMenu({value,onCommit,onSelect}:{value:SurfaceArtwork;onCommit:(value:SurfaceArtwork)=>void;onSelect:(id:string)=>void}){
 const packaging=value.surface.kind==='packagingPanel';
 const studio=usePrintsStudio(),upload=useRef<HTMLInputElement>(null),[error,setError]=useState(''),[code,setCode]=useState<ScanCode['kind']|null>(null),codeCard=useRef<HTMLElement>(null);
 useEffect(()=>{if(!code)return;const away=(event:PointerEvent)=>{if(!codeCard.current?.contains(event.target as Node))setCode(null);};document.addEventListener('pointerdown',away,true);return()=>document.removeEventListener('pointerdown',away,true);},[code]);
 const addCode=(next:ScanCode)=>{const element=newCode(next,{width:value.surface.width,height:value.surface.height},10,'front'),border=(e:DesignElement)=>e.surfaceRole==='border';onCommit({...value,document:{...value.document,revision:value.document.revision+1,elements:[...value.document.elements.filter(e=>!border(e)),element,...value.document.elements.filter(border)]}});onSelect(element.id);studio.setTool('select');setCode(null);};
 const add=(kind:'section'|'image'|'data'|'text',image?:{source:string;aspect:number;name:string})=>{
  if(kind==='section'){const {width,height,background}=value.surface,areas=surfaceAreas(value),tones=tonesFor(background,value.surface.colours?.text?.hex??'#171717',areas.map(area=>area.shapeFillColor??'')),area=createArea({x:0,y:height*2/3,width,height:height/3,colour:tones[areas.length%tones.length]});onCommit(addAreas(value,[area]));onSelect(area.id);studio.setTool('select');return;}
  const id=crypto.randomUUID(),w=kind==='image'?Math.min(value.surface.width*.7,value.surface.height*.7*(image?.aspect??1)):value.surface.width*.7,h=kind==='image'?w/(image?.aspect??1):value.surface.height*.3;
  const element:DesignElement={id,type:kind==='image'?'image':'text',content:kind==='image'?image!.source:kind==='text'?'Your brand':'[SIZE]',x:value.surface.width/2,y:value.surface.height/2,width:w,height:h,rotation:0,layerName:kind==='image'?image!.name:kind==='text'?'Text':'Size',borderWidth:0,side:'front',...(kind==='image'?{aspectLocked:true}:{fontSize:Math.min(packaging?12:3,value.surface.height*.2),fontFamily:'Inter',color:'#171717'})};
  const document={...value.document,revision:value.document.revision+1,elements:[...value.document.elements.filter(e=>e.surfaceRole!=='border'),element,...value.document.elements.filter(e=>e.surfaceRole==='border')]};
  onCommit({...value,document});onSelect(id);studio.setTool('select');
 };
 return <><Menu.Root><Menu.Trigger className="studio-outline-action"><Plus size={14}/>{packaging?'Add artwork':'Add'}</Menu.Trigger><Menu.Portal><Menu.Content className="layer-actions-menu" sideOffset={6} onCloseAutoFocus={event=>{/* The code box keeps the focus, not the Add button. */const input=codeCard.current?.querySelector('input');if(input){event.preventDefault();input.focus();}}}>{(packaging?['Text','Logo','Shape','Colour area','QR code','Barcode']:['Text','Logo','Shape','Colour area','QR code','Barcode','Data field']).map(label=><Menu.Item key={label} onSelect={()=>{if(label==='Colour area')add('section');else if(label==='Text'&&packaging)add('text');else if(label==='Logo')upload.current?.click();else if(label==='Data field')add('data');else if(label==='QR code')setCode('qr');else if(label==='Barcode')setCode('barcode');else{studio.setPanel(label==='Text'?'text':'shapes');if(label==='Shape')studio.setLiveShape('rect');studio.setTool(label==='Text'?'textPlace':'shapeLive');}}}>{label}</Menu.Item>)}</Menu.Content></Menu.Portal></Menu.Root>{code&&<section ref={codeCard} className="scan-codes scan-codes--card" aria-label={code==='qr'?'QR code':'Barcode'} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape')setCode(null);}}><ScanCodeForm key={code} kind={code} onAdd={addCode}/></section>}<input hidden ref={upload} type="file" accept={`image/png,image/jpeg,image/webp,image/svg+xml,${ILLUSTRATOR_ACCEPT}`} onChange={async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;try{if(file.size>20e6)throw new Error('Choose an image under 20 MB.');const source=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file)}),image=new Image();image.src=source;await image.decode();add('image',{source,name:file.name,aspect:image.naturalWidth/image.naturalHeight});setError('')}catch(error){setError(friendlyError(error, 'This image couldn’t be opened. Upload a PNG, JPG or SVG.'))}}}/>{error&&<p role="alert" className="typography-help">{error}</p>}</>;
}
