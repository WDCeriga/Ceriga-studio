import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect,useRef,useState } from 'react';
import {Download,Eye} from 'lucide-react';
import {OrderFilePreview} from './OrderFilePreview';
import {fetchFactoryOrderFile,type OrderFile} from '../../lib/factoryOrderFiles';
import { useFactoryHistory } from '../../lib/factoryOrderHistory';

type Document = OrderFile;

export function FactoryOrderDocuments({ orderId, factoryId, compact = false, roles }: { orderId: string; factoryId: string; compact?: boolean; roles?:string[] }) {
  const {t}=useCerigaTranslation();
  const scope=orderId+':'+factoryId;
  const active=useRef(true),currentScope=useRef(scope);currentScope.current=scope;
  useEffect(()=>{active.current=true;setBusy('');setDownloadError('');return()=>{active.current=false;};},[scope]);
  const [preview,setPreview]=useState<{document:Document;index:number;scope:string}|null>(null);
  const fileName=(document:Document,index:number)=>cerigaTranslate('orderSpecification.file_'+(['mockup','techpack','artwork','label','packaging'].includes(document.role??'')?document.role:'reference'))+' '+(document.view?cerigaTranslate(document.view==='front'?'garmentViews.front':'garmentViews.back'):document.role==='techpack'?'':document.position??index+1)+(document.extension?' · '+document.extension.toUpperCase():'');

  const { data, error, loading, refresh } = useFactoryHistory<Document[]>('factory_order_detail_assets', { p_order: orderId }, factoryId);
  const [busy, setBusy] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const documents=roles?data?.filter(document=>roles.includes(document.role??'reference')):data;
  async function download(document: Document, index: number) {
    setBusy(document.id); setDownloadError('');
    try {
      const {blob,type}=await fetchFactoryOrderFile(orderId,factoryId,document.id);
      if(!active.current||currentScope.current!==scope)return;
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      const extension: Record<string,string> = { 'application/pdf':'pdf', 'image/png':'png', 'image/jpeg':'jpg', 'image/webp':'webp', 'application/zip':'zip' };
      link.href = url; link.download = 'ceriga-' + (document.role ?? 'reference') + (document.view ? '-' + document.view : '-' + (document.position ?? index + 1)) + '.' + (extension[type] ?? (['pdf','png','jpg','jpeg','webp','gif','svg','ai','eps','zip'].includes(document.extension??'')?document.extension:'bin'));
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { if(active.current&&currentScope.current===scope)setDownloadError(cause instanceof Error ? cause.message : 'Could not download file'); }
    finally { if(active.current&&currentScope.current===scope)setBusy(''); }
  }
  const content = <>
    {loading && <p role="status">{cerigaTranslate("interface.text_7a53b474abb1cba2")}</p>}
    {error && <p role="alert">{cerigaTranslateLabel(error)} <button type="button" onClick={refresh}>{cerigaTranslate("interface.text_942087cc2d41e013")}</button></p>}
    {downloadError && <p role="alert">{cerigaTranslateLabel(downloadError)}</p>}
    {documents?.length ? <ul className="history-timeline">{documents.map((document,index) => {
      const canPreview=['png','pdf'].includes(document.extension??'');
      return <li key={document.id}><div className="factory-file-row"><button type="button" className="history-action" disabled={!!busy} onClick={() => canPreview?setPreview({document,index,scope}):void download(document,index)}>{canPreview&&<Eye size={14} aria-hidden/>}{busy===document.id?cerigaTranslate('interface.text_a778d3492af219c3'):fileName(document,index)}</button>{canPreview&&<button type="button" className="factory-file-download" disabled={!!busy} aria-label={t('filePreview.download')+' '+fileName(document,index)} onClick={()=>void download(document,index)}><Download size={16}/></button>}</div></li>;
    })}</ul> : documents && <p>{cerigaTranslate("interface.text_f8d0b92d2ed7a974")}</p>}
    {preview?.scope===scope&&documents?.some(document=>document.id===preview.document.id)&&<OrderFilePreview key={scope+preview.document.id} orderId={orderId} factoryId={factoryId} documentId={preview.document.id} name={fileName(preview.document,preview.index)} onClose={()=>setPreview(null)} onDownload={()=>void download(preview.document,preview.index)} downloading={!!busy} downloadError={downloadError}/> }
  </>;
  return compact
    ? <details className="quote-disclosure"><summary>{cerigaTranslate("interface.text_c9a16e5e3eaa96b3")}{data && data.length > 0 ? ` (${data.length})` : ''}</summary>{content}</details>
    : <section className="history-panel"><h2>{cerigaTranslate("interface.text_684ef0a7fbf735c1")}</h2>{content}</section>;
}
