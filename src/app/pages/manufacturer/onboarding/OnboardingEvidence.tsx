import { useEffect, useRef, useState } from 'react';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { openManufacturerAsset, uploadManufacturerAsset } from '../../../lib/manufacturerFeatures';
import { getProfileStorageKey } from '../../../data/manufacturerOnboardingStore';
import { onboardingSetup } from '../../../data/manufacturerOnboardingSetup';
import type { CompleteManufacturerProfile } from '../../../data/manufacturerOnboardingTypes';

/** Private evidence references; removing a reference never deletes the original file. */
export function OnboardingEvidence({ profile, step, onChange }: { profile: CompleteManufacturerProfile; step: number; onChange: (patch: Partial<CompleteManufacturerProfile>) => void }) {
  const { t } = useCerigaTranslation();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const alive = useRef(true), lock = useRef(false), latest = useRef(profile); latest.current = profile;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const setup = onboardingSetup(profile), files = setup.evidence ?? [];
  async function upload(file: File) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); const owner = getProfileStorageKey();
    try {
      const path = await uploadManufacturerAsset(file, false, 'onboarding');
      if (!alive.current || owner !== getProfileStorageKey()) return;
      const current = onboardingSetup(latest.current);
      onChange({ onboardingSetup: { ...current, evidence: [...(current.evidence ?? []), { path, name: file.name.slice(0, 200), section: step }] } });
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : t('onboarding.fileError')); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  if (step === 11 && !files.length) return null;
  return <section className="setup-card"><h2>{t('onboarding.evidence')}</h2><p className="setup-hint">{t('onboarding.evidenceHint')}</p>
    {files.filter(file => step === 11 || file.section === step).map(file => <div className="setup-file" key={file.path}><button type="button" onClick={() => void openManufacturerAsset(file.path).catch(cause => setError(cause.message))}>{file.name}</button>{step !== 11 && <button type="button" disabled={busy} onClick={() => onChange({ onboardingSetup: { ...setup, evidence: files.filter(item => item.path !== file.path) } })}>{t('onboarding.removeReference')}</button>}</div>)}
    {step !== 11 && <label className="setup-upload">{busy ? t('common.saving') : t('onboarding.attachEvidence')}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy || files.length >= 12} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} /></label>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
