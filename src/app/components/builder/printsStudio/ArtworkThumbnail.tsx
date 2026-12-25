import {artworkEffectPadding} from '../../../lib/textEffectRendering';
import {resolveArtworkClips} from '../../../lib/artworkClipping';
import {LazyPatternPreview} from './LazyPatternPreview';
import {ArtworkSurfaceContext} from './ArtworkSurfaceContext';
import {memo,useMemo,useRef} from 'react';
import type {DesignElement} from '../PrintStudioEditor';
import {DesignGroupArtwork} from './DesignGroupArtwork';
import {ArtworkExportContext,ArtworkResolutionContext,ArtworkThumbnailContext} from './ArtworkResolutionContext';
import {GarmentPrintTextureContext,GarmentPatternReliefContext} from './GarmentPrintTexture';

/** The element alone, centred in a frame that holds it when turned. */
function framed(element:DesignElement,elements:DesignElement[]=[element],exporting=false){
 element=resolveArtworkClips(element,elements);
 const bleed=exporting?artworkEffectPadding(element):0;
 const clean=(item:DesignElement):DesignElement=>({...item,logoTrace:undefined,children:item.children?.map(clean)});
 const w=Math.max(1,element.width||1),h=Math.max(1,element.height||1),angle=(element.rotation||0)*Math.PI/180,width=Math.max(1,Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*h)+bleed*2,height=Math.max(1,Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*h)+bleed*2;
 return{id:'thumbnail-'+element.id,type:'group' as const,content:'thumbnail',x:0,y:0,width,height,rotation:0,groupSourceWidth:width,groupSourceHeight:height,children:[{...clean(element),x:width/2,y:height/2,width:w,height:h,hidden:false}]};
}

/**
 * The element drawn `size` pixels on its longest side for an exported picture, sharp at `ratio` times that.
 * Plain HTML on purpose: exports copy whatever is inside an SVG without its styles, which crops photos and empties effects.
 */
export function ArtworkPicture({element,size,ratio,elements=[element]}:{element:DesignElement;size:number;ratio:number;elements?:DesignElement[]}){
 const group=useMemo(()=>{const frame=framed(element,elements,true),scale=size/Math.max(frame.width,frame.height);return{...frame,width:frame.width*scale,height:frame.height*scale}},[element,size,elements]);
 return <div style={{width:group.width,height:group.height,position:'relative'}}>
  <ArtworkExportContext.Provider value={true}><ArtworkSurfaceContext.Provider value={null}><GarmentPrintTextureContext.Provider value={null}><GarmentPatternReliefContext.Provider value={null}><ArtworkResolutionContext.Provider value={ratio}>
   <DesignGroupArtwork element={group}/>
  </ArtworkResolutionContext.Provider></GarmentPatternReliefContext.Provider></GarmentPrintTextureContext.Provider></ArtworkSurfaceContext.Provider></ArtworkExportContext.Provider>
 </div>;
}

/** The last element that looked the same. Moving artwork changes only where it is, so its previews are not drawn again. */
function useSameLook(element:DesignElement){
 const last=useRef(element),keys=new Set([...Object.keys(last.current),...Object.keys(element)]) as Set<keyof DesignElement>;
 const same=element===last.current||[...keys].every(key=>key==='x'||key==='y'||last.current[key]===element[key]||key==='vectorEffects'&&JSON.stringify(last.current[key])===JSON.stringify(element[key]));
 if(!same)last.current=element;
 return last.current;
}
/** A contained, non-interactive rendering of the actual asset, including nested groups. */
export const ArtworkThumbnail=memo(function ArtworkThumbnail({element:given}:{element:DesignElement}){return <ArtworkThumbnailDrawing element={useSameLook(given)}/>;});
const ArtworkThumbnailDrawing=memo(function ArtworkThumbnailDrawing({element}:{element:DesignElement}){
 const preview=useMemo(()=>framed(element),[element]);
 return <div className="studio-artwork-thumbnail" data-artwork-thumbnail={element.type} role="img" aria-label={(element.layerName??(element.type==='text'?element.content:element.type))+' preview'}>
  <LazyPatternPreview><ArtworkThumbnailContext.Provider value={true}><svg viewBox={`0 0 ${preview.width} ${preview.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true"><foreignObject width={preview.width} height={preview.height}>
   <div style={{width:preview.width,height:preview.height,pointerEvents:'none'}}>
    <ArtworkSurfaceContext.Provider value={null}><GarmentPrintTextureContext.Provider value={null}><GarmentPatternReliefContext.Provider value={null}><ArtworkResolutionContext.Provider value={1}>
     <DesignGroupArtwork element={preview}/>
    </ArtworkResolutionContext.Provider></GarmentPatternReliefContext.Provider></GarmentPrintTextureContext.Provider></ArtworkSurfaceContext.Provider>
   </div>
  </foreignObject></svg></ArtworkThumbnailContext.Provider></LazyPatternPreview>
 </div>;
});
