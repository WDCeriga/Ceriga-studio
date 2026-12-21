import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { getSupabase, supabaseFunctionUrl } from '../../lib/supabaseClient';
import { s } from '../../lib/schedule';
import { Btn, Modal } from './scheduleParts';

const feedUrl = (key: string) => supabaseFunctionUrl('schedule-calendar') + '?key=' + key;
/** The private calendar address, for Google or Outlook. Whoever has it can read the schedule, so it can be replaced. */
export function CalendarSyncPanel() {
  const [key, setKey] = useState(''), [error, setError] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(async (reset: boolean) => {
    setBusy(true); setError('');
    const { data, error: failed } = await getSupabase().rpc('factory_calendar_link', { p_reset: reset });
    if (failed || typeof data !== 'string') setError(failed?.message || s('loadFailed'));
    else { setKey(data); setSure(false); if (reset) toast.success(s('linkReplaced')); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(false); }, [load]);
  if (error) return <p role="alert" className="sc-alert">{translateInterfaceLabel(error)}</p>;
  if (!key) return <p className="st-muted">{s('loading')}</p>;
  const url = feedUrl(key), subscribe = url.replace(/^https?:/, 'webcal:');
  return <div className="sc-sync">
    <div className="sc-copy"><input className="sa-input" readOnly aria-label={s('calendarAddress')} value={url} onFocus={event => event.target.select()} /><Btn kind="primary" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success(s('linkCopied')), () => toast.error(s('copyFailed')))}>{s('copyLink')}</Btn></div>
    <div className="sc-actions"><a className="sa-btn sa-btn-outline" target="_blank" rel="noopener noreferrer" href={'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(subscribe)}>{s('addGoogle')}</a>
      <a className="sa-btn sa-btn-outline" target="_blank" rel="noopener noreferrer" href={'https://outlook.live.com/calendar/0/addfromweb?url=' + encodeURIComponent(url)}>{s('addOutlook')}</a>
      {sure ? <Btn disabled={busy} onClick={() => void load(true)}>{s('replaceSure')}</Btn> : <Btn kind="secondary" disabled={busy} onClick={() => setSure(true)}>{s('replaceLink')}</Btn>}</div>
    <p className="st2-foot">{s(sure ? 'replaceHelp' : 'syncHelp')}</p>
  </div>;
}
export const CalendarSyncDialog = ({ onClose }: { onClose: () => void }) => <Modal title={s('syncCalendar')} help={s('syncIntro')} onClose={onClose}><CalendarSyncPanel /></Modal>;
