/** Shared coordinate frame for manual drops, AI patterns and lining exclusions. */
export function garmentPatternViewport(width:number,height:number){const padding=Math.ceil(Math.max(width,height)/4);return {padding,width:width+padding*2,height:height+padding*2,offsetX:-padding,offsetY:-padding};}
/** Paths may inherit fill=none from construction groups. An omitted local fill is not evidence of fabric. */
export function inheritedSvgFill(shape:{style?:{fill?:string};getAttribute:(name:string)=>string|null;parentElement?:any}):string {
 for(let node:any=shape;node;node=node.parentElement){const fill=node.style?.fill||node.getAttribute('fill');if(fill)return fill;}
 return 'black';
}
