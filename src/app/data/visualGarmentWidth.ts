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
  // Use standard XML DOM traversal in both browsers and the CI XML parser.
  const guideAttributes=['data-cuff-stitch-row','data-double-fold-row','data-neckline-boundary','data-technical-neck-ribs','data-technical-neck-rib-clip','data-upper-neck-clip'];
  const guides=new Set(Array.from(root.getElementsByTagName('*')).filter(path=>path.localName==='path'&&guideAttributes.some(name=>path.hasAttribute(name))));
  for(const guide of guides){guide.setAttribute('d',svgpath(guide.getAttribute('d')??'').transform(transform+' '+(guide.getAttribute('transform')??'')).toString());guide.removeAttribute('transform');}
  // Keep the original material-owning group first. A new outer group makes the
  // fabric painter mistake construction ink for the fabric and lose its texture.
  for(const node of Array.from(root.childNodes))if(node.nodeType===1){const child=node as Element;if(guides.has(child)||['defs','title','desc','metadata','style'].includes(child.localName))continue;child.setAttribute('transform',transform+' '+(child.getAttribute('transform')??''));}
  return new XMLSerializer().serializeToString(root);
 };
 const paintMask=(raw:string|undefined)=>{
  if(!raw||typeof DOMParser==='undefined')return raw;
  const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+raw+'</svg>','image/svg+xml');
  for(const path of Array.from(doc.getElementsByTagName('*')).filter(path=>{if(path.localName!=='path'||!path.hasAttribute('d'))return false;for(let parent=path.parentNode;parent&&parent.nodeType===1;parent=parent.parentNode){if(['mask','clipPath'].includes((parent as Element).localName))return true;}return false;})){path.setAttribute('d',svgpath(path.getAttribute('d')??'').transform(transform+' '+(path.getAttribute('transform')??'')).toString());path.removeAttribute('transform');}
  return Array.from(doc.documentElement.childNodes).filter(node=>node.nodeType===1).map(el=>new XMLSerializer().serializeToString(el)).join('');
 };
 // Points of measure sit on the seams, so they move with them.
 const moved=(p?:{x:number;y:number})=>p?{x:1024+(p.x-1024)*scale,y:p.y}:p;
 return layers.map(layer=>({...layer,...(layer.measurementShoulder?{measurementShoulder:moved(layer.measurementShoulder)}:{}),...(layer.measurementUnderarm?{measurementUnderarm:moved(layer.measurementUnderarm)}:{}),svgRaw:wrap(layer.svgRaw),necklinePaintMask:paintMask(layer.necklinePaintMask),constructionMask:paintMask(layer.constructionMask),stitchMask:paintMask(layer.stitchMask),panellingClipSvgRaw:layer.panellingClipSvgRaw?wrap(layer.panellingClipSvgRaw):undefined}));
}
