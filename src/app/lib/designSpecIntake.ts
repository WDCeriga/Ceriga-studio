import {designSpecSectionText} from './designSpecStructured';
import {type TechPackDraft} from '../../../shared/techPackIntake';
import type {DesignSpec} from './designSpec';
/** Customer-entered specifications move to the existing intake as answers, never as AI evidence. */
export function designSpecIntakeDraft(doc:DesignSpec,filename:string):TechPackDraft{
 const styleId='style-1';
 const answers:TechPackDraft['answers']={};const put=(key:string,text:string,choice:'provided'|'not_applicable'='provided')=>{if(text.trim())answers[styleId+'.'+key]={choice,text,confirmed:true}};
 put('identity',doc.name+' / '+(doc.garmentName||doc.garment));
 for(const[key,field]of Object.entries(doc.fields))if(field.reviewed&&designSpecSectionText(doc,key as keyof DesignSpec['fields']).trim())put(key,designSpecSectionText(doc,key as keyof DesignSpec['fields']));
 if(doc.images.some(i=>i.view==='front')&&doc.images.some(i=>i.view==='back'))put('drawings','Front and back design views are supplied in the attached PDF. '+doc.fields.drawings.value);
 if(doc.fields.measurements.reviewed&&doc.measurements.length)put('measurements',[doc.fields.measurements.value,'Units: '+doc.unit,'Base size: '+doc.baseSize,'Size range: '+doc.sizes.join(', '),...doc.measurements.map(row=>row.label+': '+(row.sampleValue?'Sample (size to confirm): '+row.sampleValue+' '+doc.unit+' / ':'')+doc.sizes.map(size=>size+' '+(row.values[size]||'not supplied')).join(', ')+(row.tolerance?' / tolerance '+row.tolerance:''))].join('\n'));
 for(const key of ['labels','packaging'] as const)if(!designSpecSectionText(doc,key).trim())put(key,'No custom '+key+' requested.','not_applicable');
 return{id:crypto.randomUUID(),filename,uploadedAt:new Date().toISOString(),purpose:'quote',analysis:null,answers,contactName:'',email:'',notes:'Prepared from original customer designs. Any missing details need confirmation.',consent:false,remote:false,printsScanned:true};
}
