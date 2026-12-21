import {unitHint,type SpecificationUnits} from '../../lib/specificationUnits';
import type {ReactNode} from 'react';
import {activeLocale,useCerigaTranslation} from '../../i18n/i18n';
import * as options from '../../data/builderSteps';
import {FABRIC_OPTIONS_FALLBACK} from '../../lib/techPackLabels';

type Specification=Record<string,unknown>;
const object=(value:unknown):Specification=>value&&typeof value==='object'&&!Array.isArray(value)?value as Specification:{};
const present=(value:unknown)=>value!==undefined&&value!==null&&value!==''&&(!(typeof value==='object')||Object.keys(value).length>0);
const title=(key:string)=>key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ').replace(/^./,v=>v.toUpperCase());
const hidden=new Set(['schemaVersion','builderState','imageFiles','source','projectId','artworkPieces','designTechPackReview','importedMeasurements','artworkFingerprint','supportingFiles','quantity','quantityPlan','techPackVersion','id','filePosition','fileRole']);
const measurements=new Set(['measurements','measurementLabels','measurementUnit','displayMeasurementUnit','sizing','sizeChart','sizeGuide','tolerances']);
const artwork=new Set(['decoration','printing','embroidery','artwork','artworkRevision','requiredCapabilities','labels','labelType','labelColor','packaging','packagingType','packagingColor','printZone']);
const aliases:Record<string,string>={fabricType:'Fabric',color:'Colour code',colorName:'Pantone',colourCode:'Colour code',colours:'Colourways',neckType:'Neckline',sleeveType:'Sleeve style',fadingType:'Fading',stitchingType:'Stitching',neckTrimColor:'Neck trim colour',sleeveTrimColor:'Sleeve trim colour',cuffTrimColor:'Cuff trim colour',pocketTrimColor:'Pocket trim colour',stitchingColor:'Thread colour',garmentAssets:'Selected garment parts',garmentTransforms:'Garment part placement',detailPositions:'Annotation positions',referenceUploadNotes:'Reference file notes'};
const notesByTab:Record<string,string[]>={measurements:['measurements'],materials:['fabric','neck','sleeves','hem','pockets','fading','stitching'],artwork:['labels','packaging'],files:['referenceUploadNotes']};
export const optionName=(id:string)=>catalog.find(item=>item.id===id)?.name??id;
const catalog=[...options.fitOptions,...options.fadingOptions,...options.stitchingOptions,...options.sleeveTypeOptions,...options.sleeveLengthOptions,...options.hemOptions,...options.cuffOptions,...options.pocketOptions,...options.zipOptions,...options.printMethodOptions,...Object.values(options.neckOptions).flat(),...FABRIC_OPTIONS_FALLBACK];

/** Displays the approved immutable snapshot, including extension fields, without flattening objects into JSON. */
export function OrderSpecificationDetails({specs,section,units}:{units?:SpecificationUnits;specs:Specification;section:'overview'|'measurements'|'materials'|'artwork'|'files'}){
 const {t,label}=useCerigaTranslation();
 const heading=(key:string)=>label(aliases[key]??title(key));
 const scalar=(value:unknown):ReactNode=>{
  if(typeof value==='boolean')return label(value?'Yes':'No');
  const raw=String(value);const named=catalog.find(item=>item.id===raw)?.name??({image:'Image',text:'Text'} as Record<string,string>)[raw];
  return <>{/^#[0-9a-f]{6}$/i.test(raw)&&<span className="mod-swatch" style={{backgroundColor:raw}} aria-hidden/>}{label(named??raw)}</>;
 };
 const tree=(value:unknown,path:string):ReactNode=>{
  if(!present(value))return '—';
  if(Array.isArray(value))return <div className="mod-value-list">{value.map((item,index)=><div key={index}>{typeof item==='object'&&item!==null&&<h3>{t(section==='artwork'?'orderSpecification.layer':'orderSpecification.option')} {index+1}</h3>}{tree(item,path+'.'+index)}</div>)}</div>;
  if(typeof value==='object')return <dl className="mod-specs mod-nested">{Object.entries(object(value)).filter(([key,item])=>!hidden.has(key)&&present(item)&&key!=='content'&&!(key==='method'&&object(value).printMethod)).map(([key,item])=><div key={key}><dt>{heading(key)}</dt><dd>{tree(item,path+'.'+key)}</dd></div>)}</dl>;
  return /\.(text|fontFamily)$/.test(path)?String(value):scalar(value);
 };
 const fields=Object.entries(specs).filter(([key,value])=>present(value)&&!hidden.has(key)&&key!=='extraDetails');
 const deduplicated=fields.filter(([key])=>!((key==='fabric'&&specs.fabricType)||(key==='colour'&&(specs.colours||specs.color))||(['color','colorName','colourCode'].includes(key)&&Array.isArray(specs.colours)&&specs.colours.length>0)||(key==='colourways'&&specs.colours)||(key==='colourCode'&&specs.color)||(key==='neckline'&&specs.neckType)||(key==='sleeveStyle'&&specs.sleeveType)||(key==='construction'&&specs.constructionDetails)||(key==='printing'&&specs.decoration)));
 let selected=deduplicated.filter(([key])=>section==='overview'?['fit','fabricType','fabric','gsm'].includes(key):section==='measurements'?measurements.has(key):section==='artwork'?artwork.has(key):section==='materials'?!measurements.has(key)&&!artwork.has(key):false);
 const notes=Object.entries(object(specs.extraDetails)).filter(([key,value])=>present(value)&&(notesByTab[section]??[]).includes(key));
 const rows=object(specs.measurements),rowLabels=object(specs.measurementLabels);
 const recordedUnit=String(specs.measurementUnit||'cm');
 const sizes=[...new Set(Object.values(rows).flatMap(row=>Object.keys(object(row))))].filter(size=>/^(xxxs|xxs|xs|s|m|l|xl|xxl|xxxl|[0-9]{1,3})$/i.test(size));
 if(section==='measurements'&&sizes.length)selected=selected.filter(([key])=>!['measurements','measurementLabels','measurementUnit','displayMeasurementUnit'].includes(key));
 const primary=selected.filter(([key])=>!['garmentAssets','garmentTransforms','detailPositions'].includes(key));
 const renderFields=(items:typeof primary)=><dl className="mod-specs">{items.map(([key,value])=><div key={key} className={typeof value==='object'?'mod-full-field':undefined}><dt>{heading(key)}</dt><dd>{tree(value,key)}{key==='gsm'&&unitHint(String(value).replace(/\s*gsm$/i,''),'gsm',units?.weight,activeLocale())}</dd></div>)}</dl>;
 const materialGroups=[['fabricGroup',new Set(['fabric','fabricType','gsm','color','colorName','colour','colourCode','colourways','colours','materials','fit'])],['finishGroup',new Set(['fadingType','stitchingType','stitchingColor'])]] as const;
 const grouped=new Set(materialGroups.flatMap(([,keys])=>[...keys]));
 const technical=selected.filter(([key])=>['garmentAssets','garmentTransforms','detailPositions'].includes(key));
 return <>
  {section==='measurements'&&sizes.length>0&&<div className="mod-table-scroll"><table className="mod-measurement-table"><caption>{t('orderSpecification.recordedUnit',{unit:recordedUnit})}</caption><thead><tr><th scope="col">{label('Measurement')}</th>{sizes.map(size=><th key={size} scope="col">{size.toUpperCase()}</th>)}</tr></thead><tbody>{Object.entries(rows).map(([key,value])=><tr key={key}><th scope="row">{label(String(rowLabels[key]??title(key)))}</th>{sizes.map(size=><td key={size}>{String(object(value)[size]??'—')}{unitHint(object(value)[size],recordedUnit,units?.length,activeLocale())}</td>)}</tr>)}</tbody></table></div>}
  {section==='materials'?<>{materialGroups.map(([name,keys])=>{const items=primary.filter(([key])=>keys.has(key));return items.length>0&&<section key={name} className="mod-spec-group"><h3>{t('orderSpecification.'+name)}</h3>{renderFields(items)}</section>})}{primary.some(([key])=>!grouped.has(key))&&<section className="mod-spec-group"><h3>{t('orderSpecification.constructionGroup')}</h3>{renderFields(primary.filter(([key])=>!grouped.has(key)))}</section>}</>:primary.length>0&&renderFields(primary)}
  {section==='artwork'&&primary.some(([key,value])=>['decoration','labels','packaging'].includes(key)&&Array.isArray(value)&&value.length>0)&&<p className="mod-muted mod-spec-note">{t('orderSpecification.designUnits')}</p>}
  {notes.length>0&&<div className="mod-section-notes">{notes.map(([key,value])=><div key={key}><h3>{heading(key)} · {label('Notes')}</h3><p>{String(value)}</p></div>)}</div>}
  {technical.length>0&&<details className="mod-technical"><summary>{t('orderSpecification.partDetails')}</summary>{technical.map(([key,value])=><section key={key}><h3>{heading(key)}</h3>{tree(value,key)}</section>)}</details>}
  {!primary.length&&!notes.length&&!technical.length&&!(section==='measurements'&&sizes.length>0)&&<p className="mod-muted">{t('manufacturerOrderDetails.notRecorded')}</p>}
 </>;
}
