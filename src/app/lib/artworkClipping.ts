import type {CSSProperties} from 'react';
import type {DesignElement} from '../components/builder/PrintStudioEditor';import type {ShapePath} from './shapeGeometry';import {shapePathData} from './shapeGeometry';import {shapeWorldPath,mapShapePath} from './artworkPathOperations';import {textWorldPath} from './textOutlines';
/** Where this artwork is hidden: the shape of every object named here, with an optional gap around it. */
export type ArtworkCutOut={ids:string[];gap?:number};
type Point={x:number;y:number};
function parentPoint(group:DesignElement,p:Point){const x=(p.x/(group.groupSourceWidth??group.width)-.5)*group.width*(group.flipHorizontal?-1:1),y=(p.y/(group.groupSourceHeight??group.height)-.5)*group.height*(group.flipVertical?-1:1),a=group.rotation*Math.PI/180;return{x:group.x+x*Math.cos(a)-y*Math.sin(a),y:group.y+x*Math.sin(a)+y*Math.cos(a)}};
export function vectorPaths(element:DesignElement,regionKey?:string):ShapePath[]{if(element.type==='shape'||element.type==='customArea')return[shapeWorldPath(element)];if(element.type==='text'){const words=textWorldPath(element);return words?[words]:[];}if(element.type!=='group')return[];const children=regionKey?element.children?.filter(child=>child.logoTraceRegion?.key===regionKey):element.logoTrace?element.children?.filter(child=>child.logoTraceRegion?.key==='silhouette'||child.logoTraceRegion?.key.startsWith('silhouette-')):element.children?.filter(child=>!child.hidden);return(children??[]).flatMap(child=>vectorPaths(child).map(path=>mapShapePath(path,p=>parentPoint(element,p))));}
export function artworkClipPaths(element:DesignElement,elements:DesignElement[]):ShapePath[]{const ids=element.clipToArtworkIds?.length?element.clipToArtworkIds:element.clipToArtworkId?[element.clipToArtworkId]:[];if(!ids.length)return element.artworkClipPaths??[];return localPaths(element,elements,ids,element.clipToRegionKey);}
function localPaths(element:DesignElement,elements:DesignElement[],ids:string[],region?:string):ShapePath[]{const sources=ids.map(id=>elements.find(candidate=>candidate.id===id&&candidate.id!==element.id)).filter(Boolean) as DesignElement[],a=-element.rotation*Math.PI/180;return sources.flatMap(source=>vectorPaths(source,ids.length===1?region:undefined)).map(path=>mapShapePath(path,p=>{const x=p.x-element.x,y=p.y-element.y;return{x:x*Math.cos(a)-y*Math.sin(a)+element.width/2,y:x*Math.sin(a)+y*Math.cos(a)+element.height/2}}));}
/** The holes other artwork makes in this one, in this artwork's own box. */
export const artworkCutPaths=(element:DesignElement,elements:DesignElement[]):ShapePath[]=>[...underCrossing(element,elements),...(element.cutOut?.ids.length?localPaths(element,elements,element.cutOut.ids):element.artworkCutPaths??[])];
/** A hole that stops short of its outline by `inset`. */
type HolePath=ShapePath&{inset?:number};
const holeInset=(path:ShapePath)=>(path as HolePath).inset;
/** Artwork whose crossing has its own colour, when its old ink would only show as a rim round the soft edges of that colour. */
export const hiddenUnderCrossing=(element:DesignElement,elements:DesignElement[]):string[]=>elements.flatMap(piece=>{
 const link=piece.overlapOf;if(!link||piece.hidden||(piece.opacity??100)<100||link.a!==element.id&&link.b!==element.id)return[];
 const other=elements.find(item=>item.id===(link.a===element.id?link.b:link.a));
 // The smaller object on top is the one that reads as lying on the other; a big one keeps its ink so its specks stay its own colour.
 return other&&!other.hidden&&(other.opacity??100)===100&&!other.cutOut?.ids.includes(element.id)&&elements.findIndex(item=>item.id===element.id)>elements.indexOf(other)&&element.width*element.height<other.width*other.height?[other.id]:[];
});
function underCrossing(element:DesignElement,elements:DesignElement[]):HolePath[]{
 const others=hiddenUnderCrossing(element,elements);if(!others.length)return[];
 const effects=(element.type==='text'?element.textEffects:element.shapeEffects)??[],soft=Math.max(0,...effects.filter(effect=>effect.enabled&&effect.type==='misprint').map(effect=>Number(effect.settings.softness)||0));
 return localPaths(element,elements,others).map(path=>({...path,inset:.75+soft*1.5}));
}
/** Black where artwork is hidden, for a mask that starts white. */
export const holeSvg=(paths:ShapePath[],gap=0)=>[...paths].sort((a,b)=>(holeInset(b)??0)-(holeInset(a)??0)).map(path=>{const inset=holeInset(path),d=shapePathData(path),rule=path.fillRule??'evenodd',line=(ink:string,width:number)=>` stroke="${ink}" stroke-width="${width*2}" stroke-linejoin="round"`;return `<path d="${d}" fill="black" fill-rule="${rule}"${inset?line('white',inset):gap>0?line('black',gap):''}/>`;}).join('');
/** Room round the box, so soft edges, outlines and shadows outside it are not lost with the hole. */
const BLEED=80;
export function artworkClipStyle(element:DesignElement,elements:DesignElement[]):CSSProperties|undefined{const paths=artworkClipPaths(element,elements),holes=artworkCutPaths(element,elements);
 if(holes.length){const w=element.width+BLEED*2,h=element.height+BLEED*2,gap=element.cutOut?.gap??0,inner=paths.length?paths.map(path=>`<path d="${shapePathData(path)}" fill="white" fill-rule="${path.fillRule??'evenodd'}"/>`).join(''):`<rect x="${-BLEED}" y="${-BLEED}" width="${w}" height="${h}" fill="white"/>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-BLEED} ${-BLEED} ${w} ${h}"><defs><mask id="c" maskUnits="userSpaceOnUse" x="${-BLEED}" y="${-BLEED}" width="${w}" height="${h}"><rect x="${-BLEED}" y="${-BLEED}" width="${w}" height="${h}" fill="white"/>${holeSvg(holes,gap)}</mask></defs><g mask="url(#c)">${inner}</g></svg>`;
  return{maskImage:`url("data:image/svg+xml,${encodeURIComponent(svg)}")`,maskSize:`${w}px ${h}px`,maskPosition:'center',maskRepeat:'no-repeat',margin:-BLEED,padding:BLEED,boxSizing:'border-box',width:`calc(100% + ${BLEED*2}px)`,height:`calc(100% + ${BLEED*2}px)`};}
 if(!paths.length)return undefined;const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${element.width} ${element.height}" preserveAspectRatio="none">${paths.map(path=>`<path d="${shapePathData(path)}" fill="white" fill-rule="${path.fillRule??'evenodd'}"/>`).join('')}</svg>`;return{maskImage:`url("data:image/svg+xml,${encodeURIComponent(svg)}")`,maskSize:'100% 100%',maskRepeat:'no-repeat'};}

/** Freeze sibling-linked clipping into local paths before exporting an individual asset. */
export function resolveArtworkClips(element:DesignElement,elements:DesignElement[]):DesignElement{const holes=artworkCutPaths(element,elements);return {...element,...(holes.length?{artworkCutPaths:holes,cutOut:{ids:[],gap:element.cutOut?.gap}}:{}),artworkClipPaths:artworkClipPaths(element,elements),clipToArtworkId:undefined,clipToArtworkIds:undefined,children:element.children?.map(child=>resolveArtworkClips(child,element.children!))};}
