import { useState, type ReactNode } from 'react';
import { ChevronRight, Check } from 'lucide-react';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { ALL_MANUFACTURER_TYPES, type CompleteManufacturerProfile } from '../../../data/manufacturerOnboardingTypes';
import { simpleOnboardingSteps, simpleOnboardingIndex } from '../../../data/manufacturerOnboardingSetup';
import { CompactGarmentCapabilities } from './CompactGarmentCapabilities';
import { StepProductionCapabilities } from './StepProductionCapabilities';
import { StepCapacityPricing } from './StepCapacityPricing';
import { StepShippingServices } from './StepShippingServices';
import { ProductionLeadTimes } from './ProductionLeadTimes';
import { ProductionTimelineEditor } from '../../../components/manufacturer/ProductionTimelineEditor';

export function SetupRow({ title, summary, children, invalid = false, initiallyOpen = false }: { title: string; summary?: string; children: ReactNode; invalid?: boolean; initiallyOpen?: boolean }) {
  const [openedInitially] = useState(initiallyOpen);
  return <details className="setup-row" open={invalid || openedInitially || undefined}>
    <summary><span>{title}</span><span className="setup-row-value">{summary}</span><ChevronRight size={14} aria-hidden="true" /></summary>
    <div className="setup-row-editor">{children}</div>
  </details>;
}
function SetupCard({ title, children }: { title: string; children: ReactNode }) {
  return <section className="setup-card"><h2>{title}</h2>{children}</section>;
}
export function OnboardingNavigation({ step, visited, onSelect }: { step: number; visited: number[]; onSelect: (n: number) => void }) {
  const { t } = useCerigaTranslation();
  return <aside className="setup-sidebar">
    <div className="setup-brand">{t('onboarding.brand')}</div><p>{t('onboarding.navigation')}</p>
    <progress max={simpleOnboardingSteps.length} value={simpleOnboardingSteps.filter(item => item.includes.every(id => visited.includes(id))).length} aria-label={t('onboarding.progress')} />
    <nav aria-label={t('onboarding.navigation')}>{simpleOnboardingSteps.map((item, index) => <button key={item.key} type="button" aria-current={simpleOnboardingIndex(step) === index ? 'step' : undefined} disabled={index > simpleOnboardingIndex(step) && !item.includes.some(id => visited.includes(id))} onClick={() => onSelect(item.section)}>
      <span>{item.includes.every(id => visited.includes(id)) && simpleOnboardingIndex(step) !== index ? <Check size={12} aria-hidden="true" /> : index + 1}</span>{t('onboarding.' + item.key)}
    </button>)}</nav>
    <label className="setup-mobile-navigation">{t('onboarding.navigation')}<select value={simpleOnboardingSteps[simpleOnboardingIndex(step)].section} onChange={event => onSelect(Number(event.target.value))}>{simpleOnboardingSteps.map((item,index) => <option key={item.key} value={item.section} disabled={index > simpleOnboardingIndex(step) && !item.includes.some(id => visited.includes(id))}>{t('onboarding.' + item.key)}</option>)}</select></label>
    <small>{t('onboarding.draftHint')}</small>
  </aside>;
}

type Props = { profile: CompleteManufacturerProfile; step: number; errors: Record<string, string>; onChange: (patch: Partial<CompleteManufacturerProfile>) => void; onTimelineReady: (ready: boolean) => void };
export function OnboardingSetupSections({ profile, step, errors, onChange, onTimelineReady }: Props) {
  const { t, label } = useCerigaTranslation();
  const text = (key: string) => t('onboarding.' + key);
  const field = (key: keyof CompleteManufacturerProfile, required = false, type = 'text') => { const heading = text(key); return <SetupRow key={key} title={heading + (required ? ' *' : '')} summary={String(profile[key] ?? '') || text('notProvided')} invalid={!!errors[key]} initiallyOpen={required && !String(profile[key] ?? '').trim()}>
    <label htmlFor={'setup-' + key}>{heading}</label>
    <input id={'setup-' + key} type={type} required={required} min={type === 'number' ? 0 : undefined} maxLength={type === 'number' ? undefined : 500} value={String(profile[key] ?? '')} aria-invalid={!!errors[key]} onChange={event => onChange({ [key]: type === 'number' ? event.target.value === '' ? undefined : Number(event.target.value) : event.target.value })} />
    {errors[key] && <p role="alert">{label(errors[key])}</p>}
  </SetupRow>; };
  const props = { profile, onChange, errors, onNext: () => {}, onBack: () => {} };
  if (step === 0) return <>
    <SetupCard title={text('facility')}>{field('factoryName', true)}{field('country', true)}{field('city', true)}{field('addressLine')}</SetupCard>
    <SetupCard title={text('contact')}>{field('contactName', true)}{field('contactEmail', true, 'email')}{field('contactPhone', true, 'tel')}</SetupCard>
    <SetupCard title={text('manufacturerTypes')}><SetupRow title={text('manufacturerTypes')} summary={profile.manufacturerTypes.map(label).join(' · ')} invalid={!!errors.manufacturerTypes} initiallyOpen={!profile.manufacturerTypes.length}>
      <div className="setup-choices">{ALL_MANUFACTURER_TYPES.map(type => <label key={type}><input type="checkbox" checked={profile.manufacturerTypes.includes(type)} onChange={event => onChange({ manufacturerTypes: event.target.checked ? [...profile.manufacturerTypes, type] : profile.manufacturerTypes.filter(value => value !== type) })} />{label(type)}</label>)}</div>
    </SetupRow></SetupCard>
  </>;
  if (step === 1) return <SetupCard title={t('garmentList.title')}><CompactGarmentCapabilities profile={profile} onChange={onChange} errors={errors} /></SetupCard>;
  if (step === 4) return <SetupCard title={text('methodCoverage')}><div className="onboarding-embedded"><StepProductionCapabilities {...props} compact /></div></SetupCard>;
  if (step === 7) return <>
    <SetupCard title={text('capacity')}><div className="onboarding-embedded"><StepCapacityPricing {...props} simple /></div></SetupCard>
    <SetupCard title={text('leadTimes')}><ProductionLeadTimes profile={profile} onChange={onChange} errors={errors} /></SetupCard>
    <SetupCard title={text('productionStages')}><SetupRow title={text('productionStages')} summary={text('stagesHint')} invalid={!!errors.timeline}><ProductionTimelineEditor onReady={onTimelineReady} /></SetupRow></SetupCard>
  </>;
  if (step === 9) return <SetupCard title={text('shipping')}><div className="onboarding-embedded"><StepShippingServices {...props} /></div></SetupCard>;
  return null;
}
