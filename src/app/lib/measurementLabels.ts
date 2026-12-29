import type {CustomMeasurement} from './customMeasurements';

const NAMES:Record<string,string>={
 chestWidth:'Chest width',halfLength:'Body length',shoulderWidth:'Shoulder width',sleeveLength:'Sleeve length',bottomWidth:'Hem width',sleeveOpening:'Sleeve opening',neckOpening:'Neck opening',neckDrop:'Neck drop',armhole:'Armhole',hoodHeight:'Hood height',zipLength:'Zipper length',
 bodyLength:'Body length',backNeckDrop:'Back neck drop',hemWidth:'Hem width',
 waist:'Waist',hip:'Hip',frontRise:'Front rise',backRise:'Back rise',thigh:'Thigh',knee:'Knee, all round',legOpening:'Leg opening, all round',inseam:'Inseam',outseam:'Outseam',cuffOpening:'Cuff opening, all round',waistbandHeight:'Waistband height',
 openingWidth:'Opening width',hatHeight:'Finished height',cuffHeight:'Cuff height',crownWidth:'Crown width',crownHeight:'Crown height',brimLength:'Brim length',brimWidth:'Brim width',headCircumference:'Head size, all round',
 itemWidth:'Width',itemLength:'Length',bagWidth:'Bag width',bagHeight:'Bag height',bagDepth:'Bag depth',handleDrop:'Strap drop',
 sockOpening:'Opening width',sockHeight:'Height',footLength:'Foot length',gloveLength:'Length',palmWidth:'Palm width',
 skirtLength:'Skirt length',dressLength:'Dress length',totalLength:'Full length',collarHeight:'Collar height',
};
/** Trouser legs are stored as the full way round; every other width is flat. */
export const ROUND_MEASUREMENTS=['knee','legOpening','cuffOpening','headCircumference'];
const TANK_NAMES:Record<string,string>={shoulderWidth:'Shoulder / strap width',neckOpening:'Neck width',neckDrop:'Front neck drop',armhole:'Armhole depth'};
const TOP_ORDER=['chestWidth','halfLength','shoulderWidth','sleeveLength','bottomWidth','sleeveOpening','neckOpening','neckDrop','armhole','hoodHeight','zipLength'];
export const measurementLetter=(index:number):string=>(index>=26?measurementLetter(Math.floor(index/26)-1):'')+String.fromCharCode(65+index%26);

/** Letter and name for every measurement a garment has, in the order the panel, the drawing and the tech pack share. */
export function measurementLabelsForPresets(presets:Record<string,Record<string,string>>,custom:CustomMeasurement[]=[]):{id:string;label:string}[]{
 const own=new Map(custom.map(item=>[item.id,item.name])),tank=Boolean(presets.backNeckDrop);
 const ids=Object.keys(presets).filter(id=>!own.has(id));
 const ordered=tank||presets.frontRise||presets.dressLength||presets.totalLength||!presets.chestWidth?ids:[...TOP_ORDER.filter(id=>presets[id]),...ids.filter(id=>!TOP_ORDER.includes(id))];
 const name=(id:string)=>(tank?TANK_NAMES[id]:undefined)??NAMES[id]??(id.startsWith('custom-')?'Own measurement':id.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/^./,first=>first.toUpperCase()));
 return[...ordered.map(id=>({id,name:name(id)})),...custom.map(item=>({id:item.id,name:item.name.trim()||'Own measurement'}))].map((row,index)=>({id:row.id,label:measurementLetter(index)+'. '+row.name}));
}
export const labelLetter=(label:string)=>label.slice(0,label.indexOf('. '));
export const labelName=(label:string)=>label.slice(label.indexOf('. ')+2);
