import {accountSetup,completeAccountSetup} from '../lib/accountSetup';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, FileText, Image, Shirt } from 'lucide-react';
import { AuthFrame } from '../components/AuthFrame';
import { useAuth } from '../contexts/AuthContext';
import { loadPrefs, savePrefs } from '../lib/settings';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

const STORAGE_PERSONA = 'ceriga_persona';

type PersonaId = 'brand' | 'manufacturer' | 'agency' | 'creator';

const PERSONAS: { id: PersonaId; labelKey: TranslationKey; noteKey: TranslationKey }[] = [
  { id: 'brand', labelKey: 'welcome.personaBrand', noteKey: 'welcome.personaBrandNote' },
  { id: 'creator', labelKey: 'welcome.personaCreator', noteKey: 'welcome.personaCreatorNote' },
  { id: 'agency', labelKey: 'welcome.personaAgency', noteKey: 'welcome.personaAgencyNote' },
  { id: 'manufacturer', labelKey: 'welcome.personaManufacturer', noteKey: 'welcome.personaManufacturerNote' },
];

const STARTS: { to: string; icon: typeof Shirt; labelKey: TranslationKey; noteKey: TranslationKey; desk: boolean }[] = [
  { to: '/create/new/garment', icon: Shirt, labelKey: 'welcome.startGarment', noteKey: 'welcome.startGarmentNote', desk: true },
  { to: '/studio/tech-pack', icon: FileText, labelKey: 'welcome.startUpload', noteKey: 'welcome.startUploadNote', desk: false },
  { to: '/create/new/design', icon: Image, labelKey: 'welcome.startDesign', noteKey: 'welcome.startDesignNote', desk: false },
];

/** Two short steps after sign up: who you are, then where to start. Skip goes straight to the dashboard. */
export function Onboarding() {
  const { t } = useCerigaTranslation();
  const navigate = useNavigate();
  const { user,authReady } = useAuth();
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [step, setStep] = useState<0 | 1>(0);
  const [persona, setPersona] = useState<PersonaId | null>(null);
  const [brand, setBrand] = useState('');

  useEffect(()=>{if(!authReady)return;let live=true;setLoading(true);setError('');void accountSetup(user?.id).then(setup=>{if(!live)return;if(setup.onboarding_completed_at)navigate('/dashboard',{replace:true});else{if(setup.brand_name)setBrand(setup.brand_name);setLoading(false)}}).catch(()=>{if(live){setError(t('welcome.loadError'));setLoading(false)}});return()=>{live=false}},[authReady,user?.id,navigate,retry]);
  const finish=async(to='/dashboard')=>{if(saving)return;setSaving(true);setError('');try{await completeAccountSetup(user?.id??null,persona,brand);const prefs=loadPrefs(user);if(brand.trim())savePrefs({...prefs,brand:brand.trim()});if(persona)localStorage.setItem(STORAGE_PERSONA,persona);navigate(to,{replace:true});}catch{setError(t('welcome.saveError'));}finally{setSaving(false)}};

  const skip = <button type="button" className="au-skip" disabled={saving} onClick={() => finish()}>{t('welcome.skip')}</button>;

  if(loading)return <AuthFrame><p role="status">{t('welcome.loadingAccount')}</p></AuthFrame>;
  return (
    <AuthFrame corner={skip} wide>
      {error&&<p role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>{t('common.retry')}</button></p>}
      <fieldset disabled={saving} style={{border:0,padding:0,margin:0}}>{step === 0 ? (
        <>
          <div className="au-head">
            <span className="au-step">{t('welcome.step1')}</span>
            <h1>{t('welcome.welcome')}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
            <p>{t('welcome.welcomeSub')}</p>
          </div>
          <div className="au-choices" role="group" aria-label={t('welcome.describeYou')}>
            {PERSONAS.map((p) => (
              <button key={p.id} type="button" className="au-choice" aria-pressed={persona === p.id} onClick={() => setPersona(p.id)}>
                {t(p.labelKey)}
                <small>{t(p.noteKey)}</small>
              </button>
            ))}
          </div>
          <label className="fm fm-field">
            <span className="fm-label">{t('welcome.brandCompany')} <small>{t('welcome.optional')}</small></span>
            <input className="fm-input" autoComplete="organization" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={t('welcome.brandPlaceholder')} />
          </label>
          <div className="au-actions">
            <button type="button" className="cx-btn cx-btn-dark" onClick={() => setStep(1)}>{t('welcome.continue')} <ArrowRight size={14} aria-hidden="true" /></button>
            <span className="au-dots" aria-hidden="true"><i data-on /><i /></span>
          </div>
        </>
      ) : (
        <>
          <div className="au-head">
            <span className="au-step">{t('welcome.step2')}</span>
            <h1>{t('welcome.howStart')}</h1>
            <p>{t('welcome.laterFromCreate')}</p>
          </div>
          <div className="au-starts">
            {STARTS.map(({ to, icon: Icon, labelKey, noteKey, desk }) => (
              <Link key={to} to={to} className={desk ? 'au-choice cx-desk-only' : 'au-choice'} onClick={event=>{event.preventDefault();void finish(to)}}>
                <span className="au-choice-row">
                  <span className="au-choice-icon" aria-hidden="true"><Icon size={16} /></span>
                  <span>{t(labelKey)}<small style={{ display: 'block' }}>{t(noteKey)}</small></span>
                </span>
              </Link>
            ))}
          </div>
          <p className="cx-phone-note cx-phone-only">{t('welcome.phoneNote')}</p>
          <div className="au-actions">
            <button type="button" className="cx-btn cx-btn-line" onClick={() => setStep(0)}>{t('common.back')}</button>
            <button type="button" className="cx-btn cx-btn-dark" onClick={() => finish()}>{t('welcome.goToDashboard')}</button>
            <span className="au-dots" aria-hidden="true"><i /><i data-on /></span>
          </div>
        </>
      )}
      </fieldset>
    </AuthFrame>
  );
}
