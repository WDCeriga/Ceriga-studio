import type { OrderDelivery } from '../data/userOrders';
import { SETTINGS_KEY, settingsEdited } from './accountSettings';

/** Customer preferences, kept on the account with a copy on this device (accountSettings). Read by Delivery (default address) and receipts (billing details). */
export type Prefs = {
  name: string;
  email: string;
  brand: string;
  notifyEmail: boolean;
  notifyText: boolean;
  notifyNews: boolean;
  measurement: string;
  currency: string;
  delivery: OrderDelivery;
  billingCompany: string;
  billingVat: string;
  billingEmail: string;
  billingAddress: string;
  /** Small square image (data URL), shown in the sidebar and on orders. */
  avatar?: string;
  language: string;
  sizeSystem: string;
};

export const MEASUREMENT_OPTIONS = ['Metric (cm)', 'Imperial (inches)'] as const;
export const CURRENCY_OPTIONS = ['€ EUR', '$ USD', '£ GBP', '$ AUD'] as const;
export const LANGUAGE_OPTIONS = ['English (UK)', 'English (US)'] as const;
export const SIZE_SYSTEM_OPTIONS = ['UK', 'EU', 'US', 'International (XS–XXL)'] as const;
/** A first guess at the delivery country, from the clock the device is set to. */
function homeCountry(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  if (zone === 'Europe/London' || zone === 'Europe/Belfast') return 'UK';
  return zone.startsWith('Australia/') ? 'AU' : zone.startsWith('America/') ? 'US' : 'IE';
}

export const EMPTY_DELIVERY: OrderDelivery = { firstName: '', lastName: '', email: '', phone: '', address1: '', address2: '', city: '', postcode: '', country: homeCountry(), instructions: '' };


export function defaultPrefs(user?: { name?: string; email?: string } | null): Prefs {
  return {
    name: user?.name ?? '', email: user?.email ?? '', brand: '',
    notifyEmail: true, notifyText: false, notifyNews: false,
    measurement: MEASUREMENT_OPTIONS[0], currency: CURRENCY_OPTIONS[0],
    delivery: EMPTY_DELIVERY,
    billingCompany: '', billingVat: '', billingEmail: '', billingAddress: '',
    language: LANGUAGE_OPTIONS[0], sizeSystem: SIZE_SYSTEM_OPTIONS[3],
  };
}

export function loadPrefs(user?: { name?: string; email?: string } | null): Prefs {
  const base = defaultPrefs(user);
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Prefs>;
    return { ...base, ...stored, delivery: { ...EMPTY_DELIVERY, ...(stored.delivery ?? {}) } };
  } catch {
    return base;
  }
}

export function savePrefs(prefs: Prefs) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(prefs));
  settingsEdited();
}

/** True when the saved default address has what an order needs. */
export function hasDeliveryAddress(d: OrderDelivery) {
  return Boolean(d.address1.trim() && d.city.trim() && d.postcode.trim());
}
