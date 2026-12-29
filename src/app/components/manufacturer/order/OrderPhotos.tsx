import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterfaceLabel } from '../../../i18n/i18n';
import { useProgressPhotos, type ProgressPhoto } from '../../../lib/progressPhotos';
import { shortDate } from '../../orders/board/parts';
import { Card, useOrderText } from './parts';

/** Photos the customer sees on their order while it is made. */
export function OrderPhotos({ orderId, factoryId, canAdd }: { orderId: string; factoryId: string; canAdd: boolean }) {
  const o = useOrderText(), { photos, add, remove } = useProgressPhotos(orderId);
  const [caption, setCaption] = useState(''), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  if (!photos || (!canAdd && !photos.length)) return null;
  const run = async (step: () => Promise<unknown>) => {
    setBusy(true);
    try { await step(); } catch (error) { toast.error(translateInterfaceLabel(error instanceof Error && error.message ? error.message : 'Try again')); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const choose = (files: File[]) => files.length > 0 && void run(async () => { await add(factoryId, files.slice(0, 12), caption.trim()); setCaption(''); toast.success(o('photosShared')); });
  const drop = (photo: ProgressPhoto) => void run(() => remove(photo));
  return <Card title={o('photosTitle')} text={o('photosText')} className="op-photos">
    {canAdd && <div className="op-photos-add"><input value={caption} maxLength={200} placeholder={o('photosCaption')} aria-label={o('photosCaption')} disabled={busy} onChange={event => setCaption(event.target.value)} />
      <button type="button" className="ob-button ob-dark" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}><ImagePlus aria-hidden />{o('addPhotos')}</button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={event => choose([...(event.target.files ?? [])].filter(file => file.type.startsWith('image/')))} /></div>}
    {photos.length > 0 && <ul>{photos.filter(photo => photo.src).map(photo => <li key={photo.id}><a href={photo.src} target="_blank" rel="noopener noreferrer"><img src={photo.src} alt={photo.caption || o('photosTitle')} loading="lazy" /></a>
      <small>{[shortDate(photo.at), photo.caption || (photo.bucket === 'qc-evidence' && o('tab_qc'))].filter(Boolean).join(' · ')}</small>
      {canAdd && photo.bucket !== 'qc-evidence' && <button type="button" aria-label={o('photosRemove')} disabled={busy} onClick={() => drop(photo)}><X aria-hidden /></button>}</li>)}</ul>}
  </Card>;
}
