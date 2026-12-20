import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeEdits, blankStart } from '../data/factorySetup';
import { loadCustomisationSettingsFromDb, saveCustomisationSettingsToDb } from '../data/manufacturerCustomisationDb';
import { getProfileStorageKey, loadCompleteManufacturerProfile, saveCompleteManufacturerProfile } from '../data/manufacturerOnboardingStore';
import type { CompleteManufacturerProfile } from '../data/manufacturerOnboardingTypes';
import { loadManufacturerPricingFromDb, saveManufacturerPricingToDb } from '../data/manufacturerPricing';
import { normalizePricing } from '../data/manufacturerPricingModel';
import { isSupabaseConfigured } from './supabaseClient';

type Profile = CompleteManufacturerProfile;
const marker = (owner: string) => owner + '_setup_base';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* The draft itself is still kept. */ } };

async function loadSaved(pricing: boolean): Promise<Partial<Profile>> {
  const [methods, prices] = await Promise.all([loadCustomisationSettingsFromDb(), pricing ? loadManufacturerPricingFromDb() : null]);
  const { factoryProfile, ...settings } = methods ?? {};
  return { ...factoryProfile, ...settings, ...(prices ? { pricing: prices } : {}) };
}

/**
 * Loads and autosaves the factory profile. Two people can fill in different steps at the same time: each save
 * reads the saved copy again and only replaces what changed on this device since the last sync.
 */
export function useProfileSync(canPrice: boolean, onSynced: () => void) {
  const [profile, setProfile] = useState<Profile>(loadCompleteManufacturerProfile);
  const [ready, setReady] = useState(!isSupabaseConfigured), [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle'), [loadError, setLoadError] = useState(''), [attempt, setAttempt] = useState(0);
  const current = useRef(profile), base = useRef<Profile | null>(null), opened = useRef(profile), timer = useRef<ReturnType<typeof setTimeout>>(), running = useRef<Promise<void>>(Promise.resolve()), dirty = useRef(false), alive = useRef(true);
  const owner = useRef(getProfileStorageKey()), synced = useRef(onSynced); synced.current = onSynced;

  const apply = useCallback((next: Profile) => { current.current = next; if (alive.current) setProfile(next); }, []);
  /** Saves now. Rejects if the database did not take the answers; they stay on this device. */
  const flush = useCallback((patch?: Partial<Profile>): Promise<void> => {
    clearTimeout(timer.current);
    const work = running.current.catch(() => undefined).then(async () => {
      if (owner.current !== getProfileStorageKey()) return;
      if (patch) { apply(saveCompleteManufacturerProfile({ ...current.current, ...patch })); dirty.current = true; }
      if (!isSupabaseConfigured) { saveCompleteManufacturerProfile(current.current); dirty.current = false; if (alive.current) setStatus('saved'); return; }
      if (!base.current) throw new Error('Cloud sync is unavailable. Your draft is saved on this device.');
      const mine = current.current, merged = mergeEdits(base.current, mine, await loadSaved(canPrice));
      dirty.current = false;
      try {
        await saveCustomisationSettingsToDb({ ...merged, customisationUpdatedAt: new Date().toISOString() });
        if (canPrice) await saveManufacturerPricingToDb(merged.pricing);
      } catch (cause) { dirty.current = true; throw cause; }
      if (owner.current !== getProfileStorageKey()) return;
      // Anything typed while this was saving is kept on top and saved next.
      const next = mergeEdits(mine, current.current, merged);
      base.current = merged; write(marker(owner.current), dirty.current ? JSON.stringify(merged) : 'synced');
      apply(saveCompleteManufacturerProfile(next)); synced.current();
      if (alive.current) setStatus(dirty.current ? 'saving' : 'saved');
    });
    running.current = work;
    work.catch(cause => { console.error('[ManufacturerOnboarding] Autosave failed:', cause); if (alive.current) setStatus('error'); });
    return work;
  }, [apply, canPrice]);

  const change = useCallback((patch: Partial<Profile>) => {
    // Remembers what this device started from, so edits survive a reload even if the first load failed.
    if (!dirty.current && (base.current || !String(read(marker(owner.current)) ?? '').startsWith('{'))) write(marker(owner.current), JSON.stringify(base.current ?? opened.current));
    dirty.current = true;
    apply(saveCompleteManufacturerProfile({ ...current.current, ...patch, ...(patch.pricing ? { pricing: normalizePricing({ ...patch.pricing, updatedAt: new Date().toISOString() }) } : {}) }));
    setStatus('saving'); clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush().catch(() => undefined); }, 1200);
  }, [apply, flush]);

  useEffect(() => {
    if (!isSupabaseConfigured) { apply(blankStart(current.current)); return; }
    let active = true; setLoadError('');
    void loadSaved(canPrice).then(saved => {
      if (!active || owner.current !== getProfileStorageKey()) return;
      const local = current.current, mark = read(marker(owner.current)), remote = { ...local, ...saved } as Profile;
      let next = remote;
      if (base.current) next = mergeEdits(base.current, local, saved);
      else if (mark && mark !== 'synced') { try { next = mergeEdits(JSON.parse(mark), local, saved); } catch { /* Use the saved copy. */ } }
      // Drafts from before this page have no marker, so the newer copy wins as it did then.
      else if (!mark && local.updatedAt && String(saved.updatedAt ?? '') < local.updatedAt && !local.onboardingComplete) next = { ...remote, ...local, ...(saved.pricing ? { pricing: saved.pricing } : {}) };
      const unsaved = dirty.current || next !== remote;
      base.current = remote; next = blankStart(next, saved);
      apply(saveCompleteManufacturerProfile(next));
      if (unsaved) { dirty.current = true; setStatus('saving'); void flush().catch(() => undefined); }
      else { write(marker(owner.current), 'synced'); setStatus('idle'); }
    }).catch(cause => { if (active) { setLoadError(cause instanceof Error ? cause.message : 'Could not load saved method settings.'); setStatus('error'); } })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [attempt, canPrice, apply, flush]);

  useEffect(() => {
    alive.current = true;
    const warn = (event: BeforeUnloadEvent) => { if (dirty.current && isSupabaseConfigured) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { alive.current = false; window.removeEventListener('beforeunload', warn); clearTimeout(timer.current); if (dirty.current) void flush().catch(() => undefined); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { profile, current, ready, status, loadError, change, flush, retry: () => { if (base.current && !loadError) void flush().catch(() => undefined); else setAttempt(value => value + 1); } };
}
