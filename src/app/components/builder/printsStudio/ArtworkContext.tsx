import type {PartFrame} from '../../../lib/garmentEditReflow';
import {createContext,useContext,useMemo,useRef,type ReactNode} from 'react';
import type {DesignElement} from '../PrintStudioEditor';
import type {ArtworkSlotOverrides} from '../../../lib/artworkColourSlots';
type ArtworkContextValue={/** Remembers which side of the garment each print is on. */onArtworkFaces?:(faces:Record<string,'inside'|'outside'>)=>void;layoutKey?:string;onGarmentFrames?:(side:'front'|'back',key:string,frames:Record<string,PartFrame>,contains:(id:string,x:number,y:number)=>boolean)=>void;sourceElements:DesignElement[];overrides:ArtworkSlotOverrides;colourwayId?:string;onOverrides:(overrides:ArtworkSlotOverrides)=>void;onSelectArtwork:(id:string|null)=>void};
const Context=createContext<ArtworkContextValue|null>(null);
export function ArtworkProvider({children,sourceElements,overrides,colourwayId,onOverrides,onSelectArtwork,layoutKey,onGarmentFrames,onArtworkFaces}:ArtworkContextValue&{children:ReactNode}){
 const handlers=useRef({onOverrides,onSelectArtwork,onGarmentFrames,onArtworkFaces});handlers.current={onOverrides,onSelectArtwork,onGarmentFrames,onArtworkFaces};
 const value=useMemo<ArtworkContextValue>(()=>({sourceElements,overrides,colourwayId,layoutKey,onGarmentFrames:(...args)=>handlers.current.onGarmentFrames?.(...args),onArtworkFaces:faces=>handlers.current.onArtworkFaces?.(faces),onOverrides:next=>handlers.current.onOverrides(next),onSelectArtwork:id=>handlers.current.onSelectArtwork(id)}),[sourceElements,overrides,colourwayId,layoutKey]);
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useArtwork=()=>useContext(Context);
export function useCanonicalArtworkElements(elements:DesignElement[],enabled=true){const context=useArtwork();return useMemo(()=>enabled&&context?elements.map(element=>context.sourceElements.find(source=>source.id===element.id)??element):elements,[elements,enabled,context?.sourceElements]);}
