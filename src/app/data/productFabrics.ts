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

/** A starting fabric from the garment type when the picture shows no material (a line drawing): never cotton jersey for a puffer. */
export function fabricForGarmentType(type: string): { body: string; rib?: string } | undefined {
  const t = clean(type);
  if (isYarnKnit(t)) return { body: ACCESSORY_KNIT.test(t) ? 'yarn-rib-2x2' : 'yarn-plain', rib: 'yarn-rib-1x1' };
  if (isCap(t)) return { body: 'cotton-twill' };
  if (isBag(t)) return { body: 'canvas' };
  if (/denim|jean|trucker/.test(t)) return { body: 'denim-twill' };
  if (/puffer|parka|windbreaker|anorak|shell|rain|bomber|coach|gilet|track jacket/.test(t)) return { body: 'nylon-taslan', rib: 'rib-1x1' };
  if (/hoodie|sweatshirt|crewneck|jogger|sweatpant/.test(t)) return { body: 'french-terry', rib: 'rib-1x1' };
  if (/jacket|coat|blazer|overshirt|trouser|pant|short|skirt|cargo|chino|work/.test(t)) return { body: 'cotton-twill' };
  if (/polo/.test(t)) return { body: 'pique' };
  return undefined;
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
  const start = garment && accessoryFabric(garment.manifest.garmentType, garment.manifest.material);
  if (!garment || !start || current?.fittedToProduct) return current;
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
  return undefined;
}
