import type { BuilderAssistantHost } from '../components/assistant/builderAdapter';
import { FABRIC_LIBRARY } from '../data/garmentFabrics';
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
const fabricText = (id?: string) => {
  const f = FABRIC_LIBRARY.find((x) => x.id === id);
  return f ? `${f.name} (${f.composition}, ${f.gsm} GSM, ${f.drape.toLowerCase()} drape, ${f.thickness.toLowerCase()} weight, ${f.structure.toLowerCase()})` : '';
};
const cm = (v: number, perCm?: number) => (perCm ? `${(v / perCm).toFixed(1)} cm` : '');

/** Everything about the garment that a picture of the mockup cannot fully show, in plain production language. */
export function buildRealViewBrief(host: Host, view: View): string {
  const g = host.garment, lines: string[] = [];
  lines.push(`Garment: ${g.type}${g.fit ? `, ${g.fit} fit` : ''}.`);
  const choices = g.options.map((o) => `${o.label}: ${o.choices.find((c) => c.id === o.current)?.label ?? o.current}`).filter((t) => !/: $/.test(t));
  if (choices.length) lines.push(`Construction: ${choices.join('; ')}.`);
  const size = g.baseSize, sized = g.measurements.map((m) => m.values?.[size] ? `${m.label} ${m.values[size]} ${g.unit}` : '').filter(Boolean).slice(0, 10);
  if (sized.length) lines.push(`Size ${size.toUpperCase()} measurements (keep these proportions): ${sized.join(', ')}.`);

  const main = fabricText(g.fabricDefault);
  if (main) lines.push(`Main fabric: ${main}.`);
  const byLabel = new Map(g.parts.map((p) => [p.id, p.label]));
  const fabricParts = Object.entries(g.fabricAssignments).filter(([, id]) => id && id !== g.fabricDefault).map(([part, id]) => `${byLabel.get(part) ?? part} in ${fabricText(id) || id}`);
  if (fabricParts.length) lines.push(`Other fabrics: ${fabricParts.join('; ')}.`);

  lines.push(`Main colour: ${named(g.primary)}.`);
  const partColours = Object.entries(g.partColours).filter(([, hex]) => hex && hex.toUpperCase() !== g.primary?.toUpperCase()).map(([part, hex]) => `${byLabel.get(part) ?? part} ${named(hex)}`);
  if (partColours.length) lines.push(`Part colours: ${partColours.join('; ')}.`);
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
  const data = new TextEncoder().encode(brief + '\u0000' + JSON.stringify(side));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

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
