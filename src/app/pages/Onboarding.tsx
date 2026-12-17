import {accountSetup,completeAccountSetup} from '../lib/accountSetup';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, FileText, Image, Shirt } from 'lucide-react';
import { AuthFrame } from '../components/AuthFrame';
import { useAuth } from '../contexts/AuthContext';
import { loadPrefs, savePrefs } from '../lib/settings';

const STORAGE_PERSONA = 'ceriga_persona';

type PersonaId = 'brand' | 'manufacturer' | 'agency' | 'creator';

const PERSONAS: { id: PersonaId; label: string; note: string }[] = [
  { id: 'brand', label: 'Fashion brand', note: 'An in-house design team' },
  { id: 'creator', label: 'Creator or new label', note: 'Launching your own line' },
  { id: 'agency', label: 'Agency or freelancer', note: 'Designing for clients' },
  { id: 'manufacturer', label: 'Manufacturer or supplier', note: 'Making for brands' },
];

const STARTS = [
  { to: '/create/new/garment', icon: Shirt, label: 'Design a garment', note: 'Pick a garment and build it in the Builder', desk: true },
  { to: '/studio/tech-pack', icon: FileText, label: 'Upload a tech pack', note: 'Send the tech pack you have and get a quote', desk: false },
  { to: '/create/new/design', icon: Image, label: 'Start from a design', note: 'Turn your artwork or sketch into a tech pack', desk: false },
];

/** Two short steps after sign up: who you are, then where to start. Skip goes straight to the dashboard. */
export function Onboarding() {
  const navigate = useNavigate();
  const { user,authReady } = useAuth();
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [step, setStep] = useState<0 | 1>(0);
  const [persona, setPersona] = useState<PersonaId | null>(null);
  const [brand, setBrand] = useState('');

  useEffect(()=>{if(!authReady)return;let live=true;setLoading(true);setError('');void accountSetup(user?.id).then(setup=>{if(!live)return;if(setup.onboarding_completed_at)navigate('/dashboard',{replace:true});else{if(setup.brand_name)setBrand(setup.brand_name);setLoading(false)}}).catch(()=>{if(live){setError('Could not load your saved setup. Please retry.');setLoading(false)}});return()=>{live=false}},[authReady,user?.id,navigate,retry]);
  const finish=async(to='/dashboard')=>{if(saving)return;setSaving(true);setError('');try{await completeAccountSetup(user?.id??null,persona,brand);const prefs=loadPrefs(user);if(brand.trim())savePrefs({...prefs,brand:brand.trim()});if(persona)localStorage.setItem(STORAGE_PERSONA,persona);navigate(to,{replace:true});}catch{setError('Setup was not saved to your account. Please retry.');}finally{setSaving(false)}};

  const skip = <button type="button" className="au-skip" disabled={saving} onClick={() => finish()}>Skip</button>;

  if(loading)return <AuthFrame><p role="status">Loading your account…</p></AuthFrame>;
  return (
    <AuthFrame corner={skip} wide>
      {error&&<p role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
      <fieldset disabled={saving} style={{border:0,padding:0,margin:0}}>{step === 0 ? (
        <>
          <div className="au-head">
            <span className="au-step">Step 1 of 2</span>
            <h1>Welcome{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
            <p>Tell us a little about you. It helps us point you to the right tools.</p>
          </div>
          <div className="au-choices" role="group" aria-label="What describes you best?">
            {PERSONAS.map((p) => (
              <button key={p.id} type="button" className="au-choice" aria-pressed={persona === p.id} onClick={() => setPersona(p.id)}>
                {p.label}
                <small>{p.note}</small>
              </button>
            ))}
          </div>
          <label className="fm fm-field">
            <span className="fm-label">Brand or company <small>(optional)</small></span>
            <input className="fm-input" autoComplete="organization" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Your brand" />
          </label>
          <div className="au-actions">
            <button type="button" className="cx-btn cx-btn-dark" onClick={() => setStep(1)}>Continue <ArrowRight size={14} aria-hidden="true" /></button>
            <span className="au-dots" aria-hidden="true"><i data-on /><i /></span>
          </div>
        </>
      ) : (
        <>
          <div className="au-head">
            <span className="au-step">Step 2 of 2</span>
            <h1>How do you want to start?</h1>
            <p>You can do any of these later from Create.</p>
          </div>
          <div className="au-starts">
            {STARTS.map(({ to, icon: Icon, label, note, desk }) => (
              <Link key={to} to={to} className={desk ? 'au-choice cx-desk-only' : 'au-choice'} onClick={event=>{event.preventDefault();void finish(to)}}>
                <span className="au-choice-row">
                  <span className="au-choice-icon" aria-hidden="true"><Icon size={16} /></span>
                  <span>{label}<small style={{ display: 'block' }}>{note}</small></span>
                </span>
              </Link>
            ))}
          </div>
          <p className="cx-phone-note cx-phone-only">Designing in the editors needs a larger screen. On a phone you can upload a tech pack or start from a design.</p>
          <div className="au-actions">
            <button type="button" className="cx-btn cx-btn-line" onClick={() => setStep(0)}>Back</button>
            <button type="button" className="cx-btn cx-btn-dark" onClick={() => finish()}>Go to my dashboard</button>
            <span className="au-dots" aria-hidden="true"><i /><i data-on /></span>
          </div>
        </>
      )}
      </fieldset>
    </AuthFrame>
  );
}
