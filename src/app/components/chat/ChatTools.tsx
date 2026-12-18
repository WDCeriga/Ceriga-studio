import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Camera, FileText, ImagePlus, MoreHorizontal, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCerigaTranslation, translateInterface as t, activeLocale } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { changeChatMessage } from '../../lib/sharedMessages';
import { parseMessageOrders, type MessageOrder, type MessageOrderPage } from '../../lib/manufacturerMessageOrders';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import './chat-tools.css';
const text = (key: string) => t('chatTools.' + key);
const orderNumber = (id: string) => 'ORD-' + id.slice(0, 8).toUpperCase();
export const chatDayKey = (value: string) => new Date(value).toLocaleDateString(activeLocale());
export const chatDate = (value: string) => new Date(value).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
export const chatTimestamp = (value: string) => new Date(value).toLocaleString(activeLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function ChatDay({ date }: { date: string }) { return <div className="chat-date-divider"><time dateTime={date}>{chatDate(date)}</time></div>; }
export function ChatOrderReference({ id, phase, admin = false, pending = false }: { id: string; phase?: string | null; admin?: boolean; pending?: boolean }) {
  const content = <><Package size={15} aria-hidden="true" /><span>{text('order') + ' · ' + orderNumber(id)}</span></>;
  return pending ? <span className="chat-order-reference">{content}</span> : <Link className="chat-order-reference" to={(admin ? '/superadmin/orders/' : '/manufacturer/orders/') + id + (!admin && phase === 'quotation' ? '?tab=quote' : '')}>{content}</Link>;
}

export function ChatCamera({ open, onClose, onPhoto }: { open: boolean; onClose: () => void; onPhoto: (file: File) => void }) {
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null), generation = useRef(0), capturing = useRef(false);
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useCerigaTranslation();
  useEffect(() => {
    if (!open) return;
    const request = ++generation.current; let current = true;
    setReady(false); setError(''); capturing.current = false;
    if (!navigator.mediaDevices?.getUserMedia) { setError(text('cameraUnavailable')); return; }
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } }, audio: false }).then(media => {
      if (!current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      if (video.current) { video.current.srcObject = media; void video.current.play().catch(() => { if (current) setError(text('cameraUnavailable')); }); }
    }).catch(() => { if (current && generation.current === request) setError(text('cameraUnavailable')); });
    return () => { current = false; generation.current++; stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; };
  }, [open, retry]);
  const capture = () => {
    const el = video.current; if (capturing.current || !el?.videoWidth || !el.videoHeight) return;
    capturing.current = true;
    const canvas = document.createElement('canvas'), scale = Math.min(1, 2000 / Math.max(el.videoWidth, el.videoHeight));
    canvas.width = Math.round(el.videoWidth * scale); canvas.height = Math.round(el.videoHeight * scale);
    const context = canvas.getContext('2d'); if (!context) { capturing.current = false; setError(text('cameraUnavailable')); return; }
    context.drawImage(el, 0, 0, canvas.width, canvas.height);
    const request = generation.current;
    canvas.toBlob(blob => { if (generation.current !== request) return; if (!blob) { capturing.current = false; setError(text('cameraUnavailable')); return; } onPhoto(new File([blob], 'photo-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg', { type: 'image/jpeg' })); onClose(); }, 'image/jpeg', 0.88);
  };
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="chat-tools-dialog"><DialogHeader><DialogTitle>{text('camera')}</DialogTitle><DialogDescription>{text('cameraHelp')}</DialogDescription></DialogHeader><video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} className="chat-camera-preview" />{error && <p role="alert">{error}</p>}<DialogFooter><button type="button" onClick={onClose}>{text('cancel')}</button>{error ? <button type="button" onClick={() => setRetry(value => value + 1)}>{text('retry')}</button> : <button type="button" disabled={!ready} onClick={capture}>{text('takePhoto')}</button>}</DialogFooter></DialogContent></Dialog>;
}

export function ChatOrderPicker({ threadId, open, onClose, onSelect }: { threadId: string; open: boolean; onClose: () => void; onSelect: (order: MessageOrder) => void }) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [data, setData] = useState<MessageOrderPage | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useCerigaTranslation();
  useEffect(() => {
    if (!open) return;
    let current = true; const controller = new AbortController(); setData(null); setError('');
    const timer = setTimeout(() => { void (async () => {
      try { const result = await getSupabase().rpc('chat_order_lookup', { p_thread: threadId, p_search: search, p_page: page }).abortSignal(controller.signal); if (result.error) throw result.error; const parsed = parseMessageOrders(result.data); if (current) setData(parsed); }
      catch { if (current) setError(text('orderError')); }
    })(); }, 180);
    return () => { current = false; clearTimeout(timer); controller.abort(); };
  }, [open, threadId, search, page, retry]);
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="chat-tools-dialog"><DialogHeader><DialogTitle>{text('attachOrder')}</DialogTitle><DialogDescription>{text('orderHelp')}</DialogDescription></DialogHeader><input aria-label={text('searchOrders')} type="search" maxLength={150} value={search} placeholder={text('searchOrders')} onChange={event => { setSearch(event.target.value); setPage(1); }} />{error ? <div role="alert">{error}<button type="button" onClick={() => setRetry(v => v + 1)}>{text('retry')}</button></div> : !data ? <p role="status">{text('loading')}</p> : data.rows.length ? <ul className="chat-order-results">{data.rows.map(order => <li key={order.id}><div><strong>{order.title}</strong><small>{orderNumber(order.id)}</small></div><button type="button" onClick={() => onSelect(order)}>{text('attach')}</button></li>)}</ul> : <p>{text('noOrders')}</p>}{data && data.total > 20 && <div className="chat-order-pages"><button type="button" disabled={page === 1} onClick={() => setPage(v => v - 1)}>{text('previous')}</button><span>{page} / {Math.ceil(data.total / 20)}</span><button type="button" disabled={page * 20 >= data.total} onClick={() => setPage(v => v + 1)}>{text('next')}</button></div>}</DialogContent></Dialog>;
}

export function ChatAddMenu({ threadId, disabled, canAttachOrder = true, onFiles, onOrder }: { threadId: string; disabled?: boolean; canAttachOrder?: boolean; onFiles: (files: File[]) => void; onOrder: (order: MessageOrder) => void }) {
  const images = useRef<HTMLInputElement>(null), documents = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false), [orders, setOrders] = useState(false);
  useCerigaTranslation();
  return <><input ref={images} type="file" multiple accept="image/*" hidden className="sr-only" tabIndex={-1} aria-label={text('photos')} onChange={event => { onFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} /><input ref={documents} type="file" multiple hidden className="sr-only" tabIndex={-1} aria-label={text('documents')} onChange={event => { onFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} /><DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="chat-add-button" disabled={disabled} aria-label={text('add')}><Plus size={19} aria-hidden="true" /></button></DropdownMenuTrigger><DropdownMenuContent className="chat-tools-menu" align="start" side="top"><DropdownMenuItem onSelect={() => documents.current?.click()}><FileText size={16} />{text('documents')}</DropdownMenuItem><DropdownMenuItem onSelect={() => images.current?.click()}><ImagePlus size={16} />{text('photos')}</DropdownMenuItem><DropdownMenuItem onSelect={() => setCamera(true)}><Camera size={16} />{text('camera')}</DropdownMenuItem>{canAttachOrder && <DropdownMenuItem onSelect={() => setOrders(true)}><Package size={16} />{text('attachOrder')}</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu><ChatCamera open={camera && !disabled} onClose={() => setCamera(false)} onPhoto={file => onFiles([file])} /><ChatOrderPicker key={threadId + ':' + orders} threadId={threadId} open={orders && !disabled} onClose={() => setOrders(false)} onSelect={order => { onOrder(order); setOrders(false); }} /></>;
}

export function ChatMessageActions({ id, body, expected, onChanged }: { id: string; body: string; expected: string; onChanged: () => void }) {
  const [action, setAction] = useState<'edit' | 'delete' | null>(null), [draft, setDraft] = useState(body), [version, setVersion] = useState(expected), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useCerigaTranslation();
  async function save() {
    if (!action || lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await changeChatMessage(id, action, version, draft); if (alive.current) { setAction(null); onChanged(); } }
    catch (cause) { if (alive.current) setError(text((cause as {code?:string})?.code === '40001' ? 'messageChanged' : (cause as {code?:string})?.code === '42501' ? 'changeDenied' : 'changeError')); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  return <><DropdownMenu><DropdownMenuTrigger asChild><button className="chat-message-menu" type="button" aria-label={text('messageActions')}><MoreHorizontal size={16} /></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="chat-tools-menu"><DropdownMenuItem onSelect={() => { setDraft(body); setVersion(expected); setError(''); setAction('edit'); }}><Pencil size={14} />{text('edit')}</DropdownMenuItem><DropdownMenuItem onSelect={() => { setVersion(expected); setError(''); setAction('delete'); }}><Trash2 size={14} />{text('delete')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu><Dialog open={!!action} onOpenChange={value => { if (!value && !busy) setAction(null); }}><DialogContent className="chat-tools-dialog"><DialogHeader><DialogTitle>{action === 'delete' ? text('delete') : text('edit')}</DialogTitle><DialogDescription>{action === 'delete' ? text('deleteHelp') : text('editHelp')}</DialogDescription></DialogHeader>{action === 'edit' && <textarea aria-label={text('edit')} rows={4} maxLength={20000} value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} />}{error && <p role="alert">{error}</p>}<DialogFooter><button type="button" disabled={busy} onClick={() => setAction(null)}>{text('cancel')}</button><button type="button" disabled={busy} onClick={() => void save()}>{busy ? text('saving') : action === 'delete' ? text('delete') : text('save')}</button></DialogFooter></DialogContent></Dialog></>;
}
