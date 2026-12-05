import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, FileText, Image, Shirt } from 'lucide-react';
import { AuthFrame } from '../components/AuthFrame';
import { useAuth } from '../contexts/AuthContext';
import { loadPrefs, savePrefs } from '../lib/settings';

const STORAGE_DONE = 'ceriga_onboarding_done';
const STORAGE_PERSONA = 'ceriga_persona';

type PersonaId = 'brand' | 'manufacturer' | 'agency' | 'creator';

const PERSONAS: { id: PersonaId; label: string; note: string }[] = [
  { id: 'brand', label: 'Fashion brand', note: 'An in-house design team' },
  { id: 'creator', label: 'Creator or new label', note: 'Launching your own line' },
  { id: 'agency', label: 'Agency or freelancer', note: 'Designing for clients' },
  { id: 'manufacturer', label: 'Manufacturer or supplier', note: 'Making for brands' },
];

const STARTS = [
  { to: '/create/garment', icon: Shirt, label: 'Design a garment', note: 'Pick a garment and build it in the Builder', desk: true },
  { to: '/studio/tech-pack', icon: FileText, label: 'Upload a tech pack', note: 'Send the tech pack you have and get a quote', desk: false },
  { to: '/builder/sh-001?import=design&builder=redesign', icon: Image, label: 'Start from a design', note: 'Turn your artwork or sketch into a tech pack', desk: false },
];

/** Two short steps after sign up: who you are, then where to start. Skip goes straight to the dashboard. */
export function Onboarding() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState<0 | 1>(0);
  const [persona, setPersona] = useState<PersonaId | null>(null);
  const [brand, setBrand] = useState(() => loadPrefs(user).brand);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_DONE) === '1') navigate('/dashboard', { replace: true });
    } catch {
      /* ignore */
    }
  }, [navigate]);

  const remember = () => {
    try {
      localStorage.setItem(STORAGE_DONE, '1');
      if (persona) localStorage.setItem(STORAGE_PERSONA, persona);
      const prefs = loadPrefs(user);
      if (brand.trim() && brand.trim() !== prefs.brand) savePrefs({ ...prefs, brand: brand.trim() });
    } catch {
      /* ignore */
    }
  };
  const finish = (to = '/dashboard') => {
    remember();
    navigate(to, { replace: true });
  };

  const skip = <button type="button" className="au-skip" onClick={() => finish()}>Skip</button>;

  return (
    <AuthFrame corner={skip} wide>
      {step === 0 ? (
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
              <Link key={to} to={to} className={desk ? 'au-choice cx-desk-only' : 'au-choice'} onClick={remember}>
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
    </AuthFrame>
  );
}
