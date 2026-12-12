import { ManufacturerLoading } from '../../components/manufacturer/ManufacturerLoading';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import '../../components/dashboard/manufacturer-dashboard.css';
import './onboarding/manufacturer-onboarding.css';
import './onboarding/onboarding-setup.css';
import {workerRpc as productionRpc} from '../../lib/platformWorkers';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';

import {
  loadCompleteManufacturerProfile,
  saveCompleteManufacturerProfile,
  getProfileStorageKey,
} from '../../data/manufacturerOnboardingStore';
import type { CompleteManufacturerProfile } from '../../data/manufacturerOnboardingTypes';

import { garmentReviewError, isGarmentConfirmed } from '../../data/manufacturerGarmentDefaults';
import { completeOnboardingInDb } from '../../data/manufacturerOnboarding';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { loadCustomisationSettingsFromDb, saveCustomisationSettingsToDb } from '../../data/manufacturerCustomisationDb';
import { loadManufacturerPricingFromDb, saveManufacturerPricingToDb } from '../../data/manufacturerPricing';
import { normalizePricing, pricingValidationError } from '../../data/manufacturerPricingModel';

import { OnboardingEvidence } from './onboarding/OnboardingEvidence';
import { OnboardingNavigation, OnboardingSetupSections, SetupRow } from './onboarding/OnboardingSetupSections';
import { onboardingSetup, legacyOnboardingStep, legacySectionStarts, simpleOnboardingSteps, simpleOnboardingSection, simpleOnboardingIndex, simpleCompletedMilestones } from '../../data/manufacturerOnboardingSetup';
import { StepReviewComplete } from './onboarding/StepReviewComplete';

function withConfiguredShippingMethods(profile: CompleteManufacturerProfile): CompleteManufacturerProfile {
  const shippingMethods = (profile.shippingMethods ?? []).filter(method => {
    const provider = profile.shippingProvidersByMethod?.[method] ?? profile.shippingProvider;
    const days = profile.shippingTransitDaysByMethod?.[method];
    return !!provider?.trim() || (typeof days === 'number' && Number.isInteger(days) && days >= 0);
  });
  return { ...profile, shippingMethods };
}

export function ManufacturerOnboarding() {
  const { t } = useCerigaTranslation();

  const navigate = useNavigate();
  const submitLock=useRef(false);
  const [timelineReady,setTimelineReady]=useState(false);
  useEffect(()=>{if(isSupabaseConfigured)void productionRpc('production_template').then(v=>setTimelineReady(v.saved)).catch(()=>setTimelineReady(false));},[]);
  const [searchParams, setSearchParams] = useSearchParams();

  // Load persisted state or bootstrap
  const [profile, setProfile] = useState<CompleteManufacturerProfile>(() =>
    withConfiguredShippingMethods(loadCompleteManufacturerProfile()),
  );
  const profileRef = useRef(profile);

  const initialStepParam = searchParams.has('section') ? Number(searchParams.get('section')) : searchParams.has('step') ? legacySectionStarts[Math.max(0, Math.min(6, Number(searchParams.get('step')) || 0))] : NaN;
  const [step, setStep] = useState<number>(
    !Number.isNaN(initialStepParam) && initialStepParam >= 0 && initialStepParam < 12
      ? simpleOnboardingSection(initialStepParam)
      : simpleOnboardingSection(onboardingSetup(profile).section),
  );

  const [completedSteps, setCompletedSteps] = useState<number[]>(
    profile.completedSteps?.length ? profile.completedSteps : [0],
  );

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'saving' | 'error'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [completionError,setCompletionError]=useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSequence = useRef(0);
  const pendingSnapshot = useRef<{ profile: CompleteManufacturerProfile; owner: string } | null>(null);
  // A failed cloud read must not hide the local onboarding draft or permit a
  // blind overwrite of settings that have not been loaded successfully.
  const syncReady = useRef({ methods: !isSupabaseConfigured, pricing: !isSupabaseConfigured });
  const [customisationLoadError, setCustomisationLoadError] = useState('');
  const [syncRetry, setSyncRetry] = useState(0);
  const [profileReady,setProfileReady]=useState(!isSupabaseConfigured);

  useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const pending = pendingSnapshot.current;
    if (pending && pending.owner === getProfileStorageKey()) {
      saveCompleteManufacturerProfile(pending.profile);
      void Promise.allSettled([
        ...(syncReady.current.methods ? [saveCustomisationSettingsToDb(pending.profile)] : []),
        ...(syncReady.current.pricing ? [saveManufacturerPricingToDb(pending.profile.pricing)] : []),
      ]);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    setCustomisationLoadError('');
    const owner = getProfileStorageKey();
    void Promise.allSettled([loadCustomisationSettingsFromDb(), loadManufacturerPricingFromDb()]).then(async ([methodsResult, pricingResult]) => {
      if (cancelled || owner !== getProfileStorageKey()) return;
      syncReady.current = { methods: methodsResult.status === 'fulfilled', pricing: pricingResult.status === 'fulfilled' };
      const remote = methodsResult.status === 'fulfilled' ? methodsResult.value : null;
      const remotePricing = pricingResult.status === 'fulfilled' ? pricingResult.value : null;
      const {factoryProfile:remoteProfile,...remoteSettings}=remote??{};
      const local = profileRef.current;
      const profileBase=remoteProfile&&(!local.updatedAt||String(remoteProfile.updatedAt||'')>local.updatedAt)?{...local,...remoteProfile}:local;
      let merged = remote && (!local.customisationUpdatedAt || remote.customisationUpdatedAt! > local.customisationUpdatedAt)
        ? { ...profileBase, ...remoteSettings } : profileBase;
      if (remotePricing) merged = { ...merged, pricing: remotePricing };
      merged = withConfiguredShippingMethods(merged);
      profileRef.current = merged;
      if (pendingSnapshot.current?.owner === owner) pendingSnapshot.current.profile = merged;
      setProfile(merged);
      if (!searchParams.has('section') && !searchParams.has('step')) setStep(simpleOnboardingSection(onboardingSetup(merged).section));
      saveCompleteManufacturerProfile(merged);
      const failures = [methodsResult, pricingResult].filter(result => result.status === 'rejected');
      setCustomisationLoadError(failures.map(result => String(result.reason?.message ?? result.reason)).join(' '));
      if (failures.length) setSaveStatus('error');
      // Retry first reads the cloud, merges newer data, then saves the retained
      // draft. Never write an unread resource after a failed load.
      if (syncRetry > 0) {
        const sequence = saveSequence.current;
        const writes = await Promise.allSettled([
          ...(syncReady.current.methods ? [saveCustomisationSettingsToDb(merged)] : []),
          ...(syncReady.current.pricing ? [saveManufacturerPricingToDb(merged.pricing)] : []),
        ]);
        if (!cancelled && owner === getProfileStorageKey() && sequence === saveSequence.current) {
          setSaveStatus(failures.length || writes.some(result => result.status === 'rejected') ? 'error' : 'saved');
        }
      }
    }).catch(error => {
      if (!cancelled) setCustomisationLoadError(error instanceof Error ? error.message : 'Could not load saved method settings.');
    }).finally(()=>{if(!cancelled)setProfileReady(true);});
    return () => { cancelled = true; };
  }, [syncRetry]);

  // Sync step changes into URL for back/forward navigation
  const goToStep = (requestedStep: number) => {
    const nextStep = simpleOnboardingSection(requestedStep);
    setStep(nextStep);
    setSearchParams({ section: String(nextStep) }, { replace: true });
    handleProfileChange({ onboardingSetup: { ...onboardingSetup(profileRef.current), section: nextStep }, onboardingStep: legacyOnboardingStep(nextStep) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Autosave implementation with debouncing
  const persistChanges = useCallback((updated: CompleteManufacturerProfile) => {
    const sequence = ++saveSequence.current;
    const owner = getProfileStorageKey();
    pendingSnapshot.current = { profile: updated, owner };
    setSaveStatus('saving');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    debounceTimerRef.current = setTimeout(async () => {
      if (owner !== getProfileStorageKey()) return;
      pendingSnapshot.current = null;
      try {
        const saved = saveCompleteManufacturerProfile(profileRef.current);
        const results = await Promise.allSettled([
          ...(syncReady.current.methods ? [saveCustomisationSettingsToDb(saved)] : []),
          ...(syncReady.current.pricing ? [saveManufacturerPricingToDb(saved.pricing)] : []),
        ]);
        if (!syncReady.current.methods || !syncReady.current.pricing || results.some(result => result.status === 'rejected')) {
          throw new Error("Cloud sync is unavailable. Your draft is saved on this device.");
        }
        if (sequence === saveSequence.current) setSaveStatus('saved');
      } catch (err) {
        console.error('[ManufacturerOnboarding] Autosave failed:', err);
        if (sequence === saveSequence.current) setSaveStatus('error');
      }
    }, 600);
  }, []);

  const handleProfileChange = (patch: Partial<CompleteManufacturerProfile>) => {
    setCompletionError('');
    const customisationChanged = ['capabilitiesMap', 'customCapabilities', 'capabilityCatalog', 'customMethodMoqs', 'generalMoq', 'garmentMoqOverrides', 'confirmedGarmentMoqOverrides'].some(key => Object.prototype.hasOwnProperty.call(patch, key));
    const next = { ...profileRef.current, ...patch, ...(patch.pricing ? { pricing: normalizePricing({ ...patch.pricing, updatedAt: new Date().toISOString() }) } : {}), ...(customisationChanged ? { customisationUpdatedAt: new Date().toISOString() } : {}) };
    const saved = saveCompleteManufacturerProfile(withConfiguredShippingMethods(next));
    profileRef.current = saved;
    setProfile(saved);
    persistChanges(saved);
  };

  // Validation functions per step
  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!profile.factoryName.trim()) errs.factoryName = 'Facility name is required';
    if (!profile.contactName.trim()) errs.contactName = 'Primary contact person is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail.trim())) {
      errs.contactEmail = 'A valid business email is required';
    }
    if (!profile.contactPhone.trim()) errs.contactPhone = 'Phone number with country code is required';
    if (!profile.country.trim()) errs.country = 'Country is required';
    if (!profile.city.trim()) errs.city = 'City is required';
    if (!profile.manufacturerTypes || profile.manufacturerTypes.length === 0) {
      errs.manufacturerTypes = 'Select at least one manufacturer type';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!profile.garments || profile.garments.length === 0) {
      errs.garments = 'Select at least one garment category (e.g. Hoodies, T-shirts)';
    }
    for (const category of profile.garments) {
      const detail = profile.garmentDetails?.[category];
      if (!isGarmentConfirmed(detail)) {
        errs[category] = garmentReviewError(detail) ?? 'Review and confirm these garment specifications.';
      }
    }
    if (Object.keys(errs).length && !errs.garments) {
      errs.garments = 'Review and confirm each selected garment category before continuing.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep3 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!profile.capabilitiesMap || Object.keys(profile.capabilitiesMap).length === 0) {
      errs.capabilities = 'Select at least one relevant production capability';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep4 = (): boolean => {
    const errs: Record<string, string> = {};
    const pricingError = pricingValidationError(profile.pricing);
    if (pricingError) errs.pricing = pricingError;
    if (!profile.generalMoq || profile.generalMoq <= 0) {
      errs.generalMoq = 'MOQ must be greater than 0';
    }
    if (!profile.monthlyCapacity || profile.monthlyCapacity <= 0) {
      errs.monthlyCapacity = 'Monthly capacity must be greater than 0';
    }
    if (
      profile.currentAvailableMonthlyCapacity &&
      profile.currentAvailableMonthlyCapacity > profile.monthlyCapacity
    ) {
      errs.currentAvailableMonthlyCapacity =
        'Available capacity cannot exceed total monthly capacity';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateTimeline = (): boolean => {
    const errs: Record<string,string> = {};
    if (
      profile.sampleLeadTimeMinDays &&
      profile.sampleLeadTimeMaxDays &&
      profile.sampleLeadTimeMinDays > profile.sampleLeadTimeMaxDays
    ) {
      errs.sampleLead = 'Minimum sample lead time cannot exceed maximum';
    }
    if (
      profile.bulkLeadTimeMinDays &&
      profile.bulkLeadTimeMaxDays &&
      profile.bulkLeadTimeMinDays > profile.bulkLeadTimeMaxDays
    ) {
      errs.bulkLead = 'Minimum bulk lead time cannot exceed maximum';
    }
    for (const kind of ['sample', 'bulk'] as const) {
      const min = kind === 'sample' ? profile.sampleLeadTimeMinDays : profile.bulkLeadTimeMinDays;
      const max = kind === 'sample' ? profile.sampleLeadTimeMaxDays : profile.bulkLeadTimeMaxDays;
      if (![min,max].every(value => Number.isInteger(value) && value >= 1 && value <= 3650) || min > max) {
        errs[kind === 'sample' ? 'sampleLead' : 'bulkLead'] = 'Enter a valid minimum and maximum lead time (1–3650 days).';
      }
    }
    if (!timelineReady) errs.timeline = t('onboarding.saveTimeline');
    setFieldErrors(errs);
    return Object.keys(errs).length === 0 && timelineReady;
  };

  const validateStep5 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!profile.shippingDestinations || profile.shippingDestinations.length === 0) {
      errs.destinations = 'Select at least one destination country or region';
    }
    if (!profile.shippingMethods || profile.shippingMethods.length === 0) {
      errs.methods = 'Select at least one shipping method';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  useEffect(()=>{if(Object.keys(fieldErrors).length){const notice=document.getElementById('onboarding-validation');notice?.focus();notice?.scrollIntoView({block:'start',behavior:'smooth'});}},[fieldErrors]);
  const handleNext = () => {
    let isValid = true;
    if (step === 0) isValid = validateStep1();
    else if (step === 1) isValid = validateStep2();
    else if (step === 4) isValid = validateStep3();
    else if (step === 7) {
      const validCapacity = validateStep4();
      if (validCapacity) isValid = validateTimeline();
      else isValid = false;
    }
    else if (step === 9) isValid = validateStep5();

    if (!isValid) {
      toast.error(cerigaTranslate("interface.text_5accef73af7f0380"));
      return;
    }

    const nextCompleted = [...new Set([...completedSteps, ...simpleCompletedMilestones(step)])];
    setCompletedSteps(nextCompleted);
    const group = simpleOnboardingSteps[simpleOnboardingIndex(step)];
    handleProfileChange({ completedSteps: nextCompleted, onboardingSetup: { ...onboardingSetup(profileRef.current), visited: [...new Set([...onboardingSetup(profileRef.current).visited, ...group.includes])] } });
    setFieldErrors({});
    goToStep(simpleOnboardingSteps[Math.min(simpleOnboardingSteps.length - 1, simpleOnboardingIndex(step) + 1)].section);
  };

  const handleBack = () => {
    setFieldErrors({});
    goToStep(simpleOnboardingSteps[Math.max(0, simpleOnboardingIndex(step) - 1)].section);
  };

  // Step 7 final submission
  const getFullValidationErrors = (): string[] => {
    const list: string[] = [];
    if(isSupabaseConfigured&&!timelineReady)list.push("Save your production turnaround timeline before continuing");
    const pricingError = pricingValidationError(profile.pricing);
    if (pricingError) list.push(pricingError);
    if (!profile.factoryName.trim()) list.push('Facility name is missing');
    if (!profile.contactName.trim()) list.push('Primary contact person is missing');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail.trim())) list.push('A valid business email is required');
    if(!profile.contactPhone.trim())list.push('Business phone is required');
    if(!profile.manufacturerTypes?.length)list.push('Select a manufacturer type');
    if(!profile.shippingMethods?.length)list.push('Select a shipping method');
    if (!profile.country.trim()) list.push('Country is missing');
    if (!profile.city.trim()) list.push('City is missing');
    if (profile.garments.length === 0) list.push('At least one garment category must be selected');
    for (const category of profile.garments) {
      if (!isGarmentConfirmed(profile.garmentDetails?.[category])) {
        list.push(`${category}: review and confirm the garment specifications`);
      }
    }
    if (Object.keys(profile.capabilitiesMap || {}).length === 0) {
      list.push('At least one production capability must be selected');
    }
    if (profile.generalMoq <= 0) list.push('General MOQ must be greater than 0');
    if (profile.monthlyCapacity <= 0) list.push('Monthly capacity must be greater than 0');
    if (
      profile.currentAvailableMonthlyCapacity &&
      profile.currentAvailableMonthlyCapacity > profile.monthlyCapacity
    ) {
      list.push('Available monthly capacity cannot exceed total monthly capacity');
    }
    for (const kind of ['sample','bulk'] as const) {
      const min=kind==='sample'?profile.sampleLeadTimeMinDays:profile.bulkLeadTimeMinDays;
      const max=kind==='sample'?profile.sampleLeadTimeMaxDays:profile.bulkLeadTimeMaxDays;
      if(![min,max].every(value=>Number.isInteger(value)&&value>=1&&value<=3650)||min>max) list.push(`Enter a valid ${kind} lead-time range`);
    }
    if (profile.shippingDestinations.length === 0) {
      list.push('At least one shipping destination must be selected');
    }
    return list;
  };

  const handleFinishOnboarding = async () => {
    if(submitLock.current)return;
    const errors = getFullValidationErrors();
    if (errors.length > 0) {
      toast.error(cerigaTranslate("interface.text_21bd8b0442a899a9"));
      return;
    }

    setCompletionError('');submitLock.current=true;setSubmitting(true);
    try {
      const completedProfile: CompleteManufacturerProfile = {
        ...profile,
        onboardingComplete: true,
        completedSteps: [0, 1, 2, 3, 4, 5, 6],
        onboardingStep: 6,
        onboardingSetup: { ...onboardingSetup(profileRef.current), section: 11, visited: Array.from({ length: 12 }, (_, index) => index) },
      };

      // Never report onboarding as complete while method constraints failed to sync.
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      pendingSnapshot.current = null;
      if (!syncReady.current.methods || !syncReady.current.pricing) {
        saveCompleteManufacturerProfile(profileRef.current);
        throw new Error("Your draft is saved on this device. Restore cloud sync using Retry sync before completing onboarding.");
      }
      await saveCustomisationSettingsToDb(completedProfile);
      await saveManufacturerPricingToDb(completedProfile.pricing);
      // Persist via existing database bridge for backward-compatibility
      await completeOnboardingInDb(completedProfile);
      saveCompleteManufacturerProfile(completedProfile);

      toast.success(cerigaTranslate("interface.text_e9aee7770b723479"));
      navigate('/manufacturer', {
        replace: true,
        state: { manufacturerOnboardingComplete: true },
      });
    } catch (err) {
      console.error('[ManufacturerOnboarding] Final submit failed:', err);
      setCompletionError(err instanceof Error?err.message:'Could not complete setup. Your draft remains available.');
      toast.error(cerigaTranslateLabel(err instanceof Error ? err.message : cerigaTranslate("interface.text_f0777a181ffecaad")));
    } finally {
      submitLock.current=false;setSubmitting(false);
    }
  };

  const setup = onboardingSetup(profile);
  const displayStep = simpleOnboardingSteps[simpleOnboardingIndex(step)];
  const saveAndExit = async () => {
    if (submitting) return;
    setSubmitting(true); setCompletionError('');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    pendingSnapshot.current = null;
    try {
      saveCompleteManufacturerProfile(profileRef.current);
      if (!syncReady.current.methods || !syncReady.current.pricing) throw new Error(t('onboarding.syncRequired'));
      await saveCustomisationSettingsToDb(profileRef.current);
      await saveManufacturerPricingToDb(profileRef.current.pricing);
      setSaveStatus('saved'); navigate('/');
    } catch (cause) {
      setSaveStatus('error'); setCompletionError(cause instanceof Error ? cause.message : t('onboarding.syncRequired'));
    } finally { setSubmitting(false); }
  };
  if(!profileReady)return <ManufacturerLoading/>;
  return <div className="factory-home factory-onboarding setup-layout" style={profileReady?undefined:{visibility:'hidden'}} aria-busy={!profileReady}>
    <OnboardingNavigation step={step} visited={setup.visited} onSelect={target => { setFieldErrors({}); goToStep(target); }} />
    <div className="setup-main">
      <header className="setup-heading"><div><p>{t('onboarding.step', { current: simpleOnboardingIndex(step) + 1, total: simpleOnboardingSteps.length })}</p><h1>{t('onboarding.' + displayStep.key)}</h1><p>{t('onboarding.' + displayStep.key + 'Description')}</p></div><button type="button" className="setup-secondary" disabled={submitting} onClick={() => void saveAndExit()}>{t('onboarding.saveExit')}</button></header>
      <div className="setup-save-status" role="status">{saveStatus === 'saving' ? cerigaTranslate('common.saving') : saveStatus === 'error' ? t('onboarding.localDraft') : saveStatus === 'saved' ? t('onboarding.saved') : t('onboarding.draftHint')}{saveStatus === 'error' && <button type="button" onClick={() => setSyncRetry(value => value + 1)}>{cerigaTranslate('interface.text_b6d7d34f682d96fd')}</button>}</div>
      {customisationLoadError && <div role="alert" className="onboarding-validation"><p>{cerigaTranslateLabel(customisationLoadError)}</p><button type="button" onClick={() => setSyncRetry(value => value + 1)}>{cerigaTranslate('interface.text_b6d7d34f682d96fd')}</button></div>}
      {Object.keys(fieldErrors).length > 0 && <div id="onboarding-validation" tabIndex={-1} role="alert" className="onboarding-validation"><h2>{cerigaTranslate('interface.text_15b2c6fdc27478ff')}</h2><ul>{Object.entries(fieldErrors).map(([key, message]) => <li key={key}>{cerigaTranslateLabel(message)}</li>)}</ul></div>}
      {completionError && <div role="alert" className="onboarding-validation"><h2>{cerigaTranslate('interface.text_5081ee9d9966f7e8')}</h2><p>{cerigaTranslateLabel(completionError)}</p></div>}
      <div className="setup-content" key={step}>
        <OnboardingSetupSections profile={profile} step={step} onChange={handleProfileChange} errors={fieldErrors} onTimelineReady={setTimelineReady} />
        {step === 11 && <OnboardingEvidence profile={profile} step={step} onChange={handleProfileChange} />}
        {step === 11 && <><section className="setup-card"><h2>{t('onboarding.requiredSetup')}</h2><SetupRow title={t('onboarding.profileIntake')} summary={profile.factoryName}><button type="button" className="setup-secondary" onClick={() => goToStep(0)}>{cerigaTranslate('common.edit')}</button></SetupRow><SetupRow title={t('onboarding.capabilities')} summary={profile.garments.map(cerigaTranslateLabel).join(' · ')}><button type="button" className="setup-secondary" onClick={() => goToStep(1)}>{cerigaTranslate('common.edit')}</button></SetupRow><SetupRow title={t('onboarding.commercialDelivery')} summary={profile.shippingDestinations.join(' · ')}><button type="button" className="setup-secondary" onClick={() => goToStep(7)}>{cerigaTranslate('common.edit')}</button></SetupRow></section><section className="setup-card"><h2>{t('onboarding.beforeSending')}</h2>{getFullValidationErrors().length > 0 && <div role="alert" className="onboarding-validation"><ul>{getFullValidationErrors().map(message => <li key={message}>{cerigaTranslateLabel(message)}</li>)}</ul></div>}<SetupRow title={t('onboarding.fullSummary')} summary={t('onboarding.reviewHint')}><div className="onboarding-embedded setup-review"><StepReviewComplete profile={profile} onEditStep={legacy => goToStep(legacySectionStarts[legacy])} onSubmit={handleFinishOnboarding} onBack={handleBack} submitting={submitting} validationErrors={getFullValidationErrors()} /></div></SetupRow><p className="setup-hint">{t('onboarding.optionalLater')}</p></section>
          {Object.values(setup.values).some(value => value.trim()) && <section className="setup-card"><SetupRow title={t('onboarding.additionalDeclarations')} summary={t('onboarding.optionalLater')}>{Object.entries(setup.values).filter(([, value]) => value.trim()).map(([key, value]) => <div className="setup-review-value" key={key}><strong>{t('onboarding.' + key)}</strong><p>{value}</p></div>)}</SetupRow></section>}</>}
      </div>
      <footer className="setup-actions"><button className="setup-secondary" type="button" onClick={step ? handleBack : () => void saveAndExit()} disabled={submitting}>{step ? cerigaTranslate('common.back') : t('onboarding.exit')}</button><span>{step === 11 ? t('onboarding.reviewHint') : t('onboarding.requiredHint')}</span><button className="setup-primary" type="button" disabled={submitting || step === 11 && getFullValidationErrors().length > 0} onClick={step === 11 ? () => void handleFinishOnboarding() : handleNext}>{submitting ? cerigaTranslate('common.saving') : step === 11 ? t('onboarding.submit') : t('onboarding.continue')}</button></footer>
    </div>
  </div>;
}
