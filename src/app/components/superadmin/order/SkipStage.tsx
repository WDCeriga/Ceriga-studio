import { useRef, useState, type FormEvent } from 'react';
import { FastForward } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterface as t, translateInterfaceLabel as label, useCerigaTranslation } from '../../../i18n/i18n';
import { formatMoney } from '../../../lib/currency';
import { friendlyError } from '../../../lib/friendlyError';
import { loadPriceChoice } from '../../../lib/priceChoice';
import { loadStageOptions, nothingToSkip, PAYMENT_METHODS, skipOrderStage, type PaymentMethod, type SkipStep, type StageOptions } from '../../../lib/orderStageSkips';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog';

const localDay = () => { const now = new Date(); return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-'); };
const empty = { option: '', method: '' as PaymentMethod | '', paidOn: '', reference: '', reason: '', checked: false };

/** Lets a superadmin move an order past a step that happened outside the website, such as a payment made straight to the account. */
export function SkipStage({ orderId, onMoved }: { orderId: string; onMoved: () => void }) {
  useCerigaTranslation();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<StageOptions | null>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState<SkipStep | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const request = useRef(0), lock = useRef(false);

  const load = async () => {
    const mine = ++request.current;
    setState(null); setError(''); setStep(null);
    try {
      // The price the customer accepted is offered first; it is still Ceriga's to change.
      const [next, accepted] = await Promise.all([loadStageOptions(orderId), loadPriceChoice(orderId).catch(() => null)]);
      if (mine !== request.current) return;
      setState(next); setStep(next.steps.length === 1 ? next.steps[0] : null);
      setForm({ ...empty, paidOn: localDay(), option: next.options.find(option => option.id === (next.selected ?? accepted?.option))?.id ?? (next.options.length === 1 ? next.options[0].id : '') });
    } catch (cause) { if (mine === request.current) setError(friendlyError(cause, t('adminOrderDetail.skip_loadFailed'))); }
  };
  const change = (next: boolean) => { if (busy) return; setOpen(next); if (next) void load(); else request.current++; };
  const set = (patch: Partial<typeof empty>) => setForm(previous => ({ ...previous, ...patch }));

  const chosen = state?.options.find(option => option.id === form.option);
  const amount = chosen ? formatMoney(chosen.cents, chosen.currency) : '';
  const priced = step === 'payment' || step === 'release';
  // The first thing still to fill in, named beside the button so a grey button is never a puzzle.
  const missing = !step ? 'step' : priced && !chosen ? 'option' : step !== 'payment' ? (form.reason.trim().length < 3 ? 'reason' : null) : !form.method ? 'method' : !form.paidOn ? 'date' : !form.checked ? 'checked' : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!step || missing || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await skipOrderStage(orderId, step, {
        reason: form.reason.trim(), ...(priced && { option: form.option }),
        ...(step === 'payment' && { cents: chosen!.cents, currency: chosen!.currency, method: form.method as PaymentMethod, reference: form.reference.trim(), paidOn: form.paidOn }),
      });
      toast.success(t('adminOrderDetail.skip_done_' + step));
      setOpen(false); request.current++;
      onMoved();
    } catch (cause) { setError(friendlyError(cause, t('adminOrderDetail.skip_saveFailed'))); }
    finally { lock.current = false; setBusy(false); }
  };

  return <>
    <button type="button" className="ob-button" onClick={() => change(true)}><FastForward aria-hidden />{t('adminOrderDetail.skip_button')}</button>
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="ob-dialog od-skip">
        <DialogTitle>{t('adminOrderDetail.skip_title')}</DialogTitle>
        <DialogDescription>{t('adminOrderDetail.skip_text')}</DialogDescription>
        {!state && !error && <p role="status">{t('adminOrderDetail.skip_loading')}</p>}
        {!state && error && <div className="ob-error" role="alert"><p>{error}</p><button type="button" className="ob-button" onClick={() => void load()}>{t('ordersBoard.retry')}</button></div>}
        {state && !state.steps.length && <p className="od-skip-none">{t('adminOrderDetail.skip_none_' + nothingToSkip(state))}</p>}
        {state && state.steps.length > 0 && <form onSubmit={event => void submit(event)}>
          <fieldset className="od-skip-steps" disabled={busy}><legend>{t('adminOrderDetail.skip_choose')}</legend>
            {state.steps.map(item => <label key={item} data-chosen={item === step || undefined}>
              <input type="radio" name="skip-step" value={item} checked={item === step} onChange={() => { setStep(item); setError(''); set({ checked: false }); }} />
              <span><strong>{t('adminOrderDetail.skip_step_' + item)}</strong><small>{t(item === 'payment' && state.released ? 'adminOrderDetail.skip_help_paymentLater' : 'adminOrderDetail.skip_help_' + item)}</small></span>
            </label>)}
          </fieldset>
          {step && <fieldset className="od-skip-form" disabled={busy}>
            {priced && state.quoteExpired && <p className="od-skip-note">{t('adminOrderDetail.skip_expired')}</p>}
            {priced && <label>{t('adminOrderDetail.skip_option')}<select required value={form.option} disabled={state.options.length === 1} onChange={event => set({ option: event.target.value, checked: false })}>
              <option value="" disabled>{t('adminOrderDetail.skip_pick')}</option>
              {state.options.map(option => <option key={option.id} value={option.id}>{label(option.label || option.id)} · {formatMoney(option.cents, option.currency)}</option>)}</select></label>}
            {step === 'payment' && <>
              <div className="od-skip-pair">
                <label>{t('adminOrderDetail.skip_method')}<select required value={form.method} onChange={event => set({ method: event.target.value as PaymentMethod })}>
                  <option value="" disabled>{t('adminOrderDetail.skip_pick')}</option>
                  {PAYMENT_METHODS.map(method => <option key={method} value={method}>{t('adminOrderDetail.pay_method_' + method)}</option>)}</select></label>
                <label>{t('adminOrderDetail.skip_paidOn')}<input type="date" required max={localDay()} value={form.paidOn} onChange={event => set({ paidOn: event.target.value })} /></label>
              </div>
              <label>{t('adminOrderDetail.skip_reference')}<input maxLength={200} value={form.reference} onChange={event => set({ reference: event.target.value })} /></label>
            </>}
            <label>{t(step === 'payment' ? 'adminOrderDetail.skip_note' : 'adminOrderDetail.skip_reason')}<textarea rows={2} maxLength={500} required={step !== 'payment'} value={form.reason} onChange={event => set({ reason: event.target.value })} /></label>
            {step === 'payment' && chosen && <label className="od-skip-check"><input type="checkbox" checked={form.checked} onChange={event => set({ checked: event.target.checked })} />{t('adminOrderDetail.skip_checked', { amount })}</label>}
          </fieldset>}
          {error && <p className="od-skip-error" role="alert">{error}</p>}
          <div className="od-pay-actions">{missing && <p className="od-skip-missing" role="status">{t('adminOrderDetail.skip_missing_' + missing)}</p>}<button type="button" className="ob-button" disabled={busy} onClick={() => change(false)}>{t('common.cancel')}</button>
            <button type="submit" className="ob-button ob-dark" disabled={busy || Boolean(missing)}>{busy ? t('common.saving') : t('adminOrderDetail.skip_do_' + (step ?? 'none'))}</button></div>
        </form>}
      </DialogContent>
    </Dialog>
  </>;
}
