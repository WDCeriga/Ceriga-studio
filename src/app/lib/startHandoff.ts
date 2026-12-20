/**
 * What the customer brought to the New project sheet, carried to the flow that handles it.
 * Files stay in memory in this tab (a single-page navigation), so nothing is uploaded or put in a URL on the way.
 */
export type StartKind = 'design' | 'techpack';
let pending: { kind: StartKind; files: File[]; notes?: string } | null = null;

export function handOffStart(kind: StartKind, files: File[], notes?: string) { pending = { kind, files, notes: notes?.trim() || undefined }; }
/** Returns the hand-off once, to the flow it was meant for. */
export function takeStart(kind: StartKind) { if (pending?.kind !== kind) return null; const taken = pending; pending = null; return taken; }

const DESIGN_IMAGE = /^image\/(png|jpeg|webp)$/;
/** One or two pictures are a design (front, then back); a PDF, an Illustrator file or more pictures are a tech pack. */
export function startKindFor(files: File[]): StartKind {
  return files.length <= 2 && files.every(file => DESIGN_IMAGE.test(file.type)) ? 'design' : 'techpack';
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
  `Set this garment up from my description: fit, colours, fabric, construction and details. Change only what the description asks for, then tell me in a short list what you set and anything you couldn't do. My description: ${text}`;
