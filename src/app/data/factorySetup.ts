import { createFreshFactoryWorkspace } from './manufacturerPortalMock';
import { createGarmentDetail, garmentReviewError, isGarmentConfirmed } from './manufacturerGarmentDefaults';
import { normalizeCapabilityName, isValidMethodMoq } from './manufacturerMethodConstraints';
import { pricingValidationError } from './manufacturerPricingModel';
import type { CapabilitySource, CompleteManufacturerProfile, GarmentCategory, GarmentDetail } from './manufacturerOnboardingTypes';

/** Factory setup, version 3: three levels, every answer saved on the factory profile. */
export type StepId = 'factory' | 'make' | 'decoration' | 'capacity' | 'shipping' | 'how' | 'labels' | 'lines' | 'calendar' | 'quality' | 'proof' | 'work' | 'team';
export type ScreenId = StepId | 'start' | 'import' | 'garments';
export const SETUP_GROUPS = [
  { id: 'ready', steps: ['factory', 'make', 'decoration', 'capacity', 'shipping'] },
  { id: 'full', steps: ['how', 'labels', 'lines', 'calendar', 'quality'] },
  { id: 'verified', steps: ['proof', 'work'] },
  { id: 'team', steps: ['team'] },
] as const satisfies readonly { id: string; steps: readonly StepId[] }[];
export const STEP_ORDER: StepId[] = SETUP_GROUPS.flatMap(group => [...group.steps]);
const SCREENS: ScreenId[] = ['start', 'import', 'garments', ...STEP_ORDER];

export type Answer = CapabilitySource | 'no' | 'ask';
export type YesNoAsk = 'yes' | 'no' | 'ask';
export type SetupDocument = { path: string; name: string; kind: string; at?: string };
export type ImportItem = { id: string; target: string; value: string; options?: string[]; source: string; state: 'clear' | 'look' | 'conflict'; quote?: string };
export type FactorySetup = {
  version: 3;
  start?: 'upload' | 'template' | 'ceriga' | 'self';
  done: StepId[];
  values: Record<string, string>;
  answers: Record<string, YesNoAsk>;
  lists: Record<string, string[]>;
  regions: Record<string, { days?: number; duties?: string }>;
  documents: SetupDocument[];
  imports?: { files: string[]; items: ImportItem[] };
};
const record = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
export function factorySetup(profile: Partial<CompleteManufacturerProfile>): FactorySetup {
  const saved = record(profile.factorySetup);
  return {
    version: 3, ...(saved.start ? { start: saved.start } : {}),
    done: [...new Set((Array.isArray(saved.done) ? saved.done : []).filter((id: unknown) => STEP_ORDER.includes(id as StepId)))] as StepId[],
    values: record(saved.values), answers: record(saved.answers), lists: record(saved.lists), regions: record(saved.regions),
    documents: Array.isArray(saved.documents) ? saved.documents.filter((f: any) => f && typeof f.path === 'string' && typeof f.name === 'string') : [],
    ...(saved.imports && Array.isArray(saved.imports.items) ? { imports: { files: Array.isArray(saved.imports.files) ? saved.imports.files : [], items: saved.imports.items } } : {}),
  };
}

// ---------------------------------------------------------------- Garments
type CatalogueGarment = { name: string; group: string; builder?: boolean; parent?: string; preset: string; styles: string[]; materials?: string[]; gsm?: [number, number] };
const g = (group: string, name: string, preset: string, styles: string[], extra: Partial<CatalogueGarment> = {}): CatalogueGarment => ({ group, name, preset, styles, ...extra });
const jacket = { parent: 'Jackets' };
/** Names are what an order is compared with; `parent` also answers the wider builder category. */
export const GARMENT_CATALOGUE: CatalogueGarment[] = [
  g('Tops', 'T-shirts', 'T-shirts', ['Crewneck', 'V-neck', 'Short sleeve', 'Long sleeve', 'Drop shoulder'], { builder: true }),
  g('Tops', 'Long sleeves', 'T-shirts', ['Crewneck', 'Long sleeve'], { gsm: [160, 280] }),
  g('Tops', 'Hoodies', 'Hoodies', ['Pullover', 'Full zip', 'Long sleeve'], { builder: true }),
  g('Tops', 'Zip-up hoodies', 'Zip-up hoodies', ['Full-zip front', 'Long sleeve']),
  g('Tops', 'Sweatshirts', 'Sweatshirts', ['Crewneck', 'Long sleeve', 'Drop shoulder', 'Raglan sleeve'], { builder: true }),
  g('Tops', 'Polo shirts', 'Polo shirts', ['Classic piqué', 'Short sleeve', 'Button collar']),
  g('Tops', 'Shirts', 'Shirts', ['Oxford button-down', 'Short sleeve', 'Long sleeve']),
  g('Tops', 'Overshirts', 'Shirts', ['Button front', 'Long sleeve'], { materials: ['Canvas / Twill', 'Cotton (100%)', 'Corduroy'], gsm: [200, 380] }),
  g('Tops', 'Tank tops', 'T-shirts', ['Crewneck', 'Sleeveless'], { builder: true, gsm: [140, 240] }),
  g('Bottoms', 'Joggers', 'Joggers', ['Tapered', 'Cuffed ankle', 'Open hem'], { builder: true, parent: 'Trousers' }),
  g('Bottoms', 'Shorts', 'Shorts', ['Sweatshorts', 'Chino shorts', 'Cargo shorts'], { builder: true }),
  g('Bottoms', 'Trousers', 'Trousers', ['Chino', 'Straight leg', 'Wide leg']),
  g('Bottoms', 'Cargo pants', 'Trousers', ['Cargo', 'Straight leg'], { parent: 'Trousers' }),
  g('Bottoms', 'Jeans', 'Jeans', ['Straight leg', 'Wide leg']),
  g('Bottoms', 'Skirts', 'Skirts', ['A-line skirt', 'Mini skirt', 'Midi skirt'], { builder: true }),
  g('Bottoms', 'Leggings', 'Activewear', ['Leggings']),
  g('Outerwear', 'Bombers', 'Jackets', ['Bomber', 'Long sleeve'], { builder: true, ...jacket }),
  g('Outerwear', 'Coach jackets', 'Jackets', ['Coach jacket', 'Long sleeve'], jacket),
  g('Outerwear', 'Varsity jackets', 'Jackets', ['Varsity jacket', 'Long sleeve'], { ...jacket, materials: ['Wool / Melton', 'Brushed Fleece', 'Leather / faux leather'], gsm: [300, 700] }),
  g('Outerwear', 'Workwear jackets', 'Jackets', ['Workwear jacket', 'Long sleeve'], { ...jacket, materials: ['Canvas / Twill', 'Denim'], gsm: [280, 450] }),
  g('Outerwear', 'Puffers', 'Outerwear', ['Puffer jacket', 'Long sleeve'], { ...jacket, materials: ['Nylon', 'Polyester'], gsm: [40, 120] }),
  g('Outerwear', 'Parkas', 'Outerwear', ['Parka', 'Long sleeve'], jacket),
  g('Outerwear', 'Windbreakers', 'Outerwear', ['Windbreaker shell', 'Long sleeve'], { ...jacket, materials: ['Nylon', 'Polyester'], gsm: [60, 160] }),
  g('Outerwear', 'Fleece jackets', 'Outerwear', ['Fleece jacket', 'Long sleeve'], { ...jacket, materials: ['Polyester Fleece', 'Sherpa'], gsm: [200, 400] }),
  g('Outerwear', 'Coats', 'Outerwear', ['Trench coat', 'Long sleeve'], { ...jacket, materials: ['Wool / Melton', 'Cotton / Poly blends'], gsm: [250, 700] }),
  g('Outerwear', 'Gilets', 'Outerwear', ['Sleeveless'], jacket),
  g('Outerwear', 'Rain jackets', 'Outerwear', ['Long sleeve'], { ...jacket, materials: ['Waterproof / coated', 'Nylon', 'Polyester'], gsm: [80, 250] }),
  g('Knitwear', 'Jumpers', 'Other', ['Crewneck', 'Long sleeve'], { materials: ['Knitted yarn (flat-knit)', 'Cotton (100%)', 'Wool / Melton'] }),
  g('Knitwear', 'Cardigans', 'Other', ['Button front', 'Long sleeve'], { materials: ['Knitted yarn (flat-knit)', 'Wool / Melton'] }),
  g('Knitwear', 'Knit polos', 'Other', ['Button collar', 'Short sleeve'], { materials: ['Knitted yarn (flat-knit)', 'Cotton (100%)'] }),
  g('Knitwear', 'Beanies', 'Other', ['Beanie'], { materials: ['Acrylic knit', 'Wool / Melton'] }),
  g('Sets & dresses', 'Tracksuits', 'Tracksuits', ['Matching 2-piece', 'Zip jacket + pant']),
  g('Sets & dresses', 'Co-ord sets', 'Tracksuits', ['Matching 2-piece']),
  g('Sets & dresses', 'Dresses', 'Dresses', ['T-shirt dress', 'A-line', 'Midi dress'], { builder: true }),
  g('Sets & dresses', 'Jumpsuits', 'Dresses', ['Full zip'], { materials: ['Canvas / Twill', 'Cotton (100%)'], gsm: [180, 320] }),
  g('Sport, swim & lounge', 'Sports bras', 'Activewear', ['Sports bras']),
  g('Sport, swim & lounge', 'Swim shorts', 'Shorts', ['Nylon swim shorts'], { materials: ['Nylon', 'Polyester'], gsm: [90, 160] }),
  g('Sport, swim & lounge', 'Base layers', 'Activewear', ['Compression tops']),
  g('Sport, swim & lounge', 'Loungewear', 'Sweatshirts', ['Crewneck', 'Long sleeve']),
  g('Sport, swim & lounge', 'Underwear', 'Activewear', [], { materials: ['Cotton (100%)', 'Modal / Bamboo', 'Spandex / Elastane'], gsm: [140, 220] }),
  g('Headwear & accessories', 'Caps', 'Headwear', ['Dad hat / 6-panel', 'Snapback', 'Trucker cap'], { parent: 'Headwear' }),
  g('Headwear & accessories', 'Bucket hats', 'Headwear', ['Bucket hat'], { parent: 'Headwear' }),
  g('Headwear & accessories', 'Tote bags', 'Accessories', ['Tote bags']),
  g('Headwear & accessories', 'Backpacks', 'Accessories', [], { materials: ['Canvas / Twill', 'Nylon', 'Polyester'] }),
  g('Headwear & accessories', 'Socks', 'Accessories', ['Socks'], { materials: ['Ribbed knit', 'Cotton (100%)'] }),
  g('Headwear & accessories', 'Scarves', 'Accessories', ['Scarves'], { materials: ['Acrylic knit', 'Wool / Melton'] }),
  g('Other garments', 'Kidswear', 'T-shirts', ['Crewneck', 'Short sleeve', 'Long sleeve']),
  g('Other garments', 'Uniforms', 'Uniforms', ['Workwear sets', 'Uniform shirts']),
];
export const GARMENT_GROUPS = [...new Set(GARMENT_CATALOGUE.map(item => item.group))];
const PARENTS = new Set(GARMENT_CATALOGUE.map(item => item.parent).filter(Boolean) as string[]);
export const garmentInfo = (name: string) => GARMENT_CATALOGUE.find(item => item.name === name);
export const GARMENT_FITS = ['Slim', 'Regular', 'Relaxed', 'Oversized', 'Boxy', 'Cropped'];
export const GARMENT_SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
export const GARMENT_LININGS = ['No lining', 'Mesh lining', 'Taffeta lining', 'Quilted lining', 'Sherpa lining'];
export const GARMENT_CLOSURES = ['Zip', 'Two-way zip', 'Buttons', 'Snaps', 'Drawcord', 'Hook-and-loop'];
export const GARMENT_PADDING = ['No padding', 'Synthetic padding', 'Down padding'];
export const FABRIC_FAMILIES = ['Jersey & knits', 'Fleece & terry', 'Wovens', 'Nylon & technical', 'Waterproof / coated', 'Denim', 'Corduroy', 'Knitted yarn (flat-knit)', 'Leather / faux leather', 'Down & padding', 'Stretch / spandex', 'Recycled & organic'];

/** Starting answers for one garment. They only count after the factory confirms them. */
export function garmentPreset(name: string): GarmentDetail {
  const info = garmentInfo(name), base = createGarmentDetail((info?.preset ?? name) as GarmentCategory);
  return {
    ...base, category: name as GarmentCategory, confirmed: false, styles: [...(info?.styles ?? [])], materials: [...(info?.materials ?? base.materials)],
    ...(info?.gsm ? { minGsm: info.gsm[0], maxGsm: info.gsm[1] } : {}), fits: ['Regular'], sizes: ['S', 'M', 'L', 'XL'],
  };
}
export const isOuterGarment = (name: string) => garmentInfo(name)?.group === 'Outerwear';
export const chosenGarments = (profile: CompleteManufacturerProfile): string[] => profile.garments.filter(name => !profile.garmentDetails?.[name]?.derived);

/** Saves the chosen garments plus the wider categories they belong to, so builder orders ("jacket") are matched too. */
export function garmentsPatch(profile: CompleteManufacturerProfile, names: string[], changes: Record<string, GarmentDetail> = {}): Partial<CompleteManufacturerProfile> {
  const chosen = [...new Set(names)];
  const details: Record<string, GarmentDetail> = Object.fromEntries(Object.entries({ ...profile.garmentDetails, ...changes }).filter(([, detail]) => !detail?.derived));
  for (const name of chosen) if (!details[name]) details[name] = garmentPreset(name);
  const parents: string[] = [];
  for (const parent of PARENTS) {
    const children = chosen.filter(name => garmentInfo(name)?.parent === parent);
    if (!children.length || chosen.includes(parent)) continue;
    const from = children.map(name => details[name]), all = (key: 'materials' | 'styles' | 'constructionDetails' | 'customMaterials' | 'customStyles') => [...new Set(from.flatMap(detail => detail[key] ?? []))];
    const mins = from.map(detail => detail.minGsm).filter((n): n is number => !!n), maxes = from.map(detail => detail.maxGsm).filter((n): n is number => !!n);
    details[parent] = {
      category: parent as GarmentCategory, derived: true, confirmed: from.every(detail => isGarmentConfirmed(detail)), styles: all('styles'), materials: all('materials'),
      constructionDetails: all('constructionDetails'), customMaterials: all('customMaterials'), customStyles: all('customStyles'),
      ...(mins.length === from.length ? { minGsm: Math.min(...mins) } : {}), ...(maxes.length === from.length ? { maxGsm: Math.max(...maxes) } : {}),
    };
    parents.push(parent);
  }
  const overrides = Object.fromEntries(Object.entries(profile.garmentMoqOverrides ?? {}).filter(([name]) => chosen.includes(name)));
  return {
    garments: [...chosen, ...parents] as GarmentCategory[], garmentDetails: details, garmentMoqOverrides: overrides,
    confirmedGarmentMoqOverrides: (profile.confirmedGarmentMoqOverrides ?? []).filter(name => name in overrides),
  };
}
export function garmentMoqPatch(profile: CompleteManufacturerProfile, name: string, moq?: number): Partial<CompleteManufacturerProfile> {
  const { [name]: _, ...rest } = profile.garmentMoqOverrides ?? {}, others = (profile.confirmedGarmentMoqOverrides ?? []).filter(item => item !== name);
  return isValidMethodMoq(moq ?? 0) ? { garmentMoqOverrides: { ...rest, [name]: moq! }, confirmedGarmentMoqOverrides: [...others, name] } : { garmentMoqOverrides: rest, confirmedGarmentMoqOverrides: others };
}

// ---------------------------------------------------------------- In-house / outsourced / no / ask
export type CapabilityGroup = { title: string; items: string[]; open?: boolean };
export const DECORATION_GROUPS: CapabilityGroup[] = [
  { title: 'Screen printing', open: true, items: ['Screen printing', 'Water-based printing', 'Plastisol printing', 'Puff printing', 'High-density printing', 'Metallic printing', 'Fluorescent printing', 'Discharge printing', 'Reflective printing', 'Foil printing', 'Silicone printing'] },
  { title: 'Embroidery', open: true, items: ['Standard / flat embroidery', '3D puff embroidery', 'Chenille embroidery', 'Appliqué embroidery', 'Chain stitch embroidery', 'Patch embroidery'] },
  { title: 'DTG, DTF & sublimation', items: ['DTG (Direct to Garment)', 'DTF (Direct to Film)', 'Sublimation', 'Heat transfer', 'Vinyl printing', 'All-over printing'] },
  { title: 'Washes & dyeing', items: ['Garment dyeing', 'Pigment dyeing', 'Overdyeing', 'Enzyme wash', 'Stone wash', 'Acid wash', 'Vintage wash', 'Heavy vintage wash', 'Tie-dye', 'Bleaching', 'Fading / sun fading', 'Preshrinking'] },
  { title: 'Distressing', items: ['Fabric distressing', 'Ripped / distressed garments', 'Frayed edges', 'Abrasion effects', 'Laser distressing'] },
];
export const HOW_GROUPS: CapabilityGroup[] = [
  { title: 'Cutting & stitching', open: true, items: ['Cut and sew', 'Single needle stitching', 'Double needle stitching', 'Overlock stitching', 'Coverstitch', 'Flatlock stitching', 'Chain stitch sewing', 'Blind hemming', 'Binding'] },
  { title: 'Necklines, sleeves & hems', open: true, items: ['Crewneck', 'V-neck', 'Mock neck', 'Hooded neck', 'Set-in sleeves', 'Raglan sleeve', 'Drop shoulder', 'Rib bands', 'Elasticated hems', 'Adjustable hems', 'Custom necklines', 'Custom sleeves'] },
  { title: 'Closures & pockets', items: ['Zip installation', 'Button attachment', 'Snap buttons', 'Kangaroo pocket', 'Welt pockets', 'Cargo pockets', 'Hidden & zip pockets'] },
  { title: 'Advanced construction', items: ['Linings', 'Padding & quilting', 'Seam sealing', 'Bonded seams', 'Laser cutting', 'Decorative topstitching', 'Custom panelling', 'Material mixing'] },
  { title: 'Fabric & samples', items: ['Fabric sourcing', 'Colour matching', 'Custom fabric blends', 'Sample development'] },
];
export const LABEL_GROUPS: CapabilityGroup[] = [
  { title: 'Labels', open: true, items: ['Woven labels', 'Printed neck labels', 'Care labels', 'Size labels', 'Hem labels', 'Printed fabric labels', 'Heat transfer labels', 'Silicone labels', 'Leather patches'] },
  { title: 'Tags & finishing', open: true, items: ['Hangtags', 'Barcode & SKU stickers', 'Steaming & folding'] },
  { title: 'Packaging', items: ['Custom polybags', 'Recycled packaging', 'Compostable packaging', 'Tissue & stickers', 'Custom mailers', 'Custom boxes'] },
];
const same = (left: string, right: string) => normalizeCapabilityName(left) === normalizeCapabilityName(right);
const without = <T,>(map: Record<string, T> | undefined, name: string) => Object.fromEntries(Object.entries(map ?? {}).filter(([key]) => !same(key, name))) as Record<string, T>;
type Answers = Pick<CompleteManufacturerProfile, 'capabilitiesMap' | 'capabilityAnswers'>;
export function capabilityAnswer(profile: Answers, name: string): Answer | undefined {
  const source = Object.entries(profile.capabilitiesMap ?? {}).find(([key]) => same(key, name))?.[1];
  return source ?? Object.entries(profile.capabilityAnswers ?? {}).find(([key]) => same(key, name))?.[1];
}
export function answersPatch(profile: Answers, names: string[], answer: Answer | undefined): Pick<CompleteManufacturerProfile, 'capabilitiesMap' | 'capabilityAnswers'> {
  let capabilitiesMap = profile.capabilitiesMap ?? {}, capabilityAnswers = profile.capabilityAnswers ?? {};
  for (const name of names) {
    capabilitiesMap = without(capabilitiesMap, name); capabilityAnswers = without(capabilityAnswers, name);
    if (answer === 'in_house' || answer === 'outsourced') capabilitiesMap = { ...capabilitiesMap, [name]: answer };
    else if (answer) capabilityAnswers = { ...capabilityAnswers, [name]: answer };
  }
  return { capabilitiesMap, capabilityAnswers };
}
export function methodMoq(profile: CompleteManufacturerProfile, name: string): number | undefined {
  return (profile.customMethodMoqs ?? []).find(item => same(item.method, name))?.moq;
}
export function methodMoqPatch(profile: CompleteManufacturerProfile, name: string, moq?: number): Partial<CompleteManufacturerProfile> {
  const rest = (profile.customMethodMoqs ?? []).filter(item => !same(item.method, name));
  return { customMethodMoqs: isValidMethodMoq(moq ?? 0) ? [...rest, { method: name, moq: moq! }] : rest };
}

// ---------------------------------------------------------------- Other choices
export const FACTORY_KINDS = [
  ['Cut-and-sew factory', 'Cut-and-sew factory'], ['Private-label manufacturer', 'Private label'], ['Specialist printing/embroidery facility', 'Print & embroidery specialist'],
  ['Knitting factory', 'Knitting factory'], ['Denim & washing factory', 'Denim & washing'], ['Sourcing agent', 'Sourcing agent'],
  ['Clothing production studio', 'Sample room / studio'], ['Print-on-demand manufacturer', 'Print on demand'], ['Direct garment manufacturer', 'Direct garment manufacturer'],
] as const;
export const DESIGN_QUESTIONS = [
  { key: 'fullTechPack', label: 'Full tech pack' }, { key: 'sketchAndPhoto', label: 'Sketch and a reference photo' },
  { key: 'patternMaking', label: 'Pattern making', capability: 'Pattern making' }, { key: 'grading', label: 'Grading to all sizes', capability: 'Pattern grading' },
  { key: 'designDevelopment', label: 'Full design development' },
] as const;
export const SHIP_REGIONS = [
  { id: 'UK', label: 'United Kingdom' }, { id: 'EU', label: 'European Union' }, { id: 'US', label: 'United States' }, { id: 'Canada', label: 'Canada' },
  { id: 'Australia & Oceania', label: 'Australia & New Zealand' }, { id: 'Middle East', label: 'Middle East' }, { id: 'Worldwide', label: 'Rest of the world' },
] as const;
export const SHIP_METHODS = [
  ['Courier shipping', 'Courier'], ['Air freight', 'Air freight'], ['Sea freight', 'Sea freight'], ['Road freight', 'Road freight'], ['Brand collects', 'The brand collects'],
] as const;
export const PAPERWORK = ['Commercial invoice', 'Packing list', 'Certificate of origin', 'EUR.1 certificate', 'Carton labels with SKUs', 'Dangerous goods documents'];
export const QC_WHEN = [['qcFabric', 'Fabric and trims on arrival'], ['qcInline', 'During sewing'], ['qcFinal', 'Final check before packing'], ['qcMeasure', 'Measure every size'], ['qcWash', 'Wash and shrinkage test']] as const;
export const QC_PROOF = [['proofPhotos', 'Photos of every style'], ['proofMeasurements', 'Measurement sheet'], ['proofReport', 'Inspection report'], ['proofVideo', 'Short video'], ['proofCartons', 'Photos of the packed cartons']] as const;
export const BRAND_SUPPLIES = [['brandLabels', 'Use labels the brand sends'], ['brandPackaging', 'Use packaging the brand sends'], ['sourceTrims', 'Source trims for the brand']] as const;
export const PRICE_INCLUDES = ['Fabric', 'Trims', 'Cut & sew', 'Labels', 'Packing'];
export const DOCUMENT_KINDS = [['registration', 'Company registration'], ['tax', 'Tax or VAT certificate'], ['address', 'Proof of address']] as const;
export const PHOTO_KINDS = [['photo_cutting', 'Cutting room'], ['photo_sewing', 'Sewing floor'], ['photo_qc', 'Quality control'], ['photo_packing', 'Packing and storage']] as const;
export const CONDITIONS = [['subcontracts', 'Do you subcontract sewing?'], ['socialAudit', 'Have you had a social audit in the last two years?']] as const;
export const CERTIFICATE_NAMES = ['BSCI', 'SMETA', 'WRAP', 'GRS', 'GOTS', 'OEKO-TEX', 'ISO 9001'];
export const CONTACT_EVENTS = [['newOrder', 'A new order is assigned'], ['quoteDue', 'A quote is due soon'], ['canYouDo', '“Can you do this?” questions'], ['qcPhotos', 'Quality photos are requested'], ['payment', 'A payment is sent']] as const;
export const LANGUAGES = ['English', '中文', 'Türkçe', 'Português', 'Español', 'Français', 'Italiano'];

/** Every fixed option shown on the setup screens. The translation test reads this list. */
export const SETUP_OPTIONS = [...new Set<string>([
  ...GARMENT_CATALOGUE.flatMap(item => [item.name, item.group, ...item.styles, ...(item.materials ?? [])]), ...GARMENT_FITS, ...GARMENT_LININGS, ...GARMENT_CLOSURES, ...GARMENT_PADDING, ...FABRIC_FAMILIES,
  ...[...DECORATION_GROUPS, ...HOW_GROUPS, ...LABEL_GROUPS].flatMap(group => [group.title, ...group.items]), ...FACTORY_KINDS.map(([, label]) => label), ...DESIGN_QUESTIONS.map(item => item.label),
  ...SHIP_REGIONS.map(item => item.label), ...SHIP_METHODS.map(([, label]) => label), ...PAPERWORK, ...[...QC_WHEN, ...QC_PROOF, ...BRAND_SUPPLIES, ...DOCUMENT_KINDS, ...PHOTO_KINDS, ...CONDITIONS, ...CONTACT_EVENTS].map(([, label]) => label), ...PRICE_INCLUDES,
])];

// ---------------------------------------------------------------- What is done
const positive = (value: unknown, max = 1e9) => Number.isInteger(value) && (value as number) > 0 && (value as number) <= max;
const decorationAnswered = (profile: Answers) => DECORATION_GROUPS.some(group => group.items.some(name => capabilityAnswer(profile, name))) || Object.keys(profile.capabilitiesMap ?? {}).length > 0;
export type StepFacts = { calendarSet?: boolean; documents?: string; portfolio?: number };
/** Field -> translation key. Level 1 rules match what the database checks before real orders start. */
export function stepErrors(step: StepId, profile: CompleteManufacturerProfile, facts: StepFacts = {}): Record<string, string> {
  const errors: Record<string, string> = {}, setup = factorySetup(profile), need = (field: string, ok: unknown, key = 'errRequired') => { if (!ok) errors[field] = key; };
  if (step === 'factory') {
    for (const field of ['factoryName', 'country', 'city', 'contactName', 'contactPhone'] as const) need(field, profile[field]?.trim());
    need('contactEmail', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail?.trim() ?? ''), 'errEmail');
    need('manufacturerTypes', profile.manufacturerTypes?.length, 'errKind');
  } else if (step === 'make') {
    const chosen = chosenGarments(profile);
    need('garments', chosen.length, 'errGarment');
    for (const name of chosen) if (!isGarmentConfirmed(profile.garmentDetails?.[name])) errors['garment:' + name] = garmentReviewError(profile.garmentDetails?.[name]) ? 'errGarmentDetails' : 'errConfirm';
  } else if (step === 'decoration') need('decoration', decorationAnswered(profile), 'errDecoration');
  else if (step === 'capacity') {
    need('generalMoq', positive(profile.generalMoq), 'errNumber'); need('monthlyCapacity', positive(profile.monthlyCapacity), 'errNumber');
    if (profile.maxSingleOrderQuantity !== undefined) need('maxSingleOrderQuantity', positive(profile.maxSingleOrderQuantity), 'errNumber');
    if ((profile.currentAvailableMonthlyCapacity ?? 0) > profile.monthlyCapacity) errors.monthlyCapacity = 'errAvailable';
    for (const kind of ['sample', 'bulk'] as const) {
      const min = profile[`${kind}LeadTimeMinDays`], max = profile[`${kind}LeadTimeMaxDays`];
      need(kind + 'Lead', positive(min, 3650) && positive(max, 3650) && min <= max, 'errLead');
    }
    if (pricingValidationError(profile.pricing ?? {} as never)) errors.pricing = 'errPricing';
  } else if (step === 'shipping') { need('destinations', profile.shippingDestinations?.length, 'errRegion'); need('methods', profile.shippingMethods?.length, 'errMethod'); }
  else if (step === 'how') need('how', HOW_GROUPS.some(group => group.items.some(name => capabilityAnswer(profile, name))), 'errAnswerOne');
  else if (step === 'labels') need('labels', LABEL_GROUPS.some(group => group.items.some(name => capabilityAnswer(profile, name))), 'errAnswerOne');
  else if (step === 'calendar') need('calendar', facts.calendarSet, 'errCalendar');
  else if (step === 'quality') need('qcWho', setup.values.qcWho, 'errQuality');
  else if (step === 'proof') need('proof', facts.documents === 'verified' || facts.documents === 'pending_review', 'errProof');
  else if (step === 'work') need('work', facts.portfolio, 'errWork');
  return errors;
}
/** A finished factory from before this redesign keeps its ticks without having to save every step again. */
export function stepDone(step: StepId, profile: CompleteManufacturerProfile, facts: StepFacts = {}): boolean {
  const automatic = step === 'proof' || step === 'work' || (profile.onboardingComplete && SETUP_GROUPS[0].steps.includes(step as never));
  return (automatic || factorySetup(profile).done.includes(step)) && Object.keys(stepErrors(step, profile, facts)).length === 0;
}
export const levelReady = (profile: CompleteManufacturerProfile, facts: StepFacts = {}) => SETUP_GROUPS[0].steps.every(step => stepDone(step, profile, facts));
export const nextStep = (profile: CompleteManufacturerProfile, facts: StepFacts = {}) => STEP_ORDER.find(step => !stepDone(step, profile, facts));
export const needsCheck = (step: StepId, profile: CompleteManufacturerProfile) => !!factorySetup(profile).imports?.items.some(item => importStep(item.target) === step);

/** Old links: ?section=0–11 and ?step=0–6 still open the matching screen. */
export function screenFromParams(params: URLSearchParams): ScreenId | undefined {
  const step = params.get('step') ?? '', section = params.get('section');
  if (SCREENS.includes(step as ScreenId)) return step as ScreenId;
  if (section !== null && /^\d+$/.test(section)) return (['factory', 'make', 'make', 'make', 'decoration', 'decoration', 'labels', 'capacity', 'calendar', 'shipping', 'team', 'start'] as ScreenId[])[Number(section)];
  if (/^\d+$/.test(step)) return (['factory', 'make', 'decoration', 'capacity', 'calendar', 'shipping', 'start'] as ScreenId[])[Number(step)];
  return undefined;
}
/** The seven older milestone numbers, kept for the superadmin checklist. */
export function legacyMilestones(profile: CompleteManufacturerProfile, facts: StepFacts = {}): number[] {
  const done = (step: StepId) => stepDone(step, profile, facts);
  return [done('factory') && 0, done('make') && 1, done('decoration') && 2, done('capacity') && 3, done('capacity') && 4, done('shipping') && 5, profile.onboardingComplete && 6].filter((n): n is number => typeof n === 'number');
}

/**
 * A new account's draft is filled with sample values (a name made from the email, two garments, usual numbers).
 * Those must not look like the factory's own answers, so only what the database already holds is kept.
 */
export function blankStart(profile: CompleteManufacturerProfile, saved: Partial<CompleteManufacturerProfile> = {}): CompleteManufacturerProfile {
  const started = profile.factorySetup || profile.onboardingSetup || profile.onboardingComplete || profile.onboardingStep || profile.completedSteps?.length
    || Object.keys(profile.capabilitiesMap ?? {}).length || Object.values(profile.garmentDetails ?? {}).some(detail => detail?.confirmed);
  if (started) return profile;
  const sample = createFreshFactoryWorkspace(), keep = <K extends keyof CompleteManufacturerProfile>(key: K, blank: CompleteManufacturerProfile[K]) => {
    const value = saved[key]; return (Array.isArray(value) ? value.length : value) ? value as CompleteManufacturerProfile[K] : blank;
  };
  const garments = keep('garments', []);
  return {
    ...profile,
    factoryName: keep('factoryName', profile.factoryName === sample.factoryName ? '' : profile.factoryName),
    contactName: keep('contactName', profile.contactName === sample.contactEmail.split('@')[0].replace(/^./, first => first.toUpperCase()) ? '' : profile.contactName),
    country: keep('country', profile.city ? profile.country : ''),
    garments, garmentDetails: garments.length ? profile.garmentDetails : {},
    generalMoq: keep('generalMoq', 0), monthlyCapacity: keep('monthlyCapacity', 0),
    sampleLeadTimeMinDays: keep('sampleLeadTimeMinDays', 0), sampleLeadTimeMaxDays: keep('sampleLeadTimeMaxDays', 0), bulkLeadTimeMinDays: keep('bulkLeadTimeMinDays', 0), bulkLeadTimeMaxDays: keep('bulkLeadTimeMaxDays', 0),
    shippingDestinations: keep('shippingDestinations', []), shippingMethods: keep('shippingMethods', []),
  };
}

// ---------------------------------------------------------------- Two people saving at once
const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const equal = (left: unknown, right: unknown): boolean => {
  if (plain(left) && plain(right)) return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(key => equal(left[key], right[key]));
  return JSON.stringify(left) === JSON.stringify(right);
};
const listOf = (value: unknown): value is unknown[] => Array.isArray(value) && value.every(item => typeof item === 'string' || plain(item));
/** Keeps what I changed since `base`, and takes everything else from the saved copy. */
function mergeLists(before: unknown[], mine: unknown[], theirs: unknown[]): unknown[] {
  const has = (list: unknown[], item: unknown) => list.some(other => equal(other, item));
  return [...mine.filter(item => has(theirs, item) || !has(before, item)), ...theirs.filter(item => !has(mine, item) && !has(before, item))];
}
export function mergeEdits<T extends object>(base: T, mine: T, saved: Partial<T>, top = true): T {
  const result: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(mine), ...Object.keys(saved)])) {
    const before = (base as any)[key], my = (mine as any)[key], their = (saved as any)[key];
    // The server leaves out a few top-level fields on purpose; deeper down, a missing key was removed by someone else.
    const value = equal(my, before) ? (key in saved ? their : top ? my : undefined)
      : plain(my) && plain(their) ? mergeEdits(plain(before) ? before : {}, my, their, false)
      : listOf(my) && listOf(their) && listOf(before ?? []) ? mergeLists((before ?? []) as unknown[], my, their) : my;
    if (value !== undefined) result[key] = value;
  }
  return result as T;
}

// ---------------------------------------------------------------- Suggested answers (files and templates)
const importStep = (target: string): StepId => {
  const [kind, name] = target.split(/:(.*)/s);
  if (kind === 'garment') return 'make'; if (kind === 'region') return 'shipping'; if (kind === 'cert') return 'proof'; if (kind === 'type') return 'factory';
  if (kind === 'cap') return LABEL_GROUPS.some(group => group.items.includes(name)) ? 'labels' : HOW_GROUPS.some(group => group.items.includes(name)) ? 'how' : 'decoration';
  return ['generalMoq', 'monthlyCapacity', 'maxSingleOrderQuantity', 'sampleLead', 'bulkLead'].includes(name) ? 'capacity' : 'factory';
};
const whole = (value: string) => Number(value.replace(/[^\d]/g, ''));
/** One confirmed suggestion becomes a normal answer. Returns null if the value cannot be used. */
export function applySuggestion(profile: CompleteManufacturerProfile, target: string, value: string): Partial<CompleteManufacturerProfile> | null {
  const [kind, name] = target.split(/:(.*)/s), setup = factorySetup(profile), clean = value.trim();
  if (!clean) return null;
  if (kind === 'garment') return garmentsPatch(profile, [...chosenGarments(profile), name]);
  if (kind === 'type') return { manufacturerTypes: [...new Set([...profile.manufacturerTypes, name])] as never };
  if (kind === 'region') return { shippingDestinations: [...new Set([...profile.shippingDestinations, name])] };
  if (kind === 'cap') return ['in_house', 'outsourced', 'no', 'ask'].includes(clean) ? answersPatch(profile, [name], clean as Answer) : null;
  if (kind === 'cert') return { factorySetup: { ...setup, lists: { ...setup.lists, mentionedCertificates: [...new Set([...(setup.lists.mentionedCertificates ?? []), name])] } } };
  if (kind === 'value') return { factorySetup: { ...setup, values: { ...setup.values, [name]: clean.slice(0, 300) } } };
  if (name === 'sampleLead' || name === 'bulkLead') {
    const days = [...clean.matchAll(/\d+/g)].map(match => Number(match[0])), min = days[0], max = days[1] ?? days[0], key = name === 'sampleLead' ? 'sample' : 'bulk';
    return positive(min, 3650) && positive(max, 3650) && min <= max ? { [`${key}LeadTimeMinDays`]: min, [`${key}LeadTimeMaxDays`]: max } : null;
  }
  if (['generalMoq', 'monthlyCapacity', 'maxSingleOrderQuantity', 'employeeCount', 'yearsInOperation'].includes(name)) return positive(whole(clean)) ? { [name]: whole(clean) } : null;
  if (name === 'contactEmail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return ['factoryName', 'contactName', 'contactEmail', 'contactPhone', 'website', 'country', 'city'].includes(name) ? { [name]: clean.slice(0, 200) } : null;
}
type Template = { id: string; name: string; types: string[]; garments: string[]; inHouse: string[]; ask: string[] };
export const TEMPLATES: Template[] = [
  { id: 'streetwear', name: 'Streetwear cut-and-sew', types: ['Cut-and-sew factory'], garments: ['T-shirts', 'Hoodies', 'Zip-up hoodies', 'Sweatshirts', 'Joggers', 'Shorts'], inHouse: ['Cut and sew', 'Screen printing', 'Puff printing', 'Standard / flat embroidery', 'Overlock stitching', 'Coverstitch', 'Woven labels', 'Care labels', 'Hangtags', 'Custom polybags'], ask: ['3D puff embroidery', 'Garment dyeing', 'Vintage wash'] },
  { id: 'decoration', name: 'Print & embroidery specialist', types: ['Specialist printing/embroidery facility'], garments: ['T-shirts', 'Hoodies', 'Sweatshirts', 'Caps', 'Tote bags'], inHouse: ['Screen printing', 'Water-based printing', 'Plastisol printing', 'Puff printing', 'DTG (Direct to Garment)', 'DTF (Direct to Film)', 'Standard / flat embroidery', '3D puff embroidery', 'Patch embroidery', 'Printed neck labels'], ask: ['Chenille embroidery', 'Foil printing'] },
  { id: 'knitwear', name: 'Knitwear', types: ['Knitting factory'], garments: ['Jumpers', 'Cardigans', 'Knit polos', 'Beanies', 'Scarves'], inHouse: ['Rib bands', 'Woven labels', 'Care labels', 'Button attachment'], ask: ['Standard / flat embroidery', 'Garment dyeing'] },
  { id: 'denim', name: 'Denim', types: ['Denim & washing factory'], garments: ['Jeans', 'Workwear jackets', 'Shorts', 'Skirts'], inHouse: ['Cut and sew', 'Stone wash', 'Enzyme wash', 'Bleaching', 'Ripped / distressed garments', 'Zip installation', 'Button attachment', 'Leather patches'], ask: ['Laser distressing', 'Overdyeing'] },
  { id: 'outerwear', name: 'Outerwear', types: ['Cut-and-sew factory'], garments: ['Bombers', 'Puffers', 'Windbreakers', 'Coach jackets', 'Gilets'], inHouse: ['Cut and sew', 'Linings', 'Padding & quilting', 'Zip installation', 'Snap buttons', 'Welt pockets'], ask: ['Seam sealing', 'Bonded seams', 'Standard / flat embroidery'] },
  { id: 'private', name: 'Private label', types: ['Private-label manufacturer'], garments: ['T-shirts', 'Hoodies', 'Sweatshirts', 'Polo shirts', 'Joggers'], inHouse: ['Screen printing', 'Standard / flat embroidery', 'Woven labels', 'Printed neck labels', 'Hangtags', 'Custom polybags'], ask: ['Custom mailers', 'Custom boxes'] },
];
export function templateItems(template: Template): ImportItem[] {
  const item = (target: string, value: string): ImportItem => ({ id: target, target, value, source: template.name, state: 'clear' });
  return [...template.types.map(name => item('type:' + name, name)), ...template.garments.map(name => item('garment:' + name, name)), ...template.inHouse.map(name => item('cap:' + name, 'in_house')), ...template.ask.map(name => item('cap:' + name, 'ask'))];
}
