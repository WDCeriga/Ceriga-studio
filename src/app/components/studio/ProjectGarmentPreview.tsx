import {resolveStudioArtwork} from '../../lib/studioArtwork';
import { StudioArtworkPreview } from '../builder/StudioArtworkPreview';
import type { DesignElement as StudioDesignElement } from '../builder/PrintStudioEditor';
import { useEffect, useMemo, useState } from 'react';
import type { TshirtHemStyles } from '../../data/tshirtHemStyles';
import type { TshirtStitching } from '../../data/tshirtStitching';
import type { NeckFinish } from '../../data/tshirtNeckFinish';
import type { GarmentDetail } from '../../data/garmentDetails';
import type { GarmentWash } from '../../data/garmentWash';
import type { FabricAssignments } from '../../data/garmentFabrics';
import type { GarmentLabel } from '../../data/garmentLabels';
import type { GarmentView } from '../../data/garmentView';
import type { GarmentType } from '../../data/builderSteps';
import {
  applyGarmentFitAndLinks,
  getGarmentAsset,
  getGarmentAssetRevision,
  getDefaultGarmentSelection,
  notifyGarmentSvgAssetsLoaded,
  preloadGarmentSvgAssets,
  resolveProductSvgType,
  resolveGarmentLayers,
  type CustomCollarSvgs,
  type GarmentAssetSelection,
  type GarmentSvgGarmentType,
} from '../../data/garmentSvgCatalog';
import { getTshirtSleeveAssetRevision, preloadTshirtSleeveAssets } from '../../data/tshirtLongSleeves';
import type { TshirtLayerTransform } from '../../data/tshirtLayerAssets';
import { BuilderGarmentPreview } from '../builder/BuilderGarmentPreview';
import { TshirtSvgPreview } from '../builder/TshirtSvgPreview';
import { GarmentFlatIcon } from './GarmentFlatIcon';
import { cn } from '../ui/utils';
import { normalizeImportedGarment, type ImportedGarment } from '../../data/importedGarment';
import { productWidthCm } from '../../data/productMeasurements';
import { fabricPartsFromLayers } from '../../data/garmentFabrics';
import { resolveGarmentColours, type GarmentColourDefaults } from '../../data/garmentMaterialColours';

/** Subset of builder state needed to render a draft/dashboard preview. */
export type ProjectPreviewState = {
  studioArtwork?: StudioDesignElement[];
  artworkPlacements?:import('../../lib/studioArtwork').LegacyArtworkState['artworkPlacements'];
  artworkSlotOverrides?:import('../../lib/artworkColourSlots').ArtworkSlotOverrides;
  garmentLabels?: GarmentLabel[];
  measurements?: Record<string, Record<string, string>>;
  garmentWash?: GarmentWash;
  fabricAssignments?: FabricAssignments;
  garmentType?: string;
  colors?: Array<{ hex?: string; pantone?: string }>;
  neckType?: string;
  sleeveType?: string;
  sleeveLength?: string;
  hemType?: string;
  cuffType?: string;
  pocketType?: string;
  zipType?: string;
  fadingType?: string;
  stitchingType?: string;
  stitchingColor?: string;
  neckTrimColor?: string;
  sleeveTrimColor?: string;
  cuffTrimColor?: string;
  pocketTrimColor?: string;
  tshirtAssetSelection?: GarmentAssetSelection;
  tshirtLayerTransforms?: Partial<Record<string, TshirtLayerTransform>>;
  svgPack?: GarmentSvgGarmentType;
  fit?: string;
  partColors?: Partial<Record<string, string>>;
  tshirtHemStyles?: TshirtHemStyles;
  neckFinish?: NeckFinish;
  tshirtStitching?: TshirtStitching;
  garmentDetails?: GarmentDetail[];
  customCollar?: CustomCollarSvgs | null;
  customCollars?: CustomCollarSvgs[];
  /** Construction panels and fabric texture, so the preview matches the Builder canvas. */
  garmentPanels?: import('../../data/garmentPanelling').GarmentPanel[];
  fabricTextureIntensity?: import('../../data/fabricTextureIntensity').FabricTextureIntensity;
};

function asGarmentType(value: string | undefined, fallback: string): GarmentType {
  const candidate = (value || fallback || 'tshirt') as GarmentType;
  return candidate;
}

type ProjectGarmentPreviewProps = {
  garmentType: string;
  view?: GarmentView;
  state?: ProjectPreviewState | Record<string, unknown> | null;
  className?: string;
  /** When true, fill the parent (card media area). */
  fill?: boolean;
};

/**
 * Read-only garment preview from a saved project `state` blob —
 * same SVG compositor / fallback silhouette as the builder canvas.
 */
export function ProjectGarmentPreview({
  garmentType,
  view = 'front',
  state,
  className,
  fill = true,
}: ProjectGarmentPreviewProps) {
  // Uploaded garments draw from their own traced drawing, resolved the same way the Builder does it.
  const preview = useMemo(() => {
    const raw = (state ?? {}) as ProjectPreviewState & { importedGarment?: ImportedGarment };
    if (!raw.importedGarment) return raw;
    const { importedGarment: _drop, ...rest } = raw;
    if (raw.importedGarment.constructionVersion !== 2) return rest as ProjectPreviewState;
    // An upload saved part-way, or by an older version, may not normalise: show the plain garment rather than fail.
    try {
      const garment = normalizeImportedGarment(raw.importedGarment);
      return garment?.manifest ? { ...raw, importedGarment: garment } : (rest as ProjectPreviewState);
    } catch { return rest as ProjectPreviewState; }
  }, [state]) as ProjectPreviewState & { importedGarment?: ImportedGarment };
  const imported = preview.importedGarment;
  const type = asGarmentType(imported?.manifest?.garmentType ?? preview.garmentType, garmentType);
  const color = preview.colors?.[0]?.hex || '#5C7FB6';

  const svgType = resolveProductSvgType(type, imported ? undefined : preview.svgPack) ?? (imported ? 'tshirt' : null);

  const selection = useMemo(() => {
    if (!svgType) return null;
    return applyGarmentFitAndLinks(
      svgType,
      {
        ...getDefaultGarmentSelection(svgType, preview.fit),
        ...preview.tshirtAssetSelection,
      },
      preview.fit,
    );
  }, [svgType, preview.tshirtAssetSelection, preview.fit]);
  const catalogueDetailAssetKey = (preview.garmentDetails ?? [])
    .map(detail => detail.catalogueAsset?.id)
    .filter((id): id is string => !!id)
    .join('|');
  const [, setAssetRevision] = useState(0);
  useEffect(() => {
    if (!svgType || !selection) return;
    let active = true;
    const initialCatalogRevision = getGarmentAssetRevision();
    const initialSleeveRevision = getTshirtSleeveAssetRevision();
    const sleeveName = getGarmentAsset(selection['Sleeve length'] ?? '')?.displayName ?? '';
    const sleeveVariant = sleeveName.startsWith('Layered Long Sleeve') ? 'layered-long'
      : sleeveName.startsWith('Cap Sleeve') ? 'cap'
      : sleeveName.startsWith('Longer short sleeve') ? 'longer-short'
      : sleeveName.startsWith('Long sleeve') ? 'long'
      : undefined;
    const catalogueDetailIds = catalogueDetailAssetKey ? catalogueDetailAssetKey.split('|') : [];
    void Promise.all([
      preloadGarmentSvgAssets([...Object.values(selection), ...catalogueDetailIds]),
      svgType === 'tshirt' ? preloadTshirtSleeveAssets(preview.fit ?? 'slim', sleeveVariant) : Promise.resolve(),
    ]).then(() => {
      const sleeveAssetsChanged = getTshirtSleeveAssetRevision() !== initialSleeveRevision;
      if (active && (getGarmentAssetRevision() !== initialCatalogRevision || sleeveAssetsChanged)) {
        if (sleeveAssetsChanged) notifyGarmentSvgAssetsLoaded();
        setAssetRevision(revision => revision + 1);
      }
    }).catch(error => {
      if (!active) return;
      console.error('Could not load project preview garment SVG assets.', error);
    });
    return () => { active = false; };
  }, [svgType, selection, preview.fit, catalogueDetailAssetKey]);

  // Uploaded garments keep the colours set in the Builder: resolve each traced part's colour the same way it does.
  const partColors = useMemo(() => {
    if (!imported || !svgType || !selection) return preview.partColors;
    try {
      const layers = (['front', 'back'] as const).flatMap(v => resolveGarmentLayers({ customAssetState: preview as never, garmentType: svgType, view: v, selection, fit: preview.fit, partColors: preview.partColors } as never));
      return resolveGarmentColours(fabricPartsFromLayers(layers, svgType), color, {
        ...(preview.neckTrimColor ? { neck: preview.neckTrimColor } : {}),
        ...(preview.sleeveTrimColor ? { sleeve: preview.sleeveTrimColor, sleeves: preview.sleeveTrimColor, sleeveLeft: preview.sleeveTrimColor, sleeveRight: preview.sleeveTrimColor } : {}),
        ...(preview.cuffTrimColor ? { sleeveHem: preview.cuffTrimColor, sleeveHemLeft: preview.cuffTrimColor, sleeveHemRight: preview.cuffTrimColor } : {}),
        ...(preview.pocketTrimColor ? { pocket: preview.pocketTrimColor } : {}),
        ...preview.partColors,
      }, (preview as { colourDefaults?: GarmentColourDefaults }).colourDefaults) as Partial<Record<string, string>>;
    } catch { return preview.partColors; }
  }, [imported, svgType, selection, preview, color]);

  if (svgType && selection) {
    return (
      <div
        className={cn(
          'pointer-events-none relative overflow-hidden',
          fill && 'absolute inset-0',
          className,
        )}
        aria-hidden
      >
        <StudioArtworkPreview elements={resolveStudioArtwork(preview).filter(element=>!element.sketchOnly)} view={view} printFade={preview.garmentWash?.printFade} garment={<TshirtSvgPreview
          garmentLabels={preview.garmentLabels}
          labelReferenceWidthMm={(imported ? productWidthCm(preview as never) ?? 0 : Number(preview.measurements?.chestWidth?.m)) * 10 || undefined}
          garmentWash={preview.garmentWash}
          fabricAssignments={preview.fabricAssignments}
          fabricTextureIntensity={preview.fabricTextureIntensity}
          constructionPanels={preview.garmentPanels}
          customAssetState={preview as never}
          detailView={view}
          garmentType={svgType}
          color={color}
          selection={selection}
          fit={preview.fit}
          neckTrimColor={preview.neckTrimColor}
          sleeveTrimColor={preview.sleeveTrimColor}
          cuffTrimColor={preview.cuffTrimColor}
          pocketTrimColor={preview.pocketTrimColor}
          stitchingColor={preview.stitchingColor}
          partColors={partColors}
          tshirtHemStyles={preview.tshirtHemStyles}
          neckFinish={preview.neckFinish}
          tshirtStitching={preview.tshirtStitching}
          garmentDetails={preview.garmentDetails}
          customCollar={preview.customCollar}
          customCollars={preview.customCollars}
          layerTransforms={preview.tshirtLayerTransforms}
          className="h-full w-full min-h-0 scale-[0.92]"
        />}/>
      </div>
    );
  }

  if (type) {
    return (
      <div
        className={cn(
          'pointer-events-none relative flex items-center justify-center overflow-hidden p-4',
          fill && 'absolute inset-0',
          className,
        )}
        aria-hidden
      >
        <StudioArtworkPreview elements={resolveStudioArtwork(preview).filter(element=>!element.sketchOnly)} view={view} garment={<BuilderGarmentPreview
          fabricAssignments={preview.fabricAssignments}
          garmentType={type}
          color={color}
          neckType={preview.neckType}
          sleeveType={preview.sleeveType}
          sleeveLength={preview.sleeveLength}
          hemType={preview.hemType}
          cuffType={preview.cuffType}
          pocketType={preview.pocketType}
          zipType={preview.zipType}
          fadingType={preview.fadingType}
          stitchingType={preview.stitchingType}
          stitchingColor={preview.stitchingColor}
          neckTrimColor={preview.neckTrimColor}
          sleeveTrimColor={preview.sleeveTrimColor}
          pocketTrimColor={preview.pocketTrimColor}
          className="mx-auto h-full max-h-full w-auto max-w-[85%]"
        />}/>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'pointer-events-none flex items-center justify-center p-7',
        fill && 'absolute inset-0',
        className,
      )}
      aria-hidden
    >
      <GarmentFlatIcon type={garmentType} className="max-h-full max-w-[80px]" />
    </div>
  );
}
