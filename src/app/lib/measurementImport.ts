import {GARMENT_SIZES,baseSize,fitSteps,roundCm,type GarmentSize,type MeasurementValues} from './measurementGrading';
import {addCustomMeasurement,type CustomMeasurement} from './customMeasurements';
import type {GradedState} from './measurementGrading';
import {formatCmForStorage} from './measurements';
import {ROUND_MEASUREMENTS} from './measurementLabels';

export type ChartUnit='cm'|'in'|'mm';
export type ChartRow={name:string;values:Partial<Record<GarmentSize,number>>;tolerance?:number;
 /** The garment measurement this looks like, if any. */
 match?:string;
 /** The chart gives the full way round instead of flat. */
 around:boolean};
export type SizeChart={rows:ChartRow[];sizes:GarmentSize[];unit:ChartUnit;unitFound:boolean;skippedSizes:string[]};

const SIZE_NAMES:Record<string,GarmentSize>={xs:'xs',extrasmall:'xs',xsmall:'xs',s:'s',sm:'s',small:'s',m:'m',med:'m',medium:'m',l:'l',lg:'l',large:'l',xl:'xl',extralarge:'xl',xlarge:'xl','1xl':'xl',xxl:'xxl','2xl':'xxl','2x':'xxl',xxlarge:'xxl'};
const OTHER_SIZE=/^(xxs|2xs|xxxs|3xs|x{3,}l|[3-9]xl?|one ?size|os)$/;
const plain=(text:string)=>text.toLowerCase().replace(/\(.*?\)|\[.*?\]/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
export function chartSize(text:string):GarmentSize|undefined{return SIZE_NAMES[plain(text).replace(/^size /,'').replace(/ /g,'')]}

/** 21 1/2, 21½, 54,5 and 54.5 cm all read as numbers. */
export function chartNumber(text:string):number|undefined{
 const raw=text.trim().replace(/[¼½¾⅛⅜⅝⅞]/g,mark=>' '+({'¼':'1/4','½':'1/2','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'} as Record<string,string>)[mark]).replace(/^[±+]\s*(?:\/\s*-)?\s*/,'').replace(/(\d),(\d{1,2})(?!\d)/,'$1.$2').replace(/\s*(cm|mm|in|inch|inches|"|”|″)\.?$/i,'').trim();
 const parts=raw.match(/^(\d+(?:\.\d+)?)?(?:\s*[- ]?\s*(\d+)\/(\d+))?$/);
 if(!raw||!parts||!parts[1]&&!parts[2])return;
 // "1/2" is read by the pattern as a whole number of 1 only when a fraction does not follow.
 const value=(parts[1]?Number(parts[1]):0)+(parts[2]&&Number(parts[3])?Number(parts[2])/Number(parts[3]):0);return Number.isFinite(value)?value:undefined;
}

export function splitTable(text:string):string[][]{
 const clean=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 const lines=clean.split('\n').filter(line=>line.trim());
 const count=(mark:string)=>lines.filter(line=>line.includes(mark)).length;
 const mark=count('\t')?'\t':count(';')>lines.length/2?';':count('|')>lines.length/2?'|':count(',')>lines.length/2?',':'';
 if(!mark)return lines.map(line=>line.trim().split(/\s{2,}/));
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<clean.length;i++){const ch=clean[i];
  if(quoted){if(ch==='"'&&clean[i+1]==='"'){cell+='"';i++}else if(ch==='"')quoted=false;else cell+=ch}
  else if(ch==='"'&&!cell.trim())quoted=true;
  else if(ch===mark){row.push(cell.trim());cell=''}
  else if(ch==='\n'){row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}
  else cell+=ch}
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 return mark==='|'?rows.map(cells=>cells[0]===''?cells.slice(1):cells).filter(cells=>!cells.every(value=>/^[-: ]*$/.test(value))):rows;
}

/** First pattern that fits a measurement the garment has wins, so the more exact names come first. */
const MATCHES:[RegExp,string[]][]=[
 [/(cuff|fold|turn ?up).*(height|depth|width)|^cuff$/,['cuffHeight']],[/(brim|peak|visor).*(length|depth)/,['brimLength']],[/(brim|peak|visor)/,['brimWidth','brimLength']],[/head|circumference/,['headCircumference']],
 [/crown.*(height|depth)/,['crownHeight','hatHeight']],[/crown|across/,['crownWidth']],[/(strap|handle).*(drop|length)|^(strap|handle)$/,['handleDrop']],[/depth|gusset/,['bagDepth']],[/foot/,['footLength']],[/palm|hand width/,['palmWidth']],[/collar.*height/,['collarHeight']],
 [/hood.*(height|length)/,['hoodHeight']],[/back.*neck.*(drop|depth)/,['backNeckDrop']],[/neck.*(drop|depth)|front drop/,['neckDrop']],[/neck.*(width|opening|open)|^neck$|collar width/,['neckOpening']],
 [/(sleeve|cuff).*(opening|hem|width)|^cuff$|wrist/,['sleeveOpening','cuffOpening']],[/sleeve|arm length/,['sleeveLength']],[/arm ?hole|arm ?scye|arm opening/,['armhole']],[/shoulder|strap/,['shoulderWidth']],
 [/waist ?band/,['waistbandHeight']],[/front rise|^rise$/,['frontRise']],[/back rise/,['backRise']],[/in ?seam|inside leg/,['inseam']],[/out ?seam|side seam|outside leg/,['outseam']],
 [/thigh/,['thigh']],[/knee/,['knee']],[/leg (opening|hem|width)|^hem$/,['legOpening','bottomWidth','hemWidth']],[/hem|sweep|bottom/,['bottomWidth','hemWidth','legOpening']],[/chest|bust|pit to pit|\bp2p\b/,['chestWidth']],
 [/hip|seat/,['hip']],[/waist/,['waist']],[/zip/,['zipLength']],[/length|\bhps\b/,['halfLength','bodyLength','dressLength','skirtLength','totalLength','outseam','itemLength','gloveLength','hatHeight','bagHeight','sockHeight']],
 [/opening/,['openingWidth','sockOpening']],[/height/,['hatHeight','bagHeight','crownHeight','sockHeight','itemLength']],[/width/,['openingWidth','bagWidth','itemWidth','crownWidth']],
];
const WIDTHS=/^(chestWidth|bottomWidth|hemWidth|waist|hip|thigh|knee|legOpening|sleeveOpening|cuffOpening|openingWidth|sockOpening)$/;
export function matchMeasurement(name:string,available:string[],named:Record<string,string>={}):string|undefined{
 const words=plain(name);const exact=available.find(id=>plain(named[id]??'')===words||id.toLowerCase()===words.replace(/ /g,''));if(exact)return exact;
 for(const[pattern,ids]of MATCHES)if(pattern.test(words)){const found=ids.find(id=>available.includes(id));if(found)return found}
}

/** A hat or bag chart, or a sample spec, has one column of numbers and no size letters: that column becomes one size. */
function singleColumn(table:string[][],size:GarmentSize):string[][]|undefined{
 if(table.some(row=>row.some(cell=>chartSize(cell)||OTHER_SIZE.test(plain(cell))&&!/^(one ?size|os)$/.test(plain(cell)))))return;
 const width=Math.max(0,...table.map(row=>row.length)),count=(test:(cell:string)=>boolean)=>Array.from({length:width},(_,index)=>table.filter(row=>test(row[index]??'')).length);
 const words=count(cell=>/[a-z]{2}/i.test(cell)&&chartNumber(cell)===undefined),name=words.indexOf(Math.max(...words));
 const numbers=count(cell=>chartNumber(cell)!==undefined),value=numbers.findIndex((found,index)=>index>name&&found>0&&!table.some(row=>/tol|±|\+\/-/i.test(row[index]??'')));
 if(name<0||value<0)return;
 const start=table.findIndex(row=>chartNumber(row[value]??'')!==undefined),head=Array.from({length:width},(_,index)=>index===value?size:index===name?'Measurement':/tol|±|\+\/-/i.test(table[start-1]?.[index]??'')?'Tolerance':'');
 return[...table.slice(0,start),head,...table.slice(start)];
}

/** Reads a chart laid out either way round: sizes across the top, or one size per line. */
export function readSizeChart(table:string[][],available:string[],named:Record<string,string>={},presets:Record<string,Record<string,string>>={},single:GarmentSize='m'):SizeChart{
 table=singleColumn(table,single)??table;
 const sizeCount=(cells:string[])=>new Set(cells.map(chartSize).filter(Boolean)).size;
 const width=Math.max(0,...table.map(row=>row.length)),column=(index:number)=>table.map(row=>row[index]??'');
 let grid=table;
 const bestRow=Math.max(0,...table.map(sizeCount)),bestColumn=Math.max(0,...Array.from({length:width},(_,index)=>sizeCount(column(index))));
 if(bestColumn>bestRow)grid=Array.from({length:width},(_,index)=>column(index));
 const top=grid.findIndex(row=>sizeCount(row)>0&&sizeCount(row)===Math.max(bestRow,bestColumn));
 const all=table.flat().join(' ').toLowerCase();
 const stated:ChartUnit|undefined=/\bmm\b|millimet/.test(all)?'mm':/\binch(es)?\b|\d\s*["”″]|\bin\b\.?(?=\W|$)/.test(all)&&!/\bcm\b/.test(all)?'in':/\bcm\b|centimet/.test(all)?'cm':undefined;
 if(top<0)return{rows:[],sizes:[],unit:stated??'cm',unitFound:Boolean(stated),skippedSizes:[]};
 const head=grid[top],columns=head.map(chartSize),first=columns.findIndex(Boolean),skippedSizes=head.filter(cell=>!chartSize(cell)&&OTHER_SIZE.test(plain(cell)));
 const toleranceAt=head.findIndex(cell=>/tol|±|\+\/-/i.test(cell));
 let nameAt=head.findIndex((cell,index)=>index!==toleranceAt&&/measure|point|pom|description|name|spec/i.test(cell)&&!columns[index]);
 const rows:ChartRow[]=[],used=new Set<string>();
 for(const cells of grid.slice(top+1)){
  const at=nameAt>=0?nameAt:cells.findIndex((cell,index)=>index<Math.max(1,first)&&/[a-z]{2}/i.test(cell)&&chartNumber(cell)===undefined);
  const name=(cells[at]??'').trim();if(!name)continue;
  const values:ChartRow['values']={};columns.forEach((size,index)=>{const value=size?chartNumber(cells[index]??''):undefined;if(size&&value!==undefined&&values[size]===undefined)values[size]=value});
  if(!Object.keys(values).length)continue;
  const guess=matchMeasurement(name,available.filter(id=>!used.has(id)),named);if(guess)used.add(guess);
  const tolerance=toleranceAt>=0?chartNumber(cells[toleranceAt]??''):undefined;
  rows.push({name,values,...(tolerance!==undefined?{tolerance}:{}),match:guess,around:false});
 }
 let unit=stated;
 if(!unit){// No unit written down: the one that lands closer to this garment's usual sizes is the right one.
  let cm=0,inch=0;for(const row of rows){const usual=Number(presets[row.match??'']?.m),value=row.values.m??Object.values(row.values)[0];if(!usual||!value)continue;const off=(n:number)=>Math.min(Math.abs(Math.log(n/usual)),Math.abs(Math.log(n/2/usual)));cm+=off(value);inch+=off(value*2.54)}
  unit=inch<cm?'in':'cm';
 }
 for(const row of rows){
  const usual=Number(presets[row.match??'']?.m),value=(row.values.m??Object.values(row.values)[0]??0)*cmPer(unit);
  row.around=/circumference|around|full|girth/i.test(row.name)||Boolean(row.match&&WIDTHS.test(row.match)&&usual&&value/usual>(ROUND_MEASUREMENTS.includes(row.match)?.7:1.6)&&!/half|1\/2|½|flat|across/i.test(row.name));
 }
 return{rows,sizes:GARMENT_SIZES.filter(size=>rows.some(row=>row.values[size]!==undefined)),unit,unitFound:Boolean(stated),skippedSizes};
}
export const cmPer=(unit:ChartUnit)=>unit==='in'?2.54:unit==='mm'?.1:1;
/** From what the chart measured to what this garment stores: flat for most, the full way round for trouser legs. */
const asStored=(row:ChartRow,target?:string)=>target&&ROUND_MEASUREMENTS.includes(target)?row.around?1:2:row.around?.5:1;
export const chartValueCm=(row:ChartRow,size:GarmentSize,unit:ChartUnit,target=row.match)=>{const value=row.values[size];return value===undefined?undefined:formatCmForStorage(value*cmPer(unit)*asStored(row,target))};

export type ChartChoice={row:ChartRow;/** Measurement to fill, or 'new' to add the row as its own measurement. */target:string};
type Applied=GradedState&{measurementTolerances?:Record<string,Record<string,string>>;measurementsShapeGarment?:boolean;customMeasurements?:CustomMeasurement[]};
/** Puts the reviewed rows into the design. Sizes the chart leaves out follow the fit's own steps. */
export function applySizeChart<T extends Applied>(state:T,presets:MeasurementValues,choices:ChartChoice[],unit:ChartUnit):T{
 let next:T={...state,measurementsShapeGarment:true};const anchor=baseSize(state.measurementGrading);
 for(const{row,target}of choices){
  const given=Object.fromEntries(GARMENT_SIZES.flatMap(size=>{const value=chartValueCm(row,size,unit,target);return value===undefined?[]:[[size,value]]})) as Record<string,string>;
  if(!Object.keys(given).length)continue;
  let id=target;
  if(target==='new'){const y=.45+((next.customMeasurements?.length??0)%6)*.07,added=addCustomMeasurement(next,{name:row.name,view:'front',line:{x1:.2,y1:y,x2:.8,y2:y},cm:given[anchor]??Object.values(given)[0]});next=added.state;id=added.id}
  const usual=presets[id],step=(index:number)=>usual?Number(usual[GARMENT_SIZES[index+1]])-Number(usual[GARMENT_SIZES[index]])||0:0,full={...given};
  const first=GARMENT_SIZES.findIndex(size=>given[size]!==undefined);
  for(let i=first+1;i<GARMENT_SIZES.length;i++)full[GARMENT_SIZES[i]]??=roundCm(Number(full[GARMENT_SIZES[i-1]])+step(i-1));
  for(let i=first-1;i>=0;i--)full[GARMENT_SIZES[i]]=roundCm(Number(full[GARMENT_SIZES[i+1]])-step(i));
  next={...next,measurements:{...next.measurements,[id]:full},measurementGrading:{...next.measurementGrading,baseSize:anchor,rows:{...next.measurementGrading?.rows,[id]:{...fitSteps(full),overrides:{},anchorCustom:true}}},
   ...(row.tolerance!==undefined?{measurementTolerances:{...next.measurementTolerances,[id]:{default:formatCmForStorage(row.tolerance*cmPer(unit)*asStored(row,target))}}}:{})};
 }
 return next;
}

/* ── Excel files: a zip of XML, read without a library. ── */
async function unzip(buffer:ArrayBuffer){
 const view=new DataView(buffer),bytes=new Uint8Array(buffer);let end=buffer.byteLength-22;
 while(end>=0&&view.getUint32(end,true)!==0x06054b50)end--;if(end<0)throw new Error('That file is not a spreadsheet.');
 const files=new Map<string,()=>Promise<string>>();let at=view.getUint32(end+16,true);
 for(let i=0;i<view.getUint16(end+10,true);i++){
  if(view.getUint32(at,true)!==0x02014b50)break;
  const method=view.getUint16(at+10,true),size=view.getUint32(at+20,true),nameLength=view.getUint16(at+28,true),local=view.getUint32(at+42,true);
  const name=new TextDecoder().decode(bytes.subarray(at+46,at+46+nameLength));
  files.set(name,async()=>{const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true),data=bytes.slice(start,start+size);
   return method===0?new TextDecoder().decode(data):new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()});
  at+=46+nameLength+view.getUint16(at+30,true)+view.getUint16(at+32,true);
 }
 return files;
}
const nodes=(parent:Document|Element,name:string)=>Array.from(parent.getElementsByTagName('*')).filter(node=>node.localName===name);
const columnIndex=(reference:string)=>[...reference.replace(/\d/g,'')].reduce((sum,letter)=>sum*26+letter.charCodeAt(0)-64,0)-1;
/** Every sheet as a table; the caller picks the one that reads as a size chart. */
export async function readWorkbook(buffer:ArrayBuffer):Promise<string[][][]>{
 const files=await unzip(buffer),parse=(text:string)=>new DOMParser().parseFromString(text,'application/xml');
 const shared=files.has('xl/sharedStrings.xml')?nodes(parse(await files.get('xl/sharedStrings.xml')!()),'si').map(item=>nodes(item,'t').map(node=>node.textContent??'').join('')):[];
 const sheets=[...files.keys()].filter(name=>/^xl\/worksheets\/[^/]+\.xml$/.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 if(!sheets.length)throw new Error('That file is not an Excel spreadsheet.');
 return Promise.all(sheets.map(async name=>nodes(parse(await files.get(name)!()),'row').map(row=>{
  const cells:string[]=[];nodes(row,'c').forEach((cell,index)=>{const type=cell.getAttribute('t'),raw=nodes(cell,'v')[0]?.textContent??'';
   cells[cell.getAttribute('r')?columnIndex(cell.getAttribute('r')!):index]=(type==='s'?shared[Number(raw)]??'':type==='inlineStr'?nodes(cell,'t').map(node=>node.textContent??'').join(''):raw).trim()});
  return Array.from(cells,value=>value??'');
 }).filter(cells=>cells.some(Boolean))));
}
