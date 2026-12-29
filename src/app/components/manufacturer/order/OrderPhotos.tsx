import { useRef, useState } from 'react';
import { Check, ImagePlus, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterfaceLabel } from '../../../i18n/i18n';
import { useProgressPhotos, type ProgressPhoto } from '../../../lib/progressPhotos';
import { shortDate } from '../../orders/board/parts';
import type { PhotoCheck } from '../../../../../shared/factoryAi';
import { checkPhotos } from '../../../lib/factoryAi';
import { aiText, cardLanguage } from './JobCard';
import { Card, useOrderText } from './parts';

/** Photos the customer sees on their order while it is made. */
export function OrderPhotos({ orderId, factoryId, canAdd }: { orderId: string; factoryId: string; canAdd: boolean }) {
  const o = useOrderText(), { photos, add, remove } = useProgressPhotos(orderId);
  const [caption, setCaption] = useState(''), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  // null while nobody is choosing photos to compare with the design.
  const [picked, setPicked] = useState<string[] | null>(null), [found, setFound] = useState<{ photos: ProgressPhoto[]; check: PhotoCheck } | null>(null);
  if (!photos || (!canAdd && !photos.length)) return null;
  const run = async (step: () => Promise<unknown>) => {
    setBusy(true);
    try { await step(); } catch (error) { toast.error(translateInterfaceLabel(error instanceof Error && error.message ? error.message : 'Try again')); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const choose = (files: File[]) => files.length > 0 && void run(async () => { await add(factoryId, files.slice(0, 12), caption.trim()); setCaption(''); toast.success(o('photosShared')); });
  const drop = (photo: ProgressPhoto) => void run(() => remove(photo));
  const pick = (id: string) => setPicked(list => list && (list.includes(id) ? list.filter(item => item !== id) : list.length < 4 ? [...list, id] : list));
  const compare = () => void run(async () => {
    // The answer numbers the photos in this order.
    const ids = [...picked!].sort(), check = await checkPhotos({ orderId, factoryId, language: cardLanguage() }, ids);
    if (check) setFound({ check, photos: ids.flatMap(id => photos.filter(photo => photo.id === id)) });
    setPicked(null);
  });
  const shown = photos.filter(photo => photo.src);
  return <Card title={o('photosTitle')} text={o('photosText')} className="op-photos">
    {canAdd && <div className="op-photos-add"><input value={caption} maxLength={200} placeholder={o('photosCaption')} aria-label={o('photosCaption')} disabled={busy} onChange={event => setCaption(event.target.value)} />
      <button type="button" className="ob-button ob-dark" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}><ImagePlus aria-hidden />{o('addPhotos')}</button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={event => choose([...(event.target.files ?? [])].filter(file => file.type.startsWith('image/')))} /></div>}
    {photos.length > 0 && <ul>{shown.map(photo => <li key={photo.id}><a href={photo.src} target="_blank" rel="noopener noreferrer"><img src={photo.src} alt={photo.caption || o('photosTitle')} loading="lazy" /></a>
      <small>{[shortDate(photo.at), photo.caption || (photo.bucket === 'qc-evidence' && o('tab_qc'))].filter(Boolean).join(' · ')}</small>
      {picked && <button type="button" className="pk-pick" aria-pressed={picked.includes(photo.id)} aria-label={aiText('pickPhoto', { name: photo.caption || shortDate(photo.at) })} disabled={busy} onClick={() => pick(photo.id)}><span>{picked.includes(photo.id) && <Check aria-hidden />}</span></button>}
      {!picked && canAdd && photo.bucket !== 'qc-evidence' && <button type="button" aria-label={o('photosRemove')} disabled={busy} onClick={() => drop(photo)}><X aria-hidden /></button>}</li>)}</ul>}
    {canAdd && shown.length > 0 && <div className="pk-bar">{picked ? <><p>{aiText('choosePhotos')}</p><button type="button" className="ob-button" disabled={busy} onClick={() => setPicked(null)}>{aiText('cancel')}</button><button type="button" className="ob-button ob-dark" disabled={busy || !picked.length} aria-busy={busy} onClick={compare}><Sparkles aria-hidden />{aiText(busy ? 'checking' : 'check')}</button></>
      : <button type="button" className="ob-button" disabled={busy} onClick={() => { setFound(null); setPicked(shown.slice(0, 1).map(photo => photo.id)); }}><Sparkles aria-hidden />{aiText('checkPhotos')}</button>}</div>}
    {found && <div className="pk-found" role="status"><p dir="auto">{found.check.summary}</p><ul>{found.check.points.map((point, at) => <li key={at} data-result={point.result}><img src={found.photos[point.photo - 1]?.src} alt="" /><span dir="auto">{point.text}</span><em>{aiText(point.result)}</em></li>)}</ul><small>{aiText('personDecides')}</small></div>}
  </Card>;
}
