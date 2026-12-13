import svgpath from 'svgpath';
import {fabricRings,regularStitchRows,straightSleeveStitches} from './regularConstruction';
import {shoulderFabricGeometry,shoulderGeometryPath} from './tshirtShoulderGeometry';
import {flattenPathContours,pointInLoop,signedArea} from '../features/panelling/panellingGeometry';
import type {ResolvedGarmentLayer} from './garmentSvgCatalog';
import type {StitchGeometry} from './tshirtStitching';
import { stablePolygonUnion } from '../lib/stablePolygonUnion';
type P={x:number;y:number};
/** Offset from the seam towards its owning fabric, rather than shifting every curve horizontally. */
export function insetConstructionRow(row:P[],contains:(p:P)=>boolean,inset=14):P[]{
 const candidates=row.map((p,i)=>{const a=row[Math.max(0,i-1)],b=row[Math.min(row.length-1,i+1)],length=Math.hypot(b.x-a.x,b.y-a.y)||1;
 const normal={x:-(b.y-a.y)/length*inset,y:(b.x-a.x)/length*inset};
 return [{x:p.x+normal.x,y:p.y+normal.y},{x:p.x-normal.x,y:p.y-normal.y}];
 });
 // Tracing overlaps can contain both candidates near the shoulder. Pick the owning
 // side once for the entire seam, never flip the thread to the other side mid-row.
 const scores=[0,0];for(const pair of candidates)pair.forEach((p,i)=>{if(contains(p))scores[i]++});
 const side=scores[1]>scores[0]?1:0;
 return candidates.map(pair=>pair[side]);
}
export function flattenConstructionSeam(d:string):P[]{
 const normalized=svgpath(d).abs().unshort().unarc();let end:P|undefined;
 normalized.iterate(segment=>{const v=segment.slice(1) as number[];if(['M','L','C','Q'].includes(segment[0]))end={x:v[v.length-2],y:v[v.length-1]};else if(segment[0]==='H'&&end)end={...end,x:v[0]};else if(segment[0]==='V'&&end)end={...end,y:v[0]};});
 if(!end)return[];
 const contour=flattenPathContours(normalized.toString()+'Z',4)[0]??[];
 const last=contour.findIndex(p=>Math.hypot(p.x-end!.x,p.y-end!.y)<.001);
 return last<0?[]:contour.slice(0,last+1);
}
function attachment(layer:ResolvedGarmentLayer,selector='[data-sleeve-join]'):P[][]{
 const root=new DOMParser().parseFromString(layer.svgRaw,'image/svg+xml').documentElement;
 return Array.from(root.querySelectorAll(selector)).flatMap(p=>{
  const transforms:string[]=[];for(let el:Element|null=p;el&&el!==root;el=el.parentElement)if(el.hasAttribute('transform'))transforms.unshift(el.getAttribute('transform')!);
  const d = svgpath(p.getAttribute('d')??'').abs().transform(transforms.join(' ')).toString();
  return d.split(/(?=M)/).filter(Boolean).map(flattenConstructionSeam).filter(row => row.length > 1);
 });
}
export function constructionStitchRows(layers:ResolvedGarmentLayer[]):StitchGeometry['rows']{
 const trouserStitches=layers.find(layer=>layer.svgRaw.includes('data-trouser-stitch-region'));
 if(trouserStitches){
  const rows:StitchGeometry['rows']={neckline:[],shoulder:[],armhole:[],sleeve:[],undersleeve:[],side:[],bottom:[]};
  const root=new DOMParser().parseFromString(trouserStitches.svgRaw,'image/svg+xml');
  for(const region of ['neckline','armhole','side','bottom'] as const){
   rows[region]=Array.from(root.querySelectorAll(`[data-trouser-stitch-region="${region}"]`)).flatMap(path=>{
    const transforms:string[]=[];
    for(let node:Element|null=path;node&&node!==root.documentElement;node=node.parentElement){
     const transform=node.getAttribute('transform');
     if(transform)transforms.unshift(transform);
    }
    const drawing=svgpath(path.getAttribute('d')??'').abs().transform(transforms.join(' ')).toString();
    return flattenPathContours(drawing,4,true).filter(row=>row.length>1);
   });
  }
  return rows;
 }
 const hoodieStitches = layers.find(layer => layer.id === 'bodyStitching' && layer.svgRaw.includes('data-hoodie-stitch-region'));
 if (hoodieStitches) {
  const rows: StitchGeometry['rows'] = { neckline: [], shoulder: [], armhole: [], sleeve: [], undersleeve: [], side: [], bottom: [] };
  for (const region of ['armhole', 'sleeve', 'bottom'] as const) rows[region] = attachment(hoodieStitches, `[data-hoodie-stitch-region="${region}"]`);
  return rows;
 }
 const rows=straightSleeveStitches(layers,regularStitchRows(layers));
 const body=layers.find(l=>l.id==='base'),neck=layers.find(l=>l.id==='neck');if(!body)return rows;
 const rings=fabricRings(body.svgRaw).sort((a,b)=>Math.abs(signedArea(b))-Math.abs(signedArea(a))),outline=rings[0];if(!outline)return rows;
 const contains=(p:P)=>pointInLoop(p,outline)&&!rings.slice(1).some(r=>pointInLoop(p,r));
 const attachments=layers.filter(l=>['sleeveLeft','sleeveRight'].includes(l.id)).flatMap(layer=>attachment(layer));
 const armholeEdges=attachments.length?attachments:attachment(body,'[data-armhole-edge]');
 if(armholeEdges.length)rows.armhole=armholeEdges.map(row=>insetConstructionRow(row,contains));
 if(layers.some(l=>l.svgRaw.includes('data-shoulder-construction="true"')))rows.shoulder=[];
 else if(neck&&attachments.length){
  const neckPoints=fabricRings(neck.svgRaw).flat();if(!neckPoints.length)return rows;const left=Math.min(...neckPoints.map(p=>p.x)),right=Math.max(...neckPoints.map(p=>p.x));
  rows.shoulder=attachments.map(row=>{
   const cap=row[0],start=cap.x<1024?cap.x+22:right+18,end=cap.x<1024?left-18:cap.x-22,edge:P[]=[];
   for(let x=start;Number.isFinite(x)&&x<=end&&x<=2048;x+=6){const ys:number[]=[];for(let i=0;i<outline.length;i++){const a=outline[i],b=outline[(i+1)%outline.length];if((a.x>x)!==(b.x>x))ys.push(a.y+(x-a.x)*(b.y-a.y)/(b.x-a.x));}if(ys.length)edge.push({x,y:Math.min(...ys)});}
   return insetConstructionRow(edge,contains);
  }).filter(row=>row.length>1);
 }
 return rows;
}
const masks=new Map<string,string>();
/** An inward clearance protects every external edge even for heavy triple/zigzag stitching. */
export function clipConstructionStitches(markup:string,layers:ResolvedGarmentLayer[],prefix:string):string{
 if(!markup)return markup;
 const solids=layers.filter(l=>l.kind==='solid'&&!l.id.toLowerCase().includes('pocket'));
 const key=solids.map(l=>l.id+l.svgRaw).join('|');let fabric=masks.get(key);
 if(!fabric){
  const geometries=solids.map(l=>shoulderFabricGeometry(l.svgRaw)).filter(g=>g.length);
  if(!geometries.length)return markup;
  try {
   const united = stablePolygonUnion(...geometries);
   if (!united.length) return markup;
   fabric = `<path d="${shoulderGeometryPath(united)}" fill="white" fill-rule="evenodd" stroke="black" stroke-width="10" stroke-linejoin="round"/>`;
  } catch {
   // Keep thread clipped to fabric if an uploaded contour cannot be unioned.
   fabric=geometries.map(g=>`<path d="${shoulderGeometryPath(g)}" fill="white" fill-rule="evenodd"/>`).join('');
  }
  masks.set(key,fabric);if(masks.size>24)masks.delete(masks.keys().next().value!);
 }
 const id=prefix+'-fabric-clearance';
 const definitions=`<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">${fabric}</mask></defs>`;
 // Fold rows already have an exact band clip. Eroding them again shortens both ends
 // and can erase an entire row on a shallow cuff. Other seams retain edge clearance.
 if(markup.includes('data-stitch-region='))return markup.replace(/(<svg[^>]*>)/,'$1'+definitions).replace(/<g ([^>]*data-stitch-region=[^>]*)>/g,(tag,attributes:string)=>/data-hem-stitch="(?:bodyHem|sleeveHem(?:Left|Right)|underlayerHem(?:Left|Right))"/.test(attributes)?tag:`<g mask="url(#${id})" ${attributes}>`);
 return markup.replace(/(<svg[^>]*>)/,'$1'+definitions+`<g mask="url(#${id})">`).replace(/<\/svg>\s*$/,'</g></svg>');
}
