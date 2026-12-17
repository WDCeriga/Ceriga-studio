import { toast } from 'sonner';
import { useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import type { OrderQuantityPlan } from '../data/orderQuantities';
import { createOrderFromSubmit, type OrderDelivery, type UserOrder } from '../data/userOrders';
import { useStudioLight } from '../hooks/useStudioLight';
import { loadPrefs, hasDeliveryAddress } from '../lib/settings';
import { Link } from 'react-router';
import '../../styles/orders.css';

type FlowState = {
  from?: string;
  productId?: string;
  projectId?: string;
  productName?: string;
  garmentType?: string;
  orderQuantities?: OrderQuantityPlan;
  notes?: string;
  /** Frozen design from the Builder (spec summary + full state) and its original artwork files. */
  specifications?: UserOrder['specifications'];
  files?: File[];
} | undefined;

const COUNTRIES: [string, string][] = [['UK', 'United Kingdom'], ['IE', 'Ireland'], ['US', 'United States'], ['CA', 'Canada'], ['AU', 'Australia'], ['EU', 'European Union (other)']];
const EMPTY: OrderDelivery = { firstName: '', lastName: '', email: '', phone: '', address1: '', address2: '', city: '', postcode: '', country: 'UK', instructions: '' };
const REQUIRED: (keyof OrderDelivery)[] = ['firstName', 'lastName', 'email', 'address1', 'city', 'postcode'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Last step before an order is placed: where it ships and how to reach the customer. */
export default function Delivery() {
  useStudioLight();
  const navigate = useNavigate();
  const location = useLocation();
  const st = location.state as FlowState;
  const techPack = st?.orderQuantities?.mode === 'techpack';
  const [prefilled] = useState(() => hasDeliveryAddress(loadPrefs().delivery));
  const [form, setForm] = useState<OrderDelivery>(() => (prefilled ? { ...EMPTY, ...loadPrefs().delivery } : EMPTY));
  const [tried, setTried] = useState(false);

  const invalid = (key: keyof OrderDelivery) => {
    if (!tried) return false;
    const value = String(form[key] ?? '').trim();
    if (REQUIRED.includes(key) && !value) return true;
    return key === 'email' && Boolean(value) && !EMAIL.test(value);
  };
  const hasErrors = tried && REQUIRED.some(invalid);

  const back = () => {
    if (st?.from === 'manufacturer') { navigate(-1); return; }
    if (st?.from === 'packaging') { navigate(st.projectId ? `/packaging?projectId=${encodeURIComponent(st.projectId)}` : '/packaging'); return; }
    // Back to the same design, on its quantities, in the current Builder.
    if (st?.productId) { navigate(`/builder/${st.productId}?builder=redesign&section=order${st.projectId ? `&projectId=${encodeURIComponent(st.projectId)}` : ''}`); return; }
    if (window.history.length > 1) navigate(-1); else navigate('/orders');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const bad = REQUIRED.some((key) => !String(form[key] ?? '').trim()) || !EMAIL.test(form.email.trim());
    if (bad) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as OrderDelivery;
    let order;
    try {
    order = await createOrderFromSubmit({
      productId: st?.productId,
      productName: st?.productName,
      garmentType: st?.garmentType,
      kind: techPack ? 'tech-pack' : 'production',
      orderQuantities: st?.orderQuantities,
      delivery: clean,
      notes: st?.notes,
      specifications: st?.specifications,
      files: st?.files,
      contactName: `${clean.firstName} ${clean.lastName}`.trim(),
      contactEmail: clean.email,
      contactPhone: clean.phone || undefined,
    });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send your order. Try again.');
      return;
    }
    navigate(`/orders/${order.id}`, { replace: true });
  };

  const field = (key: keyof OrderDelivery, label: string, props: { type?: string; placeholder?: string; optional?: boolean; autoComplete?: string } = {}) => (
    <label className="fm-field">
      <span className="fm-label">{label}{props.optional && <small> (optional)</small>}</span>
      <input className="fm-input" type={props.type ?? 'text'} placeholder={props.placeholder} autoComplete={props.autoComplete} value={String(form[key] ?? '')} aria-invalid={invalid(key)} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
      {invalid(key) && <span className="fm-error">{key === 'email' && form.email.trim() ? 'Enter a valid email address.' : `Enter your ${label.toLowerCase()}.`}</span>}
    </label>
  );

  return (
    <div className="cx fm fm-page">
      <form className="fm-wrap" onSubmit={submit} noValidate>
        <button type="button" className="od-back" onClick={back}><ArrowLeft size={13} aria-hidden="true" /> Back</button>
        <header>
          <h1 className="cx-title">Delivery</h1>
          <p className="cx-sub">Where we send your order, and how we reach you about it.{st?.productName && st.from !== 'manufacturer' ? ` For ${st.productName}.` : ''}</p>
        </header>

        <fieldset className="fm-set">
          <legend>Contact</legend>
          <div className="fm-row">
            {field('firstName', 'First name', { autoComplete: 'given-name' })}
            {field('lastName', 'Last name', { autoComplete: 'family-name' })}
          </div>
          <div className="fm-row">
            {field('email', 'Email', { type: 'email', autoComplete: 'email', placeholder: 'you@brand.com' })}
            {field('phone', 'Phone', { type: 'tel', autoComplete: 'tel', optional: true })}
          </div>
        </fieldset>

        <fieldset className="fm-set">
          <legend>Shipping address</legend>
          {prefilled && <p className="fm-note">Filled in from your <Link to="/settings?tab=delivery" className="cx-link">default address</Link>. Changes here apply to this order only.</p>}
          {field('address1', 'Address', { autoComplete: 'address-line1', placeholder: 'Street and number' })}
          {field('address2', 'Apartment, unit or floor', { autoComplete: 'address-line2', optional: true })}
          <div className="fm-row fm-row-3">
            {field('city', 'City', { autoComplete: 'address-level2' })}
            {field('postcode', 'Postcode', { autoComplete: 'postal-code' })}
            <label className="fm-field">
              <span className="fm-label">Country</span>
              <select className="fm-input" autoComplete="country" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}>
                {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
          </div>
          <label className="fm-field">
            <span className="fm-label">Delivery instructions <small>(optional)</small></span>
            <textarea className="fm-input fm-area" placeholder="Loading bay, opening hours, access codes" value={form.instructions} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} />
          </label>
        </fieldset>

        {hasErrors && <p className="fm-error" role="alert">Fill in the highlighted fields to continue.</p>}
        <div className="fm-actions">
          <button type="submit" className="cx-btn cx-btn-dark">{techPack ? 'Continue to payment' : 'Request a quote'}</button>
          <span className="fm-hint">{techPack ? 'You pay for the tech pack on the next page.' : 'Free, and nothing is charged. You choose a price and pay only after we send your quote.'}</span>
        </div>
      </form>
    </div>
  );
}
