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
export function buildRealViewBrief(host: Host, view: View): string {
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
  const everyPart = g.parts.map((p) => `${p.label} ${named(g.partColours[p.id] || g.primary)}${!g.fabricAssignments[p.id] && /cuff|rib|waistband|hem band|collar band/i.test(p.label) ? ' (rib knit)' : ''}`);
  if (everyPart.length) lines.push(`Colour of every part (each one exactly): ${everyPart.join('; ')}.`);
  if (g.stitching) lines.push(`Stitching thread: ${named(g.stitching)}.`);

  const w = g.wash;
  if (w?.type && w.type !== 'none') lines.push(`Wash / finish: ${w.type.replace(/-/g, ' ')}${w.placement ? `, placed ${w.placement.replace(/-/g, ' ')}` : ''}${typeof w.intensity === 'number' ? `, intensity ${w.intensity}%` : ''}${w.colour ? `, tint ${named(w.colour)}` : ''}. Make the fading, wear and colour variation look like a real garment wash, not a filter.`);

  const details = (Array.isArray(g.details) ? g.details as { name?: string; type?: string; variant?: string; view?: string; colour?: string }[] : []).filter((d) => (d.view ?? 'front') === view);
  if (details.length) lines.push(`Details on this side: ${details.map((d) => [d.name ?? d.type, d.variant, d.colour ? named(d.colour) : ''].filter(Boolean).join(' ')).join('; ')}.`);

  const { elements } = host.artwork.read();
  const side = elements.filter((e) => (e.side ?? 'front') === view && e.type !== 'customArea' && !e.sketchOnly);
  const prints = side.map((e) => {
    const method = (e.printMethod ?? 'screen print').replace(/[-_]/g, ' ');
    const size = cm(e.width, e.artworkUnitsPerCm ?? e.textUnitsPerCm);
    if (e.type === 'text') return `text "${e.content.slice(0, 80)}"${e.fontFamily ? ` in ${e.fontFamily}` : ''}${e.color ? `, ${named(e.color)}` : ''}, ${method}${size ? `, about ${size} wide` : ''}`;
    if (e.type === 'distress') return 'distressed wear marks (real abrasion and thinning of the fabric)';
    if (e.type === 'pattern') return `all-over pattern, ${method}`;
    return `${e.type === 'image' ? 'graphic' : e.type}, ${method}${size ? `, about ${size} wide` : ''}`;
  });
  lines.push(prints.length
    ? `Prints and artwork on this side (exactly as placed in the reference): ${prints.join('; ')}. Screen and plastisol prints sit slightly raised with a soft sheen; DTG and water-based prints soak into the fabric; embroidery shows raised thread stitches; puff prints are raised and rounded.`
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
const REAL_VIEW_VERSION = 'v4';
const memory = new Map<string, string>();
const lastKey = (project: string, view: View) => `ceriga.realView:${project}:${view}`;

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
  const key = localStorage.getItem(lastKey(project, view));
  if (!key) return null;
  const url = await findRealView(key);
  return url ? { key, url } : null;
}

/** Keep a new photo: in memory now, and in the account's private storage so it survives reloads and devices. */
export async function keepRealView(project: string, view: View, key: string, image: string): Promise<void> {
  memory.set(key, image);
  try { localStorage.setItem(lastKey(project, view), key); } catch { /* storage full: still shown this session */ }
  const uid = await ownerId();
  if (!uid) return;
  const blob = await (await fetch(image)).blob();
  await getSupabase().storage.from('project-images').upload(storagePath(uid, key), blob, { upsert: true, contentType: blob.type || 'image/jpeg' }).catch(() => undefined);
}
