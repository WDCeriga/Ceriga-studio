import {useMemo,useRef,useState} from 'react';
import {FileSpreadsheet,TriangleAlert} from 'lucide-react';
import {BuilderSelect} from './BuilderSelect';
import {NewSegmentedControl} from './MeasurementEditors';
import {labelName,measurementLabelsForPresets} from '../../../lib/measurementLabels';
import {GARMENT_SIZES,type GarmentSize} from '../../../lib/measurementGrading';
import {chartValueCm,readSizeChart,readWorkbook,splitTable,type ChartChoice,type ChartUnit,type SizeChart} from '../../../lib/measurementImport';
import {formatMeasurementDisplay} from '../../../lib/measurements';
import type {CustomMeasurement} from '../../../lib/customMeasurements';
import './measurement-import.css';

const SAMPLE='Measurement\tS\tM\tL\nChest width\t51\t53\t56\nBody length\t67\t69\t71';
/** Lengths and depths are never taken round the body. */
const STRAIGHT=/length|drop|height|depth|seam|rise|armhole|skip/i;
const MAX_BYTES=8*1024*1024;

/** Paste or drop a size chart, check what each line means, then use it. Nothing changes until the last step. */
export function ImportMeasurementsPanel({presets,custom,oneSize=false,base='m',onApply}:{oneSize?:boolean;base?:GarmentSize;presets:Record<string,Record<string,string>>;custom?:CustomMeasurement[];onApply:(choices:ChartChoice[],unit:ChartUnit)=>void}){
 const labels=useMemo(()=>measurementLabelsForPresets(presets,custom),[presets,custom]),names=useMemo(()=>Object.fromEntries(labels.map(m=>[m.id,labelName(m.label)])),[labels]);
 const [text,setText]=useState(''),[chart,setChart]=useState<SizeChart|null>(null),[targets,setTargets]=useState<string[]>([]),[unit,setUnit]=useState<ChartUnit>('cm'),[error,setError]=useState(''),[over,setOver]=useState(false),[reading,setReading]=useState(false);
 const picker=useRef<HTMLInputElement>(null);
 const read=(tables:string[][][])=>{
  const best=tables.map(table=>readSizeChart(table,labels.map(m=>m.id),names,presets,oneSize?'m':base)).sort((a,b)=>b.rows.length-a.rows.length)[0];
  if(!best?.rows.length){setChart(null);setError(oneSize?'No measurements found. The chart needs a name and a number on each line.':'No sizes found. The chart needs a line with sizes such as S, M, L and a name for each measurement.');return}
  setError('');setChart(best);setUnit(best.unit);setTargets(best.rows.map(row=>row.match??'new'));
 };
 const open=async(file?:File)=>{
  if(!file)return;setError('');
  if(/\.(pdf|png|jpe?g|webp|heic|xls)$/i.test(file.name)){setChart(null);setError(/\.xls$/i.test(file.name)?'Save it as .xlsx or .csv first, then try again.':'Pictures and PDFs can’t be read here. Copy the table out of it and paste it below.');return}
  if(file.size>MAX_BYTES){setError('That file is too big. Paste just the size chart instead.');return}
  setReading(true);
  try{read(/\.xlsx$/i.test(file.name)?await readWorkbook(await file.arrayBuffer()):[splitTable(await file.text())])}
  catch(problem){setChart(null);setError(problem instanceof Error?problem.message:'That file could not be read.')}
  finally{setReading(false)}
 };
 const setTarget=(index:number,value:string)=>setTargets(list=>list.map((item,at)=>at===index?value:value!=='new'&&value!=='skip'&&item===value?'skip':item));
 const choices=chart?.rows.flatMap((row,index)=>targets[index]==='skip'?[]:[{row,target:targets[index]}])??[];
 if(chart)return <section className="measure-import cx">
  <div className="measure-import-head"><span>{chart.rows.length} {chart.rows.length===1?'line':'lines'} · {oneSize&&chart.sizes.length===1?'One size':chart.sizes.map(size=>size.toUpperCase()).join(', ')}</span><NewSegmentedControl label="Chart unit" values={['cm','in','mm']} value={unit} onChange={value=>setUnit(value as ChartUnit)}/></div>
  {!chart.unitFound&&<p className="measure-import-note">The chart doesn’t say its unit. Check this is right.</p>}
  {chart.skippedSizes.length>0&&<p className="measure-import-note">{chart.skippedSizes.join(', ')} left out: Ceriga makes XS to XXL.</p>}
  <div className="measure-import-rows">{chart.rows.map((row,index)=><div key={index} className="measure-import-row" data-skip={targets[index]==='skip'}>
   <strong>{row.name}</strong>
   <BuilderSelect label={'Use '+row.name+' as'} value={targets[index]} onChange={value=>setTarget(index,value)} options={[...labels.map(m=>({value:m.id,label:labelName(m.label)})),{value:'new',label:'Add as its own'},{value:'skip',label:'Leave out'}]}/>
   <p>{GARMENT_SIZES.filter(size=>row.values[size]!==undefined).map(size=><span key={size}>{!(oneSize&&chart.sizes.length===1)&&<small>{size.toUpperCase()}</small>}{formatMeasurementDisplay(chartValueCm(row,size,unit,targets[index])??'','cm')}</span>)}</p>
   {(row.around||!STRAIGHT.test(targets[index]))&&<button type="button" role="switch" className="sizing-switch" aria-checked={row.around} onClick={()=>setChart({...chart,rows:chart.rows.map((item,at)=>at===index?{...item,around:!item.around}:item)})}><span>Measured all the way round</span><i aria-hidden="true"/></button>}
  </div>)}</div>
  <p className="measure-import-note">Shown in cm, as this garment stores them.</p>
  <div className="measure-import-actions"><button type="button" className="cx-btn" data-variant="primary" disabled={!choices.length} onClick={()=>onApply(choices,unit)}>Use {choices.length} {choices.length===1?'measurement':'measurements'}</button><button type="button" className="cx-btn" onClick={()=>setChart(null)}>Back</button></div>
 </section>;
 return <section className="measure-import cx">
  <input ref={picker} type="file" hidden accept=".xlsx,.csv,.tsv,.txt" onChange={event=>{void open(event.target.files?.[0]);event.target.value=''}}/>
  <button type="button" className="measure-import-drop" data-over={over} disabled={reading} onClick={()=>picker.current?.click()} onDragOver={event=>{event.preventDefault();setOver(true)}} onDragLeave={()=>setOver(false)} onDrop={event=>{event.preventDefault();setOver(false);void open(event.dataTransfer.files[0])}}><FileSpreadsheet size={22} strokeWidth={1.4}/><span>{reading?'Reading…':'Drop a spreadsheet or choose one'}</span><small>Excel or CSV</small></button>
  <label className="measure-import-paste"><span>Or paste the chart</span><textarea rows={8} spellCheck={false} value={text} placeholder={oneSize?'Measurement\tcm\n'+labels.slice(0,3).map(m=>labelName(m.label)+'\t'+(presets[m.id]?.m??'')).join('\n'):SAMPLE} onChange={event=>setText(event.target.value)}/></label>
  {error&&<p role="alert" className="measure-import-error"><TriangleAlert size={14}/>{error}</p>}
  <button type="button" className="cx-btn" data-variant="primary" disabled={!text.trim()} onClick={()=>read([splitTable(text)])}>Read chart</button>
 </section>;
}
