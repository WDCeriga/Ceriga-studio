import type {SpecColour} from './designSpec';
/** Display-only approximations. Never write these back as a dye/physical colour specification. */
const NAMED:Record<string,string>={'olive green':'#59613d','olive':'#59613d','forest green':'#304c3d','sage green':'#9ba88f','sage':'#9ba88f','khaki':'#928765','moss':'#65734a','bottle green':'#244c3c','emerald':'#14785e','green':'#50724b','navy blue':'#263a52','navy':'#263a52','denim blue':'#58778e','sky blue':'#9dc5d9','blue':'#496c94','burgundy':'#713f48','wine':'#713f48','maroon':'#713f48','brick red':'#a14f41','red':'#ae3f3c','dusty pink':'#bf9097','pink':'#d99da9','lavender':'#b4a4c7','purple':'#795b87','mustard':'#b69a48','yellow':'#e0c65d','orange':'#c47e49','rust':'#a95b40','terracotta':'#b6755c','camel':'#b2946a','beige':'#c9bba1','sand':'#c9bba1','cream':'#eee6d4','ivory':'#f1ecde','off white':'#efede4','white':'#f7f6f0','charcoal':'#424542','grey':'#969995','gray':'#969995','black':'#252623','chocolate':'#594239','brown':'#806650','silver':'#bfc4c6','gold':'#ba9b57','copper':'#b07858','bronze':'#8c704a'};
export function designSpecColourPreview(colour:Pick<SpecColour,'hex'|'name'>){
 const explicit=/^#[0-9a-f]{6}$/i.test(colour.hex),name=colour.name.toLowerCase().replace(/[-_]/g,' ').replace(/\s+/g,' ').trim();
 const key=Object.keys(NAMED).sort((a,b)=>b.length-a.length).find(key=>new RegExp('(?:^|\\s)'+key+'(?:\\s|$)').test(name));
 const hex=explicit?colour.hex:key?NAMED[key]:undefined;
 const metallic=key&&['silver','gold','copper','bronze'].includes(key);
 const background=hex?(metallic?`linear-gradient(125deg,${hex} 0%,#f2f1e9 42%,${hex} 62%,${hex} 100%)`:hex):'repeating-conic-gradient(#ededE7 0 25%,#fafaf7 0 50%) 0 / 12px 12px';
 return{hex,background,approximate:!explicit&&Boolean(hex)};
}
