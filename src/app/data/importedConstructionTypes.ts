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

/** What each option looks like on the garment, in a few words. Options not listed are self-explanatory. */
export const CONSTRUCTION_TYPE_HINTS: Record<string, string> = {
  'Crew neck': 'A round, close-fitting neckline with a ribbed band.',
  'Mock neck': 'A short, folded collar that stands up around the neck.',
  'Funnel neck': 'A taller neck that rises from the body without a separate collar.',
  'Stand collar': 'A collar that stands straight up without folding over.',
  'Henley placket': 'A round neck with a short buttoned opening at the front.',
  'Set-in': 'The sleeve joins at the edge of the shoulder.',
  Raglan: 'A diagonal seam runs from the neckline to the underarm.',
  'Drop shoulder': 'A lower shoulder seam for a more relaxed look.',
  Dolman: 'A wide sleeve cut in one with the body, deep at the armhole.',
  'Ribbed band': 'A stretchy knitted band that hugs the body.',
  Elasticated: 'Elastic inside the edge pulls it in.',
  Drawcord: 'A cord through a channel lets you tighten the edge.',
  Gathered: 'Fabric is bunched into the edge for volume.',
  'Split side': 'Short openings at the side seams.',
  'Raw edge': 'Cut and left unfinished, for a worn look.',
  'Tab adjusted': 'A strap with a snap or hook to tighten the cuff.',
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
  const hem = first(notes, [[/(drawcord|drawstring)\w*( at| in| through)?( the)? (hem|waist)|(hem|waist)\w*( with)?( an?)?( \w+)? (drawcord|drawstring)/, 'Drawcord'], [/rib(bed)? (hem|waistband|band)|hem band|banded hem/, 'Ribbed band'],
    [/elastic(ated)? hem|elastic waist/, 'Elasticated'], [/hem gathers|gathered hem|gathers at/, 'Gathered'], [/curved hem|shirttail/, 'Curved'],
    [/side split|split hem|side vent/, 'Split side'], [/raw (hem|edge)/, 'Raw edge'], [/straight hem|hemmed/, 'Straight']])
    ?? (/\brib\w* (hem|waist)|\b(hem|waist)\w* rib/.test(names) ? 'Ribbed band' : roles.has('hem') ? 'Straight' : undefined);
  const cuff = sleeveless ? 'None' : first(notes, [[/tab[- ]adjust/, 'Tab adjusted'], [/rib(bed)? cuff/, 'Ribbed'], [/elastic(ated)? cuff/, 'Elasticated'],
    [/button(ed)? cuff|barrel cuff/, 'Button'], [/raw (cuff|edge)/, 'Raw edge']])
    ?? (roles.has('cuff') ? 'Ribbed' : sleeveLength === 'Short' ? 'Plain hem' : undefined);
  return Object.fromEntries(Object.entries({ neck, sleeve, sleeveLength, hem, cuff }).filter(([, value]) => value)) as ImportedConstructionTypes;
}

/** The types in use: what the person chose, else the reading's guess. */
export function importedConstructionTypes(garment: ImportedGarment): ImportedConstructionTypes {
  return { ...detectConstructionTypes(garment), ...(garment.constructionTypes ?? {}) };
}
