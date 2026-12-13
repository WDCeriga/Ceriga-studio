import svgpath from 'svgpath';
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
  // These paths are consumed as world-coordinate metadata, not rendered under
  // the fabric group's transform. Move the guides with their owning fabric.
  const guides=new Set(root.querySelectorAll('path[data-cuff-stitch-row],path[data-double-fold-row],path[data-neckline-boundary],path[data-technical-neck-ribs],path[data-technical-neck-rib-clip],path[data-upper-neck-clip]'));
  for(const guide of guides){guide.setAttribute('d',svgpath(guide.getAttribute('d')??'').transform(transform+' '+(guide.getAttribute('transform')??'')).toString());guide.removeAttribute('transform');}
  // Keep the original material-owning group first. A new outer group makes the
  // fabric painter mistake construction ink for the fabric and lose its texture.
  for(const node of Array.from(root.childNodes))if(node.nodeType===1){const child=node as Element;if(guides.has(child)||['defs','title','desc','metadata','style'].includes(child.localName))continue;child.setAttribute('transform',transform+' '+(child.getAttribute('transform')??''));}
  return new XMLSerializer().serializeToString(root);
 };
 const paintMask=(raw:string|undefined)=>{
  if(!raw||typeof DOMParser==='undefined')return raw;
  const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+raw+'</svg>','image/svg+xml');
  for(const path of doc.querySelectorAll('mask path[d],clipPath path[d]')){path.setAttribute('d',svgpath(path.getAttribute('d')??'').transform(transform+' '+(path.getAttribute('transform')??'')).toString());path.removeAttribute('transform');}
  return Array.from(doc.documentElement.children).map(el=>new XMLSerializer().serializeToString(el)).join('');
 };
 return layers.map(layer=>({...layer,svgRaw:wrap(layer.svgRaw),necklinePaintMask:paintMask(layer.necklinePaintMask),constructionMask:paintMask(layer.constructionMask),stitchMask:paintMask(layer.stitchMask),panellingClipSvgRaw:layer.panellingClipSvgRaw?wrap(layer.panellingClipSvgRaw):undefined}));
}
