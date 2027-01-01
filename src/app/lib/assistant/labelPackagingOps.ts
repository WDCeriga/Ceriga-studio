import {artworkProductionIssues} from './artworkOps';
import { applyLabelPreset, createGarmentLabel, labelWarnings, normalizeLabel, CARE_OPTIONS, LABEL_FONTS, LABEL_SHAPES, LABEL_PRESETS, type GarmentLabel, type LabelCategory } from '../../data/garmentLabels';
import { constrainPackagingElement, createPackagingDesign, panelSize, printRegion, switchPackaging, PACKAGING_TEMPLATES, PANEL_NAMES, packagingTemplate, type PackagingElement, type PackagingPanel, type PackagingState } from '../../data/packaging';
import { reconcileLabelSurface, reconcilePackagingSurfaces } from '../surfaceMigration';
import type { BrandKit } from '../brandKit';
import {applyLabelShape,applyLabelCut,labelFoldChoices} from '../../data/labelCapabilities';
import {applyLabelHierarchy,labelBlocks,LABEL_HIERARCHIES,labelPositions,switchTagFace} from '../../data/garmentLabels';

/**
 * Ceriga AI operations for Labels and Packaging: pure functions over the same data the Labels and Packaging
 * Builders edit (createGarmentLabel, applyLabelPreset, packaging templates and print regions), so validation
 * and artwork-surface reconciliation stay identical to manual edits.
 */
export class DocOpError extends Error {}
const KIND_NAME: Record<LabelCategory, string> = { neck: 'Main label', care: 'Care label', tag: 'Sleeve / hem tag', hand: 'Hang tag' };

/* ── Labels ─────────────────────────────────────────────── */
export function labelsSummary(labels: GarmentLabel[], full: boolean,trousers=false) {
  return labels.map(label => ({
    id: label.id, name: label.name || KIND_NAME[label.category], category: label.category, method: label.method, fold: label.fold, shape: label.shape,
    width_mm: label.widthMm, height_mm: label.heightMm, brand: label.brand, size: label.size || undefined,
    composition: label.composition || (label.category === 'care' ? '(not given)' : undefined), origin: label.origin || undefined, care_text: label.careText || undefined,care:label.care,...(full?{care_options:CARE_OPTIONS}:{}),
    background: label.background, text_colour: label.foreground, font: label.font, preset: label.preset,
    ...(full ? { border: label.borderEnabled, business: label.business || undefined, additional: label.additional || undefined, logo: label.logo?.name,layout:{position:label.position,placements:labelPositions(label.category,trousers),face:label.artworkFace,cut:label.cut,hierarchy:label.hierarchy,border_width_mm:label.borderWidthMm,border_inset_mm:label.borderInsetMm,stitching:label.stitchingPlacement,blocks:labelBlocks(label).map(({key,enabled,alignment,fontSizeMm,color,spaceAboveMm,spaceBelowMm})=>({key,enabled,align:alignment,font_size_mm:fontSizeMm,colour:color,space_above_mm:spaceAboveMm,space_below_mm:spaceBelowMm}))} } : {}),
  }));
}
const findLabel = (labels: GarmentLabel[], id: string) => {
  const label = labels.find(item => item.id === id);
  if (!label) throw new DocOpError(`No label has id ${id}. Read the design state for label ids.`);
  return label;
};
export const saveLabel = (labels: GarmentLabel[], next: GarmentLabel) => labels.map(item => item.id === next.id ? reconcileLabelSurface(normalizeLabel(next)) : item);

export function createLabel(labels: GarmentLabel[], args: { category: LabelCategory; preset?: keyof typeof LABEL_PRESETS }) {
  let label = createGarmentLabel(args.category);
  if (args.preset) label = applyLabelPreset(label, args.preset);
  return { labels: [...labels, label], id: label.id, summary: `Created a ${KIND_NAME[args.category].toLowerCase()}` };
}

/** Placeholder text the label builder seeds, which must not be presented as real product information. */
const PLACEHOLDER = /^\s*\[.*\]\s*$|\bxx\b|\btb[cd]\b|placeholder|lorem|example|country of origin/i;
export function updateLabel(labels: GarmentLabel[], args: { label_id: string; name?: string; brand?: string; size?: string; composition?: string; origin?: string; business?: string; additional?: string; care?:Partial<GarmentLabel['care']>; background?: string; text_colour?: string; border?: boolean; border_colour?: string; font?: string; font_weight?: number; font_size_mm?: number; letter_spacing_mm?: number; align?: 'left' | 'center' | 'right'; method?: GarmentLabel['method']; fold?: GarmentLabel['fold']; shape?: string }) {
  const label = findLabel(labels, args.label_id);
  if (args.font && !LABEL_FONTS.includes(args.font)) throw new DocOpError(`Label font must be one of ${LABEL_FONTS.join(', ')}.`);
  if (args.shape && !(args.shape in LABEL_SHAPES)) throw new DocOpError(`Label shape must be one of ${Object.keys(LABEL_SHAPES).join(', ')}.`);
  if (args.origin && PLACEHOLDER.test(args.origin)) throw new DocOpError('Use the real country of origin the user gave, or leave it empty.');
  if (args.composition && PLACEHOLDER.test(args.composition)) throw new DocOpError('Use the fibre composition the user gave, or leave it empty.');
  if(args.care)for(const [key,value] of Object.entries(args.care)){const options=CARE_OPTIONS[key as keyof typeof CARE_OPTIONS];if(!options||!(value in options))throw new DocOpError('Choose an existing care instruction option.');}
  const next: GarmentLabel = { ...(args.shape?applyLabelShape(label,args.shape as GarmentLabel['shape']):label),
    ...(args.care?{care:{...label.care,...args.care},careConfirmed:false}:{}),
    ...(args.name !== undefined ? { name: args.name } : {}), ...(args.brand !== undefined ? { brand: args.brand } : {}), ...(args.size !== undefined ? { size: args.size } : {}),
    ...(args.composition !== undefined ? { composition: args.composition } : {}), ...(args.origin !== undefined ? { origin: args.origin } : {}),
    ...(args.business !== undefined ? { business: args.business } : {}), ...(args.additional !== undefined ? { additional: args.additional } : {}),
    ...(args.background ? { background: args.background } : {}), ...(args.text_colour ? { foreground: args.text_colour } : {}),
    ...(args.border !== undefined ? { borderEnabled: args.border } : {}), ...(args.border_colour ? { border: args.border_colour, borderEnabled: true } : {}),
    ...(args.font ? { font: args.font } : {}), ...(args.font_weight ? { fontWeight: args.font_weight } : {}), ...(args.font_size_mm ? { fontSizeMm: args.font_size_mm } : {}),
    ...(args.letter_spacing_mm !== undefined ? { letterSpacingMm: args.letter_spacing_mm } : {}), ...(args.align ? { textAlign: args.align } : {}),
    ...(args.method ? { method: args.method, construction: ['card', 'woven', 'fabric'].includes(args.method) ? 'physical' as const : 'printed' as const } : {}),
    ...(args.fold ? { fold: args.fold } : {}),
  };
  if(args.fold&&!labelFoldChoices(next).includes(args.fold as never))throw new DocOpError('That fold is not offered for this label construction and shape.');
  // Block colours follow the label's text colour and font, as they do when edited in the inspector.
  if (next.blocks && (args.text_colour || args.font)) next.blocks = next.blocks.map(block => ({ ...block, ...(args.text_colour ? { color: args.text_colour } : {}), ...(args.font ? { font: args.font } : {}) }));
  return { labels: saveLabel(labels, next), summary: `Updated the ${(label.name || KIND_NAME[label.category]).toLowerCase()}` };
}

export type LabelLayoutArgs={label_id:string;face?:'front'|'back';hierarchy?:keyof typeof LABEL_HIERARCHIES;position?:GarmentLabel['position'];cut?:GarmentLabel['cut'];border_width_mm?:number;border_inset_mm?:number;border_style?:GarmentLabel['borderStyle'];stitching?:GarmentLabel['stitchingPlacement'];stitch_colour?:string;stitch_inset_mm?:number;fold_mm?:number;margin_mm?:number;blocks?:{key:import('../../data/garmentLabels').LabelBlockKey;enabled?:boolean;align?:'left'|'center'|'right';font_size_mm?:number;colour?:string;space_above_mm?:number;space_below_mm?:number}[]};
export function editLabelLayout(labels:GarmentLabel[],args:LabelLayoutArgs,trousers=false){
 let next=findLabel(labels,args.label_id);
 if(args.face){if(next.category!=='hand')throw new DocOpError('Only a hang tag has separate front/back artwork faces.');next=switchTagFace(next,args.face);}
 if(args.hierarchy){if(!(args.hierarchy in LABEL_HIERARCHIES))throw new DocOpError('Choose an existing label hierarchy.');next=applyLabelHierarchy(next,args.hierarchy);}
 if(args.position){if(!labelPositions(next.category,trousers).includes(args.position))throw new DocOpError('Choose a placement offered for this label and garment.');next={...next,position:args.position};}
 if(args.cut)next=applyLabelCut(next,args.cut);
 if(next.category==='hand'&&args.stitching&&args.stitching!=='none')throw new DocOpError('Printed hang tags do not have sewing controls.');
 const patch:Partial<GarmentLabel>={};
 if(args.border_width_mm!==undefined)patch.borderWidthMm=args.border_width_mm;if(args.border_inset_mm!==undefined)patch.borderInsetMm=args.border_inset_mm;if(args.border_style)patch.borderStyle=args.border_style;
 if(args.stitching)patch.stitchingPlacement=args.stitching;if(args.stitch_colour)patch.stitchingColour=args.stitch_colour;if(args.stitch_inset_mm!==undefined)patch.stitchingInsetMm=args.stitch_inset_mm;
 if(args.fold_mm!==undefined)patch.foldMm=args.fold_mm;if(args.margin_mm!==undefined)patch.marginMm=args.margin_mm;
 if(args.blocks){const blocks=labelBlocks(next);for(const edit of args.blocks)if(!blocks.some(block=>block.key===edit.key))throw new DocOpError('Choose an existing label content block.');patch.blocks=blocks.map(block=>{const edit=args.blocks!.find(row=>row.key===block.key);return edit?{...block,...(edit.enabled!==undefined?{enabled:edit.enabled}:{}),...(edit.align?{alignment:edit.align}:{}),...(edit.font_size_mm!==undefined?{fontSizeMm:edit.font_size_mm}:{}),...(edit.colour?{color:edit.colour}:{}),...(edit.space_above_mm!==undefined?{spaceAboveMm:edit.space_above_mm}:{}),...(edit.space_below_mm!==undefined?{spaceBelowMm:edit.space_below_mm}:{})}:block;});}
 next={...next,...patch};return {labels:saveLabel(labels,next),summary:'Updated native label layout and edge settings'};
}

export function setLabelDimensions(labels: GarmentLabel[], args: { label_id: string; width_mm: number; height_mm: number }) {
  const label = findLabel(labels, args.label_id);
  return { labels: saveLabel(labels, { ...label, widthMm: Math.round(args.width_mm * 10) / 10, heightMm: Math.round(args.height_mm * 10) / 10 }), summary: `Set the label to ${args.width_mm} × ${args.height_mm} mm` };
}

export function setLabelPreset(labels: GarmentLabel[], args: { label_id: string; preset: keyof typeof LABEL_PRESETS }) {
  const label = findLabel(labels, args.label_id), next = applyLabelPreset(label, args.preset);
  if (next === label) throw new DocOpError(`The ${args.preset} layout does not suit this label type or method.`);
  return { labels: saveLabel(labels, next), summary: `Applied the ${LABEL_PRESETS[args.preset]} layout` };
}

export function brandLabel(labels: GarmentLabel[], args: { label_id: string }, kit: BrandKit | null) {
  if (!kit) throw new DocOpError('There is no Brand Kit yet. Ask for the brand name and colours, or suggest setting up the Brand Kit.');
  const label = findLabel(labels, args.label_id);
  const colours = kit.items.filter(item => item.kind === 'colour' && item.data.hex);
  const primary = colours.find(item => item.role === 'primary')?.data.hex, secondary = colours.find(item => item.role === 'secondary' || item.role === 'neutral')?.data.hex;
  const fontFamily = kit.items.find(item => item.kind === 'font' && (item.role === 'label' || item.role === 'display'))?.data.family;
  const font = fontFamily && LABEL_FONTS.includes(fontFamily) ? fontFamily : undefined;
  const result = updateLabel(labels, { label_id: label.id, brand: kit.name.toUpperCase(), ...(primary ? { background: primary } : {}), ...(secondary ? { text_colour: secondary } : {}), ...(font ? { font } : {}) });
  return { ...result, summary: `Applied ${kit.name} to the label${fontFamily && !font ? ` (the brand font ${fontFamily} is not available for labels, so the current font stays)` : ''}` };
}

export function deleteLabel(labels: GarmentLabel[], args: { label_id: string }) {
  const label = findLabel(labels, args.label_id);
  return { labels: labels.filter(item => item.id !== label.id), summary: `Removed the ${(label.name || KIND_NAME[label.category]).toLowerCase()}` };
}

export function labelIssues(labels: GarmentLabel[]) {
  const issues: { level: 'warning' | 'error' | 'info'; message: string }[] = [];
  for (const label of labels) {
    const name = label.name || KIND_NAME[label.category];
    for(const surface of Object.values(label.artworkSurfaces??{}))if(surface)issues.push(...artworkProductionIssues(surface.document.elements.filter(element=>element.type==='image'),10).map(issue=>({...issue,message:`${name}: ${issue.message}`})));
    for (const warning of labelWarnings(label)) issues.push({ level: 'warning', message: `${name}: ${warning}` });
    if (label.category === 'care') {
      if (!label.composition.trim()) issues.push({ level: 'info', message: `${name}: fibre composition is missing. Only the brand can supply it.` });
      if (!label.origin.trim() || PLACEHOLDER.test(label.origin)) issues.push({ level: 'info', message: `${name}: country of origin is missing.` });
    }
    if (label.method === 'woven' && label.fontSizeMm < 2) issues.push({ level: 'warning', message: `${name}: woven text under about 2 mm may not weave clearly.` });
  }
  return issues;
}

/* ── Packaging ──────────────────────────────────────────── */
const PANELS = Object.keys(PANEL_NAMES) as PackagingPanel[];
const isDark = (hex: string) => { const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#ffffff'; const [r, g, b] = [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b < 140; };
export function packagingSummary(state: PackagingState, full: boolean) {
  const design = state.designs[state.active], template = packagingTemplate(design.templateId);
  return {
    template: template.id, name: template.name, category: design.category, material: design.material, exterior: design.exterior, interior: design.interior,
    dimensions_mm: design.dimensions, dimensions_confirmed: design.dimensionsConfirmed, shipping_label_area: design.shippingLabel,
    panels: template.panels, shown_panel: design.selectedPanel, notes: design.notes || undefined,
    elements: design.elements.map(element => ({ id: element.id, kind: element.kind, panel: element.panel, name: element.name, ...(element.kind === 'text' ? { text: element.content, font: element.font, font_size_mm: element.fontSize, colour: element.color } : {}), ...(full ? { x: element.x, y: element.y, width: element.width, height: element.height } : {}) })),
    ...(full ? { templates: PACKAGING_TEMPLATES.map(item => ({ id: item.id, name: item.name, category: item.category, material: item.material })) } : {}),
  };
}
const active = (state: PackagingState) => state.designs[state.active];
export const withDesign = (state: PackagingState, design: PackagingState['designs'][string]): PackagingState => ({ ...state, designs: { ...state.designs, [state.active]: reconcilePackagingSurfaces(design) } });

export function setPackagingType(state: PackagingState, args: { template_id: string }) {
  if (!PACKAGING_TEMPLATES.some(item => item.id === args.template_id)) throw new DocOpError(`Packaging template must be one of ${PACKAGING_TEMPLATES.map(item => item.id).join(', ')}.`);
  const next = state.designs[args.template_id] ? { ...state, active: args.template_id } : switchPackaging(state, args.template_id);
  return { state: next.designs[args.template_id] ? next : { ...next, designs: { ...next.designs, [args.template_id]: createPackagingDesign(args.template_id) } }, summary: `Switched to ${packagingTemplate(args.template_id).name.toLowerCase()}` };
}

export function updatePackaging(state: PackagingState, args: { exterior?: string; interior?: string; width_mm?: number; height_mm?: number; depth_mm?: number; shipping_label?: boolean; notes?: string; panel?: string }) {
  const design = active(state), template = packagingTemplate(design.templateId);
  if (args.panel && !template.panels.includes(args.panel as PackagingPanel)) throw new DocOpError(`This packaging has panels ${template.panels.join(', ') || 'none'}.`);
  const sized = args.width_mm || args.height_mm || args.depth_mm;
  const next = { ...design,
    ...(args.exterior ? { exterior: args.exterior } : {}), ...(args.interior ? { interior: args.interior } : {}),
    ...(sized ? { dimensions: { width: args.width_mm ?? design.dimensions.width, height: args.height_mm ?? design.dimensions.height, depth: args.depth_mm ?? design.dimensions.depth }, dimensionsConfirmed: false } : {}),
    ...(args.shipping_label !== undefined ? { shippingLabel: args.shipping_label } : {}), ...(args.notes !== undefined ? { notes: args.notes } : {}),
    ...(args.panel ? { selectedPanel: args.panel as PackagingPanel, view: 'panel' as const } : {}),
  };
  return { state: withDesign(state, next), summary: `Updated the packaging${sized ? ' (dimensions left unconfirmed for you to check)' : ''}` };
}

export function addPackagingText(state: PackagingState, args: { panel: string; text: string; font?: string; font_size?: number; colour?: string; align?: 'left' | 'center' | 'right'; position?: 'top' | 'middle' | 'bottom'; name?: string }) {
  const design = active(state), template = packagingTemplate(design.templateId);
  if (!PANELS.includes(args.panel as PackagingPanel) || !template.panels.includes(args.panel as PackagingPanel)) throw new DocOpError(`This packaging has panels ${template.panels.join(', ') || 'none'}.`);
  const panel = args.panel as PackagingPanel, region = printRegion(design, panel), size = args.font_size ?? Math.max(6, Math.min(region.width / Math.max(6, args.text.length) * 1.5, 40));
  const height = size * 1.4, y = args.position === 'top' ? region.y + region.height * 0.2 : args.position === 'bottom' ? region.y + region.height * 0.8 : region.y + region.height / 2;
  const element: PackagingElement = constrainPackagingElement({ id: `ai-pack-${crypto.randomUUID().slice(0, 8)}`, kind: 'text', panel, content: args.text, name: args.name ?? args.text.slice(0, 32),
    x: region.x + region.width / 2, y, width: region.width * 0.8, height, rotation: 0, color: args.colour ?? (isDark(design.exterior) ? '#f5f5f2' : '#171717'),
    font: args.font ?? 'Montserrat', fontSize: size, align: args.align ?? 'center' }, region);
  return { state: withDesign(state, { ...design, elements: [...design.elements, element], selectedPanel: panel }), id: element.id, summary: `Added "${args.text.slice(0, 40)}" to the ${PANEL_NAMES[panel].toLowerCase()}` };
}

export function updatePackagingElement(state: PackagingState, args: { id: string; text?: string; colour?: string; font?: string; font_size?: number; x?: number; y?: number; width?: number; height?: number; rotation?: number }) {
  const design = active(state), element = design.elements.find(item => item.id === args.id);
  if (!element) throw new DocOpError(`No packaging element has id ${args.id}.`);
  const next = constrainPackagingElement({ ...element, ...(args.text !== undefined ? { content: args.text } : {}), ...(args.colour ? { color: args.colour } : {}), ...(args.font ? { font: args.font } : {}), ...(args.font_size ? { fontSize: args.font_size } : {}),
    ...(args.x !== undefined ? { x: args.x } : {}), ...(args.y !== undefined ? { y: args.y } : {}), ...(args.width ? { width: args.width } : {}), ...(args.height ? { height: args.height } : {}), ...(args.rotation !== undefined ? { rotation: args.rotation } : {}) },
    printRegion(design, element.panel));
  return { state: withDesign(state, { ...design, elements: design.elements.map(item => item.id === element.id ? next : item) }), summary: `Updated ${element.name}` };
}

export function removePackagingElement(state: PackagingState, args: { id: string }) {
  const design = active(state), element = design.elements.find(item => item.id === args.id);
  if (!element) throw new DocOpError(`No packaging element has id ${args.id}.`);
  return { state: withDesign(state, { ...design, elements: design.elements.filter(item => item.id !== element.id) }), summary: `Removed ${element.name}` };
}

export function packagingIssues(state: PackagingState) {
  const design = active(state), issues: { level: 'warning' | 'error' | 'info'; message: string }[] = [];
  for(const surface of Object.values(design.artworkSurfaces??{}))if(surface)issues.push(...artworkProductionIssues(surface.document.elements.filter(element=>element.type==='image'),10));
  if (design.category !== 'none' && !design.dimensionsConfirmed) issues.push({ level: 'info', message: 'Packaging dimensions are not confirmed yet. Confirm them with the folded garment before ordering.' });
  for (const element of design.elements) {
    const size = panelSize(design, element.panel);
    if (element.kind === 'text' && element.fontSize < 2) issues.push({ level: 'warning', message: `"${element.name}" is under 2 mm tall and may not print legibly.` });
    if (element.x < 0 || element.y < 0 || element.x + element.width > size.width || element.y + element.height > size.height) issues.push({ level: 'warning', message: `"${element.name}" runs off the ${PANEL_NAMES[element.panel].toLowerCase()} panel.` });
  }
  if (design.category === 'polybag') issues.push({ level: 'info', message: 'Many markets require a suffocation warning and recycling mark on polybags; check the destination rules.' });
  return issues;
}
