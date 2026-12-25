import {garmentPatternReference} from './patternGeometry';
import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { patternDefaultColors, patternDefinition } from './patternCatalog';
import { newPatternSeed, patternKind } from './patternGeometry';

export type CustomPatternSource = { src: string; name: string; width: number; height: number };
export type PatternPatch = Partial<DesignElement>;

const numericBounds: Record<string, [number, number]> = {
  patternCount: [1, 32], patternScale: [10, 400], patternSpacing: [0, 200],
  patternSpacingX: [0, 200], patternSpacingY: [0, 200], patternRotation: [-360, 360],
  patternThickness: [.1, 1000], patternSeed: [0, 0xffffffff], patternRoughness: [0, 100],
  patternVariation: [0, 100], patternSourceWidth: [1, 100000], patternSourceHeight: [1, 100000],
  patternRandomPosition: [0, 100], patternRandomRotation: [0, 180],
  patternMinScale: [10, 300], patternMaxScale: [10, 300],   opacity: [0, 100],
};
export function safePatternSource(source: unknown): source is string {
  return typeof source === 'string' && /^(data:image\/[a-z0-9.+-]+[;,]|https?:\/\/)/i.test(source);
}

/** A drag transfers appearance only, never identity, transforms or clipping targets. */
export function patternAppearance(value: unknown): PatternPatch {
  if (!value || typeof value !== 'object') return {};
  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, [min, max]] of Object.entries(numericBounds)) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) output[key] = Math.max(min, Math.min(max, input[key] as number));
  }
  if(input.patternTileCm&&typeof input.patternTileCm==='object'){const tile=input.patternTileCm as {width:number;height:number};if(Number.isFinite(tile.width)&&Number.isFinite(tile.height)&&tile.width>0&&tile.height>0)output.patternTileCm={width:Math.min(200,tile.width),height:Math.min(200,tile.height)};}
  if(typeof input.artworkUnitsPerCm==='number'&&Number.isFinite(input.artworkUnitsPerCm)&&input.artworkUnitsPerCm>0)output.artworkUnitsPerCm=input.artworkUnitsPerCm;
  if (typeof input.color === 'string') output.color = input.color;
  if (Array.isArray(input.patternColors)) output.patternColors = input.patternColors.filter(color => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)).slice(0, 8);
  for (const key of ['patternRandomise', 'flipHorizontal', 'flipVertical','patternKeepNeckPlain']) {
    if (typeof input[key] === 'boolean') output[key] = input[key];
  }
  if (safePatternSource(input.patternSource)) output.patternSource = input.patternSource;
  if (input.patternOptions && typeof input.patternOptions === 'object') {
    const options: Record<string, number | string> = {};
    for (const [key, item] of Object.entries(input.patternOptions as Record<string, unknown>).slice(0, 40)) {
      if (/^\w{1,24}$/.test(key) && (typeof item === 'string' || (typeof item === 'number' && Number.isFinite(item)))) options[key] = typeof item === 'string' ? item.slice(0, 24) : item;
    }
    output.patternOptions = options;
  }
  if (input.patternAlignment === 'independent' || input.patternAlignment === 'continuous') output.patternAlignment = input.patternAlignment;
  if (typeof input.patternSourceName === 'string') output.patternSourceName = input.patternSourceName.slice(0, 120);
  if (['grid', 'brick', 'half-drop', 'mirror', 'random', 'diamond', 'toss', 'pinwheel', 'spaced'].includes(String(input.patternRepeat))) output.patternRepeat = input.patternRepeat;
  for (const [key, min, max] of [['patternMotifScale', 20, 250], ['patternMotifRotation', -180, 180]] as const) if (typeof input[key] === 'number' && Number.isFinite(input[key])) output[key] = Math.max(min, Math.min(max, input[key] as number));
  if (typeof input.patternGround === 'string' && /^#[\da-f]{6}$/i.test(input.patternGround)) output.patternGround = input.patternGround;
  if (Array.isArray(input.patternExtraSources)) output.patternExtraSources = input.patternExtraSources.filter(item => item && safePatternSource(item.src) && Number.isFinite(item.width) && Number.isFinite(item.height)).slice(0, 3).map(item => ({ src: item.src, name: String(item.name ?? '').slice(0, 120), width: item.width, height: item.height }));
  const word = input.patternWord as Record<string, unknown> | undefined;
  if (word && typeof word.d === 'string' && word.d.length <= 200000 && !/[<>"]/.test(word.d) && typeof word.text === 'string' && typeof word.font === 'string' && Number.isFinite(word.width) && Number.isFinite(word.height)) output.patternWord = { text: word.text.slice(0, 40), font: word.font.slice(0, 80), d: word.d, width: word.width, height: word.height };
  const sett = input.patternSett as { stripes?: unknown[]; mirror?: unknown; twill?: unknown } | undefined;
  if (sett && Array.isArray(sett.stripes)) { const stripes = (sett.stripes as { color?: unknown; width?: unknown }[]).filter(item => Number.isInteger(item?.color) && Number.isFinite(item?.width)).slice(0, 24).map(item => ({ color: Math.max(0, item.color as number), width: Math.max(1, Math.min(120, item.width as number)) })); if (stripes.length >= 2) output.patternSett = { stripes, mirror: sett.mirror !== false, twill: sett.twill !== false }; }
  const fit = input.patternFit as { mode?: unknown; across?: unknown; down?: unknown } | undefined;
  if (fit && (fit.mode === 'width' || fit.mode === 'panel')) output.patternFit = { mode: fit.mode, ...(Number.isFinite(fit.across) ? { across: Math.max(1, Math.min(64, fit.across as number)) } : {}), ...(Number.isFinite(fit.down) ? { down: Math.max(1, Math.min(64, fit.down as number)) } : {}) };
  return output as PatternPatch;
}

export function initialPatternSettings(id: string, color?: string): PatternPatch {
  const definition = patternDefinition(id);
  const palette = patternDefaultColors(id).slice(0, definition?.fashion ? definition.colors?.length : undefined);
  const multicolor = (definition?.colors?.length ?? 0) > 1;
  return {
    color: multicolor ? palette[0] : color && !/^#(?:fff|ffffff)$/i.test(color) ? color : '#292929',
    patternColors: multicolor ? palette : undefined,
    patternSeed: newPatternSeed(),
    patternCount: definition?.defaultCount ?? (['pinstripes','grid','halftone'].includes(id) ? 18 : ['dots','checks','houndstooth'].includes(id) ? 12 : definition?.category === 'Classic' ? 10 : 8),
    patternOptions: undefined, patternOffsetX: 0, patternOffsetY: 0, patternAlignment: 'independent',
    opacity: 100, patternScale: id.startsWith('camo-') && !definition?.pro ? 55 : id==='topographic' ? 75 : 100, patternSpacing: 0, patternSpacingX: 0, patternSpacingY: 0,
    patternRotation: 0, patternThickness: undefined, patternRandomise: false, flipHorizontal: false, flipVertical: false,
    patternRoughness: 50, patternVariation: 50,patternTileCm:undefined,patternSeamCheck:undefined, patternSource: undefined, patternSourceName: undefined,
    patternSourceWidth: undefined, patternSourceHeight: undefined, patternRepeat: 'grid',
    patternRandomPosition: 70, patternRandomRotation: 0, patternMinScale: 70, patternMaxScale: 130,
    patternExtraSources: undefined, patternMotifScale: undefined, patternMotifRotation: undefined, patternGround: undefined, patternWord: undefined, patternSett: undefined, patternFit: undefined,
  };
}

export function changePatternType(element: DesignElement, id: string): PatternPatch {
  const initial = initialPatternSettings(id, element.color);
  return {
    ...(element.type === 'customArea' ? { customAreaPattern: id, customAreaImage: undefined, customAreaTexture: undefined } : { content: id }),
    color: initial.color, patternColors: initial.patternColors, patternThickness: undefined,
    patternSeed: element.patternSeed ?? initial.patternSeed, patternOptions: undefined,
    ...(patternDefinition(id)?.fashion || patternDefinition(patternKind(element))?.fashion ? { patternCount: initial.patternCount } : {}),
  };
}

export function customPatternSettings(source: CustomPatternSource): PatternPatch {
  return { patternSource: source.src, patternSourceName: source.name, patternSourceWidth: source.width, patternSourceHeight: source.height, patternExtraSources: undefined };
}

export function isSelectedPattern(element?: DesignElement | null) {
  return !!element && (element.type === 'pattern' || (element.type === 'customArea' && !!element.customAreaPattern));
}

export function selectedPatternKind(element?: DesignElement | null) {
  return element && isSelectedPattern(element) ? patternKind(element) : undefined;
}

/** Shared placement contract for manual drops and the assistant. Actual part bounds stay live in the renderer. */
export function garmentPatternPlacement(canvas:{width:number;height:number},part?:{id:string;bounds?:{x:number;y:number;width:number;height:number}},keepCollarPlain=true):PatternPatch {
 return {x:part?.bounds?.x??canvas.width/2,y:part?.bounds?.y??canvas.height/2,width:part?.bounds?.width??canvas.width,height:part?.bounds?.height??canvas.height,
 rotation:0,printMethod:'Fabric Print',aspectLocked:false,patternReferenceSize:garmentPatternReference(canvas.width,canvas.height),
 ...(part?{patternTarget:part.id}:{patternCoverage:'garment',patternKeepNeckPlain:keepCollarPlain})};
}
