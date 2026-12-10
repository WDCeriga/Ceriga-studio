import {useRef,useState,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {usePrintsStudio} from './PrintsStudioContext';
import {applyHemEdgeWear,hemEdgeFrame,type HemEdgeMark,type HemEdgeFrame} from '../../../data/hemEdgeWear';
import {shoulderFabricGeometry} from '../../../data/tshirtShoulderGeometry';

export function HemEdgeBrushLayer({host}:{host:HTMLElement|null}){
 const studio=usePrintsStudio(),brush=studio.hemEdgeBrush;
 const stroke=useRef<{svg:SVGSVGElement;frame:HemEdgeFrame;marks:HemEdgeMark[];pointer:number}|null>(null);
 const [cursor,setCursor]=useState<{x:number;y:number;valid:boolean}|null>(null);
 if(!brush||!host)return null;
 const sample=(event:PointerEvent<HTMLDivElement>,start=false)=>{
  const layer=host.closest('[data-design-canvas]')?.querySelector<HTMLElement>(`[data-print-garment-preview] [data-layer-id="${CSS.escape(brush.region)}"]`);
  const svg=host.closest('[data-design-canvas]')?.querySelector<SVGSVGElement>(`[data-hem-edge-region="${CSS.escape(brush.region)}"]`)??layer?.querySelector<SVGSVGElement>('svg');
  const readFrame=(svg:SVGSVGElement)=>{try{const saved=JSON.parse(svg.getAttribute('data-hem-edge-frame')??'null');if(saved)return saved as HemEdgeFrame}catch{}return hemEdgeFrame(shoulderFabricGeometry(svg.outerHTML));};
  if(start){const frame=svg&&readFrame(svg);if(!svg||!frame)return;stroke.current={svg,frame,marks:[],pointer:event.pointerId};}
  const current=stroke.current,activeSvg=current?.svg??svg,frame=current?.frame??(svg&&readFrame(svg));
  const matrix=activeSvg?.getScreenCTM();if(!matrix||!frame){setCursor({x:event.clientX,y:event.clientY,valid:false});return;}
  const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const t=point.x*frame.ux+point.y*frame.uy,n=point.x*frame.nx+point.y*frame.ny;
  const scale=Math.hypot(matrix.a*frame.ux+matrix.c*frame.uy,matrix.b*frame.ux+matrix.d*frame.uy);
  const radius=brush.size/2/Math.max(.001,scale),at=(t-frame.left)/Math.max(1,frame.right-frame.left),valid=at>=0&&at<=1&&Math.abs(n-frame.bottom)<=radius;
  setCursor({x:event.clientX,y:event.clientY,valid});
  if(!current||!valid||current.marks.length>=256)return;
  const normalizedRadius=Math.max(.005,Math.min(.3,radius/(frame.right-frame.left)));
  const last=current.marks.at(-1);if(last&&Math.abs(last.at-at)<normalizedRadius*.4)return;
  current.marks.push({at,radius:normalizedRadius,depth:brush.depth,fray:brush.fray,seed:(Math.round(at*100000)+current.marks.length*31)>>>0});
 };
 const finish=(event:PointerEvent<HTMLDivElement>,cancel=false)=>{
  const current=stroke.current;stroke.current=null;if(current?.pointer!==event.pointerId)return;
  if(!cancel&&current.marks.length){const binding=studio.hemEdgeBinding.current;if(binding)binding.update(applyHemEdgeWear(binding.styles,brush.region,current.marks,brush.mode,current.frame));}
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
 };
 return <><div data-editor-chrome data-hem-edge-brush className="hem-edge-brush-layer" onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);sample(e,true)}} onPointerMove={e=>sample(e)} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={()=>{stroke.current=null}} onPointerLeave={()=>{if(!stroke.current)setCursor(null)}}/>{cursor&&createPortal(<div data-editor-chrome className="hem-edge-brush-cursor" data-valid={cursor.valid} style={{left:cursor.x,top:cursor.y,width:brush.size,height:brush.size}}/>,document.body)}</>;
}
