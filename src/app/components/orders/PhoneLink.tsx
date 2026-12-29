import { useState } from 'react';
import { Copy, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterface, translateInterfaceLabel, type TranslationKey } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { shortDate, useBoardText } from './board/parts';
import './phone-link.css';

type Status = { ready: boolean; active: number; openedAt: string | null; sentAt: string | null; sentKind: 'onTrack' | 'delayed' | 'photos' | null };
const text = (key: string, values?: Record<string, unknown>) => translateInterface(('phoneLink.' + key) as TranslationKey, values);
async function step<T>(name: string, orderId: string): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, { p_order: orderId });
  if (error) throw new Error(error.message);
  return data as T;
}

/** A private link that lets the factory update this one order from a phone, without signing in. */
export function PhoneLink({ orderId, title }: { orderId: string; title: string }) {
  useBoardText();
  const [open, setOpen] = useState(false), [status, setStatus] = useState<Status | null>(null), [link, setLink] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); setStatus(await step<Status>('order_update_link_status', orderId)); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : text('failed')); }
    finally { setBusy(false); }
  };
  const show = () => { setOpen(true); setLink(''); setStatus(null); void run(async () => undefined); };
  const make = () => run(async () => { setLink(location.origin + '/update#' + await step<string>('order_update_link_create', orderId)); });
  const off = () => run(async () => { await step('order_update_link_off', orderId); setLink(''); toast.success(text('isOff')); });
  const copy = () => navigator.clipboard.writeText(link).then(() => toast.success(text('copied')), () => setError(text('failed')));
  const last = status?.sentAt && status.sentKind ? text('lastSent', { what: text(status.sentKind), date: shortDate(status.sentAt) }) : status?.openedAt ? text('opened', { date: shortDate(status.openedAt) }) : status?.active ? text('notOpened') : '';
  return <>
    <button type="button" className="ob-button pl-open" onClick={show}><Smartphone aria-hidden />{text('button')}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="ob ob-sheet pl-sheet sm:max-w-md">
      <DialogTitle>{text('title')}</DialogTitle><DialogDescription>{text('help')}</DialogDescription>
      {last && <p className="pl-last">{last}</p>}
      {link ? <><div className="pl-link"><input readOnly dir="ltr" value={link} aria-label={text('button')} onFocus={event => event.target.select()} /><button type="button" className="ob-button" onClick={() => void copy()}><Copy aria-hidden />{text('copy')}</button></div>
        <a className="ob-button ob-dark" href={'https://wa.me/?text=' + encodeURIComponent(text('message', { title, link }))} target="_blank" rel="noopener noreferrer">{text('whatsapp')}</a></>
        : status?.ready && <button type="button" className="ob-button ob-dark" disabled={busy} aria-busy={busy} onClick={() => void make()}>{text(status.active ? 'another' : 'make')}</button>}
      {status && !status.ready && <p>{text('notYet')}</p>}
      {Boolean(status?.active) && <div className="pl-off"><span>{text('works')}</span><button type="button" className="ob-link" disabled={busy} onClick={() => void off()}>{text('off')}</button></div>}
      {error && <p className="ob-text-late" role="alert">{translateInterfaceLabel(error)}</p>}
    </DialogContent></Dialog>
  </>;
}
