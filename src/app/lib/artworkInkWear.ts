import {precisionGeometryChanged} from './svgPrecision';
import type {DesignElement} from '../components/builder/PrintStudioEditor';
import {isFabricArtwork} from './artworkProduction';
export const canUseInkWear=(element:DesignElement)=>element.type!=='distress'&&!isFabricArtwork(element);
/** Text, shapes and brush drawings already render their own native effects. */
export const usesOuterInkFade=(element:DesignElement)=>canUseInkWear(element)&&(Boolean(element.svgPrecision&&!precisionGeometryChanged(element))||!['text','shape','drawing'].includes(element.type));
export const artworkInkFades=(element:DesignElement)=>(element.type==='text'?element.textEffects:element.shapeEffects)?.filter(effect=>effect.type==='faded'&&effect.enabled&&effect.intensity>0)??[];
export const hasArtworkInkWear=(element:DesignElement)=>Boolean(element.inkWear?.length||artworkInkFades(element).length);
