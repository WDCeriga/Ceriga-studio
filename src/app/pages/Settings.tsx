import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, ChevronRight, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { getSupabase } from '../lib/supabaseClient';
import type { OrderDelivery } from '../data/userOrders';
import { CURRENCY_OPTIONS, MEASUREMENT_OPTIONS, loadPrefs, savePrefs, type Prefs } from '../lib/settings';
import '../../styles/orders.css';
import '../../styles/settings.css';

const SECTIONS = [
  ['profile', 'Profile'],
  ['notifications', 'Notifications'],
  ['units', 'Units'],
  ['delivery', 'Delivery'],
  ['billing', 'Billing details'],
  ['security', 'Account'],
] as const;

const COUNTRIES: [string, string][] = [['UK', 'United Kingdom'], ['IE', 'Ireland'], ['US', 'United States'], ['CA', 'Canada'], ['AU', 'Australia'], ['EU', 'European Union (other)']];

/** Settings: one narrow column, each change saves on its own with a quiet "Saved". */
export default function Settings() {
  const { user, usingSupabase, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(user));
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const commit = (next: Prefs, key: string) => {
    setPrefs(next);
    savePrefs(next);
    setSavedKey(key);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSavedKey(null), 1600);
  };
  /** Text fields edit locally and save when you leave the field. */
  const edit = <K extends keyof Prefs>(key: K) => (value: Prefs[K]) => setPrefs((p) => ({ ...p, [key]: value }));
  const persist = (key: string) => () => {
    const stored = loadPrefs(user);
    if (JSON.stringify(stored) !== JSON.stringify(prefs)) commit(prefs, key);
  };
  const editAddress = (key: keyof OrderDelivery) => (value: string) => setPrefs((p) => ({ ...p, delivery: { ...p.delivery, [key]: value } }));

  const sendReset = async () => {
    const supabase = getSupabase();
    if (!supabase || !user?.email) return;
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: `${window.location.origin}/login` });
    if (error) toast.error('Could not send the link. Try again in a minute.');
    else toast.success(`Reset link sent to ${user.email}`);
  };
  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const saved = (key: string) => savedKey === key;

  return (
    <div className="cx-page st">
      <div className="st-wrap">
        <header className="st-head">
          <h1 className="cx-title">Settings</h1>
          <p className="cx-sub">Changes save as you go.</p>
        </header>

        <nav className="st-jump" aria-label="Settings sections">
          {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>

        <Section id="profile" title="Profile" saved={saved('profile')}>
          <Field label="Name" placeholder="Your name" autoComplete="name" value={prefs.name} onChange={edit('name')} onBlur={persist('profile')} />
          <Field label="Contact email" placeholder="you@brand.com" type="email" autoComplete="email" value={prefs.email} onChange={edit('email')} onBlur={persist('profile')}
            hint={user?.email && prefs.email !== user.email ? `You still sign in with ${user.email}.` : undefined} />
          <Field label="Brand or company" placeholder="Your brand" autoComplete="organization" value={prefs.brand} onChange={edit('brand')} onBlur={persist('profile')} />
        </Section>

        <Section id="notifications" title="Notifications" saved={saved('notifications')} note="Updates always show in your Inbox. Choose what else reaches you.">
          <Toggle title="Email" subtitle="Quotes, payments and order updates" checked={prefs.notifyEmail} onChange={(v) => commit({ ...prefs, notifyEmail: v }, 'notifications')} />
          <Toggle title="Text messages" subtitle="Shipping and production updates" checked={prefs.notifyText} onChange={(v) => commit({ ...prefs, notifyText: v }, 'notifications')} />
          <Toggle title="Product news" subtitle="New features and release notes" checked={prefs.notifyNews} onChange={(v) => commit({ ...prefs, notifyNews: v }, 'notifications')} />
        </Section>

        <Section id="units" title="Units" saved={saved('units')}>
          <Choice label="Measurements" options={MEASUREMENT_OPTIONS.map((o) => [o, o])} value={prefs.measurement} onChange={(v) => commit({ ...prefs, measurement: v }, 'units')} />
          <Choice label="Currency" options={CURRENCY_OPTIONS.map((o) => [o, o])} value={prefs.currency} onChange={(v) => commit({ ...prefs, currency: v }, 'units')} />
        </Section>

        <Section id="delivery" title="Default delivery address" saved={saved('delivery')} note="We fill this in for you when you place an order. You can still change it per order.">
          <div className="fm-row">
            <Field label="First name" autoComplete="given-name" value={prefs.delivery.firstName} onChange={editAddress('firstName')} onBlur={persist('delivery')} />
            <Field label="Last name" autoComplete="family-name" value={prefs.delivery.lastName} onChange={editAddress('lastName')} onBlur={persist('delivery')} />
          </div>
          <div className="fm-row">
            <Field label="Email" type="email" autoComplete="email" value={prefs.delivery.email} onChange={editAddress('email')} onBlur={persist('delivery')} />
            <Field label="Phone" type="tel" optional autoComplete="tel" value={prefs.delivery.phone ?? ''} onChange={editAddress('phone')} onBlur={persist('delivery')} />
          </div>
          <Field label="Address" placeholder="Street and number" autoComplete="address-line1" value={prefs.delivery.address1} onChange={editAddress('address1')} onBlur={persist('delivery')} />
          <Field label="Apartment, unit or floor" optional autoComplete="address-line2" value={prefs.delivery.address2 ?? ''} onChange={editAddress('address2')} onBlur={persist('delivery')} />
          <div className="fm-row fm-row-3">
            <Field label="City" autoComplete="address-level2" value={prefs.delivery.city} onChange={editAddress('city')} onBlur={persist('delivery')} />
            <Field label="Postcode" autoComplete="postal-code" value={prefs.delivery.postcode} onChange={editAddress('postcode')} onBlur={persist('delivery')} />
            <Choice label="Country" options={COUNTRIES} value={prefs.delivery.country} onChange={(v) => commit({ ...prefs, delivery: { ...prefs.delivery, country: v } }, 'delivery')} />
          </div>
        </Section>

        <Section id="billing" title="Billing details" saved={saved('billing')} note="Printed on your receipts.">
          <div className="fm-row">
            <Field label="Company name" optional autoComplete="organization" value={prefs.billingCompany} onChange={edit('billingCompany')} onBlur={persist('billing')} />
            <Field label="VAT number" optional value={prefs.billingVat} onChange={edit('billingVat')} onBlur={persist('billing')} />
          </div>
          <Field label="Billing email" optional type="email" value={prefs.billingEmail} onChange={edit('billingEmail')} onBlur={persist('billing')} />
          <Field label="Billing address" optional multiline value={prefs.billingAddress} onChange={edit('billingAddress')} onBlur={persist('billing')} />
          <Link to="/orders/billing" className="st-link">Payments and receipts <ChevronRight size={14} aria-hidden="true" /></Link>
        </Section>

        <Section id="security" title="Account">
          {isAuthenticated ? (
            <>
              <p className="st-line">Signed in as <b>{user?.email}</b></p>
              {usingSupabase && <button type="button" className="st-link" onClick={sendReset}>Send a password reset link <ChevronRight size={14} aria-hidden="true" /></button>}
              <Link to="/support" className="st-link">Ask us to delete your account <ChevronRight size={14} aria-hidden="true" /></Link>
              <button type="button" className="cx-btn cx-btn-line cx-btn-sm st-out" onClick={signOut}><LogOut size={13} aria-hidden="true" /> Sign out</button>
            </>
          ) : (
            <>
              <p className="st-line">You're not signed in. Settings are saved on this device only.</p>
              <div className="st-actions">
                <Link to="/login" className="cx-btn cx-btn-dark cx-btn-sm">Log in</Link>
                <Link to="/signup" className="cx-btn cx-btn-line cx-btn-sm">Create an account</Link>
              </div>
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

function Section({ id, title, note, saved, children }: { id: string; title: string; note?: string; saved?: boolean; children: ReactNode }) {
  return (
    <section id={id} className="st-section" aria-labelledby={`${id}-h`}>
      <div className="st-section-head">
        <h2 id={`${id}-h`}>{title}</h2>
        <span className="st-saved" data-on={saved || undefined} role="status" aria-live="polite">{saved ? <><Check size={12} aria-hidden="true" /> Saved</> : null}</span>
      </div>
      {note && <p className="st-note">{note}</p>}
      <div className="st-body">{children}</div>
    </section>
  );
}

function Field({ label, placeholder, type = 'text', value, onChange, onBlur, optional, autoComplete, hint, multiline }: {
  label: string; placeholder?: string; type?: string; value: string; onChange: (v: string) => void; onBlur?: () => void;
  optional?: boolean; autoComplete?: string; hint?: string; multiline?: boolean;
}) {
  const id = useId();
  return (
    <div className="fm-field">
      <label htmlFor={id} className="fm-label">{label}{optional && <small> (optional)</small>}</label>
      {multiline ? (
        <textarea id={id} className="fm-input fm-area" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
      ) : (
        <input id={id} className="fm-input" type={type} placeholder={placeholder} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
      )}
      {hint && <span className="fm-hint">{hint}</span>}
    </div>
  );
}

function Choice({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (next: string) => void }) {
  const id = useId();
  return (
    <div className="fm-field">
      <label htmlFor={id} className="fm-label">{label}</label>
      <select id={id} className="fm-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Toggle({ title, subtitle, checked, onChange }: { title: string; subtitle: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="st-toggle">
      <label htmlFor={id}>
        <span>{title}</span>
        <small>{subtitle}</small>
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} className="st-switch" onClick={() => onChange(!checked)}><i /></button>
    </div>
  );
}
