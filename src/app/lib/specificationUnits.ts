export type SpecificationUnits = {length?: 'cm'|'in'; weight?: 'oz'|'gsm'};

/** Append an approximation only when both units are known. Keep the approved value verbatim. */
export function unitHint(value:unknown,from:string,to?:string,locale?:string){
  const source = from.toLowerCase().trim();
  const raw = String(value ?? '').trim();
  if (!to || source===to || !/^\d+(?:\.\d+)?$/.test(raw)) return '';
  const factor = source==='gsm' && to==='oz' ? 1/33.905747
    : source==='cm' && to==='in' ? 1/2.54
    : ['in','inch','inches'].includes(source) && to==='cm' ? 2.54 : null;
  if (!factor || !Number.isFinite(Number(raw))) return '';
  return ' · ≈'+(Number(raw)*factor).toLocaleString(locale,{maximumFractionDigits:2})+' '+(to==='oz'?'oz/yd²':to);
}
