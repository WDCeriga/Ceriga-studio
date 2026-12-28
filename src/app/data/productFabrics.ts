import type { FabricAssignments } from './garmentFabrics';

/** Which fabric a made or uploaded product starts on, so a hat never leaves here as T-shirt jersey. */

const clean = (type: string | undefined) => (type ?? '').toLowerCase().replace(/[_-]/g, ' ');
const CLOTHES = /shirt|\btee\b|\btop\b|dress|jacket|coat|hoodie|trouser|pant|short|skirt|sleeve/;
const ACCESSORY_KNIT = /beanie|balaclava|ski mask|toque|skull ?cap|watch cap|(knit(ted)?|bobble|pom pom) (hat|cap)|scarf|snood|neck ?warmer/;

/** Knitted from yarn to shape, not cut from a roll of cotton jersey. */
export const isYarnKnit = (type: string | undefined) => {
  const words = clean(type);
  return ACCESSORY_KNIT.test(words) || /\b(gloves?|mittens?|socks?|sweater|jumper|cardigan|knitwear)\b/.test(words);
};
const isCap = (type: string) => !CLOTHES.test(type) && /\b(cap|snapback|visor|hat|headwear)\b/.test(type);
const isBag = (type: string) => /\b(bag|tote|backpack|rucksack|pouch|purse|wallet|duffle|duffel|holdall|satchel|clutch|handbag)\b/.test(type);

const YARN: Record<string, string> = { 'single-jersey': 'yarn-plain', 'loopback-jersey': 'yarn-plain', 'rib-1x1': 'yarn-rib-1x1', 'rib-2x2': 'yarn-rib-2x2', 'rib-wide': 'yarn-rib-wide' };
/** The same knit made from yarn. Anything else is left as it is. */
export const inYarn = (fabricId: string) => YARN[fabricId] ?? fabricId;

// First match wins, so a leather jacket is leather before it is a jacket.
const TYPE_FABRIC: [RegExp, { body: string; rib?: string }][] = [
  [/leather|biker/, { body: 'faux-leather' }],
  [/suede|shearling/, { body: 'faux-suede' }],
  [/corduroy/, { body: 'corduroy-fine' }],
  [/denim|jean|trucker/, { body: 'denim-twill' }],
  [/linen/, { body: 'linen' }],
  [/varsity|letterman/, { body: 'wool-melton', rib: 'rib-1x1' }],
  [/overcoat|peacoat|pea coat|duffle coat|wool coat/, { body: 'wool-melton' }],
  [/fleece/, { body: 'polar-fleece' }],
  [/puffer|parka|windbreaker|anorak|shell|rain|bomber|coach|gilet|track (jacket|suit|pant)|board ?short|swim (short|trunk)/, { body: 'nylon-taslan', rib: 'rib-1x1' }],
  [/(football|soccer|basketball|baseball|sports?|cycling|hockey|training) (jersey|shirt|top|vest|kit)/, { body: 'football-mesh' }],
  [/swim|bikini|legging|cycling|sports bra|leotard|bodysuit|unitard/, { body: 'stretch-jersey' }],
  [/hoodie|sweatshirt|crewneck|jogger|sweat ?(pant|short|suit)|tracksuit/, { body: 'french-terry', rib: 'rib-1x1' }],
  [/apron|dungaree|overall/, { body: 'canvas' }],
  [/polo/, { body: 'pique', rib: 'rib-1x1' }],
  [/overshirt|shacket/, { body: 'cotton-twill' }],
  [/\bt ?shirt|\btee\b|undershirt/, { body: 'single-jersey', rib: 'rib-1x1' }],
  [/(dress|button|oxford|camp|bowling|hawaiian|work|flannel|collared|woven) ?(up |down )?shirt|blouse|pyjama|pajama|boxer short|bandana|handkerchief|pillow/, { body: 'poplin' }],
  [/robe|kimono/, { body: 'waffle' }],
  [/towel/, { body: 'reverse-terry' }],
  [/blanket|throw/, { body: 'polar-fleece' }],
  [/jacket|coat|blazer|trouser|pant|\bshorts?\b|skirt|cargo|chino|work/, { body: 'cotton-twill' }],
];

/** A starting fabric from the garment type when the picture shows no material (a line drawing): never cotton jersey for a puffer. */
export function fabricForGarmentType(type: string): { body: string; rib?: string } | undefined {
  const t = clean(type);
  if (isYarnKnit(t)) return { body: ACCESSORY_KNIT.test(t) ? 'yarn-rib-2x2' : 'yarn-plain', rib: 'yarn-rib-1x1' };
  if (isCap(t)) return { body: 'cotton-twill' };
  if (isBag(t)) return { body: 'canvas' };
  // The sleeve is not the garment: a short sleeve top is no pair of shorts.
  const garment = t.replace(/\b(short|long|cap|half) sleeved?\b/g, '');
  return TYPE_FABRIC.find(([words]) => words.test(garment))?.[1];
}

/** Hats, knits and bags: the type decides, and the description only picks between fabrics such a product is made of. */
export function accessoryFabric(type: string, material: string | undefined): { body: string; rib?: string } | undefined {
  const t = clean(type), text = (material ?? '').toLowerCase();
  if (isYarnKnit(t)) {
    const start = fabricForGarmentType(t)!;
    if (!/knit|yarn|\brib|gauge/.test(text)) {
      if (/sherpa/.test(text)) return { body: 'sherpa-fleece' };
      if (/fleece/.test(text)) return { body: 'polar-fleece' };
      if (/jersey/.test(text)) return { body: 'single-jersey', rib: 'rib-1x1' };
    }
    return /fine.?gauge|smooth|plain|stockinette/.test(text) ? { ...start, body: 'yarn-plain' } : start;
  }
  if (!isCap(t) && !isBag(t)) return undefined;
  const named = ([[/denim/, 'denim-twill'], [/corduroy/, 'corduroy-fine'], [/suede/, 'faux-suede'], [/leather/, 'faux-leather'], [/nylon|ripstop/, 'nylon-taslan'], [/wool|felt/, 'wool-melton'], [/canvas/, 'canvas'], [/twill/, 'cotton-twill']] as const).find(([words]) => words.test(text))?.[1];
  return named ? { body: named } : fabricForGarmentType(t);
}

// First match wins, so the more specific words come first.
const NAMED_FABRIC: [RegExp, string][] = [
  [/sherpa|teddy|borg/, 'sherpa-fleece'], [/polar|micro ?fleece/, 'polar-fleece'], [/brushed (back|fleece|cotton fleece|inside)|napped/, 'brushed-fleece'], [/fleece/, 'heavyweight-fleece'],
  [/loopback|sweat ?shirt|sweat ?shirting/, 'loopback-jersey'], [/french terry|terry/, 'french-terry'],
  [/suede|nubuck/, 'faux-suede'], [/leather/, 'faux-leather'],
  [/(wide|jumbo|chunky)[ -]?(wale )?cord/, 'corduroy-wide'], [/corduroy|\bcord\b/, 'corduroy-fine'],
  [/(washed|faded|acid)[ -]*(blue |black )?denim/, 'washed-denim'], [/denim|\bjeans?\b/, 'denim-twill'],
  [/tweed/, 'wool-tweed'], [/herringbone/, 'herringbone-wool'], [/melton|\bfelt|wool(len)? (blend )?(coat|cloth|woven)/, 'wool-melton'],
  [/linen/, 'linen'], [/seersucker/, 'seersucker'], [/satin|\bsilk/, 'satin'], [/flannel/, 'flannel'], [/poplin/, 'poplin'], [/oxford/, 'oxford'], [/gauze|muslin/, 'crinkle-gauze'], [/velour|velvet/, 'velour'], [/boucl/, 'boucle'],
  [/ripstop/, 'ripstop-nylon'], [/crinkle/, 'crinkle-nylon'], [/canvas|duck cloth/, 'canvas'],
  [/nylon|taslan|windbreaker|waterproof|softshell|technical shell|\bshell\b/, 'nylon-taslan'],
  [/twill|chino|gabardine|drill/, 'cotton-twill'], [/cable/, 'cable-knit'], [/waffle|thermal/, 'waffle'], [/piqu/, 'pique'], [/interlock/, 'interlock-jersey'],
  [/quilted (jersey|knit|cotton)/, 'quilted-jersey'], [/slub/, 'slub-jersey'], [/marl|heather/, 'marl-jersey'], [/heavy(weight)?.{0,12}jersey/, 'heavy-jersey'],
  [/football mesh|sports mesh/, 'football-mesh'], [/elastane|spandex|lycra|swim fabric/, 'stretch-jersey'], [/\bmesh\b/, 'mesh'], [/jersey/, 'single-jersey'],
];
/** The fabric a description names for the garment itself. What comes after "with" is trim: cuffs, a lining, a zip. */
export function namedFabric(material: string | undefined): string | undefined {
  const main = (material ?? '').toLowerCase().split(/\bwith\b|\btrim/)[0];
  return NAMED_FABRIC.find(([words]) => words.test(main))?.[1];
}

/** Where any uploaded or made product starts: what it is described as, or else what such a product is made of. */
export function startingFabric(type: string, material: string | undefined): { body: string; rib?: string } | undefined {
  const accessory = accessoryFabric(type, material);
  if (accessory) return accessory;
  const byType = fabricForGarmentType(type), body = namedFabric(material) ?? byType?.body ?? (/\bwoven\b/i.test(material ?? '') ? 'cotton-twill' : undefined);
  if (!body) return undefined;
  const text = (material ?? '').toLowerCase(), rib = /\brib|knit (cuff|band|trim)/.test(text) ? /2\s*x\s*2/.test(text) ? 'rib-2x2' : 'rib-1x1' : byType?.rib;
  return { body, ...(rib ? { rib } : {}) };
}

/** The fibre someone named for a knit ("a merino beanie"), written so nobody takes it for a confirmed blend. */
export function namedYarn(type: string, material: string | undefined): string | undefined {
  const fibre = isYarnKnit(type) ? /\b(merino|cashmere|mohair|alpaca|lambswool|wool|cotton|acrylic)\b/i.exec(material ?? '')?.[1].toLowerCase() : undefined;
  return fibre ? `${fibre.charAt(0).toUpperCase()}${fibre.slice(1)} yarn, exact blend to confirm` : undefined;
}

/** Choosing a garment fabric also saves its name, weight and composition; a default saves none of them. */
export const fabricPicked = (state: { fabricType?: string; gsm?: string; materialSpecs?: Record<string, string> }) => Boolean(state.fabricType || state.gsm || state.materialSpecs?.composition);

/**
 * Moves the T-shirt defaults a product was started with to fabrics it is made of. Runs once per project, and the
 * garment fabric only moves when the customer has not picked one (picking also saves its weight and composition).
 */
export function fitFabricsToProduct(state: { importedGarment?: { manifest: { garmentType: string; material?: string }; ribParts?: string[] }; fabricAssignments?: FabricAssignments; fabricType?: string; gsm?: string; materialSpecs?: Record<string, string> }): FabricAssignments | undefined {
  const current = state.fabricAssignments, garment = state.importedGarment;
  const start = garment && startingFabric(garment.manifest.garmentType, garment.manifest.material);
  if (!garment || !start || start.body === 'single-jersey' && !isYarnKnit(garment.manifest.garmentType) || current?.fittedToProduct) return current;
  const next: FabricAssignments = { unlinkedGroups: [], ...current, assignments: { ...current?.assignments }, fittedToProduct: true };
  const picked = fabricPicked(state), yarn = isYarnKnit(garment.manifest.garmentType) && start.body !== 'single-jersey';
  if (!picked) {
    const now = current?.garmentDefault ?? 'single-jersey';
    // Plain jersey looks like plain yarn, so a saved hat keeps its look and only its specification is put right.
    if (yarn) next.garmentDefault = start.body.startsWith('yarn') ? inYarn(now) : now === 'single-jersey' ? start.body : now;
    else if (now === 'single-jersey' && start.body !== 'single-jersey') next.garmentDefault = start.body;
  }
  if (yarn) {
    if (current?.categoryDefaults) next.categoryDefaults = Object.fromEntries(Object.entries(current.categoryDefaults).map(([key, id]) => [key, id && inYarn(id)]));
    for (const id of garment.ribParts ?? []) if (next.assignments[id]) next.assignments[id] = inYarn(next.assignments[id]);
  }
  return next;
}

/** Shown first in the fabric library for this product. */
export function recommendedFabrics(type: string | undefined): string[] | undefined {
  const t = clean(type);
  if (isYarnKnit(t)) return ['yarn-rib-1x1', 'yarn-rib-2x2', 'yarn-rib-wide', 'yarn-plain'];
  if (isCap(t)) return ['cotton-twill', 'canvas', 'corduroy-fine', 'denim-twill'];
  if (isBag(t)) return ['canvas', 'denim-twill', 'nylon-taslan', 'faux-leather'];
  if (/hoodie|sweatshirt|crewneck|jogger|sweat ?pant|tracksuit/.test(t)) return ['french-terry', 'heavyweight-fleece', 'brushed-fleece', 'loopback-jersey'];
  if (/denim|jean/.test(t)) return ['denim-twill', 'washed-denim'];
  if (/jacket|coat|parka|puffer|windbreaker|gilet|bomber/.test(t)) return ['nylon-taslan', 'cotton-twill', 'wool-melton', 'denim-twill', 'faux-leather'];
  if (/trouser|pant|\bshorts?\b|skirt|cargo|chino/.test(t)) return ['cotton-twill', 'canvas', 'ripstop-nylon', 'corduroy-fine'];
  return undefined;
}
