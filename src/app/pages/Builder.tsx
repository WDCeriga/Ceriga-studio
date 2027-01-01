import {detectBuilderDevice} from '../components/builder/shell/builderDevice';
import { contrastPartColours } from '../lib/designSource';
import {allowSpeculativeArtworkLoads} from '../lib/editorResourcePolicy';
import {Navigate} from 'react-router';
import {editFabricFade,type FabricFadeEdit} from '../data/fabricFadeEdit';
import {garmentPreviewBounds,garmentPreviewLayerBounds} from '../components/builder/garmentPreviewBounds';
import {invalidateDesignConfirmation} from '../lib/designTechPack';
import {garmentLayoutKey,nativePartFrames,reflowArtwork,reflowPanelSeams,reflowPanelBoundaries,reflowDetails,remapFitAssignments,type LayoutSnapshot,type PartFrame} from '../lib/garmentEditReflow';
import {applyHemEdgeWear,hemEdgeTarget,type HemEdgeMark} from '../data/hemEdgeWear';
import {assistantDetailCatalogue} from '../lib/assistant/detailCatalogue';
import {panelSeamStyle} from '../lib/assistant/panelSeamStyle';
import { CerigaLoader } from '../components/CerigaLoader';
import {supportsCustomCategory,type CustomRegistrationSources} from '../data/customAssetTargets';
import {TANK_OPTIONS,TANK_PRESET,TANK_FITS,TANK_ARMHOLE_FINISHES,tankMeasurementPresets,tankThumbnail} from '../data/tankTop';
import {TankControls,TankConstructionInspector} from '../components/builder/shell/TankControls';
import {TrouserConstructionInspector} from '../components/builder/shell/TrouserConstructionInspector';
import {SweatpantsControls} from '../components/builder/shell/SweatpantsControls';
import {sweatpantsBlock,SWEATPANTS_OPTIONS,SWEATPANTS_PRESET,SWEATPANTS_FITS,SWEATPANTS_SHORT_LEGS,sweatpantsLength,sweatpantsThumbnail,sweatpantsMeasurementPresets} from '../data/sweatpants';
import { HOODIE_NECKLINES, HOODIE_POSITIONS, HOODIE_PROFILES, HOODIE_TYPES, hoodieNeckline, hoodiePositionOption, hoodieProfileOption, hoodieTypeOption } from '../data/hoodieNecklines';
import { hoodieMeasurementPresets } from '../data/hoodieMeasurements';
import { resolveHoodieFinish, hoodieFinishChoices, hoodieFinishDepth } from '../data/hoodieFinishes';
import { HOODIE_SLEEVES, hoodieFitBlock, hoodieFitThumbnail, hoodieSleeveThumbnail, REGULAR_HOODIE_PRESET } from '../data/regularHoodie';
import {zipBelongsToSeam} from '../features/panelling/panellingZips';
import {ProjectSaveQueue} from '../lib/projectSaveQueue';
import {documentEqual} from '../lib/documentEquality';
import {snapshotBuilderState} from '../lib/builderStateSnapshot';
import {SurfaceArtworkEditor,ProductArtworkHistoryContext} from '../components/builder/SurfaceArtworkEditor';
import {readLabelSurface,readPackagingSurfaces,saveLabelSurface,savePackagingSurface,reconcileLabelSurface,reconcilePackagingSurfaces} from '../lib/surfaceMigration';
import { type SurfaceCommandMetadata } from '../lib/surfaceDocumentEditing';
import type {SurfaceArtwork} from '../lib/artworkSurface';
import type {PackagingPanel} from '../data/packaging';
import {PackagingArtwork} from '../components/builder/PackagingArtwork';
import {ArtworkReview} from '../components/builder/shell/ArtworkReview';
import {ArtworkProvider} from '../components/builder/printsStudio/ArtworkContext';
import {detachLegacyArtworkState,type LegacyArtworkState} from '../lib/studioArtwork';
import {refreshArtworkSlots,restoreArtworkSource,type ArtworkSlotOverrides} from '../lib/artworkColourSlots';
import {placeNativeStudioAsset,type AssetPlacement} from '../lib/studioArtwork';
import {TorsoCropControl} from '../components/builder/shell/TorsoCropControl';
import {ShoulderConstructionPicker,SHOULDER_HINTS} from '../components/builder/shell/ShoulderConstructionPicker';
import { setArtworkScene } from '../components/builder/artwork-engine';
import type { CustomPartJob } from '../components/builder/CustomAssetUpload';
import type { ArtworkScene } from '../lib/assistant/artworkOps';
import {garmentFrameStyle, hoodieDrawingFrameForFit, tankDrawingFrame, tshirtDrawingFrameForFit} from '../lib/garmentCanvasFrame';
import {CustomAssetMeasurementLayer} from '../components/builder/CustomAssetMeasurements';
import { OrderQuantitiesStudio, OrderRequestInspector } from '../components/builder/OrderQuantitiesStudio';
import {InspectorHeading} from '../components/builder/shell/InspectorHeading';
import {StudioArtworkPreview} from '../components/builder/StudioArtworkPreview';
import { resolveStudioArtwork, resolveBaseStudioArtwork, describeStudioArtwork } from '../lib/studioArtwork';
import {INSET_SHAPES,boxOf,insetAnchors,panelsInsideSeam,type InsetShape} from '../features/panelling/panellingTools';
import {linkedMirrorSeams} from '../features/panelling/panellingMirroring';
import {panelTwins} from '../features/panelling/panelLayouts';
import {withPanellingFabricParts,seamsWithoutPanel,inPanellingScope,scopedPanelId,adoptPanellingAssignments,retainRefreshedPanelAssignments,matchOtherSide} from '../features/panelling/panellingMaterials';
import {PanellingStudioInspector} from '../components/builder/shell/PanellingStudioInspector';
import { AssetWorkspaceProvider } from '../components/builder/printsStudio/AssetWorkspace';
import { useAssetWorkspace } from '../components/builder/printsStudio/useAssetWorkspace';
import { PrintsStudioProvider,usePrintsStudio } from '../components/builder/printsStudio/PrintsStudioContext';
import { PrintDesignInspector, PrintDesignCanvas } from '../components/builder/shell/PrintDesignStudio';
import type { DesignElement as StudioDesignElement } from '../components/builder/PrintStudioEditor';

import {CanvasZoom} from '../components/builder/shell/CanvasZoom';
import {VisualOptionGrid,CroppedImage} from '../components/builder/design-system';
import {PackagingStudioInspector,PackagingStudioPreview} from '../components/builder/shell/PackagingStudio';
import {LabelsInspector} from '../components/builder/shell/LabelsInspector';
import {washAvailability,normaliseWashProcess,washCapabilities} from '../data/washCapabilities';
import {PageReferenceDialog} from '../components/builder/shell/PageReferenceDialog';
import {referencePageKey,updatePageReferences,type PageReferences,type PageReferenceStore} from '../data/pageReferences';
import {WashConstructionInspector} from '../components/builder/shell/WashConstructionInspector';
import {normaliseGarmentDetails} from '../data/garmentDetailState';
import {StitchingInspector} from '../components/builder/shell/StitchingInspector';
import '../components/builder/shell/details-trims.css';
import {RibWidthControl} from '../components/builder/shell/RibWidthControl';
import {HemConstructionInspector} from '../components/builder/shell/HemConstructionInspector';
import {SleeveConstructionInspector} from '../components/builder/shell/SleeveConstructionInspector';
import {getGarmentAssetsForFit,garmentChoiceLabel,isTshirtSleeveless} from '../data/garmentSvgCatalog';
import {NeckChoiceGrid, NeckConstructionInspector, NeckFinishSections} from '../components/builder/shell/NeckConstructionInspector';
import {suggestedColourReference} from '../data/colourReferences';
import {MaterialPartDiagram} from '../components/builder/shell/MaterialPartDiagram';
import { restoreColourway, captureColourway, ColourwayCanvasBar, MaterialsInspector, type MaterialTool, type SavedColourway } from '../components/builder/shell/MaterialsInspector';
import {MeasurementGuidesToggle} from '../components/builder/shell/MeasurementGuidesToggle';
import {SizeComparisonContext} from '../components/builder/shell/SizeComparisonOverlay';
import {type MeasurementGrading,GARMENT_SIZES,baseSize,applyGrade,changeBaseSize,resetSizeToGrade,resetGradingRow,regradeForFit} from '../lib/measurementGrading';
import {BuilderReview,ReviewFacts,ReviewMeasurements,type ReviewGroup} from '../components/builder/shell/BuilderReview';
import { getMeasurementTolerance } from '../lib/measurementTolerances';
import {BuilderVersionHistory} from '../components/builder/shell/BuilderVersionHistory';
import {MeasurementMotionContext,MeasurementValueContext} from '../components/builder/shell/NewMeasurementOverlay';
import {ImportMeasurementsPanel} from '../components/builder/shell/ImportMeasurementsPanel';
import {measuredShape,SHAPING_MEASUREMENTS} from '../data/measuredShape';
import {labelName,measurementLabelsForPresets} from '../lib/measurementLabels';
import {PRODUCT_FITS,productMeasurementPresets,productProfile,productWidthCm} from '../data/productMeasurements';
import {CONSTRUCTION_TYPE_LABELS,importedConstructionTypes,type ConstructionTypeField} from '../data/importedConstructionTypes';
import {tshirtMeasurementPresets,withoutStaleMeasurements} from '../data/tshirtMeasurements';
import {addCustomMeasurement,customMeasurementPresets,removeCustomMeasurement,updateCustomMeasurement,type CustomMeasurement} from '../lib/customMeasurements';
import {applySizeChart} from '../lib/measurementImport';
import {editMeasurement} from '../lib/measurementGrading';
import {NewAssetMeasurements,NewReferencePanel} from '../components/builder/shell/MeasurementSupportingPanels';
import {BuilderShell,BuilderTopBar,BuilderPlaceholder,type BuilderSection,type MeasurementTool} from '../components/builder/shell/BuilderShell';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  lazy,
  useMemo,
  useRef,
  useState,
  Suspense,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
} from 'react';
import { askToSaveChanges } from '../components/NativeUiLayers';
import { useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Download, FileCheck, ImageIcon, Layers, Package, Ruler, Save, Scissors, Tag, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { getGarmentAssetRevision, notifyGarmentSvgAssetsLoaded, preloadGarmentSvgAssets } from '../data/garmentSvgCatalog';
import { getTshirtSleeveAssetRevision, preloadTshirtSleeveAssets, tshirtSleeveVariant } from '../data/tshirtLongSleeves';
import { preloadTshirtNeckPack } from '../data/tshirtNeckPack';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { getProject, upsertProject } from '../lib/projectsDb';
import { builderPath, type ProjectFlowType } from '../lib/projectFlow';

import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';

import { getProductById } from '../data/products';
import { builderSteps, cuffOptions, fadingOptions, hemOptions, neckOptions, pocketOptions, sleeveLengthOptions, sleeveTypeOptions, stitchingOptions, zipOptions, type GarmentType } from '../data/builderSteps';
import { STUDIO_MAIN_COLORS, STUDIO_POPULAR_COLORS } from '../data/studioColorPresets';
import { normalizeHex6 } from '../lib/colorUtils';
import { type ImperativePanelHandle } from 'react-resizable-panels';

import { MeasurementsStep, MeasurementPreview, fitMeasurements } from '../components/builder/MeasurementsStep';
import { CustomAssetMeasurements, editAssetDimension, type AssetMeasurementSnapshot } from '../components/builder/CustomAssetMeasurements';
import { getLocalProject, saveLocalProject } from '../lib/localProjects';
import { TshirtSvgPreview } from '../components/builder/TshirtSvgPreview';
import { FabricControls } from '../components/builder/FabricControls';
import { FABRIC_LIBRARY, setRibWidth, assignFabric, setGarmentFabric, fabricTargets, setFabricGroupLinked, initializeFabricDefaults, fabricPartsFromLayers, resolvePartFabric, resolvePartMaterial, resolveInteriorColour, type FabricAssignments } from '../data/garmentFabrics';
import { DEFAULT_FABRIC_TEXTURE_INTENSITY, setGarmentTextureIntensity, setPartTextureIntensity, type FabricTextureIntensity } from '../data/fabricTextureIntensity';
import { resolveGarmentColours, setPartColours, type GarmentColourDefaults } from '../data/garmentMaterialColours';
import { applyGarmentPanels, clipPanelEdgeToFabric, panelColourOverrides, type GarmentPanel, type GarmentPanelPoint, type GarmentPanelTool } from '../data/garmentPanelling';
import type { MaterialDrop } from '../components/builder/materialDrop';
import { importedViewRedrawn, reconcileImportedRegionAssignments } from '../data/importedRegionAssignments';
import { accessoryFabric, fabricPicked, fitFabricsToProduct, namedYarn, startingFabric } from '../data/productFabrics';
import { ribbedParts, ribFabrics } from '../data/importedRibs';
import { schematicFabricParts } from '../data/schematicFabricParts';
import { WashFinishPanel } from '../components/builder/WashFinish';
import { FADE_LOOKS } from '../data/garmentFades';
import { defaultGarmentWash, washSpecification, WASH_TYPES, type GarmentWash, type WashTool } from '../data/garmentWash';
import { GarmentAssetChoiceGrid } from '../components/builder/TshirtAssetChoiceGrid';
import { CustomAssetUpload } from '../components/builder/CustomAssetUpload';
import type { PanellingCanvasHandle,PanellingCanvasSelection } from '../features/panelling/PanellingCanvas';
import type { BoundaryLoop, PanellingSeam, PanelRegion } from '../features/panelling/panellingTypes';
import '../features/panelling/builder-panelling.css';
import { activeCustomAssets, removedUploadedPanels, uploadedPanelKey, installCustomAsset, setCustomCollarEdits, type CustomAssetCategory, type CustomAssetState } from '../data/customAssets';
import { useRecentColourPlace } from '../lib/recentColours';
import { TrimColorFamilyPicker } from '../components/builder/TrimColorFamilyPicker';
import { GarmentPartColorPickers } from '../components/builder/GarmentPartColorPickers';
import { StudioColorField } from '../components/builder/StudioColorField';
import { DEFAULT_PRINT_METHOD, PRINT_METHOD_DESCRIPTIONS, DesignElement, PrintsDesignStep } from '../components/builder/PrintsDesignStep';
import { friendlyError } from '../lib/friendlyError';
import { PageLoadingFallback } from '../components/PageLoadingFallback';

const LazyBuilderCover = lazy(() => import('../components/studio/BuilderCover'));
const LazyPanellingCanvas = lazy(() => import('../features/panelling/PanellingCanvas')
  .then(module => ({ default: module.PanellingCanvas })));
const LazyBuilderPanellingSidebar = lazy(() => import('../features/panelling/BuilderPanellingSidebar')
  .then(module => ({ default: module.BuilderPanellingSidebar })));
import { LabelsPackagingStep } from '../components/builder/LabelsPackagingStep';
import { PackagingDesigner } from '../components/builder/PackagingDesigner';
import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { PackagingReview } from '../components/builder/PackagingReview';
import { migrateLegacyPackaging, mapPackagingImages, type PackagingState } from '../data/packaging';
import { GarmentLabelsPanel, downloadLabelArtwork, downloadLabelSpecs } from '../components/builder/GarmentLabelsPanel';
import { GarmentLabelsPreview } from '../components/builder/GarmentLabelsPreview';
import { LABEL_CATEGORIES, LABEL_POSITIONS, LABEL_METHODS, isInteriorLabel, labelWarnings, type GarmentLabel } from '../data/garmentLabels';
import { TechPackExportDialog, type StoredTechPackSettings } from '../components/builder/TechPackExportDialog';
import {
  OrderQuantitiesStep,
  OrderQuantitiesSummary,
} from '../components/builder/OrderQuantitiesStep';
import {
  quantityLineWithTotal,quantityLineWithSize,quantityLineWithDistribution,maxBulkRuns,newBulkRun,sumBreakdown,defaultOrderQuantityPlan,
  formatOrderQuantitiesSummary,
  isSampleQuantityValid,
  normalizeOrderQuantityPlan,
  planHasAnyQuantity,
  sampleValidationMessage,
  type OrderQuantityPlan,
} from '../data/orderQuantities';
import type { MeasurementUnit } from '../lib/measurements';
import { TSHIRT_HEM_OPTIONS, applyHemRegionColours, availableHemRegions, resolveHemSettings, updateHemSettings, type HemSettings, type TshirtHemStyles } from '../data/tshirtHemStyles';
import { HemCuffsPanel } from '../components/builder/HemCuffsPanel';
import {normaliseStitchLines,stitchingSummary,type StitchLine} from '../data/stitchLines';
import {updateStitchSettings, type StitchSettings, type StitchRegion, type TshirtStitching } from '../data/tshirtStitching';
import { NECK_FINISH_OPTIONS, type NeckFinish } from '../data/tshirtNeckFinish';
import { TshirtStitchingPanel } from '../components/builder/TshirtStitching';
import { buttonRowSummary, describeFrontOpening, editFrontOpening, type FrontOpeningRequest } from '../data/buttonRow';
import { GARMENT_DETAIL_OPTIONS, ZIP_PULL_MATERIALS, ZIP_PULL_STYLES, ZIP_TEETH, copyDetailToOpposite, createGarmentDetail, setDetailTransform, detailPlacement, type GarmentDetail, type DetailBounds } from '../data/garmentDetails';
import {PATCH_OUTLINES,type PatchOutline} from '../data/patchShapes';
import {PATCH_MATERIAL_COLOURS,reshapePatch,patchSettings,patchTextMethods,readPatchArtwork} from '../data/garmentPatches';
import {pointInSurface,closestBoundaryPoint} from '../features/panelling/panellingGeometry';
import {applyFabricBlend} from '../lib/fabricBlend';
import { createOpening, setOpeningEndpoint, validateOpening } from '../data/garmentOpenings';
import { withDrawnButtons } from '../data/importedButtons';
import { drawnFlaps, flapFastener, styleFlap, toggleFlap } from '../data/importedFlaps';
import { editPlacedFade, editStitching, editStitchLine, editWash, stitchPatch, washState } from '../lib/assistant/garmentFinishOps';
import { accepts, changeTrim, checkChanges, FASTENER_RULES, MEASURE_RULES, readTrim } from '../lib/assistant/moreSettings';
import { constructionStitchRows, extraStitchRows } from '../data/constructionStitchRows';
import { STITCH_LOOKS } from '../data/stitchLooks';
import { WASH_LOOKS } from '../data/washLooks';
import { normaliseFades } from '../data/garmentFades';
import { withDrawnZips } from '../data/importedZips';
import { importedBodyPart } from '../data/importedGarmentNeckBacking';
import { productShaping, shapedState } from '../data/importedReshape';
import { lighterInteriorColour } from '../data/interiorColour';
import { decorationsForView, replaceViewDecorations } from '../data/garmentView';
import { GarmentDetailsPanel } from '../components/builder/GarmentDetails';
import { ProjectGarmentPreview } from '../components/studio/ProjectGarmentPreview';
import { applyGarmentFitAndLinks, supportsGarmentSvgPreview, getDefaultGarmentSelection, resolveGarmentPackFit, getGarmentAsset, getGarmentCategoriesForStep, getGarmentChoiceCategoriesForStep, getGarmentSpecRows, getGarmentSvgConfig, resolveGarmentLayers, resolveProductSvgType, customCollarNeckId, listCustomCollars, type CustomCollarSvgs, type GarmentAssetSelection, type GarmentSvgGarmentType, type GarmentLayerId, type TshirtLayerTransform } from '../data/tshirtLayerAssets';

const EMPTY_ARTWORK_OVERRIDES={};
const HISTORY_MAX = 50;
/** Keep a short queue of named versions (auto + manual). Oldest get evicted past this.
 *  Kept deliberately small — version history lives entirely in tab RAM (nothing is
 *  persisted to localStorage / backend) and image payloads are de-duplicated via
 *  the registry below, so the cost of each extra snapshot is tiny.
 */
const VERSION_HISTORY_MAX = 15;
/** Auto-snapshot at most this often so a flurry of edits doesn't flood the list. */
const VERSION_AUTOSNAP_COOLDOWN_MS = 30_000;
/** Wait this long after the last edit before auto-snapping (debounce). */
const VERSION_AUTOSAVE_DEBOUNCE_MS = 12_000;
/** Even during continuous editing, force a snapshot after this long since the first unsaved edit. */
const VERSION_AUTOSAVE_MAX_INTERVAL_MS = 90_000;

interface BuilderVersion {
  id: string;
  createdAt: number;
  label: string;
  /** Short preview text summarizing step + any custom note. */
  summary: string;
  /** true for user-initiated "Save version"; false for auto-snapshots. */
  manual: boolean;
  /** Step the user was on when this snapshot was taken — used to pick which layer to thumbnail. */
  currentStep: number;
  /** Front vs back view so thumbnails match what the user saw. */
  showFront: boolean;
  state: BuilderState;
}

function describePrintMethodLabel(method: string | undefined) {
  const k = method ?? DEFAULT_PRINT_METHOD;
  return (PRINT_METHOD_DESCRIPTIONS as Record<string, string>)[k] ?? k;
}

type DetailKey =
  | 'measurements'
  | 'fabric'
  | 'neck'
  | 'sleeves'
  | 'hem'
  | 'pockets';
import { GarmentBackCanvas, GarmentBackToCheck, GarmentImportCanvas, GarmentImportPanel, GarmentImportProvider, type AcceptedImport } from '../components/builder/garmentImport/GarmentImportStudio';
import { redrawRequest } from '../lib/assistant/redrawPrints';
import { printReference } from '../components/assistant/transport';
import type { AssistantTask } from '../components/assistant/AssistantPanel';
import { designFit } from '../components/builder/garmentImport/designUpload';
/** `?import=photo` brings in a garment to keep building; `?import=design` turns a finished design into a tech pack. */
const importParam = (params: URLSearchParams) => params.get('import') === 'photo' || params.get('import') === 'design';
import { IMPORTED_PAGE_CATEGORIES, ImportedPartsInspector, importedConstructionPages } from '../components/builder/garmentImport/ImportedBuilderPanels';
import { ImportedStitchingInspector } from '../components/builder/garmentImport/ImportedStitchingInspector';
import { dropFromDevice, keepOnDevice, readFromDevice, type UnsavedCopy as DeviceCopy } from '../lib/unsavedCopy';
import { importedFrontPartner } from '../data/importedFrontPartner';
import { importedStitchSetup, importedStitchesFromInk, INK_THREAD,  canAcceptImportedConstruction, normalizeImportedGarment, recolorImportedParts } from '../data/importedGarment';
import { constructionRegionsForView } from '../data/importedConstructionRegions';
import { canRemoveImportedRegion } from '../data/importedRegionEdits';
import { canShowImportedBuilderOptions } from '../data/importedGarmentControls';
import { WoolMark } from '../components/assistant/WoolMark';
import { AssistantPanel } from '../components/assistant/AssistantPanel';
import { clearDescription, describePrompt, peekDescription } from '../lib/startHandoff';
import { createBuilderAdapter, type BuilderAssistantHost, type GarmentOption } from '../components/assistant/builderAdapter';
import { ArtworkRealView, RealView } from '../components/builder/realView/RealView';
import { adoptRealViews } from '../lib/realView';
import type { BatchHandle } from '../components/assistant/types';
import { palettePlacementPatch } from '../components/builder/shell/MaterialsInspector';

export interface BuilderState extends CustomAssetState {
  /** An uploaded garment's back takes the front's colours. Unset means yes. */
  backMatchesFront?: boolean;
  lastSurfaceCommand?:SurfaceCommandMetadata;
  packagingDesign?: PackagingState;
  garmentLabels?: GarmentLabel[];
  /** Last tech pack export choices (branding, style number, length) and its version history. */
  techPackSettings?: StoredTechPackSettings;
  garmentWash?: GarmentWash;
  productId: string;
  garmentType: GarmentType;
  fit?: string;
  /** Made from an uploaded design: the tech pack is filled in around it, so the shape is not redesigned. */
  designMode?: boolean;
  /** Display/export preference; stored values in `measurements` are always cm. */
  measurementUnit: MeasurementUnit;
  measurements: Record<string, Record<string, string>>;
  /** Canonical cm tolerance per POM (`default`), with preserved explicit size overrides. */
  measurementTolerances?: Record<string, Record<string, string>>;
  measurementGrading?:MeasurementGrading;
  materialSpecs?:Record<string,string>;
  savedColourways?:SavedColourway[];
  activeColourwayId?:string;
  fabricType?: string;
  fabricAssignments?: FabricAssignments;
  fabricTextureIntensity?: FabricTextureIntensity;
  colourDefaults?: GarmentColourDefaults;
  gsm?: string;
  colors: Array<{ hex: string; pantone: string }>;
  neckType?: string;
  neckFinish?: NeckFinish;
  sleeveType?: string;
  sleeveLength?: string;
  hemType?: string;
  cuffType?: string;
  pocketType?: string;
  zipType?: string;
  fadingType?: string;
  stitchingType?: string;
  /** Thread / contrast stitch colour (hex) */
  stitchingColor?: string;
  neckTrimColor?: string;
  sleeveTrimColor?: string;
  /** Cuff / sleeve-hem trim (t-shirt SVG preview). */
  cuffTrimColor?: string;
  pocketTrimColor?: string;
  extraDetails: Partial<
    Record<
      DetailKey | 'labels' | 'packaging' | 'fading' | 'stitching' | 'referenceUploadNotes',
      string
    >
  >;
  /** Comma-separated filenames from the spec-only upload step (display / export only). */
  referenceUploadFileNames?: string;
  pageReferences?: PageReferenceStore;
  detailPositions: Partial<Record<DetailKey, { top: string; left: string }>>;
  prints: DesignElement[];
  studioArtwork?: StudioDesignElement[];
  artworkPlacements?:LegacyArtworkState['artworkPlacements'];
  artworkSlotOverrides?:ArtworkSlotOverrides;
  labels: DesignElement[];
  packaging: DesignElement[];
  /** Neck label product option; `none` = skip custom label */
  labelType?: string;
  /** Packaging product option; `none` = skip custom packaging */
  packagingType?: string;
  /** Sync label/packaging layer selection between editor panel and preview */
  labelLayerSelectedId: string | null;
  packagingLayerSelectedId: string | null;
  /** Sync prints layer selection between editor and live preview */
  printsLayerSelectedId: string | null;
  /** Label material / print colour (hex) */
  labelColor?: string;
  /** Packaging (e.g. bag) colour (hex) */
  packagingColor?: string;
  /** Sample + bulk quote tiers for manufacturer pricing */
  orderQuantities: OrderQuantityPlan;
  /** @deprecated — migrated into orderQuantities on load */
  quantityBySize?: Record<string, number>;
  /** PNG layer offsets for garment SVG compositor (drag / scale per part). */
  tshirtLayerTransforms?: Partial<Record<GarmentLayerId, TshirtLayerTransform>>;
  /** One selected SVG asset id per folder under src/assets/{tshirts|hoodie|trousers}. */
  artworkLayoutFrames?:Partial<Record<'front'|'back',LayoutSnapshot>>;
  garmentLayoutFrames?:Partial<Record<'front'|'back',LayoutSnapshot>>;
  torsoCrop?:number;
  /** Points of measure the customer added, with where each line sits. */
  customMeasurements?:CustomMeasurement[];
  visualWidthPercent?:number;
  shoulderConstruction?:import('../data/shoulderConstruction').ShoulderConstruction;
  tshirtAssetSelection?: GarmentAssetSelection;
  /** SVG part pack pinned by the product, when it differs from the garment type default. */
  svgPack?: GarmentSvgGarmentType;
  /** Per-part colour keyed by garment layer id, for packs where every part fills on its own. */
  partColors?: Partial<Record<string, string>>;
  tshirtHemStyles?: TshirtHemStyles;
  tshirtStitching?: TshirtStitching;
  garmentPanels?: GarmentPanel[];
  panellingSourceFit?: string;
  panellingBoundaries?: BoundaryLoop[];
  panellingSeams?: PanellingSeam[];
  panellingMirror?: boolean;
  panellingPanelColours?: Record<string, string>;
  /** Panels cut away to show the inside of the garment, by panel id. */
  panellingOpenings?: Record<string, string>;
  /** Names people gave their panels, by panel id. */
  panellingNames?: Record<string, string>;
  garmentDetails?: GarmentDetail[];
  /** Photo-traced slim collars + matching body cuts. Each upload is its own Neck option. */
  customCollar?: CustomCollarSvgs | null;
  customCollars?: CustomCollarSvgs[];
}

function cloneBuilderState(s: BuilderState): BuilderState {
  return snapshotBuilderState(s);
}

const defaultShirtTrim = '#787C82';
const isDarkCloth = (hex: string) => /^#[\da-f]{6}$/i.test(hex) && [.3, .59, .11].reduce((sum, share, at) => sum + share * parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16), 0) < 125;

/** Lists and notes every page reads. A project saved early, or from another flow, can lack them; it then opens with them empty. */
const EMPTY_DESIGN = { productId: '', garmentType: 'tshirt', measurementUnit: 'cm', measurements: {}, extraDetails: {}, colors: [], prints: [], labels: [], packaging: [] } satisfies Partial<BuilderState>;
const EARLY_DETAIL_POSITIONS: BuilderState['detailPositions'] = {
  measurements: { top: '16%', left: '14px' }, fabric: { top: '22%', left: 'auto' }, neck: { top: '10%', left: '14px' },
  sleeves: { top: '34%', left: 'auto' }, hem: { top: '78%', left: '14px' }, pockets: { top: '48%', left: '14px' },
};

function normalizeBuilderState(saved: BuilderState): BuilderState {
  const s = { ...saved };
  for (const [key, empty] of Object.entries({ ...EMPTY_DESIGN, detailPositions: EARLY_DETAIL_POSITIONS })) {
    const value = (saved as unknown as Record<string, unknown>)[key];
    if (value === undefined || value === null || Array.isArray(empty) && !Array.isArray(value)) (s as unknown as Record<string, unknown>)[key] = structuredClone(empty);
  }
  const orderQuantities = s.orderQuantities
    ? normalizeOrderQuantityPlan(s.orderQuantities)
    : normalizeOrderQuantityPlan(undefined, s.quantityBySize as never);
  const { quantityBySize: _legacy, ...rest } = s;
  const inheritedShirtHem = s.tshirtAssetSelection?.base === TANK_PRESET &&
    s.partColors?.bodyHem?.toUpperCase() === defaultShirtTrim && !s.materialSpecs?.['colour:bodyHem'];
  return { ...rest, ...(inheritedShirtHem ? { partColors: setPartColours(s.partColors, ['bodyHem']) } : {}),
    orderQuantities, fabricAssignments: initializeFabricDefaults(s.garmentType, fitFabricsToProduct(s)),
    fabricTextureIntensity: s.fabricTextureIntensity ?? { garment: DEFAULT_FABRIC_TEXTURE_INTENSITY, parts: {} },
    ...(s.importedGarment?.constructionVersion === 2 ? { importedGarment: normalizeImportedGarment(s.importedGarment) } : {}),
  };
}

function builderStatesEqual(a: BuilderState, b: BuilderState): boolean {
  return documentEqual(a,b);
}

/* ── Image-payload registry ─────────────────────────────────────────────
 * Uploaded images are stored as base64 data URLs inside DesignElement.content.
 * These strings are big (often 1–5 MB each) and a naive snapshot would clone
 * every byte into every version / undo entry.
 *
 * This registry is an in-memory, ref-counted cache keyed by the full data URL
 * string. When we stash a snapshot we swap each image's content for a short
 * "__imgRef:<token>" placeholder and bump the ref count; when a snapshot is
 * evicted we release the refs; when refs hit zero the payload is removed and
 * the bytes are eligible for GC. Live state always holds the real data URL.
 *
 * Nothing here is persisted — it's all plain JS `Map`s that die with the tab.
 */
const IMG_REF_PREFIX = '__imgRef:';

interface ImageRegistryEntry {
  token: string;
  refs: number;
  payload: string;
}

const imageRegistryByPayload = new Map<string, ImageRegistryEntry>();
const imageRegistryByToken = new Map<string, ImageRegistryEntry>();
let nextImageRefId = 1;

function isRefToken(v: unknown): v is string {
  return typeof v === 'string' && v.startsWith(IMG_REF_PREFIX);
}

function stashDataUrl(dataUrl: string): string {
  let entry = imageRegistryByPayload.get(dataUrl);
  if (!entry) {
    const token = `v${nextImageRefId++}`;
    entry = { token, refs: 0, payload: dataUrl };
    imageRegistryByPayload.set(dataUrl, entry);
    imageRegistryByToken.set(token, entry);
  }
  entry.refs += 1;
  return IMG_REF_PREFIX + entry.token;
}

function resolveImageRef(content: string | undefined): string | undefined {
  if (!content || !isRefToken(content)) return content;
  const token = content.slice(IMG_REF_PREFIX.length);
  return imageRegistryByToken.get(token)?.payload ?? content;
}

function releaseImageRef(content: string | undefined) {
  if (!content || !isRefToken(content)) return;
  const token = content.slice(IMG_REF_PREFIX.length);
  const entry = imageRegistryByToken.get(token);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs <= 0) {
    imageRegistryByPayload.delete(entry.payload);
    imageRegistryByToken.delete(entry.token);
  }
}

function mapElements(
  list: DesignElement[] | undefined,
  fn: (el: DesignElement) => DesignElement,
): DesignElement[] {
  if (!list) return [];
  return list.map(fn);
}

/** Walk a cloned state's print / label / packaging layers and swap each image's
 *  base64 data URL for a short ref token, so heavy payloads aren't duplicated. */
function stashBuilderState(s: BuilderState): BuilderState {
  const cloned = cloneBuilderState(s);
  const stash = (el: DesignElement): DesignElement => {
    if (el.type === 'image' && typeof el.content === 'string' && el.content.startsWith('data:')) {
      return { ...el, content: stashDataUrl(el.content) };
    }
    return el;
  };
  cloned.prints = mapElements(cloned.prints, stash);
  cloned.labels = mapElements(cloned.labels, stash);
  cloned.packaging = mapElements(cloned.packaging, stash);
  cloned.garmentDetails = cloned.garmentDetails?.map(detail => detail.patch?.artwork?.startsWith('data:')
    ? { ...detail, patch: { ...detail.patch, artwork: stashDataUrl(detail.patch.artwork) } } : detail);
  cloned.packagingDesign = mapPackagingImages(cloned.packagingDesign, content => content.startsWith('data:') ? stashDataUrl(content) : content);
  cloned.garmentLabels = cloned.garmentLabels?.map(label => ({ ...label,
    logo: label.logo ? { ...label.logo, data: label.logo.data.startsWith('data:') ? stashDataUrl(label.logo.data) : label.logo.data } : undefined,
    fontData: label.fontData?.startsWith('data:') ? stashDataUrl(label.fontData) : label.fontData,
  }));
  return cloned;
}

/** Inverse of stash — produces a fresh state with full image payloads resolved. */
function resolveBuilderState(s: BuilderState): BuilderState {
  const cloned = cloneBuilderState(s);
  const resolve = (el: DesignElement): DesignElement => {
    if (el.type === 'image' && isRefToken(el.content)) {
      return { ...el, content: resolveImageRef(el.content) ?? el.content };
    }
    return el;
  };
  cloned.prints = mapElements(cloned.prints, resolve);
  cloned.labels = mapElements(cloned.labels, resolve);
  cloned.packaging = mapElements(cloned.packaging, resolve);
  cloned.garmentDetails = cloned.garmentDetails?.map(detail => detail.patch?.artwork && isRefToken(detail.patch.artwork)
    ? { ...detail, patch: { ...detail.patch, artwork: resolveImageRef(detail.patch.artwork) ?? detail.patch.artwork } } : detail);
  cloned.packagingDesign = mapPackagingImages(cloned.packagingDesign, content => resolveImageRef(content) ?? content);
  cloned.garmentLabels = cloned.garmentLabels?.map(label => ({ ...label,
    logo: label.logo ? { ...label.logo, data: isRefToken(label.logo.data) ? resolveImageRef(label.logo.data) ?? label.logo.data : label.logo.data } : undefined,
    fontData: label.fontData && isRefToken(label.fontData) ? resolveImageRef(label.fontData) ?? label.fontData : label.fontData,
  }));
  return cloned;
}

/** Decrement refs for every image token in a stashed state — call when evicting. */
function releaseBuilderState(s: BuilderState) {
  const release = (list: DesignElement[] | undefined) => {
    if (!list) return;
    for (const el of list) {
      if (el.type === 'image' && isRefToken(el.content)) {
        releaseImageRef(el.content);
      }
    }
  };
  release(s.prints);
  release(s.labels);
  release(s.packaging);
  for (const detail of s.garmentDetails ?? []) {
    if (detail.patch?.artwork && isRefToken(detail.patch.artwork)) releaseImageRef(detail.patch.artwork);
  }
  mapPackagingImages(s.packagingDesign, content => { releaseImageRef(content); return content; });
  for (const label of s.garmentLabels ?? []) {
    if (label.logo && isRefToken(label.logo.data)) releaseImageRef(label.logo.data);
    if (label.fontData && isRefToken(label.fontData)) releaseImageRef(label.fontData);
  }
}

/** Equality check that compares two states without caring whether either side
 *  carries raw data URLs or ref tokens — used when deduplicating auto-snapshots. */
function builderStatesEqualResolved(a: BuilderState, b: BuilderState): boolean {
  return documentEqual(resolveBuilderState(a),resolveBuilderState(b));
}

const PREVIEW_ZOOM_MIN = 50;
const PREVIEW_ZOOM_MAX = 200;
/** On narrow phones the canvas is already large; capping zoom keeps controls readable. */
const PREVIEW_ZOOM_MAX_PHONE = 400;
const PREVIEW_ZOOM_DEFAULT = 100;

const DETAIL_META: Record<
  DetailKey,
  { title: string; defaultTop: string; defaultLeft: string; lineSide: 'left' | 'right' }
> = {
  measurements: { title: 'Measurement', defaultTop: '16%', defaultLeft: '14px', lineSide: 'left' },
  fabric: { title: 'Fabric & Colour', defaultTop: '22%', defaultLeft: 'auto', lineSide: 'right' },
  neck: { title: 'Neck / Collar', defaultTop: '10%', defaultLeft: '14px', lineSide: 'left' },
  sleeves: { title: 'Sleeves', defaultTop: '34%', defaultLeft: 'auto', lineSide: 'right' },
  hem: { title: 'Hem & Cuffs', defaultTop: '78%', defaultLeft: '14px', lineSide: 'left' },
  pockets: { title: 'Details & trims', defaultTop: '48%', defaultLeft: '14px', lineSide: 'left' },
};
/** Pixels of movement before blank-space drag starts panning the preview canvas. */
const CANVAS_PAN_THRESHOLD_PX = 4;

function formatPlanSummary(kind: 'label' | 'packaging', value?: string): string {
  const fallback = kind === 'label' ? 'woven' : 'polybag';
  const v = value ?? fallback;
  if (v === 'none') return 'None';
  return v.replace(/-/g, ' ');
}

function isTechpackSpecUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('flow') === 'techpack-spec';
}

const EMPTY_PANELLING_BOUNDARIES: BoundaryLoop[] = [];
const EMPTY_PANELLING_SEAMS: PanellingSeam[] = [];
const EMPTY_PANELLING_COLOURS: Record<string, string> = {};

function builderStepIdsThrough(stepId: number): number[] {
  const index = builderSteps.findIndex(item => item.id === stepId);
  return index < 0 ? [] : builderSteps.slice(0, index + 1).map(item => item.id);
}

/** ?section= deep links (sidebar, dashboard, Create): every Builder section has a short name. */
const SECTION_PARAM:Record<string,BuilderSection>={fit:'Fit & Measurements',materials:'Materials & Colour',construction:'Construction',artwork:'Artwork & Graphics',labels:'Labels & Branding',packaging:'Packaging',order:'Order & quantities'};

/** Builder sections as the Statistics step numbers (1 sizing, 2 fabric, 3 details, 9 artwork, 10/11 labels and packaging, 12 quote). */
const TRACKED_SECTION_STEP: Record<string, number> = { 'Fit & Measurements': 1, 'Materials & Colour': 2, 'Construction': 3, 'Artwork & Graphics': 9, 'Labels & Branding': 10, 'Packaging': 11, 'Order & quantities': 12 };


/** A copy kept in this browser when the page is refreshed or closed before a save finished; put back when the design opens again. */
type UnsavedCopy = DeviceCopy<BuilderState>;
/** Saved projects are keyed by id; a garment not stored yet by the address it was opened at. */
const unsavedKey = (id: string) => `ceriga.builder.unsaved:${id}`;
function readUnsaved(id: string): UnsavedCopy | null {
  try { const raw = localStorage.getItem(unsavedKey(id)); const copy = raw ? JSON.parse(raw) as UnsavedCopy : null; if (copy && Date.now() - copy.at < 30 * 60_000) return copy; if (raw) localStorage.removeItem(unsavedKey(id)); return null; } catch { return null; }
}
function writeUnsaved(id: string, copy: UnsavedCopy) {
  // An uploaded garment is too big for localStorage (and writing it there would hold the page up).
  if (copy.state.importedGarment) { void keepOnDevice(unsavedKey(id), copy); return; }
  try { localStorage.setItem(unsavedKey(id), JSON.stringify(copy)); } catch { void keepOnDevice(unsavedKey(id), copy); }
}
function dropUnsaved(id: string | null | undefined) {
  if (!id) return;
  try { localStorage.removeItem(unsavedKey(id)); } catch { /* storage unavailable */ }
  void dropFromDevice(unsavedKey(id));
}

type DrawnFrame={left:number;right:number;top:number;bottom:number};
const FRAMES_KEY='ceriga.garmentFrames.v1';
/** Where the garment sat on the canvas last time, so a project opens at its size instead of growing into it. */
function savedFrame(id:string|null):DrawnFrame|null{
  if(!id)return null;
  try{const found=JSON.parse(localStorage.getItem(FRAMES_KEY)??'{}')?.[id];return Array.isArray(found)&&found.length===4&&found.every(Number.isFinite)&&found[1]-found[0]>50&&found[3]-found[2]>50?{left:found[0],right:found[1],top:found[2],bottom:found[3]}:null}catch{return null}
}
function saveFrame(id:string,frame:DrawnFrame){
  try{const all=JSON.parse(localStorage.getItem(FRAMES_KEY)??'{}')??{};delete all[id];const kept=Object.entries(all).slice(-39);localStorage.setItem(FRAMES_KEY,JSON.stringify(Object.fromEntries([...kept,[id,[frame.left,frame.right,frame.top,frame.bottom].map(value=>Math.round(value*100)/100)]])))}catch{/* storage unavailable */}
}

export function Builder() { const [params]=useSearchParams(); if(params.get('import')==='design'&&!params.get('projectId')&&params.get('workflow')!=='editable')return <Navigate replace to={'/studio/design-tech-pack?name='+encodeURIComponent(params.get('name')||'Untitled design')}/>; return <PrintsStudioProvider><BuilderContent/></PrintsStudioProvider>; }
function BuilderContent() {
  const artworkTools=usePrintsStudio();
  const [hemWearRequest,setHemWearRequest]=useState(0);
  const { productId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, usingSupabase } = useAuth();
  const product = productId ? getProductById(productId) : null;
  const urlProjectId = searchParams.get('projectId');
  const [dbProjectId, setDbProjectId] = useState<string | null>(urlProjectId);
  const dbProjectIdRef = useRef<string | null>(urlProjectId);
  // Real view photos belong to this project. A new, unsaved design gets its own id, carried over once it is saved.
  const realViewDraftRef = useRef(`draft-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
  const realViewProject = dbProjectId ?? realViewDraftRef.current;
  /** Saved Real view photos for the tech pack, each marked current when it still matches the design. */
  const loadRealViewPhotos=useCallback(async()=>{
    const rv=await import('../lib/realView');
    const out:import('../lib/techPack/assets').RealViewPhotos={};
    for(const view of ['front','back'] as const){
      const last=await rv.lastRealView(realViewProject,view);
      if(!last)continue;
      const host=assistantHost.current;
      const current=host?await rv.realViewKey(host,view,rv.buildRealViewBrief(host,view)).then(key=>key===last.key).catch(()=>false):false;
      out[view]={url:last.url,current};
    }
    return out;
  },[realViewProject]);
  // Moved before Real view looks up its photo for the new id (child effects run before this component's effects).
  const realViewAdoptedRef = useRef<string | null>(null);
  if (dbProjectId && realViewAdoptedRef.current !== dbProjectId) { realViewAdoptedRef.current = dbProjectId; adoptRealViews(realViewDraftRef.current, dbProjectId); }
  const saveQueueRef = useRef(new ProjectSaveQueue());
  const [projectHydrating, setProjectHydrating] = useState(Boolean(urlProjectId && (urlProjectId.startsWith('local-') || isSupabaseConfigured)));
  const projectHydratedRef = useRef<string | null>(null);

  const [redesignDrawingBounds,setRedesignDrawingBounds]=useState<DrawnFrame>(()=>savedFrame(urlProjectId)??{left:0,right:1000,top:0,bottom:1000});
  // Until the drawing has been measured its size is a guess, so it stays hidden rather than appearing small and growing.
  const [frameKnown,setFrameKnown]=useState(()=>Boolean(savedFrame(urlProjectId)));
  useEffect(()=>{if(projectHydrating||frameKnown)return;let stopped=false,quiet=0,last=performance.now();
    // A fallback for drawings that are never measured: wait for two seconds without the page being busy.
    const timer=window.setInterval(()=>{const now=performance.now();quiet=now-last<350?quiet+1:0;last=now;if(quiet>=8&&!stopped){stopped=true;setFrameKnown(true)}},250);
    return()=>{stopped=true;window.clearInterval(timer)}},[projectHydrating,frameKnown]);
  // Opening a zip lets the fabric fall apart, but the garment keeps its size and place on the canvas.
  const framedBy=useRef<{garment:unknown[];zips:Map<string,string>;byZip:boolean}>({garment:[],zips:new Map(),byZip:false});
  const updateRedesignDrawingBounds=useCallback((next:{left:number;right:number;top:number;bottom:number})=>{if(framedBy.current.byZip)return;setFrameKnown(true);setRedesignDrawingBounds(previous=>Math.abs(previous.left-next.left)+Math.abs(previous.right-next.right)+Math.abs(previous.top-next.top)+Math.abs(previous.bottom-next.bottom)<.05?previous:next)},[]);
  const [showMeasurementGuides,setShowMeasurementGuides]=useState(true);
  const [materialBrush,setMaterialBrush]=useState<MaterialDrop|null>(null);
  /** Real view: an AI photo of the real garment over the canvas; the mockup underneath is never changed. */
  // ?realView=1 (from Mockup to Real view) opens the design with its Real view photo showing.
  const [realView,setRealView]=useState(()=>searchParams.get('realView')==='1');
  // The Artwork toolbar lives in its own component: it toggles Real view by event and mirrors its state.
  useEffect(()=>{const toggle=()=>setRealView(v=>!v);window.addEventListener('ceriga-real-view-toggle',toggle);return()=>window.removeEventListener('ceriga-real-view-toggle',toggle)},[]);
  useEffect(()=>{(window as Window&{cerigaRealView?:boolean}).cerigaRealView=realView;window.dispatchEvent(new CustomEvent('ceriga-real-view-state',{detail:realView}))},[realView]);
  const [materialTool,setMaterialTool]=useState<MaterialTool>('Fabric & colour');
  /** Clicking a garment part in Materials opens that part's fabric and colour, instead of painting with a hidden brush. */
  const pickMaterialPart=()=>{setMaterialBrush(null);setMaterialTool(tool=>tool==='Part materials'||tool==='Fabric blend'?tool:'Fabric & colour');window.dispatchEvent(new CustomEvent('ceriga-material-part-picked'))};
  const [redesignSection,setRedesignSection]=useState<BuilderSection>(()=>SECTION_PARAM[searchParams.get('section')??'']??'Fit & Measurements');
  const [orderRunId,setOrderRunId]=useState('sample');
  useEffect(()=>{if(redesignSection!=='Materials & Colour')setMaterialBrush(null);const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setMaterialBrush(null)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[redesignSection]);
  const [measurementTool,setMeasurementTool]=useState<MeasurementTool>('Core measurements');
  const [constructionTool,setConstructionTool]=useState('Neck & Collar');
  const [neckCloseUp,setNeckCloseUp]=useState(false);
  const [currentStep, setCurrentStep] = useState(() => (isTechpackSpecUrl() ? 9 : 1));
  const [, setVisitedSteps] = useState<number[]>(() =>
    isTechpackSpecUrl() ? [9] : [1],
  );
  const [showFront, setShowFront] = useState(true);
  const [labelCloseUpRequest,setLabelCloseUpRequest]=useState(0);
  const [garmentLabelSelectedId, setGarmentLabelSelectedId] = useState<string | null>(null);
  // Ceriga AI reads this between consecutive edits of one reply, before React re-renders.
  const garmentLabelSelectedRef = useRef<string | null>(null);
  garmentLabelSelectedRef.current = garmentLabelSelectedId;
  const [garmentLabelTagView, setGarmentLabelTagView] = useState<'front' | 'back'>('front');
  const [legacyLabelEditing, setLegacyLabelEditing] = useState(false);
  const [surfaceTarget,setSurfaceTarget]=useState<{kind:'label';id:string}|{kind:'packaging';variation:string;panel:PackagingPanel}|null>(null);
  const [surfaceLive,setSurfaceLive]=useState<SurfaceArtwork|null>(null);

  const [showWash, setShowWash] = useState(true);
  const [washPainting,setWashPainting]=useState(false);
  const [fadeId,setFadeId]=useState<string|null>(null);
  const [stitchLineId,setStitchLineId]=useState<string|null>(null),[stitchDrawing,setStitchDrawing]=useState<'free'|'points'|null>(null);
  const [pageReferenceOpen,setPageReferenceOpen]=useState(false);
  const [washTool, setWashTool] = useState<WashTool>({ mode: 'brush', size: 12, strength: 65, softness: 65, erase: false, selectedId: null });
  const [saving, setSaving] = useState(false);
  /** The last version saved to the cloud: BuilderCover draws its picture for project lists once editing pauses. */
  const [coverJob, setCoverJob] = useState<import('../components/studio/BuilderCover').CoverJob | null>(null);
  const [projectName, setProjectName] = useState(searchParams.get('name')?.trim() || product?.name || 'Untitled Project');
  const [previewBackground, setPreviewBackground] = useState<'black' | 'white' | 'beige' | 'transparent'>('white');
  const previewZoomDefault=PREVIEW_ZOOM_DEFAULT;
  const [previewZoom, setPreviewZoom] = useState(previewZoomDefault);
  const [artworkZoom, setArtworkZoom] = useState(100);
  useEffect(()=>{if(currentStep!==1)setCurrentStep(1);},[currentStep]);

  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [, setIsPanningCanvas] = useState(false);
  const [highlightedMeasurementId, setHighlightedMeasurementId] = useState<string | null>('chestWidth');
  const [selectedMeasurementAssetId, setSelectedMeasurementAssetId] = useState<string | null>(null);
  const [assetMeasurementSnapshot, setAssetMeasurementSnapshot] = useState<AssetMeasurementSnapshot>({ view: 'front', assets: [] });
  const [tshirtLayerSelectedId, setTshirtLayerSelectedId] = useState<GarmentLayerId | null>(null);
  /** When true, the phone configuration sheet (not the step icons) is fully collapsed. */
  const [phoneEditorCollapsed] = useState(false);
  const [, setLeftPanelCollapsed] = useState(false);
  const [showReviewDrawer, setShowReviewDrawer] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [versions, setVersions] = useState<BuilderVersion[]>([]);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  /** phone: preview + editor stack; tablet: 3 columns narrow; desktop: full */
  const [layoutTier, setLayoutTier] = useState<'phone' | 'tablet' | 'desktop'>(() => {
    if (typeof window === 'undefined') return 'desktop';
    const w = window.innerWidth;
    if(detectBuilderDevice()==='tablet')return 'tablet';
    if (w < 768) return 'phone';
    if (w < 1280) return 'tablet';
    return 'desktop';
  });

  const previewShellRef = useRef<HTMLDivElement>(null);
  /** Scaled canvas stage (transform: scale); detail callouts live inside it so they scale with the garment. */
  const previewStageRef = useRef<HTMLDivElement>(null);
  /** Latest scale factor (previewZoom / 100); read inside pointer handlers without retriggering listeners. */
  const previewScaleRef = useRef(previewZoomDefault / 100);
  const previewZoomRef = useRef(previewZoomDefault);
  const previewPanRef = useRef({ x: 0, y: 0 });
  const canvasPanGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    panning: boolean;
  } | null>(null);
  const canvasPanCleanupRef = useRef<(() => void) | null>(null);
  const prevExtraTextByDetailKeyRef = useRef<Partial<Record<DetailKey, string>>>({});
  const phoneEditorPanelRef = useRef<ImperativePanelHandle>(null);
  /** Scrollable step editor (left / phone bottom sheet); reset to top when the step changes. */
  const editorScrollRef = useRef<HTMLDivElement>(null);

  const startsWithTshirt = !product || product.garmentType === 'tshirt';
  const [state, _setStateRaw] = useState<BuilderState>({
    productId: productId || '',
    garmentType: product?.garmentType || 'tshirt',
    fit: (() => {
      const svgType = product?.garmentType
        ? resolveProductSvgType(product.garmentType, product.svgPack)
        : null;
      return product?.id==='tk-001'?'regular':(svgType && resolveGarmentPackFit(svgType)) || 'regular';
    })(),
    measurementUnit: 'cm',
    measurements: {},
    colors: startsWithTshirt || ['hoodie','trousers','shorts'].includes(product?.garmentType??'') ? [{ hex: '#34363B', pantone: '' }] : [],
    partColors: startsWithTshirt && product?.id !== 'tk-001' ? {
      bodyHem: defaultShirtTrim,
      sleeveHem: defaultShirtTrim,
      sleeveHemLeft: defaultShirtTrim,
      sleeveHemRight: defaultShirtTrim,
    } : undefined,
    stitchingColor: startsWithTshirt ? '#FFFFFF' : undefined,
    tshirtStitching: startsWithTshirt ? { global: { color: '#FFFFFF' } } : undefined,
    fabricAssignments: initializeFabricDefaults(product?.garmentType || 'tshirt'),
    fabricTextureIntensity: { garment: DEFAULT_FABRIC_TEXTURE_INTENSITY, parts: {} },
    garmentPanels: [],
    extraDetails: {},
    referenceUploadFileNames: undefined,
    prints: [],
    labels: [],
    packaging: [],
    labelLayerSelectedId: null,
    packagingLayerSelectedId: null,
    printsLayerSelectedId: null,
    orderQuantities: defaultOrderQuantityPlan(
      isTechpackSpecUrl() ? 'techpack' : 'custom_clothing',
    ),
    detailPositions: structuredClone(EARLY_DETAIL_POSITIONS),
    svgPack: product?.svgPack,
    tshirtAssetSelection: (() => {
      if(product?.id==='tk-001')return {base:TANK_PRESET};
      const svgType = product?.garmentType
        ? resolveProductSvgType(product.garmentType, product.svgPack)
        : null;
      return svgType
        ? getDefaultGarmentSelection(svgType, resolveGarmentPackFit(svgType))
        : undefined;
    })(),
  });

  const stateRef = useRef(state);
  const aiBatchRef=useRef<{snapshot:BuilderState;working:BuilderState;token:{recorded:boolean};asset?:{elements:StudioDesignElement[];workingElements:StudioDesignElement[];selectedId:string|null;workingSelectedId:string|null;size:{width:number;height:number};workingSize:{width:number;height:number}}}|null>(null);
  useLayoutEffect(() => {
    stateRef.current = aiBatchRef.current&&!aiBatchRef.current.asset?aiBatchRef.current.working:state;
  }, [state]);

  const undoStackRef = useRef<BuilderState[]>([]);
  // The design as last saved (or as opened). Changes are measured against it.
  const savedStateRef = useRef<BuilderState | null>(null);
  const editedRef = useRef(false);
  const dirtyRef = useRef(false);
  const leavingRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const projectNameRef = useRef(projectName);
  projectNameRef.current = projectName;
  const savedNameRef = useRef<string | null>(null);
  const newCopyKey = useRef(`new:${location.pathname}${location.search}`).current;
  const hasUnsavedChanges = useCallback(() => {
    if (!editedRef.current && undoStackRef.current.length === 0) return false;
    const saved = savedStateRef.current;
    return !saved || !builderStatesEqualResolved(saved, stateRef.current) || (savedNameRef.current !== null && savedNameRef.current !== projectNameRef.current);
  }, []);
  const markSaved = useCallback((saved: BuilderState, name: string) => {
    savedStateRef.current = saved;
    savedNameRef.current = name;
    const next = hasUnsavedChanges();
    dirtyRef.current = next;
    setDirty(next);
  }, [hasUnsavedChanges]);
  const redoStackRef = useRef<BuilderState[]>([]);

  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);

  // Only told when it changes: this runs after every edit and must never push the edit itself back.
  const historyShown = useRef('');
  const syncHistoryAvailability = useCallback(() => {
    const shown = `${undoStackRef.current.length > 0}/${redoStackRef.current.length > 0}`;
    if (shown === historyShown.current) return;
    historyShown.current = shown;
    setUndoAvailable(undoStackRef.current.length > 0);
    setRedoAvailable(redoStackRef.current.length > 0);
  }, []);

  // One snapshot per continuous pointer gesture, rather than cloning the whole
  // document for every slider/pointer event. Capture the token before React batches.
  const historyGesture=useRef<{recorded:boolean}|null>(null);
  const aiHistoryRef=useRef<{recorded:boolean}|null>(null);
  useEffect(()=>{
    let release:number|undefined;
    const begin=()=>{window.clearTimeout(release);historyGesture.current={recorded:false}};
    const end=()=>{release=window.setTimeout(()=>{historyGesture.current=null},0)};
    window.addEventListener('pointerdown',begin,true);window.addEventListener('pointerup',end,true);window.addEventListener('pointercancel',end,true);
    return()=>{window.clearTimeout(release);window.removeEventListener('pointerdown',begin,true);window.removeEventListener('pointerup',end,true);window.removeEventListener('pointercancel',end,true)};
  },[]);
  const setState = useCallback(
    (updater: SetStateAction<BuilderState>) => {
      // A Ceriga AI reply records one undo step for all of its edits, like one pointer gesture.
      const gesture=aiHistoryRef.current??historyGesture.current;
      const prepare=(prev:BuilderState,input:BuilderState)=>detachLegacyArtworkState({...withoutStaleMeasurements(prev,input),...(input.garmentLabels!==prev.garmentLabels?{garmentLabels:input.garmentLabels?.map(reconcileLabelSurface)}:{}),...(input.packagingDesign&&input.packagingDesign!==prev.packagingDesign?{packagingDesign:{...input.packagingDesign,designs:Object.fromEntries(Object.entries(input.packagingDesign.designs).map(([id,design])=>[id,reconcilePackagingSurfaces(design)]))}}:{})});
      const batch=aiBatchRef.current;
      if(batch&&!batch.asset){
        // Compose a reply against its latest native state even while an editor is suspended.
        // React still renders the same state and the reply still owns one ordinary undo step.
        const previous=batch.working,input=typeof updater==='function'?updater(previous):updater;
        const next=invalidateDesignConfirmation(previous,prepare(previous,input));
        if(builderStatesEqual(previous,next))return;
        if(!batch.token.recorded){undoStackRef.current.push(cloneBuilderState(previous));if(undoStackRef.current.length>HISTORY_MAX)undoStackRef.current.shift();batch.token.recorded=true;}
        batch.working=next;stateRef.current=next;redoStackRef.current=[];
        _setStateRaw(next);queueMicrotask(syncHistoryAvailability);return;
      }

      _setStateRaw((prev) => {
        const input =
          typeof updater === 'function'
            ? (updater as (p: BuilderState) => BuilderState)(prev)
            : updater;
        const next=invalidateDesignConfirmation(prev,prepare(prev,input));
        if (builderStatesEqual(prev, next)) return prev;
        if(!gesture?.recorded){
          undoStackRef.current.push(cloneBuilderState(prev));
          if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift();
          if(gesture)gesture.recorded=true;
        }
        redoStackRef.current = [];
        return next;
      });
      queueMicrotask(syncHistoryAvailability);
    },
    [syncHistoryAvailability],
  );

  const [technicalView, setTechnicalView] = useState(false);
  const [, setPendingMaterialDrop] = useState<{ partId: string; material: MaterialDrop; ids: string[]; group: string } | null>(null);
  const garmentView: 'front' | 'back' = showFront ? 'front' : 'back';
  const placedOnGarment=useRef(false);
  const assetParamRef=useRef<string|null>(null);
  const studioAssetWorkspace = useAssetWorkspace({garmentSide:garmentView,onPlaceOnGarment: (asset, point, placement) => {
    placedOnGarment.current=true;
    // Another garment was chosen: open it and place the artwork there (the saved asset is already in the library).
    if(placement?.target){const {target,...rest}=placement,place=encodeURIComponent(JSON.stringify({asset:asset.id,...rest}));
      const url=target.kind==='project'?`${builderPath(target.productId,target.flowType as ProjectFlowType,target.id)}&section=artwork&place=${place}`
        :`/builder/${target.productId}?builder=redesign&section=artwork&name=${encodeURIComponent(`${asset.name} ${target.name.replace(/^New /,'')}`)}&place=${place}`;
      // Leaving a garment: save it first so nothing is lost. (Opened as Artwork Studio there is no garment to keep.)
      void (assetParamRef.current?Promise.resolve():handleSaveRef.current?.(false)).catch(()=>undefined).finally(()=>window.location.assign(url));return;}
    const zone=document.querySelector('[data-print-design-zone]') as HTMLElement|null;
    const width=placement?.width??140, side=placement?.side??garmentView, id=`asset-${crypto.randomUUID()}`;
    if(side!==garmentView)setShowFront(side==='front');
    setState(prev=>({...prev, studioArtwork:[...(prev.studioArtwork??prev.prints.map(el=>({...el,side:(el.view==='back'?'back':'front') as 'front'|'back'}))),placeNativeStudioAsset(asset,{id,x:point?.x??(zone?.clientWidth??400)/2,y:point?.y??(zone?.clientHeight??400)/2,width,side},placement)],printsLayerSelectedId:id}));
  }});

  // ?asset=<id> (Asset library) opens that saved artwork in the Asset Workspace; ?asset=new starts a blank one.
  const assetParam=searchParams.get('asset');
  assetParamRef.current=assetParam;

  /* ── Ceriga AI ────────────────────────────────────────────────────
   * One adapter per Builder section; the host (assigned while rendering the editor below) holds the
   * Builder's own operations, so AI edits go through the same code as manual ones.
   */
  // Started from a description on the New project sheet: Ceriga AI opens and sets the garment up from it.
  const [startPrompt]=useState(()=>{const text=peekDescription();return text?describePrompt(text):'';});
  const [assistantOpen,setAssistantOpen]=useState(()=>Boolean(startPrompt));
  useEffect(()=>{if(startPrompt)clearDescription();},[startPrompt]);
  // Prints on an uploaded design: Ceriga AI redraws them with its own tools as soon as the design opens.
  const [redrawTask,setRedrawTask]=useState<AssistantTask|null>(null);
  // Going back to check the garment shows that panel; Ceriga AI carries on behind it.
  const checkingAgain=Boolean(state.importedGarment?.openedOnce&&!state.importedGarment.accepted);
  useEffect(()=>{if(checkingAgain)setAssistantOpen(false);},[checkingAgain]);
  const [partJob,setPartJob]=useState<(CustomPartJob&{category:CustomAssetCategory})|null>(null);
  const assistantHost=useRef<BuilderAssistantHost|null>(null);
  const [assistantDraftKey]=useState(()=>`draft-${crypto.randomUUID().slice(0,8)}`);
  const assistantBuilder:BuilderAssistantHost['builder']=studioAssetWorkspace.project||redesignSection==='Artwork & Graphics'?'artwork':redesignSection==='Labels & Branding'?'labels':redesignSection==='Packaging'?'packaging':'garment';
  useRecentColourPlace(studioAssetWorkspace.project?'Artwork & Graphics':redesignSection,dbProjectId??assistantDraftKey);
  const assistantProjectKey=studioAssetWorkspace.project?`asset-${studioAssetWorkspace.project.id}`:dbProjectId?`project-${dbProjectId}`:assistantDraftKey;
  // In a project the AI can change every area from any page, without switching pages; the Asset Studio canvas is artwork only.
  const assistantScope:BuilderAssistantHost['builder'][]=studioAssetWorkspace.project?['artwork']:['garment','artwork','labels','packaging'];
  const assistantAdapter=useMemo(()=>createBuilderAdapter(assistantHost,assistantBuilder,assistantProjectKey,assistantScope),[assistantBuilder,assistantProjectKey,assistantScope.length]);

  const assetOpened=useRef(false);
  // ?place= (Add to garment from Artwork Studio): once this garment has loaded, put the saved artwork on it.
  const placeParam=searchParams.get('place'),placeDone=useRef(false);
  useEffect(()=>{
    if(!placeParam||placeDone.current||projectHydrating)return;
    const wanted=searchParams.get('projectId');if(wanted&&projectHydratedRef.current!==wanted)return;
    let request:{asset?:string}&AssetPlacement;try{request=JSON.parse(placeParam)}catch{placeDone.current=true;return;}
    const asset=studioAssetWorkspace.library.find(item=>item.id===request.asset);if(!asset)return;
    placeDone.current=true;
    const timer=window.setTimeout(()=>{const {asset:_id,...placement}=request;studioAssetWorkspace.placeOnGarment(asset,undefined,placement);toast.success(`${asset.name} added. It stays editable.`);
      setSearchParams(prev=>{const next=new URLSearchParams(prev);next.delete('place');return next;},{replace:true});},400);
    return()=>window.clearTimeout(timer);
  },[placeParam,projectHydrating,studioAssetWorkspace.library]);
  useEffect(()=>{if(!assetParam||assetOpened.current)return;if(studioAssetWorkspace.project){assetOpened.current=true;return;}if(assetParam==='new'){const named=searchParams.get('name')?.trim(),now=new Date().toISOString();studioAssetWorkspace.enter(named?{id:crypto.randomUUID(),name:named,width:600,height:600,elements:[],preview:'',createdAt:now,updatedAt:now}:undefined);return;}const found=studioAssetWorkspace.library.find(asset=>asset.id===assetParam);if(found)studioAssetWorkspace.enter(found);},[assetParam,studioAssetWorkspace.project,studioAssetWorkspace.library,studioAssetWorkspace.enter]);

  // Opened as Artwork Studio (?asset=): closing it returns to where the customer came from, not into a garment.
  // "Add to garment" is the one way from the artwork to a garment, and stays here.
  const artworkExit=useEditorExit({to:'/library',label:'Asset Library'});
  useEffect(()=>{if(assetParam&&assetOpened.current&&!studioAssetWorkspace.project&&!placedOnGarment.current)navigate(artworkExit.to,{replace:true,state:RETURN_STATE});},[assetParam,studioAssetWorkspace.project,artworkExit.to,navigate]);

  // Once new artwork (or a copy) is saved, the address is that artwork's, so a refresh opens it again.
  const openAssetId=studioAssetWorkspace.project?.id;
  useEffect(()=>{if(!assetParam||!assetOpened.current||!openAssetId||assetParam===openAssetId||!studioAssetWorkspace.library.some(asset=>asset.id===openAssetId))return;setSearchParams(prev=>{const next=new URLSearchParams(prev);next.set('asset',openAssetId);next.delete('name');return next;},{replace:true,state:window.history.state?.usr});},[assetParam,openAssetId,studioAssetWorkspace.library,setSearchParams]);

  const [stitchRegion, setStitchRegion] = useState<StitchRegion>('neckline');
  const [stitchCloseUp, setStitchCloseUp] = useState(false);
  const [panellingTool, setPanellingTool] = useState<GarmentPanelTool>('pen');
  const [panellingDrawMode,setPanellingDrawMode]=useState<import('../features/panelling/PanellingCanvas').PanellingDrawMode>('slice');
  const [panellingHint,setPanellingHint]=useState<string|null>(null);
  const [panellingShape,setPanellingShape]=useState<import('../features/panelling/panellingTools').InsetShape>('circle');
  const [panellingCopy,setPanellingCopy]=useState<{seams:PanellingSeam[];panels:PanelRegion[];to:'front'|'back'}|null>(null);
  const [panellingEditAction,setPanellingEditAction]=useState<import('../features/panelling/PanellingCanvas').PanellingEditAction>('reshape');
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [panellingDraftPointCount, setPanellingDraftPointCount] = useState(0);
  const [, setZipPanelRequest] = useState<{ panelId: string; edgeId: string; parentPartId: string; nonce: number } | undefined>();
  const panellingCanvasRef = useRef<PanellingCanvasHandle>(null);
  const panellingActive=redesignSection==='Construction'&&constructionTool==='Seams & panelling';
  // An uploaded garment (a beanie, a jacket…) gets Garment details pages for the parts that were read, not the preset garment's.
  const importedConstruction=useMemo(()=>state.importedGarment?.accepted?importedConstructionPages(state.importedGarment):undefined,[state.importedGarment]);
  useEffect(()=>{if(importedConstruction&&!importedConstruction.some(page=>page.id===constructionTool))setConstructionTool(importedConstruction[0].id);},[importedConstruction,constructionTool]);
  // While "Matches front" is on, an uploaded garment's back copies the front's fabrics, fades and washed panels.
  // Fades are flipped left to right, since the back is seen from behind. Not an undo step of its own.
  // Editing only the back (a fade painted there, a back fabric) unlinks it instead of being overwritten.
  const backSyncRef=useRef<{front:string;back:string}|null>(null);
  useEffect(()=>{
    const garment=state.importedGarment;
    if(!garment?.accepted||state.backMatchesFront===false){backSyncRef.current=null;return;}
    const pairs=garment.parts.filter(part=>part.view==='back').map(part=>[part.id,importedFrontPartner(garment,part.id)] as const).filter((pair):pair is readonly [string,string]=>Boolean(pair[1]));
    if(!pairs.length)return;
    const backsOf=(id:string)=>pairs.filter(([,front])=>front===id).map(([back])=>back);
    const toBack=(ids?:string[])=>ids?.flatMap(id=>{const backs=backsOf(id);return backs.length?backs:[id]});
    const sides=(value:BuilderState)=>({front:JSON.stringify([pairs.map(([,front])=>[value.fabricAssignments?.assignments[front],value.fabricAssignments?.ribWidths?.[front]]),value.garmentWash?.views?.front]),back:JSON.stringify([pairs.map(([back])=>[value.fabricAssignments?.assignments[back],value.fabricAssignments?.ribWidths?.[back]]),value.garmentWash?.views?.back])});
    const now=sides(state),last=backSyncRef.current;
    if(last&&last.front===now.front&&last.back!==now.back){backSyncRef.current=null;_setStateRaw(previous=>({...previous,backMatchesFront:false}));return;}
    _setStateRaw(previous=>{
      let changed=false;const next:Partial<BuilderState>={};
      const fabric=previous.fabricAssignments;
      if(fabric){
        const assignments={...fabric.assignments};
        for(const [back,front] of pairs){if(assignments[front]!==undefined)assignments[back]=assignments[front];else delete assignments[back];}
        const ribWidths={...fabric.ribWidths};
        for(const [back,front] of pairs){if(ribWidths[front])ribWidths[back]=ribWidths[front];else delete ribWidths[back];}
        if(JSON.stringify(assignments)!==JSON.stringify(fabric.assignments)||JSON.stringify(ribWidths)!==JSON.stringify(fabric.ribWidths??{})){next.fabricAssignments={...fabric,assignments,ribWidths};changed=true;}
      }
      const wash=previous.garmentWash;
      if(wash?.views?.front){
        const front=wash.views.front;
        const back={...front,strokes:front.strokes.map(stroke=>({...stroke,parts:toBack(stroke.parts),points:stroke.points.map(point=>({x:1-point.x,y:point.y}))})),shapes:front.shapes.map(shape=>({...shape,x:1-shape.x,rotation:-shape.rotation}))};
        const fronts=new Set(pairs.map(([,front])=>front)),backs=new Set(pairs.map(([back])=>back));
        const selected=wash.selectedPanels?[...new Set([...wash.selectedPanels.filter(id=>!backs.has(id)),...wash.selectedPanels.filter(id=>fronts.has(id)).flatMap(backsOf)])]:undefined;
        if(JSON.stringify(back)!==JSON.stringify(wash.views.back)||JSON.stringify(selected)!==JSON.stringify(wash.selectedPanels)){next.garmentWash={...wash,selectedPanels:selected,views:{...wash.views,back}};changed=true;}
      }
      const result=changed?{...previous,...next}:previous;
      backSyncRef.current=sides(result);
      return result;
    });
  },[state.importedGarment,state.backMatchesFront,state.fabricAssignments,state.garmentWash]);
  const [panellingSelection,setPanellingSelection]=useState<PanellingCanvasSelection|null>(null);
  const panellingFit=state.fit||'regular';
  const panellingLegacyFit=state.panellingSourceFit??panellingFit;
  const panellingBoundaries=useMemo(()=>(state.panellingBoundaries??EMPTY_PANELLING_BOUNDARIES).filter(boundary=>inPanellingScope(boundary,panellingFit,garmentView,panellingLegacyFit)),[state.panellingBoundaries,panellingFit,garmentView,panellingLegacyFit]);
  const panellingSeams=useMemo(()=>(state.panellingSeams??EMPTY_PANELLING_SEAMS).filter(seam=>inPanellingScope(seam,panellingFit,garmentView,panellingLegacyFit)),[state.panellingSeams,panellingFit,garmentView,panellingLegacyFit]);
  const panellingMirror=state.panellingMirror??false; // Legacy saved projects only.
  const [mirrorNewSeam, setMirrorNewSeam] = useState(false);
  const panellingPanelColours=state.panellingPanelColours??EMPTY_PANELLING_COLOURS;
  const [panellingRegions,setPanellingRegions]=useState<PanelRegion[]>([]);
  const previousPanelTopology=useRef<{key:string;panels:PanelRegion[]}>({key:'',panels:[]});
  // Old projects used view-only colour IDs. Read them only on their original fit.
  const panellingFitRegions=useMemo(()=>{
    // Numbered from 1 within each piece, so the list, the fabrics page and the tech pack agree.
    const counts=new Map<string,number>();
    return panellingRegions.filter(panel=>panel.fit===panellingFit).map(panel=>{
      if(!panel.seamIds.length)return panel;
      const piece=(panel.view??'front')+panel.parentId,number=(counts.get(piece)??0)+1;counts.set(piece,number);
      return {...panel,label:state.panellingNames?.[panel.id]||panel.label.replace(/ Panel \d+$/,` panel ${number}`),...(state.panellingOpenings?.[panel.id]?{opening:true}:{})};
    });
  },[panellingRegions,panellingFit,state.panellingOpenings,state.panellingNames]);
  const panellingColourFor=(panel:PanelRegion)=>{
    const legacyId=(panel.legacyId??panel.id).replace((panel.view??'front')+':'+encodeURIComponent(panellingFit)+':',(panel.view??'front')+':');
    return state.partColors?.[panel.id]??panellingPanelColours[panel.id]??(panel.legacyId?state.partColors?.[panel.legacyId]??panellingPanelColours[panel.legacyId]:undefined)??(panellingFit===panellingLegacyFit?state.partColors?.[legacyId]??panellingPanelColours[legacyId]:undefined);
  };
  const panellingEffectiveColours=useMemo(()=>Object.fromEntries(panellingFitRegions.flatMap(panel=>{const colour=panellingColourFor(panel);return colour?[[panel.id,colour]]:[]})),[panellingFitRegions,state.partColors,panellingPanelColours,panellingFit,panellingLegacyFit]);
  const panellingPanels=useMemo(()=>panellingFitRegions.filter(panel=>(panel.view??'front')===garmentView).map(panel=>({...panel,fillOverride:panellingEffectiveColours[panel.id]})),[panellingFitRegions,garmentView,panellingEffectiveColours]);
  const savedPanellingForView=(view:'front'|'back')=>({seams:(state.panellingSeams??[]).filter(seam=>inPanellingScope(seam,panellingFit,view,panellingLegacyFit)),mirror:panellingMirror,boundaries:(state.panellingBoundaries??[]).filter(boundary=>inPanellingScope(boundary,panellingFit,view,panellingLegacyFit))});
  const semanticPanelsForView=(view:'front'|'back')=>panellingFitRegions.filter(panel=>(panel.view??'front')===view).map(panel=>({...panel,fillOverride:panellingEffectiveColours[panel.id]}));
  const withPanellingSeams=(previous:BuilderState,seams:PanellingSeam[]):BuilderState=>({...previous,panellingSourceFit:previous.panellingSourceFit??panellingFit,panellingSeams:[...(previous.panellingSeams??[]).filter(seam=>!inPanellingScope(seam,panellingFit,garmentView,previous.panellingSourceFit??panellingFit)),...seams.map(seam=>({...seam,view:garmentView,fit:panellingFit}))]});
  const updatePanellingSeams=useCallback((seams:PanellingSeam[])=>setState(previous=>withPanellingSeams(previous,seams)),[setState,garmentView,panellingFit]);
  useEffect(()=>{
    const details=state.garmentDetails??[];
    if(!details.some(d=>d.opening?.curve?.length&&!d.opening.sizingVersion&&d.opening.width>=40&&d.opening.width===d.opening.defaults?.width&&d.name?.endsWith('zipper')))return;
    setState(previous=>({...previous,garmentDetails:(previous.garmentDetails??[]).map(d=>{const o=d.opening;if(!o?.curve?.length||o.sizingVersion||o.width<40||o.width!==o.defaults?.width||!d.name?.endsWith('zipper'))return d;return {...d,opening:{...o,width:18,sizingVersion:1,defaults:{...o.defaults,width:18}}}})}));
  },[state.garmentDetails,setState]);
  // Copying seams to the other side waits for that side's own outline, so they are trimmed to it.
  useEffect(()=>{
    if(!panellingCopy||panellingCopy.to!==garmentView||!panellingBoundaries.length)return;
    let active=true;
    void Promise.all([import('../features/panelling/panelLayouts'),import('../features/panelling/panellingTopology'),import('../features/panelling/panellingMirroring')]).then(([{seamsForOtherSide},{recomputeGarmentPanellingTopology},{linkedMirrorSeams}])=>{
      if(!active)return;
      const same=(a:PanellingSeam,b:PanellingSeam)=>a.parentSurfaceId===b.parentSurfaceId&&a.anchors.length===b.anchors.length&&a.anchors.every((point,i)=>Math.hypot(point.x-b.anchors[i].x,point.y-b.anchors[i].y)<4);
      const copies=seamsForOtherSide(panellingCopy.seams,panellingBoundaries,1024,garmentView).filter(seam=>!panellingSeams.some(row=>same(row,seam)));
      setPanellingCopy(null);
      if(!copies.length){toast('Those panels are already on this side.');return;}
      const seams=[...panellingSeams,...copies];
      // The copies bring their panels' colours and fabrics. Panels already coloured here are left alone.
      const pairs=matchOtherSide(panellingCopy.panels,recomputeGarmentPanellingTopology(panellingBoundaries,linkedMirrorSeams(seams.map(seam=>({...seam,view:garmentView,fit:panellingFit})),1024,panellingMirror)).panels.map(panel=>({...panel,id:scopedPanelId(panellingFit,garmentView,panel.id)})),1024);
      setState(previous=>{
        const bring=<T,>(values:Record<string,T>|undefined)=>({...Object.fromEntries(pairs.flatMap(([to,from])=>values?.[from]!==undefined?[[to,values[from]]]:[])),...values}) as Record<string,T>;
        return {...withPanellingSeams(previous,seams),partColors:bring(previous.partColors as Record<string,string>|undefined),panellingPanelColours:bring(previous.panellingPanelColours),...(previous.fabricAssignments?{fabricAssignments:{...previous.fabricAssignments,assignments:bring(previous.fabricAssignments.assignments)}}:{})};
      });
    });
    return()=>{active=false};
  },[panellingCopy,garmentView,panellingBoundaries,panellingSeams,panellingFit,panellingMirror,setState]);
  /** The panel an opening would be cut from: the one picked, or the area inside the closed seam that is picked. */
  const panellingInside=(()=>{
    const picked=panellingPanels.find(panel=>panel.id===selectedPanelId&&panel.seamIds.length>0);if(picked)return [picked];
    const seam=panellingSeams.find(row=>row.id===panellingSelection?.seamId);
    return seam?panelsInsideSeam(seam,panellingPanels):[];
  })(),panellingInsideOpen=panellingInside.length>0&&panellingInside.every(panel=>panel.opening);
  const setPanelOpenings=(ids:string[],open:boolean)=>setState(previous=>{const next={...previous.panellingOpenings};for(const id of ids){if(open)next[id]='open';else delete next[id];}return {...previous,panellingOpenings:next};});
  const selectPanellingSeam=(selection:PanellingCanvasSelection|null)=>{setPanellingSelection(selection);if(selection)setSelectedPanelId(null);};
  const deletePanellingPanel=(id:string)=>{
    const panel=panellingFitRegions.find(panel=>panel.id===id);if(!panel||!panel.seamIds.length)return;
    setState(previous=>({...previous,panellingSeams:[...(previous.panellingSeams??[]).filter(seam=>!inPanellingScope(seam,panellingFit,panel.view??'front',panellingLegacyFit)),...seamsWithoutPanel((previous.panellingSeams??[]).filter(seam=>inPanellingScope(seam,panellingFit,panel.view??'front',panellingLegacyFit)),panel)]}));
    setSelectedPanelId(null);setPanellingSelection(null);if(tshirtLayerSelectedId===id)setTshirtLayerSelectedId(null);
  };
  const updatePanellingBoundaries=useCallback((boundaries:BoundaryLoop[])=>setState(previous=>{const existing=(previous.panellingBoundaries??[]).filter(boundary=>inPanellingScope(boundary,panellingFit,garmentView,previous.panellingSourceFit??panellingFit)); const next=boundaries.map(boundary=>({...boundary,fit:panellingFit,view:garmentView})); if(JSON.stringify(existing)===JSON.stringify(next))return previous; return ({...previous,panellingSourceFit:previous.panellingSourceFit??panellingFit,panellingBoundaries:[...(previous.panellingBoundaries??[]).filter(boundary=>!inPanellingScope(boundary,panellingFit,garmentView,previous.panellingSourceFit??panellingFit)),...next]});}),[setState,panellingFit,garmentView]);
  useEffect(()=>{
    if(!state.panellingSourceFit&&((state.panellingSeams?.length??0)>0||(state.panellingBoundaries?.length??0)>0))setState(previous=>({...previous,panellingSourceFit:previous.panellingSourceFit??panellingFit}));
  },[state.panellingSourceFit,state.panellingSeams,state.panellingBoundaries,panellingFit]);
  useEffect(()=>{setSelectedPanelId(null);setPanellingSelection(null);setPanellingDraftPointCount(0);setTshirtLayerSelectedId(null)},[panellingFit]);
  useEffect(() => {
    if (!panellingActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (event.key.toLowerCase() === 'p') setPanellingTool('pen');
      if (event.key.toLowerCase() === 'v'){setPanellingTool('select');setPanellingEditAction('reshape');}
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panellingActive]);
  useEffect(() => {
    if (currentStep === 8) { setStitchCloseUp(false); setStitchRegion('neckline'); }
  }, [currentStep]);
  const setStitchLines=(lines:StitchLine[])=>setState(prev=>({...prev,tshirtStitching:{...prev.tshirtStitching,lines}}));
  const addStitchLine=(points:{x:number;y:number}[],closed:boolean)=>{
    setStitchDrawing(null);if(points.length<2)return;
    const id=crypto.randomUUID(),lines=normaliseStitchLines(state.tshirtStitching?.lines),{notes:_notes,...look}=lines.at(-1)?.settings??(state.importedGarment?importedStitchSetup(state.importedGarment,undefined,importedStitchesFromInk(state.importedGarment)?INK_THREAD:'#b09c72') as StitchSettings:state.tshirtStitching?.global)??{};
    setStitchLines([...lines,{id,view:garmentView,points,closed,settings:{...look,style:look.style&&look.style!=='none'?look.style:'standard'}}]);setStitchLineId(id);
  };
  const stitchEditor = { region: stitchRegion, closeUp: stitchCloseUp, onSelect: setStitchRegion, onApply:(region:StitchRegion,settings:StitchSettings)=>setState(prev=>{const next=updateStitchSettings(prev.tshirtStitching??{},settings,region,false);return {...prev,tshirtStitching:settings.style&&settings.style!=='none'?{...next,added:[...new Set([...next.added??[],region])]}:next}}) };
  const [hemRegion, setHemRegion] = useState('bodyHem');
  const [hemCloseUp, setHemCloseUp] = useState(false);
  const garmentWash = useMemo(() => state.garmentWash ?? defaultGarmentWash(), [state.garmentWash]);
  const changeWash = (wash: GarmentWash) => setState(prev => ({ ...prev, garmentWash: wash }));
  const packagingValue = state.packagingDesign ?? migrateLegacyPackaging(state.packagingType, state.packagingColor, state.extraDetails.packaging, state.packaging);
  const packagingDesign = packagingValue.designs[packagingValue.active];
  const sharedSurface=useMemo(()=>{
    if(!surfaceTarget)return null;
    if(surfaceTarget.kind==='label'){const label=state.garmentLabels?.find(l=>l.id===surfaceTarget.id);return label?readLabelSurface(label):null;}
    const design=packagingValue.designs[surfaceTarget.variation];return design?readPackagingSurfaces(design)[surfaceTarget.panel]??null:null;
  },[surfaceTarget,state.garmentLabels,state.packagingDesign]);
  const commitSurface=(value:SurfaceArtwork)=>{
    if(!surfaceTarget||value.document.readOnly)return;
    const command:SurfaceCommandMetadata={id:crypto.randomUUID(),gestureId:crypto.randomUUID(),surfaceId:value.surface.id,timestamp:Date.now()};
    setSurfaceLive(null);setState(prev=>surfaceTarget.kind==='label'?{...prev,lastSurfaceCommand:command,garmentLabels:prev.garmentLabels?.map(l=>l.id===surfaceTarget.id?saveLabelSurface(l,value):l)}:{...prev,lastSurfaceCommand:command,packagingDesign:{...packagingValue,designs:{...packagingValue.designs,[surfaceTarget.variation]:savePackagingSurface(packagingValue.designs[surfaceTarget.variation],surfaceTarget.panel,value)}}});
  };

  const [packagingBoundary, setPackagingBoundary] = useState(false);
  const changePackaging = (packagingDesign: PackagingState) => setState(prev => ({ ...prev, packagingDesign }));
  // Repair repeated identities from the former full-snapshot/view-only merge.
  useEffect(()=>{const details=state.garmentDetails??[];if(new Set(details.map(d=>d.id)).size!==details.length)_setStateRaw(prev=>({...prev,garmentDetails:normaliseGarmentDetails(prev.garmentDetails??[])}))},[state.garmentDetails]);
  // A zip on an AI-made garment works like a Builder zip: it slides, and its teeth, metal and tape can change.
  useEffect(()=>{
    const garment=state.importedGarment;if(!garment?.accepted)return;
    _setStateRaw(prev=>{
      const imported=prev.importedGarment,details=prev.garmentDetails??[];if(!imported?.accepted)return prev;
      // A part without its own colour shows the garment's main colour.
      const colour=(id?:string)=>id?prev.partColors?.[id]??prev.colors[0]?.hex??imported.parts.find(item=>item.id===id)?.color:undefined;
      const next=withDrawnZips(imported,details,{tape:()=>'#FFFFFF',body:view=>colour(importedBodyPart(imported,view)?.id),part:colour,inside:view=>lighterInteriorColour(colour(importedBodyPart(imported,view)?.id)??prev.colors[0]?.hex??'#D8D8D8')});
      return next===details?prev:{...prev,garmentDetails:next};
    });
  },[state.importedGarment,state.garmentDetails,state.partColors,state.colors]);
  const visibleGarmentDetails = decorationsForView(state.garmentDetails ?? [], garmentView);
  const [garmentDetailBounds, setGarmentDetailBounds] = useState<DetailBounds>();
  // Buttons the AI drew down the front get a working row, once the front is on screen to measure them against.
  useEffect(()=>{
    if(!state.importedGarment?.accepted)return;
    _setStateRaw(prev=>{
      const imported=prev.importedGarment,details=prev.garmentDetails??[];if(!imported?.accepted)return prev;
      const next=withDrawnButtons(imported,details,garmentView==='front'?garmentDetailBounds:undefined,id=>prev.partColors?.[id]??imported.parts.find(item=>item.id===id)?.color);
      return next===details?prev:{...prev,garmentDetails:next};
    });
  },[state.importedGarment,state.garmentDetails,garmentDetailBounds,garmentView]);
  const zipToSew=useRef<{id:string;view:'front'|'back';placement:'free'|'neckline';otherSide?:DetailBounds}|null>(null);
  useEffect(()=>{
    const wanted=zipToSew.current;
    if(!wanted||wanted.view!==garmentView||!garmentDetailBounds?.openingGeometry||garmentDetailBounds===wanted.otherSide||!(state.garmentDetails??[]).some(detail=>detail.id===wanted.id))return;
    zipToSew.current=null;
    // Part of the same step: undoing the new zip takes the opening with it. While Ceriga AI is replying, its own copy is the one that is kept.
    (aiBatchRef.current?setState:_setStateRaw)(prev=>({...prev,garmentDetails:(prev.garmentDetails??[]).map(detail=>{
      if(detail.id!==wanted.id||detail.opening)return detail;
      const sewn=createOpening(detail,garmentDetailBounds,wanted.placement);
      return validateOpening(sewn,garmentDetailBounds).status==='Invalid'?detail:sewn;
    })}));
  },[garmentDetailBounds,garmentView,state.garmentDetails]);
  const [builtinDetails, setBuiltinDetails] = useState<GarmentDetail[]>([]);
  const updateBuiltinDetails = useCallback((details: GarmentDetail[]) => setBuiltinDetails(previous => JSON.stringify(previous) === JSON.stringify(details) ? previous : details), []);
  const [detailPart, setDetailPart] = useState<'zip' | 'pull'>('zip');
  const [detailCloseUp, setDetailCloseUp] = useState(false);
  const [detailSnap, setDetailSnap] = useState(true);
  const [openingSnap, setOpeningSnap] = useState(false);
  const [detailDraft, setDetailDraft] = useState<GarmentDetail | null>(null);
  const [openingStage, setOpeningStage] = useState<'before' | 'path' | 'construction' | 'final'>('final');
  const detailEditor = { part: detailPart, closeUp: detailCloseUp, onPartChange: setDetailPart, onCloseUpChange: setDetailCloseUp,
    snap: detailSnap, onSnapChange: setDetailSnap, openingSnap, onOpeningSnapChange: setOpeningSnap,
    draft: detailDraft, onDraftChange: setDetailDraft,
    openingStage, onOpeningStageChange: setOpeningStage,
    onOpenDetail: (id: string) => { setRedesignSection('Construction'); setConstructionTool('Details & trims'); setNeckCloseUp(false); setHemCloseUp(false); setDetailPart('zip'); selectGarmentDetail(id);
      window.setTimeout(() => window.dispatchEvent(new Event('ceriga-detail-opened')), 80); } };
  // Zips slide on the garment from any page, unless the pointer is painting or drawing there.
  const quickDetails = redesignSection !== 'Order & quantities' && !(redesignSection === 'Materials & Colour' && materialBrush) &&
    !(redesignSection === 'Construction' && (constructionTool === 'Wash & Finish' && washPainting || constructionTool === 'Seams & panelling' && panellingTool === 'pen'));
  const quickDetailEditor = { ...detailEditor, part: 'pull' as const, closeUp: false, openingStage: 'final' as const, pullsOnly: true, onPartChange: () => {} };
  const artworkForReview = resolveStudioArtwork(state);
  const visiblePrints = decorationsForView(state.prints, garmentView);
  const selectedGarmentDetailId = visibleGarmentDetails.find(detail => detail.selected)?.id ?? null;
  const selectGarmentDetail = (id: string | null) => {
    _setStateRaw(prev => ({ ...prev, garmentDetails: prev.garmentDetails?.map(detail => ({ ...detail, selected: detail.id === id })) }));
    setTshirtLayerSelectedId(null);
    if (id === null) {
      setDetailCloseUp(false);
      setDetailDraft(null);
      setOpeningStage('final');
    }
  };

  useEffect(() => {
    dbProjectIdRef.current = dbProjectId;
  }, [dbProjectId]);

  useEffect(() => {
    if (!urlProjectId) return;
    dbProjectIdRef.current = urlProjectId;
    setDbProjectId(urlProjectId);
  }, [urlProjectId]);

  useEffect(() => {
    if (!urlProjectId || (!urlProjectId.startsWith('local-') && !isSupabaseConfigured)) {
      setProjectHydrating(false);
      return;
    }
    if (projectHydratedRef.current === urlProjectId) {
      setProjectHydrating(false);
      return;
    }

    let cancelled = false;
    setProjectHydrating(true);

    void (async () => {
      try {
        const row = urlProjectId.startsWith('local-') ? await getLocalProject<BuilderState>(urlProjectId) : await getProject(urlProjectId);
        if (cancelled) return;
        if (!row) {
          toast.error('Project not found');
          setProjectHydrating(false);
          return;
        }

        projectHydratedRef.current = row.id;
        setDbProjectId(row.id);
        setProjectName(row.name);
        setCurrentStep(row.current_step);
        setVisitedSteps(prev => Array.from(new Set([...prev, ...builderStepIdsThrough(row.current_step)])));

        const copy = readUnsaved(row.id) ?? await readFromDevice<BuilderState>(unsavedKey(row.id));
        if (cancelled) return;
        const restore = copy && copy.at > (Date.parse(row.updated_at ?? '') || 0) ? copy : null;
        if (copy && !restore) dropUnsaved(row.id);
        if (restore?.name) setProjectName(restore.name);
        const saved = restore ? restore.state : row.state;
        if (restore) editedRef.current = true;
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
          _setStateRaw(normalizeBuilderState({
            ...(saved as BuilderState),
            productId: productId || (saved as BuilderState).productId || row.product_id,
            labelLayerSelectedId: null,
            packagingLayerSelectedId: null,
            printsLayerSelectedId: null,
          }));
          undoStackRef.current = [];
          redoStackRef.current = [];
          syncHistoryAvailability();
        }
      } catch (err) {
        if (!cancelled) {
          const message = friendlyError(err, 'This project couldn’t be opened. Refresh the page to try again.');
          toast.error(message);
        }
      } finally {
        if (!cancelled) setProjectHydrating(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [urlProjectId, productId, syncHistoryAvailability]);

  const undo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    _setStateRaw((current) => {
      const prev = undoStackRef.current.pop()!;
      redoStackRef.current.push(cloneBuilderState(current));
      if (redoStackRef.current.length > HISTORY_MAX) redoStackRef.current.shift();
      syncHistoryAvailability();
      return prev;
    });
  }, [syncHistoryAvailability]);

  const redo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    _setStateRaw((current) => {
      const next = redoStackRef.current.pop()!;
      undoStackRef.current.push(cloneBuilderState(current));
      if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift();
      syncHistoryAvailability();
      return next;
    });
  }, [syncHistoryAvailability]);

  /* ── Version history ─────────────────────────────────────────────
   * Sibling of undo/redo: long-term named snapshots users can jump back to.
   * Auto-snapshots are rate-limited (VERSION_AUTOSNAP_COOLDOWN_MS) so a burst
   * of edits doesn't flood the list. Manual "Save version" always stores.
   */
  const lastAutoSnapshotAtRef = useRef(0);
  const currentStepRef = useRef(currentStep);
  useEffect(() => {
    currentStepRef.current = currentStep;
  }, [currentStep]);

  const showFrontRef = useRef(showFront);
  useEffect(() => {
    showFrontRef.current = showFront;
  }, [showFront]);

  const firstUnsavedEditAtRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  const captureVersion = useCallback(
    ({ manual, label }: { manual: boolean; label?: string }) => {
      const now = Date.now();
      if (!manual && now - lastAutoSnapshotAtRef.current < VERSION_AUTOSNAP_COOLDOWN_MS) {
        return;
      }
      let inserted = false;
      let stashedForThisCapture: BuilderState | null = null;
      setVersions((prev) => {
        // Skip if the most recent version already matches (user pressed undo back to it,
        // or debounce fired after a no-op edit). Compare resolved forms so the ref-token
        // swap inside stored versions doesn't falsely diverge from the live state.
        if (prev.length && builderStatesEqualResolved(prev[0].state, stateRef.current)) {
          return prev;
        }
        // Only stash (and ref-count) if we're actually going to store this snapshot.
        const snap = stashBuilderState(stateRef.current);
        stashedForThisCapture = snap;
        const step = builderSteps.find((s) => s.id === currentStepRef.current);
        const summary = manual
          ? label ?? 'Manual save'
          : step?.title
            ? `Auto — ${step.title}`
            : 'Auto snapshot';
        const version: BuilderVersion = {
          id: `v_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          createdAt: now,
          label: label ?? (manual ? 'Saved version' : 'Auto snapshot'),
          summary,
          manual,
          currentStep: currentStepRef.current,
          showFront: showFrontRef.current,
          state: snap,
        };
        inserted = true;
        const nextList = [version, ...prev];
        // Release image refs for any snapshots that fall off the tail so the
        // underlying bytes become eligible for GC.
        while (nextList.length > VERSION_HISTORY_MAX) {
          const evicted = nextList.pop();
          if (evicted) releaseBuilderState(evicted.state);
        }
        return nextList;
      });
      if (inserted) {
        lastAutoSnapshotAtRef.current = now;
        firstUnsavedEditAtRef.current = null;
      } else if (stashedForThisCapture) {
        // We stashed but then bailed — release the refs we just took.
        releaseBuilderState(stashedForThisCapture);
      }
    },
    [],
  );

  const saveManualVersion = useCallback(() => {
    captureVersion({ manual: true });
    toast.success('Version saved');
  }, [captureVersion]);

  const restoreVersion = useCallback(
    (versionId: string) => {
      const target = versions.find((v) => v.id === versionId);
      if (!target) return;
      const resolved = normalizeBuilderState(resolveBuilderState(target.state));
      _setStateRaw((current) => {
        if (!builderStatesEqual(current, resolved)) {
          undoStackRef.current.push(cloneBuilderState(current));
          if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift();
          redoStackRef.current = [];
          syncHistoryAvailability();
        }
        return resolved;
      });
      toast.success('Restored version');
    },
    [versions, syncHistoryAvailability],
  );

  const removeVersion = useCallback((versionId: string) => {
    setVersions((prev) => {
      const target = prev.find((v) => v.id === versionId);
      if (target) releaseBuilderState(target.state);
      return prev.filter((v) => v.id !== versionId);
    });
  }, []);

  /* Auto-save on edit.
   * Strategy:
   *   - Skip until at least one real edit has landed (undo stack non-empty).
   *   - Debounce by VERSION_AUTOSAVE_DEBOUNCE_MS after the last state change so
   *     typing bursts collapse into a single snapshot.
   *   - Cap total deferral at VERSION_AUTOSAVE_MAX_INTERVAL_MS so continuous
   *     dragging / editing still gets periodic snapshots.
   * The cooldown inside captureVersion handles the "I just saved manually"
   * case so we don't immediately double-save.
   */
  useEffect(() => {
    if (undoStackRef.current.length === 0) return;

    const now = Date.now();
    if (firstUnsavedEditAtRef.current === null) {
      firstUnsavedEditAtRef.current = now;
    }
    const elapsed = now - firstUnsavedEditAtRef.current;
    const remainingToMax = Math.max(0, VERSION_AUTOSAVE_MAX_INTERVAL_MS - elapsed);
    const delay = Math.min(VERSION_AUTOSAVE_DEBOUNCE_MS, remainingToMax);

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }

    if (delay <= 0) {
      captureVersion({ manual: false });
      return;
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      captureVersion({ manual: false });
    }, delay);

    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [state, captureVersion]);

  /* Flush any pending autosave on unmount / navigation. */
  useEffect(
    () => () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    syncHistoryAvailability();
  }, [syncHistoryAvailability, state]);

  useEffect(() => {
    if (!productId || !product) return;
    if (searchParams.get('flow') === 'packaging') {
      navigate('/packaging', { replace: true });
    }
  }, [productId, product, searchParams, navigate]);


  useEffect(() => {
    if (!product) navigate('/create/garment');
  }, [navigate, product]);

  useEffect(() => {
    const sync = () => {
      const w = window.innerWidth;
      if(detectBuilderDevice()==='tablet')setLayoutTier('tablet');
      else if (w < 768) setLayoutTier('phone');
      else if (w < 1280) setLayoutTier('tablet');
      else setLayoutTier('desktop');
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    if (layoutTier === 'phone') {
      setLeftPanelCollapsed(false);
    }
  }, [layoutTier]);

  useEffect(() => {
    const id = `builder-step-${currentStep}`;
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    });
  }, [currentStep]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = editorScrollRef.current;
      if (el) el.scrollTop = 0;
    });
    return () => cancelAnimationFrame(id);
  }, [currentStep]);

  useEffect(() => {
    previewScaleRef.current = previewZoom / 100;
    previewZoomRef.current = previewZoom;
  }, [previewZoom]);

  useEffect(() => {
    previewPanRef.current = previewPan;
  }, [previewPan]);

  useEffect(() => {
    return () => {
      canvasPanCleanupRef.current?.();
      canvasPanCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (layoutTier === 'phone') {
      setPreviewZoom((z) => Math.min(PREVIEW_ZOOM_MAX_PHONE, z));
    }
  }, [layoutTier]);

  useEffect(() => {
    const shell=previewShellRef.current;if(!shell)return;
    let frame:number|undefined;
    const onWheel=(event:WheelEvent)=>{
      if((event.target as Element).closest('input,textarea,select,button,[role="switch"]'))return;
      event.preventDefault();
      const unit=event.deltaMode===1?16:event.deltaMode===2?shell.clientHeight:1;
      const delta=Math.max(-20,Math.min(20,-event.deltaY*unit*(event.ctrlKey||event.metaKey?1:.1)));
      const before=previewZoomRef.current,cap=layoutTier==='phone'?PREVIEW_ZOOM_MAX_PHONE:PREVIEW_ZOOM_MAX;
      const next=Math.min(cap,Math.max(PREVIEW_ZOOM_MIN,Math.round((before+delta)*10)/10));
      if(next===before)return;
      const area=shell.querySelector('.new-canvas-area')??shell,rect=area.getBoundingClientRect();
      const anchor={x:event.clientX-rect.left-rect.width/2,y:event.clientY-rect.top-rect.height/2},ratio=next/before,pan=previewPanRef.current;
      previewZoomRef.current=next;previewPanRef.current={x:anchor.x-(anchor.x-pan.x)*ratio,y:anchor.y-(anchor.y-pan.y)*ratio};
      if(frame===undefined)frame=requestAnimationFrame(()=>{frame=undefined;setPreviewZoom(previewZoomRef.current);setPreviewPan(previewPanRef.current)});
    };
    shell.addEventListener('wheel',onWheel,{passive:false});
    return()=>{shell.removeEventListener('wheel',onWheel);if(frame!==undefined)cancelAnimationFrame(frame)};
  },[currentStep,layoutTier,projectHydrating,product,redesignSection]);

  // Pinch uses the same zoom state as the buttons on both phones and tablets.
  useEffect(()=>{
    if(layoutTier==='desktop'&&!window.matchMedia('(pointer: coarse)').matches)return;
    const shell=previewShellRef.current;if(!shell)return;
    let gesture:{distance:number;zoom:number;pan:{x:number;y:number};anchor:{x:number;y:number}}|undefined,frame:number|undefined;
    const distance=(touches:TouchList)=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    const center=(touches:TouchList)=>{const rect=(shell.querySelector('.new-canvas-area')??shell).getBoundingClientRect();return {x:(touches[0].clientX+touches[1].clientX)/2-rect.left-rect.width/2,y:(touches[0].clientY+touches[1].clientY)/2-rect.top-rect.height/2}};
    const start=(event:TouchEvent)=>{if(event.touches.length!==2)return;canvasPanCleanupRef.current?.();gesture={distance:distance(event.touches),zoom:previewZoomRef.current,pan:previewPanRef.current,anchor:center(event.touches)}};
    const move=(event:TouchEvent)=>{
      if(!gesture||event.touches.length!==2||gesture.distance<8)return;event.preventDefault();
      const cap=layoutTier==='phone'?PREVIEW_ZOOM_MAX_PHONE:PREVIEW_ZOOM_MAX;
      const next=Math.max(PREVIEW_ZOOM_MIN,Math.min(cap,Math.round(gesture.zoom*distance(event.touches)/gesture.distance))),ratio=next/gesture.zoom,anchor=center(event.touches);
      previewZoomRef.current=next;previewPanRef.current={x:anchor.x-(gesture.anchor.x-gesture.pan.x)*ratio,y:anchor.y-(gesture.anchor.y-gesture.pan.y)*ratio};
      if(frame===undefined)frame=requestAnimationFrame(()=>{frame=undefined;setPreviewZoom(previewZoomRef.current);setPreviewPan(previewPanRef.current)});
    };
    const end=(event:TouchEvent)=>{if(event.touches.length<2)gesture=undefined};
    shell.addEventListener('touchstart',start,{passive:true});shell.addEventListener('touchmove',move,{passive:false});shell.addEventListener('touchend',end);shell.addEventListener('touchcancel',end);
    return()=>{shell.removeEventListener('touchstart',start);shell.removeEventListener('touchmove',move);shell.removeEventListener('touchend',end);shell.removeEventListener('touchcancel',end);if(frame!==undefined)cancelAnimationFrame(frame)};
  },[layoutTier,currentStep,projectHydrating,product,redesignSection]);

  const prevPhoneEditorCollapsed = useRef(phoneEditorCollapsed);
  useEffect(() => {
    if (layoutTier === 'phone' && phoneEditorCollapsed && !prevPhoneEditorCollapsed.current) {
      setPreviewZoom((z) => Math.min(PREVIEW_ZOOM_MAX_PHONE, Math.max(z, 96)));
    }
    prevPhoneEditorCollapsed.current = phoneEditorCollapsed;
  }, [layoutTier, phoneEditorCollapsed]);

  const [networkOnline, setNetworkOnline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine,
  );
  const [saveError, setSaveError] = useState<'offline' | 'failed' | null>(null);

  useEffect(() => {
    const on = () => {
      setNetworkOnline(true);
      setSaveError((e) => (e === 'offline' ? null : e));
    };
    const off = () => setNetworkOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const handleSave = useCallback(
    async (showToast = true): Promise<boolean> => {
      // Like Artwork: nothing changed, nothing to save (a new garment is not stored until it is edited).
      if (!hasUnsavedChanges()) {
        if (showToast) toast('No changes to save');
        return true;
      }
      const savedSnapshot = state;
      const savedName = projectName;
      const localDraft = !usingSupabase || Boolean(dbProjectIdRef.current?.startsWith('local-'));
      if (!navigator.onLine && !localDraft) {
        setSaveError('offline');
        if (showToast) toast.error('Offline — draft not synced. Reconnect and try again.');
        return false;
      }
      if (!localDraft && !isAuthenticated) {
        setSaveError('failed');
        if (showToast) toast.error('Sign in to save your draft to the cloud');
        return false;
      }

      setSaveError(null);
      setSaving(true);

      const persist = async () => {
        if (localDraft) {
          const id = dbProjectIdRef.current?.startsWith('local-') ? dbProjectIdRef.current : `local-${crypto.randomUUID()}`;
          await saveLocalProject({ id, name: projectName, product_id: productId || state.productId || '', current_step: currentStep, state });
          if (id !== dbProjectIdRef.current) {
            dbProjectIdRef.current = id;
            setDbProjectId(id);
            projectHydratedRef.current = id;
            const next = new URLSearchParams(searchParams);
            next.set('projectId', id);
            if (placeDone.current) next.delete('place'); // artwork already placed: a reload must not add it again
            setSearchParams(next, { replace: true });
          }
          return;
        }

        const progressPct = Math.round(
          Math.min(100, Math.max(0, (currentStep / builderSteps.length) * 100)),
        );
        const flowType: ProjectFlowType = 'techpack';
        // Prefer ref so overlapping autosaves reuse the id from an in-flight create.
        const row = await upsertProject({
          id: dbProjectIdRef.current ?? undefined,
          productId: productId || state.productId || '',
          name: projectName,
          garmentType: state.garmentType,
          flowType,
          progress: progressPct,
          currentStep,
          state: { ...state } as unknown as Record<string, unknown>,
        });
        setCoverJob({ id: row.id, updated_at: row.updated_at, garment_type: row.garment_type, flow_type: row.flow_type, product_id: row.product_id, state: row.state });

        if (row.id !== dbProjectIdRef.current) {
          dbProjectIdRef.current = row.id;
          setDbProjectId(row.id);
          projectHydratedRef.current = row.id;
          const next = new URLSearchParams(searchParams);
          next.set('projectId', row.id);
          if (placeDone.current) next.delete('place');
          setSearchParams(next, { replace: true });
        }
      };

      const run=saveQueueRef.current.enqueue(persist,!showToast);

      try {
        const written=await run;
        if(!written)return true;
        markSaved(savedSnapshot, savedName);
        dropUnsaved(dbProjectIdRef.current);
        dropUnsaved(newCopyKey);
        setSaveError(null);
        captureVersion({ manual: false });
        if (showToast) toast.success('Draft saved');
        void import('../lib/builderTracking').then(t => t.trackBuilderEvent('design_saved'));
        return true;
      } catch (err) {
        setSaveError('failed');
        // The design must survive a reload even though the account couldn't take it.
        void keepOnDevice(unsavedKey(dbProjectIdRef.current ?? newCopyKey), { state: stateRef.current, name: projectNameRef.current, at: Date.now() });
        const message = friendlyError(err, 'That didn’t save. Check your connection and try again.');
        if (showToast) toast.error(message);
        return false;
      } finally {
        setSaving(saveQueueRef.current.pending>0);
      }
    },
    [
      captureVersion,
      currentStep,
      hasUnsavedChanges,
      markSaved,
      isAuthenticated,
      productId,
      projectName,
      searchParams,
      setSearchParams,
      state,
      usingSupabase,
    ],
  );

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  /** Garment-construction steps; each maps to part categories in the SVG pack. */
  const GARMENT_PART_STEPS = { first: 3, last: 8 };

  const shouldSkipStep = (stepId: number) => {
    if (stepId === 14 && (state.importedGarment || !['tshirt', 'tshirtTest'].includes(resolveProductSvgType(state.garmentType, state.svgPack) ?? ''))) return true;
    if (state.importedGarment) return false;
    if (stepId === 6 && state.garmentType === 'tshirt') return false;
    if (stepId === 7 && resolveProductSvgType(state.garmentType, state.svgPack) === 'tshirt') return false;
    if (builderSteps.find((item) => item.id === stepId)?.skipForGarmentTypes?.includes(state.garmentType)) {
      return true;
    }
    if (stepId < GARMENT_PART_STEPS.first || stepId > GARMENT_PART_STEPS.last) return false;

    const pack = resolveProductSvgType(state.garmentType, state.svgPack);
    if (!pack || !getGarmentSvgConfig(pack).restrictStepsToPack) return false;
    return getGarmentCategoriesForStep(pack, stepId).length === 0;
  };

  const progress =
      (() => {
          const visible = builderSteps.filter(item => !shouldSkipStep(item.id));
          const index = visible.findIndex(item => item.id === currentStep);
          return ((Math.max(0, index) + 1) / visible.length) * 100;
        })();
  const primaryColor = state.colors[0]?.hex || (state.garmentType === 'hoodie' ? '#34363B' : '#5C7FB6');
  // Artwork engine scene: the garment colour new artwork is drawn on (readable default ink).
  // Asset Studio has its own canvas, so the garment colour must not reach it.
  const assetCanvas = studioAssetWorkspace.project ? studioAssetWorkspace.project.background ?? '#ffffff' : null;
  useEffect(() => { setArtworkScene({ surfaceColour: assetCanvas ?? primaryColor }); }, [assetCanvas, primaryColor]);
  const garmentSvgType = resolveProductSvgType((state.importedGarment?.manifest.garmentType ?? state.garmentType) as GarmentType, state.importedGarment ? undefined : state.svgPack) ?? (state.importedGarment ? 'tshirt' : null);
  // Finishes do not alter the split geometry. Avoid polygon recomputation for colour/style edits.
  const panellingGeometryKey=JSON.stringify((state.panellingSeams??[]).map(({id,anchors,fit,view,parentSurfaceId,mirrorGroupId,mirrorLinked})=>({id,anchors,fit,view,parentSurfaceId,mirrorGroupId,mirrorLinked})));
  const topologySeams=useMemo(()=>state.panellingSeams??[],[panellingGeometryKey]);
  useEffect(() => {
    if (garmentSvgType !== 'tshirt' && garmentSvgType !== 'hoodie' && garmentSvgType !== 'trousers' && !state.importedGarment) return;
    let active = true;
    void Promise.all([
      import('../features/panelling/panellingTopology'),
      import('../features/panelling/panellingMirroring'),
    ]).then(([topology, mirroring]) => {
      if (!active) return;
      const nextRegions=(['front','back'] as const).flatMap(view=>{
        const seams=mirroring.linkedMirrorSeams(topologySeams.filter(seam=>inPanellingScope(seam,panellingFit,view,panellingLegacyFit)),1024,panellingMirror);
        return topology.recomputeGarmentPanellingTopology((state.panellingBoundaries??[]).filter(boundary=>inPanellingScope(boundary,panellingFit,view,panellingLegacyFit)),seams).panels.map(panel=>({...panel,view,fit:panellingFit,id:scopedPanelId(panellingFit,view,panel.id),legacyId:panel.legacyId?scopedPanelId(panellingFit,view,panel.legacyId):undefined}));
      });
      const old=previousPanelTopology.current;
      const assignmentKey=JSON.stringify(topologySeams.map(({id,fit,view,parentSurfaceId,mirrorLinked})=>({id,fit,view,parentSurfaceId,mirrorLinked})));
      previousPanelTopology.current={key:assignmentKey,panels:nextRegions};
      setPanellingRegions(nextRegions);
      // Not an undo step of its own: one undo takes back the seam and what its panels inherited.
      (aiBatchRef.current?setState:_setStateRaw)(previous=>adoptPanellingAssignments(retainRefreshedPanelAssignments(previous,old.panels,nextRegions,old.key!==assignmentKey),nextRegions,panellingLegacyFit));
    }).catch(error => {
      if (!active) return;
      console.error('Could not compute Builder panelling topology.', error);
      toast.error('Could not update panelling. Existing seams were preserved.');
    });
    return () => { active = false; };
  }, [garmentSvgType,state.importedGarment,state.panellingBoundaries,topologySeams,panellingMirror,panellingFit,panellingLegacyFit]);
  const isGarmentSvgFlow = Boolean(state.importedGarment) || garmentSvgType != null && supportsGarmentSvgPreview(state.garmentType);
  const activeFit = garmentSvgType
    ? resolveGarmentPackFit(garmentSvgType, state.fit) ?? state.fit
    : state.fit;
  const garmentSelection = useMemo(
    () =>
      garmentSvgType
        ? applyGarmentFitAndLinks(
            garmentSvgType,
            {
              ...getDefaultGarmentSelection(garmentSvgType, activeFit),
              ...state.tshirtAssetSelection,
              // An uploaded sleeve replaces the built-in one it was fitted over, so that sleeve is the one under it.
              ...Object.assign({}, ...Object.values(state.customAssetInstances ?? {})
                .filter(instance => instance.view === garmentView && state.customAssets?.find(asset => asset.id === instance.definitionId)?.category === 'sleeve')
                .map(instance => state.customAssetBases?.[instance.definitionId]
                  ?? (garmentSvgType === 'hoodie' ? { hoodieSleeve: getDefaultGarmentSelection('hoodie', activeFit).hoodieSleeve } : {}))),
            },
            activeFit,
          )
        : {},
    [garmentSvgType, state.tshirtAssetSelection, state.customAssetInstances, state.customAssets, state.customAssetBases, garmentView, activeFit],
  );
  const tshirtSleeveless = garmentSvgType === 'tshirt' && isTshirtSleeveless(garmentSelection['Sleeve length']);
  const hoodieSleeveless = garmentSvgType === 'hoodie' && garmentSelection.hoodieSleeve === 'sleeveless';
  const baselineHoodie = garmentSvgType === 'hoodie' && !state.importedGarment &&
    garmentSelection.base === REGULAR_HOODIE_PRESET;
  const baselineTank=garmentSelection.base===TANK_PRESET&&!state.importedGarment;
  const baselineSweatpants=garmentSvgType==='trousers'&&!state.importedGarment&&garmentSelection.base===SWEATPANTS_PRESET;
  // Panels inside uploaded parts can be taken off (merging into the panel beside them) and put back.
  const customAssetGarment=baselineTank?'tanktop':garmentSvgType??'tshirt',customAssetFit=baselineHoodie?garmentSelection.hoodieFit??activeFit:activeFit;
  const removedPanels=removedUploadedPanels(state,customAssetGarment,customAssetFit,garmentView);
  // A selected piece of an imported garment (a placket, a pocket, a panel) is deleted with Backspace, like details and trims.
  useEffect(()=>{
    const garment=state.importedGarment,id=tshirtLayerSelectedId;
    const region=garment&&id?constructionRegionsForView(garment,garmentView)?.regions.find(item=>item.id===id):undefined;
    if(!garment||!region||!canRemoveImportedRegion(region))return;
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||(event.key!=='Backspace'&&event.key!=='Delete'))return;
      if(event.target instanceof Element&&event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="menu"]'))return;
      event.preventDefault();
      setState(previous=>previous.importedGarment?{...previous,importedGarment:{...previous.importedGarment,removedRegions:[...new Set([...(previous.importedGarment.removedRegions??[]),region.id])]}}:previous);
      setTshirtLayerSelectedId(null);
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[state.importedGarment,tshirtLayerSelectedId,garmentView]);
  const removeUploadedPanel=(id:string)=>{const key=uploadedPanelKey(state,customAssetGarment,customAssetFit,garmentView,id);if(!key)return false;setState(previous=>({...previous,removedUploadPanels:[...new Set([...(previous.removedUploadPanels??[]),key])]}));if(tshirtLayerSelectedId===id)setTshirtLayerSelectedId(null);return true};
  const nativeTee = garmentSvgType === 'tshirt' && !baselineTank && !state.importedGarment;
  const madeProduct = productProfile(state.importedGarment);
  const productWord = (state.importedGarment?.manifest.garmentType ?? '').replace(/[-_]/g, ' ').toLowerCase();
  type MeasuredDraft = Pick<BuilderState, 'fit' | 'tshirtAssetSelection' | 'customMeasurements' | 'importedGarment'>;
  const measurementPresetsFor = (draft: MeasuredDraft) => ({ ...garmentPresetsFor(draft), ...customMeasurementPresets(draft.customMeasurements) });
  const garmentPresetsFor = (draft: MeasuredDraft): Record<string, Record<string, string>> =>
    // An uploaded or AI-made product is measured as what it is, never from the T-shirt table.
    draft.importedGarment && productProfile(draft.importedGarment) ? productMeasurementPresets(draft.importedGarment, draft.fit || activeFit || 'regular') :
    baselineTank ? tankMeasurementPresets(draft.tshirtAssetSelection??{},draft.fit) :
    baselineSweatpants ? sweatpantsMeasurementPresets(draft.tshirtAssetSelection??{},draft.fit) :
    baselineHoodie ? hoodieMeasurementPresets({ ...getDefaultGarmentSelection('hoodie', draft.fit), ...draft.tshirtAssetSelection }) :
    nativeTee ? tshirtMeasurementPresets({ ...getDefaultGarmentSelection('tshirt', draft.fit || activeFit), ...draft.tshirtAssetSelection }, draft.fit || activeFit || 'regular') :
      fitMeasurements[draft.fit || activeFit || 'regular'] ?? fitMeasurements.regular;
  /** Body length now and as the fit cuts it, with a crop saved before lengths were numbers taken into account. */
  const bodyLengthNow = () => {
    const presets = measurementPresetsFor(state), size = baseSize(state.measurementGrading), fit = Number(presets.halfLength?.[size]) || 0;
    return { fit, now: Math.round(fit * measuredShape(state, presets).length * (1 - (state.torsoCrop ?? 0) / 100) * 2) / 2 };
  };
  const withBodyLength = (prev: BuilderState, shorterPercent: number): BuilderState => {
    const presets = measurementPresetsFor(prev), size = baseSize(prev.measurementGrading);
    return editMeasurement({ ...prev, torsoCrop: 0 }, presets, 'halfLength', size, String(Math.round(Number(presets.halfLength?.[size]) * (1 - shorterPercent / 100) * 2) / 2));
  };
  const withBodyWidth = (prev: BuilderState, widerPercent: number): BuilderState => {
    const presets = measurementPresetsFor(prev), size = baseSize(prev.measurementGrading);
    return ['chestWidth', 'bottomWidth'].reduce((next, id) => editMeasurement(next, presets, id, size, String(Math.round(Number(presets[id]?.[size]) * (1 + widerPercent / 100) * 2) / 2)), { ...prev, visualWidthPercent: 0 });
  };
  const addOwnMeasurement = () => {
    const y = .45 + ((state.customMeasurements?.length ?? 0) % 6) * .07, presets = measurementPresetsFor(state), size = baseSize(state.measurementGrading);
    const across = Number(state.measurements.chestWidth?.[size] ?? presets.chestWidth?.[size] ?? state.measurements.hip?.[size] ?? presets.hip?.[size] ?? (madeProduct && (state.measurements[madeProduct.widthId]?.[size] ?? presets[madeProduct.widthId]?.[size]))) || 50;
    const added = addCustomMeasurement(state, { name: 'New measurement', view: showFront ? 'front' : 'back', line: { x1: .2, y1: y, x2: .8, y2: y }, cm: String(Math.round(across * .6 * 2) / 2) });
    setState(prev => addCustomMeasurement(prev, added.state.customMeasurements!.at(-1)!).state);
    setShowMeasurementGuides(true);setHighlightedMeasurementId(added.id);
  };
  const catalogueDetailAssetKey = (state.garmentDetails ?? [])
    .map(detail => detail.catalogueAsset?.id)
    .filter((id): id is string => !!id)
    .join('|');
  const [, setGarmentAssetsRevision] = useState(0);
  useEffect(() => {
    if (!garmentSvgType || state.importedGarment) return;
    let active = true;
    const initialCatalogRevision = getGarmentAssetRevision();
    const initialSleeveRevision = getTshirtSleeveAssetRevision();
    const catalogueDetailIds = catalogueDetailAssetKey ? catalogueDetailAssetKey.split('|') : [];
    const selectedSleeveName = getGarmentAsset(garmentSelection['Sleeve length'] ?? '')?.displayName ?? '';
    const sleeveVariant = tshirtSleeveVariant(selectedSleeveName);
    void Promise.all([
      // Hoodies also fetch the crewneck collars: the style picker shows them before one is chosen.
      preloadGarmentSvgAssets([...Object.values(garmentSelection), ...(garmentSvgType === 'hoodie' ? ['crewneck'] : []), ...catalogueDetailIds]),
      garmentSvgType === 'tshirt' && !baselineTank ? preloadTshirtSleeveAssets(activeFit, sleeveVariant) : Promise.resolve(),
    ]).then(() => {
      const sleeveAssetsChanged = getTshirtSleeveAssetRevision() !== initialSleeveRevision;
      if (active && (getGarmentAssetRevision() !== initialCatalogRevision || sleeveAssetsChanged)) {
        if (sleeveAssetsChanged) notifyGarmentSvgAssetsLoaded();
        setGarmentAssetsRevision(getGarmentAssetRevision());
      }
    }).catch(error => {
      if (!active) return;
      console.error('Could not load selected garment SVG assets.', error);
      toast.error('Could not load one or more garment parts. Please try again.');
    });
    return () => { active = false; };
  }, [garmentSvgType, state.importedGarment, garmentSelection, activeFit, catalogueDetailAssetKey]);
  const selectedTshirtNeck = getGarmentAsset(garmentSelection.Neck ?? '')?.displayName;
  const selectedTshirtSleeve = tshirtSleeveVariant(getGarmentAsset(garmentSelection['Sleeve length'] ?? '')?.displayName ?? '');
  useEffect(() => {
    if (baselineTank || garmentSvgType !== 'tshirt' || state.importedGarment || !selectedTshirtNeck) return;
    if(!allowSpeculativeArtworkLoads())return;
    // Ribs are drawn onto the smooth band, so that is the drawing to have ready.
    const finish = state.neckFinish === 'raw' && !/polo/i.test(selectedTshirtNeck) ? 'raw' : /polo/i.test(selectedTshirtNeck) && (state.neckFinish ?? 'ribbed') === 'ribbed' ? 'ribbed' : 'clean';
    const timer = window.setTimeout(() => {
      void Promise.allSettled(['slim', 'regular', 'boxy', 'oversized'].flatMap(fit => [
        preloadGarmentSvgAssets(Object.values(getDefaultGarmentSelection('tshirt', fit))),
        preloadTshirtSleeveAssets(fit, selectedTshirtSleeve),
        ...(['front', 'back'] as const).map(view => preloadTshirtNeckPack(fit, selectedTshirtNeck, view, finish)),
      ]));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [garmentSvgType, state.importedGarment, selectedTshirtNeck, selectedTshirtSleeve, state.neckFinish]);
  useEffect(() => {
    if (baselineTank || garmentSvgType !== 'tshirt' || state.importedGarment || !activeFit) return;
    if(!allowSpeculativeArtworkLoads())return;
    const warm = async () => {
      const necks = getGarmentAssetsForFit('tshirt', 'Neck', activeFit);
      const sleeves = getGarmentAssetsForFit('tshirt', 'Sleeve length', activeFit);
      const finish = state.neckFinish ?? 'ribbed';
      await Promise.allSettled([
        preloadGarmentSvgAssets([...necks, ...sleeves].map(asset => asset.id)),
        ...(['cap', 'longer-short', 'long', 'layered-long'] as const).map(variant => preloadTshirtSleeveAssets(activeFit, variant)),
        ...necks.flatMap(neck => {
          const polo = /polo/i.test(neck.displayName), neckFinish = finish === 'raw' && !polo ? 'raw' : finish === 'ribbed' && polo ? 'ribbed' : 'clean';
          return (['front', 'back'] as const).map(view =>
            preloadTshirtNeckPack(activeFit, neck.displayName, view, neckFinish));
        }),
      ]);
    };
    const timer = window.setTimeout(() => { if(allowSpeculativeArtworkLoads())void warm(); }, 2800);
    return () => window.clearTimeout(timer);
  }, [garmentSvgType, state.importedGarment, activeFit, state.neckFinish]);
  const garmentAssetRevision = getGarmentAssetRevision();
  const [registrationLayers, setRegistrationLayers] = useState<ReturnType<typeof resolveGarmentLayers>>([]);
  const registrationView=useRef({view:garmentView,fit:panellingFit});registrationView.current={view:garmentView,fit:panellingFit};
  const registerGarmentLayers=useCallback((layers:ReturnType<typeof resolveGarmentLayers>)=>{
    setRegistrationLayers(layers);
    if(!layers.some(l=>l.id==='base'))return;
    const {view,fit}=registrationView.current,{frames,rings,roles}=nativePartFrames(layers);if(!frames.base)return;
    const update=(prev:BuilderState)=>{
      const key=garmentLayoutKey(prev),old=prev.garmentLayoutFrames?.[view],snapshot={key,fit,frames:{...old?.frames,...frames}};
      if(old?.key===key)return old.fit===fit?prev:{...prev,garmentLayoutFrames:{...prev.garmentLayoutFrames,[view]:{...old,fit}}};
      if(!old)return {...prev,garmentLayoutFrames:{...prev.garmentLayoutFrames,[view]:snapshot}};
      const sourceFit=(prev.panellingSeams??[]).some(s=>(s.view??'front')===view&&s.fit===old.fit)?old.fit:prev.panellingSourceFit??old.fit;
      return {...prev,garmentLayoutFrames:{...prev.garmentLayoutFrames,[view]:snapshot},
        panellingSeams:reflowPanelSeams(prev.panellingSeams??[],view,sourceFit,fit,old.frames,frames,rings),
        panellingBoundaries:reflowPanelBoundaries(prev.panellingBoundaries??[],view,sourceFit,fit,old.frames,frames,rings,roles),
        garmentDetails:reflowDetails(prev.garmentDetails??[],view,old.frames,frames),
        partColors:remapFitAssignments(prev.partColors,view,sourceFit,fit),panellingPanelColours:remapFitAssignments(prev.panellingPanelColours,view,sourceFit,fit),panellingOpenings:remapFitAssignments(prev.panellingOpenings,view,sourceFit,fit),panellingNames:remapFitAssignments(prev.panellingNames,view,sourceFit,fit),
        fabricAssignments:prev.fabricAssignments?{...prev.fabricAssignments,assignments:remapFitAssignments(prev.fabricAssignments.assignments,view,sourceFit,fit)!}:prev.fabricAssignments};
    };
    if(aiBatchRef.current)setState(update);else _setStateRaw(update);
  },[setState]);
  const registerArtworkFrames=(view:'front'|'back',key:string,frames:Record<string,PartFrame>,contains:(id:string,x:number,y:number)=>boolean)=>{
    const update=(prev:BuilderState)=>{
      if(garmentLayoutKey(prev)!==key)return prev;
      const old=prev.artworkLayoutFrames?.[view];if(old?.key===key)return prev;
      const snapshot={key,fit:prev.fit,frames:{...old?.frames,...frames}};
      const studioArtwork=old?reflowArtwork(resolveBaseStudioArtwork(prev),view,old.frames,frames,contains):prev.studioArtwork;
      return {...prev,studioArtwork,artworkLayoutFrames:{...prev.artworkLayoutFrames,[view]:snapshot}};
    };
    if(aiBatchRef.current)setState(update);else _setStateRaw(update);
  };
  {
    const now=[garmentView,state.importedGarment,state.fit,state.measurements,state.tshirtLayerTransforms,state.customAssetInstances,state.removedUploadPanels,state.torsoCrop,state.visualWidthPercent,state.measurementGrading?.compare?.enabled],zips=new Map((state.garmentDetails??[]).filter(detail=>detail.type==='zip').map(detail=>[detail.id,detail.zipSliderPosition+'/'+detail.zipBottomOpening])),last=framedBy.current;
    if(now.some((value,i)=>value!==last.garment[i]))last.byZip=false;else if([...zips].some(([id,at])=>last.zips.has(id)&&last.zips.get(id)!==at))last.byZip=true;
    last.garment=now;last.zips=zips;
  }
  const comparingFrame=state.measurementGrading?.compare?.enabled;
  useEffect(()=>{
    if(!dbProjectId||!frameKnown||comparingFrame||garmentView!=='front'||redesignDrawingBounds.right-redesignDrawingBounds.left===1000)return;
    const timer=window.setTimeout(()=>saveFrame(dbProjectId,redesignDrawingBounds),800);return()=>window.clearTimeout(timer);
  },[dbProjectId,frameKnown,comparingFrame,garmentView,redesignDrawingBounds]);
  // Not an edit of the design: it only records which side of the garment a print was placed on.
  const registerArtworkFaces=(faces:Record<string,'inside'|'outside'>)=>_setStateRaw(prev=>prev.studioArtwork?.some(element=>faces[element.id]&&element.garmentFace!==faces[element.id])?{...prev,studioArtwork:prev.studioArtwork.map(element=>faces[element.id]?{...element,garmentFace:faces[element.id]}:element)}:prev);
  const stitchingLayers = useMemo(() => garmentSvgType === 'tshirt' || garmentSvgType === 'hoodie' || baselineSweatpants ? resolveGarmentLayers({
    customAssetState: state,
    garmentType: garmentSvgType, view: garmentView, selection: garmentSelection, fit: activeFit,
    tshirtHemStyles: state.tshirtHemStyles, neckFinish: state.neckFinish, stitchingColor: state.stitchingColor,
    partColors: state.partColors, customCollar: state.customCollar, customCollars: state.customCollars,
  }) : [], [garmentSvgType, garmentView, garmentSelection, activeFit, state.tshirtHemStyles, state.neckFinish, state.stitchingColor,
    state.partColors, state.customCollar,     state.customCollars, state.customAssets, state.customAssetInstances, garmentAssetRevision]);
  const hemLayers = useMemo(() => garmentSvgType ? resolveGarmentLayers({
    customAssetState: state,
    garmentType: garmentSvgType, view: garmentView, selection: garmentSelection, fit: activeFit,
    tshirtHemStyles: state.tshirtHemStyles, partColors: state.partColors,
    cuffTrimColor: state.cuffTrimColor, sleeveTrimColor: state.sleeveTrimColor,
  }) : [], [garmentSvgType, garmentView, garmentSelection, activeFit, state.tshirtHemStyles,
    state.partColors, state.cuffTrimColor, state.sleeveTrimColor, state.customAssets, state.customAssetInstances, garmentAssetRevision]);
  const fabricParts = useMemo(() => {
    return withPanellingFabricParts(garmentSvgType ? fabricPartsFromLayers(
      (['front', 'back'] as const).flatMap(view => {
        const layers = resolveGarmentLayers({
          customAssetState: state, garmentType: garmentSvgType, view, selection: garmentSelection, fit: activeFit,
          tshirtHemStyles: state.tshirtHemStyles, neckFinish: state.neckFinish,
          customCollar: state.customCollar, customCollars: state.customCollars, partColors: state.partColors,
        });
        return garmentSvgType === 'tshirt' ? applyGarmentPanels(layers, state.garmentPanels ?? [], view) : layers;
      }), garmentSvgType,
    ) : schematicFabricParts(state),panellingFitRegions);
  }, [garmentSvgType, garmentSelection, activeFit, state.importedGarment, state.tshirtHemStyles,
    state.neckFinish, state.customCollar, state.customCollars, state.customAssets, state.customAssetInstances, state.removedUploadPanels, state.partColors,
    state.shoulderConstruction, state.garmentPanels, state.garmentType, state.neckType, state.sleeveType, state.sleeveLength, state.cuffType, state.hemType, state.pocketType,
    garmentAssetRevision,panellingFitRegions]);
  /** How many centimetres one drawing unit is, from the garment's own chest or hip width. */
  const panellingCmPerUnit=(()=>{
    const loops=panellingBoundaries.filter(loop=>loop.role==='outer'),body=loops.filter(loop=>loop.surfaceId==='base'),xs=(body.length?body:loops).flatMap(loop=>loop.points.map(point=>point.x));
    const width=xs.length?Math.max(...xs)-Math.min(...xs):0,cm=productWidthCm(state)??(Number(garmentSvgType==='trousers'?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m??measurementPresetsFor(state).chestWidth?.m)||50);
    return width?cm/width:undefined;
  })();
  const panellingPartNames=useMemo(()=>Object.fromEntries(fabricParts.map(part=>[part.id,part.label])),[fabricParts]);
  const renderPartColors = useMemo(()=>{
    const result = resolveGarmentColours(fabricParts, primaryColor, {
    ...(state.neckTrimColor ? { neck: state.neckTrimColor } : {}),
    ...(state.sleeveTrimColor ? { sleeve: state.sleeveTrimColor, sleeves: state.sleeveTrimColor, sleeveLeft: state.sleeveTrimColor, sleeveRight: state.sleeveTrimColor } : {}),
    ...(state.cuffTrimColor ? { sleeveHem: state.cuffTrimColor, sleeveHemLeft: state.cuffTrimColor, sleeveHemRight: state.cuffTrimColor } : {}),
    ...(state.pocketTrimColor ? { pocket: state.pocketTrimColor } : {}),
    ...panelColourOverrides(state.garmentPanels ?? []),
    ...panellingEffectiveColours,
    ...state.partColors,
  }, state.colourDefaults);
  for (const part of fabricParts) {
    const material = resolvePartMaterial(state.fabricAssignments, part, fabricParts);
    if (material.surface === 'reverse' && !part.hoodieColour) result[part.id] = resolveInteriorColour(state.fabricAssignments?.interior,
      result[part.exteriorPartId ?? part.parentId ?? 'base'] ?? primaryColor, state.fabricAssignments?.interior?.colourWasEdited===true&&state.fabricAssignments.interior.matchExteriorColour===false?state.partColors?.[part.id]:undefined, material.surface);
  }
  if (!baselineTank) Object.assign(result, applyHemRegionColours(result, state.tshirtHemStyles));
  // An uploaded garment's back follows its front unless the customer unlinks it ("Match front" in the view bar).
  const imported=state.importedGarment;
  if (imported) {
    // While an upload is being checked its contrast parts already show; opening it saves them as the parts' colours.
    const own={...(imported.accepted?{}:contrastPartColours(imported,primaryColor)),...state.partColors}, linked=state.backMatchesFront!==false;
    if(!imported.accepted)Object.assign(result,own);
    for (const part of imported.parts) {
      if (part.view!=='back'||!linked&&own[part.id]) continue;
      const partner=importedFrontPartner(imported,part.id), colour=partner&&own[partner];
      if (colour) result[part.id]=colour;
    }
  }
    return result;
  },[baselineTank,fabricParts,panellingPanelColours,panellingFit,panellingLegacyFit,primaryColor,state.neckTrimColor,state.sleeveTrimColor,state.cuffTrimColor,state.pocketTrimColor,state.garmentPanels,state.partColors,state.colourDefaults,state.fabricAssignments,state.tshirtHemStyles,state.importedGarment,state.backMatchesFront]);
  const materialGroupFor = (id: string) => fabricTargets(fabricParts).find(target => target.group && target.partIds.includes(id) && target.partIds.length > 1);
  const applyMaterialDrop = (partId: string, material: MaterialDrop, both: boolean) => {
    const group = materialGroupFor(partId);
    const ids = both && group ? group.partIds : [partId];
    setState(previous => {
      if (material.kind === 'fabric') {
        if (!FABRIC_LIBRARY.some(fabric => fabric.id === material.fabricId)) return previous;
        const assignments = group ? setFabricGroupLinked(previous.fabricAssignments, fabricParts, group.group!, both) : previous.fabricAssignments;
        return { ...previous, fabricAssignments: assignFabric(assignments, fabricParts, partId, material.fabricId) };
      }
      const unlinked = new Set(previous.colourDefaults?.unlinkedGroups ?? []);
      if (group?.group) { if (both) unlinked.delete(group.group); else unlinked.add(group.group); }
      const roles=fabricParts.filter(p=>ids.includes(p.id)).map(p=>p.role);
      const hemEditing = previous.tshirtHemStyles?.editing;
      const hemRegions = hemEditing?.regions;
      const recolouredHems = ids.filter(id => hemRegions?.[id]?.color !== undefined);
      const hems = recolouredHems.length && hemEditing && hemRegions ? {
        ...previous.tshirtHemStyles,
        editing: {
          ...hemEditing,
          regions: {
            ...hemRegions,
            ...Object.fromEntries(recolouredHems.map(id => [id, { ...hemRegions[id], color: undefined }])),
          },
        },
      } : previous.tshirtHemStyles;
      const materialSpecs={...previous.materialSpecs};const reference=suggestedColourReference(material.colour);for(const id of ids)materialSpecs['colour:'+id]=reference;if(group?.group&&both)materialSpecs['colour:group:'+group.group]=reference;
      const paintedInterior=fabricParts.some(p=>ids.includes(p.id)&&p.interior&&!p.hoodieColour);const fabricAssignments=paintedInterior?{...initializeFabricDefaults(previous.garmentType,previous.fabricAssignments),interior:{matchExteriorFabric:true,...previous.fabricAssignments?.interior,matchExteriorColour:false,colourWasEdited:true,colour:material.colour}}:previous.fabricAssignments;
      return { ...previous,fabricAssignments,materialSpecs,tshirtHemStyles:hems,...(roles.includes('neck')?{neckTrimColor:undefined}:{}),...(roles.includes('sleeve')?{sleeveTrimColor:undefined}:{}),...(roles.includes('cuff')?{cuffTrimColor:undefined}:{}),...(roles.includes('pocket')?{pocketTrimColor:undefined}:{}), partColors: setPartColours(previous.partColors, ids, material.colour),
        colourDefaults: { ...previous.colourDefaults, unlinkedGroups: [...unlinked] } };
    });
    setPendingMaterialDrop(null);
  };
  useEffect(()=>{const drop=(event:Event)=>{const {partId,material}=(event as CustomEvent).detail??{};if(!fabricParts.some(p=>p.id===partId)||!material||!['fabric','colour'].includes(material.kind))return;const unlinked=material.kind==='fabric'?state.fabricAssignments?.unlinkedGroups:state.colourDefaults?.unlinkedGroups;const group=materialGroupFor(partId);applyMaterialDrop(partId,material,Boolean(group?.group&&!unlinked?.includes(group.group)));setTshirtLayerSelectedId(partId as GarmentLayerId)};window.addEventListener('ceriga-material-pointer-drop',drop);return()=>window.removeEventListener('ceriga-material-pointer-drop',drop)},[fabricParts,state.fabricAssignments,state.colourDefaults]);
  const fabricSummary = fabricParts.flatMap(part => {
    const fabric = resolvePartFabric(state.fabricAssignments, part, fabricParts);
    return fabric ? [`${part.label}: ${fabric.name}`] : [];
  }).join('; ') || state.fabricType?.replaceAll('-', ' ');
  const hemRegions:import('../data/tshirtHemStyles').HemRegion[] = baselineHoodie
    ? ['bodyHem', ...(!hoodieSleeveless ? ['sleeveHemLeft', 'sleeveHemRight'] : [])].map(id => ({
      id, name: id === 'bodyHem' ? 'Bottom hem' : id === 'sleeveHemLeft' ? 'Left sleeve cuff' : 'Right sleeve cuff',
      category: id, adjustable: true,
    }))
    : availableHemRegions(hemLayers, garmentSvgType ?? '');
  const realViewSides=useMemo(()=>{const garment=state.importedGarment;return (['front','back'] as const).filter(side=>!garment||garment.parts.some(part=>part.view===side))},[state.importedGarment]);
  /** The tech pack's Real view: for each side, the photo of the design exactly as it is now. A photo that matches the
   *  current design is reused; any other side gets a new AI photo (as Real view makes it), saved to the project. */
  const latestRealViewPhotos=async(views:('front'|'back')[],onMaking?:()=>void)=>{
    type Photos=import('../lib/techPack/assets').RealViewPhotos;
    const host=assistantHost.current;
    if(!host)return {photos:{} as Photos,problem:'The design is still loading. Try again in a moment.'};
    const [rv,{snapshotDesignWithArtwork},{renderRealGarment}]=await Promise.all([import('../lib/realView'),import('../components/assistant/designSnapshot'),import('../components/assistant/transport')]);
    const before={section:redesignSection,front:showFront};
    const photos:Photos={};
    const jobs:Promise<void>[]=[];
    let problem='';
    try{
      setRedesignSection('Materials & Colour');setMaterialBrush(null);
      for(const view of views){
        setShowFront(view==='front');
        await new Promise(resolve=>setTimeout(resolve,900));
        // The fingerprint of this side as it is now, worked out with the side on screen, as Real view does.
        const key=await rv.realViewKey(host,view,rv.buildRealViewBrief(host,view));
        const exact=rv.mayShowRealView(realViewProject,key)?await rv.findRealView(key):null;
        if(exact){if(!rv.projectHasRealView(realViewProject,key))rv.claimRealView(realViewProject,view,key);photos[view]={url:exact,current:true};continue}
        onMaking?.();
        // Sharp mockup plus a close-up of each print, as the Builder's Real view sends.
        const {reference,crops}=await snapshotDesignWithArtwork(rv.realViewPrints(host,view).map(p=>p.id),{backgroundColor:'#FFFFFF'});
        const boxes=Object.fromEntries(crops.map(c=>[c.id,c.box]));
        const brief=rv.buildRealViewBrief(host,view,boxes);
        const labels=new Map(rv.realViewPrints(host,view,boxes).map(p=>[p.id,p.label]));
        const prints=crops.map(c=>({image:c.image,label:labels.get(c.id)??'artwork'}));
        // The AI work for both sides runs at the same time; only the snapshots need the canvas.
        jobs.push(renderRealGarment({reference,brief,view,prints},new AbortController().signal)
          .then(async({image})=>{await rv.keepRealView(realViewProject,view,key,image);photos[view]={url:image,current:true}})
          .catch(error=>{problem||=error instanceof Error&&error.message?error.message:'The Real view photo could not be made.'}));
      }
    }finally{setRedesignSection(before.section);setShowFront(before.front)}
    await Promise.all(jobs);
    return {photos,problem};
  };
  /** The tech pack's measurement guide: the canvas briefly shows Fit & Measurements (behind the export window), front then back. */
  /** The tech pack's close-ups: each part and artwork cut from the canvas (front, then back), behind the export window. */
  const captureDesignShots=async(targets:(import('../lib/techPack/assets').ShotTarget&{view:'front'|'back'})[])=>{
    const {captureShots}=await import('../lib/techPack/assets');
    const before={section:redesignSection,front:showFront,guides:showMeasurementGuides};
    const out:Record<string,import('../lib/techPack/assets').Shot>={};
    const stage=()=>document.querySelector<HTMLElement>('.new-canvas-stage');
    try{
      setRedesignSection('Materials & Colour');setMaterialBrush(null);setShowMeasurementGuides(false);
      for(const view of ['front','back'] as const){
        const mine=targets.filter(target=>target.view===view);
        if(!mine.length)continue;
        setShowFront(view==='front');
        await new Promise(resolve=>setTimeout(resolve,700));
        Object.assign(out,await captureShots(stage,view,mine));
      }
    }finally{setRedesignSection(before.section);setShowFront(before.front);setShowMeasurementGuides(before.guides)}
    return out;
  };
  const captureMeasurementGuide=async(accent='#171717')=>{
    const {captureElement}=await import('../lib/techPack/assets');
    const before={section:redesignSection,front:showFront,guides:showMeasurementGuides,highlight:highlightedMeasurementId};
    const out:import('../lib/techPack/assets').TechPackAssets['measureGuide']={};
    // The stage, not the drawing frame: the frame is sized by its container and comes out cropped on its own.
    const frame=()=>document.querySelector<HTMLElement>('.new-canvas-stage');
    try{
      setRedesignSection('Fit & Measurements');setShowMeasurementGuides(true);setHighlightedMeasurementId(null);
      for(const view of ['front','back'] as const){
        setShowFront(view==='front');
        await new Promise(resolve=>setTimeout(resolve,450));
        const ready=()=>{const node=frame();return node?.querySelector('[data-measurement-guide] text')?node:null};
        if(!ready()){await new Promise(resolve=>setTimeout(resolve,900));if(!ready())continue}
        // Bigger, ink letter badges for print; the canvas's own values are put back straight after.
        const restore:(()=>void)[]=[];
        const stage=ready();
        stage?.setAttribute('data-guide-letters','');restore.push(()=>stage?.removeAttribute('data-guide-letters'));
        stage?.querySelectorAll<SVGElement>('.measurement-badge circle, .measurement-badge text').forEach(node=>{
          const attrs=node.tagName==='circle'?{r:'19',fill:accent}:{'font-size':'19'};
          Object.entries(attrs).forEach(([name,value])=>{const old=node.getAttribute(name);node.setAttribute(name,value);restore.push(()=>old===null?node.removeAttribute(name):node.setAttribute(name,old))});
        });
        stage?.querySelectorAll<SVGElement>('.measurement-badge').forEach(node=>{const old=node.style.transform;node.style.transform='none';restore.push(()=>{node.style.transform=old})});
        // The picture is copied without the page's stylesheet, so what stays out of it is hidden on the element itself.
        stage?.querySelectorAll<SVGElement>('.measurement-value-pill, .measurement-handle, .measurement-touch-target').forEach(node=>{const old=node.getAttribute('style');node.style.display='none';restore.push(()=>old===null?node.removeAttribute('style'):node.setAttribute('style',old))});
        const picture=await captureElement(ready,5).finally(()=>restore.forEach(undo=>undo()));
        if(picture)out[view]=picture;
      }
    }finally{setRedesignSection(before.section);setShowFront(before.front);setShowMeasurementGuides(before.guides);setHighlightedMeasurementId(before.highlight)}
    return out;
  };
  const activeHemRegion = hemRegions.find(region => region.id === hemRegion)?.id ?? hemRegions[0]?.id ?? '';
  const createPanelZip = (panelId: string, start: GarmentPanelPoint, end: GarmentPanelPoint, curve?:PanellingSeam['anchors']) => {
    const bounds = garmentDetailBounds;
    if (!bounds?.openingGeometry) {
      toast.error('Garment opening geometry is not ready. Reopen Panelling and try again.');
      return;
    }
    const clippedEdge = curve?.length ? [start,end] : clipPanelEdgeToFabric(start, end, bounds.openingGeometry.fabric);
    if (!clippedEdge) {
      toast.error('The selected panel edge does not cross the garment fabric.');
      return;
    }
    const [zipStart, zipEnd] = clippedEdge;
    const length = Math.hypot(zipEnd[0] - zipStart[0], zipEnd[1] - zipStart[1]);
    if (length < 28) {
      toast.error('Select a longer panel edge for the zipper opening.');
      return;
    }
    const panel = (state.garmentPanels ?? []).find(item => item.id === panelId);
    const details = state.garmentDetails ?? [];
    const fill = panel?.colour ?? state.partColors?.[panel?.parentPartId ?? 'base'] ?? primaryColor;
    let detail = createGarmentDetail('zip', details, fill, 'zip-01');
    detail = { ...detail, view: garmentView, name: `${panel?.name ?? 'Panel'} zipper` };
    detail = createOpening(detail, bounds, 'free');
    detail = setOpeningEndpoint(detail, bounds, 'start', { x: zipStart[0], y: zipStart[1] });
    detail = setOpeningEndpoint(detail, bounds, 'end', { x: zipEnd[0], y: zipEnd[1] });
    if (!detail.opening) {
      toast.error('Could not create a constructed zipper opening for this edge.');
      return;
    }
    const width = 18;
    detail = { ...detail, opening: { ...detail.opening, curve, width, sizingVersion:1, sourceSeamId:panelId, attachment: 'free',
      defaults: { start: { x: zipStart[0], y: zipStart[1] }, end: { x: zipEnd[0], y: zipEnd[1] }, width, curve, attachment: 'free', facingColor: fill } } };
    setState(previous => ({ ...previous, garmentDetails: [...(previous.garmentDetails ?? []).map(item =>
      item.view === garmentView ? { ...item, selected: false } : item), detail] }));
    setZipPanelRequest(undefined);
    toast.success('Constructed zipper opening added.');
  };

  const garmentConfig = garmentSvgType ? getGarmentSvgConfig(garmentSvgType) : null;
  const selectedSleeveAssetId = garmentConfig?.sleeveCategory
    ? garmentSelection[garmentConfig.sleeveCategory]
    : undefined;
  const selectedHemAssetId = garmentConfig?.sleeveHemCategory
    ? garmentSelection[garmentConfig.sleeveHemCategory]
    : undefined;
  const cuffAssetKeyRef = useRef(`${selectedSleeveAssetId ?? ''}|${selectedHemAssetId ?? ''}`);
  const keepLayerSelectionForStepRef = useRef<number | null>(null);

  useEffect(() => {
    const selectedStep = keepLayerSelectionForStepRef.current;
    keepLayerSelectionForStepRef.current = null;
    if (selectedStep !== currentStep) setTshirtLayerSelectedId(null);
  }, [currentStep]);

  useEffect(() => {
    setTshirtLayerSelectedId(null);
  }, [technicalView, activeFit, garmentView]);

  useEffect(() => {
    const nextKey = `${selectedSleeveAssetId ?? ''}|${selectedHemAssetId ?? ''}`;
    if (!garmentConfig?.splitSleeveHems) return;
    if (cuffAssetKeyRef.current === nextKey) return;
    cuffAssetKeyRef.current = nextKey;

    setState((prev) => {
      if (!prev.tshirtLayerTransforms) return prev;
      const nextTransforms = { ...prev.tshirtLayerTransforms };
      delete nextTransforms.sleeveHem;
      delete nextTransforms.sleeveHemLeft;
      delete nextTransforms.sleeveHemRight;
      return {
        ...prev,
        tshirtLayerTransforms: Object.keys(nextTransforms).length > 0 ? nextTransforms : undefined,
      };
    });
    setTshirtLayerSelectedId(null);
  }, [garmentConfig?.splitSleeveHems, selectedSleeveAssetId, selectedHemAssetId]);

  const visibleDetailKey = useMemo<DetailKey | null>(() => {
    if (currentStep === 1) return 'measurements';
    if (currentStep === 2) return 'fabric';
    if (currentStep === 3) return 'neck';
    if (currentStep === 4) return 'sleeves';
    if (currentStep === 5) return 'hem';
    if (currentStep === 6) return 'pockets';
    return null;
  }, [currentStep]);

  useEffect(() => {
    if (!visibleDetailKey) return;
    const key = visibleDetailKey;
    const curr = state.extraDetails[key] ?? '';
    const prevStored = prevExtraTextByDetailKeyRef.current[key];

    if (prevStored === undefined) {
      prevExtraTextByDetailKeyRef.current[key] = curr;
      return;
    }

    const wasEmpty = !prevStored.trim();
    const nowHas = !!curr.trim();
    prevExtraTextByDetailKeyRef.current[key] = curr;

    if (wasEmpty && nowHas) {
      const meta = DETAIL_META[key];
      setState((prevState) => ({
        ...prevState,
        detailPositions: {
          ...prevState.detailPositions,
          [key]: { top: meta.defaultTop, left: meta.defaultLeft },
        },
      }));
    }
  }, [visibleDetailKey, state.extraDetails]);

  const summaryStepNotes = useMemo(() => {
    const fromDetail = visibleDetailKey ? (state.extraDetails[visibleDetailKey] || '').trim() : '';
    if (fromDetail) return fromDetail;
    if (currentStep === 7) return (state.extraDetails.fading || '').trim();
    if (currentStep === 8) return (state.extraDetails.stitching || '').trim();
    if (currentStep === 10) return (state.extraDetails.labels || '').trim();
    if (currentStep === 11) return (state.extraDetails.packaging || '').trim();
    return '';
  }, [visibleDetailKey, currentStep, state.extraDetails]);

  // Every change is saved automatically a moment after it is made. A new garment is only stored once it has been edited.
  useEffect(() => {
    if (projectHydrating) return;
    if (!editedRef.current && undoStackRef.current.length === 0 && (savedNameRef.current === null || savedNameRef.current === projectName)) {
      savedStateRef.current = state; savedNameRef.current = projectName; dirtyRef.current = false; setDirty(false); return;
    }
    editedRef.current = true;
    // Builder usage for superadmin Statistics: the first change marks the first edit; later ones count tool use by section.
    void import('../lib/builderTracking').then(t => t.trackBuilderEdit());
    const mark = window.setTimeout(() => { const next = hasUnsavedChanges(); dirtyRef.current = next; setDirty(next); }, 150);
    const save = window.setTimeout(() => { if (hasUnsavedChanges()) void handleSaveRef.current(false); }, 900);
    return () => { window.clearTimeout(mark); window.clearTimeout(save); };
  }, [state, projectName, projectHydrating, hasUnsavedChanges]);
  // A new unsaved garment that was refreshed: put the edits back (its autosave then stores it).
  useEffect(() => {
    if (urlProjectId) return;
    const putBack = (copy: UnsavedCopy | null) => {
      if (!copy?.state) return;
      dropUnsaved(newCopyKey);
      if (Date.now() - copy.at > 30 * 60_000) return; // The address is reused for the next new garment.
      editedRef.current = true;
      if (copy.name) setProjectName(copy.name);
      _setStateRaw(normalizeBuilderState(copy.state));
    };
    const copy = readUnsaved(newCopyKey);
    if (copy) { putBack(copy); return; }
    let gone = false;
    void readFromDevice<BuilderState>(unsavedKey(newCopyKey)).then(kept => { if (!gone && !editedRef.current && !dbProjectIdRef.current) putBack(kept); });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A project whose garment was never drawn (closed during the upload) goes back to the upload step, not an empty canvas.
  const undrawn = !projectHydrating && Boolean(dbProjectId) && projectHydratedRef.current === dbProjectId && !state.importedGarment && !importParam(searchParams) && !resolveProductSvgType(state.garmentType, state.svgPack);
  useEffect(() => {
    if (!undrawn) return;
    const next = new URLSearchParams(searchParams);
    next.set('import', 'design'); next.set('workflow', 'editable');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undrawn]);
  // Refreshing or closing the tab: keep the latest edits in this browser and start saving them straight away.
  useEffect(() => {
    const keep = () => {
      if (!dirtyRef.current && !hasUnsavedChanges()) return;
      writeUnsaved(dbProjectIdRef.current ?? newCopyKey, { state: stateRef.current, name: projectNameRef.current, at: Date.now() });
      void handleSaveRef.current(false);
    };
    window.addEventListener('beforeunload', keep);
    window.addEventListener('pagehide', keep);
    return () => { window.removeEventListener('beforeunload', keep); window.removeEventListener('pagehide', keep); };
  }, [hasUnsavedChanges]);
  // Leaving the Builder: finish saving first. Only if that fails is the person asked what to do.
  const leaveBlocker = useBlocker(({ currentLocation, nextLocation }) => !leavingRef.current && currentLocation.pathname !== nextLocation.pathname && (dirtyRef.current || hasUnsavedChanges() || saveQueueRef.current.pending > 0));
  const leaveBlockerRef = useRef(leaveBlocker);
  leaveBlockerRef.current = leaveBlocker;
  useEffect(() => {
    const blocker = leaveBlockerRef.current;
    if (blocker.state !== 'blocked') return;
    void (async () => {
      let saved = await handleSaveRef.current(false).catch(() => false);
      for (let i = 0; i < 80 && saveQueueRef.current.pending > 0; i++) await new Promise(r => setTimeout(r, 120));
      if (saved && hasUnsavedChanges()) saved = await handleSaveRef.current(false).catch(() => false);
      if (!saved) {
        const choice = await askToSaveChanges('Your latest changes couldn’t be saved.');
        if (choice === 'stay') { blocker.reset?.(); return; }
        if (choice === 'save' && !(await handleSaveRef.current(true).catch(() => false))) { blocker.reset?.(); return; }
        if (choice === 'discard') { dropUnsaved(dbProjectIdRef.current); dropUnsaved(newCopyKey); }
      }
      dirtyRef.current = false;
      leavingRef.current = true;
      blocker.proceed?.();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveBlocker.state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        keepLayerSelectionForStepRef.current = null;
        setTshirtLayerSelectedId(null);
        setPendingMaterialDrop(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if(studioAssetWorkspace.project){if(studioAssetWorkspace.dirty||!studioAssetWorkspace.library.some(asset=>asset.id===studioAssetWorkspace.project?.id))void studioAssetWorkspace.save();}
        else handleSave(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && ['z','y'].includes(e.key.toLowerCase())) {
        if(panellingActive&&panellingDraftPointCount>0&&!e.shiftKey)return;
        const t = e.target as HTMLElement | null;
        // Sliders, switches and colour wells have no text undo of their own, so the design's undo still applies.
        if (t?.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color]), textarea, [contenteditable="true"]')) return;
        e.preventDefault();
        const forward=e.key.toLowerCase()==='y'||e.shiftKey;
        if(studioAssetWorkspace.project){if(forward)studioAssetWorkspace.redo();else studioAssetWorkspace.undo();}
        else if(forward)redo();else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, undo, redo,panellingActive,panellingDraftPointCount,studioAssetWorkspace.project,studioAssetWorkspace.dirty,studioAssetWorkspace.library,studioAssetWorkspace.save,studioAssetWorkspace.undo,studioAssetWorkspace.redo]);

  // Builder usage for superadmin Statistics (active time, sections, saves, orders). Best effort; signed-in Supabase users only.
  const trackedStep = TRACKED_SECTION_STEP[redesignSection] ?? 1;
  const trackingStartRef = useRef({ step: trackedStep, garment: state.garmentType as string | null });
  trackingStartRef.current.step = trackedStep;
  useEffect(() => {
    let stop = () => {};
    void import('../lib/builderTracking').then(({ startBuilderTracking }) => {
      stop = startBuilderTracking({ project: dbProjectIdRef.current, garment: trackingStartRef.current.garment, step: trackingStartRef.current.step, signedIn: isAuthenticated && usingSupabase });
    });
    return () => stop();
  }, [isAuthenticated, usingSupabase]);
  useEffect(() => { void import('../lib/builderTracking').then(t => t.trackBuilderStep(trackedStep)); }, [trackedStep]);
  useEffect(() => { void import('../lib/builderTracking').then(t => t.trackBuilderProject(dbProjectId)); }, [dbProjectId]);

  const [preparingOrder, setPreparingOrder] = useState(false), preparingOrderRef = useRef(false);
  const techPackSourceRef = useRef<(() => import('../lib/techPack/spec').TechPackSource) | null>(null);
  /** Freeze the design for the order (spec summary, full state, original artwork files) and go to Delivery. */
  const goToDelivery = async (productName: string) => {
    if (preparingOrderRef.current) return;
    preparingOrderRef.current = true; setPreparingOrder(true);
    try { await prepareOrder(productName); } finally { preparingOrderRef.current = false; setPreparingOrder(false); }
  };
  const prepareOrder = async (productName: string) => {
    let paperwork: File[] = [];
    let snapshot: Awaited<ReturnType<typeof import('../lib/orderSnapshot').buildOrderSnapshot>> | undefined;
    try {
      const { buildOrderSnapshot } = await import('../lib/orderSnapshot');
      const { orderPaperwork, orderPrintSizes, withPrintSizes } = await import('../lib/orderPaperwork');
      const source = techPackSourceRef.current?.(), sizes = source ? await orderPrintSizes(source).catch(() => new Map()) : new Map();
      snapshot = await buildOrderSnapshot(withPrintSizes(state, sizes), dbProjectId, undefined, measurementPresetsFor(state));
      // The factory sees the garment front and back, and gets the tech pack.
      if (source) paperwork = await orderPaperwork(source);
    } catch (error) {
      console.warn('[Builder] order snapshot failed', error);
      toast.error('Could not prepare your design for the order. Try again.');
      return;
    }
    // Packaging made for this garment goes with it as drawings of every side.
    let packagingFiles: File[] = [];
    if (state.packagingDesign && packagingDesign.category !== 'none') try {
      packagingFiles = [await (await import('../components/builder/PackagingReview')).packagingOrderPdf(packagingDesign)];
    } catch (error) {
      console.warn('[Builder] packaging drawing failed', error);
      toast.error('Could not prepare your packaging for the order. Try again.');
      return;
    }
    void import('../lib/builderTracking').then(t => t.trackBuilderEvent('order_started'));
    // Ordering keeps the design: save it first, then leave without the unsaved-changes prompt.
    if (dirtyRef.current && !(await handleSaveRef.current(false))) { toast.error('Save your design before ordering.'); return; }
    leavingRef.current = true;
    navigate('/delivery', { state: { productId, projectId: dbProjectId ?? undefined, productName, garmentType: state.garmentType, orderQuantities: state.orderQuantities, specifications: snapshot.specifications, files: [...paperwork, ...snapshot.files, ...packagingFiles] } });
  };

  useEffect(() => {
    if (currentStep === 9) return;
    setState((p) => (p.printsLayerSelectedId ? { ...p, printsLayerSelectedId: null } : p));
  }, [currentStep]);
  useEffect(() => {
    if (currentStep === 10) return;
    setState((p) => (p.labelLayerSelectedId ? { ...p, labelLayerSelectedId: null } : p));
  }, [currentStep]);
  useEffect(() => {
    if (currentStep === 11) return;
    setState((p) => (p.packagingLayerSelectedId ? { ...p, packagingLayerSelectedId: null } : p));
  }, [currentStep]);

  /** Continue / Back can change step while the phone sheet is collapsed; expand so the new step is visible. */
  const previousStepForPhoneExpandRef = useRef<number | null>(null);
  useEffect(() => {
    if (layoutTier !== 'phone') {
      previousStepForPhoneExpandRef.current = currentStep;
      return;
    }
    if (
      previousStepForPhoneExpandRef.current !== null &&
      previousStepForPhoneExpandRef.current !== currentStep
    ) {
      requestAnimationFrame(() => {
        phoneEditorPanelRef.current?.expand();
        requestAnimationFrame(() => phoneEditorPanelRef.current?.expand());
      });
    }
    previousStepForPhoneExpandRef.current = currentStep;
  }, [currentStep, layoutTier]);

  /** Drag empty preview space to pan the canvas (assets still drag via their own hit targets). */
  const beginCanvasPanFromPointer = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (typeof e.pointerType === 'string' && e.pointerType === 'touch' && e.isPrimary === false) {
      return;
    }

    canvasPanCleanupRef.current?.();
    canvasPanCleanupRef.current = null;

    const surface = e.currentTarget;
    const pointerId = e.pointerId;
    const origin = previewPanRef.current;
    canvasPanGestureRef.current = {
      pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: origin.x,
      originY: origin.y,
      panning: false,
    };

    try {
      surface.setPointerCapture(pointerId);
    } catch {
      /* ignore */
    }

    const thresholdSq = CANVAS_PAN_THRESHOLD_PX * CANVAS_PAN_THRESHOLD_PX;
    let panFrame: number | undefined;
    const flushPan = () => { panFrame = undefined; setPreviewPan(previewPanRef.current); };

    const onMove = (ev: PointerEvent) => {
      const gesture = canvasPanGestureRef.current;
      if (!gesture || ev.pointerId !== gesture.pointerId) return;

      const dx = ev.clientX - gesture.startX;
      const dy = ev.clientY - gesture.startY;

      if (!gesture.panning) {
        if (dx * dx + dy * dy < thresholdSq) return;
        gesture.panning = true;
        setIsPanningCanvas(true);
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'grabbing';
          document.body.style.userSelect = 'none';
          document.body.style.touchAction = 'none';
        }
      }

      ev.preventDefault();
      const next = { x: gesture.originX + dx, y: gesture.originY + dy };
      previewPanRef.current = next;
      if (panFrame === undefined) panFrame = requestAnimationFrame(flushPan);
    };

    const end = (ev: PointerEvent) => {
      const gesture = canvasPanGestureRef.current;
      if (!gesture || ev.pointerId !== gesture.pointerId) return;

      if (panFrame !== undefined) { cancelAnimationFrame(panFrame); flushPan(); }
      canvasPanGestureRef.current = null;
      setIsPanningCanvas(false);
      if (typeof document !== 'undefined') {
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.body.style.touchAction = '';
      }
      try {
        if (surface.hasPointerCapture(pointerId)) {
          surface.releasePointerCapture(pointerId);
        }
      } catch {
        /* ignore */
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      canvasPanCleanupRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    canvasPanCleanupRef.current = () => {
      if (panFrame !== undefined) { cancelAnimationFrame(panFrame); flushPan(); }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      canvasPanGestureRef.current = null;
      setIsPanningCanvas(false);
      if (typeof document !== 'undefined') {
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.body.style.touchAction = '';
      }
    };
  }, []);

  const renderCustomAssets = (category: CustomAssetCategory, aiNeckTrigger = false, job?: CustomPartJob) => {
    const family=baselineTank?'tanktop':garmentSvgType;
    const customFit=baselineHoodie?garmentSelection.hoodieFit??activeFit:activeFit;
    if(!family||state.importedGarment||!supportsCustomCategory(family,category)||category==='collar'&&baselineHoodie&&garmentSelection.hoodieStyle!=='crewneck'||category==='hood'&&(garmentSelection.hoodieStyle==='crewneck'||garmentView!=='front'))return null;
    const needsTarget=category!=='pocket'&&family!=='tshirtTest';
    const source=needsTarget&&family==='tshirt'?registrationLayers:needsTarget?resolveGarmentLayers({garmentType:garmentSvgType!,view:garmentView,selection:garmentSelection,fit:activeFit,customAssetState:{...state,customAssetInstances:{}},tshirtHemStyles:state.tshirtHemStyles,neckFinish:state.neckFinish}):[];
    const sources:CustomRegistrationSources|undefined=needsTarget?{body:source.find(layer=>layer.id==='base')?.svgRaw??'',neck:source.find(layer=>layer.id==='neck')?.svgRaw,hood:category==='hood'?source.find(layer=>layer.id==='hood')?.svgRaw:undefined,inner:source.find(layer=>layer.id==='innerBackNeck')?.svgRaw,leftCuff:source.find(layer=>layer.id==='sleeveHemLeft')?.svgRaw,rightCuff:source.find(layer=>layer.id==='sleeveHemRight')?.svgRaw,left:source.find(layer=>layer.id==='sleeveLeft')?.svgRaw,right:source.find(layer=>layer.id==='sleeveRight')?.svgRaw,key:JSON.stringify([garmentSelection,garmentView,activeFit,state.torsoCrop,state.neckFinish,state.tshirtHemStyles])}:undefined;
    if(needsTarget&&(!sources?.body||category==='collar'&&!sources.neck||category==='hood'&&!sources.hood||category==='sleeve'&&(!sources.left||!sources.right)))return null;
    return <CustomAssetUpload job={job} aiNeckTrigger={aiNeckTrigger} registrationSources={sources} category={category} garmentType={family} fit={customFit} view={garmentView}
      previewColor={state.partColors?.neck ?? state.neckTrimColor ?? primaryColor}
      assets={state.customAssets ?? []}
      selectedIds={activeCustomAssets(state, baselineTank?'tanktop':garmentSvgType, baselineHoodie?garmentSelection.hoodieFit??activeFit:activeFit, garmentView).map(item => item.definition.id)}
      onAccept={(asset, additionalAssets = [], collarEdits) => {
        setState(prev => {
          // A new upload remembers the built-in sleeve it was fitted over; switching it back on later restores that sleeve.
          const sleeveKey = garmentSvgType === 'hoodie' ? 'hoodieSleeve' : garmentSvgType ? getGarmentChoiceCategoriesForStep(garmentSvgType, 4)[0] : undefined;
          const fittedOver = sleeveKey && garmentSelection[sleeveKey] ? { [sleeveKey]: garmentSelection[sleeveKey] as string } : undefined;
          const bases = { ...prev.customAssetBases };
          for (const definition of [asset, ...additionalAssets]) if (definition.category === 'sleeve' && fittedOver && !bases[definition.id] && !prev.customAssets?.some(item => item.id === definition.id)) bases[definition.id] = fittedOver;
          const installed = [asset, ...additionalAssets].reduce((next, definition) => installCustomAsset(next, definition, family, customFit, garmentView, prev.partColors?.base ?? primaryColor, garmentDetailBounds), { ...prev, customAssetBases: bases });
          return collarEdits ? { ...installed, ...setCustomCollarEdits(installed, garmentSvgType, activeFit, garmentView, asset.registration.layerId, collarEdits) } : installed;
        });
        if (asset.category !== 'pocket') setTshirtLayerSelectedId(asset.registration.layerId as GarmentLayerId);
      }}
      onRename={(id, name) => setState(prev => ({ ...prev,
        customAssets: prev.customAssets?.map(asset => asset.id === id ? { ...asset, name } : asset),
        garmentDetails: prev.garmentDetails?.map(detail => detail.customAsset?.id === id ? { ...detail, name, customAsset: { ...detail.customAsset, name } } : detail),
      }))}
      onRemove={id => setState(prev => ({ ...prev,
        customAssets: prev.customAssets?.filter(asset => asset.id !== id),
        customAssetInstances: Object.fromEntries(Object.entries(prev.customAssetInstances ?? {}).filter(([, instance]) => instance.definitionId !== id)),
        garmentDetails: prev.garmentDetails?.filter(detail => detail.customAsset?.id !== id),
      }))}
      renderPreview={(asset, additionalAssets = [], canvasOverlay, collarEditor) => {
        const installed = [asset, ...additionalAssets].reduce((next, definition) => installCustomAsset(next, definition, family, customFit, garmentView, state.partColors?.base ?? primaryColor, garmentDetailBounds), state);
        const preview = collarEditor ? { ...installed, ...setCustomCollarEdits(installed, garmentSvgType, activeFit, garmentView, asset.registration.layerId, collarEditor.edits) } : installed;
        return <TshirtSvgPreview constructionPanels={state.garmentPanels} creationEditing={!!collarEditor} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} canvasOverlay={canvasOverlay} garmentType={garmentSvgType} fit={activeFit} detailView={garmentView} color={primaryColor}
          selectedLayerId={collarEditor ? asset.registration.layerId : undefined}
          onSelectedLayerChange={collarEditor ? () => {} : undefined}
          onLayerTransformChange={collarEditor ? () => {} : undefined}
          onCustomAssetTransformChange={collarEditor ? () => {} : undefined}
          onCustomCollarEditsChange={collarEditor ? (_id, edits) => collarEditor.onChange(edits) : undefined}
          selection={garmentSelection} customAssetState={preview} garmentDetails={preview.garmentDetails}
          customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms}
          partColors={renderPartColors} neckTrimColor={state.neckTrimColor} sleeveTrimColor={state.sleeveTrimColor}
          cuffTrimColor={state.cuffTrimColor} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish}
          className="h-full w-full"/>;
      }}/ >;
  };

  const renderGarmentAssetGrids = (step: number) => {
    if (!garmentSvgType || state.importedGarment) return null;
    return getGarmentChoiceCategoriesForStep(garmentSvgType, step)
      .filter(category => step !== 5 || state.tshirtHemStyles?.editing?.applyAll !== false ||
        hemRegions.find(region => region.id === activeHemRegion)?.category === category)
      .map((category) => (
      <GarmentAssetChoiceGrid
        key={category}
        garmentType={garmentSvgType}
        category={category}
        selected={activeCustomAssets(state, baselineTank?'tanktop':garmentSvgType, baselineHoodie?garmentSelection.hoodieFit??activeFit:activeFit, garmentView)
          .some(item => item.definition.registration.layerId === garmentConfig?.categoryLayerId[category])
          ? '' : garmentSelection[category]}
        fit={activeFit}
        extraAssets={
          category === 'Neck'
            ? listCustomCollars(state.customCollar, state.customCollars).map((collar) => ({
                id: customCollarNeckId(collar.id || 'legacy'),
                displayName: collar.displayName || 'Uploaded collar',
              }))
            : undefined
        }
        onSelect={(assetId) =>
          setState((prev) => ({
            ...prev,
            customAssetInstances: Object.fromEntries(Object.entries(prev.customAssetInstances ?? {}).filter(([, instance]) => {
              const asset = prev.customAssets?.find(item => item.id === instance.definitionId);
              return instance.view !== garmentView || !asset || !(step === 3 && asset.category === 'collar' || step === 4 && asset.category === 'sleeve');
            })),
            garmentDetails: step === 6 ? prev.garmentDetails?.filter(detail => (detail.view ?? 'front') !== garmentView || detail.sourceLayerId !== garmentConfig?.categoryLayerId[category]) : prev.garmentDetails,
            tshirtAssetSelection: applyGarmentFitAndLinks(
              garmentSvgType,
              {
                ...getDefaultGarmentSelection(garmentSvgType, activeFit),
                ...prev.tshirtAssetSelection,
                [category]: assetId,
              },
              activeFit,
            ),
          }))
        }
      />
    ));
  };

  const renderPartColorPickers = (step: number) => {
    if (!garmentSvgType || state.importedGarment || !garmentConfig?.perPartColors) return null;
    return (
      <GarmentPartColorPickers
        garmentType={garmentSvgType}
        categories={getGarmentCategoriesForStep(garmentSvgType, step)}
        partColors={state.partColors}
        onChange={(layerId, hex) =>
          setState((prev) => ({
            ...prev,
            partColors: { ...prev.partColors, [layerId]: hex },
          }))
        }
      />
    );
  };

  const renderStepContent = (step = currentStep) => {
    if (importParam(searchParams) && !state.importedGarment) return null;
    if (state.importedGarment && !canShowImportedBuilderOptions(state.importedGarment)) return null;
    switch (step) {
      case 1:
        if (state.importedGarment) return <div className="space-y-2">
          <Label htmlFor="imported-measurement-notes" className="text-xs text-white/60">Extra Details</Label>
          <Textarea id="imported-measurement-notes" value={state.extraDetails.measurements || ''}
            onChange={event => setState(prev => ({ ...prev, extraDetails: { ...prev.extraDetails, measurements: event.target.value } }))}
            className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white"
            placeholder="Add any specific measurement requirements..." />
        </div>;
        return (
          <div className="space-y-4">
            <MeasurementsStep shoulderControls={garmentSvgType==='tshirt'&&!state.importedGarment?<>{!tshirtSleeveless&&<ShoulderConstructionPicker selection={garmentSelection} fit={state.fit} value={state.shoulderConstruction} onChange={shoulderConstruction=>setState(prev=>({...prev,shoulderConstruction}))}/>}<TorsoCropControl unit={state.measurementUnit} lengthCm={bodyLengthNow().now} fitLengthCm={bodyLengthNow().fit} onChange={percent=>setState(prev=>withBodyLength(prev,percent))}/></>:undefined} guidesVisible={showMeasurementGuides} onGuidesVisibleChange={setShowMeasurementGuides}
              grading={state.measurementGrading}
              sizingActions={{
                setBase:size=>setState(prev=>changeBaseSize(prev,measurementPresetsFor(prev),size)),
                setRule:(id,patch)=>setState(prev=>applyGrade(prev,measurementPresetsFor(prev),id,patch)),
                resetCell:(id,size)=>setState(prev=>resetSizeToGrade(prev,measurementPresetsFor(prev),id,size)),
                resetRow:id=>setState(prev=>resetGradingRow(prev,id)),
                setSharedTolerance:(id,shared,sourceSize)=>setState(prev=>{const existing=prev.measurementTolerances??{},anchor=sourceSize??baseSize(prev.measurementGrading),value=getMeasurementTolerance(existing,id,anchor).valueCm;const row=shared?{default:value}:{...existing[id],...Object.fromEntries(GARMENT_SIZES.map(size=>[size,getMeasurementTolerance(existing,id,size).valueCm]))};return {...prev,measurementTolerances:{...existing,[id]:row}}}),
                setCompare:compare=>setState(prev=>({...prev,measurementGrading:{...prev.measurementGrading,baseSize:baseSize(prev.measurementGrading),rows:prev.measurementGrading?.rows??{},compare}}))
              }}
              measurementTolerances={state.measurementTolerances}
              onToleranceChange={(id,size,value)=>setState(prev=>({...prev,measurementTolerances:{...prev.measurementTolerances,[id]:{...prev.measurementTolerances?.[id],[size]:value}}}))}
              notes={state.extraDetails.measurements??''}
              onNotesChange={notes=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,measurements:notes}}))}
              appearance='shell'
              panel={{shaping:baselineHoodie||nativeTee?SHAPING_MEASUREMENTS:madeProduct?productShaping(state.importedGarment):undefined,noFit:madeProduct&&!madeProduct.hasFit,fitWords:madeProduct?.hasFit,oneSize:madeProduct?.oneSize,note:madeProduct?`Starting sizes for ${/[^s]s$/i.test(productWord)?'':/^[aeiou]/i.test(productWord)?'an ':'a '}${productWord}, in proportion to your drawing.`:undefined,custom:state.customMeasurements,onAddCustom:addOwnMeasurement,
                onCustomChange:(id,patch)=>setState(prev=>updateCustomMeasurement(prev,id,patch)),onCustomRemove:id=>{setHighlightedMeasurementId(null);setState(prev=>removeCustomMeasurement(prev,id))},
                onOpenSizes:()=>setMeasurementTool('Advanced sizing'),onOpenImport:()=>setMeasurementTool('Import measurements')}}
              tool={measurementTool}
              garmentType={state.garmentType}
              fit={madeProduct?.hasFit ? state.fit || 'regular' : activeFit || 'regular'}
              fits={madeProduct?.hasFit?PRODUCT_FITS:baselineTank?TANK_FITS.map(item=>({...item,thumbnail:tankThumbnail(item.id,garmentSelection)})):garmentConfig?.fits}
              onFitChange={(fit) =>
                setState((prev) => ({
                  ...prev,
                  fit,
                  measurements: regradeForFit(prev,baselineTank?tankMeasurementPresets(prev.tshirtAssetSelection??{},fit):baselineSweatpants?sweatpantsMeasurementPresets(prev.tshirtAssetSelection??{},fit):garmentPresetsFor({...prev,fit})).measurements,
                  tshirtAssetSelection: garmentSvgType
                    ? applyGarmentFitAndLinks(
                        garmentSvgType,
                        {
                          ...getDefaultGarmentSelection(garmentSvgType, fit),
                          ...prev.tshirtAssetSelection,
                        },
                        fit,
                      )
                    : prev.tshirtAssetSelection,
                }))
              }
              measurements={state.measurements}
              measurementUnit={state.measurementUnit}
              onMeasurementUnitChange={(unit) =>
                setState((prev) =>
                  prev.measurementUnit === unit ? prev : { ...prev, measurementUnit: unit },
                )
              }
              highlightedMeasurementId={highlightedMeasurementId}
              onHighlightedMeasurementIdChange={setHighlightedMeasurementId}
              onMeasurementChange={(measurementId,size,value)=>setState(prev=>editMeasurement(prev,measurementPresetsFor(prev),measurementId,size,value))}
            />
            <CustomAssetMeasurements
              assets={assetMeasurementSnapshot.view === garmentView ? assetMeasurementSnapshot.assets : []}
              unit={state.measurementUnit} view={garmentView} selectedId={selectedMeasurementAssetId} onSelect={setSelectedMeasurementAssetId}
              onEdit={(asset, field, value) => {
                const result = editAssetDimension(state, asset, field, value);
                if (result.changes) setState(prev => ({ ...prev, ...result.changes }));
                return result.error;
              }}
            />
            <div>
              <Label
                htmlFor="measurements-notes"
                className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60"
              >
                Extra Details
              </Label>
              <Textarea
                id="measurements-notes"
                value={state.extraDetails.measurements || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: {
                      ...prev.extraDetails,
                      measurements: e.target.value,
                    },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Add any specific measurement requirements..."
              />
            </div>
          </div>
        );

      case 2: {
        const applyFabricHex = (hex: string) => {
          const n = normalizeHex6(hex);
          // No reference is guessed from the screen palette: the customer types the code from their own swatch.
          setState((prev) => ({ ...prev, colors: [{ hex: n, pantone: '' }],
            partColors: prev.partColors }));
        };

        return (
          <div className="space-y-4">
            <FabricControls parts={fabricParts} value={state.fabricAssignments} textureIntensity={state.fabricTextureIntensity}
              onTextureIntensityChange={fabricTextureIntensity => setState(prev => ({ ...prev, fabricTextureIntensity }))} legacyFabric={state.fabricType}
              garmentType={state.garmentType} technicalView={technicalView} onTechnicalViewChange={setTechnicalView}
              selectedPartId={tshirtLayerSelectedId}
              onSelectPart={id => setTshirtLayerSelectedId(id as GarmentLayerId | null)}
              onChange={fabricAssignments => setState(prev => ({ ...prev, fabricAssignments }))} />

            {(
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Colour Selection
              </Label>
              <StudioColorField
                value={state.colors[0]?.hex ?? '#FFFFFF'}
                onChange={applyFabricHex}
                mainColors={STUDIO_MAIN_COLORS}
                popularColors={STUDIO_POPULAR_COLORS}
                onClear={() => setState((prev) => ({ ...prev, colors: [] }))}
                clearVisible={!!state.colors[0]}
                clearLabel="Clear fabric colour"
              />
              {state.colors[0]?.pantone ? (
                <p className="mt-1 text-[10px] text-white/45">
                  Pantone reference: {state.colors[0].pantone}
                </p>
              ) : null}
            </div>
            )}

            {isGarmentSvgFlow ? (
              <div className="space-y-3">{renderGarmentAssetGrids(2)}</div>
            ) : null}

            {renderPartColorPickers(2)}

            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                GSM
              </Label>
              <Input
                value={state.gsm || ''}
                onChange={(e) => setState((prev) => ({ ...prev, gsm: e.target.value }))}
                className="h-8 border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30 md:h-9"
                placeholder="180"
                type="number"
              />
            </div>

            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.fabric || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, fabric: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Add specific fabric or colour requirements..."
              />
            </div>
          </div>
        );
      }

      case 3:
        if (shouldSkipStep(3)) return <EmptyStep text="No neck step for this garment type" />;
        if (isGarmentSvgFlow) {
          return (
            <div className="space-y-4">
              {renderGarmentAssetGrids(3)}
              {renderCustomAssets('collar')}
              {garmentSvgType === 'tshirt' || (garmentSvgType === 'hoodie' && garmentSelection.hoodieStyle === 'crewneck') ? (
                <div>
                  <Label htmlFor="neck-finish" className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">Neck finish</Label>
                  <select id="neck-finish" value={state.neckFinish==='raw'&&/polo/i.test(garmentSvgType === 'hoodie' ? hoodieNeckline(garmentSelection.hoodieNeckline).label : getGarmentAsset(garmentSelection['Neck']??'')?.displayName??'')?'clean':state.neckFinish??'ribbed'}
                    onChange={event => setState(prev => ({ ...prev, neckFinish: event.target.value as NeckFinish }))}
                    style={{ colorScheme: 'dark' }}
                    className="w-full rounded-md border border-[#171717] bg-[#171717] px-3 py-2 text-xs text-white [&>option]:bg-[#171717] [&>option]:text-white">
                    {NECK_FINISH_OPTIONS.filter(option=>option.value!=='raw'||!/polo/i.test(garmentSvgType === 'hoodie' ? hoodieNeckline(garmentSelection.hoodieNeckline).label : getGarmentAsset(garmentSelection['Neck']??'')?.displayName??'')).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/50">
                    {state.neckFinish === 'raw'
                      ? 'No neckband. The inside back remains visible through the opening.'
                      : 'The finish creates the neckband. Choose its fabric and colour in Fabric & Colour; without a neck assignment it matches the body.'}
                  </p>
                </div>
              ) : null}
              {garmentSvgType !== 'tshirt' ? renderPartColorPickers(3) : null}
              {garmentSvgType !== 'tshirt' && !garmentConfig?.perPartColors ? (
                <TrimColorFamilyPicker
                  label="Neck / collar trim colour"
                  value={state.neckTrimColor}
                  onChange={(hex) => setState((prev) => ({ ...prev, neckTrimColor: hex }))}
                  onClear={() => setState((prev) => ({ ...prev, neckTrimColor: undefined }))}
                />
              ) : null}
              <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.neck || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, neck: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="Add any specific neck or collar requirements..."
                />
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ChoiceStep
              label="Neck / Collar Type"
              options={neckOptions[state.garmentType] || []}
              selected={state.neckType}
              onSelect={(value) => setState((prev) => ({ ...prev, neckType: value }))}
              notes={state.extraDetails.neck || ''}
              onNotes={(value) =>
                setState((prev) => ({
                  ...prev,
                  extraDetails: { ...prev.extraDetails, neck: value },
                }))
              }
              placeholder="Add any specific neck or collar requirements..."
            />
            {(
              <TrimColorFamilyPicker
                label="Neck / collar trim colour"
                value={state.neckTrimColor}
                onChange={(hex) => setState((prev) => ({ ...prev, neckTrimColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, neckTrimColor: undefined }))}
              />
            )}
          </div>
        );

      case 4:
        if (shouldSkipStep(4)) return <EmptyStep text="No sleeve step for this garment type" />;
        if (isGarmentSvgFlow) {
          return (
            <div className="space-y-4">
              {renderGarmentAssetGrids(4)}
              {renderCustomAssets('sleeve')}
              {renderPartColorPickers(4)}
              {garmentSvgType === 'tshirt' &&
                getGarmentAsset(garmentSelection['Sleeve length'] ?? '')?.displayName.startsWith('Layered Long Sleeve') &&
                (['Left', 'Right'] as const).map((side) => {
                  const layerId = `underSleeve${side}`;
                  return (
                    <TrimColorFamilyPicker
                      key={layerId}
                      label={`${side} Undersleeve`}
                      value={state.partColors?.[layerId] ?? '#FFFFFF'}
                      onChange={(hex) => setState((prev) => ({
                        ...prev,
                        partColors: { ...prev.partColors, [layerId]: hex },
                      }))}
                      onClear={() => setState((prev) => ({
                        ...prev,
                        partColors: { ...prev.partColors, [layerId]: undefined },
                      }))}
                    />
                  );
                })}
              {!garmentConfig?.perPartColors ? (
                <TrimColorFamilyPicker
                  label="Sleeve colour"
                  value={state.sleeveTrimColor}
                  onChange={(hex) => setState((prev) => ({ ...prev, sleeveTrimColor: hex }))}
                  onClear={() => setState((prev) => ({ ...prev, sleeveTrimColor: undefined }))}
                />
              ) : null}
              <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.sleeves || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, sleeves: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="Add sleeve requirements..."
                />
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ChoiceGrid
              label="Sleeve Type"
              options={sleeveTypeOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.sleeveType}
              onSelect={(value) => setState((prev) => ({ ...prev, sleeveType: value }))}
              columns="grid-cols-2"
            />
            {state.sleeveType !== 'sleeveless' && (
              <ChoiceGrid
                label="Sleeve Length"
                options={sleeveLengthOptions.map((item) => ({ id: item.id, name: item.name }))}
                selected={state.sleeveLength}
                onSelect={(value) => setState((prev) => ({ ...prev, sleeveLength: value }))}
                columns="grid-cols-3"
              />
            )}
            {(
              <TrimColorFamilyPicker
                label="Sleeve trim colour"
                value={state.sleeveTrimColor}
                onChange={(hex) => setState((prev) => ({ ...prev, sleeveTrimColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, sleeveTrimColor: undefined }))}
              />
            )}
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.sleeves || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, sleeves: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Add sleeve requirements..."
              />
            </div>
          </div>
        );

      case 5:
        if (isGarmentSvgFlow) {
          return (
            <div className="space-y-4">
              <HemCuffsPanel regions={hemRegions} styles={state.tshirtHemStyles} selectedId={activeHemRegion}
                closeUp={hemCloseUp} fabricColor={primaryColor} stitchColor={state.stitchingColor}
                onSelect={setHemRegion} onCloseUp={setHemCloseUp}
                onChange={tshirtHemStyles => setState(prev => ({ ...prev, tshirtHemStyles }))} />
              {garmentSvgType !== 'tshirt' && renderGarmentAssetGrids(5)}
              <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.hem || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, hem: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="Add hem or cuff requirements..."
                />
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ChoiceGrid
              label="Hem Type"
              options={hemOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.hemType}
              onSelect={(value) => setState((prev) => ({ ...prev, hemType: value }))}
              columns="grid-cols-2"
            />
            {state.sleeveType !== 'sleeveless' && (
              <ChoiceGrid
                label="Cuff Type"
                options={cuffOptions.map((item) => ({ id: item.id, name: item.name }))}
                selected={state.cuffType}
                onSelect={(value) => setState((prev) => ({ ...prev, cuffType: value }))}
                columns="grid-cols-2"
              />
            )}
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.hem || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, hem: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Add hem or cuff requirements..."
              />
            </div>
          </div>
        );

      case 6:
        if (state.garmentType === 'tshirt' || isGarmentSvgFlow) {
          return <div className="space-y-4">{state.garmentType !== 'tshirt' && state.garmentType !== 'hoodie' && !baselineSweatpants && renderGarmentAssetGrids(6)}<GarmentDetailsPanel onTankOpenings={()=>{setRedesignSection('Construction');setConstructionTool('Neck & Collar');setNeckCloseUp(true)}} onTankFinish={finish=>setState(prev=>({...prev,tshirtAssetSelection:{...prev.tshirtAssetSelection,tankNeckFinish:finish,tankLeftFinish:finish,tankRightFinish:finish}}))} tankTop={baselineTank} trousers={baselineSweatpants?{selection:garmentSelection,onChange:patch=>setState(prev=>{
            const frontChanged = 'pantsFrontPocket' in patch && patch.pantsFrontPocket !== (prev.tshirtAssetSelection?.pantsFrontPocket ?? 'side-seam');
            const backChanged = 'pantsBackPocket' in patch && patch.pantsBackPocket !== (prev.tshirtAssetSelection?.pantsBackPocket ?? 'none');
            return {...prev,tshirtAssetSelection:{...prev.tshirtAssetSelection,...patch},
              garmentDetails:frontChanged || backChanged ? prev.garmentDetails?.filter(detail => !detail.draftedPocket || !detail.sourceLayerId ||
                (detail.sourceLayerId === 'backPocket' ? !backChanged : !frontChanged)) : prev.garmentDetails};
          }),onView:view=>setShowFront(view==='front'),onAddToView:detail=>{setState(prev=>({...prev,garmentDetails:[...(prev.garmentDetails??[]).map(d=>({...d,selected:false})),detail]}));setShowFront(detail.view!=='back')}}:undefined} hoodie={baselineHoodie} customUpload={renderCustomAssets('pocket', true)} details={visibleGarmentDetails} selectedId={selectedGarmentDetailId}
            bounds={garmentDetailBounds}
            referenceWidthCm={productWidthCm(state) ?? (Number(baselineSweatpants?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m??measurementPresetsFor(state).chestWidth?.m) || 50)}
            unit={state.measurementUnit}
            builtins={builtinDetails.filter(detail => detail.view === garmentView && !visibleGarmentDetails.some(item => item.sourceLayerId === detail.sourceLayerId && !item.hidden))}
            editor={detailEditor}
            color={state.partColors?.base ?? primaryColor}
            onSelect={selectGarmentDetail}
            view={garmentView}
            copiedIds={(state.garmentDetails ?? []).filter(detail => detail.view === (showFront ? 'back' : 'front')).map(detail => detail.copiedFromId ?? '')}
            onDuplicateToOtherView={detail => setState(prev => ({ ...prev, garmentDetails: copyDetailToOpposite(prev.garmentDetails ?? [], detail, garmentView) }))}
            onMoveToView={(detail, view) => {
              setState(prev => ({ ...prev, garmentDetails: prev.garmentDetails?.map(item => item.id === detail.id ? { ...item, view,
                ...(item.customAsset && view !== (item.view ?? 'front') ? { customAsset: { ...item.customAsset, provenance: 'derived' as const } } : {}) } : item) }));
              setShowFront(view === 'front');
            }}
            onChange={garmentDetails => setState(prev => ({ ...prev, garmentDetails: replaceViewDecorations(prev.garmentDetails ?? [], garmentView, garmentDetails),...(baselineSweatpants&&(prev.garmentDetails??[]).some(d=>d.type==='drawstring'&&!d.hidden&&(d.view??'front')===garmentView)&&!garmentDetails.some(d=>d.type==='drawstring'&&!d.hidden)?{tshirtAssetSelection:{...prev.tshirtAssetSelection,pantsDrawstring:'none'}}:{}) }))} />
              {state.garmentType !== 'tshirt' && !baselineHoodie && !baselineSweatpants && garmentConfig?.trimBindings.pocket?.length ? (
                <TrimColorFamilyPicker
                  label={
                    state.garmentType === 'trousers' || state.garmentType === 'shorts'
                      ? 'Pocket & drawstring trim colour'
                      : state.garmentType === 'hoodie'
                        ? 'Pocket, zip & drawstring trim colour'
                        : 'Pocket, zip & placket trim colour'
                  }
                  value={state.pocketTrimColor}
                  onChange={(hex) => setState((prev) => ({ ...prev, pocketTrimColor: hex }))}
                  onClear={() => setState((prev) => ({ ...prev, pocketTrimColor: undefined }))}
                />
              ) : null}
              {state.garmentType !== 'tshirt' && !baselineHoodie && !baselineSweatpants && <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.pockets || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, pockets: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="Add pocket or zip requirements..."
                />
              </div>}
            </div>;
        }
        return (
          <div className="space-y-4">
            <ChoiceGrid
              label="Pocket Type"
              options={pocketOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.pocketType}
              onSelect={(value) => setState((prev) => ({ ...prev, pocketType: value }))}
              columns="grid-cols-2"
            />
            <ChoiceGrid
              label="Zip Type"
              options={zipOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.zipType}
              onSelect={(value) => setState((prev) => ({ ...prev, zipType: value }))}
              columns="grid-cols-2"
            />
            {(
              <TrimColorFamilyPicker
                label="Pocket & zip trim colour"
                value={state.pocketTrimColor}
                onChange={(hex) => setState((prev) => ({ ...prev, pocketTrimColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, pocketTrimColor: undefined }))}
              />
            )}
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.pockets || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, pockets: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Add pocket or zip requirements..."
              />
            </div>
          </div>
        );

      case 7:
        if (garmentSvgType === 'tshirt') return <WashFinishPanel wash={garmentWash} onChange={changeWash}
          view={garmentView} tool={washTool} onToolChange={setWashTool} showWash={showWash} onShowWashChange={setShowWash} />;
        if (isGarmentSvgFlow && garmentSvgType && getGarmentCategoriesForStep(garmentSvgType, 7).length > 0) {
          return (
            <div className="space-y-4">
              {renderGarmentAssetGrids(7)}
              <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.fading || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, fading: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="Describe fade zones, intensity, or wash instructions..."
                />
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ChoiceGrid
              label="Fading treatment"
              options={fadingOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.fadingType}
              onSelect={(value) => setState((prev) => ({ ...prev, fadingType: value }))}
              columns="grid-cols-2"
            />
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.fading || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, fading: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="Describe fade zones, intensity, or wash instructions..."
              />
            </div>
          </div>
        );

      case 8:
        if (isGarmentSvgFlow && garmentSvgType && getGarmentCategoriesForStep(garmentSvgType, 8).length > 0) {
          return (
            <div className="space-y-4">
              {garmentSvgType === 'tshirt' ? (
                <TshirtStitchingPanel layers={stitchingLayers} fit={activeFit ?? 'slim'}
                  settings={state.tshirtStitching} hems={state.tshirtHemStyles}
                  editor={stitchEditor} onCloseUpChange={setStitchCloseUp}
                  color={state.partColors?.stitching ?? state.stitchingColor}
                  onChange={tshirtStitching => setState(prev => ({ ...prev, tshirtStitching }))} />
              ) : renderGarmentAssetGrids(8)}
              {garmentSvgType !== 'tshirt' ? (
                <TrimColorFamilyPicker
                  label="Stitch / thread colour"
                  value={state.stitchingColor}
                  onChange={(hex) =>
                    setState((prev) => ({
                      ...prev,
                      stitchingColor: hex,
                      partColors: { ...prev.partColors, stitching: hex },
                    }))
                  }
                  onClear={() =>
                    setState((prev) => ({
                      ...prev,
                      stitchingColor: undefined,
                      partColors: { ...prev.partColors, stitching: undefined },
                    }))
                  }
                />
              ) : null}
              <div>
                <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                  Extra Details
                </Label>
                <Textarea
                  value={state.extraDetails.stitching || ''}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      extraDetails: { ...prev.extraDetails, stitching: e.target.value },
                    }))
                  }
                  className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                  placeholder="SPI, seam notes, contrast stitching details, etc..."
                />
              </div>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ChoiceGrid
              label="Stitching"
              options={stitchingOptions.map((item) => ({ id: item.id, name: item.name }))}
              selected={state.stitchingType}
              onSelect={(value) => setState((prev) => ({ ...prev, stitchingType: value }))}
              columns="grid-cols-2"
            />
            {(
              <TrimColorFamilyPicker
                label="Stitch / thread colour"
                value={state.stitchingColor}
                onChange={(hex) => setState((prev) => ({ ...prev, stitchingColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, stitchingColor: undefined }))}
              />
            )}
            <div>
              <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
                Extra Details
              </Label>
              <Textarea
                value={state.extraDetails.stitching || ''}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    extraDetails: { ...prev.extraDetails, stitching: e.target.value },
                  }))
                }
                className="min-h-[82px] border-[#171717] bg-white/5 text-[11px] text-white placeholder:text-white/30"
                placeholder="SPI, seam notes, contrast stitching details, etc..."
              />
            </div>
          </div>
        );

      case 14:
        if (garmentSvgType !== 'tshirt' || state.importedGarment) {
          return <p className="text-xs text-white/55">Panelling is currently available for the standard T-shirt SVG builder.</p>;
        }
        return <Suspense fallback={<p className="text-xs text-white/50">Loading panelling tools…</p>}>
          <LazyBuilderPanellingSidebar
            tool={panellingTool === 'pen' ? 'pen' : 'select'}
            mirror={mirrorNewSeam}
            panels={panellingPanels}
            selectedPanelId={selectedPanelId}
            panelColours={panellingPanelColours}
            onToolChange={setPanellingTool}
            onMirrorChange={setMirrorNewSeam}
            onFinish={() => panellingCanvasRef.current?.finish()}
            onCancel={() => panellingCanvasRef.current?.cancel()}
            onUndo={() => panellingCanvasRef.current?.undo()}
            onSelectPanel={setSelectedPanelId}
            onPanelColour={(id, colour) => setState(previous => ({ ...previous, panellingPanelColours: { ...(previous.panellingPanelColours ?? {}), [id]: colour } }))} />
        </Suspense>;

      case 9:
        
        return (
          <PrintsDesignStep
            key={garmentView}
            elements={visiblePrints}
            onChange={(prints) => setState((prev) => ({ ...prev, prints: replaceViewDecorations(prev.prints, garmentView, prints) }))}
            selectedLayerId={state.printsLayerSelectedId}
            onSelectedLayerIdChange={(id) =>
              setState((prev) => ({ ...prev, printsLayerSelectedId: id }))
            }
            usePhoneStrips={isPhone}
          />
        );

      case 10:
        if ((state.importedGarment || garmentSvgType === 'tshirt') && !legacyLabelEditing) return <div className="space-y-4">
          <GarmentLabelsPanel labels={state.garmentLabels ?? []} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId}
            manualPlacement={Boolean(state.importedGarment)}
            tagView={garmentLabelTagView} onTagViewChange={setGarmentLabelTagView}
            layeredSleeves={Boolean(getGarmentAsset(garmentSelection['Sleeve length'] ?? '')?.displayName.startsWith('Layered Long Sleeve'))}
            onChange={garmentLabels => setState(prev => ({ ...prev, garmentLabels }))} />
          {state.labels.length > 0 && <button type="button" className="text-xs text-white/60 underline" onClick={() => setLegacyLabelEditing(true)}>Legacy flat label artwork</button>}
        </div>;
        return (
          <div className="space-y-4">
            {(state.importedGarment || garmentSvgType === 'tshirt') && <button type="button" className="text-xs text-white/60 underline" onClick={() => setLegacyLabelEditing(false)}>Labels &amp; Branding</button>}
            <LabelsPackagingStep
              subStep="label"
              elements={state.labels}
              onElementsChange={(labels) => setState((prev) => ({ ...prev, labels }))}
              notes={state.extraDetails.labels || ''}
              onNotesChange={(value) =>
                setState((prev) => ({
                  ...prev,
                  extraDetails: { ...prev.extraDetails, labels: value },
                }))
              }
              planValue={state.labelType ?? 'woven'}
              onPlanChange={(labelType) =>
                setState((prev) => ({
                  ...prev,
                  labelType,
                  labels: labelType === 'none' ? [] : prev.labels,
                  labelLayerSelectedId: labelType === 'none' ? null : prev.labelLayerSelectedId,
                }))
              }
              selectedLayerId={state.labelLayerSelectedId}
              onSelectedLayerIdChange={(id) =>
                setState((prev) => ({ ...prev, labelLayerSelectedId: id }))
              }
              previewBaseColor={state.labelColor ?? '#FFFFFF'}
              onPreviewBaseColorChange={(hex) =>
                setState((prev) => ({ ...prev, labelColor: hex }))
              }
              usePhoneStrips={isPhone}
            />
          </div>
        );

      case 11:
        return (
          <PackagingDesigner key={packagingValue.active} value={packagingValue} onChange={changePackaging}
            selectedId={state.packagingLayerSelectedId} onSelect={id => setState(prev => ({ ...prev, packagingLayerSelectedId: id }))}
            onBoundary={setPackagingBoundary} hasGarmentMeasurements={Object.values(state.measurements).some(values => Object.values(values).some(value => Number(value) > 0))}
            legacy={!state.packagingDesign && state.packaging.length > 0} />
        );

      case 12:
        return (
          <OrderQuantitiesStep
            plan={state.orderQuantities}
            onChange={(orderQuantities) => setState((prev) => ({ ...prev, orderQuantities }))}
          />
        );

      case 13:
        return (
          <div className="space-y-4">
            <div className="space-y-2.5 rounded-lg border border-[#171717] bg-white/5 p-4">
              <ReviewRow label="Garment Type" value={state.garmentType} />
              <ReviewRow label="Fit" value={state.fit || 'Not selected'} />
              <ReviewRow
                label="Measure in"
                value={state.measurementUnit === 'in' ? 'Inches' : 'Centimeters'}
              />
              <ReviewRow
                label="Colour"
                value={state.colors[0]?.hex || 'Not selected'}
                swatch={state.colors[0]?.hex}
              />
              <ReviewRow
                label="Fabric"
                value={fabricSummary || 'Not selected'}
              />
              {isGarmentSvgFlow && garmentSvgType ? (
                <>
                  {getGarmentSpecRows(garmentSvgType, garmentSelection).map((row) => (
                    <ReviewRow key={row.label} label={row.label} value={row.value} />
                  ))}
                </>
              ) : (
                <>
                  <ReviewRow
                    label="Neck"
                    value={state.neckType?.replace('-', ' ') || 'Not selected'}
                    hidden={shouldSkipStep(3)}
                  />
                  <ReviewRow
                    label="Sleeves"
                    value={
                      state.sleeveType
                        ? `${state.sleeveType}${state.sleeveLength ? ` (${state.sleeveLength})` : ''}`
                        : 'Not selected'
                    }
                    hidden={shouldSkipStep(4)}
                  />
                </>
              )}
              {state.garmentWash && <ReviewRow label="Wash & Finish" value={`${WASH_TYPES[state.garmentWash.type]} / ${state.garmentWash.intensity}%`} />}
              {state.fadingType ? (
                <ReviewRow label="Fading" value={state.fadingType.replace('-', ' ')} />
              ) : null}
              {state.stitchingType ? (
                <ReviewRow label="Stitching" value={state.stitchingType.replace('-', ' ')} />
              ) : null}
              {state.stitchingColor ? (
                <ReviewRow
                  label="Stitch / thread colour"
                  value={state.stitchingColor}
                  swatch={state.stitchingColor}
                />
              ) : null}
              {artworkForReview.length > 0
                ? artworkForReview.map((p, i) => (
                    <ReviewRow
                      key={p.id}
                      label={describeStudioArtwork(p)||`Print ${i + 1}`}
                      value={`${describePrintMethodLabel(p.printMethod)} · ${
                        describeStudioArtwork(p)
                      }`}
                    />
                  ))
                : null}
              <ReviewRow label="Neck label" value={formatPlanSummary('label', state.labelType)} />
              {state.labelColor ? (
                <ReviewRow label="Label colour" value={state.labelColor} swatch={state.labelColor} />
              ) : null}
              <ReviewRow
                label="Order quantities"
                value={
                  planHasAnyQuantity(state.orderQuantities)
                    ? formatOrderQuantitiesSummary(state.orderQuantities).join(' · ')
                    : 'Not set'
                }
              />
            </div>

            <PackagingReview design={state.packagingDesign || state.packagingType || state.packaging.length ? packagingDesign : undefined} />
            <div className="space-y-2">
              <Button
                onClick={() => setShowDownloadModal(true)}
                className="h-11 w-full bg-[#FF3B30] text-xs font-semibold hover:bg-[#FF3B30]/90"
              >
                <Download className="mr-1.5 h-3.5 w-3.5" />
                DOWNLOAD TECH PACK PDF
              </Button>
              <Button
                variant="outline"
                onClick={() => handleSave(true)}
                className="h-11 w-full border-white/20 text-xs !text-white hover:bg-white/10"
              >
                <Save className="mr-1.5 h-3.5 w-3.5" />
                SAVE AS DRAFT
              </Button>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const isPhone = layoutTier === 'phone';
  const previewZoomMax = isPhone ? PREVIEW_ZOOM_MAX_PHONE : PREVIEW_ZOOM_MAX;


  if (!product) return <PageLoadingFallback />;
  if (projectHydrating) return <PageLoadingFallback />;

  const reviewPresets=measurementPresetsFor(state);
  const productName=state.importedGarment?.manifest.garmentType.replace(/[-_]/g,' ').replace(/^./,letter=>letter.toUpperCase());
  // What was read from the upload, in place of the T-shirt options behind it.
  const productTypes=state.importedGarment&&(madeProduct?.kind==='top'||madeProduct?.kind==='dress')?importedConstructionTypes(state.importedGarment):{};
  const reviewMeasurementContent=<ReviewMeasurements oneSize={madeProduct?.oneSize} custom={state.customMeasurements} measurements={state.measurements} presets={reviewPresets} tolerances={state.measurementTolerances} unit={state.measurementUnit} notes={state.extraDetails.measurements}/>;
  const startFabric=FABRIC_LIBRARY.find(fabric=>fabric.id===state.fabricAssignments?.garmentDefault);
  const reviewConstructionRows=[...(state.torsoCrop?[{label:'Body length',value:`${state.torsoCrop}% shorter than base pattern; confirm finished measurement`}]:[]),...(state.importedGarment?(Object.keys(CONSTRUCTION_TYPE_LABELS) as ConstructionTypeField[]).filter(field=>productTypes[field]).map(field=>({label:CONSTRUCTION_TYPE_LABELS[field],value:productTypes[field]})):isGarmentSvgFlow&&garmentSvgType?getGarmentSpecRows(garmentSvgType,garmentSelection).filter(row=>!/^(fading|stitching)$/i.test(row.label)||!/^none$/i.test(String(row.value))):[{label:'Neck',value:state.neckType},{label:'Sleeves',value:state.sleeveType},{label:'Hem',value:state.hemType},{label:'Cuffs',value:state.cuffType}]),...(state.neckFinish&&!state.importedGarment?[{label:'Neck finish',value:NECK_FINISH_OPTIONS.find(option=>option.value===state.neckFinish)?.label??state.neckFinish}]:[]),...hemRegions.map(region=>{const hem=resolveHemSettings(state.tshirtHemStyles,region.id);return {label:region.name,value:[hem.construction==='distressed'?`Distressed edge · Unevenness ${hem.distressAmount??58}/100 · Tears ${hem.distressDepth??65}/100 · Fibres ${hem.frayAmount??75}/100`:region.adjustable?TSHIRT_HEM_OPTIONS.find(option=>option.value===hem.finish)?.label:'Native construction',hem.color?`Fabric ${hem.color}`:'',hem.stitchColor?`Stitch ${hem.stitchColor}`:''].filter(Boolean).join(' · ')}}),...(state.tshirtStitching||state.stitchingType?[{label:'Stitching',value:state.tshirtStitching?stitchingSummary(state.tshirtStitching):state.stitchingType!.replaceAll('-',' ')}]:[]),...(state.garmentWash?[{label:'Wash & finish',value:`${state.garmentWash.fades?.some(fade=>!fade.hidden)?`Placed fades: ${state.garmentWash.fades.filter(fade=>!fade.hidden).map(fade=>FADE_LOOKS[fade.look].name.toLowerCase()).join(', ')}. `:''}${state.garmentWash.type==='none'&&state.garmentWash.fades?.length?'':washSpecification(state.garmentWash)} ${state.garmentWash.specification?.notes??''} · ${state.garmentWash.specification?.confirmed?'Confirmed':'Needs review'}`}]:[]),...(state.panellingSeams?.length?[{label:'Panel seams',value:state.panellingSeams.filter(seam=>(seam.view??'front')==='front').length+' front · '+state.panellingSeams.filter(seam=>seam.view==='back').length+' back'+(state.panellingSeams.some(seam => seam.mirrorLinked ?? state.panellingMirror) ? ' · mirrored' : '')}]:[]),...(state.garmentDetails??[]).map(detail=>({label:detail.name,value:detail.buttonRow?buttonRowSummary(detail):`${detail.fill} · ${Math.round(detail.x*100)}%, ${Math.round(detail.y*100)}%`}))];
  const reviewGroups:ReviewGroup[]=[
   {id:'overview',title:'Garment & materials',description:madeProduct&&!madeProduct.hasFit?'Product details, fabric and colours':'Product details, fit, fabric and colours',Icon:Layers,content:<ReviewFacts rows={[{label:'Product',value:projectName},{label:'Garment',value:productName??state.garmentType},...(madeProduct&&!madeProduct.hasFit?[]:[{label:'Fit',value:madeProduct ? state.fit||'regular' : baselineHoodie ? garmentSelection.hoodieFit ?? 'boxy' : activeFit||state.fit}]),{label:'Fabric',value: [...new Set((fabricSummary||'').split(';').map(part=>part.includes(':')?part.slice(part.indexOf(':')+1).trim():part.trim()).filter(Boolean))].join(', ')},{label:'Fabric weight',value:state.gsm?state.gsm+' GSM':startFabric?startFabric.gsm+' GSM':null},...(!state.materialSpecs?.composition&&startFabric?[{label:'Composition',value:startFabric.composition}]:[]),...Object.entries(state.materialSpecs??{}).filter(([key,value])=>value&&key!=='swatchPhoto'&&key!=='ribPresetSnapshot'&&(!key.startsWith('blend')||key==='blendRecipe')).map(([key,value])=>({label:({composition:'Composition',blendRecipe:'Fabric recipe',finish:'Fabric finish',shrinkage:'Shrinkage',certifications:'Certifications',supplierReference:'Supplier reference'} as Record<string,string>)[key]??key.replace('colour:','Colour reference: ').replace('recipe:','Fabric recipe: '),value})),{label:'Colours',value:state.colors.length?<div className="review-list">{state.colors.map((color,index)=><span className="review-swatch" key={index}><i style={{background:color.hex}}/>{color.hex}{color.pantone?' · '+color.pantone:''}</span>)}</div>:null}]} />},
   {id:'measurements',title:'Fit & Measurements',description:'Current values, changes and manufacturing tolerances',Icon:Ruler,content:reviewMeasurementContent},
   {id:'construction',title:'Construction',description:madeProduct&&madeProduct.kind!=='top'&&madeProduct.kind!=='dress'?'Seams, edges and finishing':'Neckline, sleeves, hems and finishing',Icon:Scissors,content:<ReviewFacts rows={reviewConstructionRows}/>},
   {id:'artwork',title:'Artwork & Graphics',description:'Artwork, methods, colours and finishes',Icon:ImageIcon,content:<ArtworkReview elements={artworkForReview} onShow={()=>{setShowReviewDrawer(false);setRedesignSection('Artwork & Graphics')}}/>},
   {id:'labels',title:'Labels & Branding',description:'Label placement, dimensions and artwork',Icon:Tag,content:<><ReviewFacts rows={[{label:madeProduct&&madeProduct.kind!=='top'&&madeProduct.kind!=='dress'?'Label plan':'Neck label plan',value:formatPlanSummary('label',state.labelType)}]}/><div className="review-list">{(state.garmentLabels??[]).map(label=><div className="review-item" key={label.id}><h3>{label.brand||LABEL_CATEGORIES[label.category]}</h3><p>{LABEL_METHODS[label.method]} · {label.widthMm} × {label.heightMm} mm</p><p>{LABEL_POSITIONS[label.position]}</p>{labelWarnings(label).map(warning=><p key={warning}>{warning}</p>)}<button onClick={()=>void downloadLabelArtwork(label)}>Download label artwork</button></div>)}</div>{Boolean(state.garmentLabels?.length)&&<button onClick={()=>downloadLabelSpecs(state.garmentLabels!)}>Download label specifications</button>}</>},
   {id:'packaging',title:'Packaging & quantities',description:'Packaging specification and order plan',Icon:Package,content:<><PackagingReview design={state.packagingDesign||state.packagingType||state.packaging.length?packagingDesign:undefined}/><OrderQuantitiesSummary oneSize={madeProduct?.oneSize} plan={state.orderQuantities}/></>},
   {id:'references',title:'References & notes',description:'Reference file names and design instructions',Icon:FileCheck,content:<><ReviewFacts rows={[{label:'Reference files',value:state.referenceUploadFileNames||'No reference files selected'}]}/>{state.extraDetails.referenceUploadNotes&&<p className="review-note">{state.extraDetails.referenceUploadNotes}</p>}{Object.entries(state.pageReferences??{}).map(([key,entry])=><div className="review-note" key={key}><strong>{entry.title}</strong><p>{entry.files.map(f=>f.name).join(', ')||'No attachments'}</p>{entry.notes&&<p>{entry.notes}</p>}{entry.specification&&<p>{entry.specification}</p>}</div>)}{summaryStepNotes?<p className="review-note">{summaryStepNotes}</p>:<p className="review-empty">No additional design notes.</p>}</>}
  ];
  const previewSurfaceStyle: CSSProperties = {
    backgroundColor:
      '#FFFFFF',
    backgroundImage:
      'none',
    backgroundSize: previewBackground === 'transparent' ? '20px 20px' : 'auto',
    backgroundPosition: previewBackground === 'transparent' ? '0 0, 10px 10px' : '0 0',
  };

  const techPackSource=():import('../lib/techPack/spec').TechPackSource=>({state,projectName,garmentLabel:productName??(baselineTank?'Tank top':baselineSweatpants?'Trousers':({tshirt:'T-shirt',hoodie:'Hoodie',trousers:'Trousers',sweatshirt:'Sweatshirt'} as Record<string,string>)[state.garmentType]??state.garmentType),
            fitLabel:String(madeProduct?.hasFit?state.fit||'regular':baselineHoodie?garmentSelection.hoodieFit??'boxy':activeFit||state.fit||'regular'),
            parts:fabricParts.map(part=>({id:part.id,label:part.label,role:part.role,interior:part.interior,fabric:resolvePartFabric(state.fabricAssignments,part,fabricParts),colour:renderPartColors[part.id]})),
            constructionRows:reviewConstructionRows,measurementPresets:measurementPresetsFor(state),artwork:artworkForReview,
            packaging:state.packagingDesign||state.packagingType||state.packaging.length?packagingDesign:undefined,trousers:baselineSweatpants,hems:hemRegions,selection:garmentSelection});
  techPackSourceRef.current=techPackSource;
  const builderDialogs=<>
    {preparingOrder?<div className="order-preparing" role="status"><span aria-hidden="true"/><strong>Preparing your order</strong><p>Drawing the front, back and tech pack for the factory.</p></div>:null}
    {coverJob ? <Suspense fallback={null}><LazyBuilderCover job={coverJob} editing={state} /></Suspense> : null}
      {showDownloadModal && (<TechPackExportDialog
          source={techPackSource()}
          stored={state.techPackSettings}
          onSave={techPackSettings=>setState(prev=>({...prev,techPackSettings}))}
          onClose={()=>setShowDownloadModal(false)}
          artworkSvgs={async()=>{const {productionArtworkFiles}=await import('../lib/downloadProductionArtwork');return productionArtworkFiles(artworkForReview,projectName,artworkTools.unitsPerCm);}}
          onGoTo={section=>{setShowReviewDrawer(false);setRedesignSection(section==='Quantities'?'Order & quantities':section)}}
          realViewPhotos={loadRealViewPhotos}
          latestRealViewPhotos={latestRealViewPhotos}
          measurementGuide={captureMeasurementGuide}
          designShots={captureDesignShots}
        />
      )}

      {showReviewDrawer ? (<BuilderReview name={projectName} fit={madeProduct&&!madeProduct.hasFit?'':String(madeProduct?state.fit||'regular':baselineHoodie?garmentSelection.hoodieFit??'boxy':activeFit||state.fit||'Regular')} progress={progress} preview={<ProjectGarmentPreview garmentType={state.garmentType} state={state} view={showFront?'front':'back'} fill={false} className="h-full w-full"/>} groups={reviewGroups} onClose={()=>setShowReviewDrawer(false)} onExport={()=>{setShowReviewDrawer(false);setShowDownloadModal(true)}}/>
      ) : null}

      {showVersionHistory ? (<BuilderVersionHistory versions={versions} onClose={()=>setShowVersionHistory(false)} onSave={saveManualVersion} onRestore={restoreVersion} onRemove={removeVersion} formatDate={formatVersionDate} renderThumbnail={version=><VersionThumbnail state={version?.state??state} currentStep={version?.currentStep??currentStep} showFront={version?.showFront??showFront} light/>}/>) : null}
  </>;
    const title=measurementTool==='Core measurements'?'Fit & measurements':measurementTool==='Advanced sizing'?'All sizes':measurementTool==='Import measurements'?'Import a size chart':measurementTool;
    const neckCategory=garmentSvgType?getGarmentChoiceCategoriesForStep(garmentSvgType,3)[0]:undefined;
    const neckChoices=garmentSvgType&&neckCategory?[...getGarmentAssetsForFit(garmentSvgType,neckCategory,activeFit).map(asset=>({id:asset.id,name:garmentChoiceLabel(asset.displayName)})),...listCustomCollars(state.customCollar,state.customCollars).map(c=>({id:customCollarNeckId(c.id||'legacy'),name:c.displayName||'Uploaded collar'}))]:(neckOptions[state.garmentType]??[]).map(choice=>({id:choice.id,name:choice.name}));
    const selectedNeck=garmentSvgType&&neckCategory?activeCustomAssets(state,garmentSvgType,activeFit,garmentView).some(item=>item.definition.category==='collar')?'custom-upload':garmentSelection[neckCategory]:state.neckType;
    const washMainPart=fabricParts.find(p=>p.role==='body')??fabricParts[0];
    const washMainFabric=washMainPart?resolvePartFabric(state.fabricAssignments,washMainPart,fabricParts):undefined;
    const washPartOverride=washMainPart&&state.fabricAssignments?.assignments[washMainPart.id]&&state.fabricAssignments.assignments[washMainPart.id]!==state.fabricAssignments.garmentDefault;
    const washComposition=washMainPart&&state.materialSpecs?.['blendPart:'+washMainPart.id]?'':washPartOverride?washMainFabric?.composition??'':state.materialSpecs?.composition??washMainFabric?.composition??'';
    const washProcess=normaliseWashProcess(garmentWash);
    const washProcessAllowed=washAvailability(washProcess.type,washComposition).available;
    const referenceTitle=redesignSection==='Construction'?constructionTool:redesignSection==='Materials & Colour'?materialTool:redesignSection==='Fit & Measurements'?measurementTool:redesignSection;
    const referenceKey=referencePageKey(redesignSection,referenceTitle===redesignSection?undefined:referenceTitle);
    const referenceNoteKey=(redesignSection==='Construction'?({'Neck & Collar':'neck','Sleeves':'sleeves','Hem & Cuffs':'hem','Stitching':'stitching','Wash & Finish':'fading'} as Record<string,string>)[constructionTool]:redesignSection==='Materials & Colour'&&materialTool==='Fabric & colour'?'fabric':redesignSection==='Fit & Measurements'&&measurementTool==='Core measurements'?'measurements':undefined) as keyof BuilderState['extraDetails']|undefined;
    const packagingReferencePage=redesignSection==='Packaging';
    const washReferencePage=redesignSection==='Construction'&&constructionTool==='Wash & Finish';
    const legacyReferencePage=redesignSection==='Fit & Measurements'&&measurementTool==='Core measurements';
    const pageReferenceEntry:PageReferences=state.pageReferences?.[referenceKey]??{title:referenceTitle,files:washReferencePage?(state.garmentWash?.references??[]):legacyReferencePage?(state.referenceUploadFileNames??'').split(/[,\n]/).map(name=>name.trim()).filter(Boolean).map((name,i)=>({id:`legacy-${i}`,name})):[],notes:legacyReferencePage?state.extraDetails.referenceUploadNotes??'':'',specification:packagingReferencePage?packagingDesign.notes||state.extraDetails.packaging||'':washReferencePage?state.garmentWash?.specification?.notes??state.extraDetails.fading??'':referenceNoteKey?state.extraDetails[referenceNoteKey]??'':'',confirmed:washReferencePage?state.garmentWash?.specification?.confirmed:false};
    const changePageReferences=(entry:PageReferences)=>setState(prev=>({...prev,pageReferences:updatePageReferences(prev.pageReferences,referenceKey,entry),...(referenceNoteKey?{extraDetails:{...prev.extraDetails,[referenceNoteKey]:entry.specification}}:{}),...(packagingReferencePage?{packagingDesign:{...packagingValue,designs:{...packagingValue.designs,[packagingValue.active]:{...packagingDesign,notes:entry.specification}}}}:{}),...(washReferencePage?{garmentWash:{...normaliseWashProcess(prev.garmentWash??defaultGarmentWash()),references:entry.files.filter(f=>f.src?.startsWith('data:image/')).map(f=>({id:f.id,name:f.name,src:f.src!})),specification:{notes:entry.specification,confirmed:entry.confirmed??false}}}:{})}));
    const neckPart=fabricParts.find(part=>part.role==='neck'),neckFabric=neckPart?resolvePartFabric(state.fabricAssignments,neckPart,fabricParts):undefined;
    const neckSize=state.measurementGrading?.baseSize??'m';
    const neckValue=(id:string)=>{const value=Number(state.measurements[id]?.[neckSize]??reviewPresets?.[id]?.[neckSize]);return Number.isFinite(value)?(state.measurementUnit==='in'?value/2.54:value).toFixed(1):'—'};
    const sleeveCategory=garmentSvgType?getGarmentChoiceCategoriesForStep(garmentSvgType,4)[0]:undefined;
    const sleeveChoices=garmentSvgType&&sleeveCategory?getGarmentAssetsForFit(garmentSvgType,sleeveCategory,activeFit).map(a=>({id:a.id,name:garmentChoiceLabel(a.displayName).replace('Cap Sleeve','Cap sleeve').replace('Layered Long Sleeve','Layered long sleeve').replace('Longer short sleeve','Extended short sleeve')})):sleeveTypeOptions.map(c=>({id:c.id,name:c.name}));
    const sleeveInspector=<SleeveConstructionInspector sleeveless={tshirtSleeveless} choices={sleeveChoices} selected={garmentSvgType&&sleeveCategory?activeCustomAssets(state,garmentSvgType,activeFit,garmentView).some(a=>a.definition.category==='sleeve')?'':garmentSelection[sleeveCategory]??'':state.sleeveType} onSelect={id=>{if(!garmentSvgType||!sleeveCategory){setState(prev=>({...prev,sleeveType:id}));return}setState(prev=>({...prev,customAssetInstances:Object.fromEntries(Object.entries(prev.customAssetInstances??{}).filter(([,instance])=>instance.view!==garmentView||prev.customAssets?.find(a=>a.id===instance.definitionId)?.category!=='sleeve')),tshirtAssetSelection:applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,activeFit),...prev.tshirtAssetSelection,[sleeveCategory]:id},activeFit)}))}} customControls={renderCustomAssets('sleeve',true)} finish={state.tshirtHemStyles?.editing?.regions?.sleeveHemLeft?.finish??state.tshirtHemStyles?.sleeve??'normal'} onFinish={finish=>setState(prev=>({...prev,tshirtHemStyles:{...prev.tshirtHemStyles,sleeve:finish,editing:{...prev.tshirtHemStyles?.editing,regions:{...prev.tshirtHemStyles?.editing?.regions,sleeveHemLeft:{...prev.tshirtHemStyles?.editing?.regions?.sleeveHemLeft,finish,construction:finish==='none'?'raw':finish==='ribbed'?'rib':'single-fold',...(prev.tshirtHemStyles?.editing?.regions?.sleeveHemLeft?.construction==='binding'?{depthCm:2.5}:{} )},sleeveHemRight:{...prev.tshirtHemStyles?.editing?.regions?.sleeveHemRight,finish,construction:finish==='none'?'raw':finish==='ribbed'?'rib':'single-fold',...(prev.tshirtHemStyles?.editing?.regions?.sleeveHemRight?.construction==='binding'?{depthCm:2.5}:{} )}}}}}))} notes={state.extraDetails.sleeves??''} onNotes={sleeves=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,sleeves}}))} length={neckValue('sleeveLength')} opening={neckValue('sleeveOpening')} armhole={neckValue('armhole')} unit={state.measurementUnit} size={neckSize} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId(tshirtSleeveless?'armhole':'sleeveLength');setShowMeasurementGuides(true)}} onMaterials={()=>{setTshirtLayerSelectedId('sleeveLeft' as GarmentLayerId);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} closeUp={neckCloseUp} onCloseUp={()=>setNeckCloseUp(v=>!v)}/>;
    const selectHemPart=(id:string)=>{const mapped=id==='base'?'bodyHem':id.startsWith('underSleeve')?id.replace('underSleeve','underlayerHem'):id.startsWith('sleeve')&&!id.startsWith('sleeveHem')?id.replace('sleeve','sleeveHem'):id;if(hemRegions.some(r=>r.id===mapped))setHemRegion(mapped)};
    const hemFinish = baselineHoodie ? resolveHoodieFinish(garmentSelection, state.tshirtHemStyles, activeHemRegion)
      : resolveHemSettings(state.tshirtHemStyles, activeHemRegion);
    // Every part that shows ribs: ribs drawn by its construction, or a rib fabric.
    const drawnRibs=(part:(typeof fabricParts)[number])=>!state.importedGarment&&Boolean(baselineTank?{neck:garmentSelection.tankNeckFinish??'rib',armholeLeft:garmentSelection.tankLeftFinish,armholeRight:garmentSelection.tankRightFinish,bodyHem:garmentSelection.tankHem}[part.id]==='rib'
      :baselineSweatpants?(part.id==='waistband'?garmentSelection.pantsWaist==='rib':/^(bodyHem|trouserCuffRight)$/.test(part.id)&&sweatpantsBlock(garmentSelection).hem==='rib')
      :baselineHoodie?hemRegions.some(region=>region.id===part.id)&&resolveHoodieFinish(garmentSelection,state.tshirtHemStyles,part.id).finish==='ribbed'
      :garmentSvgType==='tshirt'&&(part.id==='neck'?(state.neckFinish??'ribbed')==='ribbed':/hem/i.test(part.id)&&resolveHemSettings(state.tshirtHemStyles,part.id).finish==='ribbed'));
    const ribbedPartIds=fabricParts.filter(part=>!part.interior&&(drawnRibs(part)||resolvePartFabric(state.fabricAssignments,part,fabricParts)?.category==='Rib')).map(part=>part.id);
    // Neckbands, cuffs, hems and waistbands set their rib width on their own Construction page. Only the garment's ribbed panels set it with the fabric.
    const importedRibIds=(categories:string[])=>{
      const own=new Set((state.importedGarment?.parts??[]).filter(part=>part.builderCategory&&categories.includes(part.builderCategory)).map(part=>part.id));
      return fabricParts.filter(part=>own.has(part.id)||own.has(part.parentId??'')).map(part=>part.id);
    };
    const ribBandIds=new Set(state.importedGarment?importedRibIds(['neck-hood','hem-cuffs']):fabricParts.filter(part=>drawnRibs(part)||['neck','cuff','cuffs','hem','waistband'].includes(part.role)||/^(neck|armhole(Left|Right)|bodyHem|trouserCuffRight|waistband)$/.test(part.id)).map(part=>part.id));
    const ribbedPanelIds=ribbedPartIds.filter(id=>!ribBandIds.has(id));
    const ribWidthFor=(ids:string[],label:string,alone=false)=>{
      const linked=fabricParts.filter(part=>ids.includes(part.id)||!alone&&part.group&&!state.fabricAssignments?.unlinkedGroups?.includes(part.group)&&fabricParts.some(other=>ids.includes(other.id)&&other.group===part.group)).map(part=>part.id).filter(id=>ribbedPartIds.includes(id));
      return <div className="materials-editor"><RibWidthControl label={label} partIds={linked} widths={state.fabricAssignments?.ribWidths} onChange={pitch=>setState(prev=>({...prev,fabricAssignments:setRibWidth(prev.fabricAssignments,linked,pitch)}))}/></div>;
    };
    const neckInspector=<NeckConstructionInspector ribWidth={garmentSvgType==='tshirt'&&(state.neckFinish??'ribbed')!=='ribbed'?undefined:ribWidthFor(fabricParts.filter(part=>part.role==='neck').map(part=>part.id),'Neckband')} choices={neckChoices} selected={selectedNeck??''} onSelect={assetId=>{if(!garmentSvgType||!neckCategory){setState(prev=>({...prev,neckType:assetId}));return}setState(prev=>({...prev,customAssetInstances:Object.fromEntries(Object.entries(prev.customAssetInstances??{}).filter(([,instance])=>{const asset=prev.customAssets?.find(item=>item.id===instance.definitionId);return instance.view!==garmentView||!asset||asset.category!=='collar'})),neckFinish:prev.neckFinish==='raw'&&/polo/i.test(getGarmentAsset(assetId)?.displayName??'')?'clean':prev.neckFinish,tshirtAssetSelection:applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,activeFit),...prev.tshirtAssetSelection,[neckCategory]:assetId},activeFit)}))}} finish={state.neckFinish??'ribbed'} onFinish={neckFinish=>setState(prev=>({...prev,neckFinish}))} canFinish={garmentSvgType==='tshirt'} customSupported={Boolean(renderCustomAssets('collar',true))} customControls={renderCustomAssets('collar', true)} notes={state.extraDetails.neck??''} onNotes={neck=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,neck}}))} opening={neckValue('neckOpening')} drop={neckValue('neckDrop')} size={neckSize} unit={state.measurementUnit} fabricId={neckFabric?.id} fabricName={neckFabric?.name??'Body fabric'} colour={neckPart?renderPartColors[neckPart.id]??primaryColor:primaryColor} onMaterials={()=>{setTshirtLayerSelectedId((neckPart?.id??null) as GarmentLayerId|null);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId('neckOpening');setShowMeasurementGuides(true)}} closeUp={neckCloseUp} onCloseUp={()=>setNeckCloseUp(v=>!v)}/>;
    const hemUsesParentMaterial = hemFinish.finish === 'none' || hemFinish.construction === 'elasticated' || hemFinish.construction === 'adjustable' ||
      (baselineHoodie && activeHemRegion === 'bodyHem' && hemFinish.finish !== 'ribbed');
    // The rib width follows the hems being edited, and only those finished with a rib band.
    const hemsInHand=baselineHoodie&&activeHemRegion==='bodyHem'||state.tshirtHemStyles?.editing?.applyAll===false?[activeHemRegion]:hemRegions.map(region=>region.id).filter(id=>!baselineHoodie||id!=='bodyHem');
    const hemInspector=<HemConstructionInspector ribWidth={hemFinish.finish==='ribbed'?ribWidthFor(hemsInHand,hemsInHand.length===1?hemRegions.find(region=>region.id===activeHemRegion)?.name??'Hem':baselineHoodie?'Both cuffs':'Ribbed hems & cuffs',true):undefined} hoodie={baselineHoodie ? garmentSelection : undefined} defaultCuffOpening={baselineHoodie ? hoodieFitBlock(garmentSelection.hoodieFit).measurements[6] : undefined} onEditDistress={()=>{setHemWearRequest(n=>n+1);setState(prev=>({...prev,printsLayerSelectedId:null}));artworkTools.setPanel('distress');artworkTools.setTool('select');setRedesignSection('Artwork & Graphics')}} regions={hemRegions} styles={state.tshirtHemStyles} selectedId={activeHemRegion} onSelect={setHemRegion} onChange={tshirtHemStyles=>setState(prev=>({...prev,tshirtHemStyles}))} closeUp={hemCloseUp} onCloseUp={()=>setHemCloseUp(v=>!v)} unit={state.measurementUnit} partMap={<MaterialPartDiagram semanticPanels={panellingPanels} view={garmentView} tshirt={garmentSvgType==='tshirt'&&!state.importedGarment} fit={activeFit} neckFinish={state.neckFinish} hemStyles={state.tshirtHemStyles} layers={hemLayers} parts={fabricParts} selectedIds={state.tshirtHemStyles?.editing?.applyAll!==false&&(!baselineHoodie||activeHemRegion!=='bodyHem')?hemRegions.filter(r=>!baselineHoodie||r.id!=='bodyHem').map(r=>r.id):[activeHemRegion]} onSelect={selectHemPart}/>} colour={renderPartColors[activeHemRegion]??primaryColor} stitchColour={state.stitchingColor??'#B0B0B0'} notes={state.extraDetails.hem??''} onNotes={hem=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,hem}}))} onMaterials={()=>{setTshirtLayerSelectedId((hemUsesParentMaterial?(activeHemRegion==='bodyHem'?'base':activeHemRegion.replace('underlayerHem','underSleeve').replace('sleeveHem','sleeve')):activeHemRegion) as GarmentLayerId);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId(activeHemRegion==='bodyHem'?'hemWidth':'sleeveOpening');setShowMeasurementGuides(true)}}/>;
    const studioArtwork = artworkForReview;
    const studioChange = (elements:StudioDesignElement[], selectedId?:string,options?:{transient?:boolean}) => (options?.transient?_setStateRaw:setState)(prev=>{const base=resolveBaseStudioArtwork(prev),shown=resolveStudioArtwork(prev);return{...prev,studioArtwork:elements.map(element=>refreshArtworkSlots(restoreArtworkSource(element,base.find(item=>item.id===element.id),shown.find(item=>item.id===element.id)))),...(selectedId !== undefined ? {printsLayerSelectedId:selectedId} : {})}});
    const studioSelect = (id:string|null) => {
      // Selecting one of several picked prints keeps them all picked.
      artworkTools.setSelectionIds(ids=>id?ids.includes(id)?ids:[id]:[]);
      if (id) {
        const element=resolveBaseStudioArtwork(stateRef.current).find(item=>item.id===id);
        if(element){artworkTools.setPanel(element.type==='pattern'?'patterns':element.type==='text'?'text':element.type==='shape'||element.type==='customArea'?'shapes':element.type==='drawing'?'brush':element.type==='distress'?'distress':'upload');artworkTools.setTool('select');}
      }
      setState(prev=>({...prev,printsLayerSelectedId:id}));
    };
    const selectPreviewArtwork=(id:string,view: 'front'|'back'=garmentView)=>{
      const element=studioArtwork.find(item=>item.id===id);if(!element)return;
      artworkTools.setPanel(element.type==='text'?'text':element.type==='pattern'?'patterns':element.type==='shape'||element.type==='customArea'?'shapes':element.type==='distress'||element.id.includes('distress')?'distress':element.type==='drawing'?'brush':'upload');
      artworkTools.setTool('select');setShowFront(view==='front');studioSelect(id);setRedesignSection('Artwork & Graphics');
    };

    const continueOrderToDelivery = () => {
      if ((importParam(searchParams) || state.importedGarment) && (!state.importedGarment?.accepted || !canAcceptImportedConstruction(state.importedGarment))) { toast.error('Review and accept the imported construction before continuing.'); return; }
      if (!isSampleQuantityValid(state.orderQuantities)) { toast.error(sampleValidationMessage(state.orderQuantities)); return; }
      const mismatch = state.orderQuantities.bulkRuns.some(run => run.targetTotal != null && run.targetTotal !== Object.values(run.bySize).reduce((sum, value) => sum + value, 0));
      if (mismatch) { toast.error('Match each bulk size split to its quote quantity before continuing.'); return; }
      void goToDelivery(projectName);
    };
    // Preview state is presentation-only. All inspectors, autosave and history keep using state.
    const displayState=state;
    const displayPrimary=displayState.colors[0]?.hex??primaryColor;
    const displayPartColors=displayState===state?renderPartColors:resolveGarmentColours(fabricParts,displayPrimary,{
      ...(displayState.neckTrimColor?{neck:displayState.neckTrimColor}:{}),
      ...(displayState.sleeveTrimColor?{sleeve:displayState.sleeveTrimColor,sleeveLeft:displayState.sleeveTrimColor,sleeveRight:displayState.sleeveTrimColor}:{}),
      ...(displayState.cuffTrimColor?{sleeveHemLeft:displayState.cuffTrimColor,sleeveHemRight:displayState.cuffTrimColor}:{}),
      ...panellingEffectiveColours,...displayState.partColors,
    },displayState.colourDefaults);
    const comparingSizes = redesignSection === 'Fit & Measurements' && measurementTool === 'Advanced sizing' && state.measurementGrading?.compare?.enabled;
    const hoodieFrame = hoodieDrawingFrameForFit(activeFit, garmentSelection.hoodieStyle === 'crewneck');
    const canvasDrawingBounds = comparingSizes ? redesignDrawingBounds
      : baselineTank ? tankDrawingFrame() : baselineSweatpants ? {left:300,right:700,top:150,bottom:720} : baselineHoodie ? hoodieFrame
        : garmentSvgType === 'tshirt' && !state.importedGarment ? tshirtDrawingFrameForFit(activeFit)
          : redesignDrawingBounds;
    const garmentZoomBaseline = baselineHoodie ? 1.26 * .9
      : garmentSvgType === 'tshirt' && !state.importedGarment ? 1.26 : 1;
    const tankConstructionNote = constructionTool === 'Neck & Collar' ? 'neck' : constructionTool === 'Sleeves' ? 'sleeves' : 'hem';
    const changeTankConstruction=(patch:GarmentAssetSelection)=>setState(prev=>({...prev,tshirtAssetSelection:{...prev.tshirtAssetSelection,...patch},measurements:Object.fromEntries(Object.entries(prev.measurements).filter(([id])=>!((patch.tankNeck&&id==='neckDrop')||(patch.tankType&&['shoulderWidth','armhole','backNeckDrop'].includes(id))||(patch.tankLength&&id==='bodyLength')||(patch.tankArmhole&&id==='armhole'))))}));
    const changeTrouserConstruction=(patch:GarmentAssetSelection)=>setState(prev=>{const selection={...garmentSelection,...patch};const presets=sweatpantsMeasurementPresets(selection,prev.fit);return {...prev,tshirtAssetSelection:selection,...(patch.pantsHem&&patch.pantsHem!==garmentSelection.pantsHem?{measurements:{...prev.measurements,legOpening:presets.legOpening,cuffOpening:presets.cuffOpening??{}}}:patch.pantsShortLeg&&patch.pantsShortLeg!==garmentSelection.pantsShortLeg?{measurements:{...prev.measurements,legOpening:presets.legOpening}}:patch.pantsLeg&&patch.pantsLeg!==garmentSelection.pantsLeg?{measurements:{...prev.measurements,knee:presets.knee??{},legOpening:presets.legOpening,cuffOpening:presets.cuffOpening??{}}}:{})}});
    const sharedInspector=redesignSection==='Order & quantities'?<OrderRequestInspector oneSize={madeProduct?.oneSize} selectedRunId={orderRunId} onRunChange={setOrderRunId} plan={state.orderQuantities} onChange={orderQuantities=>setState(prev=>({...prev,orderQuantities}))} onContinue={continueOrderToDelivery}/>:redesignSection==='Artwork & Graphics'?<PrintDesignInspector hemWear={{region:hemRegion,regionIds:stitchingLayers.filter(l=>/^(bodyHem|sleeveHem(?:Left|Right)|underlayerHem(?:Left|Right)|trouserCuffRight|waistband)$/.test(l.id)).map(l=>l.id),styles:state.tshirtHemStyles,update:tshirtHemStyles=>setState(prev=>({...prev,tshirtHemStyles})),request:hemWearRequest,onHem:()=>{setRedesignSection('Construction');setConstructionTool('Hem & Cuffs');setHemRegion('bodyHem')}}} elements={studioArtwork} onChange={studioChange} selectedId={state.printsLayerSelectedId} onSelect={studioSelect} side={showFront?'front':'back'}/>:redesignSection==='Materials & Colour'?<MaterialsInspector productType={state.importedGarment?productWord:undefined} ribbedPanelIds={ribbedPanelIds} tankTop={baselineTank} constructionColours={baselineSweatpants&&garmentSelection.pantsFly!=='none'&&<details open className="material-section-disclosure"><summary>Construction colours</summary><label className="preset-construction-colour">Front fly seam <span>{(state.partColors?.frontRiseSeam??'#202020').toUpperCase()}<input type="color" aria-label="Front fly seam colour" value={state.partColors?.frontRiseSeam??'#202020'} onChange={event=>applyMaterialDrop('frontRiseSeam',{kind:'colour',colour:event.currentTarget.value},false)}/></span></label></details>} activeView={garmentView} deletablePartIds={[...panellingFitRegions.filter(panel=>panel.seamIds.length>0).map(panel=>panel.id),...fabricParts.filter(part=>uploadedPanelKey(state,customAssetGarment,customAssetFit,garmentView,part.id)).map(part=>part.id)]} onDeletePart={id=>{if(!removeUploadedPanel(id))deletePanellingPanel(id)}} removedParts={removedPanels} onRestorePart={key=>setState(previous=>({...previous,removedUploadPanels:(previous.removedUploadPanels??[]).filter(item=>item!==key)}))} state={{...state,colors:state.colors.length?state.colors:[{hex:primaryColor,pantone:''}],partColors:{...panellingEffectiveColours,...state.partColors}}} parts={fabricParts} partMap={<MaterialPartDiagram semanticPanels={panellingPanels} view={garmentView} tshirt={garmentSvgType==='tshirt'&&!state.importedGarment} fit={activeFit} neckFinish={state.neckFinish} hemStyles={state.tshirtHemStyles} layers={resolveGarmentLayers({customAssetState:state,garmentType:garmentSvgType??'tshirt',view:garmentView,selection:garmentSelection,fit:activeFit,tshirtHemStyles:state.tshirtHemStyles,neckFinish:state.neckFinish,customCollar:state.customCollar,customCollars:state.customCollars})} parts={fabricParts} selectedIds={tshirtLayerSelectedId?materialGroupFor(tshirtLayerSelectedId)?.group&&!state.fabricAssignments?.unlinkedGroups?.includes(materialGroupFor(tshirtLayerSelectedId)!.group!)?materialGroupFor(tshirtLayerSelectedId)!.partIds:[tshirtLayerSelectedId]:[]} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId)}/>} tool={materialTool} onTool={tool=>{setMaterialTool(tool);setMaterialBrush(null)}} onChange={patch=>{if('activeColourwayId' in patch)setMaterialBrush(null);setState(prev=>({...prev,...patch}))}} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onApply={applyMaterialDrop} onBrush={setMaterialBrush} garmentType={state.garmentType} notes={state.extraDetails.fabric??''} onNotes={fabric=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,fabric}}))} technical={technicalView} onTechnical={setTechnicalView}/>:redesignSection==='Construction'&&constructionTool==='Seams & panelling'?<PanellingStudioInspector zipSeamIds={panellingSeams.filter(seam=>(state.garmentDetails??[]).some(detail=>zipBelongsToSeam(detail,seam,garmentView))).map(seam=>seam.id)} onRemoveZip={seam=>setState(previous=>({...previous,garmentDetails:(previous.garmentDetails??[]).filter(detail=>!zipBelongsToSeam(detail,seam,garmentView))}))} onStitching={()=>{setRedesignSection('Construction');setConstructionTool('Stitching')}} onShoulders={()=>{setRedesignSection('Fit & Measurements')}} onZip={seam=>{const a=seam.anchors[0],b=seam.anchors.at(-1);if(a&&b)createPanelZip(seam.id,[a.x,a.y],[b.x,b.y],seam.anchors)}} onSeamChange={(id,patch)=>updatePanellingSeams(panellingSeams.map(seam=>seam.id===id?{...seam,...patch}:seam))} onSeams={updatePanellingSeams} boundaries={panellingBoundaries} names={panellingPartNames} baseColour={renderPartColors.base??primaryColor} cmPerUnit={panellingCmPerUnit} unit={state.measurementUnit==='in'?'in':'cm'} drawMode={panellingDrawMode} onDrawMode={mode=>{panellingCanvasRef.current?.cancel();setPanellingDrawMode(mode)}} shape={panellingShape} onShape={setPanellingShape} onRun={action=>panellingCanvasRef.current?.run(action)} onOpening={setPanelOpenings} onHintPanel={setPanellingHint} onRenamePanel={(id,name)=>setState(prev=>({...prev,panellingNames:{...prev.panellingNames,[id]:name}}))} onFabric={id=>{setTshirtLayerSelectedId(id as GarmentLayerId);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} onColours={colours=>setState(prev=>({...prev,panellingPanelColours:{...prev.panellingPanelColours,...colours},partColors:{...prev.partColors,...colours}}))} onCopySide={state.importedGarment&&!state.importedGarment.parts.some(part=>part.view!==garmentView)?undefined:()=>{const to=garmentView==='front'?'back':'front';setPanellingCopy({seams:panellingSeams,panels:panellingPanels,to});setPanellingSelection(null);setSelectedPanelId(null);setShowFront(to==='front')}} supported={garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(state.importedGarment)} view={garmentView} tool={panellingTool==='pen'?'pen':'select'} mirror={mirrorNewSeam} panels={panellingPanels} seams={panellingSeams} selectedPanelId={selectedPanelId} selection={panellingSelection} drawing={panellingDraftPointCount>0} panelColours={{...panellingEffectiveColours,...state.partColors}} onDeletePanel={deletePanellingPanel} onTool={tool=>{setPanellingTool(tool);setPanellingEditAction('reshape');if(tool==='pen')setPanellingSelection(null)}} onMirror={setMirrorNewSeam} onFinish={()=>panellingCanvasRef.current?.finish()} onCancel={()=>panellingCanvasRef.current?.cancel()} onUndo={()=>panellingCanvasRef.current?.undo()} onPanel={id=>{setSelectedPanelId(id);if(id)setPanellingSelection(null)}} onColour={(id,colour)=>setState(prev=>({...prev,panellingPanelColours:{...prev.panellingPanelColours,[id]:colour},partColors:{...prev.partColors,[id]:colour}}))}/>:redesignSection==='Construction'&&baselineTank&&['Neck & Collar','Sleeves','Hem & Cuffs'].includes(constructionTool)?<TankConstructionInspector ribWidth={constructionTool==='Sleeves'?undefined:ribWidthFor(constructionTool==='Hem & Cuffs'?['bodyHem']:['neck','armholeLeft','armholeRight'],constructionTool==='Hem & Cuffs'?'Hem band':'Neck & armholes')} unit={state.measurementUnit}
      closeUp={constructionTool==='Hem & Cuffs'?hemCloseUp:neckCloseUp}
      onCloseUp={constructionTool==='Neck & Collar'&&garmentSelection.tankNeckFinish!=='raw'?()=>setNeckCloseUp(value=>!value):constructionTool==='Hem & Cuffs'?()=>setHemCloseUp(value=>!value):undefined}
      onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements')}}
      onMaterials={()=>{
        const preferred=tankConstructionNote==='neck'?'neck':tankConstructionNote==='hem'?'bodyHem':'base';
        setTshirtLayerSelectedId((fabricParts.some(part=>part.id===preferred)?preferred:'base') as GarmentLayerId);
        setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour');
      }}
      notes={state.extraDetails[tankConstructionNote]??''}
      onNotes={value=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,[tankConstructionNote]:value}}))}
      hemColour={{value:renderPartColors.bodyHem??primaryColor,
        onChange:colour=>applyMaterialDrop('bodyHem',{kind:'colour',colour},false),
        onMatchBody:()=>applyMaterialDrop('bodyHem',{kind:'colour',colour:renderPartColors.base??primaryColor},false)}}
      customUpload={constructionTool==='Neck & Collar'?renderCustomAssets('collar',true):undefined} fit={activeFit} section={constructionTool==='Neck & Collar'?'openings':constructionTool==='Sleeves'?'body':'hem'} selection={garmentSelection} onChange={changeTankConstruction}/>:redesignSection==='Construction'&&baselineSweatpants&&['Neck & Collar','Sleeves','Hem & Cuffs'].includes(constructionTool)?<TrouserConstructionInspector ribWidth={constructionTool==='Sleeves'?undefined:ribWidthFor(constructionTool==='Hem & Cuffs'?['bodyHem','trouserCuffRight']:['waistband'],constructionTool==='Hem & Cuffs'?'Cuffs':'Waistband')} unit={state.measurementUnit}
      waistHeight={state.measurements.waistbandHeight?.[baseSize(state.measurementGrading)]}
      onWaistHeight={cm=>setState(prev=>editMeasurement(prev,measurementPresetsFor(prev),'waistbandHeight',baseSize(prev.measurementGrading),String(cm)))}
      onFlyMaterials={()=>{setShowFront(true);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}}
      section={constructionTool==='Neck & Collar'?'waist':constructionTool==='Sleeves'?'leg':'hem'} selection={garmentSelection} onChange={changeTrouserConstruction} onMaterials={()=>{setRedesignSection('Materials & Colour');setMaterialTool('Part materials');setTshirtLayerSelectedId((constructionTool==='Neck & Collar'?'waistband':constructionTool==='Sleeves'?'base':'bodyHem') as GarmentLayerId)}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements')}} notes={state.extraDetails[constructionTool==='Neck & Collar'?'neck':constructionTool==='Sleeves'?'sleeves':'hem']??''} onNotes={value=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,[constructionTool==='Neck & Collar'?'neck':constructionTool==='Sleeves'?'sleeves':'hem']:value}}))}/>:redesignSection==='Construction'&&constructionTool==='Neck & Collar'?neckInspector:redesignSection==='Construction'&&constructionTool==='Sleeves'?sleeveInspector:redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?hemInspector:redesignSection==='Construction'&&constructionTool==='Stitching'?<StitchingInspector layers={stitchingLayers} settings={state.tshirtStitching} hems={state.tshirtHemStyles} region={stitchRegion} onRegion={setStitchRegion} closeUp={stitchCloseUp} onCloseUp={setStitchCloseUp} drawn={registrationLayers} partColors={state.partColors} fabric={state.partColors?.base??primaryColor} lineState={{lineId:stitchLineId,onLine:setStitchLineId,drawing:stitchDrawing,onDrawing:mode=>{setStitchDrawing(mode);if(mode)setStitchLineId(null)}}} color={state.partColors?.stitching??state.stitchingColor??'#B0B0B0'} onChange={tshirtStitching=>setState(prev=>({...prev,tshirtStitching}))}/>:redesignSection==='Construction'&&constructionTool==='Wash & Finish'?<WashConstructionInspector layers={registrationLayers} partColors={state.partColors} wash={washProcess} composition={washComposition} onChange={changeWash} view={garmentView} tool={washTool} onToolChange={setWashTool} painting={washPainting} onPainting={setWashPainting} fadeId={fadeId} onFade={setFadeId} kind={baselineSweatpants||(productProfile(state.importedGarment)?.kind??'top')==='trousers'?'trousers':fabricParts.some(p=>/^hood/.test(p.id))?'hoodie':'top'} onShowWash={setShowWash} colour={primaryColor} panelOptions={fabricParts.filter(p=>!p.interior).map(({id,label})=>({id,label}))}/>:redesignSection==='Construction'&&constructionTool==='Details & trims'?<div className="materials-editor details-trims-editor"><header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Details &amp; trims</h2><p>Add a detail, then refine its placement and finish.</p></header>{renderStepContent(6)}</div>:redesignSection==='Labels & Branding'?<LabelsInspector trousers={baselineSweatpants} onUpload={()=>setLabelCloseUpRequest(n=>n+1)} labels={state.garmentLabels??[]} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId} onChange={garmentLabels=>setState(prev=>({...prev,garmentLabels}))} manual={Boolean(state.importedGarment)}/>:redesignSection==='Packaging'?<PackagingStudioInspector value={packagingValue} onChange={changePackaging} selectedId={state.packagingLayerSelectedId} onSelect={id=>setState(prev=>({...prev,packagingLayerSelectedId:id}))} onBoundary={setPackagingBoundary}/>:redesignSection!=='Fit & Measurements'?<BuilderPlaceholder section={redesignSection} detail={redesignSection==='Construction'?constructionTool:undefined}/>:<>

      <InspectorHeading eyebrow="FIT STUDIO" title={title} description={measurementTool==='Core measurements'?'Type a number, or drag it on the garment.':measurementTool==='Advanced sizing'?'Every size, how they step, and how much each may vary.':undefined}/>

      {(!networkOnline||saveError)&&<div role="alert" className="builder-tool-notice"><p>{!networkOnline?'Offline. Reconnect to sync your draft.':'Your last save needs attention.'}</p><button className="builder-link" onClick={()=>handleSave(false)}>Retry save</button></div>}
      {measurementTool==='Core measurements'||measurementTool==='Advanced sizing'?<>            <MeasurementsStep measurementPresets={reviewPresets} shoulderControls={<>{baselineTank&&<TankControls fit={activeFit} section="fit" selection={garmentSelection} onChange={patch=>setState(prev=>({...prev,tshirtAssetSelection:{...prev.tshirtAssetSelection,...patch},measurements:Object.fromEntries(Object.entries(prev.measurements).filter(([id])=>id!=='bodyLength'))}))}/>}{baselineSweatpants&&<SweatpantsControls section="fit" selection={garmentSelection} onChange={patch=>setState(prev=>{const selection={...garmentSelection,...patch};const presets=sweatpantsMeasurementPresets(selection,prev.fit);return {...prev,tshirtAssetSelection:selection,...(patch.pantsLength||'pantsShortLengthAdjust' in patch||'pantsFullLengthAdjust' in patch?{measurements:{...prev.measurements,inseam:presets.inseam,outseam:presets.outseam,...(patch.pantsLength?{legOpening:presets.legOpening,cuffOpening:presets.cuffOpening??{}}:{})}}:{})}})}/>}{baselineHoodie && !hoodieSleeveless ? <details className="sweatpants-choice shoulder-construction-picker cx" open>
                <summary><span>Shoulder construction<small>{({original:'Set-in',saddle:'Saddle','drop-shoulder':'Drop shoulder',raglan:'Raglan'} as Record<string,string>)[garmentSelection.hoodieShoulder ?? 'original']}</small></span><ChevronDown size={16} /></summary>
                {/* Phase 1: shared VisualOptionGrid; real hoodie renders cropped to the shoulder region. Same handler. */}
                <VisualOptionGrid label="Shoulder construction" columns={4} value={garmentSelection.hoodieShoulder ?? 'original'}
                  options={([
                    ['original', 'Set-in'],
                    ['raglan', 'Raglan'],
                    ['saddle', 'Saddle'],
                    ['drop-shoulder', 'Drop shoulder'],
                  ] as const).map(([id, label]) => ({ id, label, detail: SHOULDER_HINTS[label],
                    preview: <CroppedImage region="full" src={hoodieFitThumbnail({ ...garmentSelection, hoodieShoulder: id }, true)} /> }))}
                  onChange={id => setHoodieOption('hoodieShoulder', id)} />
              </details> : garmentSvgType==='tshirt'&&!baselineTank&&!state.importedGarment&&!tshirtSleeveless?<ShoulderConstructionPicker selection={garmentSelection} fit={state.fit} value={state.shoulderConstruction} onChange={shoulderConstruction=>setState(prev=>({...prev,shoulderConstruction}))}/>:null}
              {(baselineHoodie || (garmentSvgType==='tshirt'&&!baselineTank&&!state.importedGarment)) && <TorsoCropControl unit={state.measurementUnit} lengthCm={bodyLengthNow().now} fitLengthCm={bodyLengthNow().fit} onChange={percent=>setState(prev=>withBodyLength(prev,percent))} garmentImage={baselineHoodie ? hoodieFitThumbnail(garmentSelection, true) : undefined}/>}</>} guidesVisible={showMeasurementGuides} onGuidesVisibleChange={setShowMeasurementGuides}
              grading={state.measurementGrading}
              sizingActions={{
                setBase:size=>setState(prev=>changeBaseSize(prev,measurementPresetsFor(prev),size)),
                setRule:(id,patch)=>setState(prev=>applyGrade(prev,measurementPresetsFor(prev),id,patch)),
                resetCell:(id,size)=>setState(prev=>resetSizeToGrade(prev,measurementPresetsFor(prev),id,size)),
                resetRow:id=>setState(prev=>resetGradingRow(prev,id)),
                setSharedTolerance:(id,shared,sourceSize)=>setState(prev=>{const existing=prev.measurementTolerances??{},anchor=sourceSize??baseSize(prev.measurementGrading),value=getMeasurementTolerance(existing,id,anchor).valueCm;const row=shared?{default:value}:{...existing[id],...Object.fromEntries(GARMENT_SIZES.map(size=>[size,getMeasurementTolerance(existing,id,size).valueCm]))};return {...prev,measurementTolerances:{...existing,[id]:row}}}),
                setCompare:compare=>setState(prev=>({...prev,measurementGrading:{...prev.measurementGrading,baseSize:baseSize(prev.measurementGrading),rows:prev.measurementGrading?.rows??{},compare}}))
              }}
              measurementTolerances={state.measurementTolerances}
              onToleranceChange={(id,size,value)=>setState(prev=>({...prev,measurementTolerances:{...prev.measurementTolerances,[id]:{...prev.measurementTolerances?.[id],[size]:value}}}))}
              notes={state.extraDetails.measurements??''}
              onNotesChange={notes=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,measurements:notes}}))}
              appearance='shell'
              panel={{shaping:baselineHoodie||nativeTee?SHAPING_MEASUREMENTS:madeProduct?productShaping(state.importedGarment):undefined,noFit:madeProduct&&!madeProduct.hasFit,fitWords:madeProduct?.hasFit,oneSize:madeProduct?.oneSize,note:madeProduct?`Starting sizes for ${/[^s]s$/i.test(productWord)?'':/^[aeiou]/i.test(productWord)?'an ':'a '}${productWord}, in proportion to your drawing.`:undefined,custom:state.customMeasurements,onAddCustom:addOwnMeasurement,
                onCustomChange:(id,patch)=>setState(prev=>updateCustomMeasurement(prev,id,patch)),onCustomRemove:id=>{setHighlightedMeasurementId(null);setState(prev=>removeCustomMeasurement(prev,id))},
                onOpenSizes:()=>setMeasurementTool('Advanced sizing'),onOpenImport:()=>setMeasurementTool('Import measurements')}}
              tool={measurementTool}
              garmentType={state.garmentType}
              fit={madeProduct?.hasFit ? state.fit || 'regular' : baselineHoodie ? (garmentSelection.hoodieFit === 'relaxed' ? 'boxy' : garmentSelection.hoodieFit ?? 'boxy') : activeFit || 'regular'}
              fits={madeProduct?.hasFit ? PRODUCT_FITS : baselineHoodie ? [
                { id: 'slim', name: 'Slim', thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieFit: 'slim' }) },
                { id: 'regular', name: 'Regular', thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieFit: 'regular' }) },
                { id: 'boxy', name: 'Boxy', thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieFit: 'boxy' }) },
                { id: 'oversized', name: 'Oversized', thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieFit: 'oversized' }) },
              ] : baselineTank ? TANK_FITS.map(item=>({...item,thumbnail:tankThumbnail(item.id,garmentSelection)})) : baselineSweatpants ? SWEATPANTS_FITS.map(item=>({...item,thumbnail:sweatpantsThumbnail(item.id)})) : garmentConfig?.fits}
              onFitChange={(fit) => changeFit(fit)}
              measurements={state.measurements}
              measurementUnit={state.measurementUnit}
              onMeasurementUnitChange={(unit) =>
                setState((prev) =>
                  prev.measurementUnit === unit ? prev : { ...prev, measurementUnit: unit },
                )
              }
              highlightedMeasurementId={highlightedMeasurementId}
              onHighlightedMeasurementIdChange={setHighlightedMeasurementId}
              onMeasurementChange={(measurementId,size,value)=>setState(prev=>editMeasurement(prev,measurementPresetsFor(prev),measurementId,size,value))}
            /><NewAssetMeasurements onEditPanel={id=>{setRedesignSection('Construction');setConstructionTool('Seams & panelling');setPanellingTool('select');setPanellingEditAction('reshape');setSelectedPanelId(id);setPanellingSelection(null)}} assets={assetMeasurementSnapshot.view===garmentView?assetMeasurementSnapshot.assets:[]} unit={state.measurementUnit} selectedId={selectedMeasurementAssetId} onSelect={setSelectedMeasurementAssetId} onEdit={(asset,field,value)=>{const result=editAssetDimension(state,asset,field,value);if(result.changes)setState(prev=>({...prev,...result.changes}));return result.error}}/></>:measurementTool==='Import measurements'?<ImportMeasurementsPanel oneSize={madeProduct?.oneSize} base={baseSize(state.measurementGrading)} presets={reviewPresets} custom={state.customMeasurements} onApply={(choices,unit)=>{setState(prev=>applySizeChart(prev,measurementPresetsFor(prev),choices,unit));setShowMeasurementGuides(true);setMeasurementTool(madeProduct?.oneSize?'Core measurements':'Advanced sizing')}}/>:measurementTool==='Upload reference'?<><p>Attach reference file names and notes. These files are references only; this does not import measurement values.</p><NewReferencePanel fileNamesText={state.referenceUploadFileNames??''} notes={state.extraDetails.referenceUploadNotes??''} onFileNamesChange={names=>setState(prev=>({...prev,referenceUploadFileNames:names||undefined}))} onNotesChange={notes=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,referenceUploadNotes:notes}}))}/></>:null}
    </>;
    
    const hoodieStyle = garmentSelection.hoodieStyle === 'crewneck' ? 'crewneck' : 'pullover';
    const setHoodieOption = (key: string, value: string) => setState(prev => {
      const previous = prev.tshirtAssetSelection;
      const next = { ...prev,
        neckFinish: key === 'hoodieStyle' && value === 'crewneck' ? prev.neckFinish ?? 'ribbed' as const : prev.neckFinish,
        tshirtAssetSelection: { ...previous,
        ...(key === 'hoodieProfile' ? { hoodiePosition: hoodiePositionOption(previous?.hoodiePosition, previous?.hoodieProfile)[0] } : {}),
        [key]: value } };
      if (!['hoodieFit', 'hoodieStyle', 'hoodieShoulder', 'hoodieType', 'hoodieProfile', 'hoodiePosition', 'hoodieNeckline', 'hoodieSleeve'].includes(key)) return next;
      const presets = hoodieMeasurementPresets(next.tshirtAssetSelection);
      const grading = next.measurementGrading;
      if (!grading) return next;
      const activeRows = Object.fromEntries(Object.entries(grading.rows).filter(([id]) => presets[id]));
      const graded = regradeForFit({ ...next, measurementGrading: { ...grading, rows: activeRows } }, presets);
      return { ...graded, measurementGrading: { ...grading, rows: { ...grading.rows, ...graded.measurementGrading.rows } } };
    });
    const hoodieChoice = (label: string, key: string, fallback: string, options: readonly (readonly [string, string])[]) => (
      <div className="hoodie-construction-choice" role="group" aria-label={label}>
        <span>{label}</span>
        <div className="studio-segmented">
          {options.map(([value, name]) => <button key={value} type="button"
            aria-pressed={(options.find(([id]) => id === garmentSelection[key])?.[0] ?? fallback) === value}
            onClick={() => setHoodieOption(key, value)}>{name}</button>)}
        </div>
      </div>
    );
    const hoodieToggle = (label: string, key: string, fallback = 'off') => (
      <button type="button" className="hoodie-construction-toggle" role="switch"
        aria-checked={(garmentSelection[key] ?? fallback) === 'on'}
        onClick={() => setHoodieOption(key, (garmentSelection[key] ?? fallback) === 'on' ? 'off' : 'on')}>
        <span>{label}</span><span className="guides-switch-track" aria-hidden="true"><span /></span>
      </button>
    );
    const hoodieNeckInspector = baselineHoodie && redesignSection === 'Construction' && constructionTool === 'Neck & Collar';
    const hoodieSleeves = baselineHoodie && redesignSection === 'Construction' && constructionTool === 'Sleeves';
    const hoodieNeckOption = hoodieNeckline(garmentSelection.hoodieNeckline);
    const hoodieProfile = hoodieProfileOption(garmentSelection.hoodieProfile);
    const hoodiePosition = hoodiePositionOption(garmentSelection.hoodiePosition, garmentSelection.hoodieProfile);
    const hoodieType = hoodieTypeOption(garmentSelection.hoodieType);
    // The hood goes up and down with a click, except where a click on the garment already picks a part, paints or places something.
    const flapClicks = Boolean(state.importedGarment?.accepted) && quickDetails && !(redesignSection === 'Construction' && ['Seams & panelling', 'Stitching', 'Wash & Finish'].includes(constructionTool));
    const hoodClicks = baselineHoodie && hoodieStyle === 'pullover' && quickDetails && ['Fit & Measurements', 'Construction'].includes(redesignSection) && !['Seams & panelling', 'Stitching', 'Wash & Finish', 'Hem & Cuffs'].includes(redesignSection === 'Construction' ? constructionTool : '');
    const hoodieStyles = [['pullover', 'With hood'], ['crewneck', 'Without hood']] as const;
    const inspector = hoodieNeckInspector ? <div className="neck-construction-editor materials-editor">
      <InspectorHeading eyebrow="CONSTRUCTION STUDIO" title="Hood & neckline" />
      <div className="neck-selected-summary">
        <span><small>{hoodieStyle === 'crewneck' ? 'CURRENT NECKLINE' : 'CURRENT HOOD'}</small>
          <strong>{hoodieStyle === 'crewneck' ? hoodieNeckOption.label : `${hoodieType[1]} · ${hoodieProfile[1]} · ${hoodiePosition[1]}`}</strong></span>
        <button type="button" aria-pressed={neckCloseUp} onClick={() => setNeckCloseUp(!neckCloseUp)}>{neckCloseUp ? 'Full garment' : 'Close-up'}</button>
      </div>
      <details open className="material-section-disclosure"><summary>Garment style</summary>
        <NeckChoiceGrid choices={hoodieStyles.map(([id, name]) => ({ id, name,
          thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieStyle: id }, false, true) }))}
          selected={hoodieStyle} onSelect={id => setHoodieOption('hoodieStyle', id)} />
      </details>
      {hoodieStyle === 'crewneck' ? <><details open className="material-section-disclosure"><summary>Neck shape</summary>
        <NeckChoiceGrid choices={Object.entries(HOODIE_NECKLINES).map(([id, option]) => ({ id, name: option.label }))}
          selected={Object.keys(HOODIE_NECKLINES).find(id => id === garmentSelection.hoodieNeckline) ?? 'crew'} onSelect={id => setHoodieOption('hoodieNeckline', id)} />
      </details>
        <NeckFinishSections canFinish ribWidth={(state.neckFinish ?? 'ribbed') === 'ribbed' && neckPart ? ribWidthFor([neckPart.id], 'Neckband') : undefined} polo={/polo/i.test(hoodieNeckOption.label)}
          finish={state.neckFinish === 'raw' && /polo/i.test(hoodieNeckOption.label) ? 'clean' : state.neckFinish ?? 'ribbed'}
          onFinish={neckFinish => setState(prev => ({ ...prev, neckFinish }))}
          opening={neckValue('neckOpening')} drop={neckValue('neckDrop')} size={neckSize} unit={state.measurementUnit}
          fabricId={neckFabric?.id} fabricName={neckFabric?.name ?? 'Body fabric'}
          colour={neckPart ? renderPartColors[neckPart.id] ?? primaryColor : primaryColor}
          onMaterials={() => { setTshirtLayerSelectedId((neckPart?.id ?? 'base') as GarmentLayerId); setMaterialTool('Part materials'); setMaterialBrush(null); setRedesignSection('Materials & Colour'); }}
          onMeasurements={() => { setRedesignSection('Fit & Measurements'); setMeasurementTool('Core measurements'); setHighlightedMeasurementId('neckOpening'); setShowMeasurementGuides(true); }} />
      </> : <>
        <details open className="material-section-disclosure"><summary>Hood type</summary>
          <NeckChoiceGrid choices={HOODIE_TYPES.map(([id, name]) => ({ id, name,
            thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieType: id }, false, true) }))}
            selected={hoodieType[0]} onSelect={id => setHoodieOption('hoodieType', id)} />
        </details>
        <details open className="material-section-disclosure"><summary>Hood profile</summary>
          <NeckChoiceGrid choices={HOODIE_PROFILES.map(([id, name]) => ({ id, name,
            thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieProfile: id, hoodiePosition: hoodiePosition[0] }, false, true) }))}
            selected={hoodieProfile[0]} onSelect={id => setHoodieOption('hoodieProfile', id)} />
        </details>
        {hoodieChoice('Hood position', 'hoodiePosition', hoodiePosition[0], HOODIE_POSITIONS)}
        <details open className="material-section-disclosure"><summary>Hood construction</summary>
          {hoodieChoice('Hood opening finish', 'hoodOpeningFinish', 'stitched', [['stitched', 'Stitched edge'], ['raw', 'Raw opening']])}
          {hoodieChoice('Lining', 'hoodieLining', 'lined', [['lined', 'Double layer'], ['single', 'Single layer']])}
          {(hoodieType[0] !== 'scuba' || hoodiePosition[0] !== 'relaxed') && hoodieToggle('Front hood overlap', 'hoodOverlap', 'on')}
        </details>
      </>}
    {hoodieStyle==='crewneck'?renderCustomAssets('collar',true):renderCustomAssets('hood',true)}</div> : hoodieSleeves ? <SleeveConstructionInspector customControls={!hoodieSleeveless?renderCustomAssets('sleeve',true):undefined}
      sleeveless={hoodieSleeveless}
      choices={HOODIE_SLEEVES.map(([id, name]) => ({ id, name, thumbnail: id === 'sleeveless' ? undefined : hoodieSleeveThumbnail({ ...garmentSelection, hoodieSleeve: id }) }))}
      selected={garmentSvgType && activeCustomAssets(state, garmentSvgType, activeFit, garmentView).some(a => a.definition.category === 'sleeve') ? '' : HOODIE_SLEEVES.find(([id]) => id === garmentSelection.hoodieSleeve)?.[0] ?? 'full'}
      onSelect={id => {
        // Choosing a built-in sleeve takes the uploaded sleeves off this view; they stay in the list to switch back on.
        setState(prev => ({ ...prev, customAssetInstances: Object.fromEntries(Object.entries(prev.customAssetInstances ?? {}).filter(([, instance]) => instance.view !== garmentView || prev.customAssets?.find(a => a.id === instance.definitionId)?.category !== 'sleeve')) }));
        setHoodieOption('hoodieSleeve', id);
      }}
      finish={resolveHoodieFinish(garmentSelection, state.tshirtHemStyles, 'sleeveHemLeft').finish ?? 'ribbed'}
      onFinish={finish => setState(prev => {
        const styles = prev.tshirtHemStyles;
        const regions = { ...styles?.editing?.regions };
        for (const id of ['sleeveHemLeft', 'sleeveHemRight']) {
          regions[id] = { ...regions[id], depthCm: undefined, finish,
            construction: finish === 'none' ? 'raw' : finish === 'ribbed' ? 'rib' : 'single-fold' };
        }
        return { ...prev, tshirtHemStyles: { ...styles, editing: { ...styles?.editing, regions } } };
      })}
      notes={state.extraDetails.sleeves ?? ''}
      onNotes={sleeves => setState(prev => ({ ...prev, extraDetails: { ...prev.extraDetails, sleeves } }))}
      length={neckValue('sleeveLength')} opening={neckValue('sleeveOpening')} armhole={neckValue('armhole')}
      unit={state.measurementUnit} size={neckSize} materialLabel="Sleeves & cuffs"
      onMeasurements={() => { setRedesignSection('Fit & Measurements'); setMeasurementTool('Core measurements'); setHighlightedMeasurementId(hoodieSleeveless ? 'armhole' : 'sleeveLength'); setShowMeasurementGuides(true); }}
      onMaterials={() => { setTshirtLayerSelectedId('sleeveLeft' as GarmentLayerId); setMaterialTool('Part materials'); setMaterialBrush(null); setRedesignSection('Materials & Colour'); }}
      closeUp={neckCloseUp} onCloseUp={() => setNeckCloseUp(value => !value)}
    /> : sharedInspector;
    const sharedEditor=sharedSurface&&surfaceTarget?<SurfaceArtworkEditor value={sharedSurface} title={surfaceTarget.kind==='label'?'Label artwork':'Packaging artwork'} history={{onUndo:undo,onRedo:redo,canUndo:undoAvailable,canRedo:redoAvailable}} onCommit={commitSurface} onPreview={setSurfaceLive} onClose={()=>{setSurfaceTarget(null);setSurfaceLive(null)}} preview={surfaceTarget.kind==='packaging'?draft=><PackagingArtwork design={{...packagingValue.designs[surfaceTarget.variation],artworkSurfaces:{...packagingValue.designs[surfaceTarget.variation].artworkSurfaces,[surfaceTarget.panel]:surfaceLive??draft},surfaceGesture:Boolean(surfaceLive)} as import('../data/packaging').PackagingDesign} view="closed"/>:undefined}/>:null;
    // A garment being imported owns the canvas and panel until it is accepted; then it is an ordinary Builder garment.
    const importPending=(importParam(searchParams)||Boolean(state.importedGarment))&&!(state.importedGarment?.accepted&&canAcceptImportedConstruction(state.importedGarment));
    const clearImport=()=>setState(previous=>({...previous,importedGarment:undefined,partColors:{},fabricAssignments:undefined,tshirtLayerTransforms:{},
      garmentWash:undefined,garmentDetails:[],garmentLabels:[],prints:[],labels:[],measurements:{},customAssets:[],customAssetInstances:{},tshirtHemStyles:undefined,tshirtStitching:undefined}));
    const changeImport=(importedGarment:NonNullable<BuilderState['importedGarment']>)=>setState(previous=>({...previous,
      ...reconcileImportedRegionAssignments(previous.importedGarment,importedGarment,previous.partColors,previous.fabricAssignments),
      garmentType:importedGarment.manifest.garmentType as BuilderState['garmentType'],importedGarment:importedGarment.accepted&&previous.importedGarment&&(['front','back'] as const).some(view=>importedViewRedrawn(previous.importedGarment!,importedGarment,view))?{...importedGarment,ribParts:ribbedParts(importedGarment)}:importedGarment}));
    const designUpload=searchParams.get('import')==='design'||Boolean(state.designMode);
    const acceptImport=(importedGarment:NonNullable<BuilderState['importedGarment']>,{prints,artwork=[],again,colour,printViews,notes,fades}:AcceptedImport={prints:[]})=>{
      const redrawPrints=(found:typeof prints,cloth:string)=>{if(!found.length)return;
        void Promise.all(found.map((print,index)=>printReference(print.dataUrl,`Print ${index+1} from my design (${print.view})`,cloth))).then(files=>{setAssistantOpen(true);setRedrawTask({id:crypto.randomUUID(),text:redrawRequest(files.length),files})}).catch(()=>toast.error('Ceriga AI could not open the prints. The shapes on the garment are still editable.'));};
      // Fading seen in the picture goes on once; checking a side again never undoes changes made to it since.
      const photoFades=(previous:BuilderState)=>{if(!fades?.length)return {};const wash=previous.garmentWash??defaultGarmentWash(),saved=normaliseFades(wash.fades);return {garmentWash:{...wash,fades:[...saved,...fades.filter(fade=>!saved.some(item=>item.id===fade.id))].slice(0,24)}};};
      // Back from checking it again: everything changed in the Builder stays, only what is new is added.
      if(again){
        changeImport(importedGarment);
        setState(previous=>({...previous,...(colour?{colors:[{hex:colour.toUpperCase(),pantone:''},...previous.colors.slice(1)]}:{}),...photoFades(previous),...(artwork.length?{studioArtwork:[...(previous.studioArtwork??previous.prints.map(el=>({...el,side:(el.view==='back'?'back':'front') as 'front'|'back'}))),...artwork]}:{})}));
        redrawPrints(prints,colour??primaryColor);setTshirtLayerSelectedId(null);return;
      }
      const type=importedGarment.manifest.garmentType.replace(/[-_]/g,' ');
      // Name it after what was read ("Beanie") unless the customer already named the project themselves.
      if(!designUpload||/^(untitled|i |i'|we |please|can you|could you|make |design |create )/i.test(projectName.trim()))setProjectName(type.charAt(0).toUpperCase()+type.slice(1));
      // Knit ribbing becomes the library's rib fabric on those parts, in place of the drawn rib lines.
      const ribParts=ribbedParts(importedGarment),ribs=ribFabrics(importedGarment,ribParts);
      // Neckbands and cuffs cut from the same chunky rib as a panel keep a bolder rib than plain trims.
      const ribColours=contrastPartColours(importedGarment,colour??primaryColor),panelRibs=new Set(Object.keys(ribs).filter(id=>/rib-wide$/.test(ribs[id])).map(id=>ribColours[id]).filter(Boolean));
      const ribWidths=Object.fromEntries(Object.keys(ribs).filter(id=>!/rib-wide$/.test(ribs[id])&&panelRibs.has(ribColours[id])).map(id=>[id,12]));
      importedGarment={...importedGarment,ribParts};changeImport(importedGarment);
      // Found prints go on as rough editable shapes, never as pictures; Ceriga AI redraws them.
      // A design upload fills in what the analysis could read; anything it could not stays for the user.
      const fabricId=startingFabric(type,importedGarment.manifest.material),accessory=accessoryFabric(type,importedGarment.manifest.material),yarn=namedYarn(type,importedGarment.manifest.material),fit=designUpload?designFit(importedGarment.manifest.fit):undefined;
      setState(previous=>({...previous,...(designUpload?{designMode:true}:{}),...photoFades(previous),...(notes?{extraDetails:{...previous.extraDetails,referenceUploadNotes:[previous.extraDetails.referenceUploadNotes,notes].filter(Boolean).join('\n\n')}}:{}),...(designUpload&&colour?{colors:[{hex:colour.toUpperCase(),pantone:''},...previous.colors.slice(1)],partColors:{...contrastPartColours(importedGarment,colour),...previous.partColors}}:{}),...(fit?{fit}:{}),
        ...(yarn&&!fabricPicked(previous)?{materialSpecs:{...previous.materialSpecs,composition:yarn}}:{}),...(fabricId||ribParts.length?{fabricAssignments:{...(previous.fabricAssignments??{unlinkedGroups:[]}),assignments:{...ribs,...previous.fabricAssignments?.assignments},...(Object.keys(ribWidths).length?{ribWidths:{...ribWidths,...previous.fabricAssignments?.ribWidths}}:{}),...(fabricId&&!fabricPicked(previous)?{garmentDefault:fabricId.body}:{}),...(fabricId?{fittedToProduct:true}:{}),...(fabricId?.rib&&(accessory||!ribParts.length)?{categoryDefaults:{...previous.fabricAssignments?.categoryDefaults,cuffs:fabricId.rib,hem:fabricId.rib,waistband:fabricId.rib}}:{})}}:{}),
        ...(designUpload||artwork.length?{studioArtwork:[...(previous.studioArtwork??previous.prints.map(el=>({...el,side:(el.view==='back'?'back':'front') as 'front'|'back'}))).filter(el=>!designUpload||!el.id.startsWith('design-print:')||!printViews?.includes(el.side??'front')),...artwork]}:{})}));
      redrawPrints(prints,colour??primaryColor);
      setTshirtLayerSelectedId(null);setRedesignSection('Materials & Colour');setMaterialTool('Fabric & colour');
      if(searchParams.get('import')){const next=new URLSearchParams(searchParams);next.delete('import');setSearchParams(next,{replace:true})}
    };
    // An accepted upload keeps the Builder's pages; where a page is about preset shapes, it shows the garment's own parts instead.
    const imported=!importPending?state.importedGarment:undefined;
    const importedColour=(id:string,colour:string)=>setState(previous=>{if(!previous.importedGarment)return previous;const front=previous.backMatchesFront!==false?importedFrontPartner(previous.importedGarment,id):undefined;return {...previous,partColors:recolorImportedParts(previous.importedGarment,front??id,colour,'group',previous.partColors)};});
    const pageCategories=imported&&redesignSection==='Construction'?IMPORTED_PAGE_CATEGORIES[constructionTool]:undefined;
    // A top drawn without any trims goes straight to adding one, not to an empty list.
    const importedCategories=constructionTool==='Details & trims'&&imported&&!imported.parts.some(part=>part.builderCategory&&pageCategories?.includes(part.builderCategory))&&!(state.garmentDetails??[]).some(detail=>detail.zipDrawing)?undefined:pageCategories;
    const importedRibWidth=()=>{
      if(!importedCategories||!['Neck & Collar','Hem & Cuffs'].includes(constructionTool))return undefined;
      const own=importedRibIds(importedCategories),here=own.filter(id=>ribbedPartIds.includes(id));
      // A plain part picked on this page has no ribs to set.
      if(tshirtLayerSelectedId&&own.includes(tshirtLayerSelectedId)&&!here.includes(tshirtLayerSelectedId))return undefined;
      const picked=here.length===1?here[0]:here.find(id=>id===tshirtLayerSelectedId);
      return ribWidthFor(picked?[picked]:here,picked?fabricParts.find(part=>part.id===picked)?.label??'Selected part':'All ribbed parts');
    };
    const importedPanel=!imported?undefined

      :redesignSection==='Construction'&&constructionTool==='Stitching'?<ImportedStitchingInspector stitching={state.tshirtStitching??{}} onStitching={tshirtStitching=>setState(prev=>({...prev,tshirtStitching}))} fabric={primaryColor} lineState={{lineId:stitchLineId,onLine:setStitchLineId,drawing:stitchDrawing,onDrawing:mode=>{setStitchDrawing(mode);if(mode)setStitchLineId(null)}}} value={imported} view={garmentView} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onChange={changeImport}/>
      :importedCategories?<ImportedPartsInspector title={constructionTool==='Seams & panelling'?'Panels found':importedConstruction?.find(page=>page.id===constructionTool)?.label??constructionTool} value={imported} view={garmentView} categories={importedCategories} colors={renderPartColors} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onColor={importedColour} onChange={changeImport} extra={importedRibWidth()}
        zips={(state.garmentDetails??[]).filter(detail=>detail.zipDrawing)} selectedZipId={selectedGarmentDetailId} onZip={selectGarmentDetail}
        onZipColor={(id,fill)=>setState(prev=>({...prev,garmentDetails:prev.garmentDetails?.map(detail=>detail.id===id?{...detail,fill}:detail)}))}
        onZipRestore={id=>setState(prev=>({...prev,garmentDetails:prev.garmentDetails?.map(detail=>detail.id===id?{...detail,hidden:false}:detail)}))}/>
      :undefined;
    const shellInspector=importedPanel?['Details & trims','Seams & panelling'].includes(constructionTool)&&redesignSection==='Construction'?<>{importedPanel}{inspector}</>:importedPanel:inspector;
    /* Ceriga AI host: the Builder's own operations, read fresh on every tool call. */
    const changeFit=(fit:string)=>baselineHoodie?setHoodieOption('hoodieFit',fit):setState(prev=>({...prev,fit,
      measurements:regradeForFit(prev,baselineTank?tankMeasurementPresets(prev.tshirtAssetSelection??{},fit):baselineSweatpants?sweatpantsMeasurementPresets(prev.tshirtAssetSelection??{},fit):garmentPresetsFor({...prev,fit})).measurements,
      tshirtAssetSelection:garmentSvgType&&!prev.importedGarment?applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,fit),...prev.tshirtAssetSelection},fit):prev.tshirtAssetSelection}));
    const assistantFits=madeProduct?madeProduct.hasFit?PRODUCT_FITS.map(item=>({id:item.id,name:item.name})):[]:baselineHoodie?[{id:'slim',name:'Slim'},{id:'regular',name:'Regular'},{id:'boxy',name:'Boxy'},{id:'oversized',name:'Oversized'}]:baselineTank?TANK_FITS.map(item=>({id:item.id,name:item.name})):baselineSweatpants?SWEATPANTS_FITS.map(item=>({id:item.id,name:item.name})):(garmentConfig?.fits??[]).map(item=>({id:item.id,name:item.name}));
    const assistantHemRegions=baselineSweatpants?[{id:'bodyHem',name:'Left leg hem',category:'hem',adjustable:true},{id:'trouserCuffRight',name:'Right leg hem',category:'hem',adjustable:true},{id:'waistband',name:'Waistband lower edge',category:'hem',adjustable:false}]:hemRegions;
    const pairs=(list:readonly (readonly [string,string])[])=>list.map(([id,label])=>({id,label}));
    const catalogueOptions:GarmentOption[]=baselineHoodie?[
      ...hemRegions.map(region=>({key:`hem:${region.id}`,label:region.name,current:resolveHoodieFinish(garmentSelection,state.tshirtHemStyles,region.id).construction??'rib',choices:hoodieFinishChoices(region.id).map(choice=>({id:choice.id,label:choice.name}))})),
      {key:'hoodieStyle',label:'Hood',current:hoodieStyle,choices:pairs(hoodieStyles)},
      {key:'hoodieShoulder',label:'Shoulder construction',current:garmentSelection.hoodieShoulder??'original',choices:pairs([['original','Set-in'],['raglan','Raglan'],['saddle','Saddle'],['drop-shoulder','Drop shoulder']])},
      {key:'hoodieSleeve',label:'Sleeves',current:garmentSelection.hoodieSleeve??HOODIE_SLEEVES[0][0],choices:pairs(HOODIE_SLEEVES)},
      ...(hoodieStyle==='crewneck'?[{key:'hoodieNeckline',label:'Neckline',current:garmentSelection.hoodieNeckline??'crew',choices:Object.entries(HOODIE_NECKLINES).map(([id,option])=>({id,label:option.label}))}]
        :[{key:'hoodieType',label:'Hood type',current:hoodieType[0],choices:pairs(HOODIE_TYPES)},{key:'hoodieProfile',label:'Hood profile',current:hoodieProfile[0],choices:pairs(HOODIE_PROFILES)},
          {key:'hoodiePosition',label:'Hood up or down',current:hoodiePosition[0],choices:pairs(HOODIE_POSITIONS)},{key:'hoodOpeningFinish',label:'Hood opening finish',current:garmentSelection.hoodOpeningFinish??'stitched',choices:pairs([['stitched','Stitched edge'],['raw','Raw opening']])},
          {key:'hoodieLining',label:'Hood lining',current:garmentSelection.hoodieLining??'lined',choices:pairs([['lined','Double layer'],['single','Single layer']])},{key:'hoodOverlap',label:'Front hood overlap',current:garmentSelection.hoodOverlap??'on',choices:pairs([['on','Overlapping'],['off','Meeting at the centre']])}]),
     ]:baselineTank?Object.entries(TANK_OPTIONS).map(([key,group])=>({key,label:group.label,current:garmentSelection[key]??'',choices:group.options.map(([id,label])=>({id,label}))})):baselineSweatpants?Object.entries(SWEATPANTS_OPTIONS).map(([key,group])=>({key,label:group.label,current:garmentSelection[key]??'',choices:group.options.map(([id,label])=>({id,label}))})):garmentSvgType&&!state.importedGarment?[3,4,5,6].flatMap(step=>getGarmentChoiceCategoriesForStep(garmentSvgType,step)).flatMap(category=>{
      const assets=getGarmentAssetsForFit(garmentSvgType,category,activeFit);if(assets.length<2)return [];
      return [{key:category,label:category,current:garmentSelection[category]??'',choices:assets.map(asset=>({id:asset.id,label:garmentChoiceLabel(asset.displayName)}))}];
    }):[];
    const assistantOptions:GarmentOption[]=[...catalogueOptions,...(baselineTank?['tankNeckFinish','tankLeftFinish','tankRightFinish'].map(key=>({key,label:key==='tankNeckFinish'?'Neck finish':key==='tankLeftFinish'?'Left armhole finish':'Right armhole finish',current:garmentSelection[key]??'rib',choices:(key==='tankNeckFinish'?TANK_ARMHOLE_FINISHES.filter(([id])=>['rib','self','raw'].includes(id)):TANK_ARMHOLE_FINISHES).map(([id,label])=>({id,label}))})):[]),...(baselineSweatpants?[{key:'pantsFly',label:'Front fly seam',current:garmentSelection.pantsFly??'faux',choices:[{id:'faux',label:'Faux fly seam'},{id:'none',label:'No fly seam'}]},...(sweatpantsLength(garmentSelection.pantsLength)==='shorts'?[{key:'pantsShortLeg',label:'Shorts leg shape',current:garmentSelection.pantsShortLeg??'straight',choices:SWEATPANTS_SHORT_LEGS.map(([id,label])=>({id,label}))}]:[])]:[]),...(garmentSvgType==='tshirt'&&!state.importedGarment?[
      {key:'neck_finish',label:'Neck finish',current:state.neckFinish??'ribbed',choices:NECK_FINISH_OPTIONS.filter(option=>option.value!=='raw'||!/polo/i.test(selectedTshirtNeck)).map(option=>({id:option.value,label:option.label}))},
      {key:'shoulder_construction',label:'Shoulder construction',current:state.shoulderConstruction??'set-in',choices:[{id:'set-in',label:'Set-in'},{id:'raglan',label:'Raglan'},{id:'saddle',label:'Saddle'},{id:'drop',label:'Drop shoulder'}]},
    ]:[])];
    const availableDetails=assistantDetailCatalogue(baselineHoodie?'hoodie':baselineSweatpants?'trousers':baselineTank?'tank':'tshirt',garmentView);
    const assistantMeasurements=measurementPresetsFor(state),measurementNames=new Map<string,string>(measurementLabelsForPresets(assistantMeasurements,state.customMeasurements).map(item=>[item.id,labelName(item.label)]));
    const assistantArtworkScene=():ArtworkScene=>{
      const project=studioAssetWorkspace.project;
      const ground=project?project.background??'#ffffff':primaryColor;
      const hex=/^#[0-9a-f]{6}$/i.test(ground)?ground:'#ffffff';const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));const ink=0.299*r+0.587*g+0.114*b<140?'#F4F1EA':'#171717';
      return project?{side:'front',area:{x:0,y:0,width:project.width,height:project.height,...aiBatchRef.current?.asset?.workingSize},unitsPerCm:artworkTools.unitsPerCm||10,ink,sided:false}
        :{parts:stateRef.current.artworkLayoutFrames?.[showFront?'front':'back']?.frames,side:showFront?'front':'back',area:artworkTools.printArea,unitsPerCm:artworkTools.unitsPerCm||10,ink,sided:true,canvas:{width:document.querySelector<HTMLElement>('[data-print-design-zone]')?.clientWidth||800,height:document.querySelector<HTMLElement>('[data-print-design-zone]')?.clientHeight||700}};
    };
    const washKind=baselineSweatpants||/trouser|jean|pant|short|jogger/i.test(state.importedGarment?.manifest.garmentType??'')?'trousers' as const:baselineHoodie||/hood/i.test(state.importedGarment?.manifest.garmentType??'')?'hoodie' as const:'top' as const;
    const assistantSeams=()=>{const ids=(rows:object)=>Object.entries(rows).filter(([,row])=>(row as unknown[][]|undefined)?.some(line=>line.length>1)).map(([id])=>id as StitchRegion);const rows=constructionStitchRows(stitchingLayers),extra=ids(extraStitchRows(stitchingLayers,rows));return {native:ids(rows).filter(id=>!extra.includes(id)),extra};};
    const assistantStitchParts=()=>state.importedGarment?(['front','back'] as const).flatMap(view=>(constructionRegionsForView(state.importedGarment!,view)?.regions??[]).filter(region=>!state.importedGarment!.removedRegions?.includes(region.id)).map(region=>({id:region.id,label:region.label,view}))):[];
    assistantHost.current={
      builder:assistantBuilder,
      garment:{
        name:projectName||'Garment',type:baselineTank?'tank top':baselineSweatpants?'sweatpants':garmentSvgType??state.garmentType,fit:baselineHoodie?garmentSelection.hoodieFit??'boxy':activeFit,fits:assistantFits,options:assistantOptions,
        parts:fabricParts.map(part=>({id:part.id,label:part.label,role:part.role,group:part.group})),partColours:Object.fromEntries(Object.entries(renderPartColors??{}).filter((entry):entry is [string,string]=>typeof entry[1]==='string')),primary:primaryColor,
        uploaded:state.importedGarment?{type:state.importedGarment.manifest.garmentType,description:state.importedGarment.manifest.subtype,fit:state.importedGarment.manifest.fit,material:state.importedGarment.manifest.material,stitches:state.importedGarment.stitches}:undefined,
        fabricDefault:state.fabricAssignments?.garmentDefault,fabricAssignments:state.fabricAssignments?.assignments??{},panelOpenings:panellingFitRegions.filter(panel=>panel.opening).map(panel=>{const view=panel.view??'front',body=(state.panellingBoundaries??[]).filter(row=>row.role==='outer'&&inPanellingScope(row,panellingFit,view,panellingLegacyFit)).flatMap(row=>row.points),all=boxOf(body.length?body:panel.points),box=boxOf(panel.points);return {label:panel.label,view,x:(box.x+box.width/2-all.x)/all.width,y:(box.y+box.height/2-all.y)/all.height,width:box.width/all.width,height:box.height/all.height}}),fabricLooks:state.fabricAssignments?.looks,ribWidths:state.fabricAssignments?.ribWidths,
        measurements:Object.keys(assistantMeasurements).map(id=>({id,label:measurementNames.get(id)??id,values:{...assistantMeasurements[id],...state.measurements[id]}})),baseSize:baseSize(state.measurementGrading),unit:state.measurementUnit,
        wash:washState(garmentWash),stitching:state.stitchingColor,
        notes:Object.fromEntries(Object.entries(state.extraDetails).filter((entry):entry is [string,string]=>Boolean(entry[1]))),
        quantities:state.orderQuantities,
        setQuantities:args=>{
          const plan=stateRef.current.orderQuantities;
          if(args.total===undefined&&!args.sizes&&!args.new_bulk&&!args.distribution)throw new Error('Provide a quantity or size split.');
          if(args.new_bulk&&plan.bulkRuns.length>=maxBulkRuns(plan.mode))throw new Error('This order already has the maximum number of quote quantities.');
          let line=args.new_bulk?newBulkRun():args.run_id==='sample'?plan.sample:plan.bulkRuns.find(row=>row.id===args.run_id);
          if(!line)throw new Error('Choose a sample or bulk run id.');
          if(typeof args.total==='number')line=quantityLineWithTotal(line,args.total);
          if(args.distribution)line=quantityLineWithDistribution(line,args.distribution as 'balanced'|'even');
          if(args.sizes)for(const [size,value] of Object.entries(args.sizes as Record<string,number>))line=quantityLineWithSize(line,size as 'xs'|'s'|'m'|'l'|'xl'|'xxl',value);
          const updated=line;
          setState(prev=>({...prev,orderQuantities:updated.kind==='sample'?{...prev.orderQuantities,sample:updated}:{...prev.orderQuantities,bulkRuns:args.new_bulk?[...prev.orderQuantities.bulkRuns,updated]:prev.orderQuantities.bulkRuns.map(row=>row.id===updated.id?updated:row)}}));setOrderRunId(updated.id);
          return {run:updated,allocation_matches:updated.targetTotal===undefined||updated.targetTotal===sumBreakdown(updated.bySize),submitted:false};
        },
        details:(state.garmentDetails??[]).map(detail=>({id:detail.id,name:detail.name,type:detail.type,variant:detail.variant,view:detail.view??'front',x:detail.x,y:detail.y,scale:detail.scale,rotation:detail.rotation,colour:detail.fill,stitch:detail.stitch,hardware:detail.hardware,hidden:detail.hidden,...(detail.buttonRow?{front_opening:describeFrontOpening(detail)}:{}),cord:detail.hoodieTrim,patch:detail.patch?{material:detail.patch.material,shape:detail.patch.shape,text:detail.patch.text,textFont:detail.patch.textFont,textColour:detail.patch.textColour,textMethod:detail.patch.textMethod,finish:detail.patch.finish,edgeStyle:detail.patch.edgeStyle,hasArtwork:Boolean(detail.patch.artwork),text2:detail.patch.text2,emblem:detail.patch.motif,cutToDesign:detail.patch.designMode==='logo',plating:['hardEnamel','softEnamel'].includes(detail.patch.material)?detail.outline:undefined,surface:['hardEnamel','softEnamel','metal'].includes(detail.patch.material)?detail.patch.surfaceFinish:undefined}:undefined,zip:detail.type==='zip'?{type:detail.zipTeeth,pullMaterial:detail.zipPullArt?.finish==='picture'?undefined:detail.zipPullMaterial,ownPull:detail.zipPullArt?.name,zipPullStyle:detail.zipPullStyle,zipPullColor:detail.zipPullColor,zipPullScale:detail.zipPullScale,zipSliderPosition:detail.zipSliderPosition,zipTeethColor:detail.zipTeethColor}:undefined})),
        detailCatalogue:availableDetails,
        detailGeometry:garmentDetailBounds?{body_bounds:{minX:garmentDetailBounds.minX,minY:garmentDetailBounds.minY,maxX:garmentDetailBounds.maxX,maxY:garmentDetailBounds.maxY},coordinate_system:'native 2048 × 2048 drawing; use get_panelling for actual garment outlines'}:undefined,
        controls:{proportions:{width_percent:Math.round(((1+(state.visualWidthPercent??0)/100)*measuredShape(state,reviewPresets).width-1)*100),body_crop_percent:Math.round((1-(1-(state.torsoCrop??0)/100)*measuredShape(state,reviewPresets).length)*100),width_range:[-20,25],note:"These set the finished chest width and body length, and the garment is redrawn to match"},zip_pull_styles:ZIP_PULL_STYLES.map(row=>({id:row.id,label:row.label})),zip_types:ZIP_TEETH.map(row=>({id:row.id,label:row.label})),zip_pull_materials:ZIP_PULL_MATERIALS.map(row=>({id:row.id,label:row.label})),hems:assistantHemRegions.map(region=>({id:region.id,label:region.name,edge_wear:state.tshirtHemStyles?.editing?.regions?.[region.id]?.edgeWear??[],uploaded:'source' in region&&region.source==='uploaded',settings:baselineHoodie?resolveHoodieFinish(garmentSelection,state.tshirtHemStyles,region.id):baselineSweatpants?{construction:region.id==='waistband'?garmentSelection.pantsWaist:garmentSelection.pantsHem,depthCm:region.id==='waistband'?undefined:Number(garmentSelection.pantsHemDepth)||undefined}:baselineTank?{construction:garmentSelection.tankHem,depthCm:Number(garmentSelection.tankHemDepth)||undefined}:resolveHemSettings(state.tshirtHemStyles,region.id),...(baselineHoodie?{constructions:hoodieFinishChoices(region.id).map(choice=>choice.id)}:{})})),stitching:state.importedGarment?{...state.importedGarment.stitches,by_part:state.importedGarment.stitchOverrides,lines:state.tshirtStitching?.lines}:state.tshirtStitching??{},stitch_seams:{...(state.importedGarment?{parts:assistantStitchParts()}:assistantSeams()),looks:STITCH_LOOKS.map(item=>item.id+' ('+item.name+')')},wash_looks:WASH_LOOKS.map(item=>item.id+' ('+item.name+')'),texture:state.fabricTextureIntensity,interior:state.fabricAssignments?.interior,grading:state.measurementGrading,neck_finish:state.neckFinish},
        editControl:(name,args)=>{
          if(name!=='get_fabric_fade'&&!Object.keys(args).length)throw new Error('Provide at least one setting to change.');
          if(name==='get_fabric_fade'||name==='edit_fabric_fade'){
            const layers=registrationLayers.filter(layer=>layer.kind==='solid'&&!['outline','innerBackNeck'].includes(layer.id));const parts=layers.flatMap(layer=>{const bounds=garmentPreviewLayerBounds(layer,shapedState(stateRef.current).importedGarment);return bounds?[{id:layer.id,label:layer.displayName,bounds}]:[]});const bounds=garmentPreviewBounds(parts.map(part=>({...part.bounds,centerX:0,centerY:0})));if(!bounds)throw new Error('Garment geometry is not ready.');
            if(name==='get_fabric_fade'){const current=stateRef.current.garmentWash??defaultGarmentWash();const detail=args.stroke_id?current.views[garmentView].strokes.find(stroke=>stroke.id===args.stroke_id):undefined;if(args.stroke_id&&!detail)throw new Error('Choose a saved stroke on the current side.');return{view:garmentView,wash:{type:current.type,placement:current.views[garmentView].placement??current.placement,intensity:current.intensity,blend:current.blend,tone:current.tone,softness:current.softness,contrast:current.contrast,noiseScale:current.noiseScale,seed:current.seed,preview:current.preview},bounds,parts,strokes:current.views[garmentView].strokes.map(stroke=>({id:stroke.id,parts:stroke.parts,size:stroke.size,strength:stroke.strength,softness:stroke.softness,erase:stroke.erase,mirror:stroke.mirror,point_count:stroke.points.length})),stroke_detail:detail?{...detail,coordinates:'points are normalized to full garment bounds; edit_fabric_fade inputs are part-local'}:undefined,coordinates:'New/edit points: 0–1 within the chosen part, not the whole canvas',note:'Fabric brush strokes are separate from print ink wear. Copy only saved strokes; a photo or preset is not an exact brush source.'};}
            if(args.view&&args.view!==garmentView)throw new Error('Show the requested garment side and read its fabric fade geometry first.');const result=editFabricFade(stateRef.current.garmentWash,bounds,parts,args as unknown as FabricFadeEdit);setState(prev=>({...prev,garmentWash:result.wash}));setShowWash(true);setConstructionTool('Wash & Finish');setRedesignSection('Construction');return result.data;
          }
          if(name==='edit_fabric_blend'){
            const current=stateRef.current,result=applyFabricBlend(initializeFabricDefaults(garmentSvgType??'tshirt',current.fabricAssignments),current.materialSpecs??{},fabricParts,(args.parts??[]) as string[],String(args.first),String(args.second),Number(args.percent));
            setState(prev=>({...prev,...result}));setRedesignSection('Materials & Colour');setMaterialTool('Fabric blend');return {recipe:result.materialSpecs,representative_library_blend:true,supplier_confirmation_required:true};
          }
          if(name==='edit_fit_dimensions'){
            if(args.length_adjust_cm!==undefined&&!baselineTank&&!baselineSweatpants)throw new Error('This preset uses body_crop_percent for its native torso control.');
            if(args.width_percent!==undefined&&(baselineTank||baselineSweatpants))throw new Error('Visual width adjustment applies to T-shirts and hoodies.');
            if(args.body_crop_percent!==undefined&&(baselineTank||baselineSweatpants))throw new Error('This preset uses length_adjust_cm.');
            if((args.waistband_height_cm!==undefined||args.fly_length_cm!==undefined)&&!baselineSweatpants)throw new Error('Waistband/fly dimensions apply to trousers only.');
            setState(prev=>{const selection={...prev.tshirtAssetSelection};if(typeof args.length_adjust_cm==='number')selection[baselineTank?'tankLengthAdjust':sweatpantsLength(selection.pantsLength)==='shorts'?'pantsShortLengthAdjust':'pantsFullLengthAdjust']=String(args.length_adjust_cm);if(typeof args.fly_length_cm==='number')selection.pantsFlyLength=String(args.fly_length_cm);let next:BuilderState={...prev,tshirtAssetSelection:selection};if(typeof args.width_percent==='number')next=withBodyWidth(next,args.width_percent);if(typeof args.body_crop_percent==='number')next=withBodyLength(next,args.body_crop_percent);if(typeof args.waistband_height_cm==='number')next=editMeasurement(next,measurementPresetsFor(next),'waistbandHeight',baseSize(next.measurementGrading),String(args.waistband_height_cm));return next});setRedesignSection('Fit & Measurements');return {updated:true};
          }
          if(name==='edit_hem_edge_wear'){
            const region=assistantHemRegions.find(row=>row.id===args.region);if(!region)throw new Error('Choose a hem from controls.hems.');
            const edgeTarget=hemEdgeTarget(stitchingLayers,region.id,stateRef.current.tshirtHemStyles?.editing?.regions?.[region.id]);if(!edgeTarget)throw new Error('This hem has no editable fabric edge.');
            const mode=args.mode as 'paint'|'restore'|'reset',marks=(args.marks??[]) as HemEdgeMark[];
            if(mode!=='reset'&&!marks.length)throw new Error('Provide positions along the selected edge.');
            setState(prev=>({...prev,tshirtHemStyles:applyHemEdgeWear(prev.tshirtHemStyles,region.id,marks,mode,edgeTarget.frame)}));
            setRedesignSection('Artwork & Graphics');setHemRegion(region.id);setHemWearRequest(n=>n+1);artworkTools.setPanel('distress');artworkTools.setTool('select');setState(prev=>({...prev,printsLayerSelectedId:null}));
            return {region:region.id,mode,construction_preserved:true};
          }
          if(name==='edit_hem'){
            if(args.region==='waistband')throw new Error('Use waist construction options for the waistband; use edit_hem_edge_wear to paint its lower edge.');
            const region=assistantHemRegions.find(row=>row.id===args.region);if(!region)throw new Error('Choose an existing hem region.');
            if(baselineTank||baselineSweatpants){
              const mapping:Record<string,string>=baselineTank?{'single-fold':'single','double-fold':'double',raw:'raw',rib:'rib',coverstitch:'cover'}:{'single-fold':'turned',raw:'raw',rib:'rib',elasticated:'elastic',adjustable:'adjustable'};
              if(args.construction&&!mapping[String(args.construction)])throw new Error('Choose this preset’s native hem option from the design state.');
              if(args.opening_cm!==undefined)throw new Error('Use update_measurements for this preset’s finished leg opening.');
              const patch:GarmentAssetSelection={};
              if(args.construction)patch[baselineTank?'tankHem':'pantsHem']=mapping[String(args.construction)];
              if(typeof args.depth_cm==='number'){const selected=patch[baselineTank?'tankHem':'pantsHem']??garmentSelection[baselineTank?'tankHem':'pantsHem'];const max=['rib','elastic'].includes(selected??'')?12:5;if(args.depth_cm<1||args.depth_cm>max)throw new Error(`This hem height must be between 1 and ${max} cm.`);patch[baselineTank?'tankHemDepth':'pantsHemDepth']=String(args.depth_cm);}
              if(args.colour&&!fabricParts.some(row=>row.id===region.id))throw new Error('This finish has no separate coloured band yet. Apply the hem construction first, read the updated parts, then colour the new band.');
              if(Object.keys(patch).length)(baselineTank?changeTankConstruction:changeTrouserConstruction)(patch);
              if(typeof args.colour==='string')applyMaterialDrop(region.id,{kind:'colour',colour:args.colour},false);
              if(args.stitch_style||args.stitch_colour){const stitch:StitchSettings={};if(args.stitch_style)stitch.style=args.stitch_style as StitchSettings['style'];if(typeof args.stitch_colour==='string')stitch.color=args.stitch_colour;setState(prev=>({...prev,tshirtStitching:updateStitchSettings(prev.tshirtStitching??{},stitch,'bottom',false)}));}
              setRedesignSection('Construction');setConstructionTool('Hem & Cuffs');return {region:region.id,selection:patch};
            }
            if('source' in region&&region.source==='uploaded'&&(args.construction||args.depth_cm||args.opening_cm))throw new Error('An uploaded hem retains its uploaded geometry.');
            const patch:HemSettings={};
            if(args.construction){const construction=args.construction as HemSettings['construction'];if(baselineHoodie&&!hoodieFinishChoices(region.id).some(row=>row.id===construction))throw new Error('That construction is not available on this hem.');Object.assign(patch,{construction,finish:construction==='raw'||construction==='distressed'?'none':construction==='rib'||construction==='extended-rib'?'ribbed':'normal',depthCm:baselineHoodie?hoodieFinishDepth(construction!,region.id,garmentSelection.hoodieSleeve==='extended-short'):construction==='binding'?1:2.5,firstFoldCm:.8});}
            if(typeof args.depth_cm==='number')patch.depthCm=args.depth_cm;
            if(typeof args.opening_cm==='number')patch.openingCm=args.opening_cm;
            if(typeof args.colour==='string')patch.color=args.colour;
            if(typeof args.stitch_colour==='string')patch.stitchColor=args.stitch_colour;
            if(args.stitch_style)patch.stitchStyle=args.stitch_style as HemSettings['stitchStyle'];
            if(!Object.keys(patch).length)throw new Error('Provide a hem setting to change.');
            setState(prev=>({...prev,tshirtHemStyles:updateHemSettings({...prev.tshirtHemStyles,editing:{...prev.tshirtHemStyles?.editing,applyAll:false}},[region.id],region.id,patch)}));setRedesignSection('Construction');setConstructionTool('Hem & Cuffs');setHemRegion(region.id);return {region:region.id,settings:patch};
          }
          if(name==='edit_placed_fade'){
            const result=editPlacedFade(stateRef.current.garmentWash,args);
            setState(prev=>({...prev,garmentWash:result.wash}));setShowWash(true);setFadeId(result.id??null);if(args.view==='front'||args.view==='back')setShowFront(args.view==='front');setRedesignSection('Construction');setConstructionTool('Wash & Finish');return {id:result.id,placed_fades:result.wash.fades?.length??0,editable:true};
          }
          if(name==='edit_stitch_line'){
            const upload=stateRef.current.importedGarment,usual=upload?importedStitchSetup(upload,undefined,importedStitchesFromInk(upload)?INK_THREAD:'#b09c72') as StitchSettings:stateRef.current.tshirtStitching?.global;
            const result=editStitchLine(stateRef.current.tshirtStitching,args,usual);
            setState(prev=>({...prev,tshirtStitching:result.stitching}));setStitchLineId(null);if(args.view==='front'||args.view==='back')setShowFront(args.view==='front');setRedesignSection('Construction');setConstructionTool('Stitching');return {id:result.id,editable:true};
          }
          if(name==='edit_stitching'){
            const upload=stateRef.current.importedGarment;
            setRedesignSection('Construction');setConstructionTool('Stitching');
            if(upload){
              const part=typeof args.part==='string'?assistantStitchParts().find(row=>row.id===args.part):undefined;
              if(args.part&&!part)throw new Error('Choose a part id from controls.stitch_seams.parts.');
              if(!part&&args.region!=='all')throw new Error('On an uploaded garment use region all, or give a part id from controls.stitch_seams.parts.');
              const look=args.look?STITCH_LOOKS.find(item=>item.id===args.look):undefined;
              const patch={...look?.settings(isDarkCloth(primaryColor)),...stitchPatch(args),...(typeof args.show==='boolean'?{visible:args.show}:args.style||look?{visible:args.style!=='none'}:{})};
              if(!Object.keys(patch).length)throw new Error('Provide a stitch setting to change.');
              setState(prev=>{const garment=prev.importedGarment;if(!garment)return prev;
                if(part)return {...prev,importedGarment:{...garment,stitchOverrides:{...garment.stitchOverrides,[part.id]:{...garment.stitchOverrides?.[part.id],...patch}}}};
                const overrides=Object.fromEntries(Object.entries(garment.stitchOverrides??{}).map(([id,setup])=>[id,Object.fromEntries(Object.entries(setup).filter(([key])=>!(key in patch)))]).filter(([,setup])=>Object.keys(setup as object).length));
                return {...prev,importedGarment:{...garment,stitches:{...importedStitchSetup(garment,undefined,importedStitchesFromInk(garment)?INK_THREAD:'#b09c72'),...patch} as typeof garment.stitches,stitchOverrides:overrides}};});
              return {part:part?.label??'whole garment',settings:patch};
            }
            const next=editStitching(stateRef.current.tshirtStitching,args,assistantSeams(),isDarkCloth(state.partColors?.base??primaryColor));
            setState(prev=>({...prev,tshirtStitching:next}));if(args.region!=='all')setStitchRegion(args.region as StitchRegion);return {region:args.region,hidden:next.hidden,added:next.added,settings:args.region==='all'?next.global:next[args.region as StitchRegion]};
          }
          if(name==='get_settings'||name==='change_settings'){
            const current=stateRef.current,change=name==='change_settings';
            if(args.item==='trim'){
              const rows=current.garmentDetails??[],detail=rows.find(row=>row.id===args.id);
              if(!detail){if(change||args.id)throw new Error(`Choose a trim id: ${rows.map(row=>row.id).join(', ')||'there are no trims yet; add one with edit_detail'}.`);return rows.map(row=>({id:row.id,name:row.name,type:row.type}));}
              if(!change)return readTrim(detail);
              const next={...changeTrim(detail,args.changes),selected:true};
              setState(prev=>({...prev,garmentDetails:(prev.garmentDetails??[]).map(row=>row.id===detail.id?next:{...row,selected:false})}));setShowFront((detail.view??'front')==='front');setRedesignSection('Construction');setConstructionTool('Details & trims');return {id:detail.id,updated:true};
            }
            if(args.item==='fastener'){
              const garment=current.importedGarment;if(!garment)throw new Error('Only an uploaded garment has drawn snaps and buttons. Use edit_front_opening or edit_detail here.');
              const flaps=(['front','back'] as const).flatMap(view=>drawnFlaps(garment,view).map(flap=>({flap,view}))),found=flaps.find(row=>row.flap.id===args.id);
              if(!found){if(change||args.id)throw new Error(`Choose a fastener id: ${flaps.map(row=>row.flap.id).join(', ')||'this garment has none that open'}.`);return flaps.map(({flap,view})=>({id:flap.id,view,open:Boolean(garment.openFlaps?.includes(flap.id))}));}
              if(!change){const look=flapFastener(garment,found.flap,renderPartColors);return {id:found.flap.id,view:found.view,settings:{open:Boolean(garment.openFlaps?.includes(found.flap.id)),size:look.size,variant:look.variant},accepts:{...accepts(FASTENER_RULES),variant:(availableDetails.button??[]).map(row=>row.id).join(' | ')}};}
              const {open,...style}=checkChanges(args.changes,FASTENER_RULES);
              if(style.variant&&!availableDetails.button?.some(row=>row.id===style.variant))throw new Error(`variant must be one of ${(availableDetails.button??[]).map(row=>row.id).join(', ')}.`);
              setState(prev=>{let next=prev.importedGarment;if(!next)return prev;if(open!==undefined&&open!==Boolean(next.openFlaps?.includes(found.flap.id)))next=toggleFlap(next,found.flap.id);if(Object.keys(style).length)next=styleFlap(next,found.flap.id,style);return {...prev,importedGarment:next};});setShowFront(found.view==='front');return {id:found.flap.id,updated:true};
            }
            if(args.item==='measurement'){
              const list=current.customMeasurements??[],item=list.find(row=>row.id===args.id);
              if(!change)return {own_points:list.map(row=>({id:row.id,name:row.name,howTo:row.howTo,view:row.view,...row.line})),add_with_id:'new',all_points:Object.keys(assistantMeasurements),accepts:accepts(MEASURE_RULES),note:'tolerance works on every point; the rest only on your own points. Sizes are set with update_measurements.'};
              const changes=checkChanges(args.changes,MEASURE_RULES),{x1,y1,x2,y2,cm,tolerance,remove,...words}=changes as {x1?:number;y1?:number;x2?:number;y2?:number;cm?:number;tolerance?:number;remove?:boolean;name?:string;howTo?:string;view?:'front'|'back'};
              const line={x1:x1??item?.line.x1??.2,y1:y1??item?.line.y1??.5,x2:x2??item?.line.x2??.8,y2:y2??item?.line.y2??.5};
              if(args.id==='new'){
                if(!words.name||cm===undefined)throw new Error('A new measurement needs a name and its length in cm.');
                const added=addCustomMeasurement(current,{name:words.name,howTo:words.howTo,view:words.view??garmentView,line,cm:String(cm)});
                setState(prev=>{const next=addCustomMeasurement(prev,added.state.customMeasurements!.at(-1)!).state;return tolerance===undefined?next:{...next,measurementTolerances:{...next.measurementTolerances,[added.id]:{default:String(tolerance)}}};});setShowMeasurementGuides(true);setHighlightedMeasurementId(added.id);setRedesignSection('Fit & Measurements');return {id:added.id,editable:true};
              }
              if(!item&&!Object.hasOwn(assistantMeasurements,String(args.id)))throw new Error('Choose a measurement id, or new.');
              if(!item&&Object.keys(changes).some(key=>key!=='tolerance'))throw new Error('Only the tolerance of a built-in measurement is changed here; use update_measurements for its length.');
              setState(prev=>{let next:BuilderState=prev;if(item&&remove)return removeCustomMeasurement(next,item.id);if(item)next=updateCustomMeasurement(next,item.id,{...words,line});if(item&&cm!==undefined)next=editMeasurement(next,measurementPresetsFor(next),item.id,baseSize(next.measurementGrading),String(cm));if(tolerance!==undefined)next={...next,measurementTolerances:{...next.measurementTolerances,[String(args.id)]:{default:String(tolerance)}}};return next;});setShowMeasurementGuides(true);setRedesignSection('Fit & Measurements');return {id:args.id,updated:true};
            }
            throw new Error('Choose trim, label, packaging, measurement or fastener.');
          }
          if(name==='edit_material_settings'){
            if(args.part&&!fabricParts.some(row=>row.id===args.part))throw new Error('Choose an existing fabric part.');
            if(args.interior_fabric&&!FABRIC_LIBRARY.some(row=>row.id===args.interior_fabric))throw new Error('Choose an existing interior fabric.');
            setState(prev=>{const fabricAssignments=initializeFabricDefaults(garmentSvgType??'tshirt',prev.fabricAssignments),interior={matchExteriorFabric:true,matchExteriorColour:true,...fabricAssignments.interior};if(args.match_interior===true)Object.assign(interior,{matchExteriorFabric:true,matchExteriorColour:true,colourWasEdited:false});if(typeof args.interior_fabric==='string')Object.assign(interior,{matchExteriorFabric:false,fabricId:args.interior_fabric});if(typeof args.interior_colour==='string')Object.assign(interior,{matchExteriorColour:false,colourWasEdited:true,colour:args.interior_colour});return {...prev,fabricAssignments:{...fabricAssignments,interior},...(typeof args.texture==='number'?{fabricTextureIntensity:args.part?setPartTextureIntensity(prev.fabricTextureIntensity,String(args.part),args.texture):setGarmentTextureIntensity(prev.fabricTextureIntensity,args.texture)}:{})}});setRedesignSection('Materials & Colour');return {updated:true};
          }
          if(name==='edit_grading'){
            if(args.measurement&&!Object.hasOwn(assistantMeasurements,String(args.measurement)))throw new Error('Choose an existing measurement.');
            if(args.step_cm!==undefined&&!args.measurement)throw new Error('Choose the measurement for this grading increment.');
            setState(prev=>{let next=prev;if(args.base_size)next=changeBaseSize(next,measurementPresetsFor(next),args.base_size as typeof GARMENT_SIZES[number]);if(typeof args.step_cm==='number')next=applyGrade(next,measurementPresetsFor(next),String(args.measurement),{mode:'simple',stepCm:String(args.step_cm)});if(args.compare!==undefined||args.compare_first||args.compare_second)next={...next,measurementGrading:{...next.measurementGrading,baseSize:baseSize(next.measurementGrading),rows:next.measurementGrading?.rows??{},compare:{enabled:args.compare===undefined?next.measurementGrading?.compare?.enabled??true:Boolean(args.compare),first:(args.compare_first??next.measurementGrading?.compare?.first??'s') as typeof GARMENT_SIZES[number],second:(args.compare_second??next.measurementGrading?.compare?.second??'xl') as typeof GARMENT_SIZES[number]}}};return next});setRedesignSection('Fit & Measurements');setMeasurementTool('Advanced sizing');return {updated:true};
          }
          throw new Error('Unknown builder control.');
        },
        openDetails:()=>{setRedesignSection('Construction');setConstructionTool('Details & trims');setNeckCloseUp(false);setHemCloseUp(false)},
        placeDetailImage:async(id,dataUrl,name,signal)=>{
          const detail=(stateRef.current.garmentDetails??[]).find(row=>row.id===id);
          if(!detail||detail.type!=='patch')throw new Error('Choose a native patch or logo tab first.');
          const blob=await fetch(dataUrl,{signal}).then(response=>response.blob());
          const artwork=await readPatchArtwork(new File([blob],name,{type:blob.type}));
          if(signal.aborted)throw new DOMException('Stopped','AbortError');
          setState(prev=>({...prev,garmentDetails:(prev.garmentDetails??[]).map(row=>row.id===id?{...row,selected:true,patch:{...patchSettings(row.patch),...artwork,preserveColours:true}}:{...row,selected:false})}));setShowFront((detail.view??'front')==='front');setRedesignSection('Construction');setConstructionTool('Details & trims');return {id,editable:true,original_colours:true};
        },
        editFrontOpening:args=>{
          if(garmentView!=='front'||redesignSection!=='Construction'||constructionTool!=='Details & trims'){setShowFront(true);setRedesignSection('Construction');setConstructionTool('Details & trims');setNeckCloseUp(false);setHemCloseUp(false);return undefined;}
          if(!garmentDetailBounds?.openingGeometry)return undefined;
          const next=editFrontOpening(stateRef.current.garmentDetails??[],garmentDetailBounds,args as FrontOpeningRequest,primaryColor);
          setOpeningStage('final');
          setState(prev=>({...prev,garmentDetails:next.details}));
          const row=next.details.find(detail=>detail.id===next.id);
          return row?{id:row.id,...describeFrontOpening(row),editable:true}:{removed:true};
        },
        editDetail:args=>{
          setRedesignSection('Construction');setConstructionTool('Details & trims');
          const rows=stateRef.current.garmentDetails??[],action=String(args.action),source=rows.find(row=>row.id===args.id);
          if(action!=='add'&&!source)throw new Error('Choose an existing detail id.');
          if(action==='remove'){setState(prev=>({...prev,garmentDetails:(prev.garmentDetails??[]).filter(row=>row.id!==args.id)}));return {id:args.id,removed:true};}
          const type=(source?.type??args.type) as keyof typeof GARMENT_DETAIL_OPTIONS;
          if(!type||!Object.hasOwn(availableDetails,type))throw new Error('Choose a detail type available for this garment.');
          if(args.variant&&!availableDetails[type]?.some(row=>row.id===args.variant))throw new Error('Choose a native detail variant offered for this garment and view.');
          if(action==='add'&&type==='utility'&&!args.variant)throw new Error('Choose a utility variant from this preset’s native catalogue.');
          if(action==='opposite'){if(source!.opening)throw new Error('Constructed openings cannot be copied to the opposite view with this action.');const view=source!.view??'front';const next=copyDetailToOpposite(rows,source!,view);setState(prev=>({...prev,garmentDetails:next}));return {details:next.map(row=>({id:row.id,view:row.view}))};}
          let detail=action==='add'?createGarmentDetail(type,rows,typeof args.colour==='string'?args.colour:primaryColor,args.variant as never):{...source!};
          if(action==='duplicate')detail={...detail,id:crypto.randomUUID(),name:detail.name+' copy',copiedFromId:detail.id};
          detail={...detail,view:(args.view??detail.view??garmentView) as 'front'|'back',...(args.variant?{variant:args.variant as never}:{}),...(typeof args.x==='number'?{x:args.x}:{}),...(typeof args.y==='number'?{y:args.y}:{}),...(typeof args.scale==='number'?{scale:args.scale}:{}),...(typeof args.rotation==='number'?{rotation:args.rotation}:{}),...(typeof args.colour==='string'?{fill:args.colour}:{}),...(typeof args.stitch==='string'?{stitch:args.stitch}:{}),...(typeof args.hardware==='string'?{hardware:args.hardware}:{}),selected:true};
          if(typeof args.name==='string')detail.name=args.name;
          if(typeof args.hidden==='boolean')detail.hidden=args.hidden;
          if(typeof args.flip_x==='boolean')detail.flipX=args.flip_x;
          if(typeof args.flip_y==='boolean')detail.flipY=args.flip_y;
          if(args.zip){
            if(detail.type!=='zip')throw new Error('Zipper hardware controls apply to a zipper.');
            const zip=args.zip as Partial<GarmentDetail>;
            if(zip.zipPullStyle&&!ZIP_PULL_STYLES.some(row=>row.id===zip.zipPullStyle))throw new Error('Choose an existing zipper pull style.');
            if(zip.zipTeeth&&!ZIP_TEETH.some(row=>row.id===zip.zipTeeth))throw new Error('Choose an existing zip type.');
            if(zip.zipPullMaterial&&!ZIP_PULL_MATERIALS.some(row=>row.id===zip.zipPullMaterial))throw new Error('Choose an existing pull material.');
            if(zip.zipPullStyle)detail={...detail,zipPullArt:undefined};
            detail={...detail,...zip};
            if(detail.zipBottomOpening!==undefined)detail.zipBottomOpening=Math.min(detail.zipBottomOpening,Math.max(0,.9-(detail.zipSliderPosition??.34)));
          }
          if(args.cord){if(!['drawstring','hoodDetail'].includes(detail.type))throw new Error('Cord controls apply to a cord or hood trim.');detail.hoodieTrim={...detail.hoodieTrim,...args.cord as NonNullable<GarmentDetail['hoodieTrim']>};}
          if(args.patch){
            if(detail.type!=='patch')throw new Error('Patch settings apply to a patch/tab.');
            const previous=patchSettings(detail.patch),input=args.patch as NonNullable<GarmentDetail['patch']>,changed=input.material&&input.material!==previous.material;
            const patch=patchSettings({...previous,...(changed?{application:undefined,edgeStyle:undefined,depth:undefined,finish:undefined,preserveColours:undefined,textMethod:undefined,surfaceFinish:undefined}:{}),...input});
            const requested=(args.patch as {textMethod?:string}).textMethod;
            if(requested&&!patchTextMethods(patch.material).includes(requested as never))throw new Error('That wording method is not offered for this patch material.');
            if(input.shape&&input.shape!==previous.shape&&input.shape in PATCH_OUTLINES)detail={...detail,...reshapePatch(detail,{...patch,nodes:undefined},PATCH_OUTLINES[input.shape as PatchOutline].ratio)};else detail.patch=patch;
            const usual=changed&&input.material?PATCH_MATERIAL_COLOURS[input.material]:undefined;if(usual&&args.colour===undefined){detail.fill=usual.fill;if(usual.outline)detail.outline=usual.outline;}
          }
          if(detail.type==='zip'&&(args.x!==undefined||args.y!==undefined)&&args.native_x===undefined)throw new Error('Position zippers with native_x/native_y on the actual garment surfaces; read get_panelling and get_detail_geometry first.');
          if(typeof args.native_x==='number'||typeof args.native_y==='number'){
            if(detail.view!==garmentView)throw new Error('Show the requested garment side and read its geometry before positioning a trim.');
            if(!garmentDetailBounds)throw new Error('Call get_detail_geometry before native trim placement.');
            if(typeof args.native_x!=='number'||typeof args.native_y!=='number')throw new Error('Supply both native_x and native_y.');
            const start={x:args.native_x,y:args.native_y},hasEnd=args.native_end_x!==undefined||args.native_end_y!==undefined;
            if(hasEnd&&(detail.type!=='zip'||typeof args.native_end_x!=='number'||typeof args.native_end_y!=='number'))throw new Error('A zipper route needs both native end coordinates.');
            const end=hasEnd?{x:args.native_end_x as number,y:args.native_end_y as number}:start;
            const boundaries=(stateRef.current.panellingBoundaries??[]).filter(row=>inPanellingScope(row,panellingFit,detail.view??'front',stateRef.current.panellingSourceFit??panellingFit));
            if(!boundaries.length)throw new Error('Read get_panelling for garment surfaces before placing trims.');
            const surfaces=[...new Set(boundaries.map(row=>row.surfaceId))];
            for(let i=0;i<=12;i++){
              const point={x:start.x+(end.x-start.x)*i/12,y:start.y+(end.y-start.y)*i/12};
              if(!surfaces.some(surface=>pointInSurface(point,boundaries.filter(row=>row.surfaceId===surface))))throw new Error('That trim route falls outside the garment. Use the actual outlines from get_panelling and move it onto the fabric.');
            }
            const b=garmentDetailBounds,center={x:(start.x+end.x)/2,y:(start.y+end.y)/2};
            const placed=detailPlacement(detail,b);
            detail=setDetailTransform({...detail,freeResize:hasEnd?true:detail.freeResize},b,{x:(center.x-b.minX)/(b.maxX-b.minX),y:(center.y-b.minY)/(b.maxY-b.minY),...(hasEnd?{rotation:Math.atan2(end.y-start.y,end.x-start.x)*180/Math.PI-90}:{})});
            if(hasEnd)detail=setDetailTransform(detail,b,{width:placed.width,height:Math.hypot(end.x-start.x,end.y-start.y)});
            const result=detailPlacement(detail,b);
            if(Math.hypot(result.left+result.width/2-center.x,result.top+result.height/2-center.y)>2||hasEnd&&Math.abs(result.height-Math.hypot(end.x-start.x,end.y-start.y))>2)throw new Error('That trim size does not fit the requested route. Shorten it or move it farther onto the fabric.');
          }
          // A new zip is sewn into the garment, exactly like one added by hand, so it opens and stays on top of patterns.
          // The garment is only measured in Construction, so that happens as soon as it has been.
          if(action==='add'&&detail.type==='zip')zipToSew.current={id:detail.id,view:detail.view??'front',placement:typeof args.native_x==='number'||garmentSvgType==='trousers'?'free':'neckline',otherSide:detail.view===garmentView?undefined:garmentDetailBounds};
          setShowFront(detail.view==='front');
          setState(prev=>({...prev,garmentDetails:normaliseGarmentDetails([...rows.filter(row=>row.id!==detail.id).map(row=>({...row,selected:false})),detail])}));
          return {id:detail.id,type:detail.type,view:detail.view,x:detail.x,y:detail.y,editable:true};
        },
        panelling:args=>{
          if(!['hoodie','tshirt','trousers'].includes(garmentSvgType??'')&&!state.importedGarment)throw new Error('Panelling is not available for this garment.');
          if(args.action==='open'){setRedesignSection('Construction');setConstructionTool('Seams & panelling');setNeckCloseUp(false);setHemCloseUp(false);return;}
          const current=stateRef.current;
          const boundaries=(current.panellingBoundaries??[]).filter(row=>inPanellingScope(row,panellingFit,garmentView,current.panellingSourceFit??panellingFit));
          const seams=(current.panellingSeams??[]).filter(row=>inPanellingScope(row,panellingFit,garmentView,current.panellingSourceFit??panellingFit));
          if(args.action==='read')return {view:garmentView,fit:panellingFit,coordinate_system:'native 2048 × 2048 drawing',surfaces:boundaries.filter(row=>row.role==='outer').map(row=>({id:row.surfaceId,outline:row.points.filter((_,i)=>i%Math.max(1,Math.ceil(row.points.length/32))===0).map(p=>({x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}))})),seams:seams.map(({id,label,parentSurfaceId,anchors,mirrorLinked,finish,seamColour,threadColour,finishWidth,stitchLength})=>({id,label,parentSurfaceId,anchors,mirrorLinked,finish:finish??'plain',seamColour,threadColour,finishWidth,stitchLength})),panels:panellingPanels.map(row=>({id:row.id,parent:row.parentId,colour:panellingColourFor(row),...(row.opening?{opening:true}:{}),outline:row.points.filter((_,i)=>i%Math.max(1,Math.ceil(row.points.length/24))===0).map(p=>({x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}))}))};
          if(args.action==='opening'){
            const show=()=>{setRedesignSection('Construction');setConstructionTool('Seams & panelling');setNeckCloseUp(false);setHemCloseUp(false);};
            if(args.change==='open'||args.change==='close'){
              const panel=panellingPanels.find(row=>row.id===args.panel_id);
              if(!panel||!panel.seamIds.length)throw new Error('Choose a panel id made by a seam, from get_panelling.');
              setPanelOpenings([panel.id],args.change==='open');show();return {panels:[panel.id],open:args.change==='open'};
            }
            if(args.change==='undo'){setState(prev=>({...prev,panellingSeams:(prev.panellingSeams??[]).filter(row=>row.id!==args.seam_id)}));return;}
            if(args.change==='finish'){
              const seam=seams.find(row=>row.id===args.seam_id);if(!seam)return {panels:[]};
              const ids=[...new Set(linkedMirrorSeams([seam],1024,false).flatMap(row=>panelsInsideSeam(row,panellingPanels)).map(row=>row.id))];
              if(ids.length&&args.open)setPanelOpenings(ids,true);
              return {panels:ids};
            }
            if(!boundaries.some(row=>row.surfaceId===args.surface))throw new Error('Read get_panelling and choose an existing surface.');
            const own=args.points as {x:number;y:number}[]|undefined,corners=own&&own.length>2&&Math.hypot(own[0].x-own.at(-1)!.x,own[0].y-own.at(-1)!.y)<1?own.slice(0,-1):own;
            const box={x:Number(args.x),y:Number(args.y),width:Number(args.width),height:Number(args.height)},shape=INSET_SHAPES.find(row=>row.id===args.shape)?.id as InsetShape|undefined;
            if(corners&&(corners.length<3||corners.length>16||corners.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))))throw new Error('An outline needs 3–16 valid native drawing points.');
            if(!corners&&(!shape||!Object.values(box).every(Number.isFinite)||box.width<12||box.height<12))throw new Error('Give a shape with x, y, width and height, or 3–16 points.');
            const first=corners?.[0]&&{id:crypto.randomUUID(),...corners[0],handleMode:'corner' as const};
            const anchors:PanellingSeam['anchors']=corners&&first?[first,...corners.slice(1).map(p=>({id:crypto.randomUUID(),x:p.x,y:p.y,handleMode:'corner' as const})),{...first,id:crypto.randomUUID()}]:insetAnchors(shape!,box);
            const span=boxOf(anchors);if(args.mirror&&span.x<1024&&span.x+span.width>1024)throw new Error('Only mirror a shape that sits fully on one side of the centre line x 1024.');
            const id=crypto.randomUUID(),open=args.open!==false;
            const seam:PanellingSeam={id,label:String(args.name??(open?'Opening':'Shaped panel')),parentSurfaceId:String(args.surface),view:garmentView,fit:panellingFit,construction:'standard',anchors,...(args.mirror?{mirrorGroupId:id,mirrorLinked:true}:{})};
            setState(prev=>({...prev,panellingSourceFit:prev.panellingSourceFit??panellingFit,panellingSeams:[...(prev.panellingSeams??[]),seam]}));
            show();return {seam_id:id,open};
          }
          let points=args.points as {x:number;y:number;incoming?:{x:number;y:number};outgoing?:{x:number;y:number}}[];
          if(!Array.isArray(points)||points.length<2||points.length>16||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>2048||p.y<0||p.y>2048))throw new Error('A seam needs 2–16 valid native drawing points.');
          if(!boundaries.some(row=>row.surfaceId===args.surface))throw new Error('Read get_panelling and choose an existing surface.');
          const surfaceBoundaries=boundaries.filter(row=>row.surfaceId===args.surface);
          points=points.map((point,i)=>{
            if(i!==0&&i!==points.length-1)return point;
            const nearest=closestBoundaryPoint(point,surfaceBoundaries);
            if(!nearest||Math.hypot(nearest.point.x-point.x,nearest.point.y-point.y)>40)throw new Error('Panel seam ends must meet the chosen fabric boundary. Read its outline and place the ends within 40 native units of the edge.');
            return {...point,...nearest.point};
          });
          const existing=seams.find(row=>row.id===args.id);
          if(args.id&&!existing)throw new Error('Choose an existing seam in this fit and view.');
          const id=existing?.id??crypto.randomUUID();
          const seam:PanellingSeam={...existing,id,label:String(args.name??existing?.label??'Panel seam'),parentSurfaceId:String(args.surface),view:garmentView,fit:panellingFit,construction:'standard',anchors:points.map((point,i)=>({...point,id:existing?.anchors[i]?.id??crypto.randomUUID(),handleMode:point.incoming||point.outgoing?'independent':'corner'})),...(args.mirror?{mirrorGroupId:id}:{}),...panelSeamStyle(existing,args)};
          setState(prev=>({...prev,panellingSourceFit:prev.panellingSourceFit??panellingFit,panellingSeams:[...(prev.panellingSeams??[]).filter(row=>row.id!==id),seam]}));
          setRedesignSection('Construction');setConstructionTool('Seams & panelling');return {id,editable:true,surface:seam.parentSurfaceId};
        },
        colourways:(state.savedColourways??[]).map(row=>({id:row.id,name:row.name,palette:{base:row.design.colors[0]?.hex??primaryColor,...row.design.partColors} as Record<string,string>})),
        manageColourways:(action,name,id)=>{
          const current=stateRef.current,saved=current.savedColourways??[];
          if(action==='compare')return saved.map(row=>({id:row.id,name:row.name,design:row.design}));
          if(action==='save'){
            if(saved.length>=3)throw new Error('All three colourway slots are full. Switch to an existing one or manage slots in Colourways.');
            if(!name?.trim())throw new Error('Give the colourway a name.');
            const row={id:crypto.randomUUID(),name:name.trim(),design:captureColourway({...current,colors:current.colors.length?current.colors:[{hex:primaryColor,pantone:''}],partColors:{...panellingEffectiveColours,...current.partColors}})};
            setState(prev=>({...prev,savedColourways:[...(prev.savedColourways??[]),row],activeColourwayId:row.id}));return {id:row.id,name:row.name,design:row.design};
          }
          const row=saved.find(item=>item.id===id);if(!row)throw new Error('Choose a saved colourway id.');
          setState(prev=>({...prev,...restoreColourway(row,prev.tshirtHemStyles)}));return {id:row.id,name:row.name};
        },
        setFit:changeFit,
        setOption:(key,value)=>{
          if(key==='neck_finish'){setState(prev=>({...prev,neckFinish:value as NeckFinish}));setConstructionTool('Neck & Collar');return;}
          if(key==='shoulder_construction'){setState(prev=>({...prev,shoulderConstruction:value as BuilderState['shoulderConstruction']}));return;}
          if(baselineHoodie&&key.startsWith('hem:')){
            const id=key.slice(4),construction=value as import('../data/tshirtHemStyles').HemConstruction;
            if(!hemRegions.some(region=>region.id===id)||!hoodieFinishChoices(id).some(choice=>choice.id===construction))throw new Error('Choose an available hem construction.');
            setState(prev=>({...prev,tshirtHemStyles:{...prev.tshirtHemStyles,editing:{...prev.tshirtHemStyles?.editing,applyAll:false,regions:{...prev.tshirtHemStyles?.editing?.regions,[id]:{...prev.tshirtHemStyles?.editing?.regions?.[id],construction,finish:construction==='raw'||construction==='distressed'?'none':construction==='rib'||construction==='extended-rib'?'ribbed':'normal',depthCm:hoodieFinishDepth(construction,id,garmentSelection.hoodieSleeve==='extended-short'),firstFoldCm:.8}}}}}));setConstructionTool('Hem & Cuffs');setHemRegion(id);return;
          }
          if(baselineHoodie){setHoodieOption(key,value);return}
          if(baselineTank){const linked=garmentSelection.tankLinkOpenings!=='off'&&['tankNeckFinish','tankLeftFinish','tankRightFinish'].includes(key);changeTankConstruction(linked?{tankLeftFinish:value,tankRightFinish:value,...(['rib','self','raw'].includes(value)?{tankNeckFinish:value}:{})}:{[key]:value});return}
          if(baselineSweatpants){changeTrouserConstruction({[key]:value});return}
          if(!garmentSvgType)return;
          const step=[3,4].find(n=>getGarmentChoiceCategoriesForStep(garmentSvgType,n).includes(key));
          setState(prev=>({...prev,
            customAssetInstances:step?Object.fromEntries(Object.entries(prev.customAssetInstances??{}).filter(([,instance])=>{const asset=prev.customAssets?.find(item=>item.id===instance.definitionId);return instance.view!==garmentView||!asset||asset.category!==(step===3?'collar':'sleeve')})):prev.customAssetInstances,
            tshirtAssetSelection:applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,activeFit),...prev.tshirtAssetSelection,[key]:value},activeFit)}));
        },
        setGarmentColour:hex=>setState(prev=>({...prev,...palettePlacementPatch({...prev,colors:prev.colors.length?prev.colors:[{hex:primaryColor,pantone:''}]} as never,fabricParts,[hex.toUpperCase()],1,'All')})),
        setPartColour:(part,hex,linked)=>applyMaterialDrop(part,{kind:'colour',colour:hex.toUpperCase()},linked),
        setFabric:(fabricId,part)=>part?applyMaterialDrop(part,{kind:'fabric',fabricId},true):setState(prev=>({...prev,fabricAssignments:setGarmentFabric(initializeFabricDefaults(prev.garmentType,prev.fabricAssignments),fabricId)})),
        setMeasurement:(id,size,value)=>setState(prev=>editMeasurement(prev,measurementPresetsFor(prev),id,size,String(value))),
        setWash:patch=>{setState(prev=>({...prev,garmentWash:editWash(prev.garmentWash,patch,washKind)}));setShowWash(true);setRedesignSection('Construction');setConstructionTool('Wash & Finish')},
        openPage:page=>{
          if(page==='review'){setShowReviewDrawer(true);return;}
          if(page==='real_view'){window.dispatchEvent(new CustomEvent('ceriga-real-view-toggle'));return;}
          const tool:Record<string,string>={neck:'Neck & Collar',sleeves:'Sleeves',hems:'Hem & Cuffs',trims:'Details & trims',panels:'Seams & panelling',stitching:'Stitching',wash:'Wash & Finish'};
          if(tool[page]){setRedesignSection('Construction');setConstructionTool(tool[page] as typeof constructionTool);return;}
          setRedesignSection(({fit:'Fit & Measurements',fabric:'Materials & Colour',artwork:'Artwork & Graphics',labels:'Labels & Branding',packaging:'Packaging',quantities:'Order & quantities'} as const)[page as 'fit']??redesignSection);
        },
        setStitching:hex=>setState(prev=>({...prev,stitchingColor:hex,tshirtStitching:{...prev.tshirtStitching,global:{...prev.tshirtStitching?.global,color:hex}}} as BuilderState)),
        drawPart:({part,image,detailType,view},signal,onProgress)=>new Promise((resolve,reject)=>{
          const category:CustomAssetCategory=part==='neckline'?'collar':part==='hood'?'hood':part==='sleeve'?'sleeve':'pocket';
          const family=baselineTank?'tanktop':garmentSvgType;
          if(!family||state.importedGarment||!supportsCustomCategory(family,category))return reject(new Error(`Drawing a custom ${part} from a photo isn't available for this garment.`));
          if(category==='hood'&&garmentSelection.hoodieStyle==='crewneck')return reject(new Error('This hoodie has no hood. Switch it to a hood first.'));
          if(category==='collar'&&baselineHoodie&&garmentSelection.hoodieStyle!=='crewneck')return reject(new Error('This hoodie has a hood; draw a custom hood instead.'));
          const wantFront=category==='pocket'?view!=='back':true;
          const start=()=>setPartJob({category,key:Date.now(),image,signal,detailType:category==='pocket'?part as 'pocket'|'button'|'zip'|'patch':undefined,onProgress,
            onDone:result=>{setPartJob(null);if(result.ok)resolve(result);else reject(new Error((result as {error:string}).error))}});
          if(showFront!==wantFront){setShowFront(wantFront);window.setTimeout(start,60)}else start();
        }),
        addNote:(section,text)=>setState(prev=>{const key=section as keyof BuilderState['extraDetails'];const current=prev.extraDetails[key]?.trim();return {...prev,extraDetails:{...prev.extraDetails,[key]:current?`${current}\n${text}`:text}}}),
      },
      artwork:{
        read:()=>{const project=studioAssetWorkspace.project;return project?{elements:aiBatchRef.current?.asset?.workingElements??project.elements,selectedId:aiBatchRef.current?.asset?aiBatchRef.current.asset.workingSelectedId:studioAssetWorkspace.selectedId,scene:assistantArtworkScene(),kind:'asset',name:project.name}:{elements:resolveBaseStudioArtwork(stateRef.current),selectedId:stateRef.current.printsLayerSelectedId??null,scene:assistantArtworkScene(),kind:'garment'}},
        write:(elements,selectedId)=>{if(studioAssetWorkspace.project){const asset=aiBatchRef.current?.asset;if(asset){asset.workingElements=elements;if(selectedId!==undefined)asset.workingSelectedId=selectedId}studioAssetWorkspace.changeProject({elements},selectedId,{transient:Boolean(aiBatchRef.current)})}else {studioChange(elements,selectedId??undefined);if(selectedId) {artworkTools.setSelectionIds([selectedId]);const element=elements.find(item=>item.id===selectedId);if(element){artworkTools.setPanel(element.type==='pattern'?'patterns':element.type==='text'?'text':element.type==='shape'?'shapes':'upload');artworkTools.setTool('select')}}}},
        select:id=>{if(studioAssetWorkspace.project){if(aiBatchRef.current?.asset)aiBatchRef.current.asset.workingSelectedId=id;studioAssetWorkspace.select(id)}else studioSelect(id)},
        resizeCanvas:(size,elements)=>{if(!studioAssetWorkspace.project)return;const asset=aiBatchRef.current?.asset;if(asset){asset.workingSize=size;asset.workingElements=elements}studioAssetWorkspace.changeProject({...size,elements},undefined,{transient:Boolean(aiBatchRef.current)})},
        showSide:side=>{setShowFront(side==='front');studioSelect(null)},
        patternTargets:fabricParts.map(part=>part.id),
      },
      showSection:section=>{if(!studioAssetWorkspace.project)setRedesignSection(current=>current===section?current:section)},
      labels:{read:()=>({labels:stateRef.current.garmentLabels??[],selectedId:garmentLabelSelectedRef.current}),write:(labels,selectedId)=>{setState(prev=>({...prev,garmentLabels:labels}));if(selectedId!==undefined){garmentLabelSelectedRef.current=selectedId;setGarmentLabelSelectedId(selectedId)}}},
      packaging:{read:()=>stateRef.current.packagingDesign??packagingValue,write:value=>changePackaging(value)},
      batch:{
        begin:label=>{
          const project=studioAssetWorkspace.project;
          aiBatchRef.current={snapshot:cloneBuilderState(stateRef.current),working:stateRef.current,token:{recorded:false},...(project?{asset:{elements:project.elements,workingElements:project.elements,selectedId:studioAssetWorkspace.selectedId,workingSelectedId:studioAssetWorkspace.selectedId,size:{width:project.width,height:project.height},workingSize:{width:project.width,height:project.height}}}:{})};
          if(!project){aiHistoryRef.current=aiBatchRef.current.token;captureVersion({manual:true,label:`Before Ceriga AI: ${label}`.slice(0,80)})}
        },
        commit:()=>{
          const batch=aiBatchRef.current;aiBatchRef.current=null;aiHistoryRef.current=null;if(!batch)return null;
          const workspace=studioAssetWorkspace;
          if(batch.asset){
            const project=workspace.project;const size=batch.asset.workingSize,oldSize=batch.asset.size,resized=size.width!==oldSize.width||size.height!==oldSize.height;if(!project||batch.asset.workingElements===batch.asset.elements&&!resized)return null;
            // Edits were live but untracked; record them now as one undo step.
            const final=batch.asset.workingElements,selected=batch.asset.workingSelectedId,before=batch.asset.elements;
            workspace.changeProject({elements:before,...(resized?oldSize:{})},batch.asset.selectedId,{transient:true});workspace.changeProject({elements:final,...(resized?size:{})},selected);
            return {isLatest:()=>assistantHost.current?.artwork.read().elements===final,undo:()=>workspace.undo(),restore:()=>workspace.changeProject({elements:before,...(resized?oldSize:{})},null)} satisfies BatchHandle;
          }
          if(!batch.token.recorded)return null;
          const after=batch.working,before=batch.snapshot;stateRef.current=after;_setStateRaw(after);
          return {isLatest:()=>builderStatesEqual(stateRef.current,after),undo,restore:()=>setState(()=>cloneBuilderState(before))} satisfies BatchHandle;
        },
        rollback:()=>{
          const batch=aiBatchRef.current;aiBatchRef.current=null;aiHistoryRef.current=null;if(!batch)return;
          if(batch.asset){studioAssetWorkspace.changeProject({elements:batch.asset.elements,...batch.asset.size},batch.asset.selectedId,{transient:true});return}
          stateRef.current=batch.snapshot;_setStateRaw(batch.snapshot);
          if(batch.token.recorded){undoStackRef.current.pop();syncHistoryAvailability()}
        },
      },
    };
    const assistantButton=layoutTier==='phone'?undefined:<button type="button" className="cai-toggle" aria-pressed={assistantOpen} onClick={()=>setAssistantOpen(v=>!v)}><WoolMark size={15}/>Ceriga AI</button>;
    return <ArtworkProvider layoutKey={garmentLayoutKey(state)} onGarmentFrames={registerArtworkFrames} onArtworkFaces={registerArtworkFaces} sourceElements={resolveBaseStudioArtwork(state)} overrides={state.artworkSlotOverrides??EMPTY_ARTWORK_OVERRIDES} colourwayId={state.activeColourwayId} onSelectArtwork={studioSelect} onOverrides={artworkSlotOverrides=>setState(prev=>({...prev,artworkSlotOverrides,savedColourways:prev.savedColourways?.map(colourway=>colourway.id===prev.activeColourwayId?{...colourway,design:{...colourway.design,artworkSlotOverrides}}:colourway)}))}><ProductArtworkHistoryContext.Provider value={{onUndo:undo,onRedo:redo,canUndo:undoAvailable,canRedo:redoAvailable}}><AssetWorkspaceProvider value={studioAssetWorkspace} assistant={assistantButton}><SizeComparisonContext.Provider value={{measurements:state.measurements,presets:reviewPresets,grading:state.measurementGrading,enabled:redesignSection==='Fit & Measurements'&&measurementTool==='Advanced sizing'&&Boolean(state.measurementGrading?.compare?.enabled)}}><MeasurementValueContext.Provider value={{measurements:Object.fromEntries(Object.entries(reviewPresets).map(([id,defaults])=>[id,{...defaults,...state.measurements[id]}])),unit:state.measurementUnit,baseSize:baseSize(state.measurementGrading),view:showFront?'front':'back',custom:state.customMeasurements,dragIds:baselineTank||baselineSweatpants?Object.keys(reviewPresets):baselineHoodie||nativeTee?SHAPING_MEASUREMENTS:undefined,onCommit:(id,size,value)=>setState(prev=>editMeasurement(prev,measurementPresetsFor(prev),id,size,value)),onCustomLine:(id,line,cm)=>setState(prev=>editMeasurement(updateCustomMeasurement(prev,id,{line}),measurementPresetsFor(prev),id,baseSize(prev.measurementGrading),cm))}}>{sharedEditor}{realView&&!assetParam&&!projectHydrating&&<ArtworkRealView hostRef={assistantHost} project={realViewProject} view={showFront?'front':'back'} design={state} onClose={()=>setRealView(false)} onTurn={side=>setShowFront(side==='front')} sides={realViewSides}/>}{assetParam&&!studioAssetWorkspace.project&&<div className="cl-cover"><CerigaLoader variant="inline" tone="light" label="Opening Artwork Studio" delay={0.1}/></div>}<GarmentImportProvider enabled={importPending} mode={designUpload?'design':'garment'} value={state.importedGarment} view={garmentView} onView={view=>setShowFront(view==='front')} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onChange={changeImport} onReplace={clearImport} onAccept={acceptImport} onColour={colour=>setState(previous=>previous.colors[0]?.hex===colour.toUpperCase()?previous:{...previous,colors:[{hex:colour.toUpperCase(),pantone:""},...previous.colors.slice(1)]})}><BuilderShell hiddenSections={[]} importedConstruction={importedConstruction} oneSize={madeProduct?.oneSize} importFlow={importPending?{canvas:children=><GarmentImportCanvas>{children}</GarmentImportCanvas>,inspector:<GarmentImportPanel/>}:undefined} canvasWrap={state.importedGarment?.accepted?children=><GarmentBackCanvas>{children}</GarmentBackCanvas>:undefined} tankTop={baselineTank} sweatpants={baselineSweatpants} fixedHoodie={baselineHoodie} materialTool={materialTool} onMaterialTool={tool=>{setMaterialTool(tool);setMaterialBrush(null)}} sizeComparison={measurementTool==='Advanced sizing'&&redesignSection==='Fit & Measurements'?state.measurementGrading?.compare:undefined} reviewOpen={showReviewDrawer} onReview={()=>setShowReviewDrawer(v=>!v)} onWorkspaceFit={()=>{setPreviewZoom(previewZoomDefault);setPreviewPan({x:0,y:0})}} section={redesignSection} onSection={section=>{setRedesignSection(section);if(section==='Labels & Branding'&&!garmentLabelSelectedId)setGarmentLabelSelectedId(state.garmentLabels?.[0]?.id??null);if(section==='Fit & Measurements')setMeasurementTool('Core measurements')}} tool={pageReferenceOpen?'Upload reference':measurementTool} onTool={tool=>{if(tool==='Upload reference'){setPageReferenceOpen(v=>!v);return}setPageReferenceOpen(false);setRedesignSection('Fit & Measurements');setMeasurementTool(tool)}} constructionTool={constructionTool} onConstructionTool={setConstructionTool} inspector={shellInspector} topbar={<BuilderTopBar onSaveVersion={saveManualVersion} name={importPending&&!searchParams.get('name')?.trim()&&(projectName===product?.name||/^untitled/i.test(projectName))?'':projectName} onName={setProjectName} background={previewBackground} onBackground={setPreviewBackground} onUndo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.undo:undo} onRedo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.redo:redo} canUndo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.canUndo:undoAvailable} canRedo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.canRedo:redoAvailable} onHistory={()=>setShowVersionHistory(true)} onReview={()=>setShowReviewDrawer(true)} onSave={()=>handleSave(false)} status={saving?'Saving…':!networkOnline?'Offline':saveError?'Not synced':dirty?'Saving…':'Saved'} assistant={assistantButton}/>}>{redesignSection==='Order & quantities'?<OrderQuantitiesStudio oneSize={madeProduct?.oneSize} garmentFrame={baselineTank?garmentFrameStyle(tankDrawingFrame(),layoutTier==='phone',previewZoomDefault*garmentZoomBaseline):undefined} garmentScale={baselineSweatpants?1.45:1} selectedRunId={orderRunId} colour={primaryColor} name={projectName} plan={state.orderQuantities} onChange={orderQuantities=>setState(prev=>({...prev,orderQuantities}))} garment={<StudioArtworkPreview elements={studioArtwork} view="front" garment={<TshirtSvgPreview savedPanelling={savedPanellingForView('front')} semanticPanels={semanticPanelsForView('front')} garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView="front" fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} partColors={renderPartColors} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} stitchingColor={state.stitchingColor} garmentDetails={state.garmentDetails} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} garmentLabels={state.garmentLabels} className="h-full w-full min-h-0"/>}/>}/>:redesignSection==='Artwork & Graphics'?<PrintDesignCanvas referenceWidthCm={Number(state.measurements.chestWidth?.m)||50} drawingBounds={canvasDrawingBounds} garmentZoomBaseline={garmentZoomBaseline} history={{onUndo:undo,onRedo:redo,canUndo:undoAvailable,canRedo:redoAvailable}} elements={studioArtwork} onChange={studioChange} selectedId={state.printsLayerSelectedId} onSelect={studioSelect} side={showFront?'front':'back'} onSide={side=>{setShowFront(side==='front');studioSelect(null)}} zoom={artworkZoom} onZoom={setArtworkZoom} onFit={()=>setArtworkZoom(100)} garment={<TshirtSvgPreview {...(artworkTools.tool==='select'&&!artworkTools.pathEditingId?{detailEditor:{...quickDetailEditor,onOpenDetail:undefined},onDetailsChange:(details:GarmentDetail[])=>setState(prev=>({...prev,garmentDetails:normaliseGarmentDetails(details)}))}:{})} renderMeasurementsDeps={[showFront,updateRedesignDrawingBounds]} renderMeasurements={(sources,bounds)=><CustomAssetMeasurementLayer showGuides={false} sources={sources} bounds={bounds} view={showFront?'front':'back'} onDrawingBounds={updateRedesignDrawingBounds} presentation="redesign"/>} savedPanelling={savedPanellingForView(garmentView)} semanticPanels={panellingPanels} garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={showFront?'front':'back'} partColors={renderPartColors} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} garmentDetails={state.garmentDetails} garmentLabels={state.garmentLabels} labelReferenceWidthMm={Number(state.measurements.chestWidth?.m) * 10 || undefined} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} stitchingColor={state.stitchingColor} className="h-full w-full min-h-0"/>}/>:redesignSection==='Labels & Branding'?<div className="label-preview-studio"><GarmentLabelsPreview onGarmentFrameStyle={baselineTank ? zoom=>garmentFrameStyle(tankDrawingFrame(),layoutTier==='phone',previewZoomDefault * garmentZoomBaseline * zoom) : baselineHoodie && garmentSelection.hoodieStyle === 'crewneck' ? zoom=>garmentFrameStyle(hoodieFrame,layoutTier==='phone',previewZoomDefault * garmentZoomBaseline * zoom) : undefined} onArtworkSelect={id=>selectPreviewArtwork(id)} artwork={studioArtwork} studio closeUpRequest={labelCloseUpRequest} labels={state.garmentLabels??[]} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId} tagView={garmentLabelTagView} onTagViewChange={setGarmentLabelTagView} onChange={garmentLabels=>setState(prev=>({...prev,garmentLabels}))} garmentProps={{savedPanelling:savedPanellingForView(garmentView),semanticPanels:panellingPanels,garmentType:garmentSvgType,color:primaryColor,selection:garmentSelection,fit:activeFit,fabricAssignments:state.fabricAssignments,fabricTextureIntensity:state.fabricTextureIntensity,garmentWash:washProcessAllowed?washProcess:{...washProcess,type:'none'},showWash,detailView:garmentView,partColors:renderPartColors,tshirtHemStyles:state.tshirtHemStyles,neckFinish:state.neckFinish,tshirtStitching:state.tshirtStitching,stitchingColor:state.stitchingColor,garmentDetails:state.garmentDetails,customAssetState:state,customCollar:state.customCollar,customCollars:state.customCollars,layerTransforms:state.tshirtLayerTransforms,labelReferenceWidthMm:Number(baselineSweatpants?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m)*10||undefined,className:'h-full w-full min-h-0'}}/></div>:redesignSection==='Packaging'?<PackagingStudioPreview garmentPreview={garmentSvgType?(reverse)=><StudioArtworkPreview onArtworkSelect={id=>selectPreviewArtwork(id,reverse?'back':'front')} elements={studioArtwork} view={reverse?'back':'front'} garment={<TshirtSvgPreview savedPanelling={savedPanellingForView(reverse?'back':'front')} semanticPanels={semanticPanelsForView(reverse?'back':'front')} garmentType={garmentSvgType} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={reverse?'back':'front'} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} neckTrimColor={state.neckTrimColor} sleeveTrimColor={state.sleeveTrimColor} cuffTrimColor={state.cuffTrimColor} pocketTrimColor={state.pocketTrimColor} stitchingColor={state.stitchingColor} partColors={state.partColors} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} garmentDetails={state.garmentDetails} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} garmentLabels={state.garmentLabels} className="h-full w-full min-h-0"/>}/>:undefined} design={packagingDesign} garmentColor={primaryColor} garmentType={baselineTank?'tanktop':garmentSvgType??'garment'} onChange={design=>changePackaging({...packagingValue,designs:{...packagingValue.designs,[packagingValue.active]:design}})} selectedId={state.packagingLayerSelectedId} onSelect={id=>setState(prev=>({...prev,packagingLayerSelectedId:id}))} limited={packagingBoundary} onBoundary={setPackagingBoundary}/>:<div ref={previewShellRef} className="new-builder-canvas" onPointerDown={event=>{if(redesignSection!=='Materials & Colour')return;const target=event.target as Element;if(target.closest('[data-tshirt-hit-target],[data-construction-region-hit],[data-tshirt-selection],button,input,select,textarea,[role="button"],[role="slider"]'))return;setTshirtLayerSelectedId(null);setMaterialBrush(null)}} data-material-brush={redesignSection==='Materials & Colour'?materialBrush?.kind:undefined} style={previewSurfaceStyle}>{redesignSection==='Materials & Colour'&&<ColourwayCanvasBar state={{...state,colors:state.colors.length?state.colors:[{hex:primaryColor,pantone:''}],partColors:{...panellingEffectiveColours,...state.partColors}}} onChange={patch=>{if('activeColourwayId' in patch)setMaterialBrush(null);setState(prev=>({...prev,...patch}))}} onOpen={()=>setMaterialTool('Colourways')}/>} <div className="new-canvas-area" onPointerDownCapture={e=>{if(redesignSection==='Construction'&&constructionTool==='Details & trims'&&e.button===0&&!(e.target as Element).closest('[data-detail-id],[data-opening-id],[data-measurement-guide],[data-asset-measurement],[data-tshirt-selection]'))selectGarmentDetail(null)}} onPointerDown={e=>{if(!(e.target as Element).closest('[data-measurement-guide],[data-asset-measurement]'))beginCanvasPanFromPointer(e)}}><div ref={previewStageRef} className="new-canvas-stage" style={{transform:`translate(${Math.round(previewPan.x)}px, ${Math.round(previewPan.y)}px)`,transition:'none'}}><div className="new-drawing-frame" style={{...garmentFrameStyle(canvasDrawingBounds,layoutTier==='phone',previewZoom * garmentZoomBaseline),opacity:frameKnown||canvasDrawingBounds!==redesignDrawingBounds?undefined:0}}> <MeasurementMotionContext.Provider value={JSON.stringify(state.measurements)}><MeasurementPreview showGuides={redesignSection==='Fit & Measurements'&&showMeasurementGuides&&!importPending}  onDrawingBounds={updateRedesignDrawingBounds} presentation="redesign" onGuideSelect={setHighlightedMeasurementId}

                garmentType={garmentSvgType ?? displayState.garmentType}
                color={displayPrimary}
                selection={garmentSelection}
                fit={displayState.fit||activeFit}
                partColors={displayPartColors}
                tshirtHemStyles={displayState.tshirtHemStyles}
                neckFinish={displayState.neckFinish}
                tshirtStitching={displayState.tshirtStitching}
                stitchingColor={displayState.stitchingColor}
                garmentDetails={displayState.garmentDetails}
                detailView={showFront ? 'front' : 'back'}
                highlightedMeasurementId={highlightedMeasurementId}
                prints={displayState.prints} printFade={showWash?garmentWash.printFade:0} studioArtwork={studioArtwork} onArtworkSelect={panellingActive||redesignSection==='Materials & Colour'&&materialBrush?undefined:id=>selectPreviewArtwork(id)}
                measurementUnit={displayState.measurementUnit}
                selectedAssetId={selectedMeasurementAssetId}
                onAssetSelect={setSelectedMeasurementAssetId}
                onAssetMeasurementsChange={setAssetMeasurementSnapshot}
                sharedGarmentProps={{ onRegistrationLayersChange:registerGarmentLayers,onFlapToggle:flapClicks?(id:string)=>setState(previous=>previous.importedGarment?{...previous,importedGarment:toggleFlap(previous.importedGarment,id)}:previous):undefined,onHoodToggle:hoodClicks?()=>setHoodieOption('hoodiePosition',hoodiePosition[0]==='relaxed'?'raised':'relaxed'):undefined,semanticPanels:panellingPanels,savedPanelling:panellingActive?undefined:{seams:panellingSeams,mirror:panellingMirror,boundaries:panellingBoundaries}, ...(panellingActive&&(garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(displayState.importedGarment))?{showSelectionHint:false,semanticPanels:panellingPanels,renderPanellingOverlay:(geometryMarkup:string)=><Suspense fallback={null}><LazyPanellingCanvas key={garmentView+':'+panellingFit} className="builder-panelling-canvas absolute inset-0 h-full w-full z-[180]" editAction={panellingEditAction} hintedPanelId={panellingHint} drawMode={panellingDrawMode} insetShape={panellingShape} measure={panellingCmPerUnit?units=>state.measurementUnit==='in'?`${(units*panellingCmPerUnit/2.54).toFixed(1)} in`:`${(units*panellingCmPerUnit).toFixed(1)} cm`:undefined} onToolChange={tool=>{setPanellingTool(tool);setPanellingEditAction('reshape')}} ref={panellingCanvasRef} surfaceAware overlayOnly garmentMarkup={geometryMarkup} seamColour="#141414" parentSurfaceId="base" parentLabel="Garment" parentFill={renderPartColors.base??primaryColor} boundaries={panellingBoundaries} symmetryAxis={1024} seams={panellingSeams} panels={panellingPanels} mirror={mirrorNewSeam} legacyMirror={panellingMirror} tool={panellingTool==='pen'?'pen':'select'} selectedPanelId={selectedPanelId} onSeamsChange={updatePanellingSeams} onPanelSelect={setSelectedPanelId} onBoundariesChange={updatePanellingBoundaries} onDrawingStateChange={active=>setPanellingDraftPointCount(active?1:0)} onSelectionChange={selectPanellingSeam}/></Suspense>}:{}), ...(redesignSection==='Construction'&&constructionTool==='Wash & Finish'?{garmentWash,washTool:washPainting&&washProcessAllowed&&washCapabilities(washProcess.type).local?washTool:undefined,onWashToolChange:setWashTool,onWashChange:(wash:GarmentWash)=>changeWash({...wash,specification:{notes:wash.specification?.notes??'',confirmed:false}}),fadeEditor:washPainting?undefined:{selectedId:fadeId,onSelect:setFadeId},showSelectionHint:false}:{}), ...(redesignSection==='Construction'&&constructionTool==='Stitching'&&!displayState.importedGarment?{stitchEditor}:{}), ...(displayState.importedGarment?{onDetailBoundsChange:setGarmentDetailBounds}:{}), ...(redesignSection==='Construction'&&constructionTool==='Stitching'?{stitchLineTools:{selectedId:stitchLineId,onSelect:setStitchLineId,drawing:stitchDrawing,onDrawn:addStitchLine,onChange:setStitchLines}}:{}), ...(redesignSection==='Construction'&&constructionTool==='Details & trims'?{selectedDetailId:selectedGarmentDetailId,onDetailBoundsChange:setGarmentDetailBounds,onBuiltinDetailsChange:updateBuiltinDetails,detailEditor,onDetailSelect:selectGarmentDetail,onDetailsChange:(details:GarmentDetail[])=>setState(prev=>({...prev,garmentDetails:normaliseGarmentDetails(details)}))}:quickDetails?{detailEditor:quickDetailEditor,onDetailsChange:(details:GarmentDetail[])=>setState(prev=>({...prev,garmentDetails:normaliseGarmentDetails(details)}))}:{}), ...(redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?{showSelectionHint:false,selectedLayerId:activeHemRegion,onSelectedLayerChange:(id:string|null)=>{if(id)selectHemPart(id)},materialHighlightIds:displayState.tshirtHemStyles?.editing?.applyAll!==false?hemRegions.map(r=>r.id):[activeHemRegion]}:{}), partFocus:redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?(hemCloseUp?(baselineTank?(garmentSelection.tankHem==='raw'?'rawHem':'bodyHem'):activeHemRegion):'garment'):redesignSection==='Construction'&&['Neck & Collar','Sleeves'].includes(constructionTool)?(neckCloseUp&&(!baselineTank||constructionTool==='Neck & Collar'&&garmentSelection.tankNeckFinish!=='raw')?(constructionTool==='Sleeves'?'sleeveLeft':baselineHoodie&&hoodieStyle!=='crewneck'?'hood':'neck'):'garment'):undefined, fabricAssignments:displayState.fabricAssignments,fabricTextureIntensity:displayState.fabricTextureIntensity,technicalView, ...(redesignSection==='Materials & Colour'?{showSelectionHint:false,materialHighlightIds:tshirtLayerSelectedId&&materialGroupFor(tshirtLayerSelectedId)?.group&&!displayState.fabricAssignments?.unlinkedGroups?.includes(materialGroupFor(tshirtLayerSelectedId)!.group!)?materialGroupFor(tshirtLayerSelectedId)!.partIds:[],selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>{if(id&&!fabricParts.some(p=>p.id===id))return;if(id)pickMaterialPart();setTshirtLayerSelectedId(id as GarmentLayerId|null)},onMaterialDrop:(id:string,material:MaterialDrop)=>{const group=materialGroupFor(id);const unlinked=material.kind==='fabric'?state.fabricAssignments?.unlinkedGroups:state.colourDefaults?.unlinkedGroups;applyMaterialDrop(id,material,Boolean(group?.group&&!unlinked?.includes(group.group)));setTshirtLayerSelectedId(id as GarmentLayerId)}}:{}), customAssetState: displayState, garmentWash: washProcessAllowed?washProcess:{...washProcess,type:'none'}, showWash, layerTransforms: displayState.tshirtLayerTransforms,
                  // An upload's pockets, flaps and patches move and resize on its Details & trims page.
                  ...(displayState.importedGarment&&redesignSection==='Construction'&&constructionTool==='Stitching'?{selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>setTshirtLayerSelectedId(id as GarmentLayerId|null)}:{}),...(displayState.importedGarment&&redesignSection==='Construction'&&constructionTool==='Details & trims'?{selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>setTshirtLayerSelectedId(id as GarmentLayerId|null),onLayerTransformChange:(id:string,transform:TshirtLayerTransform)=>setState(prev=>({...prev,tshirtLayerTransforms:{...prev.tshirtLayerTransforms,[id]:transform}}))}:{}),
                  garmentLabels: displayState.garmentLabels, labelReferenceWidthMm: (productWidthCm(displayState) ?? Number(displayState.measurements.chestWidth?.m)) * 10 || undefined,
                  customCollar: displayState.customCollar, customCollars: displayState.customCollars,
                  neckTrimColor: displayState.neckTrimColor, sleeveTrimColor: displayState.sleeveTrimColor,
                  cuffTrimColor: displayState.cuffTrimColor, pocketTrimColor: displayState.pocketTrimColor }}
              /></MeasurementMotionContext.Provider></div></div></div>{measurementTool==='Advanced sizing'&&state.measurementGrading?.compare?.enabled&&<div className="size-comparison-legend"><span><i/>{state.measurementGrading.compare.first.toUpperCase()}</span><span><i/>{state.measurementGrading.compare.second.toUpperCase()}</span></div>}{realView&&!projectHydrating&&<RealView hostRef={assistantHost} project={realViewProject} view={showFront?'front':'back'} design={state} zoom={previewZoom/100} pan={previewPan} onPan={next=>{previewPanRef.current=next;setPreviewPan(next)}} onClose={()=>setRealView(false)} onTurn={side=>setShowFront(side==='front')} sides={realViewSides}/>}{/* Phase 1: one bottom-centre canvas toolbar (view · zoom · guides); same controls and handlers as before, relocated. */}<div className="cx cx-canvas-toolbar canvas-dock" role="toolbar" aria-label="Canvas controls"><div className="new-view-switch" role="group" aria-label="Garment view"><button aria-pressed={showFront} onClick={()=>{setShowFront(true);setSelectedMeasurementAssetId(null);setHighlightedMeasurementId(null)}}>Front</button><button aria-pressed={!showFront} onClick={()=>{setShowFront(false);setSelectedMeasurementAssetId(null);setHighlightedMeasurementId(null)}}>Back</button></div>{state.importedGarment?.accepted&&!showFront&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={state.backMatchesFront!==false} aria-label="Back matches the front's colours, fabrics and fades" onClick={()=>setState(previous=>({...previous,backMatchesFront:previous.backMatchesFront===false}))}>{state.backMatchesFront!==false?'Matches front':'Back on its own'}</button></>}<GarmentBackToCheck/><span className="cx-toolbar-sep" aria-hidden="true"/><CanvasZoom className="new-zoom-control" value={previewZoom} min={PREVIEW_ZOOM_MIN} max={previewZoomMax} onChange={setPreviewZoom} onFit={()=>{setPreviewZoom(previewZoomDefault);setPreviewPan({x:0,y:0})}}/><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={realView} onClick={()=>setRealView(v=>!v)}>Real view</button>{redesignSection==='Fit & Measurements'&&<><span className="cx-toolbar-sep" aria-hidden="true"/><MeasurementGuidesToggle checked={showMeasurementGuides} onChange={setShowMeasurementGuides}/></>}
        {/* Seams & panelling: Draw / Edit and their actions live in the floating bar (moved from a separate canvas strip). */}
        {panellingActive&&(garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(state.importedGarment))&&<><span className="cx-toolbar-sep" aria-hidden="true"/><div className="cx-dock-group" role="group" aria-label="Seam drawing">{([['slice','Slice'],['points','Points'],['freehand','Draw'],['shape','Shape']] as const).map(([mode,label])=><button key={mode} type="button" className="cx-dock-toggle" aria-pressed={panellingTool==='pen'&&panellingDrawMode===mode} onClick={()=>{panellingCanvasRef.current?.cancel();setPanellingDrawMode(mode);setPanellingTool('pen');setPanellingSelection(null)}}>{label}</button>)}<button type="button" className="cx-dock-toggle" aria-pressed={panellingTool!=='pen'} onClick={()=>{setPanellingTool('select');setPanellingEditAction('reshape')}}>Edit</button></div>{panellingDraftPointCount?<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-primary" onClick={()=>panellingCanvasRef.current?.finish()}>Finish</button><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.cancel()}>Cancel</button></>:panellingSelection?<><span className="cx-toolbar-sep" aria-hidden="true"/>{panellingInside.length>0&&<button type="button" className="cx-dock-toggle cx-dock-primary" onClick={()=>setPanelOpenings(panellingInside.flatMap(panel=>[panel.id,...panelTwins(panel,panellingPanels).map(row=>row.id)]),!panellingInsideOpen)}>{panellingInsideOpen?'Close opening':'Make opening'}</button>}{panellingSelection.whole?<><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.run({do:'copy'})}>Duplicate</button></>:<><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.run({do:panellingSelection.hasCurve?'straighten':'curve'})}>{panellingSelection.hasCurve?'Straighten':'Curve'}</button><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.run({do:'points',count:1})}>+ Point</button></>}</>:panellingInside.length?<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-primary" onClick={()=>setPanelOpenings(panellingInside.flatMap(panel=>[panel.id,...panelTwins(panel,panellingPanels).map(row=>row.id)]),!panellingInsideOpen)}>{panellingInsideOpen?'Close opening':'Make opening'}</button></>:null}</>}
        {/* Details & trims: with a detail selected, its editing actions sit in the bar (close-up uses the editor's own state). */}
        {redesignSection==='Construction'&&constructionTool==='Details & trims'&&selectedGarmentDetailId&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-closeup" aria-pressed={detailCloseUp} title={detailCloseUp?'Back to the full garment':'Zoom in on this detail'} onClick={()=>setDetailCloseUp(!detailCloseUp)}>Close-up</button><button type="button" className="cx-dock-toggle" title="Duplicate this detail" onClick={()=>window.dispatchEvent(new CustomEvent('ceriga-detail-action',{detail:'duplicate'}))}>Duplicate</button><button type="button" className="cx-dock-toggle cx-dock-danger" title="Remove this detail" onClick={()=>window.dispatchEvent(new CustomEvent('ceriga-detail-action',{detail:'remove'}))}>Remove</button></>}
        {/* Section tools in the floating bar: each section adds only the canvas controls that help that page. */}
        {redesignSection==='Materials & Colour'&&<><span className="cx-toolbar-sep" aria-hidden="true"/>          <button type="button" className="cx-dock-toggle" aria-pressed={technicalView} title="Hide fabric texture to check colour blocking" onClick={()=>setTechnicalView(v=>!v)}>Clean view</button></>}
        {/* Construction close-up lives in the bar (same state the panel used; the panel copy hides while this shows). */}
        {redesignSection==='Construction'&&!baselineSweatpants&&(()=>{const pair:[boolean,(v:boolean)=>void]|null=constructionTool==='Stitching'?[stitchCloseUp,setStitchCloseUp]:constructionTool==='Hem & Cuffs'?[hemCloseUp,setHemCloseUp]:constructionTool==='Neck & Collar'||(constructionTool==='Sleeves'&&!tshirtSleeveless&&!hoodieSleeveless&&!baselineTank)?[neckCloseUp,setNeckCloseUp]:null;if(!pair)return null;const [on,set]=pair;const stitchBlocked=constructionTool==='Stitching'&&!on&&!stitchRegion;return <><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-closeup" aria-pressed={on} disabled={stitchBlocked} title={stitchBlocked?'Select stitching to zoom in':on?'Back to the full garment':'Zoom in on this part'} onClick={()=>set(!on)}>Close-up</button></>})()}
        {redesignSection==='Construction'&&constructionTool==='Wash & Finish'&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={showWash} title="Compare with and without the wash" onClick={()=>setShowWash(v=>!v)}>Show wash</button></>}</div></div>}</BuilderShell></GarmentImportProvider><div className="builder-shell-dialogs">{builderDialogs}{partJob&&<div hidden aria-hidden="true">{renderCustomAssets(partJob.category,false,partJob)??(queueMicrotask(()=>{partJob.onDone({ok:false,error:'This part cannot be drawn on this garment view.'})}),null)}</div>}{layoutTier!=='phone'&&<AssistantPanel adapter={assistantAdapter} open={assistantOpen} onClose={()=>setAssistantOpen(false)} start={startPrompt} task={redrawTask}/>}<PageReferenceDialog key={referenceKey} open={pageReferenceOpen} onClose={()=>setPageReferenceOpen(false)} entry={{...pageReferenceEntry,title:referenceTitle,confirmed:washReferencePage?washProcess.specification?.confirmed:pageReferenceEntry.confirmed}} onChange={changePageReferences} brief={washReferencePage?washSpecification(garmentWash):undefined}/></div></MeasurementValueContext.Provider></SizeComparisonContext.Provider></AssetWorkspaceProvider></ProductArtworkHistoryContext.Provider></ArtworkProvider>;

}

function formatVersionDate(ts: number): string {
  const d = new Date(ts);
  const day = d.getDate();
  const month = d.toLocaleString(undefined, { month: 'short' });
  const year = d.getFullYear();
  const time = d.toLocaleString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${day} ${month} ${year}, ${time}`;
}

/** Which elements to thumbnail based on the step the user was on. */
function pickThumbnailElements(state: BuilderState, step: number, showFront = true): DesignElement[] {
  const prints = decorationsForView(state.prints ?? [], showFront ? 'front' : 'back');
  const labels = state.labels ?? [];
  const packaging = state.packaging ?? [];
  if (step === 10) return labels;
  if (step === 11) return packaging;
  return state.studioArtwork ? [] : prints;
}

function pickLayerLabel(step: number): string {
  if (step === 10) return 'Labels';
  if (step === 11) return 'Packaging';
  return 'Prints';
}

interface VersionThumbnailProps {
  light?: boolean;
  state: BuilderState;
  currentStep: number;
  showFront: boolean;
}

/**
 * Lightweight SVG preview of a BuilderState — renders the garment silhouette, layered
 * design elements in their saved positions, and text content so users can recognise
 * a version at a glance (like Canva / Figma version history cards).
 */
function VersionThumbnail({ state, currentStep, showFront, light=false }: VersionThumbnailProps) {
  const elements = pickThumbnailElements(state, currentStep, showFront);
  const layerLabel = pickLayerLabel(currentStep);

  const VB_W = 520;
  const VB_H = 560;

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full"
      style={{ background: light?'#fafafa':'#171717' }}
      aria-hidden
    >
      <rect x={0} y={0} width={VB_W} height={VB_H} fill={light?'#f8fafc':'#161618'} />
      <foreignObject x={0} y={0} width={VB_W} height={VB_W}>
        <ProjectGarmentPreview garmentType={state.garmentType} state={state}
          view={showFront ? 'front' : 'back'} fill={false} className="h-full w-full" />
      </foreignObject>

      <g>
        {elements.map((el) => {
          const opacity = Math.max(0, Math.min(1, (el.opacity ?? 100) / 100));
          const cx = el.x;
          const cy = el.y;
          const x = cx - el.width / 2;
          const y = cy - el.height / 2;
          const transform = el.rotation
            ? `rotate(${el.rotation} ${cx} ${cy})`
            : undefined;

          if (el.type === 'image' && el.content) {
            const src = isRefToken(el.content)
              ? resolveImageRef(el.content) ?? ''
              : el.content;
            if (!src) return null;
            return (
              <g key={el.id} transform={transform} opacity={opacity}>
                <image
                  href={src}
                  x={x}
                  y={y}
                  width={el.width}
                  height={el.height}
                  preserveAspectRatio="xMidYMid meet"
                />
              </g>
            );
          }

          if (el.type === 'text') {
            const fontSize = Math.max(8, el.fontSize ?? 28);
            const content = (el.content ?? '').slice(0, 80);
            const transformed =
              el.textTransform === 'uppercase'
                ? content.toUpperCase()
                : el.textTransform === 'lowercase'
                  ? content.toLowerCase()
                  : content;
            return (
              <g key={el.id} transform={transform} opacity={opacity}>
                <text
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={el.color ?? '#FFFFFF'}
                  stroke={
                    el.borderWidth && el.borderWidth > 0
                      ? el.borderColor ?? '#000000'
                      : undefined
                  }
                  strokeWidth={el.borderWidth ?? 0}
                  paintOrder="stroke"
                  fontSize={fontSize}
                  fontFamily={el.fontFamily ?? 'Inter, system-ui, sans-serif'}
                  fontWeight={600}
                  fontStyle={el.fontStyle ?? 'normal'}
                  letterSpacing={el.letterSpacing ?? 0}
                >
                  {transformed}
                </text>
              </g>
            );
          }

          return null;
        })}
      </g>

      <g>
        <rect
          x={10}
          y={VB_H - 38}
          rx={8}
          ry={8}
          width={106}
          height={24}
          fill={light?'#e8edf4':'rgba(0,0,0,0.55)'}
        />
        <text
          x={20}
          y={VB_H - 22}
          fontFamily="Inter, system-ui, sans-serif"
          fontSize={14}
          fontWeight={700}
          fill={light?'#536780':'rgba(255,255,255,0.85)'}
          letterSpacing={1}
        >
          {layerLabel.toUpperCase()}
        </text>
      </g>
    </svg>
  );
}

function ChoiceStep({
  label,
  options,
  selected,
  onSelect,
  notes,
  onNotes,
  placeholder,
}: {
  label: string;
  options: Array<{ id: string; name: string }>;
  selected?: string;
  onSelect: (value: string) => void;
  notes: string;
  onNotes: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="space-y-4">
      <ChoiceGrid
        label={label}
        options={options}
        selected={selected}
        onSelect={onSelect}
        columns="grid-cols-2"
      />
      <div>
        <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
          Extra Details
        </Label>
        <Textarea
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
          className="min-h-[68px] border-[#171717] bg-white/5 text-[10px] text-white placeholder:text-white/30 md:min-h-[82px] md:text-[11px]"
          placeholder={placeholder}
        />
      </div>
    </div>
  );
}

function ChoiceGrid({
  label,
  options,
  selected,
  onSelect,
  columns,
}: {
  label: string;
  options: Array<{ id: string; name: string }>;
  selected?: string;
  onSelect: (value: string) => void;
  columns: string;
}) {
  return (
    <div>
      <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
        {label}
      </Label>
      <div className={`grid ${columns} gap-1.5 sm:gap-2`}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onSelect(option.id)}
            className={`rounded-md border px-2 py-1.5 text-center transition sm:rounded-lg sm:px-2.5 sm:py-2 md:py-1.5 xl:px-2.5 ${
              selected === option.id
                ? 'border-[#FF3B30] bg-[#FF3B30]/10 text-white'
                : 'border-[#171717] bg-white/5 text-white/60 hover:border-white/20 hover:text-white'
            }`}
          >
            <div className="text-[10px] font-medium leading-snug sm:text-[11px]">{option.name}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function EmptyStep({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-[#171717] bg-white/5 p-6 text-center text-white/60">
      {text}
    </div>
  );
}

function ReviewRow({
  label,
  value,
  swatch,
  hidden,
}: {
  label: string;
  value: string;
  swatch?: string;
  hidden?: boolean;
}) {
  if (hidden) return null;

  return (
    <div className="flex items-center justify-between border-b border-[#171717] pb-2.5">
      <span className="text-xs text-white/50">{label}:</span>
      {swatch ? (
        <div className="flex items-center gap-2">
          <div
            className="h-5 w-5 rounded border border-white/20"
            style={{ backgroundColor: swatch }}
          />
          <span className="text-xs font-medium text-white">{value}</span>
        </div>
      ) : (
        <span className="text-xs font-medium capitalize text-white">{value}</span>
      )}
    </div>
  );
}
