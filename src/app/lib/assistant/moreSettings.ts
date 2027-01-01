import type { GarmentDetail } from '../../data/garmentDetails';
import type { GarmentLabel } from '../../data/garmentLabels';
import type { PackagingDesign } from '../../data/packaging';
import { patchAttachments, patchEdges, patchTextMethods, patchSettings, PATCH_STITCHES, type PatchSettings } from '../../data/garmentPatches';
import { ZIP_TEETH, ZIP_PULL_MATERIALS } from '../../data/zipLook';
import { FASTENER_SIZE } from '../../data/importedFlaps';

/**
 * Every remaining control a person has, so Ceriga AI is never short of one.
 * The AI reads an item's settings with what each accepts, then changes them by name.
 * To give the AI a new control, add one line here: nothing has to change on the server.
 */
export type Rule = readonly [number, number] | readonly string[] | 'colour' | 'yes/no' | 'text';
export type Rules = Record<string, Rule>;
const isRange = (rule: Rule): rule is readonly [number, number] => Array.isArray(rule) && typeof rule[0] === 'number';

export const TRIM_RULES: Rules = { name: 'text', hidden: 'yes/no', fill: 'colour', outline: 'colour', stitch: 'colour', hardware: 'colour', scale: [.1, 6], scaleX: [.1, 6], scaleY: [.1, 6], lockProportions: 'yes/no', rotation: [-360, 360], flipX: 'yes/no', flipY: 'yes/no' };
export const ZIP_RULES: Rules = { zipTeeth: ZIP_TEETH.map(item => item.id), zipPullMaterial: ZIP_PULL_MATERIALS.map(item => item.id), zipPullSide: ['left', 'center', 'right'], zipPullColor: 'colour', zipPullScale: [.5, 1.25], zipSliderPosition: [0, 1], zipBottomOpening: [0, .9], zipSliderColor: 'colour', zipSliderScale: [.5, 1.25], zipTeethColor: 'colour', zipHardwareScale: [.1, 3] };
export const BUTTON_ROW_RULES: Rules = { hole: ['vertical', 'horizontal'], over: ['left', 'right'], placket: ['classic', 'clean', 'hidden', 'ribbed', 'piped'], end: ['square', 'point', 'box'], colour: 'colour', piping: 'colour', size: [.5, 1.35] };
const percent = [-100, 100] as const;
export const patchRules = (settings: PatchSettings): Rules => ({
  text: 'text', textColour: 'colour', textX: percent, textY: percent, textSize: [4, 100], textRotation: [-180, 180], textTracking: [-3, 12], textCurve: percent, textDepth: [.15, 2], textOutline: [0, 10], textOutlineColour: 'colour', textMethod: patchTextMethods(settings.material),
  text2: 'text', text2Colour: 'colour', text2X: percent, text2Y: percent, text2Size: [4, 100], text2Rotation: [-180, 180], text2Tracking: [-3, 12], text2Curve: percent,
  motifColour: 'colour', motifColour2: 'colour', motifColour3: 'colour', motifX: percent, motifY: percent, motifScale: [5, 200], motifRotation: [-180, 180],
  artworkX: percent, artworkY: percent, artworkScale: [5, 200], artworkRotation: [-180, 180], borderThickness: [0, 12], borderStyle: ['stitched', 'merrow', 'plain'], relief: ['raised', 'recessed'], leatherFinish: ['embossed', 'debossed', 'printed'],
  stitchedEdge: 'yes/no', stitchStyle: Object.keys(PATCH_STITCHES), stitchInset: [0, 20], stitchLength: [40, 300], stitchWeight: [40, 300], cutBorder: [0, 20], textureScale: [30, 300], textureStrength: [0, 200], textureAngle: [-90, 90], shine: [0, 100], wear: [0, 100],
  finish: patchAttachments(settings.material), edgeStyle: patchEdges(settings.material), depth: ['flat', 'low', 'medium', 'high'], padding: [0, 30], cornerRadius: [0, 50], surfaceFinish: ['polished', 'brushed', 'matte', 'antique'], enamelFinish: ['gloss', 'glitter', 'pearl'], mirrorNodes: 'yes/no', preserveColours: 'yes/no' });
export const LABEL_RULES: Rules = { edgeToEdge: 'yes/no', layoutMode: ['stacked', 'free'], extendIntoFolds: 'yes/no', clearOfFolds: 'yes/no', sectionLayout: ['stack', 'columns', 'grid'], lineSpacing: [.8, 2.5], logoWidth: [5, 100], logoX: [0, 100], logoY: [0, 100], exteriorView: ['front', 'back'], sleeveLayer: ['outer', 'under'],
  offsetXmm: [-300, 300], offsetYmm: [-300, 300], attachToCollarSeam: 'yes/no', rotation: [-180, 180], sizePosition: ['left', 'center', 'right'], sizeFontSizeMm: [1, 30], sizeScale: [20, 150], careText: 'text', additional: 'text', business: 'text' };
export const PACKAGING_RULES: Rules = { material: 'text', opacity: [.05, 1], brandText: 'text', notes: 'text', shippingLabel: 'yes/no', exterior: 'colour', interior: 'colour', view: ['front', 'back', 'closed', 'open', 'reverse', 'panel'] };
export const FASTENER_RULES: Rules = { open: 'yes/no', size: [FASTENER_SIZE.min, FASTENER_SIZE.max], variant: 'text' };
export const MEASURE_RULES: Rules = { name: 'text', howTo: 'text', view: ['front', 'back'], x1: [-.5, 1.5], y1: [-.5, 1.5], x2: [-.5, 1.5], y2: [-.5, 1.5], cm: [.5, 300], tolerance: [0, 10], remove: 'yes/no' };

/** Checks each change against what the control accepts, in words the AI can act on. */
export function checkChanges(changes: unknown, rules: Rules): Record<string, unknown> {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) throw new Error('Give the settings to change by name.');
  for (const [key, value] of Object.entries(changes)) {
    const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
    if (!rule) throw new Error(`${key} is not a setting here. Use: ${Object.keys(rules).join(', ')}.`);
    const bad = (says: string) => { throw new Error(`${key} must be ${says}.`); };
    if (rule === 'colour') { if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) bad('a colour as #RRGGBB'); }
    else if (rule === 'yes/no') { if (typeof value !== 'boolean') bad('true or false'); }
    else if (rule === 'text') { if (typeof value !== 'string' || value.length > 1200) bad('text up to 1200 characters'); }
    else if (isRange(rule)) { if (typeof value !== 'number' || !Number.isFinite(value) || value < rule[0] || value > rule[1]) bad(`between ${rule[0]} and ${rule[1]}`); }
    else if (!(rule as readonly string[]).includes(value as string)) bad(`one of ${rule.join(', ')}`);
  }
  return changes as Record<string, unknown>;
}
export const accepts = (rules: Rules) => Object.fromEntries(Object.entries(rules).map(([key, rule]) => [key, isRange(rule) ? `${rule[0]} to ${rule[1]}` : typeof rule === 'string' ? rule : rule.join(' | ')]));
/** The item's present values for those settings, without pictures or long data. */
export const present = (item: object, rules: Rules) => Object.fromEntries(Object.keys(rules).map(key => [key, (item as Record<string, unknown>)[key]]).filter(([, value]) => value !== undefined && !(typeof value === 'string' && value.startsWith('data:'))));

export const trimRules = (detail: GarmentDetail): Rules => ({ ...TRIM_RULES, ...(detail.type === 'zip' ? ZIP_RULES : {}), ...(detail.buttonRow ? BUTTON_ROW_RULES : {}) });
export function readTrim(detail: GarmentDetail) {
  const rules = trimRules(detail), patch = detail.patch && patchSettings(detail.patch);
  return { id: detail.id, name: detail.name, type: detail.type, settings: { ...present(detail, rules), ...(detail.buttonRow ? present(detail.buttonRow, BUTTON_ROW_RULES) : {}) }, accepts: accepts(rules),
    ...(patch ? { patch: { settings: present(patch, patchRules(patch)), accepts: accepts(patchRules(patch)) } } : {}) };
}
/** Trim settings by name; on a patch, the patch's own settings too. */
export function changeTrim(detail: GarmentDetail, changes: unknown): GarmentDetail {
  const patch = detail.patch && patchSettings(detail.patch), own = patch ? patchRules(patch) : {}, rules = trimRules(detail), row = detail.buttonRow ? BUTTON_ROW_RULES : {};
  const checked = Object.entries(checkChanges(changes, { ...own, ...rules })), pick = (test: (key: string) => boolean) => Object.fromEntries(checked.filter(([key]) => test(key)));
  const inRow = (key: string) => key in row, inPatch = (key: string) => key in own && !(key in rules);
  const next = { ...detail, ...pick(key => !inRow(key) && !inPatch(key)), ...(detail.buttonRow ? { buttonRow: { ...detail.buttonRow, ...pick(inRow) } } : {}), ...(patch ? { patch: patchSettings({ ...patch, ...pick(inPatch) } as PatchSettings) } : {}) } as GarmentDetail;
  if (next.zipBottomOpening !== undefined) next.zipBottomOpening = Math.min(next.zipBottomOpening, Math.max(0, .9 - (next.zipSliderPosition ?? .34)));
  return next;
}
export const changeLabel = (label: GarmentLabel, changes: unknown): GarmentLabel => ({ ...label, ...checkChanges(changes, LABEL_RULES) });
export const changePackaging = (design: PackagingDesign, changes: unknown): PackagingDesign => ({ ...design, ...checkChanges(changes, PACKAGING_RULES) });
