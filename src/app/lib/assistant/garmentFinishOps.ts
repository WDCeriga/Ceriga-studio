import { defaultGarmentWash, type GarmentWash } from '../../data/garmentWash';
import { applyWashEdit, type WashEdit } from '../../data/washEdit';
import { FADE_LOOKS, newFade, normaliseFades, type FadeLook, type GarmentFade } from '../../data/garmentFades';
import { applyWashLook, WASH_LOOKS, type WashLookKind } from '../../data/washLooks';
import { applyStitchLook, STITCH_LOOKS } from '../../data/stitchLooks';
import { MAX_STITCH_LINES, normaliseStitchLines, type StitchLine } from '../../data/stitchLines';
import { TSHIRT_STITCH_REGIONS, updateStitchSettings, type StitchRegion, type StitchSettings, type TshirtStitching } from '../../data/tshirtStitching';

/** Ceriga AI's washes, fades and stitching: the same saved data and looks the Wash & finish and Stitching pages edit. */
type Args = Record<string, unknown>;
const number = (value: unknown) => typeof value === 'number' ? value : undefined;
const flag = (value: unknown) => typeof value === 'boolean' ? value : undefined;
const defined = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;

export type WashRequest = Partial<WashEdit> & { look?: string; print_fade?: number; thread_fade?: number };
export function editWash(current: GarmentWash | undefined, args: WashRequest, kind: WashLookKind): GarmentWash {
  const { look, print_fade, thread_fade, ...wash } = args;
  let next = current ?? defaultGarmentWash();
  if (look && !WASH_LOOKS.some(item => item.id === look)) throw new Error(`Wash look must be one of ${WASH_LOOKS.map(item => item.id).join(', ')}.`);
  if (look) next = applyWashLook(look, next, kind);
  if (Object.keys(wash).length) next = applyWashEdit(next, { ...wash, type: wash.type ?? next.type });
  // Taking the wash off takes its placed fades off too, unless the same request sets a look.
  if (args.type === 'none' && !look) next = { ...next, fades: [], printFade: 0, threadFade: 0 };
  return { ...next, ...defined({ printFade: number(print_fade), threadFade: number(thread_fade) }) };
}

export function editPlacedFade(current: GarmentWash | undefined, args: Args): { wash: GarmentWash; id?: string } {
  const wash = current ?? defaultGarmentWash(), fades = normaliseFades(wash.fades), action = String(args.action), fade = fades.find(item => item.id === args.id);
  if (action !== 'add' && !fade) throw new Error(fades.length ? `Choose a placed fade id: ${fades.map(item => `${item.id} (${FADE_LOOKS[item.look].name})`).join(', ')}.` : 'This garment has no placed fades yet.');
  if (action === 'remove') return { wash: { ...wash, fades: fades.filter(item => item !== fade) } };
  if (action === 'add' && !args.look) throw new Error('Choose a fade look.');
  const patch = defined({ look: args.look as FadeLook | undefined, view: args.view as GarmentFade['view'] | undefined, x: number(args.x), y: number(args.y), width: number(args.width), height: number(args.height), rotation: number(args.rotation),
    strength: number(args.strength), softness: number(args.softness), detail: number(args.detail), seed: number(args.seed), colours: args.colours as string[] | undefined, pattern: args.pattern as GarmentFade['pattern'] | undefined, mirror: flag(args.mirror), hidden: flag(args.hidden), parts: args.parts as string[] | undefined });
  if (action === 'update' && !Object.keys(patch).length) throw new Error('Provide a fade setting to change.');
  const { look: _look, view: _view, ...rest } = patch;
  const next = action === 'add' ? { ...newFade(args.look as FadeLook, (args.view as GarmentFade['view']) ?? 'front', number(args.seed) ?? 17 + fades.length * 13), ...rest, ...(args.view ? { view: args.view as GarmentFade['view'] } : {}) } : { ...fade!, ...patch };
  if (action === 'add' && fades.length >= 24) throw new Error('A garment can hold 24 placed fades. Change or remove one instead.');
  return { wash: { ...wash, fades: normaliseFades(action === 'add' ? [...fades, next] : fades.map(item => item === fade ? next : item)) }, id: next.id };
}

/** One stitch setup from the AI's words. `second_colour: none` goes back to one colour. */
export function stitchPatch(args: Args): StitchSettings {
  return { ...defined({ style: args.style as StitchSettings['style'], thread: args.thread as StitchSettings['thread'], material: args.material as StitchSettings['material'], color: args.colour as string | undefined, spacingMm: number(args.spacing_mm), density: number(args.density) ?? (args.style === 'sashiko' ? 6 : undefined), pipingWidthMm: number(args.piping_width_mm),
    weight: number(args.thickness), sheen: args.sheen as StitchSettings['sheen'], bartacks: flag(args.bartacks), looseEnds: flag(args.loose_ends), notes: typeof args.notes === 'string' ? args.notes : undefined }),
    ...(typeof args.second_colour === 'string' ? { color2: args.second_colour === 'none' ? undefined : args.second_colour } : {}) };
}

export function editStitching(current: TshirtStitching | undefined, args: Args, seams: { native: StitchRegion[]; extra: StitchRegion[] }, darkFabric: boolean): TshirtStitching {
  const all = args.region === 'all', region = args.region as StitchRegion, here = [...seams.native, ...seams.extra];
  if (!all && !here.includes(region)) throw new Error(`This garment has stitching on: ${here.map(id => `${id} (${TSHIRT_STITCH_REGIONS[id]})`).join(', ') || 'no seams in this view'}. Draw a line with edit_stitch_line for anywhere else.`);
  if (args.look && !STITCH_LOOKS.some(item => item.id === args.look)) throw new Error(`Stitch look must be one of ${STITCH_LOOKS.map(item => item.id).join(', ')}.`);
  let next: TshirtStitching = current ?? {};
  if (args.look) next = applyStitchLook(String(args.look), next, darkFabric);
  const patch = stitchPatch(args), show = flag(args.show);
  const seam = (base: TshirtStitching, on: boolean): TshirtStitching => seams.extra.includes(region) ? { ...base, added: on ? [...new Set([...base.added ?? [], region])] : (base.added ?? []).filter(id => id !== region) } : base;
  if (!Object.keys(patch).length && show === undefined && !args.look) throw new Error('Provide a stitch setting to change.');
  if (Object.keys(patch).length) {
    next = updateStitchSettings(next, patch, all ? 'bottom' : region, all);
    if (patch.style && patch.style !== 'none') next = { ...next, hidden: false };
    if (!all) next = seam(next, patch.style !== 'none');
  }
  if (show === undefined) return next;
  if (all) return { ...next, hidden: !show };
  if (seams.extra.includes(region)) return { ...seam(next, show), ...(show ? { hidden: false } : {}) };
  const usual = next.global?.style && next.global.style !== 'none' ? next.global.style : 'standard';
  return { ...updateStitchSettings(next, { style: show ? patch.style ?? usual : 'none' }, region, false), ...(show ? { hidden: false } : {}) };
}

export function editStitchLine(current: TshirtStitching | undefined, args: Args, usual: StitchSettings | undefined): { stitching: TshirtStitching; id?: string } {
  const settings = current ?? {}, lines = normaliseStitchLines(settings.lines), action = String(args.action), line = lines.find(item => item.id === args.id);
  if (action !== 'add' && !line) throw new Error(lines.length ? `Choose a drawn line id: ${lines.map(item => item.id).join(', ')}.` : 'Nothing has been drawn in thread yet.');
  if (action === 'remove') return { stitching: { ...settings, lines: lines.filter(item => item !== line) } };
  const points = args.points as StitchLine['points'] | undefined;
  if (action === 'add' && (!points || points.length < 2)) throw new Error('Give at least two points for the line.');
  if (points && points.length < 2) throw new Error('A line needs at least two points.');
  if (action !== 'update' && lines.length >= MAX_STITCH_LINES) throw new Error(`A garment can hold ${MAX_STITCH_LINES} drawn lines.`);
  const { notes: _notes, ...start } = line?.settings ?? usual ?? {}, patch = stitchPatch(args);
  const next: StitchLine = { ...(line ?? { view: 'front' as const, points: [] }), id: action === 'update' ? line!.id : crypto.randomUUID(), ...defined({ view: args.view as StitchLine['view'] | undefined, points, closed: flag(args.closed), straight: flag(args.straight), mirror: flag(args.mirror), hidden: flag(args.hidden) }),
    settings: { ...(action === 'update' ? line!.settings : start), ...patch, ...(action === 'add' && (!patch.style && (!start.style || start.style === 'none')) ? { style: 'standard' as const } : {}) } } as StitchLine;
  return { stitching: { ...settings, hidden: false, lines: normaliseStitchLines(action === 'update' ? lines.map(item => item === line ? next : item) : [...lines, next]) }, id: next.id };
}

/** What the AI reads before changing any of this. No uploaded reference pictures. */
export const washState = (wash: GarmentWash) => ({ type: wash.type, placement: wash.placement, intensity: wash.intensity, blend: wash.blend, spread: wash.spread, softness: wash.softness, contrast: wash.contrast, noise_scale: wash.noiseScale, tone: wash.tone, seed: wash.seed, colour: wash.colour,
  print_fade: wash.printFade ?? 0, thread_fade: wash.threadFade ?? 0, placed_fades: normaliseFades(wash.fades) });
