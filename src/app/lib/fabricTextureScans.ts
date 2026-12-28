import manifest from '../../assets/fabrics/sources.json';
import { FABRIC_CONSTRUCTIONS } from '../data/fabricConstructions';
import { FABRIC_LIBRARY, resolvePartMaterial, type FabricAssignments, type FabricPart, type GarmentFabric } from '../data/garmentFabrics';

export type FabricSourceType = 'scan-cc0' | 'scan-ccby' | 'ceriga-owned' | 'procedural';
export type FabricSourceStatus = 'verified' | 'review-required' | 'unresolved';

export interface FabricSourceRecord {
  fabricPresetId: string;
  sourceType: FabricSourceType;
  sourceStatus: FabricSourceStatus;
  /** Retained for existing review consumers; validated against sourceStatus. */
  status: FabricSourceStatus;
  reason: string;
  source?: {
    assetId: string; provider: string; page: string; evidenceUrl: string; constructionEvidence: string;
    license: string; licenseUrl: string; licensePage: string; download: string;
    originalFilename: string; originalFile: string; normalizedFile: string;
    sourceSha256: string; normalizedSha256: string;
    attribution?: { creator: string; assetName: string; sourceUrl: string; license: string; text: string };
    ownership?: { owner: string; redistributionPermission: string };
  };
  procedural?: { generator: string; version: number; recipe: string; seed: number; recommendedTextureScale?: number };
  /** Ribs, pile, meshes and plain weaves look alike inside and out, so the inside uses the face. */
  sameBothSides?: boolean;
  reverse?: {
    normalizedFile: string; normalizedSha256: string; description: string;
    sourceType?: FabricSourceType;
    sourceStatus?: FabricSourceStatus;
    license?: string;
    procedural?: { generator: string; version: number; recipe: string; seed: number };
  };
}
interface MaterialRule {
  family: string;
  /** Whole swatch repeat in the garment's 2048-unit reference canvas, not a stitch size. */
  textureScale: number;
  textureOpacity: number;
  contrast: number;
  brightnessCorrection: number;
  tilingDensity: number;
  rotation: number;
  direction: string;
  recommendedUses: string[];
}

/** Each recipe owns its construction map; the map's own repeat is recorded beside it when it is generated. */
function materialRule(fabric: GarmentFabric): MaterialRule {
  const construction = FABRIC_CONSTRUCTIONS[fabric.textureType], record = fabricSourceRecord(fabric);
  return { family: construction.family, direction: construction.direction, textureScale: record.procedural?.recommendedTextureScale ?? 240, textureOpacity: construction.opacity,
    contrast: 1, brightnessCorrection: 0, tilingDensity: 1, rotation: 0, recommendedUses: fabric.category === 'Rib' ? ['body', 'cuff', 'neck'] : ['body', 'sleeve'] };
}

export const FABRIC_SOURCES = manifest.presets as FabricSourceRecord[];
export const FABRIC_SOURCE_RESEARCH = manifest.research;

export function validateFabricSources(records: readonly FabricSourceRecord[], ids: readonly string[]): void {
  if (records.length !== ids.length || new Set(records.map(record => record.fabricPresetId)).size !== ids.length) throw new Error('Missing or duplicate fabric source records');
  const seen = new Set<string>();
  for (const record of records) {
    if (!ids.includes(record.fabricPresetId) || !record.reason) throw new Error('Unknown fabric or missing source explanation');
    if (!['scan-cc0', 'scan-ccby', 'ceriga-owned', 'procedural'].includes(record.sourceType)
      || !['verified', 'review-required', 'unresolved'].includes(record.sourceStatus)
      || record.status !== record.sourceStatus) throw new Error(`Invalid source type/status: ${record.fabricPresetId}`);
    if (record.sourceStatus === 'unresolved') {
      if (record.source || record.reverse || record.procedural) throw new Error(`Unresolved fabric must not have a substitute: ${record.fabricPresetId}`);
      continue;
    }
    const source = record.source;
    if (!source) throw new Error(`Missing material provenance: ${record.fabricPresetId}`);
    if (record.sourceType === 'scan-cc0' && source.license !== 'CC0-1.0') throw new Error('Restricted CC0 license');
    if (record.sourceType === 'scan-ccby') {
      const attribution = source.attribution;
      if (!['CC-BY-4.0', 'CC-BY-3.0'].includes(source.license) || !attribution
        || ![attribution.creator, attribution.assetName, attribution.sourceUrl, attribution.license, attribution.text].every(value => typeof value === 'string' && value.trim())
        || attribution.license !== source.license) throw new Error('Incomplete commercial CC-BY attribution');
    }
    if (record.sourceType === 'ceriga-owned' && (!source.ownership?.owner.trim() || !source.ownership.redistributionPermission.trim())) throw new Error('Missing ownership/redistribution permission');
    if (record.sourceType === 'procedural') {
      const recipe = record.procedural;
      if (!recipe?.generator.trim() || !recipe.recipe.trim() || !Number.isInteger(recipe.version) || recipe.version < 1
        || !Number.isInteger(recipe.seed) || source.license !== 'LicenseRef-Ceriga-Authored') throw new Error('Missing authored construction recipe');
    } else if (record.procedural) throw new Error('Photograph cannot use procedural provenance');
    for (const key of ['assetId', 'provider', 'page', 'evidenceUrl', 'constructionEvidence', 'licenseUrl', 'licensePage', 'download', 'originalFilename', 'originalFile', 'normalizedFile', 'sourceSha256', 'normalizedSha256'] as const) {
      if (typeof source[key] !== 'string' || !source[key].trim()) throw new Error(`Missing ${key}: ${record.fabricPresetId}`);
    }
    if (![source.sourceSha256, source.normalizedSha256].every(hash => /^[a-f0-9]{64}$/.test(hash))) throw new Error('Invalid texture checksum');
    // All major IDs are distinct constructions. Copies/renames/crops cannot disguise shared provenance.
    const keys = [`asset:${source.provider}:${source.assetId}`, `path:${source.originalFile}`, `path:${source.normalizedFile}`, `hash:${source.sourceSha256}`, `hash:${source.normalizedSha256}`];
    if (record.reverse && record.sameBothSides) throw new Error(`Two answers for the inside of ${record.fabricPresetId}`);
    if (record.reverse) {
      if (!record.reverse.description.trim() || !record.reverse.normalizedFile.trim() || !/^[a-f0-9]{64}$/.test(record.reverse.normalizedSha256)) throw new Error('Incomplete reverse material provenance');
      const reverse = record.reverse;
      if (reverse.sourceType !== undefined || reverse.sourceStatus !== undefined || reverse.procedural !== undefined || reverse.license !== undefined) {
        const recipe = reverse.procedural;
        if (reverse.sourceType !== 'procedural' || !['review-required', 'verified'].includes(reverse.sourceStatus ?? '')
          || reverse.license !== 'LicenseRef-Ceriga-Authored' || !recipe?.generator.trim() || !recipe.recipe.trim()
          || !Number.isInteger(recipe.version) || recipe.version < 1 || !Number.isInteger(recipe.seed)) {
          throw new Error('Incomplete independently authored reverse provenance');
        }
      }
      keys.push(`path:${record.reverse.normalizedFile}`, `hash:${record.reverse.normalizedSha256}`);
    }
    for (const key of keys) {
      if (seen.has(key)) throw new Error(`Shared construction texture: ${key}`);
      seen.add(key);
    }
  }
}
validateFabricSources(FABRIC_SOURCES, FABRIC_LIBRARY.filter(fabric => !fabric.textureOf).map(fabric => fabric.id));

export function fabricSourceRecord(fabric: GarmentFabric): FabricSourceRecord {
  return FABRIC_SOURCES.find(record => record.fabricPresetId === (fabric.textureOf ?? fabric.id))
    ?? { fabricPresetId: fabric.id, sourceType: 'procedural', sourceStatus: 'unresolved', status: 'unresolved', reason: 'No dedicated source registered.' };
}

export function fabricAssignmentIssues(parts: readonly FabricPart[], value?: FabricAssignments) {
  return parts.flatMap(part => {
    const { fabric, fabricId: id, interior } = resolvePartMaterial(value, part, parts);
    if (!id) return [];
    const record = fabric && fabricSourceRecord(fabric);
    const reason = !fabric ? 'Unknown saved fabric ID.'
      : record?.sourceStatus === 'unresolved' ? record.reason
      : interior && !record?.reverse && !record?.sameBothSides ? 'No dedicated reverse-side texture source.'
      : !hasFabricScanSurface(fabric, interior) ? 'Registered texture map unavailable.' : undefined;
    if (!reason) return [];
    return [{ partId: part.id, partLabel: part.label, fabricId: id, fabricName: fabric?.name ?? id, reason }];
  });
}

export function fabricMaterial(fabric: GarmentFabric) {
  return { ...materialRule(fabric), roughness: fabric.roughness, sheen: fabric.sheen,
    structure: fabric.structure, thickness: fabric.thickness, calibrated: fabricSourceRecord(fabric).status === 'verified' };
}

const imageLoaders = import.meta.glob<string>(['../../assets/fabrics/*.png', '../../assets/fabrics/procedural/*.png', '!../../assets/fabrics/procedural/*-source.png'], { query: '?inline', import: 'default' });
const images = new Map<string, string>();
const imageLoads = new Map<string, Promise<void>>();
let revision = 0;

const wideRib = FABRIC_LIBRARY.find(item => item.id === 'rib-wide')!;
/** A part with its own rib width wears the bold rib texture, sized so its ribs sit that far apart. */
const ribSized = (fabric: GarmentFabric): GarmentFabric => fabric.look?.ribPitch && fabric.category === 'Rib'
  ? { ...wideRib, look: { ...fabric.look, scale: fabric.look.ribPitch / (materialRule(wideRib).textureScale / 16) * (fabric.look.scale ?? 1),
    // Ottoman ribs run around the body, so they stay horizontal.
    ...(fabric.textureType === 'rib-ottoman' ? { angle: (fabric.look.angle ?? 0) + 90 } : {}) } } : fabric;

function fabricScanPath(source: GarmentFabric, interior: boolean): string | undefined {
  const fabric = ribSized(source);
  const record = fabricSourceRecord(fabric);
  if (record.sourceStatus === 'unresolved' || !record.source) return undefined;
  const filename = interior && !record.sameBothSides ? record.reverse?.normalizedFile : record.source.normalizedFile;
  return filename ? `../../assets/fabrics/${filename}` : undefined;
}

export function hasFabricScanSurface(fabric: GarmentFabric, interior = false): boolean {
  const path = fabricScanPath(fabric, interior);
  return path !== undefined && Object.hasOwn(imageLoaders, path);
}

export function getFabricScanAssetRevision(): number {
  return revision;
}

export async function preloadFabricScanSurfaces(
  surfaces: readonly { fabric: GarmentFabric; interior?: boolean }[],
): Promise<void> {
  const paths = new Set<string>();
  for (const { fabric, interior = false } of surfaces) {
    const path = fabricScanPath(fabric, interior);
    if (!path) continue;
    if (!Object.hasOwn(imageLoaders, path)) {
      throw new Error(`Registered source has no bundled map: ${fabric.id} ${path}`);
    }
    paths.add(path);
  }
  await Promise.all([...paths].map(path => {
    if (images.has(path)) return Promise.resolve();
    const pending = imageLoads.get(path);
    if (pending) return pending.then(() => undefined);
    const load = imageLoaders[path]();
    const promise = load.then(image => {
      images.set(path, image);
      imageLoads.delete(path);
      revision += 1;
    }).catch(error => {
      imageLoads.delete(path);
      throw error;
    });
    imageLoads.set(path, promise);
    return promise;
  }));
}

const FINISH_DEPTH = { standard: 1, brushed: .55, peached: .7, mercerised: .85 } as const;
/** The brand's fabric look edits (see FabricLook), clamped. */
export const lookScale = (fabric: GarmentFabric) => Math.max(.25, Math.min(4, fabric.look?.scale ?? 1));
export const lookDepth = (fabric: GarmentFabric) => Math.max(0, Math.min(2.5, fabric.look?.depth ?? 1)) * FINISH_DEPTH[fabric.look?.finish ?? 'standard'];

/** Direction the texture is laid, degrees. */
export const fabricAngle = (fabric: GarmentFabric) => ribSized(fabric).look?.angle ?? 0;

export function fabricScanSurface(chosen: GarmentFabric, interior = false) {
  const fabric = ribSized(chosen);
  const record = fabricSourceRecord(fabric);
  if (record.sourceStatus === 'unresolved' || !record.source) return undefined;
  const path = fabricScanPath(fabric, interior);
  if (!path) return undefined;
  if (!Object.hasOwn(imageLoaders, path)) throw new Error(`Registered source has no bundled map: ${fabric.id} ${path}`);
  const image = images.get(path);
  if (!image) return undefined;
  const material = fabricMaterial(fabric);
  const reverse = interior ? record.reverse : undefined;
  return { image, source: reverse?.sourceType ? `ceriga-${fabric.id}-reverse-v${reverse.procedural?.version}` : `${record.source.assetId}${interior ? '-reverse' : ''}`, sourceType: reverse?.sourceType ?? record.sourceType,
    sourceStatus: reverse?.sourceStatus ?? record.sourceStatus, repeat: material.textureScale / material.tilingDensity * lookScale(fabric),
    opacity: material.textureOpacity * material.contrast * lookDepth(fabric), brightnessCorrection: material.brightnessCorrection, rotation: material.rotation };
}

/** Close-up shading for pickers: small files, loaded only when a swatch is on screen, tinted by the colour behind them. */
const swatchUrls = import.meta.glob<string>('../../assets/fabrics/swatches/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
export const fabricSwatchUrl = (fabricId: string): string | undefined => swatchUrls[`../../assets/fabrics/swatches/${FABRIC_LIBRARY.find(fabric => fabric.id === fabricId)?.textureOf ?? fabricId}.png`];
