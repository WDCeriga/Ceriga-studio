import {effectiveArtworkFinish,FINISH_NOTES} from './artworkFinishes';
import {isFabricArtwork} from './artworkProduction';
import type { BuilderAssistantHost } from '../components/assistant/builderAdapter';
import { FABRIC_LIBRARY, fabricLookSummary, withLook, type FabricLook } from '../data/garmentFabrics';
import { screenColourName } from '../data/colourReferences';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Real view: a photo of the real garment, made by the AI from the Builder's own mockup plus a written brief.
 *
 * How it stays in step with the design: every photo is stored under a fingerprint of everything that changes how
 * the garment looks (the brief plus the artwork on that side). Turning Real view on shows the photo for the current
 * fingerprint straight away if one exists (also from another device, via the account's storage). When the design has
 * changed since, the last photo stays up marked "Design changed" with an Update button: photos are only made when
 * someone asks, because each one costs an AI call and takes ~30–60 s.
 */

type Host = BuilderAssistantHost;
type View = 'front' | 'back';

const named = (hex?: string) => (hex ? `${screenColourName(hex) || 'custom colour'} ${hex.toUpperCase()}` : '');
/** How each fabric really looks at true scale, so the photo is not copied from the schematic mockup texture. */
const REAL_LOOK: Record<string, string> = {
  jersey: 'smooth flat knit face, individual stitches barely visible',
  interlock: 'very smooth dense face, stitches invisible from a distance',
  terry: 'smooth knit face outside, small loops on the inside',
  loopback: 'smooth face outside, loop-back texture visible on the inside and hood lining',
  fleece: 'smooth face outside, soft brushed fluffy inside, thick and structured',
  'brushed-fleece': 'soft peached, slightly fuzzy surface, matte',
  'rib-1x1': 'fine vertical ribs',
  'rib-2x2': 'clearly visible vertical ribs',
  waffle: 'bold three-dimensional square waffle grid of recessed cells, clearly visible in a full-garment photo with light and shadow in every cell',
  pique: 'small honeycomb texture, matte',
  twill: 'fine diagonal twill lines',
  denim: 'diagonal twill with slubby yarn and indigo/white colour variation',
  taslan: 'matte nylon with a slight crisp crinkle',
  mesh: 'open see-through holes',
};
/** The fabric as the designer edited it (Fabric look): sizes in the brief are the edited real sizes. */
const fabricText = (id: string | undefined, looks?: Record<string, FabricLook>) => {
  const f = withLook(FABRIC_LIBRARY.find((x) => x.id === id), looks?.[id ?? '']);
  if (!f) return '';
  const size = fabricLookSummary(f);
  return `${f.name} (${f.composition}, ${f.gsm} GSM, ${f.drape.toLowerCase()} drape, ${f.thickness.toLowerCase()} weight, ${f.structure.toLowerCase()}; real look: ${REAL_LOOK[f.textureType] ?? 'true to the fabric type'}${size ? `; ${size}` : ''})`;
};
const cm = (v: number, perCm?: number) => (perCm ? `${(v / perCm).toFixed(1)} cm` : '');

type Box = { x: number; y: number; w: number; h: number };

/** How each decoration method really looks, so artwork reads as made, not pasted on. */
const METHOD_LOOK: Record<string, string> = {
  dtg: 'DTG: ink printed into the fibres, soft matte, fabric texture shows through',
  dtf: 'DTF transfer: smooth, slightly glossy film sitting on top of the fabric with crisp edges',
  'screen print': 'screen print: flat, opaque, slightly raised ink layer on the surface with crisp edges and a soft sheen',
  embroidery: 'embroidery: raised satin and fill stitches in thread with visible stitch direction and a thread sheen, slight puckering around it',
  'puff print': 'puff print: raised, rounded, foam-like ink with soft edges, matte',
  'heat transfer': 'heat transfer: thin smooth vinyl-like layer with a slight gloss and crisp cut edges',
  'fabric print': 'all-over fabric print: dyed into the cloth edge to edge, following seams and folds',
};
const placement = (b: Box) => {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const across = cx < .42 ? 'left of centre as seen in the picture' : cx > .58 ? 'right of centre as seen in the picture' : 'centred';
  return `${across}, its centre about ${Math.round(cy * 100)}% of the way down the garment (top of garment = 0%), about ${Math.round(b.w * 100)}% of the garment's width`;
};

type Element = ReturnType<Host['artwork']['read']>['elements'][number];
/** A pattern that is the cloth of a part (or the whole garment), described so it cannot be mistaken for a plain colour. */
function fabricPatternText(host: Host, e: Element) {
  const part = e.patternTarget ? host.garment.parts.find((p) => p.id === e.patternTarget)?.label ?? e.patternTarget : 'the whole garment';
  const kind = String(e.patternSourceName || e.content || 'pattern').replace(/[-_]/g, ' ');
  const colours = [...new Set([e.patternGround, ...(e.patternColors ?? []), e.color].filter((c): c is string => Boolean(c)))].map(named).join(', ');
  const tile = e.patternTileCm ? `repeat about ${e.patternTileCm.width.toFixed(1)} × ${e.patternTileCm.height.toFixed(1)} cm` : '';
  return [`${kind} pattern fabric covering ${part}: the cloth itself is this pattern edge to edge, following seams, curves and folds`, colours ? `colours ${colours}` : '', tile, e.patternRotation ? `rotated ${Math.round(e.patternRotation)}°` : ''].filter(Boolean).join('; ');
}
/** Part patterns show wherever the part is seen; other artwork belongs to one side. */
const onSide = (e: Element, view: View) => (e.side ?? 'front') === view || (isFabricArtwork(e) && !e.patternOneSide);
/** Parts whose cloth is a pattern, by part id ('*' = whole garment). */
export function patternedParts(host: Host, view: View) {
  const map = new Map<string, string>();
  for (const e of host.artwork.read().elements) if (!e.hidden && !e.sketchOnly && isFabricArtwork(e) && onSide(e, view)) map.set(e.patternTarget ?? '*', fabricPatternText(host, e));
  return map;
}

/** One line per print on this side (in the order the close-ups are sent), with placement, wording, colour and method. */
export function realViewPrints(host: Host, view: View, boxes: Record<string, Box> = {}) {
  const side = host.artwork.read().elements.filter((e) => onSide(e, view) && (e.type !== 'customArea' || isFabricArtwork(e)) && !e.sketchOnly && !e.hidden);
  const ordered = [...side.filter((e) => boxes[e.id]), ...side.filter((e) => !boxes[e.id])];
  return ordered.map((e) => {
    const methodName = (e.printMethod ?? 'DTG').toString();
    const method = METHOD_LOOK[methodName.toLowerCase().replace(/[-_]/g, ' ')] ?? methodName;
    const size = cm(e.width, e.artworkUnitsPerCm ?? e.textUnitsPerCm);
    const where = boxes[e.id] ? placement(boxes[e.id]) : '';
    const what = e.type === 'text' ? `text "${e.content.slice(0, 80)}"${e.fontFamily ? ` in ${e.fontFamily}` : ''}${e.color ? `, ${named(e.color)}` : ''}`
      : e.type === 'distress' ? 'distressed wear marks (real abrasion, thinning and fraying of the fabric, not a print)'
      : e.type === 'pattern' ? 'repeating pattern' : e.type === 'image' ? 'graphic / logo' : e.type === 'group' ? 'artwork group' : e.type;
    const finish=effectiveArtworkFinish(e),wear=[...(e.textEffects??[]),...(e.shapeEffects??[])].filter(effect=>effect.enabled&&['faded','distressed','cracked','vintage-print','rough-edges'].includes(effect.type));
    const localWear=e.inkWear?.length?`Locally painted ink wear: ${e.inkWear.map(stroke=>stroke.mode+' brush, strength '+stroke.strength+'%, radius '+Math.round(stroke.radius*100)+'% of artwork width').join('; ')}. Keep transparent worn patches and cracks exactly where shown in the artwork close-up.`:'';
    const wearNote=wear.length?'Printed ink wear (preserve actual gaps with garment fabric showing through, not opaque pale ink): '+wear.map(effect=>effect.type+' '+JSON.stringify(effect.settings)+'; strength '+effect.intensity+'%').join('; '):'';
    if (isFabricArtwork(e)) return { id: e.id, label: fabricPatternText(host, e) + `; ${METHOD_LOOK['fabric print']}`, closeUp: Boolean(boxes[e.id]) };
    const label = [what, where, size ? `about ${size} wide` : '', e.type === 'distress' ? '' : method,finish?`${finish.type}${finish.style?' / '+finish.style:''}: ${FINISH_NOTES[finish.type]}`:'',wearNote,localWear].filter(Boolean).join('; ');
    return { id: e.id, label, closeUp: Boolean(boxes[e.id]) };
  });
}

/** What each fit and shoulder means as a silhouette, so the photo keeps the designer's cut. */
const FIT_LOOK: Record<string, string> = {
  slim: 'slim fit: close to the body, narrow body and sleeves, natural shoulder',
  regular: 'regular fit: classic straight body with a little ease, natural shoulder, body to the hip',
  relaxed: 'relaxed fit: easy and roomy without being oversized',
  boxy: 'boxy fit: wide, square torso that is wide for its length, body ending around the upper hip (slightly cropped), roomy sleeves',
  oversized: 'oversized fit: very wide body, shoulder dropped well below the natural shoulder, long full sleeves, longer body',
  cropped: 'cropped fit: body ending above the hip',
};
const SHOULDER_LOOK: Record<string, string> = {
  original: 'SET-IN sleeves: a curved armhole seam at the shoulder point; NOT raglan (no diagonal seam from neckline to underarm)',
  'set-in': 'SET-IN sleeves: a curved armhole seam at the shoulder point; NOT raglan (no diagonal seam from neckline to underarm)',
  raglan: 'RAGLAN sleeves: a diagonal seam running from the neckline to the underarm, no shoulder seam',
  saddle: 'SADDLE shoulder: the sleeve extends as a strip along the top of the shoulder to the neckline, then a set-in style armhole',
  'drop-shoulder': 'DROP SHOULDER: armhole seam sits down on the upper arm, below the natural shoulder',
};

/** Everything about the garment that a picture of the mockup cannot fully show, in plain production language. */
export function buildRealViewBrief(host: Host, view: View, boxes: Record<string, Box> = {}): string {
  const g = host.garment, lines: string[] = [];
  lines.push('Fabric texture in the reference drawing is schematic and not to scale; use the real look and the exact sizes described here (the designer set them).');
  lines.push(`Garment: ${g.type}${g.fit ? `, ${g.fit} fit` : ''}.`);
  // Silhouette first, spelled out, so the photo always keeps the chosen fit and shoulder type.
  const shoulder = g.options.find((o) => /shoulder|sleeve construction/i.test(o.key + ' ' + o.label));
  const silhouette = [FIT_LOOK[(g.fit ?? '').toLowerCase()], shoulder ? SHOULDER_LOOK[shoulder.current] : ''].filter(Boolean);
  if (silhouette.length) lines.push(`Silhouette (must match exactly, as drawn in the reference): ${silhouette.join('; ')}.`);
  const choices = g.options.map((o) => `${o.label}: ${o.choices.find((c) => c.id === o.current)?.label ?? o.current}`).filter((t) => !/: $/.test(t));
  if (choices.length) lines.push(`Construction: ${choices.join('; ')}.`);
  const size = g.baseSize, sized = g.measurements.map((m) => m.values?.[size] ? `${m.label} ${m.values[size]} ${g.unit}` : '').filter(Boolean).slice(0, 10);
  if (sized.length) lines.push(`Size ${size.toUpperCase()} measurements (keep these proportions): ${sized.join(', ')}.`);

  const looks = host.garment.fabricLooks;
  const main = fabricText(g.fabricDefault, looks);
  if (main) lines.push(`Main fabric: ${main}.`);
  const byLabel = new Map(g.parts.map((p) => [p.id, p.label]));
  const fabricParts = Object.entries(g.fabricAssignments).filter(([, id]) => id && id !== g.fabricDefault).map(([part, id]) => `${byLabel.get(part) ?? part} in ${fabricText(id, looks) || id}`);
  if (fabricParts.length) lines.push(`Other fabrics: ${fabricParts.join('; ')}.`);

  lines.push(`Main colour: ${named(g.primary)}.`);
  // Every part, including ones in the main colour: otherwise e.g. navy cuffs on cream sleeves get painted cream.
  const patterned = patternedParts(host, view);
  const everyPart = g.parts.map((p) => patterned.has(p.id) || patterned.has('*') ? `${p.label} PATTERNED FABRIC (see Patterned parts; not a plain colour)` : `${p.label} ${named(g.partColours[p.id] || g.primary)}${!g.fabricAssignments[p.id] && /cuff|rib|waistband|hem band|collar band/i.test(p.label) ? ' (rib knit)' : ''}`);
  if (everyPart.length) lines.push(`Colour of every part (each one exactly): ${everyPart.join('; ')}.`);
  if (patterned.size) lines.push(`Patterned parts (REQUIRED: show the pattern clearly wherever the part is visible, including inside the hood and other linings; never replace it with a plain colour):\n${[...patterned.values()].map((t) => `- ${t}`).join('\n')}`);
  if (g.stitching) lines.push(`Stitching thread: ${named(g.stitching)}.`);

  const w = g.wash;
  if (w?.type && w.type !== 'none') lines.push(`Wash / finish: ${w.type.replace(/-/g, ' ')}${w.placement ? `, placed ${w.placement.replace(/-/g, ' ')}` : ''}${typeof w.intensity === 'number' ? `, intensity ${w.intensity}%` : ''}${w.colour ? `, tint ${named(w.colour)}` : ''}. Make the fading, wear and colour variation look like a real garment wash, not a filter.`);

  const details = (Array.isArray(g.details) ? g.details as { name?: string; type?: string; variant?: string; view?: string; colour?: string }[] : []).filter((d) => (d.view ?? 'front') === view);
  if (details.length) lines.push(`Details on this side: ${details.map((d) => [d.name ?? d.type, d.variant, d.colour ? named(d.colour) : ''].filter(Boolean).join(' ')).join('; ')}.`);

  const hems=(g.controls as {hems?:{id:string;label?:string;edge_wear?:{at:number;radius:number;depth:number;fray:number}[];settings?:{construction?:string;distressAmount?:number;distressDepth?:number;frayAmount?:number}}[]}|undefined)?.hems??[];
  const damaged=hems.filter(hem=>hem.edge_wear?.length||hem.settings?.construction==='distressed');
  if(damaged.length)lines.push('REQUIRED fabric edge damage — do not clean, heal, straighten or sew these edges closed: '+damaged.map(hem=>`${hem.label??hem.id}: ${hem.edge_wear?.length?hem.edge_wear.map(mark=>`tear at ${Math.round(mark.at*100)}% across, width ${Math.round(mark.radius*200)}%, depth ${Math.round(mark.depth*100)}% of band, loose fibres ${mark.fray}%`).join('; '):`whole-edge distress, depth ${hem.settings?.distressDepth??65}%, loose fibres ${hem.settings?.frayAmount??75}%`}`).join(' | ')+'. Preserve the rest of each band and its elastic/rib structure. Distress is missing fabric and hanging threads, not decorative print or measurement lines.');
  const prints = realViewPrints(host, view, boxes);
  lines.push(prints.length
    ? `Prints and artwork on this side, each exactly as placed in the reference (same position, size, wording, colours and orientation):\n${prints.map((p, i) => `- ${p.label}${p.closeUp ? ` (close-up: reference image ${i + 2})` : ''}`).join('\n')}`
    : 'No prints or artwork on this side: keep it plain.');

  const notes = Object.entries(g.notes ?? {}).map(([k, v]) => `${k}: ${v}`).slice(0, 6);
  if (notes.length) lines.push(`Designer notes: ${notes.join('; ')}.`);
  return lines.join('\n');
}

/** Fingerprint of everything that changes how this side looks. */
export async function realViewKey(host: Host, view: View, brief: string): Promise<string> {
  const side = host.artwork.read().elements.filter((e) => (e.side ?? 'front') === view);
  const data = new TextEncoder().encode(REAL_VIEW_VERSION + view + brief + '\u0000' + JSON.stringify(side));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Bump when the brief or prompt improves, so older photos show as out of date. */
const REAL_VIEW_VERSION = 'v8';
const memory = new Map<string, string>();
const lastKey = (project: string, view: View) => `ceriga.realView:${project}:${view}`;
// A new design's draft id points at its saved project id once saved (a photo still being made lands there).
const aliases = new Map<string, string>();
const resolve = (project: string) => aliases.get(project) ?? project;
const ownKey = (project: string) => `ceriga.realView:${resolve(project)}:keys`;
const ownKeys = (project: string): string[] => { try { return JSON.parse(localStorage.getItem(ownKey(project)) ?? '[]'); } catch { return []; } };
const isDraft = (project: string) => resolve(project).startsWith('draft-');

/** Photos belong to one project: a new garment never reuses another project's photo, even for the same design. */
export function projectHasRealView(project: string, key: string) { return ownKeys(project).includes(key); }

/**
 * Whether a photo of exactly this design may be shown here. A saved project shows any photo of its exact design
 * (including ones made before photos were kept per project); a new, unsaved garment only shows its own.
 */
export function mayShowRealView(project: string, key: string) { return !isDraft(project) || projectHasRealView(project, key); }

/** Count a photo of this exact design as this project's own (so it is also its last photo for this side). */
export function claimRealView(project: string, view: View, key: string) {
  try { localStorage.setItem(lastKey(resolve(project), view), key); localStorage.setItem(ownKey(project), JSON.stringify([...new Set([...ownKeys(project), key])].slice(-40))); } catch { /* storage full */ }
}

/** A new design's photos move to its project once it is saved (the draft id becomes the project id). */
export function adoptRealViews(from: string, to: string) {
  if (from === to) return;
  const fromList = `ceriga.realView:${from}:keys`;
  try {
    const keys: string[] = JSON.parse(localStorage.getItem(fromList) ?? '[]');
    aliases.set(from, to);
    if (keys.length) localStorage.setItem(ownKey(to), JSON.stringify([...new Set([...ownKeys(to), ...keys])].slice(-40)));
    for (const view of ['front', 'back'] as View[]) { const last = localStorage.getItem(lastKey(from, view)); if (last) localStorage.setItem(lastKey(to, view), last); localStorage.removeItem(lastKey(from, view)); }
    localStorage.removeItem(fromList);
  } catch { aliases.set(from, to); /* storage unavailable: the project simply makes a fresh photo */ }
}

async function ownerId(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}
const storagePath = (uid: string, key: string) => `${uid}/real-view/${key}.jpg`;

/** The photo for this fingerprint, if one was made before (this session, or saved to the account). */
export async function findRealView(key: string): Promise<string | null> {
  const hit = memory.get(key);
  if (hit) return hit;
  const uid = await ownerId();
  if (!uid) return null;
  const { data, error } = await getSupabase().storage.from('project-images').createSignedUrl(storagePath(uid, key), 3600);
  if (error || !data?.signedUrl) return null;
  memory.set(key, data.signedUrl);
  return data.signedUrl;
}

/** The last photo made for this project side, even if the design has changed since. */
export async function lastRealView(project: string, view: View): Promise<{ key: string; url: string } | null> {
  const key = localStorage.getItem(lastKey(resolve(project), view));
  if (!key) return null;
  const url = await findRealView(key);
  return url ? { key, url } : null;
}

/** Keep a new photo: in memory now, and in the account's private storage so it survives reloads and devices. */
export async function keepRealView(project: string, view: View, key: string, image: string): Promise<void> {
  memory.set(key, image);
  try { localStorage.setItem(lastKey(resolve(project), view), key); localStorage.setItem(ownKey(project), JSON.stringify([...new Set([...ownKeys(project), key])].slice(-40))); } catch { /* storage full: still shown this session */ }
  const uid = await ownerId();
  if (!uid) return;
  const blob = await (await fetch(image)).blob();
  await getSupabase().storage.from('project-images').upload(storagePath(uid, key), blob, { upsert: true, contentType: blob.type || 'image/jpeg' }).catch(() => undefined);
}
