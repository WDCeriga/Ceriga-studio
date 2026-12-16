import type {RequirementId} from '../../../shared/techPackIntake';
import type {DesignSpec,SpecDetails,SpecPoint,SpecMeasurement} from './designSpec';
export const emptySpecDetails=():SpecDetails=>({colours:[],fabrics:[],construction:{},labels:{},packaging:{},quantities:{}});
export function specDetails(doc:DesignSpec):SpecDetails{return {...emptySpecDetails(),...doc.details}}
export const measurementCode=(index:number)=>index<26?String.fromCharCode(65+index):String(index+1);
export function validSpecPoint(point:SpecPoint){return Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1}
export function measurementCaption(doc:DesignSpec,row:SpecMeasurement,index:number){const value=doc.baseSize?row.values[doc.baseSize]:row.sampleValue;return measurementCode(index)+(row.label?' · '+row.label:'')+(value?' · '+value+' '+doc.unit:'')}
export function designSpecSectionText(doc:DesignSpec,id:RequirementId){const d=specDetails(doc);let lines:string[]=[];
 if(id==='drawings')lines=doc.images.map(i=>i.view[0].toUpperCase()+i.view.slice(1)+' view: '+i.name);
 if(id==='measurements'&&doc.measurements.length)lines=[doc.measurements.length+' points of measure',doc.baseSize?'Base size: '+doc.baseSize:'Base size to confirm','Size range: '+doc.sizes.filter(Boolean).join(', '),'Unit: '+doc.unit];
 if(id==='artwork')lines=[...(doc.decorationSpecs||[]).map(s=>[s.description,s.method,s.size,s.placement].filter(Boolean).join(' / ')),...doc.artwork.filter(a=>a.included).map(a=>a.name+' / '+a.view+' / '+a.width+' x '+a.height+' px')];
 if(id==='colours')lines=d.colours.map(c=>[c.name||'Colour',c.hex,c.reference,c.parts?'Used on: '+c.parts:''].filter(Boolean).join(' / '));
 if(id==='materials')lines=d.fabrics.map(f=>[f.part,f.type,f.composition,f.gsm?f.gsm+' GSM':'',f.supplier?'Supplier: '+f.supplier:''].filter(Boolean).join(' / '));
 if(['construction','labels','packaging'].includes(id))lines=Object.entries(d[id as 'construction'|'labels'|'packaging']).filter(([,v])=>v.trim()).map(([k,v])=>k+': '+v);
 if(id==='quantities')lines=Object.entries(d.quantities).filter(([k,v])=>v.trim()&&(!k.startsWith('Size ')||doc.sizes.includes(k.slice(5)))).map(([key,value])=>key+': '+value);
 return [...lines,doc.fields[id].value].filter(Boolean).join('\n');
}
/** Clamp pointers to the original image, independent of screen size and zoom. */
export function normalisedSpecPoint(x:number,y:number,rect:{left:number;top:number;width:number;height:number}):SpecPoint{return{x:Math.max(0,Math.min(1,(x-rect.left)/Math.max(1,rect.width))),y:Math.max(0,Math.min(1,(y-rect.top)/Math.max(1,rect.height)))}}

/** Promote explicit extracted specifications into controls; no image-derived measurements or guessed colour codes. */
export function observedSpecDetails(doc:DesignSpec,id:RequirementId,value:string):SpecDetails{
 const details=specDetails(doc);
 if(id==='materials'&&!details.fabrics.length){const match=value.match(/(\d+(?:\.\d+)?)\s*(?:gsm|g\/m[²2])/i),composition=value.match(/\d+(?:\.\d+)?\s*%\s*(?:organic\s+|recycled\s+)?(?:cotton|polyester|elastane|spandex|wool|nylon|linen|viscose|silk|hemp|lyocell)/gi);const types=[['french terry','French terry'],['brushed fleece','Brushed fleece'],['waffle','Waffle knit'],['jersey','Jersey'],['rib knit','Rib knit'],['poplin','Poplin'],['twill','Twill'],['denim','Denim'],['mesh','Mesh']] as const;const type=types.find(([term])=>value.toLowerCase().includes(term))?.[1]||'';if(match||composition||type)details.fabrics=[{id:crypto.randomUUID(),part:'',type,composition:composition?.join(', ')||'',gsm:match?.[1]||'',supplier:''}]}
 if(id==='colours'&&!details.colours.length){const hexes=[...new Set(value.match(/#[0-9a-f]{6}\b/gi)||[])];details.colours=hexes.map(hex=>({id:crypto.randomUUID(),name:'',hex,reference:'',parts:''}));if(!hexes.length){const codes=value.match(/(?:Pantone\s*)?\d{2}-\d{4}(?:\s*TCX|\s*TPG)?/gi)||[];details.colours=codes.map(reference=>({id:crypto.randomUUID(),name:'',hex:'',reference,parts:''}))}}
 return details;
}

export function convertSpecUnits(doc:DesignSpec,next:'cm'|'in'):Partial<DesignSpec>{
 if(next===doc.unit)return{};const factor=next==='in'?1/2.54:2.54;const convert=(v:string)=>v.trim()&&Number.isFinite(Number(v))?String(Math.round(Number(v)*factor*100)/100):v;
 return{unit:next,measurements:doc.measurements.map(row=>{if(row.unitSnapshot?.unit===next)return{...row,values:{...row.unitSnapshot.values},tolerance:row.unitSnapshot.tolerance,sampleValue:row.unitSnapshot.sampleValue,unitSnapshot:undefined};return{...row,unitSnapshot:{unit:doc.unit,values:{...row.values},tolerance:row.tolerance,sampleValue:row.sampleValue},sampleValue:convert(row.sampleValue||''),values:Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,convert(v)])),tolerance:convert(row.tolerance)}})};
}

export function structuredSpecIssues(doc:DesignSpec){const d=specDetails(doc),issues:string[]=[];if(d.colours.some(c=>c.hex&&!/^#[0-9a-f]{6}$/i.test(c.hex)))issues.push('Check the colour hex values');if(d.fabrics.some(f=>f.gsm&&(!Number.isFinite(Number(f.gsm))||Number(f.gsm)<=0||Number(f.gsm)>2000)))issues.push('Check the fabric weights');if(d.quantities.Total?.trim()&&Number(d.quantities.Total)<=0)issues.push('Enter a positive target quantity');const quantities=doc.sizes.map(s=>d.quantities['Size '+s]).filter(v=>v?.trim());if([d.quantities.Total,...quantities].some(v=>v?.trim()&&(!Number.isInteger(Number(v))||Number(v)<0)))issues.push('Quantities must be whole numbers');if(d.quantities.Total&&quantities.length&&Number(d.quantities.Total)!==quantities.reduce((sum,v)=>sum+Number(v||0),0))issues.push('Size quantities do not match the target total');return issues}

export function garmentTypeName(value:string){const names:Record<string,string>={tshirt:'T-shirt',hoodie:'Hoodie',trousers:'Trousers',tanktop:'Tank top',other:''};return Object.hasOwn(names,value)?names[value]:value.trim()}
/** Family is only an internal compatibility tag; the customer's garment name is unrestricted. */
export function designGarmentFamily(name:string):DesignSpec['garment']{const n=name.toLowerCase();if(/hoodie|hooded (sweatshirt|top)/.test(n))return'hoodie';if(/tank|singlet|camisole/.test(n))return'tanktop';if(/trouser|pants|joggers?|shorts/.test(n))return'trousers';if(/t-?shirt|\btee\b/.test(n))return'tshirt';return'other'}

/** Values can be entered before sizing is decided; adopting a base never overwrites an existing value. */
export function setSpecBaseSize(doc:DesignSpec,baseSize:string):Partial<DesignSpec>{return{baseSize,measurements:doc.measurements.map(row=>{if(!baseSize||!row.sampleValue?.trim()||row.values[baseSize]?.trim())return row;return{...row,values:{...row.values,[baseSize]:row.sampleValue},sampleValue:undefined,unitSnapshot:undefined}})}}
