import {useEffect,useState} from 'react';
import {Download,FileText} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '../ui/dialog';
import {useCerigaTranslation} from '../../i18n/i18n';
import {previewFactoryOrderFile} from '../../lib/factoryOrderFiles';
import './order-file-preview.css';

export function OrderFilePreview({orderId,factoryId,documentId,name,onClose,onDownload,downloading,downloadError}:{orderId:string;factoryId:string;documentId:string;name:string;onClose:()=>void;onDownload:()=>void;downloading?:boolean;downloadError?:string}){
 const {t}=useCerigaTranslation();const [loadedIdentity,setLoadedIdentity]=useState('');const [storedFile,setFile]=useState<{url:string;type:string}|null>(null);const [failed,setFailed]=useState(false);const [attempt,setAttempt]=useState(0);const identity=JSON.stringify([orderId,factoryId,documentId,attempt]);const file=loadedIdentity===identity?storedFile:null;
 useEffect(()=>{let active=true,url='';setFile(null);setFailed(false);
 void previewFactoryOrderFile(orderId,factoryId,documentId).then(blob=>{if(!active)return;url=URL.createObjectURL(blob);setLoadedIdentity(identity);setFile({url,type:blob.type});}).catch(()=>{if(active)setFailed(true);});
 return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[orderId,factoryId,documentId,attempt]);
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent className="order-file-preview"><header><FileText size={18}/><div><DialogTitle>{name}</DialogTitle><DialogDescription className="sr-only">{t('filePreview.description')}</DialogDescription></div></header><div className="order-file-preview-body">{failed?<div role="alert" className="order-file-preview-state"><p>{t('filePreview.error')}</p><button type="button" onClick={()=>setAttempt(v=>v+1)}>{t('filePreview.retry')}</button></div>:!file?<p role="status" className="order-file-preview-state">{t('filePreview.loading')}</p>:file.type==='image/png'?<img key={file.url} src={file.url} alt={name} onError={()=>setFailed(true)}/>:<iframe key={file.url} src={file.url} title={name} onError={()=>setFailed(true)}/>}</div><footer><span role={downloadError?'alert':undefined}>{t(downloadError?'filePreview.downloadError':'filePreview.original')}</span><button type="button" disabled={downloading} onClick={onDownload}><Download size={15}/>{t('filePreview.download')}</button></footer></DialogContent></Dialog>;
}
