import {TechPackEvidence,validateEvidenceFile} from '../components/TechPackEvidence';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Link} from 'react-router';
import {AlertCircle,ArrowLeft,ArrowRight,Brush,Check,CheckCircle2,ChevronRight,FileText,Hash,Layers,Loader2,MessageCircleQuestion,Package,Palette,Paperclip,PenLine,Ruler,Scissors,Shirt,Tag,Upload,X} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {analyseUploadedTechPack,loadTechPackDraft,clearTechPackDraft,reviewTechPackAnswers,saveTechPackDraft,submitTechPack,validateTechPackPdf,type StoredTechPack} from '../lib/techPackIntake';
import {TECH_PACK_CHECKLIST_VERSION,TECH_PACK_CHECKLIST,answerKey,answersAwaitingReview,findingComplete,outstandingFindings,readyToSubmit,reviewIsCurrent,type Finding,type RequirementId,type TechPackAnswer,type TechPackDraft,type TechPackAttachment,type TechPackStyle} from '../../../shared/techPackIntake';
import './tech-pack-intake.css';

type Step='upload'|'check'|'fix'|'submit'|'done';
const STEPS:{id:Exclude<Step,'done'>;label:string}[]=[{id:'upload',label:'Upload'},{id:'check',label:'Check'},{id:'fix',label:'Fill gaps'},{id:'submit',label:'Submit'}];
const ICONS:Record<RequirementId,ReactNode>={identity:<Shirt size={18}/>,drawings:<PenLine size={18}/>,measurements:<Ruler size={18}/>,materials:<Layers size={18}/>,colours:<Palette size={18}/>,construction:<Scissors size={18}/>,trims:<Paperclip size={18}/>,artwork:<Brush size={18}/>,labels:<Tag size={18}/>,packaging:<Package size={18}/>,quantities:<Hash size={18}/>};
const EXAMPLES:Partial<Record<RequirementId,string>>={
  identity:'e.g. Style HD-01 “Heavyweight hoodie”, regular fit',measurements:'e.g. Base size M: chest 58 cm, body length 70 cm, sleeve 64 cm. Sizes S–XL',
  materials:'e.g. 100% cotton fleece, 450 GSM; rib 95% cotton 5% elastane',colours:'e.g. Body black (Pantone 19-4006 TCX), drawcord white',
  construction:'e.g. Flatlock side seams, 2 cm twin-needle hem, set-in sleeves',trims:'e.g. YKK #5 metal zip, 60 cm, antique brass',
  artwork:'e.g. Screen print, 24 × 18 cm, 8 cm below collar, 2 colours',labels:'e.g. Woven main label 5 × 2.5 cm inside back neck',
  packaging:'e.g. Individual clear polybag, standard fold',quantities:'e.g. 300 units: S 60, M 120, L 90, XL 30',
};
const fileSize=(bytes:number)=>bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1024/1024).toFixed(1)+' MB';
const rule=(id:RequirementId)=>TECH_PACK_CHECKLIST.find(item=>item.id===id)!;
type Item={style:TechPackStyle;finding:Finding;key:string};
type ItemState='todo'|'more'|'answered'|'done'|'optional';

export function TechPackIntake(){
  const {user,authReady}=useAuth();
  const owner=user?.id??user?.email??'guest';
  const [stored,setStored]=useState<StoredTechPack>();
  const [purpose,setPurpose]=useState<'quote'|'sample'>('quote');
  const [ready,setReady]=useState(false),[step,setStep]=useState<Step>('upload'),[busy,setBusy]=useState<'analyse'|'review'|'submit'|null>(null);
  const [error,setError]=useState(''),[notice,setNoticeState]=useState<{text:string;step:Step}|null>(null),[saveError,setSaveError]=useState(''),[pdfUrl,setPdfUrl]=useState('');
  const [activeStyle,setActiveStyle]=useState(0),[page,setPage]=useState(1),[focus,setFocus]=useState<string|null>(null),[pdfOpen,setPdfOpen]=useState(false),[replacing,setReplacing]=useState(false);
  const generation=useRef(0);
  const draft=stored?.draft,analysis=draft?.analysis;

  useEffect(()=>{
    if(!authReady)return;
    const current=++generation.current;setReady(false);setStored(undefined);setBusy(null);
    loadTechPackDraft(owner).then(async value=>{
      if(value?.draft.analysis?.mode==='test'&&!value.draft.submittedAt&&value.draft.analysis.checklistVersion!==TECH_PACK_CHECKLIST_VERSION){
        const result=await analyseUploadedTechPack(value.draft,value.file);
        value={...value,draft:{...value.draft,...result,answers:{},consent:false}};
        await saveTechPackDraft(owner,value);
      }
      if(current!==generation.current)return;
      setStored(value);setStep(value?.draft.submittedAt?'done':value?.draft.analysis?(outstandingFindings(value.draft).length?'fix':'check'):'upload');setReady(true);
    }).catch(()=>{if(current===generation.current){setError('Your saved draft could not be opened. You can upload the PDF again.');setReady(true);}});
    return()=>{generation.current++;};
  },[owner,authReady]);
  useEffect(()=>{
    if(!stored?.file){setPdfUrl('');return;}
    const url=URL.createObjectURL(stored.file);setPdfUrl(url);return()=>URL.revokeObjectURL(url);
  },[stored?.file]);
  useEffect(()=>{
    if(!ready||!stored)return;
    const timeout=setTimeout(()=>{saveTechPackDraft(owner,stored).then(()=>setSaveError('')).catch(e=>setSaveError(e.message));},300);
    return()=>clearTimeout(timeout);
  },[owner,ready,stored]);
  // A message belongs to the screen it was shown on and fades after a few seconds.
  const setNotice=(text:string,forStep:Step='fix')=>setNoticeState(text?{text,step:forStep}:null);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNoticeState(null),3200);return()=>clearTimeout(t);},[notice]);

  const patch=(value:Partial<TechPackDraft>)=>setStored(old=>old?{...old,draft:{...old.draft,...value}}:old);
  const selectFile=async(file:File)=>{
    setError('');
    try{
      await validateTechPackPdf(file);
      const next:StoredTechPack={file,draft:{id:crypto.randomUUID(),filename:file.name,uploadedAt:new Date().toISOString(),purpose:draft?.purpose??purpose,
        analysis:null,answers:{},contactName:user?.name??'',email:user?.email??'',notes:'',consent:false,remote:false}};
      await saveTechPackDraft(owner,next);setStored(next);setActiveStyle(0);setStep('upload');setPage(1);setFocus(null);setReplacing(false);
    }catch(e){setError(e instanceof Error?e.message:'The file could not be opened.');}
  };
  const analyse=async()=>{
    if(!stored||busy)return;setBusy('analyse');setError('');
    const current=generation.current;
    try{
      await saveTechPackDraft(owner,stored);
      const result=await analyseUploadedTechPack(stored.draft,stored.file);
      if(current!==generation.current)return;
      const next={...stored,draft:{...stored.draft,...result,answers:{},consent:false}};
      await saveTechPackDraft(owner,next);setStored(next);setActiveStyle(0);setFocus(null);setStep('check');
    }catch(e){if(current===generation.current)setError(e instanceof Error?e.message:'The check failed. Please retry.');}
    finally{if(current===generation.current)setBusy(null);}
  };

  // Everything that still needs the customer, in reading order across styles.
  const items=useMemo<Item[]>(()=>analysis?analysis.styles.flatMap(style=>style.findings.filter(finding=>{
    const answer=draft!.answers[answerKey(style.id,finding.id)];
    return !findingComplete(finding,undefined)||Boolean(answer)||['missing','unclear','conflicting'].includes(finding.status);
  }).map(finding=>({style,finding,key:answerKey(style.id,finding.id)}))):[],[analysis,draft?.answers]);
  const stateOf=(item:Item):ItemState=>{
    const answer=draft?.answers[item.key];
    if(answer&&reviewIsCurrent(answer))return answer.review!.status==='needs_more'?'more':'done';
    if(answer?.confirmed&&findingComplete(item.finding,answer))return answer.text.trim()?'answered':'done';
    if(!answer&&findingComplete(item.finding,undefined)&&item.finding.status!=='found')return 'optional';
    return findingComplete(item.finding,answer)?'done':'todo';
  };
  const outstanding=draft?outstandingFindings(draft):[];
  const awaiting=draft?answersAwaitingReview(draft):[];
  const canSubmit=draft?readyToSubmit(draft):false;
  const focused=items.find(item=>item.key===focus)??items.find(item=>stateOf(item)==='more')??items.find(item=>stateOf(item)==='todo')??items[0];
  const nextOpen=(after?:string)=>{const start=items.findIndex(item=>item.key===after);return [...items.slice(start+1),...items.slice(0,Math.max(0,start))].find(item=>['todo','more'].includes(stateOf(item)));};

  const editAnswer=(item:Item,value:Partial<TechPackAnswer>)=>{
    if(!draft)return;
    const prior=draft.answers[item.key]??{choice:'provided' as const,text:'',confirmed:false};
    patch({answers:{...draft.answers,[item.key]:{...prior,...value}},consent:false});
  };
  const saveAndNext=(item:Item)=>{
    const answer=draft?.answers[item.key];
    if(!answer?.text.trim()){setError('Add your answer first, or choose “Ask Ceriga to advise”.');return;}
    setError('');editAnswer(item,{confirmed:true});
    const next=nextOpen(item.key);setFocus(next?.key??item.key);
    if(!next)setNotice('All questions answered. Check your answers to continue.');
  };
  const notNeeded=(item:Item)=>{
    editAnswer(item,{choice:'not_applicable',text:item.finding.id==='labels'?'No custom labels needed.':item.finding.id==='packaging'?'Standard packing is fine.':'Not part of this design.',confirmed:true});
    const next=nextOpen(item.key);setFocus(next?.key??item.key);
  };
  const checkAnswers=async()=>{
    if(!stored||busy)return;setBusy('review');setError('');
    const current=generation.current;
    try{
      const answers=await reviewTechPackAnswers(stored.draft);
      if(current!==generation.current)return;
      const next={...stored,draft:{...stored.draft,answers,consent:false}};
      setStored(next);await saveTechPackDraft(owner,next);
      const more=Object.entries(answers).filter(([,answer])=>answer.review?.status==='needs_more'&&reviewIsCurrent(answer));
      if(more.length){setFocus(more[0][0]);setStep('fix');setNotice(more.length===1?'One answer needs a little more detail.':more.length+' answers need a little more detail.');}
      else if(readyToSubmit(next.draft)){setStep('submit');}
      else setStep('fix');
    }catch(e){if(current===generation.current)setError(e instanceof Error?e.message:'Your answers could not be checked. Please retry.');}
    finally{if(current===generation.current)setBusy(null);}
  };
  const submit=async()=>{
    if(!stored||busy)return;setBusy('submit');setError('');
    const current=generation.current;
    try{
      const submittedAt=await submitTechPack(stored.draft,stored.file);
      const next={...stored,draft:{...stored.draft,submittedAt,remote:stored.draft.analysis?.mode!=='test'}};
      await saveTechPackDraft(owner,next);
      if(current===generation.current){setStored(next);setStep('done');}
    }catch(e){if(current===generation.current)setError(e instanceof Error?e.message:'Submission failed. Please retry.');}
    finally{if(current===generation.current)setBusy(null);}
  };
  const addEvidence=async(item:Item,file:File,kind:TechPackAttachment['kind'])=>{
    if(!stored)return;
    const mime=await validateEvidenceFile(file),files=stored.attachmentFiles??{};
    if(Object.keys(files).length>=12||Object.values(files).reduce((sum,f)=>sum+f.size,0)+file.size>40*1024*1024)throw new Error('Keep supporting files within 12 files and 40 MB total.');
    const attachment:TechPackAttachment={id:crypto.randomUUID(),filename:file.name,mime,styleId:item.style.id,requirementId:item.finding.id,kind};
    const answers={...stored.draft.answers};const prior=answers[item.key];
    if(prior)answers[item.key]={...prior,review:undefined};
    const next={...stored,attachmentFiles:{...files,[attachment.id]:file},draft:{...stored.draft,answers,consent:false,attachments:[...(stored.draft.attachments??[]),attachment]}};
    await saveTechPackDraft(owner,next);setStored(next);
  };
  const removeEvidence=(item:Item,id:string)=>setStored(old=>{if(!old)return old;const files={...old.attachmentFiles};delete files[id];const prior=old.draft.answers[item.key];return {...old,attachmentFiles:files,draft:{...old.draft,consent:false,attachments:old.draft.attachments?.filter(a=>a.id!==id),answers:prior?{...old.draft.answers,[item.key]:{...prior,review:undefined}}:old.draft.answers}};});
  const restart=()=>{void clearTechPackDraft(owner).then(()=>{setStored(undefined);setStep('upload');setError('');setFocus(null);}).catch(e=>setError(e.message));};

  const testMode=analysis?.mode==='test'||!analysis;
  const reachable=(id:Step)=>id==='upload'||(id==='check'&&Boolean(analysis))||(id==='fix'&&Boolean(analysis)&&items.length>0)||(id==='submit'&&canSubmit);
  const stepIndex=STEPS.findIndex(item=>item.id===step);
  const openPdf=(p:number)=>{setPage(p);setPdfOpen(true);};
  const pdfPanel=pdfUrl&&draft&&(step==='check'||step==='fix')?<aside className="tpx-pdf" data-open={pdfOpen||undefined} aria-label="Your PDF">
    <header><FileText size={16}/><strong title={draft.filename}>{draft.filename}</strong><span>Page {page}</span><a href={pdfUrl+'#page='+page} target="_blank" rel="noreferrer">Open</a><button type="button" className="tpx-pdf-close" aria-label="Close PDF" onClick={()=>setPdfOpen(false)}><X size={16}/></button></header>
    <iframe key={page} title="Your tech pack PDF" src={pdfUrl+'#page='+page+'&view=FitH'}/>
  </aside>:null;

  return <div className="tpx" data-step={step}>
    <header className="tpx-bar">
      <Link to="/studio" className="tpx-back" aria-label="Back to Studio"><ArrowLeft size={16}/><span>Studio</span></Link>
      <div className="tpx-title"><strong>Tech pack</strong>{draft&&<span title={draft.filename}>{draft.filename}</span>}</div>
      {step!=='done'&&<nav className="tpx-steps" aria-label="Progress">{STEPS.map((item,index)=>{const done=index<stepIndex,current=item.id===step;return <button key={item.id} type="button" aria-current={current?'step':undefined} data-done={done||undefined} disabled={!reachable(item.id)||busy!==null} onClick={()=>{setStep(item.id);setError('');}}><span>{done?<Check size={12} strokeWidth={3}/>:index+1}</span>{item.label}</button>;})}</nav>}
      <div className="tpx-bar-end">{testMode&&<span className="tpx-mode" title="The PDF is read on this device with text checks. AI analysis plugs in through the tech-pack-intake function.">Test mode</span>}{(step==='check'||step==='fix')&&pdfUrl&&<button type="button" className="tpx-pdf-toggle" onClick={()=>setPdfOpen(v=>!v)} aria-pressed={pdfOpen}><FileText size={15}/>PDF</button>}</div>
    </header>
    {(error||saveError)&&<div className="tpx-alert" role="alert"><AlertCircle size={16}/>{error||saveError}<button type="button" aria-label="Dismiss" onClick={()=>{setError('');setSaveError('');}}><X size={14}/></button></div>}
    {notice&&notice.step===step&&<div className="tpx-toast" role="status">{notice.text}</div>}

    {!ready?<div className="tpx-center"><Loader2 className="tpx-spin" size={22}/>Opening your draft…</div>

    :busy==='analyse'?<div className="tpx-center tpx-working"><Loader2 className="tpx-spin" size={26}/><h2>Checking your tech pack</h2><ol><li data-on>Reading every page</li><li data-on>Finding each style</li><li data-on>Checking {TECH_PACK_CHECKLIST.length} requirements</li></ol><p>This usually takes under a minute. Keep this page open.</p></div>

    :step==='done'&&draft?<main className="tpx-done">
      <span className="tpx-done-icon"><CheckCircle2 size={34}/></span>
      <h1>{draft.remote?'Sent to Ceriga':'Test submission saved'}</h1>
      <p>{draft.remote?'We’ve got your tech pack and answers.':'Your PDF and answers are saved on this device. Nothing has been sent yet.'}</p>
      <dl><div><dt>Reference</dt><dd>{draft.id.slice(0,8).toUpperCase()}</dd></div><div><dt>Request</dt><dd>{draft.purpose==='sample'?'Sample':'Production quote'}</dd></div><div><dt>Contact</dt><dd>{draft.email}</dd></div></dl>
      <ol className="tpx-next-steps"><li><span>1</span>Our team checks your tech pack, usually within one working day.</li><li><span>2</span>Your quotes appear in Orders, with any questions in Inbox.</li><li><span>3</span>Pick a price and approve a sample before bulk production.</li></ol>
      <div className="tpx-actions"><Link className="tpx-primary" to="/orders">Go to Orders<ArrowRight size={16}/></Link><button type="button" className="tpx-secondary" onClick={restart}>Start another tech pack</button></div>
    </main>

    :step==='upload'?<main className="tpx-upload">
      <section className="tpx-upload-main">
        <h1>Upload your tech pack</h1>
        <p className="tpx-lead">One PDF with your designs, measurements and specifications. We’ll check it and only ask for what’s missing.</p>
        {replacing&&draft?.analysis?<div className="tpx-confirm-replace" role="alertdialog" aria-label="Replace PDF"><p>Replacing the PDF clears your answers for <strong>{draft.filename}</strong>.</p><label className="tpx-secondary">Choose new PDF<input type="file" accept="application/pdf,.pdf" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void selectFile(file);}}/></label><button type="button" className="tpx-link" onClick={()=>setReplacing(false)}>Keep current PDF</button></div>
        :<label className="tpx-drop" data-filled={Boolean(draft)||undefined} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const file=e.dataTransfer.files[0];if(!file)return;if(draft?.analysis){setReplacing(true);return;}void selectFile(file);}}>
          {draft?<><span className="tpx-file-icon"><FileText size={22}/></span><span className="tpx-file"><strong>{draft.filename}</strong><small>{fileSize(stored?.file.size??0)} · {draft.analysis?'Checked':'Ready to check'}</small></span><span className="tpx-link">Replace</span></>
          :<><span className="tpx-drop-icon"><Upload size={24}/></span><strong>Drop your PDF here or choose a file</strong><small>PDF up to 20 MB</small></>}
          <input type="file" accept="application/pdf,.pdf" aria-label="Upload tech pack PDF" onClick={e=>{if(draft?.analysis){e.preventDefault();setReplacing(true);}}} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void selectFile(file);}}/>
        </label>}
        <fieldset className="tpx-purpose"><legend>What do you need?</legend>
          {(['quote','sample'] as const).map(value=><label key={value} data-on={(draft?.purpose??purpose)===value||undefined}><input type="radio" name="purpose" checked={(draft?.purpose??purpose)===value} onChange={()=>{setPurpose(value);patch({purpose:value});}}/><strong>{value==='quote'?'Production quote':'A sample first'}</strong><small>{value==='quote'?'Prices for bulk production':'One sample to check fit and finish'}</small></label>)}
        </fieldset>
        <div className="tpx-actions">
          {draft?.analysis?<><button type="button" className="tpx-primary" onClick={()=>setStep(outstanding.length?'fix':'check')}>Continue where you left off<ArrowRight size={16}/></button><button type="button" className="tpx-secondary" onClick={()=>void analyse()}>Check again</button></>
          :<button type="button" className="tpx-primary" disabled={!draft} onClick={()=>void analyse()}>Check my tech pack<ArrowRight size={16}/></button>}
        </div>
      </section>
      <aside className="tpx-upload-side"><h2>What we check</h2><ul>{TECH_PACK_CHECKLIST.map(item=><li key={item.id}><span>{ICONS[item.id]}</span>{item.label}{!item.required&&<small>Optional</small>}</li>)}</ul><p>Anything complete passes automatically. You only answer what’s missing or unclear.</p></aside>
    </main>

    :step==='check'&&analysis&&draft?<div className="tpx-work">
      <main className="tpx-main">
        <section className="tpx-summary">
          <Ring value={Math.round(100*(1-outstanding.length/Math.max(1,analysis.styles.reduce((n,s)=>n+s.findings.filter(f=>f.importance==='required').length,0))))}/>
          <div><h1>{outstanding.length?`${outstanding.length} ${outstanding.length===1?'detail':'details'} to add`:'Your tech pack is complete'}</h1><p>We read {analysis.pageCount} {analysis.pageCount===1?'page':'pages'} and found {analysis.styles.length} {analysis.styles.length===1?'style':'styles'}. {analysis.summary}</p></div>
        </section>
        {analysis.styles.length>1&&<div className="tpx-tabs" role="tablist" aria-label="Styles">{analysis.styles.map((s,index)=>{const open=outstanding.filter(o=>o.style.id===s.id).length;return <button key={s.id} role="tab" aria-selected={index===activeStyle} onClick={()=>setActiveStyle(index)}>{s.name}{open?<em>{open}</em>:<Check size={13}/>}</button>;})}</div>}
        {(()=>{const style=analysis.styles[activeStyle]??analysis.styles[0];const groups=[
          {title:'Needs your input',rows:style.findings.filter(f=>f.importance!=='optional'&&!findingComplete(f,draft.answers[answerKey(style.id,f.id)]))},
          {title:'Optional',rows:style.findings.filter(f=>f.importance==='optional'&&!['found'].includes(f.status))},
          {title:'Complete',rows:style.findings.filter(f=>f.importance!=='optional'&&findingComplete(f,draft.answers[answerKey(style.id,f.id)])||f.importance==='optional'&&f.status==='found')},
        ];return groups.filter(g=>g.rows.length).map(group=><section key={group.title} className="tpx-group"><h2>{group.title}<span>{group.rows.length}</span></h2><ul>{group.rows.map(f=>{const done=group.title==='Complete';return <li key={f.id}><button type="button" className="tpx-row" data-state={done?'done':group.title==='Optional'?'optional':'todo'} onClick={()=>{if(done){if(f.evidence[0])openPdf(f.evidence[0].page);return;}setFocus(answerKey(style.id,f.id));setStep('fix');}}>
          <span className="tpx-row-icon">{ICONS[f.id]}</span>
          <span className="tpx-row-text"><strong>{rule(f.id).label}</strong><small>{done?(f.value||'Checked'):(f.question||rule(f.id).prompt)}</small></span>
          {f.evidence[0]&&<span className="tpx-page">p.{f.evidence[0].page}</span>}
          <span className="tpx-row-status">{done?<Check size={15}/>:<ChevronRight size={16}/>}</span>
        </button></li>;})}</ul></section>);})()}
        <footer className="tpx-foot"><button type="button" className="tpx-secondary" onClick={()=>setStep('upload')}>Back</button>
          {outstanding.length?<button type="button" className="tpx-primary" onClick={()=>{setFocus(null);setStep('fix');}}>Fill {outstanding.length} {outstanding.length===1?'detail':'details'}<ArrowRight size={16}/></button>
          :awaiting.length?<button type="button" className="tpx-primary" disabled={busy!==null} onClick={()=>void checkAnswers()}>{busy==='review'?<><Loader2 className="tpx-spin" size={16}/>Checking…</>:<>Check my answers<ArrowRight size={16}/></>}</button>
          :<button type="button" className="tpx-primary" onClick={()=>setStep('submit')}>Continue to submit<ArrowRight size={16}/></button>}
        </footer>
      </main>{pdfPanel}
    </div>

    :step==='fix'&&analysis&&draft&&focused?<div className="tpx-work tpx-fix">
      <nav className="tpx-list" aria-label="Details to add">
        <p className="tpx-list-head">{outstanding.length?`${outstanding.length} to answer`:'All required details added'}</p>
        {analysis.styles.map(s=>{const rows=items.filter(i=>i.style.id===s.id);return rows.length?<div key={s.id}>{analysis.styles.length>1&&<h3>{s.name}</h3>}{rows.map(item=>{const state=stateOf(item);return <button key={item.key} type="button" aria-current={item.key===focused.key||undefined} data-state={state} onClick={()=>{setFocus(item.key);setError('');}}><span className="tpx-dot">{state==='done'?<Check size={11} strokeWidth={3}/>:state==='more'?'!':null}</span>{rule(item.finding.id).label}</button>;})}</div>:null;})}
      </nav>
      <main className="tpx-main">
        <FixCard key={focused.key} item={focused} draft={draft} files={stored?.attachmentFiles??{}} index={items.indexOf(focused)} total={items.length}
          onEdit={value=>editAnswer(focused,value)} onPage={openPdf}
          onAdd={(file,kind)=>addEvidence(focused,file,kind)} onRemove={id=>removeEvidence(focused,id)}/>
        {(()=>{const answer=draft.answers[focused.key],open=['todo','more'].includes(stateOf(focused))||Boolean(answer&&!answer.confirmed&&answer.text.trim());const optional=focused.finding.importance==='optional'||!rule(focused.finding.id).required;
        return <footer className="tpx-foot">
          <span className="tpx-foot-note">{outstanding.length?`${outstanding.length} still to answer`:awaiting.length?'Ready to check your answers':'Everything checked'}</span>
          {optional&&answer?.choice!=='not_applicable'&&stateOf(focused)!=='done'&&<button type="button" className="tpx-secondary" onClick={()=>notNeeded(focused)}>Not needed</button>}
          {open?<button type="button" className="tpx-primary" disabled={!answer?.text.trim()} onClick={()=>saveAndNext(focused)}>Save and next<ArrowRight size={16}/></button>
          :canSubmit?<button type="button" className="tpx-primary" onClick={()=>setStep('submit')}>Continue to submit<ArrowRight size={16}/></button>
          :!outstanding.length&&awaiting.length?<button type="button" className="tpx-primary" disabled={busy!==null} onClick={()=>void checkAnswers()}>{busy==='review'?<><Loader2 className="tpx-spin" size={16}/>Checking…</>:<>Check my answers<ArrowRight size={16}/></>}</button>
          :<button type="button" className="tpx-primary" onClick={()=>{const next=nextOpen(focused.key);if(next)setFocus(next.key);}}>Next question<ArrowRight size={16}/></button>}
        </footer>;})()}
      </main>{pdfPanel}
    </div>

    :step==='submit'&&draft&&analysis?<main className="tpx-submit">
      <h1>Send to Ceriga</h1><p className="tpx-lead">Check the summary, add your contact details and send.</p>
      <section className="tpx-card tpx-recap">
        <div><FileText size={18}/><span><strong>{draft.filename}</strong><small>{analysis.styles.length} {analysis.styles.length===1?'style':'styles'} · {analysis.pageCount} {analysis.pageCount===1?'page':'pages'}{draft.attachments?.length?` · ${draft.attachments.length} supporting ${draft.attachments.length===1?'file':'files'}`:''}</small></span></div>
        <div><MessageCircleQuestion size={18}/><span><strong>{Object.values(draft.answers).filter(a=>a.confirmed).length} answers added</strong><small>{Object.values(draft.answers).filter(a=>a.choice==='please_advise').length?`${Object.values(draft.answers).filter(a=>a.choice==='please_advise').length} left for Ceriga to advise on`:'Nothing left open'}</small></span><button type="button" className="tpx-link" onClick={()=>setStep('fix')}>Edit</button></div>
        <fieldset className="tpx-purpose tpx-purpose-inline"><legend>Request</legend>{(['quote','sample'] as const).map(value=><label key={value} data-on={draft.purpose===value||undefined}><input type="radio" name="submit-purpose" checked={draft.purpose===value} onChange={()=>patch({purpose:value})}/><strong>{value==='quote'?'Production quote':'A sample first'}</strong></label>)}</fieldset>
      </section>
      <section className="tpx-card">
        <div className="tpx-two"><label className="tpx-field"><span>Your name</span><input autoComplete="name" maxLength={200} value={draft.contactName} onChange={e=>patch({contactName:e.target.value})}/></label><label className="tpx-field"><span>Email</span><input type="email" autoComplete="email" maxLength={254} value={draft.email} onChange={e=>patch({email:e.target.value})}/></label></div>
        <label className="tpx-field"><span>Notes for Ceriga <small>Optional</small></span><textarea rows={3} maxLength={12000} value={draft.notes} onChange={e=>patch({notes:e.target.value})} placeholder="Target dates, budget, or anything else we should know"/></label>
        <label className="tpx-check"><input type="checkbox" checked={draft.consent} onChange={e=>patch({consent:e.target.checked})}/><span>I confirm these details and allow Ceriga to review my tech pack.</span></label>
      </section>
      <footer className="tpx-foot tpx-foot-static"><button type="button" className="tpx-secondary" disabled={busy!==null} onClick={()=>setStep('fix')}>Back</button>
        <button type="button" className="tpx-primary tpx-send" disabled={!canSubmit||!draft.consent||!draft.contactName.trim()||!/^\S+@\S+\.\S+$/.test(draft.email)||busy!==null} onClick={()=>void submit()}>{busy==='submit'?<><Loader2 className="tpx-spin" size={16}/>Sending…</>:testMode?'Save test submission':'Send to Ceriga'}</button></footer>
      {testMode&&<p className="tpx-fine">Test mode: this saves on your device. Nothing is sent until the AI check and delivery are connected.</p>}
    </main>
    :<div className="tpx-center"><p>Something went missing. <button type="button" className="tpx-link" onClick={()=>setStep('upload')}>Back to upload</button></p></div>}
  </div>;
}

function Ring({value}:{value:number}){
  const v=Math.max(0,Math.min(100,value));
  return <svg className="tpx-ring" width="64" height="64" viewBox="0 0 36 36" role="img" aria-label={v+'% complete'}><circle cx="18" cy="18" r="15.5" fill="none" stroke="#ecebe6" strokeWidth="3.4"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="#1f1f1d" strokeWidth="3.4" strokeDasharray={`${v*.974} 100`} strokeLinecap="round" transform="rotate(-90 18 18)"/><text x="18" y="21.2" textAnchor="middle" fontSize="9" fontWeight="600" fill="#1f1f1d">{v}%</text></svg>;
}

function FixCard({item,draft,files,index,total,onEdit,onPage,onAdd,onRemove}:{item:Item;draft:TechPackDraft;files:Record<string,Blob>;index:number;total:number;onEdit:(value:Partial<TechPackAnswer>)=>void;onPage:(page:number)=>void;onAdd:(file:File,kind:TechPackAttachment['kind'])=>Promise<void>;onRemove:(id:string)=>void}){
  const {finding,style}=item,r=rule(finding.id),answer=draft.answers[item.key];
  const choice=answer?.choice??'provided',optional=finding.importance==='optional'||!r.required;
  const more=answer&&reviewIsCurrent(answer)&&answer.review!.status==='needs_more'?answer.review!.followUp:'';
  const ok=answer&&reviewIsCurrent(answer)&&answer.review!.status==='ok';
  const area=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{area.current?.focus({preventScroll:true});},[]);
  const status=ok?'Answered':more?'Needs a little more':finding.status==='missing'?'Missing':finding.status==='conflicting'?'Conflicting':finding.status==='unclear'?'Unclear':optional?'Optional':'Check';
  return <article className="tpx-fix-card">
    <p className="tpx-eyebrow">{draft.analysis!.styles.length>1?style.name+' · ':''}{index+1} of {total}</p>
    <header><span className="tpx-fix-icon">{ICONS[finding.id]}</span><h1>{r.label}</h1><span className="tpx-pill" data-tone={ok?'ok':more||finding.status==='conflicting'?'warn':'todo'}>{status}</span></header>
    {more?<div className="tpx-followup"><AlertCircle size={16}/><span><strong>Still needed</strong>{more}</span></div>:<p className="tpx-question">{finding.question||r.prompt}</p>}
    {(finding.value||finding.evidence.length>0)&&<div className="tpx-found"><span>From your PDF</span>{finding.value&&<p>{finding.value}</p>}<div>{finding.evidence.map((e,i)=><button key={i} type="button" onClick={()=>onPage(e.page)}>Page {e.page} · “{e.quote.length>70?e.quote.slice(0,70)+'…':e.quote}”</button>)}</div></div>}
    <div className="tpx-seg" role="radiogroup" aria-label="Your answer">
      <button type="button" role="radio" aria-checked={choice==='provided'} onClick={()=>onEdit({choice:'provided',confirmed:false})}>Add the details</button>
      <button type="button" role="radio" aria-checked={choice==='please_advise'} onClick={()=>onEdit({choice:'please_advise',confirmed:false})}>Ask Ceriga to advise</button>
      {optional&&<button type="button" role="radio" aria-checked={choice==='not_applicable'} onClick={()=>onEdit({choice:'not_applicable',confirmed:false})}>Not needed</button>}
    </div>
    <label className="tpx-field"><span>{choice==='please_advise'?'What would you like advice on?':choice==='not_applicable'?'Why isn’t it needed?':'Your answer'}</span>
      <textarea ref={area} rows={4} maxLength={12000} value={answer?.text??''} onChange={e=>onEdit({text:e.target.value,confirmed:false})}
        placeholder={choice==='please_advise'?'e.g. Not sure between 380 and 450 GSM fleece. What do you recommend?':choice==='not_applicable'?'e.g. Plain garment, no print':EXAMPLES[finding.id]??r.prompt}/></label>
    <TechPackEvidence requirementId={finding.id} items={(draft.attachments??[]).filter(a=>a.styleId===style.id&&a.requirementId===finding.id)} files={files} onAdd={onAdd} onRemove={onRemove}/>
  </article>;
}
