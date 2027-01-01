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
/** The collar keeps a clear strip around it where no thread shows, so a neck row sits just past it on the body. */
export function clearNeckRows(rows:P[][],layers:ResolvedGarmentLayer[]):P[][]{
 const neck=layers.find(l=>l.id==='neck'),collar=neck?fabricRings(neck.svgRaw).sort((a,b)=>Math.abs(signedArea(b))-Math.abs(signedArea(a)))[0]:undefined;
 if(!collar?.length)return rows;
 const middle={x:collar.reduce((n,p)=>n+p.x,0)/collar.length,y:Math.min(...collar.map(p=>p.y))},away=(row:P[])=>row.reduce((n,p)=>n+Math.hypot(p.x-middle.x,p.y-middle.y),0)/(row.length||1);
 return rows.map(row=>{
  if(row.length<3)return row;
  const shift=(inset:number)=>insetConstructionRow(row,()=>false,inset),out=away(shift(10))>away(shift(-10))?1:-1;
  for(let inset=15;inset<=95;inset+=6)if(shift((inset-13)*out).filter(p=>pointInLoop(p,collar)).length<row.length*.08)return shift(inset*out);
  return row;
 });
}
export function constructionStitchRows(layers:ResolvedGarmentLayer[]):StitchGeometry['rows']{
 const trouserStitches=layers.find(layer=>layer.svgRaw.includes('data-trouser-stitch-region'));
 if(trouserStitches){
  const rows:StitchGeometry['rows']={neckline:[],shoulder:[],armhole:[],sleeve:[],undersleeve:[],side:[],bottom:[],hood:[],hoodSeam:[],pocket:[]};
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
  rows.neckline=clearNeckRows(rows.neckline,layers);
  return rows;
 }
 const hoodieStitches = layers.find(layer => layer.id === 'bodyStitching' && layer.svgRaw.includes('data-hoodie-stitch-region'));
 if (hoodieStitches) {
  const rows: StitchGeometry['rows'] = { neckline: [], shoulder: [], armhole: [], sleeve: [], undersleeve: [], side: [], bottom: [], hood: [], hoodSeam: [], pocket: [] };
  for (const region of ['armhole', 'sleeve', 'bottom'] as const) rows[region] = attachment(hoodieStitches, `[data-hoodie-stitch-region="${region}"]`);
  return rows;
 }
 const rows=straightSleeveStitches(layers,regularStitchRows(layers));
 const body=layers.find(l=>l.id==='base'),neck=layers.find(l=>l.id==='neck');if(!body)return rows;
 const rings=fabricRings(body.svgRaw).sort((a,b)=>Math.abs(signedArea(b))-Math.abs(signedArea(a))),outline=rings[0];if(!outline)return rows;
 const contains=(p:P)=>pointInLoop(p,outline)&&!rings.slice(1).some(r=>pointInLoop(p,r));
 rows.neckline=clearNeckRows(rows.neckline,layers);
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
/**
 * Seams this garment has but leaves plain: the hood, its centre seam, the neck join, shoulders, sides and pocket.
 * They are read from the garment's own panels, so they follow every fit and size.
 */
export function extraStitchRows(layers:ResolvedGarmentLayer[],rows:StitchGeometry['rows']):Partial<StitchGeometry['rows']>{
 const ring=(id:string)=>{const layer=layers.find(l=>l.id===id);return layer?fabricRings(layer.svgRaw).sort((a,b)=>Math.abs(signedArea(b))-Math.abs(signedArea(a)))[0]??[]:[];};
 const out:Partial<StitchGeometry['rows']>={},put=(region:keyof StitchGeometry['rows'],found:P[][])=>{const kept=found.filter(row=>row.length>2);if(kept.length&&!rows[region]?.length)out[region]=kept;};
 const box=(points:P[])=>({minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),minY:Math.min(...points.map(p=>p.y)),maxY:Math.max(...points.map(p=>p.y))});
 const inside=(points:P[])=>(p:P)=>pointInLoop(p,points);
 if(layers.some(l=>l.svgRaw.includes('data-trouser-stitch-region')))return out;
 const body=ring('base'),hood=ring('hood'),neck=hood.length?hood:ring('neck');
 if(hood.length){
  // Around the face opening, on the hood cloth rather than in the opening.
  const face=ring('hoodLining').length?ring('hoodLining'):ring('hoodInterior');
  if(face.length>4){const hole=inside(face);
   const round=insetConstructionRow([...face,face[0]],p=>!hole(p),17);
   // Where the outline has a nick or doubles back, the offset line folds over itself: keep only points a full seam away from the edge.
   const away=(p:P)=>Math.min(...face.map((a,i)=>{const b=face[(i+1)%face.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);}));
   const clean=round.slice(0,-1).filter(p=>!hole(p)&&away(p)>15.5).reduce<P[]>((kept,p)=>{const last=kept[kept.length-1];return last&&Math.hypot(p.x-last.x,p.y-last.y)<6?kept:[...kept,p];},[]);
   while(clean.length>3&&Math.hypot(clean[0].x-clean[clean.length-1].x,clean[0].y-clean[clean.length-1].y)<6)clean.pop();
   if(clean.length>2)put('hood',[[...clean,clean[0]]]);}
  const outline=layers.find(l=>l.id==='outline');
  if(outline){const centre=attachment(outline,'path').filter(row=>{const b=box(row);return b.maxX-b.minX<14&&Math.abs((b.minX+b.maxX)/2-1024)<14&&b.maxY-b.minY>40;});
   put('hoodSeam',centre.flatMap(row=>[row.map(p=>({x:p.x-11,y:p.y})),row.map(p=>({x:p.x+11,y:p.y}))]));}
 }
 if(neck.length&&body.length){
  // The lower edge of the hood or neckband, from one shoulder to the other.
  const pick=(score:(p:P)=>number)=>neck.reduce((best,p,i)=>score(p)>score(neck[best])?i:best,0),left=pick(p=>p.y*.9-p.x),right=pick(p=>p.y*.9+p.x);
  const walk=(from:number,to:number)=>{const row:P[]=[];for(let i=from;;i=(i+1)%neck.length){row.push(neck[i]);if(i===to)break;}return row;};
  const a=walk(left,right),b=walk(right,left).reverse(),low=(row:P[])=>row.reduce((sum,p)=>sum+p.y,0)/row.length,join=low(a)>low(b)?a:b,cloth=inside(neck);
  put('neckline',[insetConstructionRow(join,p=>!cloth(p),13)]);
  const b2=box(body),edges=(y:number)=>{const xs:number[]=[];body.forEach((p,i)=>{const q=body[(i+1)%body.length];if((p.y>y)!==(q.y>y))xs.push(p.x+(y-p.y)*(q.x-p.x)/(q.y-p.y));});return xs;};
  const arm=rows.armhole.filter(row=>row.length),hem=ring('bodyHem');
  if(arm.length){
   const top=Math.max(...arm.flat().map(p=>p.y))+6,bottom=(hem.length?Math.min(box(hem).minY,b2.maxY):rows.bottom[0]?.length?Math.min(...rows.bottom[0].map(p=>p.y)):b2.maxY)-10,sides:P[][]=[[],[]];
   for(let y=top;y<=bottom;y+=9){const xs=edges(y);if(xs.length){sides[0].push({x:Math.min(...xs)+14,y});sides[1].push({x:Math.max(...xs)-14,y});}}
   put('side',sides);
   const neckBox=box(join),shoulders=[-1,1].map(side=>{
    const starts=arm.map(row=>row.reduce((high,p)=>p.y<high.y?p:high)).filter(p=>Math.sign(p.x-1024)===side)[0];if(!starts)return[];
    const from=side<0?starts.x+10:neckBox.maxX+8,to=side<0?neckBox.minX-8:starts.x-10,row:P[]=[];
    for(let x=from;x<=to;x+=7){const ys:number[]=[];body.forEach((p,i)=>{const q=body[(i+1)%body.length];if((p.x>x)!==(q.x>x))ys.push(p.y+(x-p.x)*(q.y-p.y)/(q.x-p.x));});if(ys.length)row.push({x,y:Math.min(...ys)+13});}
    return row;});
   put('shoulder',shoulders);
  }
 }
 const pocket=layers.find(l=>l.id==='hoodiePocketStitching');
 if(pocket)put('pocket',attachment(pocket,'path').map(row=>row));
 return out;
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
