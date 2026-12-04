import type { ImportedGarment } from './importedGarment';

/*
 * What kind of neck, sleeve and hem an uploaded garment has. The first guess comes from the
 * garment reading (its construction notes and part names); the person can change any of them.
 */

export type ConstructionTypeField = 'neck' | 'sleeve' | 'sleeveLength' | 'hem' | 'cuff';
export type ImportedConstructionTypes = Partial<Record<ConstructionTypeField, string>>;

export const CONSTRUCTION_TYPE_OPTIONS: Record<ConstructionTypeField, string[]> = {
  neck: ['Crew neck', 'V-neck', 'Scoop neck', 'Mock neck', 'Funnel neck', 'Polo collar', 'Shirt collar', 'Stand collar', 'Hood', 'Hood with stand collar', 'Henley placket', 'Other'],
  sleeve: ['Set-in', 'Raglan', 'Drop shoulder', 'Dolman', 'Sleeveless', 'Other'],
  sleeveLength: ['Cap', 'Short', 'Elbow', 'Three-quarter', 'Long'],
  hem: ['Straight', 'Ribbed band', 'Elasticated', 'Drawcord', 'Gathered', 'Curved', 'Split side', 'Raw edge', 'Other'],
  cuff: ['Plain hem', 'Ribbed', 'Elasticated', 'Tab adjusted', 'Button', 'Raw edge', 'None', 'Other'],
};

export const CONSTRUCTION_TYPE_LABELS: Record<ConstructionTypeField, string> = {
  neck: 'Neck type', sleeve: 'Sleeve type', sleeveLength: 'Sleeve length', hem: 'Hem type', cuff: 'Cuff type',
};

/** Which fields each Construction page shows. */
export const CONSTRUCTION_TYPE_PAGES: Record<string, ConstructionTypeField[]> = {
  'Neck & Collar': ['neck'],
  'Sleeves': ['sleeve', 'sleeveLength'],
  'Hem & Cuffs': ['hem', 'cuff'],
};

const first = (text: string, rules: [RegExp, string][]) => rules.find(([pattern]) => pattern.test(text))?.[1];

/** The best guess for each field from what the garment reading saw. */
export function detectConstructionTypes(garment: ImportedGarment): ImportedConstructionTypes {
  const manifest = garment.manifest as unknown as Record<string, unknown>;
  const notes = [manifest.construction, manifest.subtype, manifest.garmentType].filter(value => typeof value === 'string').join(' ').toLowerCase();
  const roles = new Set(garment.parts.map(part => String(part.semanticType ?? '').toLowerCase()));
  const names = garment.parts.map(part => `${part.name ?? ''} ${part.userFacingName ?? ''}`).join(' ').toLowerCase();
  const all = `${notes} ${names}`;
  const hood = roles.has('hood') || /\bhood/.test(all);
  const stand = /stand(-|\s)?collar|high (front )?neck|funnel/.test(all);
  const neck = hood ? (stand || roles.has('collar') ? 'Hood with stand collar' : 'Hood') : first(all, [
    [/v-?neck/, 'V-neck'], [/scoop/, 'Scoop neck'], [/mock neck|turtle/, 'Mock neck'], [/funnel/, 'Funnel neck'],
    [/polo/, 'Polo collar'], [/shirt collar|point collar|button-down/, 'Shirt collar'], [/stand(-|\s)?collar/, 'Stand collar'],
    [/henley/, 'Henley placket'], [/crew|round neck|rib(bed)? neck/, 'Crew neck'],
  ]) ?? (roles.has('collar') ? 'Stand collar' : roles.has('neckband') || roles.has('neck') ? 'Crew neck' : undefined);
  const sleeveless = /sleeveless|tank|vest|singlet/.test(all) && !roles.has('sleeve');
  const sleeve = sleeveless ? 'Sleeveless' : first(all, [[/raglan/, 'Raglan'], [/drop(ped)?[- ]shoulder/, 'Drop shoulder'], [/dolman|batwing/, 'Dolman'], [/set-?in/, 'Set-in']])
    ?? (roles.has('sleeve') ? 'Set-in' : undefined);
  const sleeveLength = sleeveless ? undefined : first(notes, [[/long[- ]sleeve|long (set-in |raglan )?sleeves|full-length sleeve/, 'Long'], [/three-quarter|3\/4/, 'Three-quarter'],
    [/elbow/, 'Elbow'], [/cap sleeve/, 'Cap'], [/short[- ]sleeve|short (set-in |raglan )?sleeves/, 'Short']])
    ?? (roles.has('cuff') || /jacket|hoodie|sweatshirt|coat/.test(notes) ? 'Long' : undefined);
  const hem = first(notes, [[/drawcord|drawstring/, 'Drawcord'], [/rib(bed)? (hem|waistband|band)|hem band|banded hem/, 'Ribbed band'],
    [/elastic(ated)? hem|elastic waist/, 'Elasticated'], [/hem gathers|gathered hem|gathers at/, 'Gathered'], [/curved hem|shirttail/, 'Curved'],
    [/side split|split hem|side vent/, 'Split side'], [/raw (hem|edge)/, 'Raw edge'], [/straight hem|hemmed/, 'Straight']])
    ?? (roles.has('hem') ? 'Straight' : undefined);
  const cuff = sleeveless ? 'None' : first(notes, [[/tab[- ]adjust/, 'Tab adjusted'], [/rib(bed)? cuff/, 'Ribbed'], [/elastic(ated)? cuff/, 'Elasticated'],
    [/button(ed)? cuff|barrel cuff/, 'Button'], [/raw (cuff|edge)/, 'Raw edge']])
    ?? (roles.has('cuff') ? 'Ribbed' : sleeveLength === 'Short' ? 'Plain hem' : undefined);
  return Object.fromEntries(Object.entries({ neck, sleeve, sleeveLength, hem, cuff }).filter(([, value]) => value)) as ImportedConstructionTypes;
}

/** The types in use: what the person chose, else the reading's guess. */
export function importedConstructionTypes(garment: ImportedGarment): ImportedConstructionTypes {
  return { ...detectConstructionTypes(garment), ...(garment.constructionTypes ?? {}) };
}
