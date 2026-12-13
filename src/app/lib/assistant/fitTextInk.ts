import type {DesignElement} from '../../components/builder/PrintStudioEditor';
import {outlineLettering} from '../editableLettering';
import {loadFontLibrary} from '../../components/builder/printsStudio/designLibrary';

/** Fit actual glyph ink, using the editor's row-fit and type-scale controls.
 * Text stays text; no screenshot or replacement outline is saved to the design. */
export async function fitTextInk(element:DesignElement):Promise<DesignElement>{
 if(element.type!=='text'||element.content.includes('\n')||element.textPath||(element.textCurveAmount??0)>0)return element;
 const target={x:element.x,y:element.y,width:element.width,height:element.height};
 let next={...element,fontSize:Math.max(4,target.height/.75),textStackFit:true,textInkFrame:true,autoWidth:false,autoHeight:false,textScaleX:100,textScaleY:100};
 const first=await outlineLettering(next,loadFontLibrary());
 if(!first.width||!first.height)throw new Error('The selected font has no visible lettering bounds.');
 next={...next,textScaleX:100*target.width/first.width,textScaleY:100*target.height/first.height};
 const fitted=await outlineLettering(next,loadFontLibrary());
 return {...next,x:target.x-((fitted.x??next.x)-next.x),y:target.y-((fitted.y??next.y)-next.y)};
}
