import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { ILLUSTRATOR_ACCEPT } from '../lib/illustrator';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {Link} from 'react-router';
import {AlertCircle,ArrowLeft,ArrowRight,Download,Brush,Check,FileText,Hash,Layers,Loader2,Package,Palette,Paperclip,PenLine,Plus,Ruler,Scissors,Shirt,Tag,X} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {analyseUploadedTechPack,clearTechPackDraft,loadTechPackDraft,saveTechPackDraft,submitTechPack,techPackCheckMode,validateTechPackPdf,type StoredTechPack,type TechPackCheckMode} from '../lib/techPackIntake';
import {renderPdfThumbs} from '../lib/pdfThumbs';
import {extractPdfPrints} from '../lib/pdfPrints';
import {TECH_PACK_IMAGE_TYPES,imagesToPdf,isTechPackImage} from '../lib/imagesToPdf';
import {DEFAULT_ANSWERS,answerGiven,answerKey,categoryAnswer,defaultAnswers,findingTier,findingUsable,outstandingFindings,readyToSubmit,type Finding,type RequirementId,type TechPackAnalysis,type TechPackAnswer,type TechPackDraft,type TechPackPrint,type TechPackStyle} from '../../../shared/techPackIntake';
import {fallbackOptions} from '../../../shared/techPackSuggestions';
import './tech-pack-intake.css';
import { friendlyError } from '../lib/friendlyError';

type Phase='loading'|'upload'|'reading'|'review'|'done';
type Purpose=TechPackDraft['purpose'];
type Answers=TechPackDraft['answers'];

const LABELS:Record<RequirementId,string>={identity:'Garment',drawings:'Views',measurements:'Sizing',materials:'Fabric',colours:'Colour',construction:'Garment details',trims:'Trims',artwork:'Artwork',labels:'Labels',packaging:'Packaging',quantities:'Quantity'};
const ASK:Partial<Record<RequirementId,string>>={identity:'Which garment?',materials:'Which fabric?',quantities:'How many units?'};
const ORDER:RequirementId[]=['identity','materials','quantities','measurements','colours','drawings','construction','artwork','trims','labels','packaging'];
const ICON:Record<RequirementId,(size:number)=>ReactNode>={identity:s=><Shirt size={s}/>,drawings:s=><PenLine size={s}/>,measurements:s=><Ruler size={s}/>,materials:s=><Layers size={s}/>,colours:s=><Palette size={s}/>,construction:s=><Scissors size={s}/>,trims:s=><Paperclip size={s}/>,artwork:s=><Brush size={s}/>,labels:s=><Tag size={s}/>,packaging:s=><Package size={s}/>,quantities:s=><Hash size={s}/>};
const ADVISE='Ceriga to advise';
const ACCEPT=['application/pdf','.pdf',...TECH_PACK_IMAGE_TYPES,'.jpg','.jpeg','.png','.webp',ILLUSTRATOR_ACCEPT].join(',');
const reducedMotion=()=>typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const firstLine=(text:string,max=600)=>{const line=(text||'').split('\n').map(l=>l.trim()).find(Boolean)??'';return line.length>max?line.slice(0,max-1)+'…':line;};
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s');
const emailOk=(email:string)=>/^\S+@\S+\.\S+$/.test(email);

function quickChoices(id:RequirementId,garment:TechPackStyle['garment'],question=''):{label:string;text:string}[]{
  if(id==='identity')return ['T-shirt','Hoodie','Trousers','Tank top'].map(label=>({label,text:label}));
  if(id==='quantities')return [50,100,300,500].map(n=>({label:String(n),text:n+' units'}));
  return fallbackOptions(id,garment,question).slice(0,3).map(o=>({label:firstLine(o.label),text:o.value}));
}

type ViewState='found'|'check'|'default'|'answered'|'advise'|'none'|'empty';
function viewOf(style:TechPackStyle,finding:Finding,answers:Answers):{state:ViewState;text:string;answer?:TechPackAnswer}{
  const answer=categoryAnswer(answers,style.id,finding.id);
  if(answer&&answerGiven(answer)){
    if(answer.choice==='please_advise')return {state:'advise',text:ADVISE,answer};
    if(answer.choice==='not_applicable')return {state:'none',text:'Not needed',answer};
    return {state:answer.optionId==='default'?'default':'answered',text:firstLine(answer.text),answer};
  }
  if(finding.status==='not_applicable')return {state:'none',text:'None',answer};
  if(finding.status==='found')return {state:'found',text:firstLine(finding.value)||'In your PDF',answer};
  if(findingUsable(finding))return {state:'check',text:firstLine(finding.value)||'Partly in your PDF',answer};
  return {state:'empty',text:'',answer};
}
const TAG:Partial<Record<ViewState,string>>={default:'Standard',check:'Please confirm',advise:'Ceriga advises'};
const TAG_HELP:Partial<Record<ViewState,string>>={default:'Not in your file, so Ceriga uses its standard. Tap to change.',check:'Partly in your file. Tap to check it’s right.',advise:'Ceriga will suggest this with your quote.'};

/** A spec sheet value: the short fact, not the AI's sentence. The full text shows when the line is opened. */
function shortValue(id:RequirementId,text:string):string{
  const t=(text||'').replace(/\s+/g,' ').trim();
  if(!t)return '';
  const cap=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);
  if(id==='materials'){
    const pct=t.match(/\d{1,3}\s?%\s?[a-z]+(?:\s?\/\s?\d{1,3}\s?%\s?[a-z]+)*/i)?.[0];
    const kind=t.match(/\b(french terry|jersey|fleece|terry|twill|denim|rib|pique|piqué|poplin|canvas|interlock|loopback|nylon|ripstop|mesh)\b/i)?.[0];
    const gsm=t.match(/\d{2,4}\s?(?:gsm|g\/m²|g\/m2|oz)\b/i)?.[0]?.replace(/\s?gsm/i,' GSM');
    const parts=[pct,kind,gsm].filter(Boolean) as string[];
    if(parts.length)return cap(parts.join(' · '));
  }
  if(id==='quantities'){const n=t.match(/(\d[\d,.]*)\s*(?:units|pcs|pieces)/i);if(n)return n[1]+' units';}
  if(id==='measurements'){
    const sizes=sizesIn(t),base=t.match(/base(?: size)?\s*:?\s*(XXS|XS|S|M|L|XL|XXL)\b/i)?.[1];
    if(sizes.length)return `${sizes[0]}–${sizes[sizes.length-1]}${base?` · base ${base.toUpperCase()}`:''}`;
  }
  if(id==='colours'){const first=t.split(/[.,;(]/)[0].trim();if(first&&first.length<=40)return cap(first);}
  const clause=t.replace(/^[A-Za-z ]{2,20}:\s*/,'').split(/(?<=[.;])\s/)[0].replace(/[.;]$/,'');
  return clause.length>64?clause.slice(0,61).trimEnd()+'…':clause;
}

/* ---------- Reading colours, sizes and quantity out of the spec text, for the visuals ---------- */
const COLOUR_NAMES:[RegExp,string][]=[[/washed black|charcoal|graphite|anthracite/i,'#3b3b3d'],[/black|noir|jet/i,'#1c1c1e'],[/navy|midnight/i,'#1f2a44'],
  [/cream|ecru|off.?white|ivory|natural|bone/i,'#ece4d2'],[/white|optic/i,'#fbfbfa'],[/heather|grey|gray|marl|ash/i,'#a9a9a5'],[/burgundy|maroon|wine|oxblood/i,'#6e1f2b'],
  [/pink|rose|blush/i,'#e7a6b6'],[/orange|rust|terracotta/i,'#cf6430'],[/yellow|mustard|lemon/i,'#e1b63c'],[/olive|khaki|army/i,'#6b6a3c'],[/forest|bottle|pine/i,'#2f4a36'],
  [/green|sage|mint/i,'#86a07e'],[/sky|light blue|powder/i,'#9fc4e1'],[/blue|cobalt|royal|denim|indigo/i,'#2f5ea6'],[/purple|lilac|lavender|violet/i,'#9b87c3'],
  [/brown|chocolate|mocha|coffee/i,'#5b3f2e'],[/beige|sand|stone|tan|camel|oat/i,'#cdb999'],[/red|scarlet|cherry/i,'#c4302b']];
function coloursIn(text:string):string[]{
  const out:string[]=[];
  for(const hex of text.match(/#[0-9a-f]{6}\b/gi)??[])out.push(hex);
  for(const part of text.split(/[,/;+&\n]|\band\b|\bwith\b/i)){const hit=COLOUR_NAMES.find(([re])=>re.test(part));if(hit)out.push(hit[1]);}
  return [...new Set(out)].slice(0,5);
}
function isDark(hex:string){const n=parseInt(hex.slice(1),16);return ((n>>16)*.299+((n>>8)&255)*.587+(n&255)*.114)<110;}
const SIZE_RUN=['XXS','XS','S','M','L','XL','XXL','3XL'];
function sizesIn(text:string):string[]{
  const t=text.toUpperCase().replace(/\b2XL\b/g,'XXL').replace(/\bXXXL\b/g,'3XL');
  const range=t.match(/\b(XXS|XS|S|M|L|XL|XXL|3XL)\s*(?:-|–|—|TO)\s*(XXS|XS|S|M|L|XL|XXL|3XL)\b/);
  if(range){const a=SIZE_RUN.indexOf(range[1]),b=SIZE_RUN.indexOf(range[2]);if(a>=0&&b>a)return SIZE_RUN.slice(a,b+1);}
  const found=SIZE_RUN.filter(s=>new RegExp(`(^|[^A-Z0-9])${s}([^A-Z0-9]|$)`).test(t));
  return found.length>=2?found:[];
}
const cmIn=(text:string)=>text.match(/(\d{2,3}(?:\.\d)?)\s?cm/i)?.[1]??'';
const qtyIn=(text:string)=>text.match(/\d[\d,.]*/)?.[0]??'';

/* ---------- Line-art garment flats: the page's illustrations ---------- */
type Garment=TechPackStyle['garment'];
const GARMENT_NAME:Record<Garment,string>={tshirt:'T-shirt',hoodie:'Hoodie',trousers:'Trousers',tanktop:'Tank top',other:'Garment'};
const FLATS:Record<Garment,string[]>={
  tshirt:['M47 14 Q60 19 73 14 L92 20 L112 42 L101 53 L90 43 L90 104 Q60 107 30 104 L30 43 L19 53 L8 42 L28 20 Z','M47 14 Q60 31 73 14','M50 15.5 Q60 27 70 15.5','M30 43 Q31 32 28 20 M90 43 Q89 32 92 20','M33 100 Q60 103 87 100'],
  hoodie:['M46 24 L24 30 C18 44 12 70 10 92 L21 94 C24 76 28 60 32 50 L32 100 L88 100 L88 50 C92 60 96 76 99 94 L110 92 C108 70 102 44 96 30 L74 24 Z','M39 31 C32 17 41 4 60 4 C79 4 88 17 81 31 C74 36 67 38 60 38 C53 38 46 36 39 31 Z','M46 31 C44 19 50 10.5 60 10.5 C70 10.5 76 19 74 31 C69 34 64 36 60 38 C56 36 51 34 46 31 Z M46 31 C52 33.5 57 35.5 63 39.5 M74 31 C68 33.5 63 35.5 57 39.5','M40 96 L45.5 72 H74.5 L80 96 Z','M10 92 L9.4 100 L20.4 102 L21 94 M110 92 L110.6 100 L99.6 102 L99 94 M32 100 V108 H88 V100','M56.5 37.5 C56 42 57 47 55.5 53 M63.5 37.5 C64 42 63 47 64.5 53','M28 29 C30 36 31 43 32 50 M92 29 C90 36 89 43 88 50'],
  trousers:['M34 18 H86 C88 52 88 80 85 108 H63 L60 50 L57 108 H35 C32 80 32 52 34 18 Z','M34 9 H86 V18 H34 Z','M60 18 V40','M36 22 L43 36 M84 22 L77 36','M58 14 C56 20 53 24 52 30 M62 14 C64 20 67 24 68 30','M35 102 H57 M63 102 H85'],
  tanktop:['M45 10 L38 10 C38 28 34 38 28 43 L30 104 Q60 107 90 104 L92 43 C86 38 82 28 82 10 L75 10 C72 30 48 30 45 10 Z','M47.5 11 C51 26 69 26 72.5 11','M33 100.5 Q60 103.5 87 100.5'],
  other:['M47 14 Q60 19 73 14 L92 20 L112 42 L101 53 L90 43 L90 104 Q60 107 30 104 L30 43 L19 53 L8 42 L28 20 Z','M47 14 Q60 31 73 14','M50 15.5 Q60 27 70 15.5'],
};
// Paths painted in the garment colour (body, hood, pocket); the rest are seams and details.
const FILLED:Record<Garment,number[]>={tshirt:[0],hoodie:[0,1,3],trousers:[0,1],tanktop:[0],other:[0]};
function GarmentFlat({garment,className,draw,fill}:{garment:Garment;className?:string;draw?:boolean;fill?:string}){
  return <svg className={'tpx-flat'+(className?' '+className:'')} data-draw={draw||undefined} data-dark={fill&&isDark(fill)||undefined} style={fill?{'--tpx-g':fill} as CSSProperties:undefined} viewBox="0 0 120 120" aria-hidden="true">
    {FLATS[garment].map((d,i)=><path key={i} d={d} pathLength={1} data-fill={FILLED[garment].includes(i)||undefined} style={{'--d':i} as CSSProperties}/>)}
  </svg>;
}

export function TechPackIntake(){
  const exit = useEditorExit({ to: '/create', label: 'Create' });
  const {user,authReady}=useAuth();
  const owner=user?.id??user?.email??'guest';
  const [stored,setStored]=useState<StoredTechPack>();
  const [phase,setPhase]=useState<Phase>('loading');
  const [error,setError]=useState(''),[saveError,setSaveError]=useState('');
  const [checkMode,setCheckMode]=useState<TechPackCheckMode>('test');
  const [result,setResult]=useState<TechPackAnalysis|null>(null);
  const [thumbs,setThumbs]=useState<string[]>([]),[pageCount,setPageCount]=useState(0);
  const [pdfUrl,setPdfUrl]=useState(''),[pdfPage,setPdfPage]=useState<number|null>(null);
  // The PDF sits beside the questions; drag its edge to share the space. Width is remembered on this device.
  const [pdfWidth,setPdfWidth]=useState(()=>{try{return Number(localStorage.getItem('tpx-pdf-width'))||520}catch{return 520}});
  const [pdfDragging,setPdfDragging]=useState(false);
  const resizePdf=(event:React.PointerEvent<HTMLDivElement>)=>{
    event.preventDefault();const handle=event.currentTarget;handle.setPointerCapture(event.pointerId);setPdfDragging(true);
    const clamp=(x:number)=>Math.round(Math.min(Math.max(window.innerWidth-x,320),window.innerWidth-360));
    let width=pdfWidth;
    const move=(e:PointerEvent)=>{width=clamp(e.clientX);setPdfWidth(width)};
    const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);setPdfDragging(false);try{localStorage.setItem('tpx-pdf-width',String(width))}catch{/* private mode */}};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);
  };
  const nudgePdf=(event:React.KeyboardEvent)=>{if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;event.preventDefault();setPdfWidth(w=>{const next=Math.min(Math.max(w+(event.key==='ArrowLeft'?40:-40),320),window.innerWidth-360);try{localStorage.setItem('tpx-pdf-width',String(next))}catch{/* private mode */}return next})};
  const [styleIndex,setStyleIndex]=useState(0),[editing,setEditing]=useState<string|null>(null),[flash,setFlash]=useState<string|null>(null);
  const phone=useNarrow(),[step,setStep]=useState(0),[nudged,setNudged]=useState(false);
  const [pendingFile,setPendingFile]=useState<File|null>(null),[sending,setSending]=useState(false),[noteOpen,setNoteOpen]=useState(false);
  const generation=useRef(0);
  const draft=stored?.draft,analysis=draft?.analysis;

  useEffect(()=>{void techPackCheckMode().then(setCheckMode);},[]);
  useEffect(()=>{
    if(!authReady)return;
    const current=++generation.current;setPhase('loading');setStored(undefined);
    loadTechPackDraft(owner).then(value=>{
      if(current!==generation.current)return;
      // Opening a draft never re-reads the PDF. Older drafts get the editable defaults they were missing.
      if(value?.draft.analysis&&!value.draft.submittedAt)value={...value,draft:{...value.draft,answers:defaultAnswers(value.draft.analysis,value.draft.answers)}};
      setStored(value);setPhase(value?.draft.submittedAt?'done':value?.draft.analysis?'review':'upload');
    }).catch(()=>{if(current===generation.current){setError('Couldn’t open your draft.');setPhase('upload');}});
    return()=>{generation.current++;};
  },[owner,authReady]);
  useEffect(()=>{
    if(!stored?.file){setPdfUrl('');return;}
    const url=URL.createObjectURL(stored.file);setPdfUrl(url);return()=>URL.revokeObjectURL(url);
  },[stored?.file]);
  useEffect(()=>{
    setThumbs([]);setPageCount(0);
    if(!stored?.file)return;
    const controller=new AbortController();
    void renderPdfThumbs(stored.file,{width:240,signal:controller.signal,onPageCount:setPageCount,onThumb:(i,url)=>setThumbs(old=>{const next=[...old];next[i]=url;return next;})}).catch(()=>{});
    return()=>controller.abort();
  },[stored?.file]);
  useEffect(()=>{
    if(phase==='loading'||!stored)return;
    const t=setTimeout(()=>{saveTechPackDraft(owner,stored).then(()=>setSaveError('')).catch(e=>setSaveError(e.message));},300);
    return()=>clearTimeout(t);
  },[owner,phase,stored]);
  // While the customer reviews, pull the prints out of the PDF on this device so they don't upload them again.
  const scanFor=phase==='review'&&stored?.draft.analysis&&!stored.draft.printsScanned?stored.draft.id:'';
  useEffect(()=>{
    if(!scanFor||!stored)return;
    const controller=new AbortController(),file=stored.file,base=stored.draft.filename.replace(/\.[^.]+$/,'');
    const artwork=(stored.draft.analysis?.styles??[]).map(s=>s.findings.find(f=>f.id==='artwork')).filter((f):f is Finding=>Boolean(f));
    const artworkPages=artwork.flatMap(f=>f.evidence.map(e=>e.page));
    // Print sizes the file states near the artwork, so each print's DPI can be checked at its real size.
    const sizeHints=artwork.flatMap(f=>[...f.evidence.map(e=>({page:e.page,text:e.quote})),...(f.evidence.length===1?[{page:f.evidence[0].page,text:f.value}]:[])]);
    extractPdfPrints(file,{signal:controller.signal,artworkPages,sizeHints}).then(found=>{
      if(controller.signal.aborted)return;
      const files:Record<string,Blob>={};
      const prints:TechPackPrint[]=found.map((f,i)=>{const id=crypto.randomUUID();files[id]=f.blob;
        const svgId=f.svg?id+'.svg':undefined;if(svgId)files[svgId]=new Blob([f.svg!],{type:'image/svg+xml'});
        return {id,filename:`${base}-print-${i+1}${f.source==='page'?'-page'+f.page:''}.png`,mime:'image/png',width:f.width,height:f.height,page:f.page,source:f.source,kept:true,svgId,widthCm:f.widthCm,dpi:f.dpi};});
      setStored(old=>old&&old.draft.id===scanFor?{...old,printFiles:{...old.printFiles,...files},draft:{...old.draft,printsScanned:true,prints:[...(old.draft.prints??[]).filter(p=>p.source==='upload'),...prints]}}:old);
    }).catch(()=>{if(!controller.signal.aborted)setStored(old=>old&&old.draft.id===scanFor?{...old,draft:{...old.draft,printsScanned:true}}:old);});
    return()=>controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[scanFor]);
  const printUrls=useMemo(()=>Object.fromEntries(Object.entries(stored?.printFiles??{}).map(([id,blob])=>[id,URL.createObjectURL(blob)])),[stored?.printFiles]);
  useEffect(()=>()=>Object.values(printUrls).forEach(URL.revokeObjectURL),[printUrls]);
  const togglePrint=(id:string)=>setStored(old=>old?{...old,draft:{...old.draft,prints:(old.draft.prints??[]).map(p=>p.id===id?{...p,kept:!p.kept}:p)}}:old);
  const addPrints=async(list:File[])=>{
    const ok=list.filter(f=>/^image\/(png|jpeg|webp)$/.test(f.type)).slice(0,20);
    if(ok.length<list.length)setError('Prints can be PNG, JPG or WebP.');
    if(ok.some(f=>f.size>25*1024*1024)){setError('Each print can be up to 25 MB.');return;}
    const added=await Promise.all(ok.map(async file=>{
      const size=await createImageBitmap(file).then(b=>{const s={width:b.width,height:b.height};b.close();return s;}).catch(()=>null);
      return size?{file,print:{id:crypto.randomUUID(),filename:file.name,mime:file.type,...size,source:'upload' as const,kept:true}}:null;}));
    const good=added.filter(Boolean) as {file:File;print:TechPackPrint}[];
    if(good.length)setStored(old=>old?{...old,printFiles:{...old.printFiles,...Object.fromEntries(good.map(g=>[g.print.id,g.file]))},draft:{...old.draft,prints:[...(old.draft.prints??[]),...good.map(g=>g.print)]}}:old);
  };
  const printKit={prints:stored?.draft.prints??[],scanning:Boolean(scanFor),urls:printUrls,toggle:togglePrint,add:(files:File[])=>void addPrints(files)};

  useEffect(()=>{if(!flash)return;const t=setTimeout(()=>setFlash(null),900);return()=>clearTimeout(t);},[flash]);

  const patch=(value:Partial<TechPackDraft>)=>setStored(old=>old?{...old,draft:{...old.draft,...value}}:old);
  const setAnswer=(styleId:string,id:RequirementId,answer:TechPackAnswer|undefined)=>setStored(old=>{
    if(!old)return old;
    const answers={...old.draft.answers},key=answerKey(styleId,id),prefix=key+'.';
    // One answer per requirement: older per-detail answers are folded into it once edited.
    for(const k of Object.keys(answers))if(k.startsWith(prefix))delete answers[k];
    if(answer)answers[key]=answer;else delete answers[key];
    return {...old,draft:{...old.draft,answers}};
  });

  const read=async(file:File)=>{
    setError('');setPendingFile(null);
    try{await validateTechPackPdf(file);}catch(e){setError(friendlyError(e, 'That file can’t be opened.'));return;}
    const current=++generation.current;
    const next:StoredTechPack={file,draft:{id:crypto.randomUUID(),filename:file.name,uploadedAt:new Date().toISOString(),purpose:draft?.purpose??'quote',
      analysis:null,answers:{},contactName:draft?.contactName||user?.name||'',email:draft?.email||user?.email||'',notes:'',consent:false,remote:false}};
    setStored(next);setResult(null);setStyleIndex(0);setEditing(null);setStep(0);setPhase('reading');
    try{
      await saveTechPackDraft(owner,next);
      const {analysis:found,remote}=await analyseUploadedTechPack(next.draft,file);
      if(current!==generation.current)return;
      // Keep anything typed while the file was read (request type, name, email).
      let done:StoredTechPack={...next,draft:{...next.draft,analysis:found,remote,answers:defaultAnswers(found)}};
      setStored(old=>{
        if(old?.draft.id===next.draft.id)done={...done,draft:{...done.draft,purpose:old.draft.purpose,contactName:old.draft.contactName,email:old.draft.email,notes:old.draft.notes}};
        return done;
      });
      await new Promise(r=>setTimeout(r,0));
      await saveTechPackDraft(owner,done);setResult(found);
    }catch(e){if(current===generation.current){setError(friendlyError(e, 'Couldn’t read that PDF. Try again.'));setPhase('upload');}}
  };
  const choose=async(list:File[])=>{
    if(!list.length)return;
    setError('');
    let file:File;
    try{
      // One PDF, or one or more images (photos, screenshots) that become a PDF here.
      const pdfs=list.filter(f=>!isTechPackImage(f));
      if(pdfs.length&&list.length>1)throw new Error('Choose one PDF, or images.');
      file=pdfs.length?pdfs[0]:await imagesToPdf(list);
    }catch(e){setError(friendlyError(e, 'Those files can’t be opened.'));return;}
    const edited=Object.values(draft?.answers??{}).some(a=>a.optionId!=='default'&&answerGiven(a));
    if(analysis&&edited){setPendingFile(file);return;}
    void read(file);
  };
  /** Takes the customer to the first thing stopping Send. Returns true when something is missing. */
  function blocker():boolean{
    if(!draft)return true;
    const missing=outstandingFindings(draft);
    if(missing.length){
      const first=missing[0],index=analysis!.styles.findIndex(s=>s.id===first.style.id);
      const at=flow?.findIndex(x=>x.kind==='ask'&&x.style.id===first.style.id&&x.id===first.finding.id)??-1;
      if(at>=0){goTo(at);setNudged(true);return true;}
      setStyleIndex(Math.max(0,index));setFlash(answerKey(first.style.id,first.finding.id));
      requestAnimationFrame(()=>document.getElementById('tpx-'+answerKey(first.style.id,first.finding.id))?.scrollIntoView({behavior:reducedMotion()?'auto':'smooth',block:'center'}));
      return true;
    }
    if(!draft.contactName.trim()||!emailOk(draft.email)){
      if(flow)goTo(flow.length-1);setFlash('contact');
      requestAnimationFrame(()=>{const target=document.getElementById(!draft.contactName.trim()?'tpx-name':'tpx-email') as HTMLInputElement|null;
        document.getElementById('tpx-contact')?.scrollIntoView({behavior:reducedMotion()?'auto':'smooth',block:'center'});target?.focus({preventScroll:true});});
      return true;
    }
    return false;
  }
  const send=async()=>{
    if(!stored||!draft||sending||blocker())return;
    setSending(true);setError('');
    const current=generation.current;
    try{
      const ready={...stored,draft:{...draft,consent:true}};
      const submittedAt=await submitTechPack(ready.draft,ready.file,ready.printFiles);
      const next={...ready,draft:{...ready.draft,submittedAt}};
      await saveTechPackDraft(owner,next);
      if(current===generation.current){setStored(next);setPhase('done');}
    }catch(e){if(current===generation.current)setError(friendlyError(e, 'Couldn’t send. Try again.'));}
    finally{if(current===generation.current)setSending(false);}
  };
  const restart=()=>{void clearTechPackDraft(owner).then(()=>{generation.current++;setStored(undefined);setResult(null);setError('');setPhase('upload');}).catch(e=>setError(e.message));};

  const testMode=analysis?!draft?.remote:checkMode!=='ai-remote';
  const purpose:Purpose=draft?.purpose??'quote';
  const missing=draft?outstandingFindings(draft):[];
  const ready=draft?readyToSubmit(draft):false;
  const contactOk=Boolean(draft?.contactName.trim()&&emailOk(draft?.email??''));
  const style=analysis?.styles[styleIndex]??analysis?.styles[0];
  // Progress toward Send: one step per must-have the PDF didn't cover, plus contact details.
  const steps=[...(analysis?.styles.flatMap(s=>s.findings.filter(f=>findingTier(f.id,purpose)==='must'&&!findingUsable(f)).map(f=>{const a=categoryAnswer(draft!.answers,s.id,f.id);return answerGiven(a)&&a?.choice!=='not_applicable';}))??[]),contactOk];

  // Phone: one screen at a time. Each must-have the file didn't cover, then the spec, then contact and send.
  type Step={kind:'ask';style:TechPackStyle;id:RequirementId}|{kind:'spec'}|{kind:'contact'};
  const flow:Step[]|null=phone&&analysis?[...analysis.styles.flatMap(s=>s.findings.filter(f=>findingTier(f.id,purpose)==='must'&&!findingUsable(f)).map(f=>({kind:'ask' as const,style:s,id:f.id}))),{kind:'spec'},{kind:'contact'}]:null;
  const at=flow?Math.min(step,flow.length-1):0,current=flow?.[at];
  const askAnswer=current?.kind==='ask'?categoryAnswer(draft!.answers,current.style.id,current.id):undefined;
  const askGiven=Boolean(askAnswer&&answerGiven(askAnswer)&&askAnswer.choice!=='not_applicable');
  function goTo(n:number){setStep(n);setNudged(false);setEditing(null);requestAnimationFrame(()=>document.querySelector('.tpx-scroll')?.scrollTo({top:0}));}
  const next=()=>{
    if(!flow||!current)return;
    if(current.kind==='ask'&&!askGiven){setNudged(true);setFlash('ask');return;}
    if(current.kind==='contact'){void send();return;}
    goTo(at+1);
  };

  const fileInput=(label:ReactNode,className:string)=><label className={className}>{label}<input type="file" accept={ACCEPT} multiple aria-label="Choose tech pack files" onChange={e=>{const files=[...(e.target.files??[])];e.target.value='';void choose(files);}}/></label>;

  const pdfShown=Boolean(phase==='review'&&pdfPage&&pdfUrl);
  return <div className="tpx" data-phase={phase} data-pdf={pdfShown||undefined} data-resizing={pdfDragging||undefined} style={{'--tpx-pdf-w':pdfWidth+'px'} as CSSProperties}>
    <header className="tpx-bar">
      <Link to={exit.to} state={RETURN_STATE} className="tpx-back" aria-label={`Back to ${exit.label}`}><ArrowLeft size={15}/></Link>
      <strong className="tpx-bar-title">Tech pack</strong>
      {draft&&phase!=='upload'&&<span className="tpx-bar-file" title={draft.filename}>{draft.filename}</span>}
      <span className="tpx-bar-end">
        {testMode&&phase!=='done'&&<span className="tpx-tag" title="Sending to Ceriga isn’t connected yet. Your request is saved on this device.">Preview</span>}
        {phase==='review'&&pdfUrl&&<button type="button" className="tpx-ghost" onClick={()=>setPdfPage(p=>p?null:1)} aria-pressed={Boolean(pdfPage)}><FileText size={14}/>PDF</button>}
      </span>
    </header>

    {(error||saveError)&&<div className="tpx-alert" role="alert"><AlertCircle size={14}/><span>{error||saveError}</span><button type="button" aria-label="Dismiss" onClick={()=>{setError('');setSaveError('');}}><X size={13}/></button></div>}

    {phase==='loading'?<div className="tpx-center"><Loader2 className="tpx-spin" size={18}/></div>

    :phase==='upload'?<main className="tpx-center tpx-upload">
      <label className="tpx-drop" onDragOver={e=>{e.preventDefault();e.currentTarget.dataset.over='';}} onDragLeave={e=>{delete e.currentTarget.dataset.over;}} onDrop={e=>{e.preventDefault();delete e.currentTarget.dataset.over;void choose([...e.dataTransfer.files]);}}>
        <span className="tpx-sheets" aria-hidden="true">
          <span className="tpx-sheet tpx-sheet-back"><i/><i/><i/><i/><i/><i/></span>
          <span className="tpx-sheet tpx-sheet-mid"><svg viewBox="0 0 120 150"><path d="M20 30 H100 M20 50 H100 M20 70 H100 M20 90 H100 M20 110 H100 M50 20 V120 M75 20 V120"/></svg></span>
          <span className="tpx-sheet tpx-sheet-front">
            <GarmentFlat garment="tshirt"/>
            <svg className="tpx-dims" viewBox="0 0 120 150"><path d="M36 128 H84 M36 124 V132 M84 124 V132 M100 36 V112 M96 36 H104 M96 112 H104"/></svg>
          </span>
        </span>
        <strong>Drop your tech pack</strong>
        <small>PDF or images · JPG, PNG · up to 20 MB</small>
        <span className="tpx-btn tpx-primary">Choose files</span>
        <input type="file" accept={ACCEPT} multiple aria-label="Upload tech pack" onChange={e=>{const files=[...(e.target.files??[])];e.target.value='';void choose(files);}}/>
      </label>
      {draft&&!analysis&&<button type="button" className="tpx-link" onClick={()=>void read(new File([stored!.file],draft.filename,{type:'application/pdf'}))}>Read {firstLine(draft.filename,32)} again</button>}
    </main>

    :phase==='reading'&&draft?<Reading thumbs={thumbs} pageCount={pageCount} result={result} filename={draft.filename} purpose={purpose} onDone={()=>{setPhase('review');setResult(null);}}
      // A full AI read of a tech pack takes about a minute and a half (82 s for one page in our tests); the on-device read is quick.
      expected={checkMode==='test'?4:75+3*Math.min(pageCount||1,20)}
      contact={{name:draft.contactName,email:draft.email,purpose}} onContact={patch}/>

    :phase==='done'&&draft?<main className="tpx-center tpx-done">
      <span className="tpx-done-mark" aria-hidden="true"><Check size={18} strokeWidth={2.25}/></span>
      <h1>{draft.remote?'Order request sent':'Saved on this device'}</h1>
      <p>{draft.remote?'Your quote arrives in Orders.':'Preview mode. Nothing was sent to Ceriga yet.'}</p>
      <span className="tpx-ref">Ref {draft.id.slice(0,8).toUpperCase()}</span>
      <ol className="tpx-timeline" aria-label="Order progress">{['Sent','Quote','Sample','Production'].map((step,i)=><li key={step} data-done={i===0||undefined} data-next={i===1||undefined}><i>{i===0?<Check size={11} strokeWidth={3}/>:null}</i>{step}</li>)}</ol>
      <div className="tpx-row-actions"><Link className="tpx-btn tpx-primary" to="/orders">Orders<ArrowRight size={14}/></Link><button type="button" className="tpx-btn" onClick={restart}>New tech pack</button></div>
    </main>

    :phase==='review'&&draft&&analysis&&style?<>
      <div className="tpx-scroll">
        <main className="tpx-col">
          {pendingFile&&<div className="tpx-confirm" role="alertdialog" aria-label="Replace file"><span>Replace the file? Your edits will be cleared.</span><button type="button" className="tpx-btn tpx-small tpx-primary" onClick={()=>void read(pendingFile)}>Replace</button><button type="button" className="tpx-btn tpx-small" onClick={()=>setPendingFile(null)}>Keep</button></div>}

          {flow&&<div className="tpx-steps" aria-label={`Step ${at+1} of ${flow.length}`}>{flow.map((_,i)=><i key={i} data-done={i<at||undefined} data-on={i===at||undefined}/>)}</div>}
          {!flow||current?.kind==='spec'?<>
          {analysis.styles.length>1&&<div className="tpx-tabs" role="tablist" aria-label="Styles">{analysis.styles.map((s,i)=>{const open=missing.filter(m=>m.style.id===s.id).length;return <button key={s.id} type="button" role="tab" aria-selected={i===styleIndex} onClick={()=>{setStyleIndex(i);setEditing(null);}}>{firstLine(s.name,28)}{open?<em>{open}</em>:<Check size={12}/>}</button>;})}</div>}

          <StyleReview key={style.id} style={style} answers={draft.answers} purpose={purpose} editing={editing} flash={flash} setEditing={setEditing} onPage={setPdfPage}
            onAnswer={(id,answer)=>setAnswer(style.id,id,answer)} hideNeeded={Boolean(flow)} printKit={printKit} fileThumb={(()=>{const page=style.findings.find(f=>f.id==='drawings')?.evidence[0]?.page??1;const n=thumbs[page-1]?page:1;return {src:thumbs[n-1],page:n};})()}
            head={<>
              <div className="tpx-spec-top"><span>Draft · not sent yet</span><span>{new Date(draft.uploadedAt).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</span></div>
              <h1 title={style.name}>{style.name}</h1>
              <p className="tpx-spec-file">
                <button type="button" className="tpx-file-thumb" onClick={()=>setPdfPage(1)} aria-label="Open PDF">{thumbs[0]?<img src={thumbs[0]} alt=""/>:<FileText size={13}/>}</button>
                <span title={draft.filename}>{draft.filename}</span><em>{plural(analysis.pageCount,'page')}</em>
                {fileInput('Replace','tpx-link')}
              </p>
            </>}/>

          </>:null}
          {flow&&current?.kind==='ask'&&<AskStep key={current.style.id+current.id} style={current.style} id={current.id} answers={draft.answers} index={at} total={flow.length} multi={analysis.styles.length>1} nudged={nudged&&!askGiven} flash={flash==='ask'}
            onAnswer={a=>{setAnswer(current.style.id,current.id,a);setNudged(false);}}/>}
          {flow&&current?.kind==='spec'&&<p className="tpx-step-hint">Tap any line to change it.</p>}
          {!flow||current?.kind==='contact'?<>
          {flow&&<h1 className="tpx-step-title">Where should the quote go?</h1>}
          <section className="tpx-send" id="tpx-contact" data-flash={flash==='contact'||undefined}>
            <h2>Your order</h2>
            <p className="tpx-next">After you send, Ceriga checks your tech pack and emails you {purpose==='sample'?'a sample price and timing':'a quote'}. Nothing is made until you approve it.</p>
            <ul className="tpx-order">{analysis.styles.map((s,i)=>{const val=(id:RequirementId)=>{const v=viewOf(s,s.findings.find(f=>f.id===id)!,draft.answers);return v.state==='empty'?'':shortValue(id,v.text);};const rawQty=val('quantities'),qty=rawQty.match(/\d[\d,.]*\s*(?:units|pcs|pieces)/i)?.[0]??firstLine(rawQty,18),fabric=val('materials');
              return <li key={s.id}><button type="button" onClick={()=>{setStyleIndex(i);document.querySelector('.tpx-scroll')?.scrollTo({top:0,behavior:reducedMotion()?'auto':'smooth'});}}>
                <span className="tpx-order-text"><strong>{firstLine(s.name,48)}</strong><small>{fabric||'Fabric needed'}</small></span>
                <span className="tpx-order-qty" data-empty={!qty||undefined}>{qty||(purpose==='quote'?'Qty needed':'Sample')}</span>
              </button></li>;})}</ul>
            <div className="tpx-seg" role="radiogroup" aria-label="Request">
              {(['quote','sample'] as const).map(value=><button key={value} type="button" role="radio" aria-checked={purpose===value} onClick={()=>patch({purpose:value})}>{value==='quote'?'Price quote':'Sample first'}</button>)}
            </div>
            <div className="tpx-two">
              <label className="tpx-field"><span>Name</span><input id="tpx-name" autoComplete="name" maxLength={200} value={draft.contactName} onChange={e=>patch({contactName:e.target.value})}/></label>
              <label className="tpx-field"><span>Email</span><input id="tpx-email" type="email" autoComplete="email" maxLength={254} value={draft.email} onChange={e=>patch({email:e.target.value})}/></label>
            </div>
            {noteOpen||draft.notes?<label className="tpx-field"><span>Note</span><textarea rows={2} maxLength={12000} value={draft.notes} onChange={e=>patch({notes:e.target.value})} placeholder="Dates, budget…"/></label>
            :<button type="button" className="tpx-link" onClick={()=>setNoteOpen(true)}><Plus size={13}/>Add a note</button>}
          </section>
          </>:null}
        </main>
      </div>
      {flow?<footer className="tpx-sendbar tpx-stepbar">
        {at>0&&<button type="button" className="tpx-btn tpx-back-btn" onClick={()=>goTo(at-1)} aria-label="Back"><ArrowLeft size={16}/></button>}
        <button type="button" className="tpx-btn tpx-primary tpx-send-btn" disabled={sending} onClick={next}>{sending?<><Loader2 className="tpx-spin" size={14}/>Sending</>:current?.kind==='contact'?<>{testMode?'Save request':'Send to manufacturer'}<ArrowRight size={14}/></>:current?.kind==='spec'?'Looks right':'Next'}</button>
      </footer>
      :<footer className="tpx-sendbar">
        <span className="tpx-track" aria-hidden="true">{steps.map((done,i)=><i key={i} data-done={done||undefined}/>)}</span>
        <button type="button" className="tpx-sendbar-state" data-ready={ready&&contactOk||undefined} onClick={()=>void blocker()} disabled={ready&&contactOk}>{!ready?`${missing.length} needed`:!contactOk?'Add your email':'Ready'}</button>
        <button type="button" className="tpx-btn tpx-primary tpx-send-btn" disabled={sending} onClick={()=>void send()}>{sending?<><Loader2 className="tpx-spin" size={14}/>Sending</>:<>{testMode?'Save request':'Send to manufacturer'}<ArrowRight size={14}/></>}</button>
      </footer>}
      {pdfPage&&pdfUrl&&<aside className="tpx-pdf" aria-label="Your PDF">
        <div className="tpx-pdf-resize" role="separator" aria-orientation="vertical" aria-label="Resize PDF" aria-valuenow={pdfWidth} tabIndex={0} onPointerDown={resizePdf} onKeyDown={nudgePdf} onDoubleClick={()=>setPdfWidth(520)}/>
        <header><FileText size={14}/><strong>Page {pdfPage}</strong><a href={pdfUrl+'#page='+pdfPage} target="_blank" rel="noreferrer">Open page</a><button type="button" aria-label="Close PDF" onClick={()=>setPdfPage(null)}><X size={15}/></button></header>
        <iframe key={pdfPage} title="Your tech pack PDF" src={pdfUrl+'#page='+pdfPage+'&view=FitH'}/>
      </aside>}
    </>
    :<main className="tpx-center"><button type="button" className="tpx-btn" onClick={()=>setPhase('upload')}>Start again</button></main>}
  </div>;
}

/* ---------- Reading: pages scan, fields fill in as they're found ---------- */
function Reading({thumbs,pageCount,result,filename,purpose,onDone,expected,contact,onContact}:{thumbs:string[];pageCount:number;result:TechPackAnalysis|null;filename:string;purpose:Purpose;onDone:()=>void;expected:number;contact:{name:string;email:string;purpose:Purpose};onContact:(value:Partial<TechPackDraft>)=>void}){
  const pages=Math.max(1,Math.min(pageCount||3,8));
  const reduce=reducedMotion();
  const [active,setActive]=useState(0),[cursor,setCursor]=useState(0),[filled,setFilled]=useState(0),[canFill,setCanFill]=useState(false);
  const [started]=useState(()=>Date.now()),[elapsed,setElapsed]=useState(0);
  useEffect(()=>{if(result)return;const t=setInterval(()=>setElapsed((Date.now()-started)/1000),500);return()=>clearInterval(t);},[result,started]);
  const done=useRef(onDone);done.current=onDone;
  useEffect(()=>{const t=setInterval(()=>setActive(a=>(a+1)%pages),reduce?1600:900);return()=>clearInterval(t);},[pages,reduce]);
  useEffect(()=>{if(result)return;const t=setInterval(()=>setCursor(c=>(c+1)%ORDER.length),reduce?1400:700);return()=>clearInterval(t);},[result,reduce]);
  // Hold the scan long enough to be seen, even when the read is instant.
  useEffect(()=>{const t=setTimeout(()=>setCanFill(true),reduce?300:1300);return()=>clearTimeout(t);},[reduce]);
  useEffect(()=>{
    if(!result||!canFill)return;
    if(filled>=ORDER.length){const t=setTimeout(()=>done.current(),reduce?250:520);return()=>clearTimeout(t);}
    const t=setTimeout(()=>setFilled(f=>reduce?ORDER.length:f+1),reduce?0:75);
    return()=>clearTimeout(t);
  },[result,canFill,filled,reduce]);
  const style=result?.styles[0];
  const answers=useMemo(()=>result?defaultAnswers(result):{},[result]);
  const toAdd=result?outstandingFindings({analysis:result,answers:{},purpose}).length:0;
  // Steady progress against the expected time (about 80% at the estimate, still creeping after it), then the fields fill.
  const progress=result?.9+.1*filled/ORDER.length:.92*(1-Math.exp(-1.7*elapsed/expected));
  const left=Math.max(0,expected-elapsed);
  const wait=expected<=10?'':left>60?'About '+Math.ceil(left/60)+' min left':left>8?'About '+Math.ceil(left/5)*5+' s left':'Almost done…';
  const longWait=expected>10&&!result;
  const finished=Boolean(result)&&filled>=ORDER.length;
  const stack=Math.min(pages,4);
  return <main className="tpx-reading" aria-live="polite" aria-busy={!result}>
    <div className="tpx-progress" aria-hidden="true"><i style={{transform:`scaleX(${progress})`}}/></div>
    <div className="tpx-read-grid">
      <div className="tpx-doc" aria-hidden="true" data-done={finished||undefined}>
        {Array.from({length:pages},(_,i)=>{const depth=(i-active+pages)%pages;return <span key={i} className="tpx-page" data-depth={depth<stack?depth:'hidden'} data-front={depth===0&&!finished||undefined}>
          {thumbs[i]?<img src={thumbs[i]} alt=""/>:<i className="tpx-page-blank"/>}
        </span>;})}
        {pageCount>0&&<span className="tpx-doc-count">{finished?plural(pageCount,'page'):`${active+1} / ${pageCount}`}</span>}
      </div>
      <div className="tpx-read-side">
        <h1>{finished?(toAdd?`${toAdd} to add`:'All read'):'Reading your tech pack'}</h1>
        <p className="tpx-reading-sub">{style?`${GARMENT_NAME[style.garment]} · ${firstLine(style.name,40)}`:wait?<>{wait} · <span>{LABELS[ORDER[cursor]]}</span></>:pageCount?`Page ${active+1} of ${pageCount}`:firstLine(filename,40)}</p>
    <ul className="tpx-fields">
      {ORDER.map((id,i)=>{
        const finding=style?.findings.find(f=>f.id===id);
        const view=finding&&i<filled?viewOf(style!,finding,answers):null;
        const state=view?view.state:!result&&i===cursor?'scan':'wait';
        return <li key={id} data-state={state} data-optional={findingTier(id,purpose)==='optional'||undefined}>
          <span className="tpx-field-icon">{ICON[id](13)}</span>
          <span className="tpx-field-label">{LABELS[id]}</span>
          <span className="tpx-field-value">{view?(view.state==='empty'?(findingTier(id,purpose)==='optional'?'—':'Needed'):shortValue(id,view.text)):<i className="tpx-bar-shimmer"/>}</span>
          <span className="tpx-field-mark">{view&&['found','answered','none'].includes(view.state)?<Check size={12} strokeWidth={2.5}/>:null}</span>
        </li>;
      })}
    </ul>
        {longWait&&<div className="tpx-wait">
          <p><strong>While you wait</strong>You can leave this tab open; your file is saved.</p>
          <div className="tpx-seg" role="radiogroup" aria-label="Request">
            {(['quote','sample'] as const).map(value=><button key={value} type="button" role="radio" aria-checked={contact.purpose===value} onClick={()=>onContact({purpose:value})}>{value==='quote'?'Price quote':'Sample first'}</button>)}
          </div>
          <div className="tpx-two">
            <label className="tpx-field"><span>Name</span><input autoComplete="name" maxLength={200} value={contact.name} onChange={e=>onContact({contactName:e.target.value})}/></label>
            <label className="tpx-field"><span>Email</span><input type="email" autoComplete="email" maxLength={254} value={contact.email} onChange={e=>onContact({email:e.target.value})}/></label>
          </div>
        </div>}
      </div>
    </div>
  </main>;
}

/* ---------- Prints pulled from the PDF: keep, remove, download, or add your own ---------- */
/** What the print gives at print size. Under 150 DPI is flagged so the customer can send the original. */
function printQuality(p:TechPackPrint):{text:string;low:boolean}{
  if(p.source==='vector')return {text:'Vector: sharp at any size',low:false};
  if(p.dpi&&p.widthCm)return p.dpi<150?{text:`Too small for ${p.widthCm} cm. Upload the original file.`,low:true}:{text:`Sharp at ${p.widthCm} cm`,low:false};
  const maxCm=Math.floor(p.width/300*2.54);
  if(p.width/150*2.54<8)return {text:'Too small to print well. Upload the original file.',low:true};
  return {text:`Good for prints up to ${maxCm} cm wide`,low:false};
}
type PrintKit={prints:TechPackPrint[];scanning:boolean;urls:Record<string,string>;toggle:(id:string)=>void;add:(files:File[])=>void};
function Prints({kit}:{kit:PrintKit}){
  const {prints,scanning,urls,toggle,add}=kit;
  return <div className="tpx-prints">
    {scanning&&<p className="tpx-prints-note"><Loader2 className="tpx-spin" size={12}/>Looking for prints in your file…</p>}
    {!scanning&&!prints.some(p=>p.source!=='upload')&&<p className="tpx-prints-note">No prints found in your file.</p>}
    <ul>
      {prints.map(p=><li key={p.id} data-removed={!p.kept||undefined}>
        <span className="tpx-print-img">{urls[p.id]&&<img src={urls[p.id]} alt={p.filename}/>}</span>
        <span className="tpx-print-meta">{p.width}×{p.height}{p.page?` · p.${p.page}`:''}</span>
        {(()=>{const q=printQuality(p);return <span className="tpx-print-quality" data-low={q.low||undefined}>{q.text}</span>;})()}
        <span className="tpx-print-actions">
          {urls[p.id]&&<a href={urls[p.id]} download={p.filename} aria-label={'Download '+p.filename} title="Download PNG"><Download size={13}/></a>}
          {p.svgId&&urls[p.svgId]&&<a href={urls[p.svgId]} download={p.filename.replace(/\.png$/,'.svg')} aria-label={'Download SVG of '+p.filename} title="Download SVG" className="tpx-print-svg">SVG</a>}
          <button type="button" onClick={()=>toggle(p.id)} aria-label={(p.kept?'Remove ':'Keep ')+p.filename}>{p.kept?<X size={13}/>:<Plus size={13}/>}</button>
        </span>
        {!p.kept&&<span className="tpx-print-off">Removed</span>}
      </li>)}
      <li className="tpx-print-add"><label><Plus size={16}/><span>Add your own</span>
        <input type="file" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`} multiple aria-label="Add prints" onChange={e=>{const files=[...(e.target.files??[])];e.target.value='';add(files);}}/></label></li>
    </ul>
  </div>;
}

/* ---------- Phone: one question per screen ---------- */
function useNarrow(){
  const query='(max-width: 640px)';
  const [narrow,setNarrow]=useState(()=>typeof window!=='undefined'&&window.matchMedia(query).matches);
  useEffect(()=>{const mq=window.matchMedia(query),on=()=>setNarrow(mq.matches);on();mq.addEventListener('change',on);return()=>mq.removeEventListener('change',on);},[]);
  return narrow;
}
const QTY_HINT:Record<string,string>={'50':'Sample run','100':'Small first run','300':'Better price','500':'Best unit price'};
function AskStep({style,id,answers,index,total,multi,nudged,flash,onAnswer}:{style:TechPackStyle;id:RequirementId;answers:Answers;index:number;total:number;multi:boolean;nudged:boolean;flash:boolean;onAnswer:(a:TechPackAnswer|undefined)=>void}){
  const answer=categoryAnswer(answers,style.id,id);
  const choices=quickChoices(id,style.garment,'');
  const picked=(text:string)=>answer?.choice==='provided'&&answer.text===text;
  const typed=answer?.choice==='provided'&&!choices.some(c=>c.text===answer.text)?answer.text:'';
  const found=ORDER.filter(x=>x!==id&&['found','answered'].includes(viewOf(style,style.findings.find(f=>f.id===x)!,answers).state)).slice(0,4).map(x=>LABELS[x].toLowerCase());
  return <section className="tpx-ask" data-flash={flash||undefined}>
    <p className="tpx-ask-count">{index+1} of {total}{multi?' · '+firstLine(style.name,28):''}</p>
    <h1>{id==='quantities'?'How many do you need?':ASK[id]??LABELS[id]}</h1>
    <div className="tpx-options" role="radiogroup" aria-label={ASK[id]??LABELS[id]}>
      {choices.map(c=>{const [head,...rest]=c.label.split(', ');const hint=id==='quantities'?QTY_HINT[c.label]:rest.join(', ');
        return <button key={c.label} type="button" role="radio" aria-checked={picked(c.text)} className="tpx-option" onClick={()=>onAnswer({choice:'provided',text:c.text,confirmed:true,optionId:'quick'})}>
          <strong>{id==='quantities'?c.text:head}</strong>{hint&&<small>{hint}</small>}
        </button>;})}
      {id!=='identity'&&<button type="button" role="radio" aria-checked={answer?.choice==='please_advise'} className="tpx-option" onClick={()=>onAnswer({choice:'please_advise',text:ADVISE,confirmed:true})}><strong>Not sure yet</strong><small>Ceriga suggests</small></button>}
    </div>
    <textarea className="tpx-input tpx-answer" rows={1} value={typed} placeholder="Or type your own" maxLength={12000}
      onChange={e=>onAnswer(e.target.value?{choice:'provided',text:e.target.value,confirmed:true}:undefined)}/>
    {nudged?<p className="tpx-ask-error" role="alert">Pick one or type it</p>
    :found.length>0&&<p className="tpx-ask-found"><Check size={12} strokeWidth={2.5}/>Read from your file: {found.join(', ')}</p>}
  </section>;
}

/* ---------- Review one style: a coloured spec sheet, then what's needed, then every spec line ---------- */
const TONE:Record<ViewState,'ok'|'warn'|'empty'>={found:'ok',answered:'ok',none:'ok',check:'warn',default:'warn',advise:'warn',empty:'empty'};
function StyleReview({style,answers,purpose,editing,flash,setEditing,onPage,onAnswer,head,hideNeeded,printKit,fileThumb}:{printKit:PrintKit;fileThumb?:{src?:string;page:number};style:TechPackStyle;answers:Answers;purpose:Purpose;editing:string|null;flash:string|null;setEditing:(key:string|null)=>void;onPage:(page:number)=>void;onAnswer:(id:RequirementId,answer:TechPackAnswer|undefined)=>void;head:ReactNode;hideNeeded?:boolean}){
  const byId=(id:RequirementId)=>style.findings.find(f=>f.id===id)!;
  const view=(id:RequirementId)=>viewOf(style,byId(id),answers);
  const needed=ORDER.filter(id=>findingTier(id,purpose)==='must'&&!findingUsable(byId(id)));
  const hasPrints=printKit.prints.length>0;
  const FACT_IDS:RequirementId[]=['materials','colours','measurements','quantities'];
  // Fabric, colour, sizes and quantity live in the cards at the top, so the list doesn't repeat them.
  const core=ORDER.filter(id=>!FACT_IDS.includes(id)&&(hideNeeded||!needed.includes(id))&&(findingTier(id,purpose)!=='optional'||(id==='artwork'&&hasPrints)));
  const extras=ORDER.filter(id=>!needed.includes(id)&&findingTier(id,purpose)==='optional'&&!(id==='artwork'&&hasPrints));
  const colourView=view('colours'),colours=colourView.state==='empty'?[]:coloursIn(colourView.answer&&answerGiven(colourView.answer)?colourView.text:colourView.text+' '+(byId('colours').value||''));
  const main=colours[0]??'#e6e1d8';
  const sizeText=view('measurements').text+'\n'+(byId('measurements').value||'');
  const sizes=sizesIn(sizeText),cm=cmIn(sizeText);
  const smooth=reducedMotion()?'auto':'smooth';
  const jump=(id:RequirementId)=>{
    const key=answerKey(style.id,id),toCard=needed.includes(id)&&!hideNeeded;
    if(toCard){requestAnimationFrame(()=>document.getElementById('tpx-'+key)?.scrollIntoView({behavior:smooth,block:'center'}));return;}
    setEditing(editing===key?null:key);
    requestAnimationFrame(()=>document.getElementById('tpx-fact-editor')?.scrollIntoView({behavior:smooth,block:'nearest'}));
  };
  const fact=(id:RequirementId,label:string,visual:ReactNode)=>{
    const v=view(id),need=needed.includes(id)&&v.state==='empty';
    const open=editing===answerKey(style.id,id),tag=TAG[v.state];
    return <button key={id} type="button" className="tpx-fact" data-tone={need?'need':TONE[v.state]} data-open={open||undefined} aria-expanded={open} onClick={()=>jump(id)} title={TAG_HELP[v.state]}>
      <span className="tpx-fact-visual">{visual}</span>
      <span className="tpx-fact-label">{label}{tag&&<em data-tone={v.state}>{tag}</em>}</span>
      <span className="tpx-fact-value">{need?'Add':shortValue(id,v.text)||'—'}</span>
    </button>;
  };
  const qty=view('quantities');
  const kept=printKit.prints.filter(p=>p.kept).length;
  const row=(id:RequirementId)=>{
    const finding=byId(id),v=viewOf(style,finding,answers),key=answerKey(style.id,id),open=editing===key,tag=TAG[v.state];
    return <li key={id} id={'tpx-row-'+key} className="tpx-row" data-tone={TONE[v.state]} data-open={open||undefined}>
      <button type="button" className="tpx-row-head" aria-expanded={open} onClick={()=>setEditing(open?null:key)}>
        <span className="tpx-row-icon">{ICON[id](14)}</span>
        <span className="tpx-row-label">{LABELS[id]}</span>
        <span className="tpx-row-value">{id==='artwork'&&kept?`${plural(kept,'print')} attached`:v.state==='empty'?(findingTier(id,purpose)==='optional'?'Not in your file':'Add'):open?v.text:shortValue(id,v.text)}</span>
        {tag?<span className="tpx-chip-tag" data-tone={v.state} title={TAG_HELP[v.state]}>{tag}</span>:TONE[v.state]==='ok'?<Check className="tpx-tick" size={13} strokeWidth={2.5}/>:<Plus className="tpx-row-plus" size={13}/>}
      </button>
      {id==='artwork'&&<Prints kit={printKit}/>}
      {open&&<Editor style={style} finding={finding} answer={v.answer} onAnswer={a=>onAnswer(id,a)} onPage={onPage} onClose={()=>setEditing(null)}/>}
    </li>;
  };
  return <>
    <section className="tpx-spec" style={{'--tpx-g':main} as CSSProperties}>
      <div className="tpx-spec-stage">
        <span className="tpx-spec-kind">{GARMENT_NAME[style.garment]}</span>
        <span className="tpx-spec-art"><GarmentFlat garment={style.garment} fill={main} draw/>{cm&&<span className="tpx-spec-dim"><i/>{cm} cm</span>}</span>
        {fileThumb&&<button type="button" className="tpx-spec-file-thumb" onClick={()=>onPage(fileThumb.page)} title="Open your file">{fileThumb.src?<img src={fileThumb.src} alt=""/>:<FileText size={14}/>}<span>Your file</span></button>}
        {colours.length>1&&<span className="tpx-spec-ways">{colours.map(c=><i key={c} style={{background:c}}/>)}</span>}
      </div>
      <div className="tpx-spec-info">
        {head}
        <div className="tpx-facts">
          {fact('materials','Fabric',<i className="tpx-swatch" style={{'--c':main} as CSSProperties}/>)}
          {fact('colours','Colour',<span className="tpx-dots">{(colours.length?colours:[main]).slice(0,4).map(c=><i key={c} style={{background:c}}/>)}</span>)}
          {fact('measurements','Sizes',sizes.length?<span className="tpx-sizes">{sizes.slice(0,6).map(s=><b key={s}>{s}</b>)}</span>:<span className="tpx-fact-icon"><Ruler size={16}/></span>)}
          {fact('quantities','Quantity',<strong className="tpx-qty">{qty.state==='empty'?'—':qtyIn(qty.text)||'—'}</strong>)}
        </div>
        {(()=>{const id=FACT_IDS.find(x=>editing===answerKey(style.id,x)&&!(needed.includes(x)&&!hideNeeded));if(!id)return null;const finding=byId(id),v=view(id);
          return <div className="tpx-fact-editor" id="tpx-fact-editor">
            <p className="tpx-fact-full"><strong>{LABELS[id]}</strong>{v.state==='empty'?'Not in your file yet.':v.text}</p>
            <Editor style={style} finding={finding} answer={v.answer} onAnswer={a=>onAnswer(id,a)} onPage={onPage} onClose={()=>setEditing(null)}/>
          </div>;})()}
      </div>
    </section>
    {needed.length>0&&!hideNeeded&&<section className="tpx-section">
      {(()=>{const left=needed.filter(id=>!answerGiven(categoryAnswer(answers,style.id,id))).length;return <h2>To add <span data-done={!left||undefined}>{left||<Check size={11} strokeWidth={3}/>}</span></h2>;})()}
      <div className="tpx-needed">{needed.map(id=>{
        const answer=categoryAnswer(answers,style.id,id),key=answerKey(style.id,id),given=answerGiven(answer)&&answer?.choice!=='not_applicable';
        return <div key={id} id={'tpx-'+key} className="tpx-need" data-done={given||undefined} data-flash={flash===key||undefined}>
          <header><span className="tpx-row-icon">{ICON[id](14)}</span><strong>{ASK[id]??LABELS[id]}</strong>{given&&<Check className="tpx-tick" size={13} strokeWidth={2.5}/>}</header>
          <Choices id={id} style={style} finding={byId(id)} answer={answer} onAnswer={a=>onAnswer(id,a)} must/>
        </div>;
      })}</div>
    </section>}
    <section className="tpx-section">
      <h2>Spec</h2>
      <ul className="tpx-rows">{core.map(row)}</ul>
    </section>
    <section className="tpx-section">
      <h2>Extras <small>Optional</small></h2>
      <ul className="tpx-rows">{extras.map(row)}</ul>
    </section>
  </>;
}

function Choices({id,style,finding,answer,onAnswer,must}:{id:RequirementId;style:TechPackStyle;finding:Finding;answer?:TechPackAnswer;onAnswer:(a:TechPackAnswer|undefined)=>void;must?:boolean}){
  const choices=quickChoices(id,style.garment,must?'':finding.question);
  const text=answer?.choice==='provided'?answer.text:'';
  const advise=id!=='identity';
  return <div className="tpx-choices">
    <div className="tpx-chips">
      {choices.map(c=><button key={c.label} type="button" aria-pressed={answer?.choice==='provided'&&answer.text===c.text} onClick={()=>onAnswer({choice:'provided',text:c.text,confirmed:true,optionId:'quick'})}>{c.label}</button>)}
      {advise&&<button type="button" aria-pressed={answer?.choice==='please_advise'} onClick={()=>onAnswer({choice:'please_advise',text:ADVISE,confirmed:true})}>{ADVISE}</button>}
      {!must&&findingTier(id)==='optional'&&<button type="button" aria-pressed={answer?.choice==='not_applicable'} onClick={()=>onAnswer({choice:'not_applicable',text:'Not needed',confirmed:true})}>Not needed</button>}
    </div>
    <textarea className="tpx-input tpx-answer" rows={1} value={text} placeholder={must?'Or type it…':'Add or correct…'} maxLength={12000}
      onChange={e=>onAnswer(e.target.value?{choice:'provided',text:e.target.value,confirmed:true}:undefined)}/>
  </div>;
}

function Editor({style,finding,answer,onAnswer,onPage,onClose}:{style:TechPackStyle;finding:Finding;answer?:TechPackAnswer;onAnswer:(a:TechPackAnswer|undefined)=>void;onPage:(page:number)=>void;onClose:()=>void}){
  const pages=[...new Set(finding.evidence.map(e=>e.page))].slice(0,6);
  const def=DEFAULT_ANSWERS[finding.id];
  const hint=finding.status!=='found'&&finding.missingDetails?.length?finding.missingDetails.slice(0,2).join(' · '):'';
  const canReset=answer&&!(answer.optionId==='default')&&(finding.status==='found'||def);
  return <div className="tpx-editor">
    {hint&&<p className="tpx-editor-hint">{hint}</p>}
    <Choices id={finding.id} style={style} finding={finding} answer={answer} onAnswer={onAnswer}/>
    <div className="tpx-editor-foot">
      {pages.map(p=><button key={p} type="button" className="tpx-pagechip" onClick={()=>onPage(p)}>p.{p}</button>)}
      {canReset&&<button type="button" className="tpx-link" onClick={()=>onAnswer(def&&finding.status!=='found'?{choice:'provided',text:def,confirmed:true,optionId:'default'}:undefined)}>Reset</button>}
      <button type="button" className="tpx-btn tpx-small" onClick={onClose}>Done</button>
    </div>
  </div>;
}
