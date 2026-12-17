import { useEffect, useState } from 'react';
import { translateInterface, translateInterfaceLabel } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';

/** Whether new orders go to a factory automatically or wait for someone to choose one. */
export function AssignmentMode({ onChanged }: { onChanged: () => void }) {
  const t = translateInterface;
  const [mode, setMode] = useState<'automatic' | 'manual' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const call = async (next?: 'automatic' | 'manual') => {
    const { data, error } = await getSupabase().rpc('admin_assignment_mode', next ? { p_mode: next } : undefined);
    if (error) throw error;
    return data === 'automatic' ? 'automatic' as const : 'manual' as const;
  };
  useEffect(() => {
    let current = true;
    call().then(value => { if (current) setMode(value); }, () => { if (current) setError('Could not load the assignment mode.'); });
    return () => { current = false; };
  }, []);

  const toggle = async () => {
    if (!mode || saving) return;
    setSaving(true);
    setError('');
    try { setMode(await call(mode === 'automatic' ? 'manual' : 'automatic')); onChanged(); }
    catch (cause) { setError((cause as { message?: string })?.message || 'Could not save the assignment mode.'); }
    finally { setSaving(false); }
  };

  return <span className="ob-mode">
    <button type="button" className="ob-button" aria-label={t('interface.text_60585f25c44761cb')} aria-pressed={mode === 'automatic'} disabled={!mode || saving} onClick={() => void toggle()}>
      {t(saving ? 'common.saving' : mode === 'automatic' ? 'adminReview.modeAutomatic' : mode === 'manual' ? 'adminReview.modeManual' : 'interface.text_e34bfe08d279183b')}</button>
    {error && <small role="alert">{translateInterfaceLabel(error)}</small>}
  </span>;
}
