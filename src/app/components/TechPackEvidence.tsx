import {useEffect,useState} from 'react';
import { ILLUSTRATOR_ACCEPT } from '../lib/illustrator';
import type {TechPackAttachment,RequirementId} from '../../../shared/techPackIntake';
import { friendlyError } from '../lib/friendlyError';
export async function validateEvidenceFile(file:File){
  if(file.size===0||file.size>10*1024*1024)throw new Error('Choose an image or PDF under 10 MB.');
  const b=new Uint8Array(await file.slice(0,16).arrayBuffer());
  const pdf=new TextDecoder().decode(b).startsWith('%PDF-');
  const png=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71;
  const jpg=b[0]===255&&b[1]===216&&b[2]===255;
  const webp=new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP';
  if(!pdf&&!png&&!jpg&&!webp)throw new Error('Use a PNG, JPEG, WebP or PDF reference.');
  if(!pdf){const bitmap=await createImageBitmap(file);const pixels=bitmap.width*bitmap.height;bitmap.close();if(pixels>32000000)throw new Error('Choose an image smaller than 32 megapixels.');}
  return pdf?'application/pdf':png?'image/png':jpg?'image/jpeg':'image/webp';
}
function EvidencePreview({item,file,onRemove}:{item:TechPackAttachment;file?:Blob;onRemove?:()=>void}){
 const [url,setUrl]=useState('');
 useEffect(()=>{if(!file)return;const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);
 return <div className="tp-evidence-file">{item.mime.startsWith('image/')&&url?<a href={url} target="_blank" rel="noreferrer"><img src={url} alt={item.kind+' reference'}/></a>:<span>PDF</span>}<a href={url||undefined} target="_blank" rel="noreferrer">{item.filename}<small>{item.kind} reference</small></a>{onRemove&&<button type="button" onClick={onRemove} aria-label={'Remove '+item.filename}>Remove</button>}</div>;
}
export function TechPackEvidence({items,files,requirementId,onAdd,onRemove}:{items:TechPackAttachment[];files:Record<string,Blob>;requirementId:RequirementId;onAdd:(file:File,kind:TechPackAttachment['kind'])=>Promise<void>;onRemove:(id:string)=>void}){
 const [kind,setKind]=useState<TechPackAttachment['kind']>(requirementId==='drawings'?'back':'reference'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <div className="tp-evidence-upload"><strong>Add supporting files</strong><p>Missing a back view or specification? Add an image or PDF here. It stays attached to this style and question.</p><div><select aria-label="Reference type" value={kind} onChange={e=>setKind(e.target.value as TechPackAttachment['kind'])}>{['front','back','detail','reference'].map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}</select><label className="tp-secondary">{busy?'Adding…':'Add image or PDF'}<input type="file" accept={`image/png,image/jpeg,image/webp,application/pdf,${ILLUSTRATOR_ACCEPT}`} disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setBusy(true);setError('');try{await onAdd(file,kind);}catch(e){setError(friendlyError(e, 'The file could not be added.'));}finally{setBusy(false);}}}/></label></div><small>PNG, JPEG, WebP or PDF · 10 MB per file · 12 files / 40 MB total</small>{error&&<p role="alert" className="tp-alert">{error}</p>}{items.map(item=><EvidencePreview key={item.id} item={item} file={files[item.id]} onRemove={()=>onRemove(item.id)}/>)}</div>;
}
