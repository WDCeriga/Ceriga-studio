type Point={x:number;y:number};
type Frame={x:number;y:number;width:number;height:number};
type MaskPart={id:string;width:number;height:number;offsetX?:number;offsetY?:number;canvas:{width:number;height:number};alpha:Uint8ClampedArray;bounds:Frame};
/** Read the same occlusion-aware masks used by manual fabric/artwork placement. */
export function maskPartCrossSections(parts:MaskPart[]){
 const sections:Record<string,{fraction:number;y:number;x:number;width:number}[]>={};
 for(const part of parts){if(part.id.startsWith('@'))continue;const cw=part.canvas.width,ch=part.canvas.height;if(!cw||!ch)continue;
  sections[part.id]=[.15,.25,.35,.5,.65,.8].flatMap(fraction=>{const y=part.bounds.y-part.bounds.height/2+part.bounds.height*fraction,py=Math.floor((y-(part.offsetY??0))/part.height*ch);if(py<0||py>=ch)return [];let lo=cw,hi=-1;for(let x=0;x<cw;x++)if(part.alpha[(py*cw+x)*4+3]>32){lo=Math.min(lo,x);hi=x;}return hi<lo?[]:[{fraction,y,x:(part.offsetX??0)+lo/cw*part.width,width:(hi-lo+1)/cw*part.width}];});
 }
 return sections;
}
export function livePartCrossSections(){
 if(typeof document==='undefined')return undefined;
 const host=[...document.querySelectorAll<HTMLElement>('[data-ai-canvas-host][data-artwork-part-sections]')].find(host=>host.getBoundingClientRect().width>80);
 try{return host?JSON.parse(host.dataset.artworkPartSections??'{}') as ReturnType<typeof maskPartCrossSections>:undefined;}catch{return undefined;}
}
/** Bounding boxes include shoulder caps and sleeve bends. Supply actual fabric
 * spans as well, so chest/sleeve artwork is measured against the visible cloth. */
export function partCrossSections(surfaces:{id:string;outline:Point[]}[],frames:Record<string,Frame>){
 const sections:Record<string,{fraction:number;y:number;x:number;width:number}[]>={};
 for(const surface of surfaces){const frame=frames[surface.id],points=surface.outline;if(!frame||points.length<3)continue;
  const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y));if(right<=left||bottom<=top)continue;
  sections[surface.id]=[.15,.25,.35,.5,.65,.8].flatMap(fraction=>{const y=top+(bottom-top)*fraction,xs:number[]=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];if((a.y>y)!==(b.y>y))xs.push(a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y));}if(xs.length<2)return [];const lo=Math.min(...xs),hi=Math.max(...xs);return [{fraction,y:frame.y+frame.height*fraction,x:frame.x+(lo-left)/(right-left)*frame.width,width:(hi-lo)/(right-left)*frame.width}];});
 }
 return sections;
}
