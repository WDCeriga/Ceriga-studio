/**
 * What the customer brought to the New project sheet, carried to the flow that handles it.
 * Files stay in memory in this tab (a single-page navigation), so nothing is uploaded or put in a URL on the way.
 */
export type StartKind = 'design' | 'techpack';
let pending: { kind: StartKind; files: File[]; notes?: string; garment?: string } | null = null;

export function handOffStart(kind: StartKind, files: File[], notes?: string, garment?: string) { pending = { kind, files, notes: notes?.trim() || undefined, garment }; }
/** Returns the hand-off once, to the flow it was meant for. */
export function takeStart(kind: StartKind) { if (pending?.kind !== kind) return null; const taken = pending; pending = null; return taken; }

const DESIGN_IMAGE = /^image\/(png|jpeg|webp)$/;
/** One or two pictures are a design (front, then back); a PDF, an Illustrator file or more pictures are a tech pack. */
export function startKindFor(files: File[]): StartKind {
  return files.length <= 2 && files.every(file => DESIGN_IMAGE.test(file.type)) ? 'design' : 'techpack';
}

/** Longest description the start boxes hold; the boxes say so when a paste reaches it. */
export const DESCRIBE_MAX = 600;
/** Pictures in a paste. Word, Excel and web pages copy text with a picture of it: then the text is what was meant. */
export function pastedPictures(data: DataTransfer): File[] {
  if (data.getData('text/plain').trim()) return [];
  return [...data.files].filter(file => DESIGN_IMAGE.test(file.type))
    .map(file => /^image\.\w+$/i.test(file.name) ? new File([file], `Pasted design.${file.type.split('/')[1]}`, { type: file.type }) : file);
}
/** A project name from a file name, or "Untitled design" when it is only a camera number or a download id. */
export function designNameFrom(fileName: string) {
  const name = fileName.replace(/\.(png|jpe?g|webp|pdf|ai|svg)$/i, '').trim();
  const id = name.replace(/[-_\s]/g, '');
  return !name || /^[0-9a-f]{16,}$/i.test(id) || /^(img|dsc|pxl|image)?\d+$/i.test(id) ? 'Untitled design' : name;
}

const DESCRIBE_KEY = 'ceriga.start.describe';
/** A description kept for the Builder's Ceriga AI to set the garment up from. Session storage, never the URL. */
export function handOffDescription(text: string) { try { sessionStorage.setItem(DESCRIBE_KEY, text.trim().slice(0, 600)); } catch { /* storage off: the garment still opens */ } }
export function peekDescription() { try { return sessionStorage.getItem(DESCRIBE_KEY) ?? ''; } catch { return ''; } }
export function clearDescription() { try { sessionStorage.removeItem(DESCRIBE_KEY); } catch { /* nothing kept */ } }

/** The Builder base a description is about, or null when Ceriga doesn't build that garment yet. */
export function baseForDescription(text: string): { id: string; name: string } | null {
  const t = text.toLowerCase();
  if (/hood(ie|y|ed)|zip[- ]?up|sweatshirt|jumper|pullover|crew ?neck sweat/.test(t)) return { id: 'hd-001', name: 'Hoodie' };
  if (/tank|singlet|vest top|sleeveless/.test(t)) return { id: 'tk-001', name: 'Tank top' };
  if (/jogger|sweat ?pants|track ?pants|trousers?|pants|bottoms/.test(t)) return { id: 'tr-001', name: 'Joggers' };
  if (/t-?shirt|\btees?\b|long ?sleeve|crew ?neck top/.test(t)) return { id: 'ts-001', name: 'T-shirt' };
  return null;
}

/** What the Builder's Ceriga AI is asked when a garment starts from a description. */
export const describePrompt = (text: string) =>
  `Set this garment up from my description: fit, colours, fabric, construction and details. Change only what the description asks for. If it asks for a print, pattern or graphic and doesn't say where it goes or how it should look, ask me first with choices before making it. Then tell me in a short list what you set and anything you couldn't do. My description: ${text}`;

/** Garments people ask for that the Builder doesn't make yet. They still get a tech pack, from the description. */
const OTHER_GARMENTS: [RegExp, string][] = [
  [/beanies?|toques?/, 'Beanie'], [/bucket hats?/, 'Bucket hat'], [/\bcaps?\b|snapbacks?|trucker/, 'Cap'], [/\bhats?\b/, 'Hat'],
  [/puffers?|parkas?|\bcoats?\b/, 'Coat'], [/jackets?|bombers?|windbreakers?|anoraks?|track ?tops?/, 'Jacket'], [/gilets?|body ?warmers?/, 'Gilet'],
  [/\bshorts\b/, 'Shorts'], [/jeans|denim pants/, 'Jeans'], [/cargo/, 'Cargo trousers'], [/leggings/, 'Leggings'], [/skirts?/, 'Skirt'], [/dress(es)?\b/, 'Dress'],
  [/polo/, 'Polo shirt'], [/overshirts?|button[- ]?(up|down)|\bshirts?\b/, 'Shirt'], [/blazers?/, 'Blazer'], [/socks?/, 'Socks'], [/scarf|scarves/, 'Scarf'],
  [/gloves?|mittens?/, 'Gloves'], [/tote|\bbags?\b|backpacks?/, 'Bag'], [/swim|bikini/, 'Swimwear'], [/\bbras?\b|underwear|boxers|briefs/, 'Underwear'],
];
/** A garment the description names that isn't one of the Builder bases, e.g. "Beanie". */
export function otherGarmentFor(text: string) { const t = text.toLowerCase(); return OTHER_GARMENTS.find(([pattern]) => pattern.test(t))?.[1] ?? null; }

/** Words only, for the garment importer: it opens with the description filled in and offers to draw it. Same key the importer reads. */
export function handOffImportWords(text: string) { try { sessionStorage.setItem('ceriga.import.handoff', JSON.stringify({ notes: text.trim().slice(0, 600) })); } catch { /* storage off: the importer still opens */ } }

/** A project name from a description: "i want to design a black beanie with a patch" → "Black beanie with a patch". */
export function projectNameFrom(text: string) {
  let name = text.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '');
  name = name.replace(/^(hi|hey|hello)[,!\s]+/i, '')
    .replace(/^(please\s+)?((i|we)('d| would)? (really )?(want|wanna|would like|need|like|am looking|'m looking)( to)?|can you|could you|help me|let's|lets)\s+/i, '')
    .replace(/^(design|make|create|build|do|get|start|for)\s+(me\s+)?/i, '')
    .replace(/^(a|an|some|my|our|the)\s+/i, '');
  // Long descriptions keep the garment and drop the details: "Cream corduroy bucket hat", not "…hat with a small".
  if (name.length > 40) { const cut = name.search(/\s(with|in|and|for|that|which|featuring|plus|but)\s/i); if (cut >= 8) name = name.slice(0, cut); }
  if (name.length > 48) name = name.slice(0, 48).replace(/\s\S*$/, '');
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

/**
 * The prompt for drawing a garment from words, so it can be read into editable parts.
 * Plain construction only: no prints or graphics unless the words ask for them, and clear seams even on black.
 */
/** Whether a description asks for prints, graphics or patterns, rather than just the garment. */
export const asksForArtwork = (words: string) => /\b(print|graphic|logo|pattern|artwork|embroider|text|slogan|motif|camo|stripe|check|plaid|floral|leopard|cheetah|mountain|patch)\w*/i.test(words);
/** Whether a description asks for the garment's back as well as its front: "front and back", "both sides", "with a back view". */
export const asksForBack = (words: string) => /\bfront\s*(and|&|\+|\/|,|plus)\s*(the\s+)?back\b|\bback\s*(and|&|\+|\/|,|plus)\s*(the\s+)?front\b|\bboth\s+(sides|views)\b|\bback\s+(view|side)\s+(too|as well|also)\b|\b(with|and|add|include|draw|make)\s+(a|the)\s+back\s+view\b/i.test(words);
export function flatSketchPrompt(words: string) {
  const asksForArt = asksForArtwork(words);
  return [
    `Clean technical flat drawing (fashion CAD flat) of the front view of: ${words.slice(0, 600)}.`,
    'Draw exactly the garment described and nothing more. One drawing only, the front, even if the description mentions the back.',
    asksForArt ? 'Draw only the prints or graphics the description names, simply, where it says. Any logo is a plain generic placeholder mark (a simple circle or initials), never a real brand\'s logo.' : 'No prints, graphics, logos, patterns, text, badges or decoration of any kind.',
    'Never draw fabric texture: no corduroy wales, rib lines, knit stitches, twill, denim or fleece texture. Only outlines, seams, panels, quilting and stitching.',
    'Show the construction clearly: body panels, sleeves, collar, cuffs, hems, pockets, zips, quilting channels and seams as separate closed shapes with crisp outlines.',
    'Black line art only: every part filled plain white, crisp black outlines and seams, whatever colour the garment is (colour is added afterwards). No shading, grey tones, gradients or texture.',
    'Symmetrical, straight-on, laid flat. The whole garment sits in the middle with a wide white margin on every side, about two thirds of the image tall.',
    'Plain pure white background, no model, no hanger, no shadow, no text.',
  ].join(' ');
}

/** Puts a drawn garment on a larger white canvas, so it never touches the edges or fills the screen. */
export async function padSketch(blob: Blob, margin = 0.14): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const size = Math.round(Math.max(bitmap.width, bitmap.height) / (1 - margin * 2));
  const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return blob;
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, size, size);
  context.drawImage(bitmap, (size - bitmap.width) / 2, (size - bitmap.height) / 2);
  bitmap.close();
  return await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result ?? blob), 'image/png'));
}

/** The garment named in a description: "i want a black puffer jacket" → "Puffer jacket". */
export function garmentNounFrom(text: string) {
  const match = text.toLowerCase().match(/\b((?:puffer|bomber|denim|varsity|rain|zip|track|coach|field|quilted|leather|work|trucker|harrington|shell|fleece|knit|ribbed|bucket|baseball|snapback|trucker|cargo|wide|straight|pleated|mini|midi|maxi|crew|crewneck|v-neck|polo|rugby|flannel|oxford)[ -])?(jacket|coat|parka|gilet|vest|windbreaker|anorak|beanie|cap|hat|balaclava|scarf|gloves|socks|shirt|overshirt|hoodie|sweatshirt|crewneck|sweater|jumper|cardigan|t-shirt|tee|polo|tank top|vest top|dress|skirt|shorts|trousers|pants|jeans|joggers|sweatpants|leggings|blazer|tote|bag|apron)s?\b/);
  if (!match) return null;
  const words = (match[1] ?? '') + match[2];
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const WORD_COLOURS: [RegExp, string][] = [
  [/\boff[- ]?white|cream|ecru|ivory\b/, '#EFE8D8'], [/\bwhite\b/, '#F4F4F2'], [/\bcharcoal\b/, '#36383C'], [/\bblack\b/, '#1E1F22'],
  [/\b(light|pale) gr[ae]y|heather\b/, '#B9BBBE'], [/\bgr[ae]y\b/, '#7D8085'], [/\bnavy\b/, '#1F2A44'], [/\b(light|baby|sky) blue\b/, '#A9C9E8'],
  [/\bblue|cobalt|royal\b/, '#2F5DA8'], [/\bburgundy|maroon|wine\b/, '#6D1F2B'], [/\bred\b/, '#B3261E'], [/\bpink|rose\b/, '#E3A4B5'],
  [/\bolive|khaki green|army\b/, '#5F6B3A'], [/\bforest|bottle green|dark green\b/, '#24452F'], [/\bgreen|sage\b/, '#4F7A55'],
  [/\bkhaki|beige|sand|stone|tan\b/, '#C9B48E'], [/\bbrown|chocolate|mocha\b/, '#5E4030'], [/\borange|rust\b/, '#C9652A'],
  [/\byellow|mustard\b/, '#D9B23A'], [/\bpurple|lilac|lavender\b/, '#7A62A8'],
];
/** The first colour named in a description, as a hex, if any. */
export function colourFromWords(text: string) {
  const t = text.toLowerCase();
  // The colour said first wins: "black jacket with white zips" is black.
  const hits = WORD_COLOURS.map(([pattern, hex]) => ({ at: t.search(pattern), hex })).filter(hit => hit.at >= 0).sort((a, b) => a.at - b.at);
  return hits[0]?.hex ?? null;
}

/** File name for a garment Ceriga AI drew from words: the importer colours it from the words, not the line art. */
export const SKETCH_FILE_NAME = 'Ceriga sketch (front).png';
