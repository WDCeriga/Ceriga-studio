import { BackButton } from '../components/ui/BackButton';
import { toast } from 'sonner';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { emptySizeBreakdown, type OrderQuantityPlan } from '../data/orderQuantities';
import { createOrderFromSubmit, type OrderDelivery, type UserOrder } from '../data/userOrders';
import { useStudioLight } from '../hooks/useStudioLight';
import { EMPTY_DELIVERY, loadPrefs, hasDeliveryAddress } from '../lib/settings';
import { Link } from 'react-router';
import '../../styles/orders.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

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

const COUNTRIES: [string, TranslationKey][] = [['UK', 'deliveryPage.countryGB'], ['IE', 'deliveryPage.countryIE'], ['US', 'deliveryPage.countryUS'], ['CA', 'deliveryPage.countryCA'], ['AU', 'deliveryPage.countryAU'], ['EU', 'deliveryPage.countryEU']];
const REQUIRED: (keyof OrderDelivery)[] = ['firstName', 'lastName', 'email', 'address1', 'city', 'postcode'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Last step before an order is placed: where it ships and how to reach the customer. */
export default function Delivery() {
  const { t } = useCerigaTranslation();
  useStudioLight();
  const navigate = useNavigate();
  const location = useLocation();
  const st = location.state as FlowState;
  const techPack = st?.orderQuantities?.mode === 'techpack';
  const [prefilled] = useState(() => hasDeliveryAddress(loadPrefs().delivery));
  const [form, setForm] = useState<OrderDelivery>(() => (prefilled ? { ...EMPTY_DELIVERY, ...loadPrefs().delivery } : EMPTY_DELIVERY));
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  // Packaging has no sizes step of its own, so how many is asked here.
  const asksUnits = st?.from === 'packaging' && !st.orderQuantities;
  const [units, setUnits] = useState('');
  const unitCount = /^\d+$/.test(units.trim()) ? Number(units) : 0, unitsBad = asksUnits && unitCount < 1;

  const invalid = (key: keyof OrderDelivery) => {
    if (!tried) return false;
    const value = String(form[key] ?? '').trim();
    if (REQUIRED.includes(key) && !value) return true;
    return key === 'email' && Boolean(value) && !EMAIL.test(value);
  };
  const hasErrors = tried && (REQUIRED.some(invalid) || unitsBad);

  const back = () => {
    if (st?.from === 'manufacturer') { navigate(-1); return; }
    if (st?.from === 'packaging') { navigate(st.projectId ? `/packaging?projectId=${encodeURIComponent(st.projectId)}` : '/packaging'); return; }
    // Back to the same design, on its quantities, in the current Builder.
    if (st?.productId) { navigate(`/builder/${st.productId}?builder=redesign&section=order${st.projectId ? `&projectId=${encodeURIComponent(st.projectId)}` : ''}`); return; }
    if (window.history.length > 1) navigate(-1); else navigate('/orders');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setTried(true);
    const bad = unitsBad || REQUIRED.some((key) => !String(form[key] ?? '').trim()) || !EMAIL.test(form.email.trim());
    if (bad) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as OrderDelivery;
    // After a reload the browser may have let go of the artwork; an order must never arrive without it.
    const held = new Set((st?.files ?? []).filter(file => file instanceof File).map(file => file.name));
    if (Object.values((st?.specifications?.imageFiles ?? {}) as Record<string, string>).some(name => !held.has(name))) {
      toast.error(t('deliveryPage.artworkLost'));
      return;
    }
    setSending(true);
    let order;
    try {
    order = await createOrderFromSubmit({
      productId: st?.productId,
      productName: st?.productName,
      garmentType: st?.garmentType,
      kind: techPack ? 'tech-pack' : 'production',
      orderQuantities: asksUnits ? { mode: 'custom_clothing', sample: { id: 'sample', kind: 'sample', bySize: emptySizeBreakdown() }, bulkRuns: [{ id: 'bulk-1', kind: 'bulk', targetTotal: unitCount, bySize: { ...emptySizeBreakdown(), m: unitCount } }] } : st?.orderQuantities,
      delivery: clean,
      notes: st?.notes,
      specifications: st?.specifications,
      files: st?.files,
      contactName: `${clean.firstName} ${clean.lastName}`.trim(),
      contactEmail: clean.email,
      contactPhone: clean.phone || undefined,
    });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('deliveryPage.sendError'));
      return;
    } finally { setSending(false); }
    navigate(`/orders/${order.id}`, { replace: true });
  };

  const field = (key: keyof OrderDelivery, label: string, props: { type?: string; placeholder?: string; optional?: boolean; autoComplete?: string } = {}) => (
    <label className="fm-field">
      <span className="fm-label">{label}{props.optional && <small> {t('deliveryPage.optional')}</small>}</span>
      <input className="fm-input" type={props.type ?? 'text'} placeholder={props.placeholder} autoComplete={props.autoComplete} value={String(form[key] ?? '')} aria-invalid={invalid(key)} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
      {invalid(key) && <span className="fm-error">{key === 'email' && form.email.trim() ? t('deliveryPage.invalidEmail') : t('deliveryPage.enterYour', { field: label.toLowerCase() })}</span>}
    </label>
  );

  // Opened on its own there is nothing to order.
  if (!st) return <Navigate to="/projects" replace />;

  return (
    <div className="cx fm fm-page">
      <form className="fm-wrap" onSubmit={submit} noValidate>
        <BackButton onClick={back}>{t('deliveryPage.back')}</BackButton>
        <header>
          <h1 className="cx-title">{t('deliveryPage.title')}</h1>
          <p className="cx-sub">{t('deliveryPage.sub')}{st?.productName && st.from !== 'manufacturer' ? t('deliveryPage.forProduct', { name: st.productName }) : ''}</p>
        </header>

        {asksUnits && <fieldset className="fm-set">
          <legend>{t('deliveryPage.quantity')}</legend>
          <label className="fm-field">
            <span className="fm-label">{t('deliveryPage.howMany')}</span>
            <input className="fm-input" inputMode="numeric" placeholder="500" value={units} aria-invalid={tried && unitsBad} onChange={(e) => setUnits(e.target.value)} />
            {tried && unitsBad && <span className="fm-error">{t('deliveryPage.enterHowMany')}</span>}
          </label>
        </fieldset>}

        <fieldset className="fm-set">
          <legend>{t('deliveryPage.contact')}</legend>
          <div className="fm-row">
            {field('firstName', t('deliveryPage.firstName'), { autoComplete: 'given-name' })}
            {field('lastName', t('deliveryPage.lastName'), { autoComplete: 'family-name' })}
          </div>
          <div className="fm-row">
            {field('email', t('deliveryPage.email'), { type: 'email', autoComplete: 'email', placeholder: 'you@brand.com' })}
            {field('phone', t('deliveryPage.phone'), { type: 'tel', autoComplete: 'tel', optional: true })}
          </div>
        </fieldset>

        <fieldset className="fm-set">
          <legend>{t('deliveryPage.shippingAddress')}</legend>
          {prefilled && <p className="fm-note">{t('deliveryPage.prefilledBefore')}<Link to="/settings?tab=delivery" className="cx-link">{t('deliveryPage.defaultAddress')}</Link>{t('deliveryPage.prefilledAfter')}</p>}
          {field('address1', t('deliveryPage.address'), { autoComplete: 'address-line1', placeholder: t('deliveryPage.streetPlaceholder') })}
          {field('address2', t('deliveryPage.apt'), { autoComplete: 'address-line2', optional: true })}
          <div className="fm-row fm-row-3">
            {field('city', t('deliveryPage.city'), { autoComplete: 'address-level2' })}
            {field('postcode', t('deliveryPage.postcode'), { autoComplete: 'postal-code' })}
            <label className="fm-field">
              <span className="fm-label">{t('deliveryPage.country')}</span>
              <select className="fm-input" autoComplete="country" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}>
                {COUNTRIES.map(([code, nameKey]) => <option key={code} value={code}>{t(nameKey)}</option>)}
              </select>
            </label>
          </div>
          <label className="fm-field">
            <span className="fm-label">{t('deliveryPage.deliveryInstructions')} <small>{t('deliveryPage.optional')}</small></span>
            <textarea className="fm-input fm-area" placeholder={t('deliveryPage.instructionsPlaceholder')} value={form.instructions} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} />
          </label>
        </fieldset>

        {hasErrors && <p className="fm-error" role="alert">{t('deliveryPage.fillHighlighted')}</p>}
        <div className="fm-actions">
          <button type="submit" className="cx-btn cx-btn-dark" disabled={sending}>{sending ? t('deliveryPage.sending') : techPack ? t('deliveryPage.continueToPayment') : t('deliveryPage.requestQuote')}</button>
          <span className="fm-hint">{techPack ? t('deliveryPage.techPackHint') : t('deliveryPage.quoteHint')}</span>
        </div>
      </form>
    </div>
  );
}
