import {newCrease,type Crease} from '../../lib/surfaceTexture';
import {BACKDROP_LOOKS,backdropLayer,defaultBackdrop,putBackdrop,readyBackdrop,type BackdropSettings} from '../../lib/canvasBackdrop';
import {resizeCanvasTextures,putCanvasTexture,defaultCanvasTexture,CANVAS_TEXTURES} from '../../lib/canvasTexture';
import {editArtworkProperties,editArtworkBrush,paintArtworkWear} from '../../lib/assistant/artworkNativeOps';
import {editArtworkFinish,artworkFinishCapabilities} from '../../lib/assistant/artworkFinishOps';
import type {WashRequest} from '../../lib/assistant/garmentFinishOps';
import {accepts,changeLabel,changePackaging,LABEL_RULES,PACKAGING_RULES,present} from '../../lib/assistant/moreSettings';
import {switchTagFace} from '../../data/garmentLabels';
import {editNativeSurface,editNativeSurfaceStructure} from '../../lib/assistant/surfaceOps';
import {artworkControls,editAdvancedArtwork,traceArtwork} from '../../lib/assistant/advancedArtworkOps';
import { drawArtwork, editDrawnShapes } from '../../lib/assistant/drawArtwork';
import { artworkSiblings, editNested, effectOnPart, NESTED_STRUCTURE, NESTED_TOOLS } from '../../lib/assistant/nestedArtwork';
import {readLabelSurface,saveLabelSurface,readPackagingSurfaces,savePackagingSurface} from '../../lib/surfaceMigration';
import {analyseReference,compareReferenceAnalyses} from './referenceAnalysis';
import type { DesignElement } from '../builder/PrintStudioEditor';
import type { GarmentLabel, LabelCategory, LABEL_PRESETS } from '../../data/garmentLabels';
import type { PackagingState } from '../../data/packaging';
import { FABRIC_LIBRARY } from '../../data/garmentFabrics';
import * as art from '../../lib/assistant/artworkOps';
import * as doc from '../../lib/assistant/labelPackagingOps';
import { cropImage, imagePixels } from './transport';
import { finishRedraw, isStandIn, measureOutlines, wantsPictureKept } from '../../lib/assistant/redrawPrints';
import { snapshotDesign, canvasLayoutCheck } from './designSnapshot';
import {livePartCrossSections} from '../../lib/assistant/partCrossSections';
import type { AssistantAdapter, BatchHandle, ProductionIssue, ToolOutcome } from './types';

/**
 * Ceriga AI adapter for the Builder page (Garment, Artwork, Labels and Packaging sections, and the Asset Studio canvas).
 * The Builder supplies a host of its own operations; this file maps validated tool calls onto them.
 */
export type BuilderPage = 'Fit & Measurements' | 'Materials & Colour' | 'Construction' | 'Artwork & Graphics' | 'Labels & Branding' | 'Packaging'|'Order & quantities';
/** Where each change lives, so the page follows what the AI changed. */
const GARMENT_PAGE: Record<string, BuilderPage> = {
  set_quantities:'Order & quantities',manage_colourways:'Materials & Colour', set_fit: 'Fit & Measurements', update_measurements: 'Fit & Measurements',
  set_garment_colour: 'Materials & Colour', set_part_colour: 'Materials & Colour', set_fabric: 'Materials & Colour', set_wash: 'Construction', edit_placed_fade: 'Construction', edit_stitching: 'Construction', edit_stitch_line: 'Construction', set_stitching_colour: 'Construction',
  edit_fabric_fade:'Construction',edit_detail:'Construction',remove_detail:'Construction',set_garment_option: 'Construction', draw_custom_part: 'Construction',
};
const AREA_PAGE: Record<string, BuilderPage> = { artwork: 'Artwork & Graphics', labels: 'Labels & Branding', packaging: 'Packaging' };
export type CustomPart = 'sleeve' | 'neckline' | 'hood' | 'pocket' | 'button' | 'zip' | 'patch';
export type GarmentOption = { key: string; label: string; current: string; choices: { id: string; label: string }[] };
export type BuilderAssistantHost = {
  /** Which Builder the user is in right now. */
  builder: AssistantAdapter['builder'];
  garment: {
    name: string; type: string; fit?: string; fits: { id: string; name: string }[]; options: GarmentOption[];
    parts: { id: string; label: string; role: string; group?: string }[];
    /** What an uploaded garment really is: the Builder keeps it under a stand-in type such as T-shirt. */
    uploaded?: { type: string; description?: string; fit?: string; material?: string; stitches?: { style?: string; color?: string; visible?: boolean } };
    partColours: Record<string, string>; primary: string; colourName?: string;
    fabricDefault?: string; fabricAssignments: Record<string, string>;
    /** Fabric look edits by fabric id (size, depth, direction, finish). */
    fabricLooks?: Record<string, import('../../data/garmentFabrics').FabricLook>;
    /** Rib width by part id, in garment canvas units (see ribWidth.ts). */
    ribWidths?: Record<string, number>;
    /** Panels cut out of the garment, placed as fractions of its width and height. */
    panelOpenings?: { label: string; view: 'front' | 'back'; x: number; y: number; width: number; height: number }[];
    measurements: { id: string; label: string; values: Record<string, string> }[]; baseSize: string; unit: string;
    wash: WashRequest & { placed_fades?: unknown[] }; stitching?: string; notes: Record<string, string>;
    quantities?:unknown;setQuantities?(args:Record<string,unknown>):unknown;
    details?:unknown;detailCatalogue?:unknown;
    /** Undefined until the garment's front has been measured. */
    editFrontOpening?(args:Record<string,unknown>):unknown;
    editDetail?(args:Record<string,unknown>):unknown;
    placeDetailImage?(id:string,dataUrl:string,name:string,signal:AbortSignal):Promise<unknown>;
    panelling?(args:Record<string,unknown>):unknown;
    detailGeometry?:unknown;
    openDetails?():void;
    controls?:unknown;
    editControl?(name:string,args:Record<string,unknown>):unknown;
    colourways?: {id:string;name:string;palette:Record<string,string>}[];
    manageColourways?(action:'save'|'switch'|'compare',name?:string,id?:string):unknown;
    setFit(fit: string): void; setOption(key: string, value: string): void; setGarmentColour(hex: string, name?: string): void;
    setPartColour(part: string, hex: string, linked: boolean): void; setFabric(fabricId: string, part?: string): void;
    setMeasurement(id: string, size: string, valueCm: number): void;
    setWash(patch: WashRequest): void;
    /** Opens a page or tool of this project for the user. */ openPage?(page: string): void;
    setStitching(hex: string): void; addNote(section: string, text: string): void;
    /** Runs Ceriga's photo-to-part drawing (the Construction page's custom upload) in the background and puts the part on the garment. */
    drawPart(request: { part: CustomPart; image: string; detailType?: string; view?: 'front' | 'back' }, signal: AbortSignal, onProgress: (label: string) => void): Promise<{ preview: string; name: string; note?: string }>;
  };
  artwork: {
    read(): { elements: DesignElement[]; selectedId: string | null; scene: art.ArtworkScene; kind: 'garment' | 'asset'; name?: string };
    write(elements: DesignElement[], selectedId?: string | null): void;
    select(id: string | null): void;
    showSide(side: 'front' | 'back'): void;
    /** Artwork Studio only: a new canvas size, with the artwork already moved to suit. */
    resizeCanvas?(size: { width: number; height: number }, elements: DesignElement[]): void;
    patternTargets: string[];
  };
  /** Open a Builder page (a redesign section), e.g. "Materials & Colour" or "Labels & Branding". */
  showSection?(section: BuilderPage): void;
  labels: { read(): { labels: GarmentLabel[]; selectedId: string | null }; write(labels: GarmentLabel[], selectedId?: string | null): void };
  packaging: { read(): PackagingState; write(state: PackagingState): void };
  batch: { begin(label: string): void; commit(): BatchHandle | null; rollback(): void };
};

const DRAWN_KINDS = ['ink-drawing', 'lettering', 'illustration', 'graphic'];
const TITLES = { garment: 'Garment Builder', artwork: 'Artwork Studio', labels: 'Labels', packaging: 'Packaging' } as const;
const ok = (summary: string, data?: unknown): ToolOutcome => ({ ok: true, summary, data });
const fail = (error: string): ToolOutcome => ({ ok: false, error });

function suggestionsFor(host: BuilderAssistantHost): string[] {
  const g = host.garment;
  switch (host.builder) {
    case 'garment': return [
      `Make this ${g.name.toLowerCase()} a premium heavyweight piece`,
      'Make it oversized and slightly cropped',
      'Change the colour to washed charcoal',
      'Which fabric suits this best?',
    ];
    case 'artwork': {
      const { selectedId, elements, kind } = host.artwork.read(), selected = elements.find(item => item.id === selectedId);
      if (selected?.type === 'text') return ['Make this text bigger and bolder', 'Give this a vintage distressed look', 'Curve this text into an arch', 'Suggest a better font for this'];
      if (selected?.type === 'image') return ['Rebuild this as shapes I can edit', 'Remove the background', 'Turn this into a two-colour screen print', 'Add a halftone look'];
      // The Artwork Studio has no garment: suggest whole artworks, not placements.
      if (kind === 'asset') return elements.length
        ? ['Make this feel more vintage', 'Add my brand name underneath', 'Try a bolder colour palette', 'Check this artwork for printing']
        : ['Make a graphic for the back of a hoodie', 'Design a logo for my brand', 'Turn my photo into a print', 'Surprise me with something new'];
      return ['Make a graphic for the back', 'Add my brand name on the left chest', 'Make a repeating pattern for the sleeves', 'Check this artwork for printing'];
    }
    case 'labels': return ['Design a minimalist woven neck label with my brand', 'Add a care label', 'Apply my Brand Kit to the labels', 'Check my labels before production'];
    case 'packaging': return ['Design premium packaging for my streetwear brand', 'Use black and silver with a message inside the lid', 'Suggest the right size for a folded hoodie', 'Check the packaging artwork'];
  }
}

export function createBuilderAdapter(hostRef: { current: BuilderAssistantHost | null }, builder: AssistantAdapter['builder'], projectKey: string, scope: AssistantAdapter['scope'] = [builder]): AssistantAdapter {
  const live = () => {
    if (!hostRef.current) throw new Error('The Builder is still loading.');
    return hostRef.current;
  };
  const project = scope.length > 1;

  /** One area's state. `lean` drops the long catalogues (fonts, shapes, fabrics…) for areas the user isn't looking at. */
  function areaContext(h: BuilderAssistantHost, area: AssistantAdapter['builder'], full: boolean, lean: boolean): Record<string, unknown> {
    const g = h.garment;
    if (area === 'garment') return {
      garment: g.name, garment_type: g.type, fit: g.fit, fits: g.fits.map(fit => fit.id),
      colour: g.primary, colour_name: g.colourName, wash: g.wash.type !== 'none' || g.wash.placed_fades?.length ? g.wash : undefined, stitching_colour: g.stitching,
      ...(g.uploaded ? { uploaded_garment: { ...g.uploaded, note: 'Drawn from the user\'s own photo or file. Its parts, colours, fabrics, wash, fades, stitching, trims, artwork and measurements are all editable.' } } : {}),
      options: g.options.map(option => ({ key: option.key, label: option.label, current: option.current, ...(full || option.choices.length <= 8 ? { choices: option.choices } : { choices: option.choices.slice(0, 8), more: option.choices.length - 8 }) })),
      parts: g.parts.map(part => ({ id: part.id, label: part.label, colour: g.partColours[part.id] ?? g.primary, ...(part.group ? { linked_group: part.group } : {}) })),
      fabric: { garment: g.fabricDefault, by_part: Object.keys(g.fabricAssignments).length ? g.fabricAssignments : undefined, library: full ? FABRIC_LIBRARY.map(f => ({ id: f.id, name: f.name, composition: f.composition, gsm: f.gsm, category: f.category })) : lean ? undefined : FABRIC_LIBRARY.map(f => `${f.id} (${f.gsm} GSM)`) },
      measurements_cm: { base_size: g.baseSize, display_unit: g.unit, points: g.measurements.map(m => ({ id: m.id, label: m.label, [g.baseSize]: m.values[g.baseSize], ...(full ? m.values : {}) })) },
      controls:g.controls,quantities:g.quantities,details:g.details,detail_catalogue:g.detailCatalogue,colourways:g.colourways,
      notes: Object.keys(g.notes).length ? g.notes : undefined,
    };
    if (area === 'artwork') {
      const { elements, scene, kind, name } = h.artwork.read();
      return {
        canvas: kind === 'asset' ? `Asset Studio canvas "${name ?? 'Untitled'}" (no garment)` : `${g.name} artwork, ${scene.side} side`, garment_colour: kind === 'garment' ? g.primary : undefined,
        print_area: { ...scene.area, note: 'artwork units; x/y are object centres' }, units_per_cm: Math.round(scene.unitsPerCm * 100) / 100, default_ink: scene.ink,
        objects: art.artworkSummary(elements, scene, full), objects_on_other_side: scene.sided ? elements.filter(item => (item.side ?? 'front') !== scene.side).length : undefined,
        canvas_background:kind==='asset'?{current:(({picture,...settings})=>settings)(backdropLayer(elements)?.canvasBackdrop??{} as Partial<BackdropSettings>),looks:BACKDROP_LOOKS.map(item=>`${item.id} (${item.settings.art}${item.settings.surface==='smooth'?'':', '+item.settings.surface})`),tool:'edit_canvas_background'}:undefined,
        canvas_textures:kind==='asset'?{styles:CANVAS_TEXTURES,placements:['behind','above'],layers:elements.filter(row=>row.canvasTexture).map(row=>({id:row.id,...row.canvasTexture})),tool:'edit_canvas_texture'}:undefined,print_methods:art.ARTWORK_PRINT_METHODS,print_finishes:artworkFinishCapabilities,fonts: art.ARTWORK_FONTS,font_looks:art.ARTWORK_FONT_LOOKS,font_variants:art.ARTWORK_FONT_VARIANTS,part_frames:scene.parts,part_cross_sections:livePartCrossSections(), text_effects: art.ARTWORK_TEXT_EFFECTS, image_filters: lean ? undefined : art.ARTWORK_FILTERS,
        shapes: lean && !full ? undefined : art.ARTWORK_SHAPES, patterns: full ? art.ARTWORK_PATTERNS : lean ? undefined : art.ARTWORK_PATTERNS.slice(0, 30),
        pattern_targets: kind === 'garment' ? h.artwork.patternTargets : [],
      };
    }
    if (area === 'labels') { const { labels, selectedId } = h.labels.read(); return { labels: doc.labelsSummary(labels, full,/trouser|sweatpants|shorts/i.test(g.type)), selected_label: selectedId, label_fonts: ['Inter', 'Arial', 'Helvetica', 'Montserrat', 'Poppins', 'Georgia'] }; }
    return { packaging: doc.packagingSummary(h.packaging.read(), full) };
  }

  function areaIssues(h: BuilderAssistantHost, area: AssistantAdapter['builder']): ProductionIssue[] {
    if (area === 'artwork') { const { elements, scene } = h.artwork.read(); return art.artworkProductionIssues(elements.filter(item => !scene.sided || (item.side ?? 'front') === scene.side), scene.unitsPerCm); }
    if (area === 'labels') return doc.labelIssues(h.labels.read().labels);
    if (area === 'packaging') return doc.packagingIssues(h.packaging.read());
    const g = h.garment, issues: ProductionIssue[] = [];
    if (!g.fabricDefault) issues.push({ level: 'info', message: 'No garment fabric is chosen yet.' });
    issues.push({ level: 'info', message: 'Fabric compositions and GSM in the library are representative; the factory confirms the actual fabric.' });
    return issues;
  }

  return {
    builder,
    scope,
    /** No subtitle in a project: the AI works on all of it, whatever page is open. */
    title: project ? '' : TITLES[builder],
    /** One conversation per project, whichever page it's on. "draft-…" moves to "project-…" when a new project is first saved. */
    memoryKey: project ? `${projectKey}:project` : `${projectKey}:${builder}`,

    context(detail) {
      const h = live(), full = detail === 'full';
      if (!project) return { ...areaContext(h, h.builder, full, false), ...(h.builder === 'labels' || h.builder === 'packaging' ? { garment: h.garment.name } : {}) };
      // Everything in the project, so any request works from any page. The open page gets the full catalogues.
      return { page: h.builder, ...Object.fromEntries(scope.map(area => [area, areaContext(h, area, full, !full && area !== h.builder && area !== 'artwork')])) };
    },

    selection() {
      const h = live();
      if (h.builder === 'artwork') {
        const { elements, selectedId } = h.artwork.read(), selected = elements.find(item => item.id === selectedId);
        return selected ? (selected.type === 'text' ? `text “${selected.content.slice(0, 28)}”` : selected.layerName || selected.type) + ` (id ${selected.id})` : null;
      }
      if (h.builder === 'labels') { const { labels, selectedId } = h.labels.read(), label = labels.find(item => item.id === selectedId); return label ? `${label.name || label.category + ' label'} (id ${label.id})` : null; }
      return null;
    },
    suggestions: () => suggestionsFor(live()),

    check(): ProductionIssue[] {
      const h = live();
      if (!project) return areaIssues(h, h.builder);
      return scope.flatMap(area => areaIssues(h, area).map(issue => ({ ...issue, message: `${TITLES[area]}: ${issue.message}` })));
    },

    reveal(tool, area) {
      if (!project) return;
      const page = area === 'garment' ? GARMENT_PAGE[tool] : AREA_PAGE[area];
      if (page) live().showSection?.(page);
    },

    beginBatch: label => live().batch.begin(label),
    commitBatch: () => live().batch.commit(),
    rollbackBatch: () => live().batch.rollback(),

    async run(name, args, env) {
      const h = live(), g = h.garment;
      const a = args as Record<string, any>;
      try {
        switch (name) {
          /* Garment */
          case 'set_quantities':{
            if(!g.setQuantities)return fail('Quantity controls are not available in this workspace.');return ok('Updated native quantity controls',g.setQuantities(a));
          }
          case 'edit_detail_style':case 'edit_detail':case 'remove_detail': {
            if(!g.editDetail)return fail('Native garment details are not available in this workspace.');
            const result=await g.editDetail({...a,action:name==='remove_detail'?'remove':name==='edit_detail_style'?'update':a.action});return ok(name==='remove_detail'?'Removed the detail':'Updated the native garment detail',result);
          }
          case 'edit_front_opening': {
            if(!g.editFrontOpening)return fail('Front openings are not available in this workspace.');
            try{
              // The front is only measured once it is showing in Garment details.
              for(let attempt=0;attempt<48;attempt++){
                const result=live().garment.editFrontOpening?.(a);
                if(result)return ok(a.opening==='none'?'Closed the front back up':'Updated the front opening',result);
                if(env.signal.aborted)throw new DOMException('Stopped','AbortError');
                await new Promise(resolve=>setTimeout(resolve,250));
              }
              return fail('The front of the garment is still loading. Try edit_front_opening again.');
            }catch(error){if(error instanceof DOMException)throw error;return fail(error instanceof Error?error.message:'Could not change the front opening.');}
          }
          case 'place_detail_image':{
            const file=env.attachments[Number(a.attachment)-1];if(!file||file.kind!=='image')return fail('Choose an actual image attached in this chat.');
            if(!g.placeDetailImage)return fail('Patch artwork upload is not available in this workspace.');
            return ok('Placed the original image with native patch artwork controls',await g.placeDetailImage(a.id,file.dataUrl,file.name,env.signal));
          }
          case 'manage_colourways': {
            if(!g.manageColourways)return fail('Saved colourways are not available in this workspace.');
            const result=g.manageColourways(a.action,a.name,a.id);return ok(a.action==='compare'?'Read saved palettes':a.action==='save'?'Saved the complete palette':'Switched colourway',result);
          }
          case 'set_fit': {
            const fit = g.fits.find(item => item.id === a.fit || item.name.toLowerCase() === String(a.fit).toLowerCase());
            if (!fit) return fail(`This garment's fits are ${g.fits.map(item => item.id).join(', ') || 'fixed'}.`);
            g.setFit(fit.id); return ok(`Fit set to ${fit.name.toLowerCase()}`);
          }
          case 'set_garment_option': {
            const option = g.options.find(item => item.key === a.option || item.label.toLowerCase() === String(a.option).toLowerCase());
            if (!option) return fail(`No option "${a.option}". Options: ${g.options.map(item => item.key).join(', ') || 'none for this garment'}.`);
            const choice = option.choices.find(item => item.id === a.value || item.label.toLowerCase() === String(a.value).toLowerCase());
            if (!choice) return fail(`${option.label} can be: ${option.choices.map(item => `${item.id} (${item.label})`).join(', ')}.`);
            g.setOption(option.key, choice.id); return ok(`${option.label}: ${choice.label}`);
          }
          case 'get_fabric_fade':case 'edit_fabric_fade':case 'edit_fabric_blend':case 'edit_fit_dimensions':case 'edit_hem':case 'edit_hem_edge_wear':case 'edit_stitching':case 'edit_stitch_line':case 'edit_placed_fade':case 'edit_material_settings':case 'edit_grading': {
            let current=live().garment;
            // A fit/sleeve change can temporarily unload the old part catalogue.
            // Wait for the new native regions instead of treating that as a bad AI choice.
            if(name==='edit_hem'||name==='edit_hem_edge_wear')for(let attempt=0;attempt<200;attempt++){
              const regions=(current.controls as {hems?:{id:string}[]})?.hems;
              if(regions?.length)break;
              if(env.signal.aborted)throw new DOMException('Stopped','AbortError');
              await new Promise(resolve=>setTimeout(resolve,100));current=live().garment;
            }
            if(!current.editControl)return fail('These controls are not available in this workspace.');
            try{return ok(name==='get_fabric_fade'?'Read native fabric fade strokes':'Updated native builder settings',await current.editControl(name,a));}catch(error){if(name==='get_fabric_fade'||name==='edit_fabric_fade')return fail(error instanceof Error?error.message:'Could not edit fabric fading.');throw error;}
          }
          case 'get_panelling': {
            if(!g.panelling)return fail('Panelling is not available for this garment.');
            g.panelling({action:'open'});
            for(let attempt=0;attempt<40;attempt++){
              await new Promise(resolve=>setTimeout(resolve,250));
              const data=live().garment.panelling?.({action:'read'}) as {surfaces?:unknown[]};
              if(data?.surfaces?.length)return ok('Read native panel surfaces and seams',data);
            }
            return fail('Panel geometry is still loading. Retry get_panelling before drawing seams.');
          }
          case 'get_detail_geometry': {
            g.openDetails?.();
            for(let attempt=0;attempt<40;attempt++){
              await new Promise(resolve=>setTimeout(resolve,250));
              const geometry=live().garment.detailGeometry;
              if(geometry)return ok('Read native detail placement geometry',geometry);
            }
            return fail('Detail geometry is still loading. Retry before positioning trims.');
          }
          case 'edit_panel_seam': {
            if(!g.panelling)return fail('Panelling is not available for this garment.');
            type PanelRead={panels?:{id:string;parent?:string}[]};
            const before=new Set(((live().garment.panelling?.({action:'read'}) as PanelRead)?.panels??[]).map(p=>p.id));
            const seam=g.panelling({...a,action:'edit'}) as {id:string;surface:string};
            // The garment re-splits its panels after a render. Wait for that, then return the panels this seam
            // created so they can be coloured straight away with set_part_colour.
            for(let attempt=0;attempt<24;attempt++){
              await new Promise(resolve=>setTimeout(resolve,250));
              const panels=((live().garment.panelling?.({action:'read'}) as PanelRead)?.panels??[]);
              const fresh=panels.filter(p=>!before.has(p.id));
              if(fresh.length)return ok('Updated the editable native panel seam',{...seam,new_panels:fresh,panels_on_surface:panels.filter(p=>p.parent===seam.surface),next:'Colour each new panel with set_part_colour using its id.'});
            }
            return ok('Updated the editable native panel seam',{...seam,next:'Read get_panelling for the resulting panel ids, then colour them with set_part_colour.'});
          }
          case 'edit_opening': {
            if(!g.panelling)return fail('Panelling is not available for this garment.');
            try{
              const made=g.panelling({...a,action:'opening',change:a.action}) as {seam_id?:string;panels?:string[];open:boolean};
              if(!made.seam_id)return ok(made.open?'Opened the panel':'Closed the opening',{...made,editable:true});
              // The fabric is re-split after a render. The new area is opened once it exists.
              for(let attempt=0;attempt<32;attempt++){
                await new Promise(resolve=>setTimeout(resolve,250));
                const cut=live().garment.panelling?.({action:'opening',change:'finish',seam_id:made.seam_id,open:made.open}) as {panels:string[]}|undefined;
                if(cut?.panels.length)return ok(made.open?'Cut a real opening in the garment':'Added a shaped panel',{id:made.seam_id,panels:cut.panels,open:made.open,editable:true,next:made.open?'Check it with view_design. The inside colour follows the garment.':'Colour each panel with set_part_colour using its id.'});
              }
              live().garment.panelling?.({action:'opening',change:'undo',seam_id:made.seam_id});
              return fail('That outline does not enclose any fabric, so nothing was cut. Read get_panelling and keep the shape inside the surface outline.');
            }catch(error){return fail(error instanceof Error?error.message:'Could not cut the opening.');}
          }
          case 'set_garment_colour': g.setGarmentColour(a.colour, a.name); return ok(`Garment colour set to ${a.name ? `${a.name} (${a.colour})` : a.colour}`);
          case 'set_part_colour': {
            const part = g.parts.find(item => item.id === a.part || item.label.toLowerCase() === String(a.part).toLowerCase());
            if (!part) return fail(`No part "${a.part}". Parts: ${g.parts.map(item => item.id).join(', ')}.`);
            g.setPartColour(part.id, a.colour, a.include_linked !== false); return ok(`${part.label} set to ${a.colour}`);
          }
          case 'set_fabric': {
            const fabric = FABRIC_LIBRARY.find(item => item.id === a.fabric_id);
            if (!fabric) return fail(`Fabric must be one of: ${FABRIC_LIBRARY.map(item => item.id).join(', ')}.`);
            if (a.part && !g.parts.some(item => item.id === a.part)) return fail(`No part "${a.part}".`);
            g.setFabric(fabric.id, a.part); return ok(`${a.part ? `${a.part} fabric` : 'Fabric'} set to ${fabric.name} (library: ${fabric.composition}, ${fabric.gsm} GSM, representative)`);
          }
          case 'update_measurements': {
            const done: string[] = [];
            for (const change of a.changes as { id: string; value_cm: number; size?: string }[]) {
              const point = g.measurements.find(item => item.id === change.id);
              if (!point) return fail(`No measurement "${change.id}". Points: ${g.measurements.map(item => item.id).join(', ')}.${done.length ? ` (Already changed: ${done.join(', ')}.)` : ''}`);
              const size = (change.size ?? g.baseSize).toLowerCase();
              if (!['xs', 's', 'm', 'l', 'xl', 'xxl'].includes(size)) return fail(`Size must be xs, s, m, l, xl or xxl.`);
              g.setMeasurement(point.id, size, Math.round(change.value_cm * 10) / 10);
              done.push(`${point.label} ${size.toUpperCase()} ${change.value_cm} cm`);
            }
            return ok(`Measurements: ${done.join(', ')}`);
          }
          case 'set_wash': if (!Object.keys(a).length) return fail('Choose a look, a wash type or a setting to change.'); g.setWash(a as WashRequest); return ok(a.type === 'none' && !a.look ? 'Removed the wash' : a.look ? `Applied the ${a.look} look` : a.type ? `Applied a ${a.type} wash` : 'Updated the wash');
          case 'open_page': if (!g.openPage) return fail('This page is not available here.'); g.openPage(a.page); return ok('Opened it for the user. They take it from there.');
          case 'get_settings': case 'change_settings': {
            const change = name === 'change_settings';
            if (a.item === 'label') {
              const { labels } = h.labels.read(), label = labels.find(item => item.id === a.id);
              if (!label) return change || a.id ? fail(`Choose a label id: ${labels.map(item => item.id).join(', ') || 'there are no labels yet'}.`) : ok('Listed the labels', labels.map(item => ({ id: item.id, name: item.name, category: item.category })));
              if (!change) return ok('Read the label settings', { id: label.id, settings: present(label, LABEL_RULES), accepts: accepts(LABEL_RULES) });
              h.labels.write(doc.saveLabel(labels, changeLabel(label, a.changes)), label.id); return ok('Updated the label settings');
            }
            if (a.item === 'packaging') {
              const state = h.packaging.read(), design = state.designs[state.active];
              if (!change) return ok('Read the packaging settings', { settings: present(design, PACKAGING_RULES), accepts: accepts(PACKAGING_RULES) });
              h.packaging.write(doc.withDesign(state, changePackaging(design, a.changes))); return ok('Updated the packaging settings');
            }
            if (!g.editControl) return fail('These settings are not available in this workspace.');
            return ok(change ? 'Updated the settings' : 'Read the settings', await g.editControl(name, a));
          }
          case 'set_stitching_colour': g.setStitching(a.colour); return ok(`Stitching set to ${a.colour}`);
          case 'add_spec_note': g.addNote(a.section, a.text); return ok(`Added a ${a.section} note`);
          case 'draw_custom_part': {
            const file = env.attachments[a.image - 1];
            if (!file) return fail(`There is no attachment #${a.image}. Ask the user to attach a photo of the part.`);
            if (file.kind !== 'image') return fail('That attachment is not a photo; ask for a photo of the part.');
            env.progress('Drawing your ' + a.part + ' from the photo');
            const drawn = await g.drawPart({ part: a.part, image: file.dataUrl, view: a.view }, env.signal, env.progress);
            return ok(`Drew a custom ${a.part} from ${file.name} and put it on the garment`, { preview: drawn.preview, name: drawn.name, ...(drawn.note ? { check: drawn.note } : {}) });
          }

          /* Artwork */
          case 'get_artwork_controls':return ok('Read native artwork controls',artworkControls(artworkSiblings(h.artwork.read().elements,a.id),a.id,a.effect,a.stroke_id));
          case 'edit_artwork_structure':case 'trace_artwork':{
            const {elements,scene}=h.artwork.read();
            const result=name==='trace_artwork'?await traceArtwork(elements,a as never,env.signal):NESTED_STRUCTURE.has(a.operation)?await editNested(elements,a.id,list=>editAdvancedArtwork(list,scene,a as never)):await editAdvancedArtwork(elements,scene,a as never);
            h.artwork.write(result.elements,result.selectedId);return ok(result.summary,result.data);
          }
          case 'create_text': case 'create_shape': case 'create_pattern': case 'update_pattern': case 'place_object':case 'update_object': case 'transform_objects': case 'align_objects':
          case 'arrange_layer': case 'paint_artwork_wear': case 'edit_artwork_properties': case 'edit_artwork_brush': case 'edit_artwork_finish': case 'apply_effect': case 'apply_image_filter': case 'delete_objects': case 'replace_all_artwork': {
            // A print that isn't in the pattern list: draw one repeat tile, then it is an ordinary editable pattern.
            if(name==='create_pattern'&&a.pattern==='custom'){
              if(typeof a.motif!=='string'||a.motif.trim().length<3)return fail('Describe the motif for the custom pattern.');
              env.progress('Drawing your pattern');
              const tile=await env.generateImage({prompt:`One square repeat tile of an all-over garment print: ${a.motif.trim()}. Motifs spread evenly to every edge and wrap across the edges so the tile repeats without visible seams. Flat colour, no shading, no garment, no text.`,kind:'pattern-tile',transparent:typeof a.ground==='string',colours:a.colours});
              const size=await imagePixels(tile);
              a.source={src:tile,width:size.width,height:size.height,name:String(a.name||'Custom pattern')};
            }
            if((name==='create_text'||name==='update_object')&&typeof a.font==='string'){
              const {ensureStudioFont}=await import('../../lib/studioFontCatalog');
              await ensureStudioFont(a.font);
            }
            const { elements: canvasElements, scene } = h.artwork.read();
            if (a.side && scene.sided && a.side !== scene.side) h.artwork.showSide(a.side);
            const sceneNow = a.side && scene.sided ? { ...scene, side: a.side as 'front' | 'back' } : scene;
            const edit = (elements: DesignElement[]) => name === 'create_text' ? art.createText(elements, sceneNow, a as never)
              : name === 'create_shape' ? art.createShape(elements, sceneNow, a as never)
              : name === 'create_pattern' ? art.createPattern(elements, sceneNow, a as never, h.artwork.patternTargets)
              : name === 'place_object' ? art.placeArtwork(elements,sceneNow,a as never)
              : name === 'update_pattern' ? art.updatePattern(elements, sceneNow, a as never)
              : name === 'update_object' ? art.updateObject(elements, sceneNow, a as never)
              : name === 'transform_objects' ? art.transformObjects(elements, a as never)
              : name === 'align_objects' ? art.alignObjects(elements, sceneNow, a as never)
              : name === 'arrange_layer' ? art.arrangeLayer(elements, a as never)
              : name === 'paint_artwork_wear' ? paintArtworkWear(elements,a as never)
              : name === 'edit_artwork_properties' ? editArtworkProperties(elements,a as never)
              : name === 'edit_artwork_brush' ? editArtworkBrush(elements,a as never)
              : name === 'edit_artwork_finish' ? editArtworkFinish(elements,sceneNow,a as never)
              : name === 'apply_effect' ? art.applyEffect(elements, a as never)
              : name === 'apply_image_filter' ? art.applyImageFilter(elements, a as never)
              : name === 'delete_objects' ? art.deleteObjects(elements, a as never)
              : art.clearSide(elements, sceneNow, a.side ?? scene.side);
            const result = (name === 'apply_effect' && a.effect !== 'faded' ? effectOnPart(canvasElements, a.id, (list, id) => art.applyEffect(list, { ...a, id } as never)) : null)
              ?? (NESTED_TOOLS.has(name) ? await editNested(canvasElements, a.id, edit) : edit(canvasElements));
            if((name==='place_object'&&a.part)||(name==='transform_objects'&&(a.width!==undefined||a.height!==undefined))){
              const {fitTextInk}=await import('../../lib/assistant/fitTextInk');
              const ids=new Set(name==='place_object'?[a.id]:a.ids as string[]);
              result.elements=await Promise.all(result.elements.map(element=>ids.has(element.id)?fitTextInk(element):Promise.resolve(element)));
            }
            h.artwork.write(result.elements, result.selectedId);
            if(name==='place_object'&&a.part&&a.edge_crop_percent!==undefined){
              const {fitPartEdgeCrop}=await import('../../lib/assistant/fitPartEdgeCrop');
              // Let the same native mask used by drag/drop settle before measuring.
              await new Promise(resolve=>setTimeout(resolve,250));
              const current=live().artwork.read(),element=current.elements.find(row=>row.id===a.id);
              if(!element)throw Error('The placed artwork is no longer available.');
              const fitted=await fitPartEdgeCrop(element,Number(a.edge_crop_percent),env.signal);
              live().artwork.write(current.elements.map(row=>row.id===element.id?fitted.element:row),result.selectedId);
              return ok('Placed editable artwork with a measured fabric-edge crop',{...result.data,visible_frame_fraction:fitted.coverage,edge_crop_percent:a.edge_crop_percent});
            }
            // Two-colour patterns: the ground goes on the covered garment or parts, through the Builder's own colour operations.
            if (name === 'create_pattern' && typeof a.ground === 'string' && /^#[0-9a-f]{6}$/i.test(a.ground) && h.artwork.read().kind === 'garment') {
              const parts = [...(a.parts ?? []), ...(a.target ? [a.target] : [])] as string[];
              const owned = parts.filter(part => g.parts.some(item => item.id === part));
              if (owned.length) owned.forEach(part => g.setPartColour(part, a.ground, false)); else if (!parts.length && a.cover !== 'area') g.setGarmentColour(a.ground);
              return ok(`${result.summary}, on ${a.ground}`, result.data);
            }
            return ok(result.summary, result.data);
          }
          case 'add_distress': {
            const { elements, scene } = h.artwork.read();
            if (!scene.sided) return fail('Wear and holes go on a garment, not on an artwork canvas.');
            const sceneNow = a.side && a.side !== scene.side ? (h.artwork.showSide(a.side), { ...scene, side: a.side as 'front' | 'back' }) : scene;
            const result = art.addDistress(elements, sceneNow, a as never);
            h.artwork.write(result.elements, result.selectedId);
            return ok(result.summary, result.data);
          }
          case 'draw_artwork': case 'edit_drawn_shapes': {
            const { elements, scene } = h.artwork.read();
            if (a.side && scene.sided && a.side !== scene.side) h.artwork.showSide(a.side);
            const result = name === 'draw_artwork' ? drawArtwork(elements, scene, a as never) : editDrawnShapes(elements, scene, a as never);
            h.artwork.write(result.elements, result.selectedId);
            return ok(result.summary, result.data);
          }
          case 'resize_canvas': {
            const {elements,scene,kind}=h.artwork.read();
            if(kind!=='asset'||!h.artwork.resizeCanvas)return{ok:false,error:'The canvas size belongs to Artwork Studio. On a garment, resize the artwork instead.'};
            const size={width:Math.round(Number(a.width)),height:Math.round(Number(a.height))},dx=(size.width-scene.area.width)/2,dy=(size.height-scene.area.height)/2;
            const moved=dx||dy?elements.map(item=>item.canvasTexture||item.canvasBackdrop?item:{...item,x:item.x+dx,y:item.y+dy}):elements;
            h.artwork.resizeCanvas(size,resizeCanvasTextures(moved,size.width,size.height));
            return ok(`Set the canvas to ${size.width} × ${size.height}`,{...size,centre:{x:size.width/2,y:size.height/2},note:'Existing artwork kept its size and stayed centred. Place and size new artwork inside this canvas.'});
          }
          case 'edit_canvas_background': {
            const {elements,scene,kind}=h.artwork.read();
            if(kind!=='asset')return{ok:false,error:'Backgrounds belong to an artwork canvas. On a garment, use the garment colour, a wash or create_pattern.'};
            const old=backdropLayer(elements);
            if(a.remove){h.artwork.write(putBackdrop(elements,scene.area,null));return ok(old?'Removed the background':'There was no designed background');}
            const look=a.look?BACKDROP_LOOKS.find(item=>item.id===a.look):undefined;
            if(a.look&&!look)return{ok:false,error:'Choose one of the background looks: '+BACKDROP_LOOKS.map(item=>item.id).join(', ')+'.'};
            const source=a.picture_id?elements.find(item=>item.id===a.picture_id):undefined;
            if(a.picture_id&&source?.type!=='image')return{ok:false,error:'picture_id must be a placed image. Place or generate it first.'};
            const given=Object.fromEntries((['art','colours','tint','angle','scale','x','y','softness','warp','grain','surface','edge','seed'] as const).filter(key=>a[key]!==undefined).map(key=>[key,a[key]]));
            const settings={...(look?look.settings:old?.canvasBackdrop??defaultBackdrop()),...(old?.canvasBackdrop?.picture?{picture:old.canvasBackdrop.picture}:{}),...(source?{art:'picture',picture:source.content,scale:100,softness:0}:{}),...given,...(a.grain_size!==undefined?{grainSize:a.grain_size}:{}),...(a.grain_patchy!==undefined?{grainPatchy:a.grain_patchy}:{}),...(a.grain_colour!==undefined?{grainColour:a.grain_colour}:{}),...(a.surface_size!==undefined?{surfaceScale:a.surface_size}:{}),...(a.creases?{creases:(a.creases as Partial<Crease>[]).map(newCrease)}:{}),...(a.surface_amount!==undefined?{surfaceAmount:a.surface_amount}:{}),...(a.edge_amount!==undefined?{edgeAmount:a.edge_amount}:{})} as BackdropSettings;
            await readyBackdrop(settings);
            h.artwork.write(putBackdrop(elements,scene.area,settings).map(item=>item.id===source?.id?{...item,hidden:true}:item));
            const {picture:_picture,...shown}=settings;
            return ok('Designed the background',{id:backdropLayer(h.artwork.read().elements)?.id,...shown});
          }
          case 'edit_canvas_texture': {
            const {elements,scene,kind}=h.artwork.read();
            if(kind!=='asset')return{ok:false,error:'Canvas textures apply to an artwork canvas. For placed graphics use apply_image_filter grain on an image or apply_effect grain on text, shapes and drawings.'};
            const placement=a.placement==='above'?'above':'behind',previous=elements.find(row=>row.canvasTexture?.placement===placement),settings={...(previous?.canvasTexture??defaultCanvasTexture(placement)),...a,...(a.creases?{creases:(a.creases as Partial<Crease>[]).map(newCrease)}:{}),placement};
            const next=putCanvasTexture(elements,scene.area,a.style==='none'?null:settings as never,placement);h.artwork.write(next,previous?.id);
            return ok(a.style==='none'?'Removed the canvas texture':'Updated the editable canvas texture',{layers:next.filter(row=>row.canvasTexture).map(row=>({id:row.id,name:row.layerName,...row.canvasTexture}))});
          }
          case 'view_design': {
            const { scene, kind } = h.artwork.read();
            // Construction/material previews omit artwork wear. Inspect the complete garment,
            // including distress and graphics, even after reading panel geometry.
            if(kind==='garment')h.showSection?.('Artwork & Graphics');
            if (kind === 'garment' && a.side && a.side !== scene.side) h.artwork.showSide(a.side);
            if(kind==='garment')for(let attempt=0;attempt<60;attempt++){
              if(env.signal.aborted)throw new DOMException('Stopped','AbortError');
              const host=[...document.querySelectorAll<HTMLElement>('[data-ai-canvas-host]')].find(el=>el.getBoundingClientRect().width>80);
              if(host&&Number(host.dataset.garmentMaskCount)>0&&host.dataset.garmentLayoutReady!=='false')break;
              await new Promise(resolve=>setTimeout(resolve,100));
            }
            const image = await snapshotDesign();
            const reference=env.attachments.find(file=>file.kind==='image'&&!file.loose);
            let comparison:unknown;
            if(reference){try{const [source,result]=await Promise.all([analyseReference(reference.dataUrl),analyseReference(image,Boolean(reference.cutout))]);comparison=compareReferenceAnalyses(source,result)}catch{comparison={unavailable:true,note:'Use visual comparison; image diagnostics could not be calculated.'}}}
            return ok(`Looked at the ${kind === 'garment' ? `${a.side ?? scene.side} of the garment` : 'canvas'}`, { image, comparison, layout_check:kind==='asset'?canvasLayoutCheck(h.artwork.read().elements):undefined });
          }
          case 'select_object': {
            const id = a.id ? String(a.id) : null;
            if (id && !h.artwork.read().elements.some(item => item.id === id)) return fail(`No object has id ${id}.`);
            h.artwork.select(id); return ok(id ? 'Selected it' : 'Cleared the selection');
          }
          case 'show_side': {
            if (!h.artwork.read().scene.sided) return fail('This canvas has no front and back.');
            h.artwork.showSide(a.side); return ok(`Showing the ${a.side}`);
          }
          case 'place_reference_image': {
            const file = env.attachments[a.attachment - 1];
            if (!file) return fail(`There is no attachment #${a.attachment}. Attachments: ${env.attachments.map((item, index) => `#${index + 1} ${item.name}`).join(', ') || 'none'}.`);
            // Artwork on a reference is made again with the editor's tools; a picture of it is never lifted out.
            if (!wantsPictureKept(env.request)) return fail('Do not put a picture on the artwork. Recreate it: measure_outlines on this attachment (crop to the graphic), then draw_artwork with those outlines, create_text for lettering and create_shape for simple forms.');
            const { elements, scene } = h.artwork.read();
            const result = art.placeImage(elements, a.side && scene.sided ? { ...scene, side: a.side } : scene, { src: file.dataUrl, pixels: { width: file.width, height: file.height }, x: a.x, y: a.y, width: a.width, name: a.name ?? file.name, remove_background: a.remove_background, side: a.side });
            h.artwork.write(result.elements, result.selectedId);
            return ok(result.summary, result.data);
          }
          case 'measure_outlines': {
            const file = env.attachments[a.attachment - 1];
            if (!file) return fail(`There is no attachment #${a.attachment}.`);
            const source = file.cutout ?? file.dataUrl, cut = a.crop ? await cropImage(source, a.crop) : null;
            env.progress('Measuring the outlines');
            const set = await measureOutlines(cut?.dataUrl ?? source, a.colours, env.signal);
            if (!set.outlines.length) return fail('No clear outlines here. Crop closer to the graphic, or draw it by eye with draw_artwork.');
            return ok(`Measured ${set.outlines.length} outlines`, { grid_width: 1000, grid_height: set.gridHeight, outlines: set.outlines.map(({ path, share, ...item }) => ({ ...item, percent: Math.round(share * 1000) / 10, points: path.nodes.length })), ...(set.left ? { smaller_marks_left_out: set.left } : {}),
              note: 'Use outline in place of d in draw_artwork to draw one of these exactly, with your own part name, colour and effects. Draw over the print (over) or use a frame with this grid_height. Skip outlines that are fabric, folds or shadow. Lettering you can read becomes create_text; blurred or broken outlines are better drawn by eye.' });
          }
          case 'finish_redraw': {
            const { elements } = h.artwork.read(), rough = elements.some(item => item.id === a.id && isStandIn(item));
            try { h.artwork.write(finishRedraw(elements, a.id, a.made), a.made.at(-1)); } catch (error) { return fail((error as Error).message); }
            return ok(rough ? 'Swapped the rough shapes for the redraw' : 'Hid the original picture under the redraw', { ids: a.made });
          }
          case 'edit_artwork_image': {
            const target = h.artwork.read().elements.find(row => row.id === a.id);
            if (!target) return fail(`No artwork object has id ${a.id}.`);
            const issue = art.imageEditIssue(target);
            if (issue) return fail(issue);
            const edited = await env.editImage({ source: target.content, change: a.change });
            // The user may have moved or restyled it meanwhile: change only its picture.
            const { elements } = live().artwork.read(), current = elements.find(row => row.id === a.id);
            if (!current || current.content !== target.content) return fail('The picture was changed or removed while this was being made, so nothing was replaced.');
            const result = art.setImageVersion(elements, a.id, { content: edited.image, label: a.change, pixels: { width: edited.width, height: edited.height } }, !edited.transparent);
            live().artwork.write(result.elements, result.selectedId);
            return ok(result.summary, { id: a.id, note: 'Raster picture. The earlier version is kept under Versions in the image panel.' });
          }
          case 'generate_artwork': {
            // Drawings, marks and lettering are made with the editor's own tools, so people can change every part.
            if (a.reason && a.reason !== 'user-asked-for-picture' && DRAWN_KINDS.includes(a.kind)) return fail('Draw this with draw_artwork so the user can edit every shape. A picture is only for a photo, a texture, or when the user asked for a picture.');
            if (a.reason !== 'user-asked-for-picture' && (a.kind === 'reference' || a.reason === 'photo-realism' && env.attachments.some(file => !file.loose))) return fail('Recreate the reference with draw_artwork, measure_outlines and create_text. A generated picture cannot be edited.');
            const image = await env.generateImage({ prompt: a.prompt, kind: a.kind, transparent: a.transparent, colours: a.colours, shape: a.shape });
            const pixels = await imagePixels(image);
            const { elements, scene } = live().artwork.read();
            const result = art.placeImage(elements, a.side && scene.sided ? { ...scene, side: a.side } : scene, { src: image, pixels, x: a.x, y: a.y, width: a.width, name: `AI ${a.name ?? a.kind}`, side: a.side });
            live().artwork.write(result.elements, result.selectedId);
            return ok(`Generated and placed "${a.name ?? a.kind}" (raster image)`, { ...result.data, note: 'This is a picture, so its parts cannot be edited one by one. Offer to rebuild it as editable shapes with draw_artwork.' });
          }

          /* Labels */
          case 'create_label': { const { labels } = h.labels.read(), result = doc.createLabel(labels, { category: a.category as LabelCategory, preset: a.preset }); h.labels.write(result.labels, result.id); return ok(result.summary, { label_id: result.id }); }
          case 'update_label': { const result = doc.updateLabel(h.labels.read().labels, a as never); h.labels.write(result.labels, a.label_id); return ok(result.summary); }
          case 'set_label_dimensions': { const result = doc.setLabelDimensions(h.labels.read().labels, a as never); h.labels.write(result.labels, a.label_id); return ok(result.summary); }
          case 'apply_label_preset': { const result = doc.setLabelPreset(h.labels.read().labels, a as { label_id: string; preset: keyof typeof LABEL_PRESETS }); h.labels.write(result.labels, a.label_id); return ok(result.summary); }
          case 'apply_brand_to_label': { const result = doc.brandLabel(h.labels.read().labels, a as never, env.brand); h.labels.write(result.labels, a.label_id); return ok(result.summary); }
          case 'select_label': { const { labels } = h.labels.read(); if (!labels.some(item => item.id === a.label_id)) return fail(`No label has id ${a.label_id}.`); h.labels.write(labels, a.label_id); return ok('Opened the label'); }
          case 'delete_label': { const result = doc.deleteLabel(h.labels.read().labels, a as never); h.labels.write(result.labels, null); return ok(result.summary); }

          case 'get_surface_artwork':case 'edit_surface_artwork':case 'place_surface_image':case 'edit_surface_structure':case 'trace_surface_artwork': {
            const labelArea=a.area==='labels';
            const label=labelArea?h.labels.read().labels.find(row=>row.id===a.label_id):undefined;
            if(labelArea&&!label)return fail('Choose an existing label id.');
            const selectedLabel=label&&a.face?switchTagFace(label,a.face):label;
            const packaging=h.packaging.read(),design=packaging.designs[packaging.active],panel=a.panel??design.selectedPanel;
            const selectedDesign={...design,selectedPanel:panel};
            const surface=selectedLabel?readLabelSurface(selectedLabel):readPackagingSurfaces(selectedDesign)[panel as keyof ReturnType<typeof readPackagingSurfaces>];
            if(!surface)return fail('Choose a panel offered by the packaging template.');
            if(name==='get_surface_artwork')return ok('Read native surface artwork',{area:a.area,units:'mm',width:surface.surface.width,height:surface.surface.height,objects:art.artworkSummary(surface.document.elements,{side:'front',sided:false,area:{x:0,y:0,width:surface.surface.width,height:surface.surface.height},unitsPerCm:10,ink:'#171717'},true)});
            let edit=a;
            if(name==='place_surface_image'){const file=env.attachments[Number(a.attachment)-1];if(!file||file.kind!=='image')return fail('Choose an attached image.');edit={...a,operation:'image',image_src:file.dataUrl,image_pixels:{width:file.width,height:file.height}};}
            let result=name==='edit_surface_structure'||name==='trace_surface_artwork'?await editNativeSurfaceStructure(surface,a.edit,env.signal,name==='trace_surface_artwork'):editNativeSurface(surface,edit as never);
            // A graphic from an attachment becomes shapes at once, so labels and packaging never carry a picture of it either.
            if(name==='place_surface_image'&&!wantsPictureKept(env.request)&&result.selectedId)result=await editNativeSurfaceStructure(result.value,{id:result.selectedId,colours:12,detail:75,expand:true,ignore_white:false} as never,env.signal,true);
            if(selectedLabel){const next=saveLabelSurface(selectedLabel,result.value);h.labels.write(h.labels.read().labels.map(row=>row.id===next.id?next:row),next.id)}
            else {const next=savePackagingSurface(selectedDesign,panel,result.value);h.packaging.write({...packaging,designs:{...packaging.designs,[packaging.active]:next}})}
            return ok(result.summary,{id:result.selectedId,area:a.area,editable:true,units:'mm'});
          }
          /* Packaging */
          case 'edit_label_layout':{const result=doc.editLabelLayout(h.labels.read().labels,a as never,/trouser|sweatpants|shorts/i.test(g.type));h.labels.write(result.labels,a.label_id);return ok(result.summary);}
          case 'set_packaging_type': { const result = doc.setPackagingType(h.packaging.read(), a as never); h.packaging.write(result.state); return ok(result.summary); }
          case 'update_packaging': { const result = doc.updatePackaging(h.packaging.read(), a as never); h.packaging.write(result.state); return ok(result.summary); }
          case 'add_packaging_text': { const result = doc.addPackagingText(h.packaging.read(), a as never); h.packaging.write(result.state); return ok(result.summary, { id: result.id }); }
          case 'update_packaging_element': { const result = doc.updatePackagingElement(h.packaging.read(), a as never); h.packaging.write(result.state); return ok(result.summary); }
          case 'remove_packaging_element': { const result = doc.removePackagingElement(h.packaging.read(), a as never); h.packaging.write(result.state); return ok(result.summary); }
        }
        return fail(`${name} is not available here.`);
      } catch (error) {
        if (error instanceof art.ArtworkOpError || error instanceof doc.DocOpError) return fail(error.message);
        throw error;
      }
    },
  };
}
