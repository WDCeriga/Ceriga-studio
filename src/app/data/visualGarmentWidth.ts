import type {ResolvedGarmentLayer} from './garmentSvgCatalog';

/** Visual pattern proportion, independent of body length and finished measurements.
 * One shared affine map keeps every shoulder join, cuff and neckline registered. */
export function withVisualGarmentWidth(layers:ResolvedGarmentLayer[],percent=0):ResolvedGarmentLayer[]{
 const scale=1+Math.max(-20,Math.min(25,percent))/100;
 if(scale===1)return layers;
 const transform=`translate(${1024*(1-scale)} 0) scale(${scale} 1)`;
 const wrap=(raw:string)=>{
  if(typeof DOMParser==='undefined')return raw;
  const doc=new DOMParser().parseFromString(raw,'image/svg+xml'),root=doc.documentElement;
  root.setAttribute('data-visual-width',String(percent));
  // Keep the original material-owning group first. A new outer group makes the
  // fabric painter mistake construction ink for the fabric and lose its texture.
  for(const node of Array.from(root.childNodes))if(node.nodeType===1){const child=node as Element;if(['defs','title','desc','metadata','style'].includes(child.localName))continue;child.setAttribute('transform',transform+' '+(child.getAttribute('transform')??''));}
  return new XMLSerializer().serializeToString(root);
 };
 return layers.map(layer=>({...layer,svgRaw:wrap(layer.svgRaw),panellingClipSvgRaw:layer.panellingClipSvgRaw?wrap(layer.panellingClipSvgRaw):undefined}));
}
