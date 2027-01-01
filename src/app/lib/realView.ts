import {isMaterial,materialNote} from './printMaterials';
import {decorationOf,FINISH_NOTES} from './artworkFinishes';
import {isFabricArtwork} from './artworkProduction';
import type { BuilderAssistantHost } from '../components/assistant/builderAdapter';
import { FABRIC_CONSTRUCTIONS } from '../data/fabricConstructions';
import { ribWidthMm } from '../data/ribWidth';
import { FABRIC_LIBRARY, fabricLookSummary, withLook, type FabricLook } from '../data/garmentFabrics';
import { screenColourName } from '../data/colourReferences';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';
import { TSHIRT_STITCH_OPTIONS, TSHIRT_STITCH_REGIONS, type TshirtStitching } from '../data/tshirtStitching';
import { normaliseStitchLines } from '../data/stitchLines';
import { LABEL_METHODS, LABEL_POSITIONS } from '../data/garmentLabels';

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
  'rib-wide': 'chunky sweater rib: broad raised vertical ribs with deep shadowed grooves between them, so bold that every single rib can be counted in a full-garment photo; never fine or smooth',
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
  return `${f.name} (${f.composition}, ${f.gsm} GSM, ${f.drape.toLowerCase()} drape, ${f.thickness.toLowerCase()} weight, ${f.structure.toLowerCase()}; real look: ${REAL_LOOK[f.textureType] ?? FABRIC_CONSTRUCTIONS[f.textureType].look ?? 'true to the fabric type'}${size ? `; ${size}` : ''})`;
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
  embellishment: 'embellishment: separate physical pieces fixed on top of the fabric, each with its own highlight and small shadow',
  'fabric treatment': 'fabric treatment: the garment fabric itself is changed, there is no ink or film on top',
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
  // Everything the customer sees on the garment, freehand drawing included.
  const all = host.artwork.read().elements;
  // A pattern or picture held inside a shape is part of that shape, not a print of its own.
  const heldBy = (e: Element) => e.clipToArtworkId ? all.find((other) => other.id === e.clipToArtworkId && !other.hidden) : undefined;
  const side = all.filter((e) => onSide(e, view) && !e.hidden && !e.tracingReference && !heldBy(e));
  const ordered = [...side.filter((e) => boxes[e.id]), ...side.filter((e) => !boxes[e.id])];
  return ordered.map((e) => {
    const made = decorationOf(e), methodName = made.method.toString();
    const method = METHOD_LOOK[methodName.toLowerCase().replace(/[-_]/g, ' ')] ?? methodName;
    const size = cm(e.width, e.artworkUnitsPerCm ?? e.textUnitsPerCm);
    const where = boxes[e.id] ? placement(boxes[e.id]) : '';
    const what = e.type === 'text' ? `text "${e.content.slice(0, 80)}"${e.fontFamily ? ` in ${e.fontFamily}` : ''}${e.color ? `, ${named(e.color)}` : ''}`
      : e.type === 'distress' ? 'distressed wear marks (real abrasion, thinning and fraying of the fabric, not a print)'
      : e.type === 'pattern' ? 'repeating pattern' : e.type === 'image' ? 'graphic / logo' : e.type === 'group' ? 'artwork group' : e.type;
    const finish=made.finish,looks=[...(e.textEffects??[]),...(e.shapeEffects??[])].filter(effect=>effect.enabled&&['chrome','metallic','rhinestone','neon','glow','extrude','bevel','halftone','gradient'].includes(effect.type)||isMaterial(effect.type)).map(effect=>(materialNote(effect.type)??effect.type.replace(/-/g,' '))),wear=[...(e.textEffects??[]),...(e.shapeEffects??[])].filter(effect=>effect.enabled&&['faded','distressed','cracked','vintage-print','rough-edges'].includes(effect.type));
    const localWear=e.inkWear?.length?`Locally painted ink wear: ${e.inkWear.map(stroke=>stroke.mode+' brush, strength '+stroke.strength+'%, radius '+Math.round(stroke.radius*100)+'% of artwork width').join('; ')}. Keep transparent worn patches and cracks exactly where shown in the artwork close-up.`:'';
    const wearNote=wear.length?'Printed ink wear (preserve actual gaps with garment fabric showing through, not opaque pale ink): '+wear.map(effect=>effect.type+' '+JSON.stringify(effect.settings)+'; strength '+effect.intensity+'%').join('; '):'';
    if (isFabricArtwork(e)) return { id: e.id, label: fabricPatternText(host, e) + `; ${METHOD_LOOK['fabric print']}`, closeUp: Boolean(boxes[e.id]) };
    if (e.type === 'customArea') return { id: e.id, label: [`colour-block area${e.customAreaName ? ` "${e.customAreaName}"` : ''}: a separate piece of fabric sewn in, exactly the shape drawn in the reference`, e.color ? named(e.color) : '', boxes[e.id] ? placement(boxes[e.id]) : ''].filter(Boolean).join('; '), closeUp: Boolean(boxes[e.id]) };
    const fills = all.filter((inner) => !inner.hidden && heldBy(inner)?.id === e.id).map((inner) => [String(inner.patternSourceName || (inner.type === 'image' ? 'picture' : 'pattern')).replace(/[-_]/g, ' '), [...new Set([inner.patternGround, ...(inner.patternColors ?? [])].filter((c): c is string => Boolean(c)))].map(named).join(', ')].filter(Boolean).join(' in '));
    const label = [what, fills.length ? `filled with ${fills.join(' and ')}, printed as part of it` : '', where, size ? `about ${size} wide` : '', e.type === 'distress' ? '' : method,finish?`${finish.type}${finish.style?' / '+finish.style:''}: ${FINISH_NOTES[finish.type]}`:'',looks.length?`look: ${looks.join(', ')}`:'',wearNote,localWear].filter(Boolean).join('; ');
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

type Detail = { name?: string; type?: string; variant?: string; view?: string; x?: number; y?: number; scale?: number; rotation?: number; colour?: string; stitch?: string; hardware?: string; hidden?: boolean;
  cord?: Record<string, unknown>; patch?: { material?: string; shape?: string; text?: string; textFont?: string; textColour?: string; textMethod?: string; finish?: string; edgeStyle?: string; hasArtwork?: boolean; text2?: string; emblem?: string; cutToDesign?: boolean; plating?: string; surface?: string };
  zip?: { type?: string; pullMaterial?: string; ownPull?: string; zipPullStyle?: string; zipPullColor?: string; zipPullScale?: number; zipSliderPosition?: number; zipTeethColor?: string } };
const ZIP_WORDS: Record<string, string> = {
  metal: 'metal zip: many small separate stamped metal teeth, each about 1.5 mm, clamped to the cord edge of the tape and interlocking where closed',
  polished: 'heavy polished metal zip: rounded, mirror-polished metal teeth about 2 mm each, with crisp studio reflections',
  moulded: 'chunky moulded plastic zip: evenly spaced matte plastic teeth about 2.5 mm each',
  coil: 'nylon coil zip: a fine continuous spiral coil sewn to the tape, teeth barely separate',
  reverse: 'reversed coil zip: flat woven tape on the front, no teeth showing',
  waterproof: 'waterproof zip: smooth rubbery coated tape meeting in a thin line over the teeth',
  crystal: 'rhinestone zip: real cut-glass stones in small metal claw settings along the tape, each with facets and its own sparkle',
  concealed: 'concealed zip, only a seam shows',
};
const words = (v: unknown) => String(v).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
/** Small settings objects in plain words; colours named. Skips empty and internal values. */
const settingsText = (o: Record<string, unknown> | undefined) => Object.entries(o ?? {}).filter(([k, v]) => v !== undefined && v !== null && v !== '' && typeof v !== 'object' && !/id$|seed|version/i.test(k))
  .map(([k, v]) => /cm$/i.test(k) && typeof v === 'number' ? `${words(k.replace(/cm$/i, ''))} ${v} cm` : `${words(k)} ${typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? named(v) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : words(v)}`).join(', ');
const across = (x?: number) => typeof x !== 'number' ? '' : x < .4 ? 'left of centre as seen in the picture' : x > .6 ? 'right of centre as seen in the picture' : 'centred';
/** Every detail (pockets, zips, drawcords, patches, plackets, trims) with where it sits, its size and every colour. */
function detailText(d: Detail) {
  const where = typeof d.x === 'number' && typeof d.y === 'number' ? `${across(d.x)}, about ${Math.round(d.y * 100)}% of the way down` : '';
  const patch = d.patch ? `patch: ${[d.patch.material, d.patch.cutToDesign ? 'cut to the outline of its design' : d.patch.shape && `${d.patch.shape === 'custom' ? 'custom outline exactly as drawn,' : words(d.patch.shape)} shape`, d.patch.plating && `${named(d.patch.plating)} plating${d.patch.surface ? `, ${d.patch.surface}` : ''}`, d.patch.emblem && `${d.patch.emblem} emblem as drawn`, d.patch.edgeStyle && `${words(d.patch.edgeStyle)} edge`, d.patch.finish, d.patch.text && `text "${d.patch.text.slice(0, 60)}"${d.patch.textFont ? ` in ${d.patch.textFont}` : ''}${d.patch.textColour ? ` ${named(d.patch.textColour)}` : ''}${d.patch.textMethod ? ` (${words(d.patch.textMethod)})` : ''}`, d.patch.text2 && `second line "${d.patch.text2.slice(0, 60)}"`, d.patch.hasArtwork && 'with artwork as drawn'].filter(Boolean).join(', ')}` : '';
  const zip = d.zip ? `zip: ${[d.zip.type && `${ZIP_WORDS[d.zip.type] ?? words(d.zip.type)}`, d.zip.pullMaterial && `pull made of ${words(d.zip.pullMaterial)}${/^(metal|brushed|antique|matte)$/.test(d.zip.pullMaterial) ? ' metal' : ''}`, d.zip.ownPull ? 'custom-shaped pull shaped as drawn' : d.zip.zipPullStyle && `${words(d.zip.zipPullStyle)} pull`, d.zip.zipPullColor && `pull ${named(d.zip.zipPullColor)}`, d.zip.zipTeethColor && `teeth ${named(d.zip.zipTeethColor)}`, typeof d.zip.zipSliderPosition === 'number' && `slider ${Math.round(d.zip.zipSliderPosition * 100)}% along; open and closed exactly as far as the reference shows`, 'on woven cotton-polyester tape sewn into the garment with a row of topstitching'].filter(Boolean).join(', ')}` : '';
  return [`${d.name ?? d.type ?? 'detail'}${d.variant ? ` (${words(d.variant)})` : ''}`, where, typeof d.scale === 'number' && d.scale !== 1 ? `${Math.round(d.scale * 100)}% of standard size` : '', d.rotation ? `rotated ${Math.round(d.rotation)}°` : '',
    d.colour && `fabric ${named(d.colour)}`, d.stitch && `stitching ${named(d.stitch)}`, d.hardware && `hardware (eyelets, rivets, snaps, aglets) ${named(d.hardware)}`, d.cord && `drawcord ${settingsText(d.cord)}`, patch, zip].filter(Boolean).join('; ');
}
const STITCH_NAME = Object.fromEntries(TSHIRT_STITCH_OPTIONS.map((o) => [o.value, o.label])) as Record<string, string>;
function stitchingText(st: TshirtStitching | undefined, thread?: string) {
  if (st?.hidden) return 'No visible stitching anywhere on the outside of the garment: hide every stitch row (seams are still sewn, just not visible).';
  type Row = { style?: string; color?: string; thread?: string; spacingMm?: number };
  const one = (label: string, r?: Row) => r?.style ? `${label}: ${STITCH_NAME[r.style] ?? r.style}${r.color ? ` ${named(r.color)}` : ''}${r.thread ? `, ${r.thread} thread` : ''}${r.spacingMm ? `, rows ${r.spacingMm} mm apart` : ''}` : '';
  const lines = normaliseStitchLines(st?.lines).filter(line => !line.hidden).length;
  const rows = [one('All seams', st?.global as Row | undefined), ...Object.entries(TSHIRT_STITCH_REGIONS).filter(([region]) => !/^(hood|hoodSeam|pocket)$/.test(region) || st?.added?.some(id => id === region)).map(([region, label]) => one(label, (st as Record<string, Row> | undefined)?.[region]))].filter(Boolean);
  return [thread ? `Stitching thread: ${named(thread)}.` : '', rows.length ? `Stitching by seam (show exactly this type and number of rows): ${rows.join('; ')}.` : '', lines ? `${lines} decorative stitched line${lines > 1 ? 's' : ''} exactly where the drawing shows.` : ''].filter(Boolean).join(' ');
}
/** Labels that can be seen on the outside of this side (and the neck label through the neck opening). */
function visibleLabels(host: Host, view: View) {
  const outside = new Set(['neck-outside', 'sleeve-left', 'sleeve-right', 'seam-left', 'seam-right', 'hem', 'hand']);
  let labels: { name?: string; position: string; exteriorView?: string; method: string; widthMm: number; heightMm: number; background: string; foreground: string; brand?: string; fold?: string }[] = [];
  try { labels = (host.labels?.read().labels ?? []) as typeof labels; } catch { return []; }
  return labels.filter((l) => outside.has(l.position) ? (l.exteriorView ?? 'back') === view || l.position === 'hand' : view === 'front' && l.position.startsWith('neck-'))
    .map((l) => `${LABEL_POSITIONS[l.position as keyof typeof LABEL_POSITIONS] ?? l.position}${outside.has(l.position) ? '' : ' (only the top edge may show through the neck opening)'}: ${LABEL_METHODS[l.method as keyof typeof LABEL_METHODS] ?? l.method} label ${Math.round(l.widthMm)} × ${Math.round(l.heightMm)} mm, ${named(l.background)} with ${named(l.foreground)} text${l.brand ? ` "${l.brand.slice(0, 40)}"` : ''}`);
}

/** Everything about the garment that a picture of the mockup cannot fully show, in plain production language. */
export function buildRealViewBrief(host: Host, view: View, boxes: Record<string, Box> = {}): string {
  const g = host.garment, lines: string[] = [];
  lines.push('Fabric texture in the reference drawing is schematic and not to scale; use the real look and the exact sizes described here (the designer set them).');
  const uploaded = g.uploaded, type = uploaded ? uploaded.type.replace(/[-_]/g, ' ') : g.type;
  if (uploaded) lines.push(`Garment: ${type}${uploaded.description ? ` (${uploaded.description.slice(0, 120)})` : ''}${uploaded.fit ? `, ${uploaded.fit.slice(0, 80)}` : ''}. Its shape is exactly the one drawn in the reference.`);
  else lines.push(`Garment: ${type}${g.fit ? `, ${g.fit} fit` : ''}${g.colourName ? `, colourway "${g.colourName}"` : ''}.`);
  const controls = (g.controls ?? {}) as { proportions?: { width_percent?: number; body_crop_percent?: number }; interior?: string; neck_finish?: unknown; stitching?: TshirtStitching; hems?: { id: string; label?: string; settings?: Record<string, unknown> }[] };
  const prop = controls.proportions;
  if (prop?.width_percent || prop?.body_crop_percent) lines.push(`Proportions as drawn: body ${prop.width_percent ? `${prop.width_percent > 0 ? 'wider' : 'narrower'} by ${Math.abs(prop.width_percent)}%` : 'standard width'}${prop.body_crop_percent ? `, body length cropped ${prop.body_crop_percent}%` : ''}.`);
  // Silhouette first, spelled out, so the photo always keeps the chosen fit and shoulder type.
  const shoulder = g.options.find((o) => /shoulder|sleeve construction/i.test(o.key + ' ' + o.label));
  const silhouette = uploaded ? [] : [FIT_LOOK[(g.fit ?? '').toLowerCase()], shoulder ? SHOULDER_LOOK[shoulder.current] : ''].filter(Boolean);
  if (silhouette.length) lines.push(`Silhouette (must match exactly, as drawn in the reference): ${silhouette.join('; ')}.`);
  const choices = g.options.map((o) => `${o.label}: ${o.choices.find((c) => c.id === o.current)?.label ?? o.current}`).filter((t) => !/: $/.test(t));
  if (choices.length) lines.push(`Construction: ${choices.join('; ')}.`);
  const size = g.baseSize, sized = g.measurements.map((m) => m.values?.[size] ? `${m.label} ${m.values[size]} ${g.unit}` : '').filter(Boolean);
  if (sized.length > 16) sized.length = 16;
  // An uploaded garment only has the stand-in type's default sizes, which say nothing about it.
  if (sized.length && !uploaded) lines.push(`Size ${size.toUpperCase()} measurements (keep these proportions): ${sized.join(', ')}.`);

  const looks = host.garment.fabricLooks;
  const main = fabricText(g.fabricDefault, looks);
  if (main) lines.push(`Main fabric: ${main}.`);
  else if (uploaded?.material) lines.push(`Material: ${uploaded.material.slice(0, 200)}.`);
  const byLabel = new Map(g.parts.map((p) => [p.id, p.label]));
  const fabricParts = Object.entries(g.fabricAssignments).filter(([, id]) => id && id !== g.fabricDefault).map(([part, id]) => `${byLabel.get(part) ?? part} in ${fabricText(id, looks) || id}`);
  if (fabricParts.length) lines.push(`Other fabrics: ${fabricParts.join('; ')}.`);
  const ribs = Object.entries(host.garment.ribWidths ?? {}).filter(([part]) => byLabel.has(part));
  if (ribs.length) lines.push(`Rib width (REQUIRED: the photo must show this exact rib size, not a finer one): ${ribs.map(([part, pitch]) => `${byLabel.get(part)} ${pitch >= 22 ? 'very chunky, broad ribs with deep grooves' : pitch >= 15 ? 'wide, bold ribs with deep grooves' : pitch >= 9 ? 'medium, clearly visible ribs' : 'fine ribs'}, each about ${ribWidthMm(pitch)} mm across`).join('; ')}.`);
  const inside = fabricText(controls.interior, looks);
  if (inside) lines.push(`Inside of the garment (visible in the hood, neck opening, cuffs and anywhere the inside shows): ${inside}.`);

  if (!uploaded || g.parts.some((p) => !g.partColours[p.id])) lines.push(`Main colour: ${named(g.primary)}.`);
  // Every part, including ones in the main colour: otherwise e.g. navy cuffs on cream sleeves get painted cream.
  const patterned = patternedParts(host, view);
  const everyPart = g.parts.map((p) => patterned.has(p.id) || patterned.has('*') ? `${p.label} PATTERNED FABRIC (see Patterned parts; not a plain colour)` : `${p.label} ${named(g.partColours[p.id] || g.primary)}${!g.fabricAssignments[p.id] && /cuff|rib|waistband|hem band|collar band/i.test(p.label) ? ' (rib knit)' : ''}`);
  if (everyPart.length) lines.push(`Colour of every part (each one exactly): ${everyPart.join('; ')}.`);
  if (patterned.size) lines.push(`Patterned parts (REQUIRED: show the pattern clearly wherever the part is visible, including inside the hood and other linings; never replace it with a plain colour):\n${[...patterned.values()].map((t) => `- ${t}`).join('\n')}`);
  const stitches = stitchingText(controls.stitching ?? (g.controls as { stitching?: TshirtStitching } | undefined)?.stitching, g.stitching);
  if (stitches) lines.push(stitches);
  const sewn = uploaded?.stitches;
  if (sewn?.visible === false) lines.push('Stitching: no visible stitching on the outside.');
  else if (sewn?.style) lines.push(`Stitching: ${(STITCH_NAME[sewn.style] ?? words(sewn.style)).toLowerCase()} along the seams and hems drawn${sewn.color ? ` in ${named(sewn.color)} thread` : ''}: real sewing thread pulled into the cloth, stitches about 3 mm long, not a drawn line.`);
  if (controls.neck_finish && typeof controls.neck_finish === 'object') { const t = settingsText(controls.neck_finish as Record<string, unknown>); if (t) lines.push(`Neck finish: ${t}.`); }
  else if (typeof controls.neck_finish === 'string') lines.push(`Neck finish: ${words(controls.neck_finish)}.`);
  const finishes = (controls.hems ?? []).map((h) => { const t = settingsText(h.settings); return t ? `${h.label ?? h.id}: ${t}` : ''; }).filter(Boolean);
  if (finishes.length) lines.push(`Hems, cuffs and bands (construction, depth, finish): ${finishes.join('; ')}.`);

  const w = g.wash;
  if (w?.type && w.type !== 'none') lines.push(`Wash / finish: ${w.type.replace(/-/g, ' ')}${w.placement ? `, placed ${w.placement.replace(/-/g, ' ')}` : ''}${typeof w.intensity === 'number' ? `, intensity ${w.intensity}%` : ''}${w.colour ? `, tint ${named(w.colour)}` : ''}. Make the fading, wear and colour variation look like a real garment wash, not a filter.`);

  const details = (Array.isArray(g.details) ? g.details as Detail[] : []).filter((d) => !d.hidden && (d.view ?? 'front') === view);
  lines.push(details.length ? `Details on this side (pockets, zips, drawcords, patches, trims). The reference fixes where each one sits, its size, shape and colour; its material must look real, not drawn:\n${details.map((d) => `- ${detailText(d)}`).join('\n')}` : 'No added details (pockets, zips, patches, trims) on this side beyond the garment construction.');
  const cut = (host.garment.panelOpenings ?? []).filter((o) => o.view === view);
  if (cut.length) lines.push(`REQUIRED cut-out openings: real holes cut through the cloth with neatly finished edges, showing the inside of the garment (its inner back) through them, never a sewn-on patch or a darker panel: ${cut.map((o) => `${o.label}, ${across(o.x)}, about ${Math.round(o.y * 100)}% of the way down, ${Math.round(o.width * 100)}% of the garment's width across, shaped exactly as drawn`).join('; ')}.`);
  const tags = visibleLabels(host, view);
  if (tags.length) lines.push(`Labels that show on this side: ${tags.join('; ')}.`);

  const hems=(g.controls as {hems?:{id:string;label?:string;edge_wear?:{at:number;radius:number;depth:number;fray:number}[];settings?:{construction?:string;distressAmount?:number;distressDepth?:number;frayAmount?:number}}[]}|undefined)?.hems??[];
  const damaged=hems.filter(hem=>hem.edge_wear?.length||hem.settings?.construction==='distressed');
  if(damaged.length)lines.push('REQUIRED fabric edge damage — do not clean, heal, straighten or sew these edges closed: '+damaged.map(hem=>`${hem.label??hem.id}: ${hem.edge_wear?.length?hem.edge_wear.map(mark=>`tear at ${Math.round(mark.at*100)}% across, width ${Math.round(mark.radius*200)}%, depth ${Math.round(mark.depth*100)}% of band, loose fibres ${mark.fray}%`).join('; '):`whole-edge distress, depth ${hem.settings?.distressDepth??65}%, loose fibres ${hem.settings?.frayAmount??75}%`}`).join(' | ')+'. Preserve the rest of each band and its elastic/rib structure. Distress is missing fabric and hanging threads, not decorative print or measurement lines.');
  const prints = realViewPrints(host, view, boxes);
  lines.push(prints.length
    ? `REQUIRED: ${prints.length} ${prints.length === 1 ? 'piece' : 'pieces'} of artwork on this side. Every one must be clearly visible in the photo, exactly as placed in the reference (same position, size, wording, colours and orientation); a photo without them is wrong:\n${prints.map((p, i) => `- ${p.label}${p.closeUp ? ` (close-up: reference image ${i + 2})` : ''}`).join('\n')}`
    : 'No prints or artwork on this side: keep it plain.');

  const notes = Object.entries(g.notes ?? {}).map(([k, v]) => `${k}: ${v}`).slice(0, 10);
  if (notes.length) lines.push(`Designer notes: ${notes.join('; ')}.`);
  // The server keeps the first 6000 characters. Drop the least important lines first so prints and details are never cut off.
  for (const start of ['Labels that show', 'Proportions as drawn', 'Neck finish', 'Hems, cuffs and bands', 'Size ', 'Stitching', 'Inside of the garment', 'Fabric texture']) {
    if (lines.join('\n').length <= 5900) break;
    const at = lines.findIndex((l) => l.startsWith(start));
    if (at >= 0) lines.splice(at, 1);
  }
  return lines.join('\n').slice(0, 5900);
}

/** Fingerprint of everything that changes how this side looks. */
export async function realViewKey(host: Host, view: View, brief: string): Promise<string> {
  const side = host.artwork.read().elements.filter((e) => (e.side ?? 'front') === view);
  const data = new TextEncoder().encode(REAL_VIEW_VERSION + view + brief + '\u0000' + JSON.stringify(side));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Bump when the brief or prompt improves, so older photos show as out of date. */
const REAL_VIEW_VERSION = 'v12';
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
  if (error || !data?.signedUrl || data.signedUrl.endsWith('undefined')) return null;
  memory.set(key, data.signedUrl);
  return data.signedUrl;
}

/** Forgets an address that no longer opens, so the photo is fetched again. */
export const forgetRealView = (key: string) => { memory.delete(key); };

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
