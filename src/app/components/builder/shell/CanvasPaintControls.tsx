import {useEffect,useRef,useState} from 'react';
import * as Popover from '@radix-ui/react-popover';
import {CircleSmall,Droplet} from 'lucide-react';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {noteColour,useRecentColours} from '../../../lib/recentColours';
import {MaterialColourBrowser} from './MaterialColourBrowser';
function VerticalControl({label,value,min=1,max=100,unit,onChange,icon}:{label:string;value:number;min?:number;max?:number;unit:string;onChange:(n:number)=>void;icon:React.ReactNode}){
 const [show,setShow]=useState(false),timer=useRef<ReturnType<typeof setTimeout>>();useEffect(()=>()=>clearTimeout(timer.current),[]);
 const start=()=>{clearTimeout(timer.current);setShow(true)},end=()=>{clearTimeout(timer.current);timer.current=setTimeout(()=>setShow(false),600)};const fill=(value-min)/(max-min)*100;
 return <div className="canvas-vertical-control"><span title={label}>{icon}</span><div className="canvas-vertical-track" style={{'--paint-level':`${fill}%`} as React.CSSProperties}><input aria-label={label} type="range" min={min} max={max} value={value} onChange={event=>{onChange(+event.target.value);start()}} onPointerDown={start} onPointerUp={end} onPointerCancel={end} onBlur={end} onKeyUp={end}/><output data-visible={show} style={{bottom:`clamp(0px,${fill}%,152px)`}}>{value} {unit}</output></div></div>;
}
export function CanvasPaintControls({colours=[]}:{colours?:string[]}){
 const studio=usePrintsStudio();const recent=useRecentColours();
 const colour=(value:string)=>{studio.setColor(value);noteColour(value,'settle')};
 const swatches=[...new Set([...colours.map(c=>c.toUpperCase()),...recent,'#171717','#FFFFFF','#6E6E73','#B8A99A','#D3C5B8','#A6A6AB'])].slice(0,6);
 const names:Record<string,string>={'#171717':'Ink','#FFFFFF':'White','#6E6E73':'Graphite','#B8A99A':'Stone','#D3C5B8':'Oat','#A6A6AB':'Silver'};
 return <><div className="canvas-paint-sliders"><VerticalControl label="Brush size" value={studio.tool==='eraser'?studio.eraserSize:studio.brushSize} min={1} max={64} unit="px" onChange={studio.tool==='eraser'?studio.setEraserSize:studio.setBrushSize} icon={<CircleSmall size={18} strokeWidth={1.5}/>}/><VerticalControl label="Brush opacity" value={studio.opacity} unit="%" onChange={studio.setOpacity} icon={<Droplet size={18} strokeWidth={1.5}/>}/></div><div className="canvas-colour-dock" role="group" aria-label="Sketch colours"><Popover.Root><Popover.Trigger className="canvas-current-colour" aria-label="Brush colour" title={`Current colour · ${studio.color.toUpperCase()}`} style={{background:studio.color}}/><Popover.Portal><Popover.Content className="detail-colour-popover label-colour-popover" side="top" align="center" sideOffset={12} collisionPadding={12}><header><strong>Brush colour</strong><Popover.Close aria-label="Close colour picker">×</Popover.Close></header><MaterialColourBrowser value={studio.color} onChange={colour} onReference={(_,hex)=>{if(hex)colour(hex)}}/></Popover.Content></Popover.Portal></Popover.Root><i/>{swatches.map((value,index)=><button key={value} className="canvas-dock-swatch" aria-label={`Use colour ${value}`} aria-pressed={studio.color.toLowerCase()===value.toLowerCase()} title={`${names[value]??(index<colours.length?'Colourway colour':'Recent colour')} · ${value.toUpperCase()}`} style={{background:value}} onClick={()=>colour(value)}/>)}</div></>;
}
