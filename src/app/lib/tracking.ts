/**
 * Parcel tracking. An order keeps one line of text: "DHL 1234567890" for a courier on this list, "Name · number" for any
 * other, and older orders hold whatever was typed. Every number opens a page that follows the parcel.
 */
type Courier = { id: string; name: string; says: RegExp; shape?: RegExp; url?: (number: string) => string };
const enc = encodeURIComponent;
/** 17TRACK follows the Chinese couriers and the postal services, whose own pages cannot be opened with a number. */
const anywhere = (number: string) => `https://t.17track.net/en#nums=${enc(number)}`;
export const COURIERS: Courier[] = [
  { id: 'dhl', name: 'DHL', says: /^dhl(\s+express)?\b/i, shape: /^(\d{10}|JD\d{18}|JJD\d{12,20}|[A-Z]{2}\d{9}[A-Z]{2}|GM\d{10,20})$/, url: n => `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${enc(n)}` },
  { id: 'fedex', name: 'FedEx', says: /^fed\s?ex\b/i, shape: /^(\d{12}|\d{15}|\d{20}|\d{22})$/, url: n => `https://www.fedex.com/fedextrack/?trknbr=${enc(n)}` },
  { id: 'ups', name: 'UPS', says: /^ups\b/i, shape: /^(1Z[A-Z0-9]{16}|T\d{10}|\d{9}|\d{12})$/, url: n => `https://www.ups.com/track?tracknum=${enc(n)}` },
  { id: 'sf', name: 'SF Express', says: /^sf(\s+express)?\b(?!\d)/i, shape: /^(SF\d{12,15}|\d{12,15})$/ },
  { id: 'ems', name: 'EMS / China Post', says: /^(ems(\s*\/\s*china post)?|china post)\b/i, shape: /^[A-Z]{2}\d{9}CN$/ },
  { id: 'yun', name: 'YunExpress', says: /^yun\s?express\b/i, shape: /^(YT\d{16}|[A-Z]{2}\d{9}[A-Z]{2}|[A-Z0-9]{10,22})$/ },
  { id: 'dpd', name: 'DPD', says: /^dpd\b/i, shape: /^\d{10,15}[A-Z0-9]?$/, url: n => `https://track.dpd.co.uk/parcels/${enc(n)}` },
  { id: 'royalmail', name: 'Royal Mail', says: /^royal mail\b/i, shape: /^[A-Z]{2}\d{9}GB$/, url: n => `https://www.royalmail.com/track-your-item#/tracking-results/${enc(n)}` },
];
const find = (id: string) => COURIERS.find(courier => courier.id === id);

export const cleanNumber = (value: string) => value.replace(/[\s\u200b-\u200f\ufeff]+/g, '').toUpperCase().slice(0, 60);
const real = (number: string) => /^[A-Z0-9-]{6,60}$/.test(number) && /\d{4}/.test(number);

/** The courier a number can only belong to, or nothing when several use that shape. */
export function guessCourier(number: string): string | null {
  const n = cleanNumber(number);
  if (/^1Z[A-Z0-9]{16}$/.test(n)) return 'ups';
  if (/^SF\d{12,15}$/.test(n)) return 'sf';
  if (/^YT\d{16}$/.test(n)) return 'yun';
  if (/^[A-Z]{2}\d{9}CN$/.test(n)) return 'ems';
  if (/^[A-Z]{2}\d{9}GB$/.test(n)) return 'royalmail';
  if (/^(JD\d{18}|JJD\d{12,20}|\d{10})$/.test(n)) return 'dhl';
  return null;
}
/** A number that does not look like that courier's. A warning only: couriers change their numbers. */
export const looksWrong = (courier: string, number: string) => { const shape = find(courier)?.shape, n = cleanNumber(number); return !!shape && n.length > 0 && !shape.test(n); };

/** The line kept on the order, or null while something is missing. A courier off the list may have no number, such as the factory's own van. */
export function trackingLine(courier: string, name: string, number: string): string | null {
  const n = cleanNumber(number), known = find(courier);
  if (known) return real(n) ? `${known.name} ${n}` : null;
  const typed = name.replace(/[\s·]+/g, ' ').trim().slice(0, 60);
  if (courier !== 'other' || typed.length < 2 || (n && !real(n))) return null;
  return n ? `${typed} · ${n}` : typed;
}

export type Tracking = { courier: string; name: string | null; number: string; url: string | null };
export function readTracking(line: string): Tracking {
  const raw = line.trim();
  for (const courier of COURIERS) {
    if (!courier.says.test(raw)) continue;
    const number = raw.replace(courier.says, '').replace(/^[\s:·#-]+/, '').trim(), n = cleanNumber(number);
    return { courier: courier.id, name: courier.name, number, url: real(n) ? (courier.url ?? anywhere)(n) : null };
  }
  const at = raw.indexOf(' · ');
  if (at > 0) { const number = raw.slice(at + 3).trim(), n = cleanNumber(number); return { courier: 'other', name: raw.slice(0, at), number, url: real(n) ? anywhere(n) : null }; }
  // Older orders: only a bare number can be followed; anything else is a note.
  const n = cleanNumber(raw), id = guessCourier(raw), known = id ? find(id)! : null;
  if (!/\s/.test(raw) && real(n)) return { courier: id ?? 'other', name: known?.name ?? null, number: raw, url: (known?.url ?? anywhere)(n) };
  return { courier: 'other', name: raw || null, number: '', url: null };
}
