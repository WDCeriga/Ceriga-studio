import {Navigate} from 'react-router';
import {editFabricFade,type FabricFadeEdit} from '../data/fabricFadeEdit';
import {garmentPreviewBounds,garmentPreviewLayerBounds} from '../components/builder/garmentPreviewBounds';
import {DesignTechPackExportDialog} from '../components/builder/garmentImport/DesignTechPackExportDialog';
import {DesignTechPackInspector} from '../components/builder/garmentImport/DesignTechPackInspector';
import {invalidateDesignConfirmation} from '../lib/designTechPack';
import {applyWashEdit} from '../data/washEdit';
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
import {SWEATPANTS_OPTIONS,SWEATPANTS_PRESET,SWEATPANTS_FITS,SWEATPANTS_SHORT_LEGS,sweatpantsLength,sweatpantsThumbnail,sweatpantsMeasurementPresets} from '../data/sweatpants';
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
import {surfaceEditorEnabled,type SurfaceCommandMetadata} from '../lib/surfaceDocumentEditing';
import type {SurfaceArtwork} from '../lib/artworkSurface';
import type {PackagingPanel} from '../data/packaging';
import {PackagingArtwork} from '../components/builder/PackagingArtwork';
import {ArtworkReview} from '../components/builder/shell/ArtworkReview';
import {ArtworkProvider} from '../components/builder/printsStudio/ArtworkContext';
import {detachLegacyArtworkState,type LegacyArtworkState} from '../lib/studioArtwork';
import {refreshArtworkSlots,restoreArtworkSource,type ArtworkSlotOverrides} from '../lib/artworkColourSlots';
import {ArtworkLogoChecks} from '../components/builder/shell/ArtworkLogoChecks';
import {ArtworkFontChecks} from '../components/builder/shell/ArtworkFontChecks';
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
import {withPanellingFabricParts,seamsWithoutPanel,inPanellingScope,scopedPanelId,adoptPanellingAssignments,retainRefreshedPanelAssignments} from '../features/panelling/panellingMaterials';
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
import {washAvailability,normaliseWashProcess} from '../data/washCapabilities';
import {PageReferenceDialog} from '../components/builder/shell/PageReferenceDialog';
import {referencePageKey,updatePageReferences,type PageReferences,type PageReferenceStore} from '../data/pageReferences';
import {WashConstructionInspector} from '../components/builder/shell/WashConstructionInspector';
import {normaliseGarmentDetails} from '../data/garmentDetailState';
import {StitchingInspector} from '../components/builder/shell/StitchingInspector';
import '../components/builder/shell/details-trims.css';
import {HemConstructionInspector} from '../components/builder/shell/HemConstructionInspector';
import {SleeveConstructionInspector} from '../components/builder/shell/SleeveConstructionInspector';
import {getGarmentAssetsForFit,garmentChoiceLabel,isTshirtSleeveless} from '../data/garmentSvgCatalog';
import {NeckChoiceGrid, NeckConstructionInspector, NeckFinishSections} from '../components/builder/shell/NeckConstructionInspector';
import {suggestedColourReference} from '../data/colourReferences';
import {MaterialPartDiagram} from '../components/builder/shell/MaterialPartDiagram';
import {restoreColourway,captureColourway,ColourwayCanvasBar,MaterialsInspector,type MaterialTool,type MaterialsState,type SavedColourway} from '../components/builder/shell/MaterialsInspector';
import {MeasurementGuidesToggle} from '../components/builder/shell/MeasurementGuidesToggle';
import {SizeComparisonContext} from '../components/builder/shell/SizeComparisonOverlay';
import {type MeasurementGrading,GARMENT_SIZES,baseSize,editGradedMeasurement,applyGrade,changeBaseSize,resetSizeToGrade,resetGradingRow,regradeForFit} from '../lib/measurementGrading';
import {BuilderReview,ReviewFacts,ReviewMeasurements,type ReviewGroup} from '../components/builder/shell/BuilderReview';
import {formatMeasurementDisplay} from '../lib/measurements';
import {getMeasurementTolerance,formatToleranceMagnitude} from '../lib/measurementTolerances';
import {BuilderSheet} from '../components/builder/shell/responsiveBuilder';
import {BuilderVersionHistory} from '../components/builder/shell/BuilderVersionHistory';
import {MeasurementMotionContext,MeasurementValueContext} from '../components/builder/shell/NewMeasurementOverlay';
import {NewAssetMeasurements,NewReferencePanel,ImportMeasurementsPanel,CustomMeasurementPanel} from '../components/builder/shell/MeasurementSupportingPanels';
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
import { Link, useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Download,
  Droplets,
  FileCheck,
  Hash,
  History,
  ImageIcon,
  Layers,
  Link2,
  Minus,
  Package,
  Palette,
  Plus,
  Pocket,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Scissors,
  Tag,
  Trash2,
  Undo2,
  X,
  SquarePen,
  Info,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';

import { getProductById } from '../data/products';
import {
  builderSteps,
  TECHPACK_SPEC_FLOW_ORDER,
  type BuilderStep,
  cuffOptions,
  fabricColors,
  fadingOptions,
  hemOptions,
  neckOptions,
  pocketOptions,
  sleeveLengthOptions,
  sleeveTypeOptions,
  stitchingOptions,
  zipOptions,
  type GarmentType,
} from '../data/builderSteps';
import { STUDIO_MAIN_COLORS, STUDIO_POPULAR_COLORS } from '../data/studioColorPresets';
import { normalizeHex6 } from '../lib/colorUtils';
import {
  Panel,
  PanelGroup,
  PanelResizeHandle,
  type ImperativePanelHandle,
} from 'react-resizable-panels';

import { MeasurementsStep, MeasurementPreview, fitMeasurements } from '../components/builder/MeasurementsStep';
import { CustomAssetMeasurements, editAssetDimension, type AssetMeasurementSnapshot } from '../components/builder/CustomAssetMeasurements';
import { getLocalProject, saveLocalProject } from '../lib/localProjects';
import {
  PREVIEW_STAGE_CLASS,
} from '../components/builder/measurementPreviewSizing';
import { BuilderGarmentPreview } from '../components/builder/BuilderGarmentPreview';
import { constructionColor } from '../lib/tshirtSvgUtils';
import { TshirtSvgPreview } from '../components/builder/TshirtSvgPreview';
import { FabricControls } from '../components/builder/FabricControls';
import { FABRIC_LIBRARY, assignFabric, setGarmentFabric, fabricCategoryForPart, fabricTargets, setFabricGroupLinked, initializeFabricDefaults, fabricPartsFromLayers, resolvePartFabric, resolvePartMaterial, resolveInteriorColour, type FabricAssignments } from '../data/garmentFabrics';
import { DEFAULT_FABRIC_TEXTURE_INTENSITY, setGarmentTextureIntensity, setPartTextureIntensity, type FabricTextureIntensity } from '../data/fabricTextureIntensity';
import { resolveGarmentColours, setPartColours, type GarmentColourDefaults } from '../data/garmentMaterialColours';
import { applyGarmentPanels, GarmentPanellingSidebar, clipPanelEdgeToFabric, panelColourOverrides, panelEdgeDefinitions, splitPanelAtLine, splitPanelPoints,
  type GarmentPanel, type GarmentPanelEdgeConstruction, type GarmentPanelPoint,
  type GarmentPanelTool, type GarmentPanelType } from '../data/garmentPanelling';
import type { MaterialDrop } from '../components/builder/materialDrop';
import { reconcileImportedRegionAssignments } from '../data/importedRegionAssignments';
import { schematicFabricParts } from '../data/schematicFabricParts';
import { WashFinishPanel } from '../components/builder/WashFinish';
import { defaultGarmentWash, washSpecification, WASH_TYPES, type GarmentWash, type WashTool } from '../data/garmentWash';
import { TshirtLayerToolbar } from '../components/builder/TshirtLayerToolbar';
import { GarmentAssetChoiceGrid } from '../components/builder/TshirtAssetChoiceGrid';
import { CustomAssetUpload } from '../components/builder/CustomAssetUpload';
import { setAssetUserTransform, type AssetUserTransform } from '../data/customAssetEditing';
import type { PanellingCanvasHandle,PanellingCanvasSelection } from '../features/panelling/PanellingCanvas';
import type { BoundaryLoop, PanellingSeam, PanelRegion } from '../features/panelling/panellingTypes';
import '../features/panelling/builder-panelling.css';
import { activeCustomAssets, removedUploadedPanels, uploadedPanelKey, installCustomAsset, setCustomCollarEdits, updateCustomAssetTransform, type CustomAssetCategory, type CustomAssetState } from '../data/customAssets';
import { collarEditGeometry } from '../data/customCollarEditing';
import { TrimColorFamilyPicker } from '../components/builder/TrimColorFamilyPicker';
import { GarmentPartColorPickers } from '../components/builder/GarmentPartColorPickers';
import { StudioColorField } from '../components/builder/StudioColorField';
import {
  DEFAULT_PRINT_METHOD,
  PRINT_METHOD_DESCRIPTIONS,
  DesignElement,
  PrintsDesignPreview,
  PrintsDesignStep,
} from '../components/builder/PrintsDesignStep';
import { friendlyError } from '../lib/friendlyError';
import { PageLoadingFallback } from '../components/PageLoadingFallback';

const LazyBuilderCover = lazy(() => import('../components/studio/BuilderCover'));
const LazyPanellingCanvas = lazy(() => import('../features/panelling/PanellingCanvas')
  .then(module => ({ default: module.PanellingCanvas })));
const LazyBuilderPanellingSidebar = lazy(() => import('../features/panelling/BuilderPanellingSidebar')
  .then(module => ({ default: module.BuilderPanellingSidebar })));
import { TechPackReferenceUpload } from '../components/builder/TechPackReferenceUpload';
import {
  LabelPreview,
  LabelsPackagingStep,
} from '../components/builder/LabelsPackagingStep';
import { PackagingDesigner, PackagingDesignerPreview } from '../components/builder/PackagingDesigner';
import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { PackagingReview } from '../components/builder/PackagingReview';
import { migrateLegacyPackaging, mapPackagingImages, type PackagingState } from '../data/packaging';
import { GarmentLabelsPanel, downloadLabelArtwork, downloadLabelSpecs } from '../components/builder/GarmentLabelsPanel';
import { GarmentLabelsPreview } from '../components/builder/GarmentLabelsPreview';
import { LABEL_CATEGORIES, LABEL_POSITIONS, LABEL_METHODS, isInteriorLabel, labelWarnings, type GarmentLabel } from '../data/garmentLabels';
import { DownloadTechPackModal } from '../components/builder/DownloadTechPackModal';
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
import { cn } from '../components/ui/utils';
import type { MeasurementUnit } from '../lib/measurements';
import { TSHIRT_HEM_OPTIONS, applyHemRegionColours, availableHemRegions, resolveHemSettings, updateHemSettings, type HemSettings, type TshirtHemStyles } from '../data/tshirtHemStyles';
import { HemCuffsPanel } from '../components/builder/HemCuffsPanel';
import {updateStitchSettings, type StitchSettings, type StitchRegion, type TshirtStitching } from '../data/tshirtStitching';
import { NECK_FINISH_OPTIONS, type NeckFinish } from '../data/tshirtNeckFinish';
import { TshirtStitchingPanel } from '../components/builder/TshirtStitching';
import { GARMENT_DETAIL_OPTIONS, ZIP_PULL_STYLES, copyDetailToOpposite, createGarmentDetail, setDetailTransform, detailPlacement, type GarmentDetail, type DetailBounds } from '../data/garmentDetails';
import {patchSettings,patchTextMethods,readPatchArtwork} from '../data/garmentPatches';
import {pointInSurface,closestBoundaryPoint} from '../features/panelling/panellingGeometry';
import {applyFabricBlend} from '../lib/fabricBlend';
import { createOpening, setOpeningEndpoint } from '../data/garmentOpenings';
import { decorationsForView, replaceViewDecorations } from '../data/garmentView';
import { GarmentDetailsPanel } from '../components/builder/GarmentDetails';
import { ProjectGarmentPreview } from '../components/studio/ProjectGarmentPreview';
import {
  applyGarmentFitAndLinks,
  supportsGarmentSvgPreview,
  getDefaultGarmentSelection,
  resolveGarmentPackFit,
  getGarmentAsset,
  getGarmentCategoriesForStep,
  getGarmentChoiceCategoriesForStep,
  getGarmentSelectionLabel,
  getGarmentSpecRows,
  getGarmentSvgConfig,
  resolveGarmentLayers,
  resolveProductSvgType,
  garmentSourceLayerId,
  garmentBuilderStepForLayerId,
  garmentTransformStorageId,
  customCollarNeckId,
  listCustomCollars,
  type CustomCollarSvgs,
  type GarmentAssetSelection,
  type GarmentSvgGarmentType,
  type GarmentLayerId,
  type TshirtLayerTransform,
} from '../data/tshirtLayerAssets';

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

/** When a side panel crosses below this % while shrinking, snap to fully collapsed (see minSize on Panel). */
const PANEL_SNAP_COLLAPSE_BELOW_PCT = 22;

/** Minimum width (%) for side panels — prevents the editor column from shrinking into broken layouts. */
const SIDE_PANEL_MIN_PCT = 22;

type DetailKey =
  | 'measurements'
  | 'fabric'
  | 'neck'
  | 'sleeves'
  | 'hem'
  | 'pockets';

import { ImportedGarmentEditor, ImportedMeasurementOverlay } from '../components/builder/ImportedGarmentEditor';
import { GarmentBackCanvas, GarmentImportCanvas, GarmentImportPanel, GarmentImportProvider, type AcceptedImport } from '../components/builder/garmentImport/GarmentImportStudio';
import { designPrintArtwork, designFabricId, designFit } from '../components/builder/garmentImport/designUpload';
import { saveUploadToLibrary } from '../components/builder/printsStudio/designLibrary';
/** `?import=photo` brings in a garment to keep building; `?import=design` turns a finished design into a tech pack. */
const importParam = (params: URLSearchParams) => params.get('import') === 'photo' || params.get('import') === 'design';
import { IMPORTED_PAGE_CATEGORIES, ImportedPartsInspector } from '../components/builder/garmentImport/ImportedBuilderPanels';
import { ImportedStitchingInspector } from '../components/builder/garmentImport/ImportedStitchingInspector';
import { ImportedClosureControls } from '../components/builder/ImportedClosureControls';
import { convertImportedZip, importedZipClosures } from '../data/importedClosures';
import { canAcceptImportedConstruction, importedBuilderCategories, normalizeImportedGarment, recolorImportedParts } from '../data/importedGarment';
import { constructionRegionsForView } from '../data/importedConstructionRegions';
import { canRemoveImportedRegion } from '../data/importedRegionEdits';
import { importedColourParts } from '../data/importedGarmentColourPanels';
import { canShowImportedBuilderOptions, importedBuilderControlNotice } from '../data/importedGarmentControls';
import { WoolMark } from '../components/assistant/WoolMark';
import { AssistantPanel } from '../components/assistant/AssistantPanel';
import { createBuilderAdapter, type BuilderAssistantHost, type GarmentOption } from '../components/assistant/builderAdapter';
import { ArtworkRealView, RealView } from '../components/builder/realView/RealView';
import { adoptRealViews } from '../lib/realView';
import type { BatchHandle } from '../components/assistant/types';
import { palettePlacementPatch } from '../components/builder/shell/MaterialsInspector';

export interface BuilderState extends CustomAssetState {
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
  garmentDetails?: GarmentDetail[];
  /** Photo-traced slim collars + matching body cuts. Each upload is its own Neck option. */
  customCollar?: CustomCollarSvgs | null;
  customCollars?: CustomCollarSvgs[];
}

function cloneBuilderState(s: BuilderState): BuilderState {
  return snapshotBuilderState(s);
}

const defaultShirtTrim = '#787C82';

function normalizeBuilderState(s: BuilderState): BuilderState {
  const orderQuantities = s.orderQuantities
    ? normalizeOrderQuantityPlan(s.orderQuantities)
    : normalizeOrderQuantityPlan(undefined, s.quantityBySize as never);
  const { quantityBySize: _legacy, ...rest } = s;
  const inheritedShirtHem = s.tshirtAssetSelection?.base === TANK_PRESET &&
    s.partColors?.bodyHem?.toUpperCase() === defaultShirtTrim && !s.materialSpecs?.['colour:bodyHem'];
  return { ...rest, ...(inheritedShirtHem ? { partColors: setPartColours(s.partColors, ['bodyHem']) } : {}),
    orderQuantities, fabricAssignments: initializeFabricDefaults(s.garmentType, s.fabricAssignments),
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

/** Vertical rail icons (desktop / tablet) — short labels come from `stepTabTitle`. */
const BUILDER_STEP_ICONS: Record<number, LucideIcon> = {
  1: Ruler,
  2: Palette,
  3: CircleDot,
  4: Scissors,
  5: Layers,
  6: Pocket,
  7: Droplets,
  8: Link2,
  9: ImageIcon,
  10: Tag,
  11: Package,
  12: Hash,
  13: FileCheck,
};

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

/** Pixels of movement before a detail callout counts as a drag (tap/click does not move it). */
const DETAIL_DRAG_THRESHOLD_PX = 8;
/** Pixels of movement before blank-space drag starts panning the preview canvas. */
const CANVAS_PAN_THRESHOLD_PX = 4;

/**
 * Phone garment / guide images: never force both axes to 100% (avoids squashed look).
 * Let object-contain fit inside the preview panel; cap width by vw so small phones still scale.
 */
const PREVIEW_STAGE_CLASS_PHONE =
  'relative z-[1] mx-auto block h-auto w-auto max-h-full max-w-[min(100%,92vw,420px)] shrink-0 object-contain';
/** One consistent frame for garment / design previews on phone (centered, proportional). */
const PHONE_PREVIEW_FRAME_CLASS =
  'mx-auto w-full min-h-0 min-w-0 max-w-[min(100%,88vw,300px)] max-h-[min(42dvh,360px)]';
/** Slightly larger preview when the config sheet is fully collapsed (more shirt visible). */
const PHONE_PREVIEW_FRAME_EXPANDED_CLASS =
  'mx-auto w-full min-h-0 min-w-0 max-w-[min(100%,92vw,360px)] max-h-[min(50dvh,440px)]';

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

function stepTabTitle(item: BuilderStep, techpackSpecFlow: boolean, garmentType?: string): string {
  if (item.id === 6 && garmentType === 'tshirt') return 'Details & trims';
  if (item.id === 7 && garmentType === 'tshirt') return 'Wash & Finish';
  if (techpackSpecFlow && item.id === 9) return 'Upload design';
  return item.title;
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
type UnsavedCopy = { state: BuilderState; name?: string; at: number };
/** Saved projects are keyed by id; a garment not stored yet by the address it was opened at. */
const unsavedKey = (id: string) => `ceriga.builder.unsaved:${id}`;
function readUnsaved(id: string): UnsavedCopy | null {
  try { const raw = localStorage.getItem(unsavedKey(id)); const copy = raw ? JSON.parse(raw) as UnsavedCopy : null; return copy && Date.now() - copy.at < 30 * 60_000 ? copy : null; } catch { return null; }
}
function writeUnsaved(id: string, copy: UnsavedCopy) {
  try { localStorage.setItem(unsavedKey(id), JSON.stringify(copy)); } catch { /* too large or storage unavailable */ }
}
function dropUnsaved(id: string | null | undefined) {
  if (!id) return;
  try { localStorage.removeItem(unsavedKey(id)); } catch { /* storage unavailable */ }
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
  const techpackSpecFlow =
    searchParams.get('flow') === 'techpack-spec' ||
    (location.state as { builderFlow?: string } | null)?.builderFlow === 'techpack-spec';
  const techpackFlowInitRef = useRef(false);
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

  const redesignEnabled=searchParams.get('builder')==='redesign'&&!techpackSpecFlow;
  const [redesignDrawingBounds,setRedesignDrawingBounds]=useState({left:0,right:1000,top:0,bottom:1000});
  const updateRedesignDrawingBounds=useCallback((next:{left:number;right:number;top:number;bottom:number})=>setRedesignDrawingBounds(previous=>Math.abs(previous.left-next.left)+Math.abs(previous.right-next.right)+Math.abs(previous.top-next.top)+Math.abs(previous.bottom-next.bottom)<.05?previous:next),[]);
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
  const [visitedSteps, setVisitedSteps] = useState<number[]>(() =>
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
  const [pageReferenceOpen,setPageReferenceOpen]=useState(false);
  const [washTool, setWashTool] = useState<WashTool>({ mode: 'brush', size: 12, strength: 65, softness: 65, erase: false, selectedId: null });
  const [saving, setSaving] = useState(false);
  /** The last version saved to the cloud: BuilderCover draws its picture for project lists once editing pauses. */
  const [coverJob, setCoverJob] = useState<import('../components/studio/BuilderCover').CoverJob | null>(null);
  const [projectName, setProjectName] = useState(searchParams.get('name')?.trim() || product?.name || 'Untitled Project');
  const [isEditingName, setIsEditingName] = useState(false);
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [previewBackground, setPreviewBackground] = useState<'black' | 'white' | 'beige' | 'transparent'>(redesignEnabled?'white':'black');
  const previewZoomDefault=PREVIEW_ZOOM_DEFAULT;
  const [previewZoom, setPreviewZoom] = useState(previewZoomDefault);
  const [artworkZoom, setArtworkZoom] = useState(100);
  const [zoomDraft,setZoomDraft]=useState<string|null>(null);
  useEffect(()=>{if(redesignEnabled&&currentStep!==1)setCurrentStep(1);},[redesignEnabled,currentStep]);

  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const [highlightedMeasurementId, setHighlightedMeasurementId] = useState<string | null>(redesignEnabled?'chestWidth':null);
  const [selectedMeasurementAssetId, setSelectedMeasurementAssetId] = useState<string | null>(null);
  const [assetMeasurementSnapshot, setAssetMeasurementSnapshot] = useState<AssetMeasurementSnapshot>({ view: 'front', assets: [] });
  const [tshirtLayerSelectedId, setTshirtLayerSelectedId] = useState<GarmentLayerId | null>(null);
  /** When true, the phone configuration sheet (not the step icons) is fully collapsed. */
  const [phoneEditorCollapsed, setPhoneEditorCollapsed] = useState(false);
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);
  const [showReviewDrawer, setShowReviewDrawer] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [versions, setVersions] = useState<BuilderVersion[]>([]);
  const [draggingDetail, setDraggingDetail] = useState<DetailKey | null>(null);
  const [isOverDeleteZone, setIsOverDeleteZone] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  /** phone: preview + editor stack; tablet: 3 columns narrow; desktop: full */
  const [layoutTier, setLayoutTier] = useState<'phone' | 'tablet' | 'desktop'>(() => {
    if (typeof window === 'undefined') return 'desktop';
    const w = window.innerWidth;
    if (w < 768) return 'phone';
    if (w < 1280) return 'tablet';
    return 'desktop';
  });

  const previewShellRef = useRef<HTMLDivElement>(null);
  /** Scaled canvas stage (transform: scale); detail callouts live inside it so they scale with the garment. */
  const previewStageRef = useRef<HTMLDivElement>(null);
  /** Same box as detail callout `position:absolute` (inside the scaled stage); drag math reads this and divides by current scale. */
  const detailPositionRootRef = useRef<HTMLDivElement>(null);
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
  const deleteZoneRef = useRef<HTMLDivElement>(null);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const detailOverDeleteRef = useRef(false);
  const detailPendingDragRef = useRef<{
    key: DetailKey;
    startX: number;
    startY: number;
    offset: { x: number; y: number };
    initialLeftPx: number;
    initialTopPx: number;
  } | null>(null);
  const activeDetailDragKeyRef = useRef<DetailKey | null>(null);
  const detailDragOffsetRef = useRef({ x: 0, y: 0 });
  /** Shell-relative px; matches clamped position applied to the card (see pointermove). */
  const detailLastClampedPosRef = useRef<{ left: number; top: number } | null>(null);
  const detailGestureCleanupRef = useRef<(() => void) | null>(null);
  const detailPointerCaptureRef = useRef<{ el: HTMLElement; pointerId: number } | null>(null);
  const detailMoveRafRef = useRef<number | null>(null);
  const detailMovePendingRef = useRef<{ key: DetailKey; left: number; top: number } | null>(null);
  const prevExtraTextByDetailKeyRef = useRef<Partial<Record<DetailKey, string>>>({});
  const leftPanelRef = useRef<ImperativePanelHandle>(null);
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
    detailPositions: {
      measurements: { top: '16%', left: '14px' },
      fabric: { top: '22%', left: 'auto' },
      neck: { top: '10%', left: '14px' },
      sleeves: { top: '34%', left: 'auto' },
      hem: { top: '78%', left: '14px' },
      pockets: { top: '48%', left: '14px' },
    },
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
  const aiBatchRef=useRef<{snapshot:BuilderState;working:BuilderState;token:{recorded:boolean};asset?:{elements:StudioDesignElement[];workingElements:StudioDesignElement[];selectedId:string|null;workingSelectedId:string|null}}|null>(null);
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
  const dragUndoSnapshotRef = useRef<BuilderState | null>(null);

  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);

  const syncHistoryAvailability = useCallback(() => {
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
      const prepare=(prev:BuilderState,input:BuilderState)=>detachLegacyArtworkState({...input,...(input.garmentLabels!==prev.garmentLabels?{garmentLabels:input.garmentLabels?.map(reconcileLabelSurface)}:{}),...(input.packagingDesign&&input.packagingDesign!==prev.packagingDesign?{packagingDesign:{...input.packagingDesign,designs:Object.fromEntries(Object.entries(input.packagingDesign.designs).map(([id,design])=>[id,reconcilePackagingSurfaces(design)]))}}:{})});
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
  const [colourScope, setColourScope] = useState<'part' | 'group' | 'category'>('part');
  const [pendingMaterialDrop, setPendingMaterialDrop] = useState<{ partId: string; material: MaterialDrop; ids: string[]; group: string } | null>(null);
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
  const assetParam=redesignEnabled?searchParams.get('asset'):null;
  assetParamRef.current=assetParam;

  /* ── Ceriga AI ────────────────────────────────────────────────────
   * One adapter per Builder section; the host (assigned while rendering the editor below) holds the
   * Builder's own operations, so AI edits go through the same code as manual ones.
   */
  const [assistantOpen,setAssistantOpen]=useState(false);
  const [partJob,setPartJob]=useState<(CustomPartJob&{category:CustomAssetCategory})|null>(null);
  const assistantHost=useRef<BuilderAssistantHost|null>(null);
  const [assistantDraftKey]=useState(()=>`draft-${crypto.randomUUID().slice(0,8)}`);
  const assistantBuilder:BuilderAssistantHost['builder']=studioAssetWorkspace.project||redesignSection==='Artwork & Graphics'?'artwork':redesignSection==='Labels & Branding'?'labels':redesignSection==='Packaging'?'packaging':'garment';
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

  const [stitchRegion, setStitchRegion] = useState<StitchRegion>('neckline');
  const [stitchCloseUp, setStitchCloseUp] = useState(false);
  const [panellingTool, setPanellingTool] = useState<GarmentPanelTool>('pen');
  const [panellingEditAction,setPanellingEditAction]=useState<import('../features/panelling/PanellingCanvas').PanellingEditAction>('reshape');
  const [panellingTarget, setPanellingTarget] = useState('base');
  const [panellingType, setPanellingType] = useState<GarmentPanelType>('cut-replace');
  const [panellingEdge, setPanellingEdge] = useState<GarmentPanelEdgeConstruction>('seam');
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [selectedPanelEdgeId, setSelectedPanelEdgeId] = useState<string | null>(null);
  const [panellingDraftPointCount, setPanellingDraftPointCount] = useState(0);
  const [panellingFinishRequest, setPanellingFinishRequest] = useState(0);
  const [zipPanelRequest, setZipPanelRequest] = useState<{ panelId: string; edgeId: string; parentPartId: string; nonce: number } | undefined>();
  const zipPanelRequestSequence = useRef(0);
  const panellingCanvasRef = useRef<PanellingCanvasHandle>(null);
  const panellingActive=currentStep===14||(redesignEnabled&&redesignSection==='Construction'&&constructionTool==='Seams & panelling');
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
  const panellingFitRegions=useMemo(()=>panellingRegions.filter(panel=>panel.fit===panellingFit),[panellingRegions,panellingFit]);
  const panellingColourFor=(panel:PanelRegion)=>{
    const legacyId=(panel.legacyId??panel.id).replace((panel.view??'front')+':'+encodeURIComponent(panellingFit)+':',(panel.view??'front')+':');
    return state.partColors?.[panel.id]??panellingPanelColours[panel.id]??(panel.legacyId?state.partColors?.[panel.legacyId]??panellingPanelColours[panel.legacyId]:undefined)??(panellingFit===panellingLegacyFit?state.partColors?.[legacyId]??panellingPanelColours[legacyId]:undefined);
  };
  const panellingEffectiveColours=useMemo(()=>Object.fromEntries(panellingFitRegions.flatMap(panel=>{const colour=panellingColourFor(panel);return colour?[[panel.id,colour]]:[]})),[panellingFitRegions,state.partColors,panellingPanelColours,panellingFit,panellingLegacyFit]);
  const panellingPanels=useMemo(()=>panellingFitRegions.filter(panel=>(panel.view??'front')===garmentView).map(panel=>({...panel,fillOverride:panellingEffectiveColours[panel.id]})),[panellingFitRegions,garmentView,panellingEffectiveColours]);
  const savedPanellingForView=(view:'front'|'back')=>({seams:(state.panellingSeams??[]).filter(seam=>inPanellingScope(seam,panellingFit,view,panellingLegacyFit)),mirror:panellingMirror,boundaries:(state.panellingBoundaries??[]).filter(boundary=>inPanellingScope(boundary,panellingFit,view,panellingLegacyFit))});
  const semanticPanelsForView=(view:'front'|'back')=>panellingFitRegions.filter(panel=>(panel.view??'front')===view).map(panel=>({...panel,fillOverride:panellingEffectiveColours[panel.id]}));
  const updatePanellingSeams=useCallback((seams:PanellingSeam[])=>setState(previous=>({...previous,panellingSourceFit:previous.panellingSourceFit??panellingFit,panellingSeams:[...(previous.panellingSeams??[]).filter(seam=>!inPanellingScope(seam,panellingFit,garmentView,previous.panellingSourceFit??panellingFit)),...seams.map(seam=>({...seam,view:garmentView,fit:panellingFit}))]})),[setState,garmentView,panellingFit]);
  useEffect(()=>{
    const details=state.garmentDetails??[];
    if(!details.some(d=>d.opening?.curve?.length&&!d.opening.sizingVersion&&d.opening.width>=40&&d.opening.width===d.opening.defaults?.width&&d.name?.endsWith('zipper')))return;
    setState(previous=>({...previous,garmentDetails:(previous.garmentDetails??[]).map(d=>{const o=d.opening;if(!o?.curve?.length||o.sizingVersion||o.width<40||o.width!==o.defaults?.width||!d.name?.endsWith('zipper'))return d;return {...d,opening:{...o,width:18,sizingVersion:1,defaults:{...o.defaults,width:18}}}})}));
  },[state.garmentDetails,setState]);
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
  const stitchEditor = { region: stitchRegion, closeUp: stitchCloseUp, onSelect: setStitchRegion, onApply:(region:StitchRegion,settings:StitchSettings)=>setState(prev=>({...prev,tshirtStitching:updateStitchSettings(prev.tshirtStitching??{},settings,region,false)})) };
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
  const visibleGarmentDetails = decorationsForView(state.garmentDetails ?? [], garmentView);
  const [garmentDetailBounds, setGarmentDetailBounds] = useState<DetailBounds>();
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
    openingStage, onOpeningStageChange: setOpeningStage };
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

        const copy = readUnsaved(row.id);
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

  /**
   * Snap-collapse only when the user crosses from >= threshold to below it while shrinking.
   * Avoids calling collapse() on every resize tick while already below the threshold (reduces jank).
   */
  const handleLeftPanelResize = useCallback((size: number, prevSize: number | undefined) => {
    const panel = leftPanelRef.current;
    if (!panel || panel.isCollapsed()) return;
    if (prevSize === undefined) return;
    if (size > prevSize) return;
    if (prevSize < PANEL_SNAP_COLLAPSE_BELOW_PCT) return;
    if (size >= PANEL_SNAP_COLLAPSE_BELOW_PCT) return;
    queueMicrotask(() => {
      const p = leftPanelRef.current;
      if (p && !p.isCollapsed()) p.collapse();
    });
  }, []);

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
    if (!product) return;
    /** Spec-only flow always opens on upload (step 9); do not restore a saved step from history. */
    if (techpackSpecFlow) return;

    const st = location.state as { builderFlow?: string; currentStep?: number } | undefined;

    const stepFromLocation = st?.currentStep;
    const stepFromHistory = window.history.state?.usr?.currentStep;
    const requestedStep =
      typeof stepFromLocation === 'number' ? stepFromLocation : stepFromHistory;

    if (typeof requestedStep === 'number' && builderSteps.some(item => item.id === requestedStep)) {
      setCurrentStep(requestedStep);
      setVisitedSteps((prev) => {
        const visibleVisited = builderStepIdsThrough(requestedStep);
        return Array.from(new Set([...prev, ...visibleVisited]));
      });
    }
  }, [product, location.state, techpackSpecFlow]);

  useEffect(() => {
    if (!product) navigate('/create/garment');
  }, [navigate, product]);

  useEffect(() => {
    const sync = () => {
      const w = window.innerWidth;
      if (w < 768) setLayoutTier('phone');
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
  },[currentStep,layoutTier,redesignEnabled,projectHydrating,product,redesignSection]);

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
  },[layoutTier,currentStep,redesignEnabled,projectHydrating,product,redesignSection]);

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

  const retrySave = useCallback(() => {
    handleSave(true);
  }, [handleSave]);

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

  const techpackNavigationList = useMemo(() => {
    if (!techpackSpecFlow) return null as number[] | null;
    return TECHPACK_SPEC_FLOW_ORDER.filter(
      (id) =>
        !builderSteps
          .find((item) => item.id === id)
          ?.skipForGarmentTypes?.includes(state.garmentType),
    );
  }, [techpackSpecFlow, state.garmentType]);

  const firstBuilderNavStepId =
    techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0
      ? techpackNavigationList[0]!
      : 1;

  useEffect(() => {
    techpackFlowInitRef.current = false;
  }, [productId]);

  useEffect(() => {
    if (!product || !techpackSpecFlow || techpackFlowInitRef.current) return;
    techpackFlowInitRef.current = true;
    setCurrentStep(9);
    setVisitedSteps((prev) => Array.from(new Set([...prev, 9])));
  }, [product, techpackSpecFlow]);

  const ensurePhoneEditorExpanded = useCallback(() => {
    if (layoutTier !== 'phone') return;
    setPhoneEditorCollapsed(false);
    queueMicrotask(() => {
      requestAnimationFrame(() => {
        phoneEditorPanelRef.current?.expand();
        requestAnimationFrame(() => phoneEditorPanelRef.current?.expand());
      });
    });
  }, [layoutTier]);

  const step = builderSteps.find((item) => item.id === currentStep);
  const stepTitleLabel =
    step ? stepTabTitle(step, techpackSpecFlow, state.garmentType) : '';
  const stepDescriptionLabel =
    techpackSpecFlow && currentStep === 9
      ? 'Attach reference artwork or notes for your factory (spec-only — no on-shirt placement editor).'
      : step?.description ?? '';
  const progress =
    techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0
      ? ((Math.max(0, techpackNavigationList.indexOf(currentStep)) + 1) /
          techpackNavigationList.length) *
        100
      : (() => {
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
      setPanellingRegions(nextRegions);setState(previous=>adoptPanellingAssignments(old.key===assignmentKey?retainRefreshedPanelAssignments(previous,old.panels,nextRegions):previous,nextRegions,panellingLegacyFit));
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
  const measurementPresetsFor = (draft: Pick<BuilderState, 'fit' | 'tshirtAssetSelection'>) =>
    baselineTank ? tankMeasurementPresets(draft.tshirtAssetSelection??{},draft.fit) :
    baselineSweatpants ? sweatpantsMeasurementPresets(draft.tshirtAssetSelection??{},draft.fit) :
    baselineHoodie ? hoodieMeasurementPresets(draft.tshirtAssetSelection ?? {}) :
      fitMeasurements[draft.fit || activeFit || 'regular'] ?? fitMeasurements.regular;
  const catalogueDetailAssetKey = (state.garmentDetails ?? [])
    .map(detail => detail.catalogueAsset?.id)
    .filter((id): id is string => !!id)
    .join('|');
  const [, setGarmentAssetsRevision] = useState(0);
  useEffect(() => {
    if (!garmentSvgType || state.importedGarment || baselineTank) return;
    let active = true;
    const initialCatalogRevision = getGarmentAssetRevision();
    const initialSleeveRevision = getTshirtSleeveAssetRevision();
    const catalogueDetailIds = catalogueDetailAssetKey ? catalogueDetailAssetKey.split('|') : [];
    const selectedSleeveName = getGarmentAsset(garmentSelection['Sleeve length'] ?? '')?.displayName ?? '';
    const sleeveVariant = tshirtSleeveVariant(selectedSleeveName);
    void Promise.all([
      preloadGarmentSvgAssets([...Object.values(garmentSelection), ...catalogueDetailIds]),
      garmentSvgType === 'tshirt' ? preloadTshirtSleeveAssets(activeFit, sleeveVariant) : Promise.resolve(),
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
    const finish = state.neckFinish === 'raw' && /polo/i.test(selectedTshirtNeck) ? 'clean' : state.neckFinish ?? 'ribbed';
    const timer = window.setTimeout(() => {
      void Promise.allSettled(['slim', 'regular', 'boxy', 'oversized'].flatMap(fit => [
        preloadGarmentSvgAssets(Object.values(getDefaultGarmentSelection('tshirt', fit))),
        preloadTshirtSleeveAssets(fit, selectedTshirtSleeve),
        ...(['front', 'back'] as const).map(view => preloadTshirtNeckPack(fit, selectedTshirtNeck, view, finish)),
      ]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [garmentSvgType, state.importedGarment, selectedTshirtNeck, selectedTshirtSleeve, state.neckFinish]);
  useEffect(() => {
    if (baselineTank || garmentSvgType !== 'tshirt' || state.importedGarment || !activeFit) return;
    const warm = async () => {
      const necks = getGarmentAssetsForFit('tshirt', 'Neck', activeFit);
      const sleeves = getGarmentAssetsForFit('tshirt', 'Sleeve length', activeFit);
      const finish = state.neckFinish ?? 'ribbed';
      await Promise.allSettled([
        preloadGarmentSvgAssets([...necks, ...sleeves].map(asset => asset.id)),
        ...(['cap', 'longer-short', 'long', 'layered-long'] as const).map(variant => preloadTshirtSleeveAssets(activeFit, variant)),
        ...necks.flatMap(neck => {
          const neckFinish = finish === 'raw' && /polo/i.test(neck.displayName) ? 'clean' : finish;
          return (['front', 'back'] as const).map(view =>
            preloadTshirtNeckPack(activeFit, neck.displayName, view, neckFinish));
        }),
      ]);
    };
    const timer = window.setTimeout(() => { void warm(); }, 450);
    return () => window.clearTimeout(timer);
  }, [garmentSvgType, state.importedGarment, activeFit, state.neckFinish]);
  const garmentAssetRevision = getGarmentAssetRevision();
  const [customAssetCanvasSize, setCustomAssetCanvasSize] = useState(2048);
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
        partColors:remapFitAssignments(prev.partColors,view,sourceFit,fit),panellingPanelColours:remapFitAssignments(prev.panellingPanelColours,view,sourceFit,fit),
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

  const changeCustomAssetTransform = (id: string, transform?: AssetUserTransform) => setState(prev => ({ ...prev,
    customAssetInstances: setAssetUserTransform(prev, garmentSvgType ?? '', activeFit, garmentView, id, transform, prev.customSleevesLinked !== false) }));
  const garmentPreviewStepMax = garmentSvgType
    ? getGarmentSvgConfig(garmentSvgType).previewStepMax
    : 0;
  const stitchingLayers = useMemo(() => garmentSvgType === 'tshirt' || garmentSvgType === 'hoodie' || baselineSweatpants ? resolveGarmentLayers({
    customAssetState: state,
    garmentType: garmentSvgType, view: garmentView, selection: garmentSelection, fit: activeFit,
    tshirtHemStyles: state.tshirtHemStyles, neckFinish: state.neckFinish, stitchingColor: state.stitchingColor,
    partColors: state.partColors, customCollar: state.customCollar, customCollars: state.customCollars,
  }) : [], [garmentSvgType, garmentView, garmentSelection, activeFit, state.tshirtHemStyles, state.neckFinish, state.stitchingColor,
    state.partColors, state.customCollar,     state.customCollars, state.customAssets, state.customAssetInstances, garmentAssetRevision]);
  const showGarmentLayerToolbar =
    !state.importedGarment && isGarmentSvgFlow && currentStep >= 2 && currentStep <= garmentPreviewStepMax &&
    currentStep !== 5 && !(garmentSvgType === 'tshirt' && currentStep === 8);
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
    return result;
  },[baselineTank,fabricParts,panellingPanelColours,panellingFit,panellingLegacyFit,primaryColor,state.neckTrimColor,state.sleeveTrimColor,state.cuffTrimColor,state.pocketTrimColor,state.garmentPanels,state.partColors,state.colourDefaults,state.fabricAssignments,state.tshirtHemStyles]);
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
  const receiveMaterialDrop = (partId: string, material: MaterialDrop) => {
    if (!fabricParts.some(part => part.id === partId)) return;
    setTshirtLayerSelectedId(partId as GarmentLayerId);
    const group = materialGroupFor(partId);
    const unlinked = material.kind === 'fabric' ? state.fabricAssignments?.unlinkedGroups : state.colourDefaults?.unlinkedGroups;
    if (group?.group && !unlinked?.includes(group.group)) setPendingMaterialDrop({ partId, material, ids: group.partIds, group: group.group });
    else applyMaterialDrop(partId, material, false);
  };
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
        stage?.querySelectorAll<SVGElement>('.measurement-badge circle, .measurement-badge text').forEach(node=>{
          const attrs=node.tagName==='circle'?{r:'19',fill:accent}:{'font-size':'19'};
          Object.entries(attrs).forEach(([name,value])=>{const old=node.getAttribute(name);node.setAttribute(name,value);restore.push(()=>old===null?node.removeAttribute(name):node.setAttribute(name,old))});
        });
        stage?.querySelectorAll<SVGElement>('.measurement-badge').forEach(node=>{const old=node.style.transform;node.style.transform='none';restore.push(()=>{node.style.transform=old})});
        const picture=await captureElement(ready).finally(()=>restore.forEach(undo=>undo()));
        if(picture)out[view]=picture;
      }
    }finally{setRedesignSection(before.section);setShowFront(before.front);setShowMeasurementGuides(before.guides);setHighlightedMeasurementId(before.highlight)}
    return out;
  };
  const activeHemRegion = hemRegions.find(region => region.id === hemRegion)?.id ?? hemRegions[0]?.id ?? '';
  const hemEditor = { regions: hemRegions, region: activeHemRegion, closeUp: hemCloseUp, onSelect: setHemRegion };
  const panellingParts = fabricParts
    .filter(part => ['base', 'sleeveLeft', 'sleeveRight'].includes(part.id))
    .map(part => ({ id: part.id, label: part.id === 'base' ? 'Body' : part.id === 'sleeveLeft' ? 'Left sleeve' : 'Right sleeve' }));
  const nextPanelId = (panels: GarmentPanel[], view: 'front' | 'back') => {
    let index = panels.filter(panel => panel.view === view).length + 1;
    let id = `${view}-panel-${String(index).padStart(3, '0')}`;
    while (panels.some(panel => panel.id === id)) {
      index++;
      id = `${view}-panel-${String(index).padStart(3, '0')}`;
    }
    return id;
  };
  const createPanel = (points: GarmentPanelPoint[], parentPartId = panellingTarget) => {
    if (points.length < 3) return;
    const createdId = nextPanelId(state.garmentPanels ?? [], garmentView);
    setState(previous => {
      const panels = previous.garmentPanels ?? [];
      return { ...previous, garmentPanels: [...panels, {
        id: createdId, name: `Panel ${panels.filter(panel => panel.view === garmentView).length + 1}`,
        parentPartId, view: garmentView, geometry: { type: 'polygon', points },
        panelType: panellingType, edgeConstruction: panellingEdge, layerOrder: panels.length,
      }] };
    });
    setSelectedPanelId(createdId);
    setSelectedPanelEdgeId(null);
    setPanellingTool('select');
  };
  const createVerticalSplit = () => {
    const { left, right, boundary } = splitPanelPoints(1024);
    const existingPanels = state.garmentPanels ?? [];
    const createdId = nextPanelId(existingPanels, garmentView);
    let rightId = `${createdId}-right`;
    let rightIndex = 2;
    while (existingPanels.some(panel => panel.id === rightId)) {
      rightId = `${createdId}-right-${rightIndex}`;
      rightIndex++;
    }
    setState(previous => {
      const panels = previous.garmentPanels ?? [];
      const common = { parentPartId: panellingTarget, view: garmentView, panelType: panellingType, edgeConstruction: panellingEdge, layerOrder: panels.length };
      const partName = panellingTarget === 'base' ? 'body' : panellingTarget === 'sleeveLeft' ? 'left sleeve' : 'right sleeve';
      return { ...previous, garmentPanels: [...panels,
        { ...common, id: createdId, name: `Left ${partName} panel`, geometry: { type: 'polygon', points: left }, boundaryPath: boundary },
        { ...common, id: rightId, name: `Right ${partName} panel`, geometry: { type: 'polygon', points: right }, edgeConstruction: 'none' as const },
      ] };
    });
    setSelectedPanelId(createdId);
    setSelectedPanelEdgeId(null);
    setPanellingTool('select');
  };
  const createLineSplit = (start: GarmentPanelPoint, end: GarmentPanelPoint) => {
    const halves = splitPanelAtLine(start, end);
    const valid = [halves.first, halves.second].filter(points => points.length >= 3);
    if (valid.length !== 2) {
      toast.error('Draw a cut line that crosses the full garment part.');
      return;
    }
    const existingPanels = state.garmentPanels ?? [];
    const firstId = nextPanelId(existingPanels, garmentView);
    let secondId = `${firstId}-b`;
    let suffix = 2;
    while (existingPanels.some(panel => panel.id === secondId)) secondId = `${firstId}-b-${suffix++}`;
    setState(previous => {
      const panels = previous.garmentPanels ?? [];
      const common = { parentPartId: panellingTarget, view: garmentView, panelType: panellingType, edgeConstruction: panellingEdge, layerOrder: panels.length };
      return { ...previous, garmentPanels: [...panels,
        { ...common, id: firstId, name: 'Split panel A', geometry: { type: 'polygon' as const, points: halves.first } },
        { ...common, id: secondId, name: 'Split panel B', geometry: { type: 'polygon' as const, points: halves.second } },
      ] };
    });
    setSelectedPanelId(firstId);
    setSelectedPanelEdgeId(null);
    setPanellingTool('select');
  };
  const updatePanel = (id: string, patch: Partial<GarmentPanel>) => setState(previous => ({
    ...previous, garmentPanels: (previous.garmentPanels ?? []).map(panel => panel.id === id ? { ...panel, ...patch } : panel),
  }));
  const updatePanelEdge = (panelId: string, edgeId: string, construction: GarmentPanelEdgeConstruction) => setState(previous => ({
    ...previous, garmentPanels: (previous.garmentPanels ?? []).map(panel => {
      if (panel.id !== panelId) return panel;
      const edges = panelEdgeDefinitions(panel).map(edge => ({
        id: edge.id, path: edge.path, construction: edge.id === edgeId ? construction : edge.construction,
      }));
      return { ...panel, edges };
    }),
  }));
  const requestPanelZip = (panelId: string, edgeId: string) => {
    const panel = (state.garmentPanels ?? []).find(item => item.id === panelId);
    if (!panel) return;
    zipPanelRequestSequence.current += 1;
    setZipPanelRequest({ panelId, edgeId, parentPartId: panel.parentPartId, nonce: zipPanelRequestSequence.current });
  };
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
  const movePanelAnchor = (id: string, anchorIndex: number, point: GarmentPanelPoint) => setState(previous => ({
    ...previous, garmentPanels: (previous.garmentPanels ?? []).map(panel => {
      if (panel.id !== id) return panel;
      const points = panel.geometry.points.map((original, index) => index === anchorIndex ? point : original);
      return { ...panel, geometry: { ...panel.geometry, points }, boundaryPath: undefined };
    }),
  }));
  const deletePanel = (id: string) => {
    const deleted = (state.garmentPanels ?? []).find(panel => panel.id === id);
    setState(previous => ({ ...previous, garmentPanels: (previous.garmentPanels ?? []).filter(panel =>
      panel.id !== id && (!deleted?.symmetryLink || panel.id !== deleted.symmetryLink)) }));
    setSelectedPanelId(null);
    setSelectedPanelEdgeId(null);
  };
  const duplicatePanel = (id: string) => {
    const source = (state.garmentPanels ?? []).find(panel => panel.id === id);
    if (!source) return;
    const createdId = nextPanelId(state.garmentPanels ?? [], source.view);
    setState(previous => ({ ...previous, garmentPanels: [...(previous.garmentPanels ?? []), {
      ...source, id: createdId, name: `${source.name} copy`, symmetryLink: undefined, boundaryPath: undefined,
      geometry: { ...source.geometry, points: source.geometry.points.map(([x, y]) => [Math.min(2048, x + 36), Math.min(2048, y + 36)] as GarmentPanelPoint) },
    }] }));
    setSelectedPanelId(createdId);
    setSelectedPanelEdgeId(null);
  };
  const mirrorPanel = (id: string) => {
    const source = (state.garmentPanels ?? []).find(panel => panel.id === id);
    if (!source) return;
    const createdId = nextPanelId(state.garmentPanels ?? [], source.view);
    const oppositeParent = source.parentPartId === 'sleeveLeft' ? 'sleeveRight'
      : source.parentPartId === 'sleeveRight' ? 'sleeveLeft' : source.parentPartId;
    setState(previous => ({ ...previous, garmentPanels: [
      ...(previous.garmentPanels ?? []).map(panel => panel.id === id ? { ...panel, symmetryLink: createdId } : panel),
      { ...source, id: createdId, name: `${source.name} mirror`, parentPartId: oppositeParent, symmetryLink: id, boundaryPath: undefined,
        geometry: { ...source.geometry, points: [...source.geometry.points].reverse().map(([x, y]) => [2048 - x, y] as GarmentPanelPoint) } },
    ] }));
    setSelectedPanelId(createdId);
    setSelectedPanelEdgeId(null);
  };
  const panellingEditor = currentStep === 14 ? {
    enabled: true, tool: panellingTool, targetPartId: panellingTarget,
    finishRequest: panellingFinishRequest, selectedPanelId,
    selectedEdgeId: selectedPanelEdgeId, zipRequest: zipPanelRequest,
    onSelect: (id: string | null) => { setSelectedPanelId(id); setSelectedPanelEdgeId(null); },
    onSelectEdge: setSelectedPanelEdgeId,
    onCreate: (points: GarmentPanelPoint[]) => createPanel(points),
    onCreateZip: createPanelZip, onZipRequestHandled: () => setZipPanelRequest(undefined),
    onDraftPointCountChange: setPanellingDraftPointCount,
    onMoveAnchor: movePanelAnchor,
  } : undefined;
  const tshirtSelectedAssetName = useMemo(() => {
    if (!tshirtLayerSelectedId || !garmentSvgType) return undefined;
    return resolveGarmentLayers({
      customAssetState: state,
      view: garmentView,
      garmentType: garmentSvgType,
      selection: garmentSelection,
      neckTrimColor: state.neckTrimColor,
      sleeveTrimColor: state.sleeveTrimColor,
      cuffTrimColor: state.cuffTrimColor,
      pocketTrimColor: state.pocketTrimColor,
      fit: activeFit,
      customCollar: state.customCollar,
      customCollars: state.customCollars,
    }).find((layer) => layer.id === garmentSourceLayerId(garmentSvgType, tshirtLayerSelectedId))
      ?.displayName;
  }, [
    tshirtLayerSelectedId,
    garmentSvgType,
    garmentSelection,
    activeFit,
    state.neckTrimColor,
    state.sleeveTrimColor,
    state.cuffTrimColor,
    state.pocketTrimColor,
    state.customCollar,
    state.customCollars,
    state.customAssets,
    state.customAssetInstances,
    garmentAssetRevision,
    garmentView,
  ]);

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

  const visibleDetailText = visibleDetailKey ? state.extraDetails[visibleDetailKey] || '' : '';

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
    const mark = window.setTimeout(() => { const next = hasUnsavedChanges(); dirtyRef.current = next; setDirty(next); }, 150);
    const save = window.setTimeout(() => { if (hasUnsavedChanges()) void handleSaveRef.current(false); }, 900);
    return () => { window.clearTimeout(mark); window.clearTimeout(save); };
  }, [state, projectName, projectHydrating, hasUnsavedChanges]);
  // A new unsaved garment that was refreshed: put the edits back (its autosave then stores it).
  useEffect(() => {
    if (urlProjectId) return;
    const copy = readUnsaved(newCopyKey);
    if (!copy?.state) return;
    dropUnsaved(newCopyKey);
    editedRef.current = true;
    if (copy.name) setProjectName(copy.name);
    _setStateRaw(normalizeBuilderState(copy.state));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
        handleSave(false);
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
  }, [handleSave, undo, redo,panellingActive,panellingDraftPointCount,studioAssetWorkspace.project,studioAssetWorkspace.undo,studioAssetWorkspace.redo]);

  const markVisitedThrough = (stepId: number) => {
    if (techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0) {
      const idx = techpackNavigationList.indexOf(stepId);
      if (idx >= 0) {
        const upThrough = techpackNavigationList.slice(0, idx + 1);
        setVisitedSteps((prev) => Array.from(new Set([...prev, ...upThrough])));
        return;
      }
    }
    const index = builderSteps.findIndex(item => item.id === stepId);
    const visibleUpTo = builderSteps
      .slice(0, index + 1)
      .filter((item) => !shouldSkipStep(item.id))
      .map((item) => item.id);

    setVisitedSteps((prev) => Array.from(new Set([...prev, ...visibleUpTo, stepId])));
  };

  // Builder usage for superadmin Statistics (active time, sections, saves, orders). Best effort; signed-in Supabase users only.
  const trackedStep = redesignEnabled ? (TRACKED_SECTION_STEP[redesignSection] ?? 1) : currentStep;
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

  /** Freeze the design for the order (spec summary, full state, original artwork files) and go to Delivery. */
  const goToDelivery = async (productName: string) => {
    let snapshot: Awaited<ReturnType<typeof import('../lib/orderSnapshot').buildOrderSnapshot>> | undefined;
    try {
      const { buildOrderSnapshot } = await import('../lib/orderSnapshot');
      snapshot = await buildOrderSnapshot(state, dbProjectId);
    } catch (error) {
      console.warn('[Builder] order snapshot failed', error);
      toast.error('Could not prepare your design for the order. Try again.');
      return;
    }
    void import('../lib/builderTracking').then(t => t.trackBuilderEvent('order_started'));
    // Ordering keeps the design: save it first, then leave without the unsaved-changes prompt.
    if (dirtyRef.current && !(await handleSaveRef.current(false))) { toast.error('Save your design before ordering.'); return; }
    leavingRef.current = true;
    navigate('/delivery', { state: { productId, projectId: dbProjectId ?? undefined, productName, garmentType: state.garmentType, orderQuantities: state.orderQuantities, specifications: snapshot.specifications, files: snapshot.files } });
  };

  const handleNext = () => {
    if ((importParam(searchParams) || state.importedGarment) && (!state.importedGarment?.accepted || !canAcceptImportedConstruction(state.importedGarment))) {
      toast.error('Review and accept the imported construction before continuing.');
      return;
    }
    if (currentStep === 13) {
      void goToDelivery(product?.name ?? 'Studio project');
      return;
    }

    if (currentStep === 12 && !isSampleQuantityValid(state.orderQuantities)) {
      toast.error(sampleValidationMessage(state.orderQuantities));
      return;
    }

    if (techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0) {
      const idx = techpackNavigationList.indexOf(currentStep);
      if (idx >= 0 && idx < techpackNavigationList.length - 1) {
        const next = techpackNavigationList[idx + 1]!;
        setCurrentStep(next);
        markVisitedThrough(next);
        ensurePhoneEditorExpanded();
      }
      return;
    }

    const currentIndex = builderSteps.findIndex(item => item.id === currentStep);
    const nextStep = builderSteps.slice(currentIndex + 1).find(item => !shouldSkipStep(item.id));
    if (nextStep) {
      const next = nextStep.id;
      setCurrentStep(next);
      markVisitedThrough(next);
      ensurePhoneEditorExpanded();
    }
  };

  const handleBack = () => {
    if (techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0) {
      const idx = techpackNavigationList.indexOf(currentStep);
      if (idx > 0) {
        const prev = techpackNavigationList[idx - 1]!;
        setCurrentStep(prev);
        markVisitedThrough(prev);
        ensurePhoneEditorExpanded();
      }
      return;
    }

    const currentIndex = builderSteps.findIndex(item => item.id === currentStep);
    const prevStep = builderSteps.slice(0, currentIndex).reverse().find(item => !shouldSkipStep(item.id));
    if (prevStep) {
      const prev = prevStep.id;
      setCurrentStep(prev);
      markVisitedThrough(prev);
      ensurePhoneEditorExpanded();
    }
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

  const openBuilderStep = useCallback(
    (
      stepId: number,
      opts?: { allowUnvisited?: boolean; toggleIfSame?: boolean },
    ) => {
      if ((importParam(searchParams) || state.importedGarment) && (!state.importedGarment?.accepted || !canAcceptImportedConstruction(state.importedGarment)) && stepId > 2) {
        toast.error('Review and accept the imported construction first.');
        return;
      }
      if (shouldSkipStep(stepId)) return;
      if (!opts?.allowUnvisited && !visitedSteps.includes(stepId)) return;

      setVisitedSteps((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));

      if (layoutTier === 'phone') {
        phoneEditorPanelRef.current?.expand();
      }
      const panel = leftPanelRef.current;
      if (layoutTier !== 'phone' && panel) {
        if (opts?.toggleIfSame && currentStep === stepId && !panel.isCollapsed()) {
          panel.collapse();
          return;
        }
        if (panel.isCollapsed()) panel.expand();
      }
      setCurrentStep(stepId);
    },
    [currentStep, layoutTier, visitedSteps, state.garmentType, state.importedGarment, searchParams],
  );

  const handleStepClick = (stepId: number) => {
    keepLayerSelectionForStepRef.current = null;
    setTshirtLayerSelectedId(null);
    openBuilderStep(stepId, { toggleIfSame: true });
  };

  const handleTshirtLayerSelect = useCallback(
    (layerId: GarmentLayerId | null) => {
      setTshirtLayerSelectedId(layerId);
      keepLayerSelectionForStepRef.current = null;
      if (!layerId || !garmentSvgType) return;
      _setStateRaw(previous => previous.garmentDetails?.some(detail => detail.selected)
        ? { ...previous, garmentDetails: previous.garmentDetails.map(detail => ({ ...detail, selected: false })) }
        : previous);
      if (state.importedGarment) {
        const part = state.importedGarment.parts.find(part => part.id === layerId);
        if (part?.builderCategory && state.importedGarment.accepted && canAcceptImportedConstruction(state.importedGarment)) {
          const stepId = importedBuilderCategories[part.builderCategory].step;
          keepLayerSelectionForStepRef.current = stepId !== currentStep ? stepId : null;
          openBuilderStep(stepId, { allowUnvisited: true });
        }
        return;
      }
      const stepId = garmentBuilderStepForLayerId(garmentSvgType, layerId);
      if (stepId != null) {
        keepLayerSelectionForStepRef.current = stepId !== currentStep ? stepId : null;
        openBuilderStep(stepId, { allowUnvisited: true });
      }
    },
    [currentStep, garmentSvgType, openBuilderStep, state.importedGarment],
  );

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

  const flushPendingDetailMove = () => {
    if (detailMoveRafRef.current != null) {
      cancelAnimationFrame(detailMoveRafRef.current);
      detailMoveRafRef.current = null;
    }
    const p = detailMovePendingRef.current;
    detailMovePendingRef.current = null;
    if (!p) return;
    _setStateRaw((prev) => ({
      ...prev,
      detailPositions: {
        ...prev.detailPositions,
        [p.key]: {
          top: `${Math.round(p.top)}px`,
          left: `${Math.round(p.left)}px`,
        },
      },
    }));
  };

  const scheduleDetailPositionUpdate = (key: DetailKey, left: number, top: number) => {
    detailMovePendingRef.current = { key, left, top };
    if (detailMoveRafRef.current != null) {
      cancelAnimationFrame(detailMoveRafRef.current);
    }
    detailMoveRafRef.current = requestAnimationFrame(() => {
      detailMoveRafRef.current = null;
      const pending = detailMovePendingRef.current;
      if (!pending) return;
      detailMovePendingRef.current = null;
      _setStateRaw((prev) => ({
        ...prev,
        detailPositions: {
          ...prev.detailPositions,
          [pending.key]: {
            top: `${Math.round(pending.top)}px`,
            left: `${Math.round(pending.left)}px`,
          },
        },
      }));
    });
  };

  const handleDetailPointerDown = (e: React.PointerEvent, key: DetailKey) => {
    e.preventDefault();
    e.stopPropagation();

    const positionRoot = detailPositionRootRef.current ?? previewShellRef.current;
    if (!positionRoot) return;

    detailGestureCleanupRef.current?.();
    detailGestureCleanupRef.current = null;
    if (detailMoveRafRef.current != null) {
      cancelAnimationFrame(detailMoveRafRef.current);
      detailMoveRafRef.current = null;
    }
    detailMovePendingRef.current = null;
    detailLastClampedPosRef.current = null;

    const shellRect = positionRoot.getBoundingClientRect();
    const card = e.currentTarget as HTMLElement;
    const cardRect = card.getBoundingClientRect();
    /** `shellRect` / `cardRect` are screen px (already include any CSS scale above). Convert to stage-local px by dividing by scale. */
    const s = Math.max(0.0001, previewScaleRef.current);

    try {
      card.setPointerCapture(e.pointerId);
      detailPointerCaptureRef.current = { el: card, pointerId: e.pointerId };
    } catch {
      detailPointerCaptureRef.current = null;
    }

    detailPendingDragRef.current = {
      key,
      startX: e.clientX,
      startY: e.clientY,
      offset: {
        x: (e.clientX - cardRect.left) / s,
        y: (e.clientY - cardRect.top) / s,
      },
      initialLeftPx: Math.round((cardRect.left - shellRect.left) / s),
      initialTopPx: Math.round((cardRect.top - shellRect.top) / s),
    };
    activeDetailDragKeyRef.current = null;

    const thresholdPx =
      layoutTier === 'phone' ? Math.max(4, DETAIL_DRAG_THRESHOLD_PX - 4) : DETAIL_DRAG_THRESHOLD_PX;
    const thresholdSq = thresholdPx * thresholdPx;

    const onPointerMove = (ev: PointerEvent) => {
      let dragKey = activeDetailDragKeyRef.current;

      if (!dragKey) {
        const pending = detailPendingDragRef.current;
        if (!pending) return;
        const dx = ev.clientX - pending.startX;
        const dy = ev.clientY - pending.startY;
        if (dx * dx + dy * dy < thresholdSq) return;

        const keyForDrag = pending.key;
        dragKey = keyForDrag;
        activeDetailDragKeyRef.current = keyForDrag;
        detailPendingDragRef.current = null;
        detailDragOffsetRef.current = pending.offset;

        if (!dragUndoSnapshotRef.current) {
          dragUndoSnapshotRef.current = cloneBuilderState(stateRef.current);
          redoStackRef.current = [];
          queueMicrotask(syncHistoryAvailability);
        }
        _setStateRaw((prev) => ({
          ...prev,
          detailPositions: {
            ...prev.detailPositions,
            [keyForDrag]: {
              left: `${pending.initialLeftPx}px`,
              top: `${pending.initialTopPx}px`,
            },
          },
        }));
        setDraggingDetail(keyForDrag);
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'grabbing';
          document.body.style.userSelect = 'none';
          document.body.style.touchAction = 'none';
        }
      }

      const boundsEl = detailPositionRootRef.current ?? previewShellRef.current;
      if (!boundsEl || !dragKey) return;

      const bounds = boundsEl.getBoundingClientRect();
      const deleteRect = deleteZoneRef.current?.getBoundingClientRect();
      const off = detailDragOffsetRef.current;
      /** Convert screen px → stage-local px (CSS scale on the stage wrapper affects getBoundingClientRect output). */
      const s = Math.max(0.0001, previewScaleRef.current);

      /** Intentionally unclamped — user can drag details freely anywhere on (or off) the stage. */
      const newLeft = (ev.clientX - bounds.left) / s - off.x;
      const newTop = (ev.clientY - bounds.top) / s - off.y;

      detailLastClampedPosRef.current = { left: newLeft, top: newTop };
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };

      scheduleDetailPositionUpdate(dragKey, newLeft, newTop);

      /** Pointer-based delete test is zoom-independent and generous (works even when zoomed-out card is tiny). */
      const padHit = 36;
      if (deleteRect) {
        const over =
          ev.clientX >= deleteRect.left - padHit &&
          ev.clientX <= deleteRect.right + padHit &&
          ev.clientY >= deleteRect.top - padHit &&
          ev.clientY <= deleteRect.bottom + padHit;
        detailOverDeleteRef.current = over;
        setIsOverDeleteZone(over);
      }
    };

    const releasePointerCaptureIfNeeded = () => {
      const cap = detailPointerCaptureRef.current;
      detailPointerCaptureRef.current = null;
      if (!cap) return;
      try {
        if (cap.el.hasPointerCapture(cap.pointerId)) {
          cap.el.releasePointerCapture(cap.pointerId);
        }
      } catch {
        /* ignore */
      }
    };

    const detachDetailGesture = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      detailGestureCleanupRef.current = null;
      if (typeof document !== 'undefined') {
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.body.style.touchAction = '';
      }
      releasePointerCaptureIfNeeded();
    };

    const onPointerUpOrCancel = () => {
      flushPendingDetailMove();
      const snap = dragUndoSnapshotRef.current;
      dragUndoSnapshotRef.current = null;
      if (snap) {
        _setStateRaw((current) => {
          if (!builderStatesEqual(snap, current)) {
            undoStackRef.current.push(snap);
            if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift();
            redoStackRef.current = [];
            queueMicrotask(syncHistoryAvailability);
          }
          return current;
        });
      }
      const endedKey = activeDetailDragKeyRef.current;
      const dzEl = deleteZoneRef.current;
      const lp = lastPointerRef.current;
      const padHit = 36;
      let shouldDelete = detailOverDeleteRef.current;
      if (endedKey && dzEl) {
        const dr = dzEl.getBoundingClientRect();
        shouldDelete =
          lp.x >= dr.left - padHit &&
          lp.x <= dr.right + padHit &&
          lp.y >= dr.top - padHit &&
          lp.y <= dr.bottom + padHit;
      }
      detailLastClampedPosRef.current = null;
      if (endedKey && shouldDelete) {
        const meta = DETAIL_META[endedKey];
        setState((prev) => ({
          ...prev,
          extraDetails: { ...prev.extraDetails, [endedKey]: '' },
          detailPositions: {
            ...prev.detailPositions,
            [endedKey]: { top: meta.defaultTop, left: meta.defaultLeft },
          },
        }));
        toast.success('Detail removed');
      }
      detailOverDeleteRef.current = false;
      activeDetailDragKeyRef.current = null;
      detailPendingDragRef.current = null;
      setDraggingDetail(null);
      setIsOverDeleteZone(false);
      detachDetailGesture();
    };

    detailGestureCleanupRef.current = detachDetailGesture;

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
  };

  const renderAnnotation = (key: DetailKey, text: string) => {
    const position = state.detailPositions[key] || {
      top: DETAIL_META[key].defaultTop,
      left: DETAIL_META[key].defaultLeft,
    };
    const lineRight = DETAIL_META[key].lineSide === 'right';

    return (
      <div
        className={`pointer-events-auto absolute z-20 touch-none select-none will-change-transform ${
          draggingDetail === key
            ? 'z-[60] cursor-grabbing scale-[1.01] opacity-[0.98] shadow-[0_20px_50px_rgba(0,0,0,0.5)]'
            : 'cursor-grab transition-shadow duration-200 active:cursor-grabbing'
        }`}
        style={{
          top: position.top,
          left: position.left,
          WebkitTouchCallout: 'none',
          touchAction: 'none',
        }}
        onPointerDown={(e) => handleDetailPointerDown(e, key)}
      >
        {lineRight ? (
          <svg
            className="pointer-events-none absolute -right-12 top-1/2 -translate-y-1/2"
            width="48"
            height="2"
          >
            <line
              x1="0"
              y1="1"
              x2="48"
              y2="1"
              stroke="#FF3B30"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          </svg>
        ) : (
          <svg
            className="pointer-events-none absolute -left-12 top-1/2 -translate-y-1/2"
            width="48"
            height="2"
          >
            <line
              x1="0"
              y1="1"
              x2="48"
              y2="1"
              stroke="#FF3B30"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          </svg>
        )}
        <div
          /* `w-max` is the important bit: absolutely-positioned elements default
           * to `width: auto`, which is shrink-to-fit based on the *available*
           * horizontal space inside the containing block. So the same card
           * squashes as you drag it toward the right edge because there's less
           * room there. Using `max-content` makes the card size to its text
           * first and only get clipped by the max-width cap, no matter where
           * on the canvas it lives. */
          className="w-max max-w-[min(88vw,200px)] min-w-0 rounded-lg border border-dashed border-[#FF3B30] bg-black/88 px-2.5 py-1.5 backdrop-blur-md sm:max-w-[min(92vw,220px)] sm:rounded-xl sm:px-3 sm:py-2"
        >
          <div className="mb-0.5 text-[8px] font-bold uppercase tracking-[0.16em] text-[#FF3B30] sm:mb-1 sm:text-[9px] sm:tracking-[0.18em]">
            {DETAIL_META[key].title}
          </div>
          <div className="break-words text-[10px] leading-snug text-white [overflow-wrap:anywhere] sm:text-[11px] sm:leading-relaxed">
            {text.trim()}
          </div>
        </div>
      </div>
    );
  };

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
    if (!garmentSvgType || state.importedGarment || !garmentConfig?.perPartColors || techpackSpecFlow) return null;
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
            <MeasurementsStep shoulderControls={garmentSvgType==='tshirt'&&!state.importedGarment?<>{!tshirtSleeveless&&<ShoulderConstructionPicker selection={garmentSelection} fit={state.fit} value={state.shoulderConstruction} onChange={shoulderConstruction=>setState(prev=>({...prev,shoulderConstruction}))}/>}<TorsoCropControl widthPercent={state.visualWidthPercent} onWidthChange={visualWidthPercent=>setState(prev=>({...prev,visualWidthPercent}))} value={state.torsoCrop} onChange={torsoCrop=>setState(prev=>({...prev,torsoCrop}))}/></>:undefined} guidesVisible={showMeasurementGuides} onGuidesVisibleChange={setShowMeasurementGuides}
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
              appearance={redesignEnabled?'shell':undefined}
              tool={measurementTool}
              garmentType={state.garmentType}
              fit={activeFit || 'regular'}
              fits={baselineTank?TANK_FITS.map(item=>({...item,thumbnail:tankThumbnail(item.id,garmentSelection)})):garmentConfig?.fits}
              onFitChange={(fit) =>
                setState((prev) => ({
                  ...prev,
                  fit,
                  measurements: regradeForFit(prev,baselineTank?tankMeasurementPresets(prev.tshirtAssetSelection??{},fit):baselineSweatpants?sweatpantsMeasurementPresets(prev.tshirtAssetSelection??{},fit):fitMeasurements[fit]??fitMeasurements.regular).measurements,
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
              onMeasurementChange={(measurementId,size,value)=>setState(prev=>editGradedMeasurement(prev,measurementPresetsFor(prev),measurementId,size,value))}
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

            {!techpackSpecFlow ? (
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
            ) : (
              <p className="text-[11px] leading-relaxed text-white/42">
                Fabric colour is specified in your notes or uploaded files. Use the first step to attach artwork
                and the fabric notes below for dye or Pantone callouts.
              </p>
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
              {garmentSvgType !== 'tshirt' && !techpackSpecFlow && !garmentConfig?.perPartColors ? (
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
            {!techpackSpecFlow ? (
              <TrimColorFamilyPicker
                label="Neck / collar trim colour"
                value={state.neckTrimColor}
                onChange={(hex) => setState((prev) => ({ ...prev, neckTrimColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, neckTrimColor: undefined }))}
              />
            ) : null}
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
              {!techpackSpecFlow && garmentSvgType === 'tshirt' &&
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
              {!techpackSpecFlow && !garmentConfig?.perPartColors ? (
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
            {!techpackSpecFlow ? (
              <TrimColorFamilyPicker
                label="Sleeve trim colour"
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
          }),onView:view=>setShowFront(view==='front'),onAddToView:detail=>{setState(prev=>({...prev,garmentDetails:[...(prev.garmentDetails??[]).map(d=>({...d,selected:false})),detail]}));setShowFront(detail.view!=='back')}}:undefined} hoodie={baselineHoodie} customUpload={renderCustomAssets('pocket', redesignEnabled)} details={visibleGarmentDetails} selectedId={selectedGarmentDetailId}
            bounds={garmentDetailBounds}
            referenceWidthCm={Number(baselineSweatpants?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m??measurementPresetsFor(state).chestWidth?.m) || 50}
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
              {state.garmentType !== 'tshirt' && !baselineHoodie && !baselineSweatpants && !techpackSpecFlow && garmentConfig?.trimBindings.pocket?.length ? (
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
            {!techpackSpecFlow ? (
              <TrimColorFamilyPicker
                label="Pocket & zip trim colour"
                value={state.pocketTrimColor}
                onChange={(hex) => setState((prev) => ({ ...prev, pocketTrimColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, pocketTrimColor: undefined }))}
              />
            ) : null}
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
              {!techpackSpecFlow && garmentSvgType !== 'tshirt' ? (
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
            {!techpackSpecFlow ? (
              <TrimColorFamilyPicker
                label="Stitch / thread colour"
                value={state.stitchingColor}
                onChange={(hex) => setState((prev) => ({ ...prev, stitchingColor: hex }))}
                onClear={() => setState((prev) => ({ ...prev, stitchingColor: undefined }))}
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
        if (techpackSpecFlow) {
          return (
            <TechPackReferenceUpload
              fileNamesText={state.referenceUploadFileNames ?? ''}
              notes={state.extraDetails.referenceUploadNotes ?? ''}
              onFileNamesChange={(names) =>
                setState((prev) => ({ ...prev, referenceUploadFileNames: names || undefined }))
              }
              onNotesChange={(value) =>
                setState((prev) => ({
                  ...prev,
                  extraDetails: { ...prev.extraDetails, referenceUploadNotes: value },
                }))
              }
            />
          );
        }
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
  /** Uniform square hit areas for phone top bar (Canva-style); preview swatches stay smaller in the center. */
  const phoneNavIconCell =
    'flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg';
  /** `size-*` so Button’s svg rule does not force Lucide icons to `size-4`. */
  const phoneNavIconClass = 'size-[1.35rem]';
  const phoneFrameClass = isPhone
    ? phoneEditorCollapsed
      ? PHONE_PREVIEW_FRAME_EXPANDED_CLASS
      : PHONE_PREVIEW_FRAME_CLASS
    : '';
  const previewZoomMax = isPhone ? PREVIEW_ZOOM_MAX_PHONE : PREVIEW_ZOOM_MAX;
  /** Prints / label / packaging / t-shirt editors extend outside the stage; hidden overflow clips them when zoomed. */
  const isGarmentPreviewStep =
    currentStep !== 1 &&
    currentStep !== 9 &&
    currentStep !== 10 &&
    currentStep !== 11 &&
    currentStep !== 12;
  const previewSurfaceNeedsVisibleOverflow =
    draggingDetail ||
    (!techpackSpecFlow && currentStep === 9) ||
    currentStep === 10 ||
    currentStep === 11 ||
    (isGarmentSvgFlow && isGarmentPreviewStep);

  const visibleBuilderSteps =
    techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0
      ? techpackNavigationList
          .map((id) => builderSteps.find((s) => s.id === id))
          .filter((s): s is (typeof builderSteps)[number] => Boolean(s))
      : builderSteps.filter((item) => !shouldSkipStep(item.id));

  const phoneProcessStepCount =
    techpackSpecFlow && techpackNavigationList && techpackNavigationList.length > 0
      ? `${Math.max(0, techpackNavigationList.indexOf(currentStep)) + 1} / ${techpackNavigationList.length}`
      : `${currentStep} / ${builderSteps.length}`;

  const currentVisibleStep = useMemo(
    () => visibleBuilderSteps.find((s) => s.id === currentStep),
    [visibleBuilderSteps, currentStep],
  );

  if (!product) return <PageLoadingFallback />;
  if (projectHydrating) return <PageLoadingFallback />;

  const phoneProcessTitle = currentVisibleStep
    ? stepTabTitle(currentVisibleStep, techpackSpecFlow, state.garmentType)
    : 'Step';

  const renderSummaryBody = () => (
    <div className="space-y-4 text-sm">
        {(state.garmentLabels ?? []).length > 0 && <section className="space-y-3 border-b border-[#171717] pb-4">
          <h4 className="text-xs font-semibold text-white">Labels &amp; Branding</h4>
          {state.garmentLabels!.map(label => <div key={label.id} className="space-y-1 text-xs text-white/65">
            <strong className="text-white">{label.brand || LABEL_CATEGORIES[label.category]}</strong>
            <p>{LABEL_METHODS[label.method]} / {label.widthMm} x {label.heightMm} mm</p>
            <p>{LABEL_POSITIONS[label.position]}</p>
            {labelWarnings(label).map(warning => <p key={warning} className="text-amber-300">{warning}</p>)}
            <button type="button" className="underline" onClick={() => void downloadLabelArtwork(label)}>Download label SVG</button>
          </div>)}
          <button type="button" className="text-xs text-white underline" onClick={() => downloadLabelSpecs(state.garmentLabels!)}>Download label specifications</button>
        </section>}
        <SpecRow label="Product" value={product.name} />
        <SpecRow label="Garment Type" value={state.garmentType} capitalize />
        {state.fit ? <SpecRow label="Fit" value={state.fit} capitalize /> : null}
        <SpecRow
          label="Measurement"
          value={state.measurementUnit === 'in' ? 'Inches' : 'Centimeters'}
        />
        {fabricSummary ? (
          <SpecRow label="Fabric" value={fabricSummary} />
        ) : null}
        {state.gsm ? <SpecRow label="GSM" value={state.gsm} /> : null}

        {state.colors[0] ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Colour</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.colors[0].hex }}
              />
              <div>
                <div className="text-xs font-semibold text-white">{state.colors[0].hex}</div>
                {state.colors[0].pantone ? (
                  <div className="text-[10px] text-white/50">{state.colors[0].pantone}</div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {isGarmentSvgFlow && garmentSvgType ? (
          <>
            {getGarmentSpecRows(garmentSvgType, garmentSelection).map((row) => (
              <SpecRow key={row.label} label={row.label} value={row.value} />
            ))}
            {state.neckFinish ? <SpecRow label="Neck finish" value={NECK_FINISH_OPTIONS.find(option => option.value === state.neckFinish)?.label ?? state.neckFinish} /> : null}
            {hemRegions.map(region => {
              const hem = resolveHemSettings(state.tshirtHemStyles, region.id);
              return <SpecRow key={region.id} label={region.name} value={[
                region.adjustable ? TSHIRT_HEM_OPTIONS.find(option => option.value === hem.finish)?.label : 'Native construction',
                hem.color ? `Fabric ${hem.color}` : '', hem.stitchColor ? `Stitch ${hem.stitchColor}` : '',
                region.adjustable ? `${Math.round((hem.depth ?? 1) * 100)}% allowance` : '',
              ].filter(Boolean).join(' · ')} />;
            })}
          </>
        ) : (
          <>
            {state.neckType ? (
              <SpecRow label="Neck" value={state.neckType.replace('-', ' ')} capitalize />
            ) : null}
            {state.sleeveType ? (
              <SpecRow
                label="Sleeves"
                value={`${state.sleeveType}${
                  state.sleeveLength ? ` (${state.sleeveLength})` : ''
                }`}
                capitalize
              />
            ) : null}
            {state.hemType ? <SpecRow label="Hem" value={state.hemType} capitalize /> : null}
            {state.cuffType ? <SpecRow label="Cuffs" value={state.cuffType} capitalize /> : null}
            {state.pocketType ? (
              <SpecRow label="Pockets" value={state.pocketType} capitalize />
            ) : null}
            {state.zipType ? <SpecRow label="Zip" value={state.zipType} capitalize /> : null}
          </>
        )}
        {state.garmentWash && <SpecRow label="Wash & Finish" value={`${washSpecification(state.garmentWash)} ${state.garmentWash.specification?.notes??''} · ${state.garmentWash.specification?.confirmed?'Confirmed':'Needs review'}`} />}
        {state.fadingType ? (
          <SpecRow label="Fading" value={state.fadingType.replace('-', ' ')} capitalize />
        ) : null}
        {state.garmentType === 'tshirt' && state.garmentDetails?.map(detail => (
          <SpecRow key={detail.id} label={detail.name} value={`${detail.fill} / ${Math.round(detail.x * 100)}%, ${Math.round(detail.y * 100)}%`} />
        ))}
        {state.stitchingType ? (
          <SpecRow label="Stitching" value={state.stitchingType.replace('-', ' ')} capitalize />
        ) : null}
        {state.stitchingColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Stitch colour</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.stitchingColor }}
              />
              <span className="text-sm font-semibold text-white">{state.stitchingColor}</span>
            </div>
          </div>
        ) : null}
        {state.neckTrimColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Neck trim</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.neckTrimColor }}
              />
              <span className="text-sm font-semibold text-white">{state.neckTrimColor}</span>
            </div>
          </div>
        ) : null}
        {state.sleeveTrimColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Sleeve colour</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.sleeveTrimColor }}
              />
              <span className="text-sm font-semibold text-white">{state.sleeveTrimColor}</span>
            </div>
          </div>
        ) : null}
        {state.cuffTrimColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Cuff trim</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.cuffTrimColor }}
              />
              <span className="text-sm font-semibold text-white">{state.cuffTrimColor}</span>
            </div>
          </div>
        ) : null}
        {state.pocketTrimColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Pocket / zip trim</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.pocketTrimColor }}
              />
              <span className="text-sm font-semibold text-white">{state.pocketTrimColor}</span>
            </div>
          </div>
        ) : null}
        {artworkForReview.length > 0
          ? artworkForReview.map((p, i) => (
              <SpecRow
                key={p.id}
                label={describeStudioArtwork(p)||`Print ${i + 1}`}
                value={`${describePrintMethodLabel(p.printMethod)} — ${
                  describeStudioArtwork(p)
                }`}
              />
            ))
          : null}
        <SpecRow label="Neck label" value={formatPlanSummary('label', state.labelType)} />
        {state.labelColor ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">Label colour</div>
            <div className="flex items-center gap-2">
              <div
                className="h-6 w-6 flex-shrink-0 rounded border border-white/20"
                style={{ backgroundColor: state.labelColor }}
              />
              <span className="text-sm font-semibold text-white">{state.labelColor}</span>
            </div>
          </div>
        ) : null}
        <PackagingReview design={state.packagingDesign || state.packagingType || state.packaging.length ? packagingDesign : undefined} />
        <OrderQuantitiesSummary plan={state.orderQuantities} />

        {summaryStepNotes ? (
          <div className="border-b border-[#171717] pb-4">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">
              Step notes
            </div>
            <div className="rounded-lg border border-[#171717] bg-white/5 p-3 text-xs leading-relaxed text-white/80">
              {summaryStepNotes}
            </div>
          </div>
        ) : null}
    </div>
  );

  const reviewPresets=measurementPresetsFor(state);
  const reviewMeasurementContent=<ReviewMeasurements measurements={state.measurements} presets={reviewPresets} tolerances={state.measurementTolerances} unit={state.measurementUnit} notes={state.extraDetails.measurements}/>;
  const reviewConstructionRows=[...(state.torsoCrop?[{label:'Body length',value:`${state.torsoCrop}% shorter than base pattern; confirm finished measurement`}]:[]),...(isGarmentSvgFlow&&garmentSvgType?getGarmentSpecRows(garmentSvgType,garmentSelection):[{label:'Neck',value:state.neckType},{label:'Sleeves',value:state.sleeveType},{label:'Hem',value:state.hemType},{label:'Cuffs',value:state.cuffType}]),...(state.neckFinish?[{label:'Neck finish',value:NECK_FINISH_OPTIONS.find(option=>option.value===state.neckFinish)?.label??state.neckFinish}]:[]),...hemRegions.map(region=>{const hem=resolveHemSettings(state.tshirtHemStyles,region.id);return {label:region.name,value:[hem.construction==='distressed'?`Distressed edge · Unevenness ${hem.distressAmount??58}/100 · Tears ${hem.distressDepth??65}/100 · Fibres ${hem.frayAmount??75}/100`:region.adjustable?TSHIRT_HEM_OPTIONS.find(option=>option.value===hem.finish)?.label:'Native construction',hem.color?`Fabric ${hem.color}`:'',hem.stitchColor?`Stitch ${hem.stitchColor}`:''].filter(Boolean).join(' · ')}}),...(state.stitchingType?[{label:'Stitching',value:state.stitchingType.replaceAll('-',' ')}]:[]),...(state.garmentWash?[{label:'Wash & finish',value:`${washSpecification(state.garmentWash)} ${state.garmentWash.specification?.notes??''} · ${state.garmentWash.specification?.confirmed?'Confirmed':'Needs review'}`}]:[]),...(state.panellingSeams?.length?[{label:'Panel seams',value:state.panellingSeams.filter(seam=>(seam.view??'front')==='front').length+' front · '+state.panellingSeams.filter(seam=>seam.view==='back').length+' back'+(state.panellingSeams.some(seam => seam.mirrorLinked ?? state.panellingMirror) ? ' · mirrored' : '')}]:[]),...(state.garmentDetails??[]).map(detail=>({label:detail.name,value:`${detail.fill} · ${Math.round(detail.x*100)}%, ${Math.round(detail.y*100)}%`}))];
  const reviewGroups:ReviewGroup[]=[
   ...(state.designMode?[{id:'design-production',title:'Production details',description:'Review production instructions here when you are ready to export or request a quote',Icon:FileCheck,content:<DesignTechPackInspector state={state} section={redesignSection} onChange={patch=>setState(previous=>invalidateDesignConfirmation(previous,{...previous,...patch,...(patch.extraDetails?{extraDetails:{...previous.extraDetails,...patch.extraDetails}}:{})}))} onSection={setRedesignSection}/>}]:[]),
   {id:'overview',title:'Garment & materials',description:'Product details, fit, fabric and colours',Icon:Layers,content:<ReviewFacts rows={[{label:'Product',value:projectName},{label:'Garment',value:state.garmentType},{label:'Fit',value:baselineHoodie ? garmentSelection.hoodieFit ?? 'boxy' : activeFit||state.fit},{label:'Fabric',value: [...new Set((fabricSummary||'').split(';').map(part=>part.includes(':')?part.slice(part.indexOf(':')+1).trim():part.trim()).filter(Boolean))].join(', ')},{label:'Fabric weight',value:state.gsm?state.gsm+' GSM':null},...Object.entries(state.materialSpecs??{}).filter(([key,value])=>value&&key!=='swatchPhoto'&&key!=='ribPresetSnapshot'&&(!key.startsWith('blend')||key==='blendRecipe')).map(([key,value])=>({label:({composition:'Composition',blendRecipe:'Fabric recipe',finish:'Fabric finish',shrinkage:'Shrinkage',certifications:'Certifications',supplierReference:'Supplier reference'} as Record<string,string>)[key]??key.replace('colour:','Colour reference: ').replace('recipe:','Fabric recipe: '),value})),{label:'Colours',value:state.colors.length?<div className="review-list">{state.colors.map((color,index)=><span className="review-swatch" key={index}><i style={{background:color.hex}}/>{color.hex}{color.pantone?' · '+color.pantone:''}</span>)}</div>:null}]} />},
   {id:'measurements',title:'Fit & Measurements',description:'Current values, changes and manufacturing tolerances',Icon:Ruler,content:reviewMeasurementContent},
   {id:'construction',title:'Construction',description:'Neckline, sleeves, hems and finishing',Icon:Scissors,content:<ReviewFacts rows={reviewConstructionRows}/>},
   {id:'artwork',title:'Artwork & Graphics',description:'Artwork, methods, colours and finishes',Icon:ImageIcon,content:<ArtworkReview elements={artworkForReview} onShow={()=>{setShowReviewDrawer(false);setRedesignSection('Artwork & Graphics')}}/>},
   {id:'labels',title:'Labels & Branding',description:'Label placement, dimensions and artwork',Icon:Tag,content:<><ReviewFacts rows={[{label:'Neck label plan',value:formatPlanSummary('label',state.labelType)}]}/><div className="review-list">{(state.garmentLabels??[]).map(label=><div className="review-item" key={label.id}><h3>{label.brand||LABEL_CATEGORIES[label.category]}</h3><p>{LABEL_METHODS[label.method]} · {label.widthMm} × {label.heightMm} mm</p><p>{LABEL_POSITIONS[label.position]}</p>{labelWarnings(label).map(warning=><p key={warning}>{warning}</p>)}<button onClick={()=>void downloadLabelArtwork(label)}>Download label artwork</button></div>)}</div>{Boolean(state.garmentLabels?.length)&&<button onClick={()=>downloadLabelSpecs(state.garmentLabels!)}>Download label specifications</button>}</>},
   {id:'packaging',title:'Packaging & quantities',description:'Packaging specification and order plan',Icon:Package,content:<><PackagingReview design={state.packagingDesign||state.packagingType||state.packaging.length?packagingDesign:undefined}/><OrderQuantitiesSummary plan={state.orderQuantities}/></>},
   {id:'references',title:'References & notes',description:'Reference file names and design instructions',Icon:FileCheck,content:<><ReviewFacts rows={[{label:'Reference files',value:state.referenceUploadFileNames||'No reference files selected'}]}/>{state.extraDetails.referenceUploadNotes&&<p className="review-note">{state.extraDetails.referenceUploadNotes}</p>}{Object.entries(state.pageReferences??{}).map(([key,entry])=><div className="review-note" key={key}><strong>{entry.title}</strong><p>{entry.files.map(f=>f.name).join(', ')||'No attachments'}</p>{entry.notes&&<p>{entry.notes}</p>}{entry.specification&&<p>{entry.specification}</p>}</div>)}{summaryStepNotes?<p className="review-note">{summaryStepNotes}</p>:<p className="review-empty">No additional design notes.</p>}</>}
  ];

  const isLabelEditor = currentStep === 10 && garmentSvgType === 'tshirt' && !legacyLabelEditing;
  const legacyPreviewScale=currentStep===11||(currentStep===10&&garmentSvgType==='tshirt'&&!legacyLabelEditing)?1:previewZoom/100;
  const previewSurfaceStyle: CSSProperties = {
    backgroundColor:
      redesignEnabled?'#FFFFFF':previewBackground === 'transparent'
        ? 'transparent'
        : previewBackground === 'white'
          ? '#FFFFFF'
          : previewBackground==='beige' ? '#f2e8d8' : '#000000',
    backgroundImage:
      redesignEnabled?'none':previewBackground === 'transparent'
        ? 'linear-gradient(45deg, #2a2a2a 25%, transparent 25%, transparent 75%, #2a2a2a 75%, #2a2a2a), linear-gradient(45deg, #2a2a2a 25%, transparent 25%, transparent 75%, #2a2a2a 75%, #2a2a2a)'
        : 'none',
    backgroundSize: previewBackground === 'transparent' ? '20px 20px' : 'auto',
    backgroundPosition: previewBackground === 'transparent' ? '0 0, 10px 10px' : '0 0',
  };

  const renderEditorMain = (opts?: { leftPanelCollapse?: boolean }) => {
    const showLeftCollapse = Boolean(opts?.leftPanelCollapse);
    /** Laptop / tablet: pinned to the bottom of the sidebar (not inside the scroll stack). Phone: stays below step content inside the scroll area. */
    const editorNavFooter = (
      <div
        className={cn(
          'border-t border-[#171717] bg-[#171717]/50 pt-4',
          isPhone
            ? 'mt-5 mb-[max(0.5rem,env(safe-area-inset-bottom,0px))] rounded-xl px-0.5 pb-1'
            : 'shrink-0 px-3 pb-4 pt-3.5 sm:px-4 md:px-4 lg:px-5',
        )}
      >
        <div className="flex gap-2.5">
          <Button
            variant="outline"
            onClick={handleBack}
            disabled={currentStep === firstBuilderNavStepId}
            className={cn(
              'h-9 flex-1 rounded-xl border-[#262626] bg-white/[0.04] text-[11px] font-semibold !text-white hover:bg-white/10 disabled:opacity-30',
              isPhone && 'min-h-11',
            )}
          >
            <ChevronLeft className="mr-0.5 h-4 w-4" />
            Back
          </Button>
          <Button
            onClick={handleNext}
            className={cn(
              'h-9 flex-1 rounded-xl bg-[#CC2D24] text-[11px] font-semibold hover:bg-[#CC2D24]/90',
              isPhone && 'min-h-11',
            )}
          >
            {currentStep === 13 ? 'Order' : 'Continue'}
            <ChevronRight className="ml-0.5 h-4 w-4" />
          </Button>
        </div>
      </div>
    );

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          ref={editorScrollRef}
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-4 lg:p-5',
            isPhone && 'px-3.5 py-3',
          )}
        >
          {isPhone ? (
            <div className="mb-3 flex min-w-0 items-center justify-between gap-2 border-b border-[#171717] pb-2.5">
              <div className="min-w-0 text-[8px] font-bold uppercase tracking-[0.2em] text-[#CC2D24]">
                Step {phoneProcessStepCount}
              </div>
              <button
                type="button"
                onClick={() => phoneEditorPanelRef.current?.collapse()}
                className="builder-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/55 hover:bg-white/[0.06] hover:text-white"
                aria-label="Close configuration panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}
          {showLeftCollapse && !isPhone ? (
            <div className="mb-3 min-w-0 sm:mb-4">
                <div className="mb-2 flex min-w-0 items-center justify-between gap-3">
                <div className="min-w-0 text-[9px] font-bold uppercase tracking-[2px] text-[#CC2D24] md:text-[10px]">
                  {stepTitleLabel}
                </div>
                <button
                  type="button"
                  onClick={() => leftPanelRef.current?.collapse()}
                  className={cn(
                    'builder-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/55 hover:bg-white/[0.06] hover:text-white md:h-9 md:w-9',
                  )}
                  aria-label="Close panel"
                >
                  <X className="h-4 w-4 md:h-[18px] md:w-[18px]" />
                </button>
              </div>
              <h2 className="break-words font-['Plus_Jakarta_Sans',sans-serif] text-[15px] font-extrabold leading-tight tracking-[-0.5px] text-white sm:text-[16px] md:text-[17px] xl:text-[18px]">
                {stepTitleLabel.toUpperCase()}
              </h2>
            </div>
          ) : !isPhone ? (
            <>
              <div className="mb-1 text-[9px] font-bold uppercase tracking-[2px] text-[#CC2D24] md:text-[10px]">
                {stepTitleLabel}
              </div>
              <h2 className="mb-1.5 font-['Plus_Jakarta_Sans',sans-serif] text-[16px] font-extrabold tracking-[-0.5px] text-white md:mb-2.5 md:text-[17px] xl:text-[18px]">
                {stepTitleLabel.toUpperCase()}
              </h2>
            </>
          ) : (
            <div className="mb-3 min-w-0">
              <h2 className="font-['Plus_Jakarta_Sans',sans-serif] text-[15px] font-extrabold leading-tight tracking-[-0.4px] text-white">
                {stepTitleLabel.toUpperCase()}
              </h2>
            </div>
          )}
          {!(currentStep === 6 && state.garmentType === 'tshirt') && <p
            className={cn(
              'mb-4 text-[11px] leading-relaxed text-white/55 md:mb-5 md:text-[11px]',
              isPhone && 'mb-3',
            )}
          >
            {stepDescriptionLabel}
          </p>}
          {(state.importedGarment || importParam(searchParams)) && <ImportedGarmentEditor
            value={state.importedGarment} step={currentStep} view={garmentView} selectedId={tshirtLayerSelectedId} onSelect={id => handleTshirtLayerSelect(id as GarmentLayerId | null)}
            highlightedMeasurementId={highlightedMeasurementId} onHighlightMeasurement={setHighlightedMeasurementId}
            colors={state.partColors}
            onColor={(id, color, scope) => setState(previous => previous.importedGarment ? { ...previous, partColors: recolorImportedParts(previous.importedGarment, id, color, scope, previous.partColors) } : previous)}
            onResetColors={() => setState(previous => ({ ...previous, partColors: {} }))}
            onReplace={() => setState(previous => ({ ...previous, importedGarment: undefined, partColors: {}, fabricAssignments: undefined, tshirtLayerTransforms: {},
              garmentWash: undefined, garmentDetails: [], garmentLabels: [], prints: [], labels: [], measurements: {},
              customAssets: [], customAssetInstances: {}, tshirtHemStyles: undefined, tshirtStitching: undefined }))}
            onChange={importedGarment => {
              if (!state.importedGarment || !importedGarment.parts.some(part => part.view === garmentView)) {
                setProjectName(importedGarment.processingMode === 'trace-only' ? 'Imported clean mockup' : `Imported ${importedGarment.manifest.garmentType}`); setShowFront(importedGarment.parts.some(part => part.view === 'front'));
              }
              setState(previous => ({ ...previous,
                ...reconcileImportedRegionAssignments(previous.importedGarment, importedGarment, previous.partColors, previous.fabricAssignments),
                garmentType: importedGarment.manifest.garmentType as BuilderState['garmentType'], importedGarment }));
            }}/ >}
          {state.importedGarment?.accepted && currentStep === 6 && <ImportedClosureControls garment={state.importedGarment} view={garmentView} colors={state.partColors} details={state.garmentDetails}
            onChange={importedGarment => setState(previous => ({ ...previous, importedGarment }))}
            onColor={(id, color) => setState(previous => previous.importedGarment ? { ...previous, partColors: recolorImportedParts(previous.importedGarment, id, color, 'part', previous.partColors) } : previous)}
            onConvert={id => {
              setTshirtLayerSelectedId(null); setDetailDraft(null);
              setState(previous => {
                const zip = previous.importedGarment && importedZipClosures(previous.importedGarment, garmentView).find(item => item.id === id);
                return zip ? { ...previous, garmentDetails: convertImportedZip(zip, previous.garmentDetails ?? [], previous.partColors?.[id]) } : previous;
              });
            }}
            onRestore={id => { setDetailDraft(null); setState(previous => ({ ...previous, garmentDetails: previous.garmentDetails?.filter(detail => detail.importedClosureId !== id || (detail.view ?? 'front') !== garmentView) })); }}/ >}
          {fabricParts.some(part => part.id === tshirtLayerSelectedId) && currentStep >= 3 && currentStep <= 6 && <div className="mt-4 border-t border-white/10 pt-4">
            <FabricControls parts={fabricParts} value={state.fabricAssignments} textureIntensity={state.fabricTextureIntensity}
              onTextureIntensityChange={fabricTextureIntensity => setState(prev => ({ ...prev, fabricTextureIntensity }))}
              garmentType={state.garmentType} technicalView={technicalView} onTechnicalViewChange={setTechnicalView} selectedPartId={tshirtLayerSelectedId}
              onSelectPart={id => setTshirtLayerSelectedId(id as GarmentLayerId)}
              onChange={fabricAssignments => setState(prev => ({ ...prev, fabricAssignments }))} />
          </div>}
          {renderStepContent()}
          {currentStep >= 2 && currentStep <= 6 && (() => {
            const part = fabricParts.find(part => part.id === tshirtLayerSelectedId);
            if (!part) return null;
            const group = materialGroupFor(part.id);
            return <div className="mt-4 space-y-2 border-t border-white/10 pt-3" data-part-colour-controls>
              <Label className="text-[11px] text-white/70">{part.label} colour</Label>
              <select aria-label="Colour assignment scope" value={colourScope} onChange={event => setColourScope(event.target.value as typeof colourScope)} className="w-full rounded bg-[#171717] p-2 text-[11px] text-white">
                <option value="part">This part only</option>
                {group && <option value="group">Linked matching parts</option>}
                <option value="category">{fabricCategoryForPart(part)} category default</option>
              </select>
              <StudioColorField value={renderPartColors[part.id] ?? primaryColor} mainColors={STUDIO_MAIN_COLORS} popularColors={STUDIO_POPULAR_COLORS}
                onChange={colour => {
                  if (colourScope === 'category') setState(previous => ({ ...previous, colourDefaults: {
                    unlinkedGroups: previous.colourDefaults?.unlinkedGroups ?? [], ...previous.colourDefaults,
                    categoryDefaults: { ...previous.colourDefaults?.categoryDefaults, [fabricCategoryForPart(part)]: colour },
                  } }));
                  else applyMaterialDrop(part.id, { kind: 'colour', colour }, colourScope === 'group');
                }}
                clearVisible={!!state.partColors?.[part.id]} clearLabel="Inherit default colour"
                onClear={() => setState(previous => ({ ...previous, partColors: setPartColours(previous.partColors, [part.id]) }))} />
              <button type="button" className="text-[10px] text-white/50 underline" onClick={() => setState(previous => ({ ...previous,
                colors: [], partColors: {}, colourDefaults: undefined, neckTrimColor: undefined, sleeveTrimColor: undefined, cuffTrimColor: undefined, pocketTrimColor: undefined }))}>Reset garment colours</button>
            </div>;
          })()}
          {isPhone ? editorNavFooter : null}
        </div>
        {!isPhone ? editorNavFooter : null}
      </div>
    );
  };

  const livePreviewBlock = (
    <div
      className={cn(
        'flex min-h-0 flex-col bg-[#171717]',
        previewSurfaceNeedsVisibleOverflow && 'overflow-visible',
        isPhone ? 'h-full min-h-0 w-full min-w-0 flex-1' : 'h-full min-h-0 min-w-0 flex-1',
      )}
    >
      <div
        ref={previewShellRef}
        className={cn(
          'relative flex min-h-0 flex-1 flex-col',
          isPhone && draggingDetail && 'touch-none',
        )}
        style={previewSurfaceStyle}
      >
        {pendingMaterialDrop && <div role="group" aria-label="Apply dropped material" className="absolute left-1/2 top-14 z-[350] flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-sky-400/40 bg-[#171717] p-3 text-[11px] text-white shadow-xl">
          <span>{fabricParts.find(part => part.id === pendingMaterialDrop.partId)?.label}</span>
          <button type="button" className="rounded bg-sky-600 px-2 py-1" onClick={() => applyMaterialDrop(pendingMaterialDrop.partId, pendingMaterialDrop.material, true)}>
            {pendingMaterialDrop.ids.every(id => /sleeve/i.test(id)) ? 'Both sleeves' : 'All linked parts'}
          </button>
          <button type="button" className="rounded bg-white/10 px-2 py-1" onClick={() => applyMaterialDrop(pendingMaterialDrop.partId, pendingMaterialDrop.material, false)}>{fabricParts.find(part => part.id === pendingMaterialDrop.partId)?.label} only</button>
          <button type="button" onClick={() => setPendingMaterialDrop(null)}>Cancel</button>
        </div>}
        {showGarmentLayerToolbar ? (
          <div
            className={cn(
              'pointer-events-none absolute inset-x-0 z-[39] flex justify-center px-2',
              isPhone ? 'top-1.5' : 'top-2 sm:top-3',
            )}
          >
            <TshirtLayerToolbar
              className="pointer-events-auto"
              garmentType={garmentSvgType ?? undefined}
              selectedLayerId={tshirtLayerSelectedId}
              selectedAssetName={tshirtSelectedAssetName}
              onClearSelection={() => setTshirtLayerSelectedId(null)}
              onResetTransform={() => {
                if (!tshirtLayerSelectedId) return;
                const storageId = garmentTransformStorageId(tshirtLayerSelectedId);
                if (activeCustomAssets(state, garmentSvgType ?? '', activeFit, garmentView).some(item => item.definition.category === 'collar' && item.definition.registration.layerId === storageId && collarEditGeometry(item.definition.svg))) {
                  setState(prev => ({ ...prev, ...setCustomCollarEdits(prev, garmentSvgType ?? '', activeFit, garmentView, storageId) }));
                  return;
                }
                if (activeCustomAssets(state, garmentSvgType ?? '', activeFit, garmentView).some(item => item.definition.registration.layerId === storageId)) {
                  changeCustomAssetTransform(storageId);
                  return;
                }
                setState((prev) => {
                  const customAssetInstances = updateCustomAssetTransform(prev, garmentSvgType ?? '', activeFit, garmentView, storageId);
                  if (customAssetInstances) return { ...prev, customAssetInstances };
                  if (!prev.tshirtLayerTransforms?.[storageId]) return prev;
                  const nextTransforms = { ...prev.tshirtLayerTransforms };
                  delete nextTransforms[storageId];
                  return {
                    ...prev,
                    tshirtLayerTransforms:
                      Object.keys(nextTransforms).length > 0 ? nextTransforms : undefined,
                  };
                });
              }}
            />
          </div>
        ) : null}
        {!isLabelEditor && currentStep !== 11 && <div
          className={cn(
            'pointer-events-none absolute z-[38] flex flex-col gap-1',
            isPhone ? 'right-3 top-1.5' : 'right-2 top-2 sm:right-3 sm:top-3',
          )}
        >
          <div data-builder-view-switch
            className={cn(
              'pointer-events-auto flex flex-col gap-1 rounded-xl border border-[#171717] bg-black/45 shadow-[0_6px_20px_rgba(0,0,0,0.35)] backdrop-blur-md',
              isPhone ? 'p-1.5' : 'p-1',
            )}
          >
            <button
              type="button"
              aria-pressed={showFront}
              onClick={() => { setShowFront(true); setTshirtLayerSelectedId(null); setHighlightedMeasurementId(null); }}
              disabled={Boolean(state.importedGarment && !state.importedGarment.parts.some(part => part.view === 'front'))}
              title={state.importedGarment && !state.importedGarment.parts.some(part => part.view === 'front') ? 'Upload front reference' : 'Front'}
              className={cn(
                'builder-focus flex flex-col items-center justify-center rounded-lg font-bold uppercase leading-tight tracking-wide transition-colors',
                isPhone
                  ? 'min-h-[2.35rem] min-w-[3.1rem] px-2 py-1 text-[9px]'
                  : 'min-h-[1.75rem] min-w-[2.6rem] px-1.5 py-0.5 text-[7px] sm:min-h-[2rem] sm:min-w-[2.85rem] sm:px-2 sm:py-1 sm:text-[8px]',
                showFront
                  ? 'bg-[#CC2D24] text-white'
                  : 'text-white/60 hover:bg-white/10 hover:text-white',
              )}
            >
              Front
            </button>
            <button
              type="button"
              aria-pressed={!showFront}
              onClick={() => { setShowFront(false); setTshirtLayerSelectedId(null); setHighlightedMeasurementId(null); }}
              disabled={Boolean(state.importedGarment && !state.importedGarment.parts.some(part => part.view === 'back'))}
              title={state.importedGarment && !state.importedGarment.parts.some(part => part.view === 'back') ? 'Upload back reference' : 'Back'}
              className={cn(
                'builder-focus flex flex-col items-center justify-center rounded-lg font-bold uppercase leading-tight tracking-wide transition-colors',
                isPhone
                  ? 'min-h-[2.35rem] min-w-[3.1rem] px-2 py-1 text-[9px]'
                  : 'min-h-[1.75rem] min-w-[2.6rem] px-1.5 py-0.5 text-[7px] sm:min-h-[2rem] sm:min-w-[2.85rem] sm:px-2 sm:py-1 sm:text-[8px]',
                !showFront
                  ? 'bg-[#CC2D24] text-white'
                  : 'text-white/60 hover:bg-white/10 hover:text-white',
              )}
            >
              Back
            </button>
            {state.importedGarment && !state.importedGarment.parts.some(part => part.view === 'back') && <span className="max-w-24 px-1 text-center text-[9px] text-amber-200">Upload back reference</span>}
            {!showFront && state.importedGarment?.manifest.backView?.inference && <span role="status" title={state.importedGarment.manifest.backView.inference.notice} className="max-w-28 px-1 text-center text-[9px] text-amber-200">Estimated back · not observed</span>}
          </div>
        </div>}

        <div
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
            previewSurfaceNeedsVisibleOverflow && 'overflow-visible',
          )}
        >
          <div
            className={cn(
              'relative flex h-full min-h-0 w-full flex-1 items-center justify-center',
              !isLabelEditor && currentStep !== 11 && 'px-2 py-6 sm:px-4 sm:py-8',
              !isLabelEditor && currentStep !== 11 && isPhone && 'px-1.5 py-5',
              !isLabelEditor && currentStep !== 11 && (isPanningCanvas ? 'cursor-grabbing' : 'cursor-grab'),
            )}
            onPointerDown={(e) => {
              const t = e.target as HTMLElement;
              if (t.closest('[data-inline-toolbar]')) return;
              if (currentStep === 6) {
                if (t.closest('[data-detail-id], [data-opening-id]')) return;
                selectGarmentDetail(null);
                setDetailDraft(null);
                setOpeningStage('final');
              }
              if (
                t.closest('[data-tshirt-hit-target]') ||
                t.closest('[data-tshirt-selection]')
              ) {
                return;
              }
              if (currentStep === 9) {
                if (
                  t.closest('[data-print-id]') ||
                  t.closest('[data-surface-id]') ||
                  t.closest('[data-handles]')
                ) {
                  return;
                }
                setState((prev) => ({ ...prev, printsLayerSelectedId: null }));
              } else if (currentStep === 10) {
                if (
                  t.closest('[data-surface-id]') ||
                  t.closest('[data-handles]') ||
                  t.closest('[data-label-packaging-surface]')
                ) {
                  return;
                }
                setState((prev) => ({ ...prev, labelLayerSelectedId: null }));
              } else if (currentStep === 11) {
                if (
                  t.closest('[data-surface-id]') ||
                  t.closest('[data-handles]') ||
                  t.closest('[data-label-packaging-surface]')
                ) {
                  return;
                }
                setState((prev) => ({ ...prev, packagingLayerSelectedId: null }));
              } else if (isGarmentSvgFlow && isGarmentPreviewStep) {
                setTshirtLayerSelectedId(null);
              }
              beginCanvasPanFromPointer(e);
            }}
          >
          <div
            ref={previewStageRef}
            className="relative flex h-full w-full min-h-0 items-center justify-center"
            style={{
              width: `${legacyPreviewScale*100}%`,
              height: `${legacyPreviewScale*100}%`,
              flexShrink:0,
              zoom:legacyPreviewScale,
              transform: legacyPreviewScale===1&&previewPan.x===0&&previewPan.y===0?'none':`translate(${Math.round(previewPan.x/legacyPreviewScale)}px, ${Math.round(previewPan.y/legacyPreviewScale)}px)`,
              transformOrigin: 'center center',
              transition:
                'none',
            }}
          >
        <div className="relative flex h-full min-h-0 w-full max-w-full min-w-0 flex-col items-center justify-center">
        {currentStep !== 1 &&
        currentStep !== 9 &&
        currentStep !== 10 &&
        currentStep !== 11 &&
        currentStep !== 12 ? (
          <div
            ref={detailPositionRootRef}
            className="pointer-events-none absolute inset-0 z-[30] overflow-visible"
          >
            {showExtraDetails && visibleDetailKey && visibleDetailText.trim()
              ? renderAnnotation(visibleDetailKey, visibleDetailText)
              : null}
          </div>
        ) : null}
        <div
          className={cn(
            'relative z-20 flex h-full min-h-0 w-full max-w-full min-w-0 flex-1 flex-col items-center justify-center',
            !isLabelEditor && currentStep !== 11 && 'sm:py-1',
            isPhone || isLabelEditor || currentStep === 11 ? 'py-0' : 'py-0.5',
            previewSurfaceNeedsVisibleOverflow ? 'overflow-visible' : 'overflow-hidden',
          )}
        >
          {importParam(searchParams) && !state.importedGarment ? <div aria-label="Awaiting garment source" /> : currentStep === 1 && !state.importedGarment ? (
            <div
              className={cn(
                'flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden px-1',
                isPhone && 'px-0',
              )}
            >
              <MeasurementPreview showGuides={redesignSection==='Fit & Measurements'&&showMeasurementGuides}
                garmentType={garmentSvgType ?? state.garmentType}
                color={primaryColor}
                selection={garmentSelection}
                fit={activeFit}
                partColors={renderPartColors}
                tshirtHemStyles={state.tshirtHemStyles}
                neckFinish={state.neckFinish}
                tshirtStitching={state.tshirtStitching}
                stitchingColor={state.stitchingColor}
                garmentDetails={state.garmentDetails}
                detailView={showFront ? 'front' : 'back'}
                highlightedMeasurementId={highlightedMeasurementId}
                prints={state.prints}
                measurementUnit={state.measurementUnit}
                selectedAssetId={selectedMeasurementAssetId}
                onAssetSelect={setSelectedMeasurementAssetId}
                onAssetMeasurementsChange={setAssetMeasurementSnapshot}
                sharedGarmentProps={{ fabricAssignments:state.fabricAssignments,fabricTextureIntensity:state.fabricTextureIntensity,technicalView, ...(redesignSection==='Materials & Colour'?{showSelectionHint:false,materialHighlightIds:tshirtLayerSelectedId&&materialGroupFor(tshirtLayerSelectedId)?.group&&!state.fabricAssignments?.unlinkedGroups?.includes(materialGroupFor(tshirtLayerSelectedId)!.group!)?materialGroupFor(tshirtLayerSelectedId)!.partIds:[],selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>{if(id&&!fabricParts.some(p=>p.id===id))return;if(id)pickMaterialPart();setTshirtLayerSelectedId(id as GarmentLayerId|null)},onMaterialDrop:(id:string,material:MaterialDrop)=>{const group=materialGroupFor(id);const unlinked=material.kind==='fabric'?state.fabricAssignments?.unlinkedGroups:state.colourDefaults?.unlinkedGroups;applyMaterialDrop(id,material,Boolean(group?.group&&!unlinked?.includes(group.group)));setTshirtLayerSelectedId(id as GarmentLayerId)}}:{}), customAssetState: state, garmentWash: state.garmentWash??garmentWash, showWash, layerTransforms: state.tshirtLayerTransforms,
                  garmentLabels: state.garmentLabels, labelReferenceWidthMm: Number(state.measurements.chestWidth?.m) * 10 || undefined,
                  customCollar: state.customCollar, customCollars: state.customCollars,
                  neckTrimColor: state.neckTrimColor, sleeveTrimColor: state.sleeveTrimColor,
                  cuffTrimColor: state.cuffTrimColor, pocketTrimColor: state.pocketTrimColor }}
              />
            </div>
          ) : currentStep === 9 ? (
            <div
              className={cn(
                'relative flex h-full min-h-0 w-full min-w-0 flex-1 items-center justify-center overflow-visible px-1',
                isPhone && 'px-0',
              )}
            >
              <PrintsDesignPreview
                className="h-full max-h-full w-full max-w-full"
                key={garmentView}
                elements={visiblePrints}
                onChange={(prints) => setState((prev) => ({ ...prev, prints: replaceViewDecorations(prev.prints, garmentView, prints) }))}
                selectedLayerId={state.printsLayerSelectedId}
                onSelectedLayerIdChange={(id) =>
                  setState((prev) => ({ ...prev, printsLayerSelectedId: id }))
                }
                liveCanvasScale={previewZoom / 100}
                phoneConfigSheetCollapsed={isPhone && phoneEditorCollapsed}
                editable
                garmentBackdrop={
                  isGarmentSvgFlow && garmentSvgType ? (
                    <TshirtSvgPreview
                      constructionPanels={state.garmentPanels}
                      fabricAssignments={state.fabricAssignments}
                      fabricTextureIntensity={state.fabricTextureIntensity}
                      garmentWash={state.garmentWash}
                      garmentLabels={state.garmentLabels}
                      labelReferenceWidthMm={Number(state.measurements.chestWidth?.m) * 10 || undefined}
                      showWash={showWash}
                      garmentType={garmentSvgType}
                      color={primaryColor}
                      selection={garmentSelection}
                      fit={activeFit}
                      neckTrimColor={state.neckTrimColor}
                      sleeveTrimColor={state.sleeveTrimColor}
                      cuffTrimColor={state.cuffTrimColor}
                      pocketTrimColor={state.pocketTrimColor}
                      stitchingColor={state.stitchingColor}
                      partColors={renderPartColors}
                      tshirtHemStyles={state.tshirtHemStyles}
                      neckFinish={state.neckFinish}
                      tshirtStitching={state.tshirtStitching}
                      garmentDetails={state.garmentDetails}
                      detailView={showFront ? 'front' : 'back'}
                      customCollar={state.customCollar}
                      customAssetState={state}
                      customCollars={state.customCollars}
                      layerTransforms={state.tshirtLayerTransforms}
                      className="h-full w-full min-h-0"
                    />
                  ) : (
                    <BuilderGarmentPreview
                      partColors={renderPartColors} technicalView={technicalView} selectedPartId={tshirtLayerSelectedId}
                  onSelectPart={id => handleTshirtLayerSelect(id as GarmentLayerId)} onMaterialDrop={receiveMaterialDrop}
                  fabricAssignments={state.fabricAssignments}
                  fabricTextureIntensity={state.fabricTextureIntensity}
                      garmentType={state.garmentType}
                      color={primaryColor}
                      neckType={state.neckType}
                      sleeveType={state.sleeveType}
                      sleeveLength={state.sleeveLength}
                      hemType={state.hemType}
                      cuffType={state.cuffType}
                      pocketType={state.pocketType}
                      zipType={state.zipType}
                      fadingType={state.fadingType}
                      stitchingType={state.stitchingType}
                      stitchingColor={state.stitchingColor}
                      neckTrimColor={state.neckTrimColor}
                      sleeveTrimColor={state.sleeveTrimColor}
                      pocketTrimColor={state.pocketTrimColor}
                      className="h-full w-full"
                    />
                  )
                }
              />
            </div>
          ) : currentStep === 10 && (state.importedGarment || garmentSvgType === 'tshirt') && !legacyLabelEditing ? (
            <GarmentLabelsPreview labels={state.garmentLabels ?? []} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId}
              tagView={garmentLabelTagView} onTagViewChange={setGarmentLabelTagView}
              animateEntry={currentStepRef.current === 9}
              onChange={garmentLabels => setState(prev => ({ ...prev, garmentLabels }))}
              garmentProps={{ savedPanelling:{seams:panellingSeams,mirror:panellingMirror,boundaries:panellingBoundaries},semanticPanels:panellingPanels,garmentType: garmentSvgType, color: primaryColor, selection: garmentSelection, fit: activeFit, fabricAssignments: state.fabricAssignments, fabricTextureIntensity: state.fabricTextureIntensity,
                garmentWash: state.garmentWash, showWash, detailView: showFront ? 'front' : 'back',
                neckTrimColor: state.neckTrimColor, sleeveTrimColor: state.sleeveTrimColor, cuffTrimColor: state.cuffTrimColor,
                pocketTrimColor: state.pocketTrimColor, stitchingColor: state.stitchingColor, partColors: state.partColors,
                tshirtHemStyles: state.tshirtHemStyles, neckFinish: state.neckFinish, tshirtStitching: state.tshirtStitching, garmentDetails: state.garmentDetails,
                customAssetState: state, customCollar: state.customCollar, customCollars: state.customCollars, layerTransforms: state.tshirtLayerTransforms,
                labelReferenceWidthMm: Number(state.measurements.chestWidth?.m) * 10 || undefined, className: 'h-full w-full min-h-0' }} />
          ) : currentStep === 10 ? (
            <div
              className={cn(
                'flex max-h-full w-full min-w-0 max-w-full flex-1 cursor-default items-center justify-center overflow-visible px-1',
                isPhone && phoneFrameClass,
              )}
            >
              <LabelPreview
                color={state.labelColor ?? '#FFFFFF'}
                elements={state.labels}
                onElementsChange={(labels) => setState((prev) => ({ ...prev, labels }))}
                selectedId={state.labelLayerSelectedId}
                onSelectedIdChange={(id) =>
                  setState((prev) => ({ ...prev, labelLayerSelectedId: id }))
                }
                liveCanvasScale={previewZoom / 100}
                phoneConfigSheetCollapsed={isPhone && phoneEditorCollapsed}
              />
            </div>
          ) : currentStep === 11 ? (
            <div
              className={cn(
                'flex h-full min-h-0 w-full min-w-0 max-w-full flex-1 cursor-default items-center justify-center',
              )}
            >
              <PackagingDesignerPreview garmentPreview={garmentSvgType||state.importedGarment?(reverse)=><TshirtSvgPreview garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={reverse?'back':'front'} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} neckTrimColor={state.neckTrimColor} sleeveTrimColor={state.sleeveTrimColor} cuffTrimColor={state.cuffTrimColor} pocketTrimColor={state.pocketTrimColor} stitchingColor={state.stitchingColor} partColors={state.partColors} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} garmentDetails={state.garmentDetails} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} garmentLabels={state.garmentLabels} className="h-full w-full min-h-0"/>:undefined} design={packagingDesign} garmentColor={primaryColor} garmentType={garmentSvgType ?? 'garment'}
                onChange={design => changePackaging({ ...packagingValue, designs: { ...packagingValue.designs, [packagingValue.active]: design } })}
                selectedId={state.packagingLayerSelectedId} onSelect={id => setState(prev => ({ ...prev, packagingLayerSelectedId: id }))}
                limited={packagingBoundary} onBoundary={setPackagingBoundary} />
            </div>
          ) : (
            <div
              className={cn(
                'relative flex h-full min-h-0 w-full flex-1 items-center justify-center px-1',
                draggingDetail || isGarmentSvgFlow ? 'overflow-visible' : 'overflow-hidden',
                isPhone && 'px-0',
              )}
            >
              <div className="pointer-events-none absolute inset-0 bg-gradient-radial from-white/5 to-transparent blur-3xl" />
              {isGarmentSvgFlow && garmentSvgType ? (
                <TshirtSvgPreview
                  constructionPanels={state.garmentPanels}
                  semanticPanels={panellingPanels}
                  renderPanellingOverlay={currentStep === 14 && garmentSvgType === 'tshirt' && !state.importedGarment ? geometryMarkup => (
                    <Suspense fallback={null}>
                      <LazyPanellingCanvas key={garmentView+':'+panellingFit} className="builder-panelling-canvas absolute inset-0 h-full w-full z-[180]"
                        ref={panellingCanvasRef} surfaceAware overlayOnly garmentMarkup={geometryMarkup} seamColour={constructionColor(renderPartColors.base ?? primaryColor)}
                        parentSurfaceId="base" parentLabel="Garment" parentFill={renderPartColors.base ?? primaryColor}
                        boundaries={panellingBoundaries} symmetryAxis={1024} seams={panellingSeams} panels={panellingPanels}
                        mirror={mirrorNewSeam} legacyMirror={panellingMirror} tool={panellingTool === 'pen' ? 'pen' : 'select'} selectedPanelId={selectedPanelId}
                        onSeamsChange={updatePanellingSeams} onPanelSelect={setSelectedPanelId} onBoundariesChange={updatePanellingBoundaries}
                        onDrawingStateChange={active => setPanellingDraftPointCount(active ? 1 : 0)} onSelectionChange={() => {}} />
                    </Suspense>
                  ) : undefined}
                  panellingEditor={currentStep === 14 ? undefined : panellingEditor}
                  fabricAssignments={state.fabricAssignments}
                  fabricTextureIntensity={state.fabricTextureIntensity}
                  garmentWash={garmentWash}
                  renderMeasurementsDeps={[currentStep === 1, state.importedGarment, garmentView, highlightedMeasurementId]}
                  renderMeasurements={currentStep === 1 && state.importedGarment ? () => <ImportedMeasurementOverlay value={state.importedGarment!} view={garmentView} highlightedId={highlightedMeasurementId} onHighlight={id=>setHighlightedMeasurementId(id)} onChange={importedGarment=>setState(prev=>({...prev,importedGarment}))}/> : undefined}
                  garmentLabels={state.garmentLabels}
                  labelReferenceWidthMm={Number(state.measurements.chestWidth?.m) * 10 || undefined}
                  showWash={showWash}
                  washTool={currentStep === 7 ? washTool : undefined}
                  stitchEditor={currentStep === 8 && garmentSvgType === 'tshirt' ? stitchEditor : undefined}
                  hemEditor={currentStep === 5 ? hemEditor : undefined}
                  onWashToolChange={setWashTool}
                  onWashChange={changeWash}
                  garmentType={garmentSvgType}
                  color={primaryColor}
                  selection={garmentSelection}
                  fit={activeFit}
                  neckTrimColor={state.neckTrimColor}
                  sleeveTrimColor={state.sleeveTrimColor}
                  cuffTrimColor={state.cuffTrimColor}
                  pocketTrimColor={state.pocketTrimColor}
                  stitchingColor={state.stitchingColor}
                  partColors={renderPartColors}
                  tshirtHemStyles={state.tshirtHemStyles}
                  neckFinish={state.neckFinish}
                  tshirtStitching={state.tshirtStitching}
                  garmentDetails={state.garmentDetails}
                  detailView={showFront ? 'front' : 'back'}
                  selectedDetailId={currentStep === 6 ? selectedGarmentDetailId : null}
                  onDetailBoundsChange={setGarmentDetailBounds}
                  onBuiltinDetailsChange={updateBuiltinDetails}
                  detailEditor={currentStep === 6 ? detailEditor : undefined}
                  onDetailSelect={selectGarmentDetail}
                  onDetailsChange={currentStep === 6 ? garmentDetails => setState(prev => ({ ...prev, garmentDetails })) : undefined}
                  customCollar={state.customCollar}
                  customAssetState={state}
                  customCollars={state.customCollars}
                  layerTransforms={state.tshirtLayerTransforms}
                  onCustomAssetTransformChange={changeCustomAssetTransform}
                  onCustomCollarEditsChange={(id, edits) => setState(prev => ({ ...prev, ...setCustomCollarEdits(prev, garmentSvgType, activeFit, garmentView, id, edits) }))}
                  onCustomAssetCanvasSizeChange={setCustomAssetCanvasSize}
                  onRegistrationLayersChange={registerGarmentLayers}
                  onLayerTransformChange={(id, transform) => setState(prev => {
                    const customAssetInstances = updateCustomAssetTransform(prev, garmentSvgType, activeFit, garmentView, id, transform);
                    return customAssetInstances ? { ...prev, customAssetInstances }
                      : { ...prev, tshirtLayerTransforms: { ...prev.tshirtLayerTransforms, [id]: transform } };
                  })}
                  selectedLayerId={tshirtLayerSelectedId}
                  selectionContext={`${currentStep}:${technicalView}:${activeFit}:${garmentView}`}
                  onSelectedLayerChange={handleTshirtLayerSelect}
                  technicalView={technicalView}
                  onMaterialDrop={receiveMaterialDrop}
                  liveCanvasScale={previewZoom / 100}
                  className="h-full w-full min-h-0"
                />
              ) : (
                <BuilderGarmentPreview
                  partColors={renderPartColors} technicalView={technicalView} selectedPartId={tshirtLayerSelectedId}
                  onSelectPart={id => handleTshirtLayerSelect(id as GarmentLayerId)} onMaterialDrop={receiveMaterialDrop}
                  fabricAssignments={state.fabricAssignments}
                  fabricTextureIntensity={state.fabricTextureIntensity}
                  garmentType={state.garmentType}
                  color={primaryColor}
                  neckType={state.neckType}
                  sleeveType={state.sleeveType}
                  sleeveLength={state.sleeveLength}
                  hemType={state.hemType}
                  cuffType={state.cuffType}
                  pocketType={state.pocketType}
                  zipType={state.zipType}
                  fadingType={state.fadingType}
                  stitchingType={state.stitchingType}
                  stitchingColor={state.stitchingColor}
                  neckTrimColor={state.neckTrimColor}
                  sleeveTrimColor={state.sleeveTrimColor}
                  pocketTrimColor={state.pocketTrimColor}
                  className={cn(
                    'mx-auto h-auto w-full max-w-full',
                    isPhone
                      ? phoneEditorCollapsed
                        ? 'max-h-[min(50dvh,420px)] max-w-[min(100%,92vw,360px)]'
                        : 'max-h-[min(42dvh,340px)] max-w-[min(100%,88vw,300px)]'
                      : PREVIEW_STAGE_CLASS,
                  )}
                />
              )}
            </div>
          )}
        </div>
          </div>
          </div>
          </div>
        </div>

        {!isPhone && !isLabelEditor && currentStep !== 11 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[36] flex flex-wrap items-end justify-between gap-1.5 px-1.5 pb-1.5 sm:gap-2 sm:px-3 sm:pb-3">
            <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-[#171717] bg-black/55 px-1.5 py-1 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:gap-2 sm:px-2.5 sm:py-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Zoom out"
                className="h-7 w-7 shrink-0 p-0 !text-white/80 hover:bg-white/10 hover:!text-white sm:h-8 sm:w-8"
                onClick={() => setPreviewZoom((z) => Math.max(PREVIEW_ZOOM_MIN, z - 10))}
              >
                <Minus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              </Button>
              <input
                aria-label="Canvas zoom"
                className="h-1 w-[3rem] cursor-pointer accent-[#CC2D24] sm:w-[5.5rem]"
                type="range"
                min={PREVIEW_ZOOM_MIN}
                max={previewZoomMax}
                step={1}
                value={Math.min(previewZoom, previewZoomMax)}
                onChange={(e) => setPreviewZoom(Number(e.target.value))}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Zoom in"
                className="h-7 w-7 shrink-0 p-0 !text-white/80 hover:bg-white/10 hover:!text-white sm:h-8 sm:w-8"
                onClick={() => setPreviewZoom((z) => Math.min(previewZoomMax, z + 10))}
              >
                <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              </Button>
              <span
                className="min-w-0 min-w-[2.5rem] cursor-pointer text-center text-[10px] font-semibold tabular-nums text-white/75 sm:min-w-[2.75rem] sm:text-[11px]"
                title="Reset zoom & position"
                onClick={() => {
                  setPreviewZoom(PREVIEW_ZOOM_DEFAULT);
                  setPreviewPan({ x: 0, y: 0 });
                }}
              >
                {Math.min(previewZoom, previewZoomMax)}%
              </span>
              <span className="hidden max-w-[7rem] border-l border-[#171717] pl-2 text-[8px] leading-tight text-white/35 lg:inline">
                Drag empty · Ctrl+scroll
              </span>
            </div>
            <div data-builder-completion className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-[#171717] bg-black/55 px-2 py-1 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:gap-2.5 sm:px-3 sm:py-2">
              <CircularProgress value={progress} compact />
              <div>
                <div className="text-[11px] font-bold tabular-nums text-white sm:text-xs">
                  {Math.round(progress)}%
                </div>
                <div className="hidden text-[7px] font-semibold uppercase tracking-wider text-white/35 sm:block sm:text-[8px]">
                  Complete
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {draggingDetail && currentStep < 9 ? (
          <div
            className={cn(
              'pointer-events-none absolute inset-x-0 z-[55] flex justify-center px-2',
              isPhone ? 'bottom-8' : 'bottom-16 sm:bottom-20',
            )}
          >
            <div
              ref={deleteZoneRef}
              className={cn(
                'builder-delete-zone pointer-events-auto flex min-w-[160px] items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-2 shadow-[0_16px_40px_rgba(0,0,0,0.28)] transition-all duration-200 max-md:min-w-[128px] max-md:gap-1.5 max-md:rounded-xl max-md:px-2.5 max-md:py-1.5 max-md:shadow-[0_8px_24px_rgba(0,0,0,0.25)] motion-reduce:transition-none motion-reduce:transform-none',
                isOverDeleteZone
                  ? 'scale-105 border-[#FF3B30] bg-[#FF3B30]/15 text-white max-md:scale-100'
                  : 'border-white/20 bg-black/50 text-white/70',
              )}
            >
              <Trash2
                className={cn(
                  'h-4 w-4 max-md:h-3 max-md:w-3',
                  isOverDeleteZone && 'animate-pulse',
                )}
              />
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] max-md:text-[8px] max-md:tracking-[0.14em]">
                {isOverDeleteZone ? 'Release to delete' : 'Drag here'}
              </span>
            </div>
          </div>
        ) : null}

        {isPhone && phoneEditorCollapsed ? (
          <div className="pointer-events-auto absolute inset-x-0 bottom-12 z-[37] flex justify-center px-4">
            <Button
              type="button"
              onClick={() => phoneEditorPanelRef.current?.expand()}
              className="h-9 min-h-9 rounded-full border border-[#262626] bg-[#171717]/95 px-5 text-[11px] font-semibold text-white shadow-[0_8px_28px_rgba(0,0,0,0.4)] backdrop-blur-md"
            >
              Edit step
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );

  const builderDialogs=<>
    {coverJob ? <Suspense fallback={null}><LazyBuilderCover job={coverJob} editing={state} /></Suspense> : null}
      {showDownloadModal && (state.designMode?<DesignTechPackExportDialog state={state} name={projectName} onClose={()=>setShowDownloadModal(false)}/>:redesignEnabled?<TechPackExportDialog
          source={{state,projectName,garmentLabel:baselineTank?'Tank top':baselineSweatpants?'Trousers':({tshirt:'T-shirt',hoodie:'Hoodie',trousers:'Trousers',sweatshirt:'Sweatshirt'} as Record<string,string>)[state.garmentType]??state.garmentType,
            fitLabel:String(baselineHoodie?garmentSelection.hoodieFit??'boxy':activeFit||state.fit||'regular'),
            parts:fabricParts.map(part=>({id:part.id,label:part.label,role:part.role,interior:part.interior,fabric:resolvePartFabric(state.fabricAssignments,part,fabricParts),colour:renderPartColors[part.id]})),
            constructionRows:reviewConstructionRows,measurementPresets:measurementPresetsFor(state),artwork:artworkForReview,
            packaging:state.packagingDesign||state.packagingType||state.packaging.length?packagingDesign:undefined,trousers:baselineSweatpants,hems:hemRegions,selection:garmentSelection}}
          stored={state.techPackSettings}
          onSave={techPackSettings=>setState(prev=>({...prev,techPackSettings}))}
          onClose={()=>setShowDownloadModal(false)}
          onArtworkFiles={async()=>{const {downloadProductionArtwork}=await import('../lib/downloadProductionArtwork');await downloadProductionArtwork(artworkForReview,projectName,artworkTools.unitsPerCm);}}
          onGoTo={section=>{setShowReviewDrawer(false);setRedesignSection(section==='Quantities'?'Order & quantities':section)}}
          realViewPhotos={loadRealViewPhotos}
          latestRealViewPhotos={latestRealViewPhotos}
          measurementGuide={captureMeasurementGuide}
        />:<DownloadTechPackModal
          appearance={redesignEnabled?'light':undefined}
          onClose={() => setShowDownloadModal(false)}
          onArtworkExport={async()=>{const {downloadProductionArtwork}=await import('../lib/downloadProductionArtwork');await downloadProductionArtwork(artworkForReview,projectName,artworkTools.unitsPerCm);}}
          availableColors={state.colors}
          measurementUnit={state.measurementUnit}
        />
      )}

      {showReviewDrawer ? (redesignEnabled?<BuilderReview name={projectName} fit={activeFit||state.fit||'Regular'} progress={progress} preview={<ProjectGarmentPreview garmentType={state.garmentType} state={state} view={showFront?'front':'back'} fill={false} className="h-full w-full"/>} groups={reviewGroups} onClose={()=>setShowReviewDrawer(false)} onExport={()=>{setShowReviewDrawer(false);setShowDownloadModal(true)}}/>:
        <div className={cn('fixed inset-0 flex justify-end', isPhone ? 'z-[300]' : 'z-[70]')}>
          <button
            type="button"
            aria-label="Close review"
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setShowReviewDrawer(false)}
          />
          <aside
            role="dialog"
            aria-label="Tech pack review"
            className="relative z-10 flex h-full w-full max-w-[min(420px,94vw)] flex-col border-l border-[#171717] bg-[#171717] shadow-[0_-8px_60px_rgba(0,0,0,0.55)] animate-in slide-in-from-right duration-200"
          >
            {isPhone ? (
              <div className="flex shrink-0 border-b border-[#171717] bg-black/40 px-2 py-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl px-3 !text-white hover:bg-white/10"
                  onClick={() => setShowReviewDrawer(false)}
                >
                  <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
                  <span className="text-[13px] font-semibold">Back</span>
                </Button>
              </div>
            ) : null}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] px-4 pb-3.5 pt-3.5 sm:px-5 sm:pt-4 sm:pb-4">
              <div className="min-w-0">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-white/40">
                  Specification
                </div>
                <h3 className="text-balance text-[16px] font-bold leading-snug text-white">
                  Review tech pack
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReviewDrawer(false)}
                aria-label="Close"
                className="builder-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white md:h-9 md:w-9"
              >
                <X className="h-4 w-4 md:h-[18px] md:w-[18px]" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              {renderSummaryBody()}
            </div>
          </aside>
        </div>
      ) : null}

      {showVersionHistory ? (redesignEnabled ? <BuilderVersionHistory versions={versions} onClose={()=>setShowVersionHistory(false)} onSave={saveManualVersion} onRestore={restoreVersion} onRemove={removeVersion} formatDate={formatVersionDate} renderThumbnail={version=><VersionThumbnail state={version?.state??state} currentStep={version?.currentStep??currentStep} showFront={version?.showFront??showFront} light/>}/> : (
        <div
          className={cn(
            'fixed inset-0 flex justify-end',
            isPhone ? 'z-[320]' : 'z-[70]',
          )}
        >
          <button
            type="button"
            aria-label="Close version history"
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setShowVersionHistory(false)}
          />
          <aside
            role="dialog"
            aria-label="Version history"
            className="relative z-10 flex h-full w-full max-w-[min(440px,96vw)] flex-col border-l border-[#171717] bg-[#171717] shadow-[0_-8px_60px_rgba(0,0,0,0.55)] animate-in slide-in-from-right duration-200"
          >
            {isPhone ? (
              <div className="flex shrink-0 border-b border-[#171717] bg-black/40 px-2 py-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 min-h-11 shrink-0 gap-1.5 rounded-xl px-3 !text-white hover:bg-white/10"
                  onClick={() => setShowVersionHistory(false)}
                >
                  <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
                  <span className="text-[13px] font-semibold">Back</span>
                </Button>
              </div>
            ) : null}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] px-4 pb-3.5 pt-3.5 sm:px-5 sm:pt-4 sm:pb-4">
              <div className="min-w-0">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-white/40">
                  Timeline
                </div>
                <h3 className="text-balance text-[17px] font-bold leading-snug text-white">
                  Version history
                </h3>
                <div className="mt-0.5 text-[11px] text-white/50">
                  {versions.length === 0
                    ? 'No versions yet — save one to start the timeline.'
                    : `${versions.length + 1} version${versions.length + 1 === 1 ? '' : 's'}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVersionHistory(false)}
                aria-label="Close"
                className="builder-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/[0.06] hover:text-white md:h-9 md:w-9"
              >
                <X className="h-4 w-4 md:h-[18px] md:w-[18px]" />
              </button>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.05] bg-black/30 px-4 py-2.5 sm:px-5">
              <div className="text-[10px] leading-snug text-white/45">
                Auto-saves every few minutes
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 min-h-10 shrink-0 border-[#262626] bg-white/[0.04] px-3.5 text-[11px] font-semibold uppercase tracking-wider !text-white hover:!bg-white/[0.1] sm:h-9 sm:min-h-9 sm:px-3 sm:text-[10px]"
                onClick={saveManualVersion}
              >
                <Save className="mr-2 h-4 w-4 sm:mr-1.5 sm:h-3 sm:w-3" />
                Save version
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
              <ol className="flex flex-col gap-2.5">
                {/* Current (live) version — always pinned at top */}
                <li className="relative overflow-hidden rounded-xl border border-[#FF3B30]/55 bg-[#FF3B30]/[0.06] p-2.5 ring-1 ring-[#FF3B30]/25">
                  <div className="flex items-stretch gap-3">
                    <div className="h-[88px] w-[88px] shrink-0 overflow-hidden rounded-lg border border-[#262626] bg-[#171717]">
                      <VersionThumbnail
                        state={state}
                        currentStep={currentStep}
                        showFront={showFront}
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[#FF3B30]/25 px-2 py-[2px] text-[9px] font-bold uppercase tracking-wider text-[#FF8C85]">
                          Current
                        </span>
                      </div>
                      <div className="mt-1 text-[12px] font-semibold text-white">
                        {formatVersionDate(Date.now())}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-white/55">
                        Live — all unsaved changes
                      </div>
                    </div>
                  </div>
                </li>

                {versions.length === 0 ? (
                  <li className="mx-auto my-6 max-w-[260px] rounded-lg border border-dashed border-[#171717] px-3 py-6 text-center text-[11px] leading-relaxed text-white/45">
                    Your saves land here. We also snapshot automatically as you edit.
                  </li>
                ) : (
                  versions.map((v, idx) => (
                    <li
                      key={v.id}
                      className="group relative overflow-hidden rounded-xl border border-[#171717] bg-black/30 p-2.5 transition hover:border-white/22 hover:bg-white/[0.04]"
                    >
                      <div className="flex items-stretch gap-3">
                        <div className="h-[88px] w-[88px] shrink-0 overflow-hidden rounded-lg border border-[#171717] bg-[#171717]">
                          <VersionThumbnail
                            state={v.state}
                            currentStep={v.currentStep}
                            showFront={v.showFront}
                          />
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-center gap-1.5">
                            {idx === 0 ? (
                              <span className="rounded-full bg-white/10 px-1.5 py-[1px] text-[8.5px] font-bold uppercase tracking-wider text-white/75">
                                Latest
                              </span>
                            ) : null}
                            <span className="rounded-full bg-white/[0.04] px-1.5 py-[1px] text-[8.5px] font-bold uppercase tracking-wider text-white/55">
                              {v.manual ? 'Saved' : 'Auto'}
                            </span>
                          </div>
                          <div className="mt-1 text-[12px] font-semibold text-white">
                            {formatVersionDate(v.createdAt)}
                          </div>
                          <div className="mt-0.5 truncate text-[10.5px] text-white/55">
                            {v.summary}
                          </div>
                          <div className="mt-auto flex items-center gap-2 pt-1.5 opacity-90 transition group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => restoreVersion(v.id)}
                              className="builder-focus press-feedback flex min-h-10 items-center gap-1.5 rounded-lg border border-[#262626] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.1] sm:h-8 sm:min-h-0 sm:gap-1 sm:rounded-md sm:px-2 sm:py-1 sm:text-[10px]"
                              title="Restore this version"
                            >
                              <RotateCcw className="h-4 w-4 sm:h-3 sm:w-3" strokeWidth={2.25} />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => removeVersion(v.id)}
                              aria-label="Delete version"
                              title="Delete"
                              className="builder-focus flex min-h-10 min-w-10 items-center justify-center rounded-lg text-white/40 hover:bg-white/[0.06] hover:text-[#FF3B30] sm:h-8 sm:min-h-0 sm:min-w-0 sm:w-8 sm:rounded-md"
                            >
                              <Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))
                )}
              </ol>
            </div>
          </aside>
        </div>
      )) : null}
  </>;
  if(redesignEnabled){
    const legacySearch=new URLSearchParams(searchParams);legacySearch.delete('builder');
    const legacyUrl=location.pathname+(legacySearch.toString()?'?'+legacySearch.toString():'');
    const title=measurementTool==='Core measurements'?'Fit & Measurements':measurementTool;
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
    const neckValue=(id:string)=>{const value=Number(state.measurements[id]?.[neckSize]??(baselineHoodie?reviewPresets:fitMeasurements[activeFit||'regular'])?.[id]?.[neckSize]);return Number.isFinite(value)?(state.measurementUnit==='in'?value/2.54:value).toFixed(1):'—'};
    const neckInspector=<NeckConstructionInspector choices={neckChoices} selected={selectedNeck??''} onSelect={assetId=>{if(!garmentSvgType||!neckCategory){setState(prev=>({...prev,neckType:assetId}));return}setState(prev=>({...prev,customAssetInstances:Object.fromEntries(Object.entries(prev.customAssetInstances??{}).filter(([,instance])=>{const asset=prev.customAssets?.find(item=>item.id===instance.definitionId);return instance.view!==garmentView||!asset||asset.category!=='collar'})),neckFinish:prev.neckFinish==='raw'&&/polo/i.test(getGarmentAsset(assetId)?.displayName??'')?'clean':prev.neckFinish,tshirtAssetSelection:applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,activeFit),...prev.tshirtAssetSelection,[neckCategory]:assetId},activeFit)}))}} finish={state.neckFinish??'ribbed'} onFinish={neckFinish=>setState(prev=>({...prev,neckFinish}))} canFinish={garmentSvgType==='tshirt'} customSupported={Boolean(renderCustomAssets('collar',true))} customControls={renderCustomAssets('collar', true)} notes={state.extraDetails.neck??''} onNotes={neck=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,neck}}))} opening={neckValue('neckOpening')} drop={neckValue('neckDrop')} size={neckSize} unit={state.measurementUnit} fabricId={neckFabric?.id} fabricName={neckFabric?.name??'Body fabric'} colour={neckPart?renderPartColors[neckPart.id]??primaryColor:primaryColor} onMaterials={()=>{setTshirtLayerSelectedId((neckPart?.id??null) as GarmentLayerId|null);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId('neckOpening');setShowMeasurementGuides(true)}} closeUp={neckCloseUp} onCloseUp={()=>setNeckCloseUp(v=>!v)}/>;
    const sleeveCategory=garmentSvgType?getGarmentChoiceCategoriesForStep(garmentSvgType,4)[0]:undefined;
    const sleeveChoices=garmentSvgType&&sleeveCategory?getGarmentAssetsForFit(garmentSvgType,sleeveCategory,activeFit).map(a=>({id:a.id,name:garmentChoiceLabel(a.displayName).replace('Cap Sleeve','Cap sleeve').replace('Layered Long Sleeve','Layered long sleeve').replace('Longer short sleeve','Extended short sleeve')})):sleeveTypeOptions.map(c=>({id:c.id,name:c.name}));
    const sleeveInspector=<SleeveConstructionInspector sleeveless={tshirtSleeveless} choices={sleeveChoices} selected={garmentSvgType&&sleeveCategory?activeCustomAssets(state,garmentSvgType,activeFit,garmentView).some(a=>a.definition.category==='sleeve')?'':garmentSelection[sleeveCategory]??'':state.sleeveType} onSelect={id=>{if(!garmentSvgType||!sleeveCategory){setState(prev=>({...prev,sleeveType:id}));return}setState(prev=>({...prev,customAssetInstances:Object.fromEntries(Object.entries(prev.customAssetInstances??{}).filter(([,instance])=>instance.view!==garmentView||prev.customAssets?.find(a=>a.id===instance.definitionId)?.category!=='sleeve')),tshirtAssetSelection:applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,activeFit),...prev.tshirtAssetSelection,[sleeveCategory]:id},activeFit)}))}} customControls={renderCustomAssets('sleeve',true)} finish={state.tshirtHemStyles?.editing?.regions?.sleeveHemLeft?.finish??state.tshirtHemStyles?.sleeve??'normal'} onFinish={finish=>setState(prev=>({...prev,tshirtHemStyles:{...prev.tshirtHemStyles,sleeve:finish,editing:{...prev.tshirtHemStyles?.editing,regions:{...prev.tshirtHemStyles?.editing?.regions,sleeveHemLeft:{...prev.tshirtHemStyles?.editing?.regions?.sleeveHemLeft,finish,construction:finish==='none'?'raw':finish==='ribbed'?'rib':'single-fold',...(prev.tshirtHemStyles?.editing?.regions?.sleeveHemLeft?.construction==='binding'?{depthCm:2.5}:{} )},sleeveHemRight:{...prev.tshirtHemStyles?.editing?.regions?.sleeveHemRight,finish,construction:finish==='none'?'raw':finish==='ribbed'?'rib':'single-fold',...(prev.tshirtHemStyles?.editing?.regions?.sleeveHemRight?.construction==='binding'?{depthCm:2.5}:{} )}}}}}))} notes={state.extraDetails.sleeves??''} onNotes={sleeves=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,sleeves}}))} length={neckValue('sleeveLength')} opening={neckValue('sleeveOpening')} armhole={neckValue('armhole')} unit={state.measurementUnit} size={neckSize} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId(tshirtSleeveless?'armhole':'sleeveLength');setShowMeasurementGuides(true)}} onMaterials={()=>{setTshirtLayerSelectedId('sleeveLeft' as GarmentLayerId);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} closeUp={neckCloseUp} onCloseUp={()=>setNeckCloseUp(v=>!v)}/>;
    const selectHemPart=(id:string)=>{const mapped=id==='base'?'bodyHem':id.startsWith('underSleeve')?id.replace('underSleeve','underlayerHem'):id.startsWith('sleeve')&&!id.startsWith('sleeveHem')?id.replace('sleeve','sleeveHem'):id;if(hemRegions.some(r=>r.id===mapped))setHemRegion(mapped)};
    const hemFinish = baselineHoodie ? resolveHoodieFinish(garmentSelection, state.tshirtHemStyles, activeHemRegion)
      : resolveHemSettings(state.tshirtHemStyles, activeHemRegion);
    const hemUsesParentMaterial = hemFinish.finish === 'none' || hemFinish.construction === 'elasticated' || hemFinish.construction === 'adjustable' ||
      (baselineHoodie && activeHemRegion === 'bodyHem' && hemFinish.finish !== 'ribbed');
    const hemInspector=<HemConstructionInspector hoodie={baselineHoodie ? garmentSelection : undefined} defaultCuffOpening={baselineHoodie ? hoodieFitBlock(garmentSelection.hoodieFit).measurements[6] : undefined} onEditDistress={()=>{setHemWearRequest(n=>n+1);setState(prev=>({...prev,printsLayerSelectedId:null}));artworkTools.setPanel('distress');artworkTools.setTool('select');setRedesignSection('Artwork & Graphics')}} regions={hemRegions} styles={state.tshirtHemStyles} selectedId={activeHemRegion} onSelect={setHemRegion} onChange={tshirtHemStyles=>setState(prev=>({...prev,tshirtHemStyles}))} closeUp={hemCloseUp} onCloseUp={()=>setHemCloseUp(v=>!v)} unit={state.measurementUnit} partMap={<MaterialPartDiagram semanticPanels={panellingPanels} view={garmentView} tshirt={garmentSvgType==='tshirt'&&!state.importedGarment} fit={activeFit} neckFinish={state.neckFinish} hemStyles={state.tshirtHemStyles} layers={hemLayers} parts={fabricParts} selectedIds={state.tshirtHemStyles?.editing?.applyAll!==false&&(!baselineHoodie||activeHemRegion!=='bodyHem')?hemRegions.filter(r=>!baselineHoodie||r.id!=='bodyHem').map(r=>r.id):[activeHemRegion]} onSelect={selectHemPart}/>} colour={renderPartColors[activeHemRegion]??primaryColor} stitchColour={state.stitchingColor??'#B0B0B0'} notes={state.extraDetails.hem??''} onNotes={hem=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,hem}}))} onMaterials={()=>{setTshirtLayerSelectedId((hemUsesParentMaterial?(activeHemRegion==='bodyHem'?'base':activeHemRegion.replace('underlayerHem','underSleeve').replace('sleeveHem','sleeve')):activeHemRegion) as GarmentLayerId);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements');setHighlightedMeasurementId(activeHemRegion==='bodyHem'?'hemWidth':'sleeveOpening');setShowMeasurementGuides(true)}}/>;
    const studioArtwork = artworkForReview;
    const studioChange = (elements:StudioDesignElement[], selectedId?:string,options?:{transient?:boolean}) => (options?.transient?_setStateRaw:setState)(prev=>{const base=resolveBaseStudioArtwork(prev),shown=resolveStudioArtwork(prev);return{...prev,studioArtwork:elements.map(element=>refreshArtworkSlots(restoreArtworkSource(element,base.find(item=>item.id===element.id),shown.find(item=>item.id===element.id)))),...(selectedId !== undefined ? {printsLayerSelectedId:selectedId} : {})}});
    const studioSelect = (id:string|null) => {
      artworkTools.setSelectionIds(id ? [id] : []);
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
    const sharedInspector=redesignSection==='Order & quantities'?<OrderRequestInspector selectedRunId={orderRunId} onRunChange={setOrderRunId} plan={state.orderQuantities} onChange={orderQuantities=>setState(prev=>({...prev,orderQuantities}))} onContinue={continueOrderToDelivery}/>:redesignSection==='Artwork & Graphics'?<PrintDesignInspector hemWear={{region:hemRegion,regionIds:stitchingLayers.filter(l=>/^(bodyHem|sleeveHem(?:Left|Right)|underlayerHem(?:Left|Right)|trouserCuffRight|waistband)$/.test(l.id)).map(l=>l.id),styles:state.tshirtHemStyles,update:tshirtHemStyles=>setState(prev=>({...prev,tshirtHemStyles})),request:hemWearRequest,onHem:()=>{setRedesignSection('Construction');setConstructionTool('Hem & Cuffs');setHemRegion('bodyHem')}}} elements={studioArtwork} onChange={studioChange} selectedId={state.printsLayerSelectedId} onSelect={studioSelect} side={showFront?'front':'back'}/>:redesignSection==='Materials & Colour'?<MaterialsInspector tankTop={baselineTank} constructionColours={baselineSweatpants&&garmentSelection.pantsFly!=='none'&&<details open className="material-section-disclosure"><summary>Construction colours</summary><label className="preset-construction-colour">Front fly seam <span>{(state.partColors?.frontRiseSeam??'#202020').toUpperCase()}<input type="color" aria-label="Front fly seam colour" value={state.partColors?.frontRiseSeam??'#202020'} onChange={event=>applyMaterialDrop('frontRiseSeam',{kind:'colour',colour:event.currentTarget.value},false)}/></span></label></details>} activeView={garmentView} deletablePartIds={[...panellingFitRegions.filter(panel=>panel.seamIds.length>0).map(panel=>panel.id),...fabricParts.filter(part=>uploadedPanelKey(state,customAssetGarment,customAssetFit,garmentView,part.id)).map(part=>part.id)]} onDeletePart={id=>{if(!removeUploadedPanel(id))deletePanellingPanel(id)}} removedParts={removedPanels} onRestorePart={key=>setState(previous=>({...previous,removedUploadPanels:(previous.removedUploadPanels??[]).filter(item=>item!==key)}))} state={{...state,colors:state.colors.length?state.colors:[{hex:primaryColor,pantone:''}],partColors:{...panellingEffectiveColours,...state.partColors}}} parts={fabricParts} partMap={<MaterialPartDiagram semanticPanels={panellingPanels} view={garmentView} tshirt={garmentSvgType==='tshirt'&&!state.importedGarment} fit={activeFit} neckFinish={state.neckFinish} hemStyles={state.tshirtHemStyles} layers={resolveGarmentLayers({customAssetState:state,garmentType:garmentSvgType??'tshirt',view:garmentView,selection:garmentSelection,fit:activeFit,tshirtHemStyles:state.tshirtHemStyles,neckFinish:state.neckFinish,customCollar:state.customCollar,customCollars:state.customCollars})} parts={fabricParts} selectedIds={tshirtLayerSelectedId?materialGroupFor(tshirtLayerSelectedId)?.group&&!state.fabricAssignments?.unlinkedGroups?.includes(materialGroupFor(tshirtLayerSelectedId)!.group!)?materialGroupFor(tshirtLayerSelectedId)!.partIds:[tshirtLayerSelectedId]:[]} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId)}/>} tool={materialTool} onTool={tool=>{setMaterialTool(tool);setMaterialBrush(null)}} onChange={patch=>{if('activeColourwayId' in patch)setMaterialBrush(null);setState(prev=>({...prev,...patch}))}} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onApply={applyMaterialDrop} onBrush={setMaterialBrush} garmentType={state.garmentType} notes={state.extraDetails.fabric??''} onNotes={fabric=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,fabric}}))} technical={technicalView} onTechnical={setTechnicalView}/>:redesignSection==='Construction'&&constructionTool==='Seams & panelling'?<PanellingStudioInspector zipSeamIds={panellingSeams.filter(seam=>(state.garmentDetails??[]).some(detail=>zipBelongsToSeam(detail,seam,garmentView))).map(seam=>seam.id)} onRemoveZip={seam=>setState(previous=>({...previous,garmentDetails:(previous.garmentDetails??[]).filter(detail=>!zipBelongsToSeam(detail,seam,garmentView))}))} onStitching={()=>{setRedesignSection('Construction');setConstructionTool('Stitching')}} onShoulders={()=>{setRedesignSection('Fit & Measurements')}} onZip={seam=>{const a=seam.anchors[0],b=seam.anchors.at(-1);if(a&&b)createPanelZip(seam.id,[a.x,a.y],[b.x,b.y],seam.anchors)}} onSeamChange={(id,patch)=>updatePanellingSeams(panellingSeams.map(seam=>seam.id===id?{...seam,...patch}:seam))} editAction={panellingEditAction} onEditAction={setPanellingEditAction} onStraighten={()=>panellingCanvasRef.current?.straightenSelectedSegment()} onInsertPoint={()=>panellingCanvasRef.current?.insertSelectedPoint()} onRemovePoint={()=>panellingCanvasRef.current?.removeSelectedPoint()} supported={garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(state.importedGarment)} view={garmentView} tool={panellingTool==='pen'?'pen':'select'} mirror={mirrorNewSeam} panels={panellingPanels} seams={panellingSeams} selectedPanelId={selectedPanelId} selection={panellingSelection} drawing={panellingDraftPointCount>0} panelColours={{...panellingEffectiveColours,...state.partColors}} onDeletePanel={deletePanellingPanel} onTool={tool=>{setPanellingTool(tool);setPanellingSelection(null)}} onMirror={setMirrorNewSeam} onFinish={()=>panellingCanvasRef.current?.finish()} onCancel={()=>panellingCanvasRef.current?.cancel()} onUndo={()=>panellingCanvasRef.current?.undo()} onPanel={setSelectedPanelId} onColour={(id,colour)=>setState(prev=>({...prev,panellingPanelColours:{...prev.panellingPanelColours,[id]:colour},partColors:{...prev.partColors,[id]:colour}}))} onCurve={()=>panellingCanvasRef.current?.convertSelectedToCurve()} onAnchorMode={mode=>panellingCanvasRef.current?.setSelectedAnchorMode(mode)} onDeleteSeam={()=>{if(!panellingSelection)return;updatePanellingSeams(panellingSeams.filter(seam=>seam.id!==panellingSelection.seamId));setPanellingSelection(null)}}/>:redesignSection==='Construction'&&baselineTank&&['Neck & Collar','Sleeves','Hem & Cuffs'].includes(constructionTool)?<TankConstructionInspector unit={state.measurementUnit}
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
      customUpload={constructionTool==='Neck & Collar'?renderCustomAssets('collar',true):undefined} fit={activeFit} section={constructionTool==='Neck & Collar'?'openings':constructionTool==='Sleeves'?'body':'hem'} selection={garmentSelection} onChange={changeTankConstruction}/>:redesignSection==='Construction'&&baselineSweatpants&&['Neck & Collar','Sleeves','Hem & Cuffs'].includes(constructionTool)?<TrouserConstructionInspector unit={state.measurementUnit}
      waistHeight={state.measurements.waistbandHeight?.[baseSize(state.measurementGrading)]}
      onWaistHeight={cm=>setState(prev=>editGradedMeasurement(prev,measurementPresetsFor(prev),'waistbandHeight',baseSize(prev.measurementGrading),String(cm)))}
      onFlyMaterials={()=>{setShowFront(true);setMaterialTool('Part materials');setMaterialBrush(null);setRedesignSection('Materials & Colour')}}
      section={constructionTool==='Neck & Collar'?'waist':constructionTool==='Sleeves'?'leg':'hem'} selection={garmentSelection} onChange={changeTrouserConstruction} onMaterials={()=>{setRedesignSection('Materials & Colour');setMaterialTool('Part materials');setTshirtLayerSelectedId((constructionTool==='Neck & Collar'?'waistband':constructionTool==='Sleeves'?'base':'bodyHem') as GarmentLayerId)}} onMeasurements={()=>{setRedesignSection('Fit & Measurements');setMeasurementTool('Core measurements')}} notes={state.extraDetails[constructionTool==='Neck & Collar'?'neck':constructionTool==='Sleeves'?'sleeves':'hem']??''} onNotes={value=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,[constructionTool==='Neck & Collar'?'neck':constructionTool==='Sleeves'?'sleeves':'hem']:value}}))}/>:redesignSection==='Construction'&&constructionTool==='Neck & Collar'?neckInspector:redesignSection==='Construction'&&constructionTool==='Sleeves'?sleeveInspector:redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?hemInspector:redesignSection==='Construction'&&constructionTool==='Stitching'?<StitchingInspector layers={stitchingLayers} settings={state.tshirtStitching} hems={state.tshirtHemStyles} region={stitchRegion} onRegion={setStitchRegion} closeUp={stitchCloseUp} onCloseUp={setStitchCloseUp} color={state.partColors?.stitching??state.stitchingColor??'#B0B0B0'} onChange={tshirtStitching=>setState(prev=>({...prev,tshirtStitching}))}/>:redesignSection==='Construction'&&constructionTool==='Wash & Finish'?<WashConstructionInspector wash={washProcess} composition={washComposition} onChange={changeWash} view={garmentView} tool={washTool} onToolChange={setWashTool} painting={washPainting} onPainting={setWashPainting} showWash={showWash} onShowWash={setShowWash} colour={primaryColor} panelOptions={fabricParts.filter(p=>!p.interior).map(({id,label})=>({id,label}))} fabric={fabricParts.length?resolvePartFabric(state.fabricAssignments,fabricParts.find(p=>p.role==='body')??fabricParts[0],fabricParts)?.name??'Main fabric':'Main fabric'} onMaterials={()=>{setMaterialTool('Fabric & colour');setRedesignSection('Materials & Colour')}}/>:redesignSection==='Construction'&&constructionTool==='Details & trims'?<div className="materials-editor details-trims-editor"><header className="materials-heading"><span className="builder-eyebrow">CONSTRUCTION STUDIO</span><h2>Details &amp; trims</h2><p>Add a detail, then refine its placement and finish.</p></header>{renderStepContent(6)}</div>:redesignSection==='Labels & Branding'?<LabelsInspector trousers={baselineSweatpants} renderPreview={label=><TshirtSvgPreview garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={baselineSweatpants?(isInteriorLabel(label)?'back':label.exteriorView):garmentView} labelEditor={baselineSweatpants?{interior:isInteriorLabel(label)}:undefined} partFocus={!baselineSweatpants&&label.category==='neck'?'neck':'garment'} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} partColors={renderPartColors} neckTrimColor={state.neckTrimColor} sleeveTrimColor={state.sleeveTrimColor} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} garmentLabels={[label]} labelReferenceWidthMm={Number(baselineSweatpants?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m)*10||undefined} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} className="h-full w-full min-h-0"/>} onUpload={()=>setLabelCloseUpRequest(n=>n+1)} labels={state.garmentLabels??[]} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId} onChange={garmentLabels=>setState(prev=>({...prev,garmentLabels}))} manual={Boolean(state.importedGarment)}/>:redesignSection==='Packaging'?<PackagingStudioInspector value={packagingValue} onChange={changePackaging} selectedId={state.packagingLayerSelectedId} onSelect={id=>setState(prev=>({...prev,packagingLayerSelectedId:id}))} onBoundary={setPackagingBoundary}/>:redesignSection!=='Fit & Measurements'?<BuilderPlaceholder section={redesignSection} detail={redesignSection==='Construction'?constructionTool:undefined}/>:<>

      <InspectorHeading eyebrow="FIT STUDIO" title={title} description={measurementTool==='Core measurements'?'Choose a fit, then refine your garment measurements.':measurementTool==='Advanced sizing'?'Set how measurements change between sizes and how much each may vary.':undefined}/>

      {(!networkOnline||saveError)&&<div role="alert" className="builder-tool-notice"><p>{!networkOnline?'Offline. Reconnect to sync your draft.':'Your last save needs attention.'}</p><button className="builder-link" onClick={()=>handleSave(false)}>Retry save</button></div>}
      {measurementTool==='Core measurements'||measurementTool==='Advanced sizing'?<>            <MeasurementsStep measurementPresets={baselineTank||baselineHoodie||baselineSweatpants ? reviewPresets : undefined} shoulderControls={<>{baselineTank&&<TankControls fit={activeFit} section="fit" selection={garmentSelection} onChange={patch=>setState(prev=>({...prev,tshirtAssetSelection:{...prev.tshirtAssetSelection,...patch},measurements:Object.fromEntries(Object.entries(prev.measurements).filter(([id])=>id!=='bodyLength'))}))}/>}{baselineSweatpants&&<SweatpantsControls section="fit" selection={garmentSelection} onChange={patch=>setState(prev=>{const selection={...garmentSelection,...patch};const presets=sweatpantsMeasurementPresets(selection,prev.fit);return {...prev,tshirtAssetSelection:selection,...(patch.pantsLength||'pantsShortLengthAdjust' in patch||'pantsFullLengthAdjust' in patch?{measurements:{...prev.measurements,inseam:presets.inseam,outseam:presets.outseam,...(patch.pantsLength?{legOpening:presets.legOpening,cuffOpening:presets.cuffOpening??{}}:{})}}:{})}})}/>}{baselineHoodie && !hoodieSleeveless ? <details className="sweatpants-choice shoulder-construction-picker cx" open>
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
              {(baselineHoodie || (garmentSvgType==='tshirt'&&!baselineTank&&!state.importedGarment)) && <TorsoCropControl widthPercent={state.visualWidthPercent} onWidthChange={visualWidthPercent=>setState(prev=>({...prev,visualWidthPercent}))} value={state.torsoCrop} onChange={torsoCrop=>setState(prev=>({...prev,torsoCrop}))} garmentImage={baselineHoodie ? hoodieFitThumbnail(garmentSelection, true) : undefined} bodyLengthCm={Number(state.measurements.bodyLength?.m ?? measurementPresetsFor(state).bodyLength?.m) || undefined}/>}</>} guidesVisible={showMeasurementGuides} onGuidesVisibleChange={setShowMeasurementGuides}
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
              appearance={redesignEnabled?'shell':undefined}
              tool={measurementTool}
              garmentType={state.garmentType}
              fit={baselineHoodie ? (garmentSelection.hoodieFit === 'relaxed' ? 'boxy' : garmentSelection.hoodieFit ?? 'boxy') : activeFit || 'regular'}
              fits={baselineHoodie ? [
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
              onMeasurementChange={(measurementId,size,value)=>setState(prev=>editGradedMeasurement(prev,measurementPresetsFor(prev),measurementId,size,value))}
            /><NewAssetMeasurements onEditPanel={id=>{setRedesignSection('Construction');setConstructionTool('Seams & panelling');setPanellingTool('select');setPanellingEditAction('reshape');setSelectedPanelId(id);setPanellingSelection(null)}} assets={assetMeasurementSnapshot.view===garmentView?assetMeasurementSnapshot.assets:[]} unit={state.measurementUnit} selectedId={selectedMeasurementAssetId} onSelect={setSelectedMeasurementAssetId} onEdit={(asset,field,value)=>{const result=editAssetDimension(state,asset,field,value);if(result.changes)setState(prev=>({...prev,...result.changes}));return result.error}}/></>:measurementTool==='Import measurements'?<ImportMeasurementsPanel/>:measurementTool==='Upload reference'?<><p>Attach reference file names and notes. These files are references only; this does not import measurement values.</p><NewReferencePanel fileNamesText={state.referenceUploadFileNames??''} notes={state.extraDetails.referenceUploadNotes??''} onFileNamesChange={names=>setState(prev=>({...prev,referenceUploadFileNames:names||undefined}))} onNotesChange={notes=>setState(prev=>({...prev,extraDetails:{...prev.extraDetails,referenceUploadNotes:notes}}))}/></>:<><CustomMeasurementPanel onCore={()=>setMeasurementTool('Core measurements')}/></>}
    </>;
    const selectedSharedLabel=state.garmentLabels?.find(l=>l.id===garmentLabelSelectedId)??state.garmentLabels?.[0];
    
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
        <NeckChoiceGrid choices={Object.entries(HOODIE_NECKLINES).map(([id, option]) => ({ id, name: option.label,
          thumbnail: hoodieFitThumbnail({ ...garmentSelection, hoodieNeckline: id }, false, true) }))}
          selected={Object.keys(HOODIE_NECKLINES).find(id => id === garmentSelection.hoodieNeckline) ?? 'crew'} onSelect={id => setHoodieOption('hoodieNeckline', id)} />
      </details>
        <NeckFinishSections canFinish polo={/polo/i.test(hoodieNeckOption.label)}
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
      garmentType:importedGarment.manifest.garmentType as BuilderState['garmentType'],importedGarment}));
    const designUpload=searchParams.get('import')==='design'||Boolean(state.designMode);
    const acceptImport=(importedGarment:NonNullable<BuilderState['importedGarment']>,{prints,colour,printViews}:AcceptedImport={prints:[]})=>{
      const type=importedGarment.manifest.garmentType.replace(/[-_]/g,' ');
      if(!designUpload)setProjectName(type.charAt(0).toUpperCase()+type.slice(1));changeImport(importedGarment);
      // Found prints land on the garment as ordinary artwork, and in the upload library for reuse.
      const artwork=prints.map(print=>designPrintArtwork(importedGarment,print,designUpload?'To confirm':DEFAULT_PRINT_METHOD)).filter(element=>element!==null);
      prints.forEach((print,index)=>{try{saveUploadToLibrary(`${type} print ${index+1}`,print.dataUrl)}catch{/* too large for the library; it is still on the garment */}});
      // A design upload fills in what the analysis could read; anything it could not stays for the user.
      const fabricId=designUpload?designFabricId(importedGarment.manifest.material):undefined,fit=designUpload?designFit(importedGarment.manifest.fit):undefined;
      setState(previous=>({...previous,...(designUpload?{designMode:true}:{}),...(designUpload&&colour?{colors:[{hex:colour.toUpperCase(),pantone:''},...previous.colors.slice(1)]}:{}),...(fit?{fit}:{}),
        ...(fabricId?{fabricAssignments:{...(previous.fabricAssignments??{assignments:{},unlinkedGroups:[]}),garmentDefault:fabricId.body,...(fabricId.rib?{categoryDefaults:{...previous.fabricAssignments?.categoryDefaults,cuffs:fabricId.rib,hem:fabricId.rib,waistband:fabricId.rib}}:{})}}:{}),
        ...(designUpload||artwork.length?{studioArtwork:[...(previous.studioArtwork??previous.prints.map(el=>({...el,side:(el.view==='back'?'back':'front') as 'front'|'back'}))).filter(el=>!designUpload||!el.id.startsWith('design-print:')||!printViews?.includes(el.side??'front')),...artwork]}:{})}));
      if(artwork.length)toast.success(`${artwork.length} ${artwork.length===1?'print':'prints'} added to the garment`);
      setTshirtLayerSelectedId(null);setRedesignSection('Materials & Colour');setMaterialTool('Fabric & colour');
      if(searchParams.get('import')){const next=new URLSearchParams(searchParams);next.delete('import');setSearchParams(next,{replace:true})}
    };
    // An accepted upload keeps the Builder's pages; where a page is about preset shapes, it shows the garment's own parts instead.
    const imported=!importPending?state.importedGarment:undefined;
    const importedColour=(id:string,colour:string)=>setState(previous=>previous.importedGarment?{...previous,partColors:recolorImportedParts(previous.importedGarment,id,colour,'group',previous.partColors)}:previous);
    const importedCategories=imported&&redesignSection==='Construction'?IMPORTED_PAGE_CATEGORIES[constructionTool]:undefined;
    const importedPanel=!imported?undefined

      :redesignSection==='Construction'&&constructionTool==='Stitching'?<ImportedStitchingInspector value={imported} view={garmentView} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onChange={changeImport}/>
      :importedCategories?<ImportedPartsInspector title={constructionTool==='Seams & panelling'?'Panels found':constructionTool} value={imported} view={garmentView} categories={importedCategories} colors={renderPartColors} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onColor={importedColour} onChange={changeImport}/>
      :undefined;
    const shellInspector=importedPanel?['Details & trims','Seams & panelling'].includes(constructionTool)&&redesignSection==='Construction'?<>{importedPanel}{inspector}</>:importedPanel:inspector;
    /* Ceriga AI host: the Builder's own operations, read fresh on every tool call. */
    const changeFit=(fit:string)=>baselineHoodie?setHoodieOption('hoodieFit',fit):setState(prev=>({...prev,fit,
      measurements:regradeForFit(prev,baselineTank?tankMeasurementPresets(prev.tshirtAssetSelection??{},fit):baselineSweatpants?sweatpantsMeasurementPresets(prev.tshirtAssetSelection??{},fit):fitMeasurements[fit]??fitMeasurements.regular).measurements,
      tshirtAssetSelection:garmentSvgType?applyGarmentFitAndLinks(garmentSvgType,{...getDefaultGarmentSelection(garmentSvgType,fit),...prev.tshirtAssetSelection},fit):prev.tshirtAssetSelection}));
    const assistantFits=baselineHoodie?[{id:'slim',name:'Slim'},{id:'regular',name:'Regular'},{id:'boxy',name:'Boxy'},{id:'oversized',name:'Oversized'}]:baselineTank?TANK_FITS.map(item=>({id:item.id,name:item.name})):baselineSweatpants?SWEATPANTS_FITS.map(item=>({id:item.id,name:item.name})):(garmentConfig?.fits??[]).map(item=>({id:item.id,name:item.name}));
    const assistantHemRegions=baselineSweatpants?[{id:'bodyHem',name:'Left leg hem',category:'hem',adjustable:true},{id:'trouserCuffRight',name:'Right leg hem',category:'hem',adjustable:true},{id:'waistband',name:'Waistband lower edge',category:'hem',adjustable:false}]:hemRegions;
    const pairs=(list:readonly (readonly [string,string])[])=>list.map(([id,label])=>({id,label}));
    const catalogueOptions:GarmentOption[]=baselineHoodie?[
      ...hemRegions.map(region=>({key:`hem:${region.id}`,label:region.name,current:resolveHoodieFinish(garmentSelection,state.tshirtHemStyles,region.id).construction??'rib',choices:hoodieFinishChoices(region.id).map(choice=>({id:choice.id,label:choice.name}))})),
      {key:'hoodieStyle',label:'Hood',current:hoodieStyle,choices:pairs(hoodieStyles)},
      {key:'hoodieShoulder',label:'Shoulder construction',current:garmentSelection.hoodieShoulder??'original',choices:pairs([['original','Set-in'],['raglan','Raglan'],['saddle','Saddle'],['drop-shoulder','Drop shoulder']])},
      {key:'hoodieSleeve',label:'Sleeves',current:garmentSelection.hoodieSleeve??HOODIE_SLEEVES[0][0],choices:pairs(HOODIE_SLEEVES)},
      ...(hoodieStyle==='crewneck'?[{key:'hoodieNeckline',label:'Neckline',current:garmentSelection.hoodieNeckline??'crew',choices:Object.entries(HOODIE_NECKLINES).map(([id,option])=>({id,label:option.label}))}]
        :[{key:'hoodieType',label:'Hood type',current:hoodieType[0],choices:pairs(HOODIE_TYPES)},{key:'hoodieProfile',label:'Hood profile',current:hoodieProfile[0],choices:pairs(HOODIE_PROFILES)}]),
     ]:baselineTank?Object.entries(TANK_OPTIONS).map(([key,group])=>({key,label:group.label,current:garmentSelection[key]??'',choices:group.options.map(([id,label])=>({id,label}))})):baselineSweatpants?Object.entries(SWEATPANTS_OPTIONS).map(([key,group])=>({key,label:group.label,current:garmentSelection[key]??'',choices:group.options.map(([id,label])=>({id,label}))})):garmentSvgType&&!state.importedGarment?[3,4,5,6].flatMap(step=>getGarmentChoiceCategoriesForStep(garmentSvgType,step)).flatMap(category=>{
      const assets=getGarmentAssetsForFit(garmentSvgType,category,activeFit);if(assets.length<2)return [];
      return [{key:category,label:category,current:garmentSelection[category]??'',choices:assets.map(asset=>({id:asset.id,label:garmentChoiceLabel(asset.displayName)}))}];
    }):[];
    const assistantOptions:GarmentOption[]=[...catalogueOptions,...(baselineTank?['tankNeckFinish','tankLeftFinish','tankRightFinish'].map(key=>({key,label:key==='tankNeckFinish'?'Neck finish':key==='tankLeftFinish'?'Left armhole finish':'Right armhole finish',current:garmentSelection[key]??'rib',choices:(key==='tankNeckFinish'?TANK_ARMHOLE_FINISHES.filter(([id])=>['rib','self','raw'].includes(id)):TANK_ARMHOLE_FINISHES).map(([id,label])=>({id,label}))})):[]),...(baselineSweatpants?[{key:'pantsFly',label:'Front fly seam',current:garmentSelection.pantsFly??'faux',choices:[{id:'faux',label:'Faux fly seam'},{id:'none',label:'No fly seam'}]},...(sweatpantsLength(garmentSelection.pantsLength)==='shorts'?[{key:'pantsShortLeg',label:'Shorts leg shape',current:garmentSelection.pantsShortLeg??'straight',choices:SWEATPANTS_SHORT_LEGS.map(([id,label])=>({id,label}))}]:[])]:[]),...(garmentSvgType==='tshirt'&&!state.importedGarment?[
      {key:'neck_finish',label:'Neck finish',current:state.neckFinish??'ribbed',choices:NECK_FINISH_OPTIONS.filter(option=>option.value!=='raw'||!/polo/i.test(selectedTshirtNeck)).map(option=>({id:option.value,label:option.label}))},
      {key:'shoulder_construction',label:'Shoulder construction',current:state.shoulderConstruction??'set-in',choices:[{id:'set-in',label:'Set-in'},{id:'raglan',label:'Raglan'},{id:'saddle',label:'Saddle'},{id:'drop',label:'Drop shoulder'}]},
    ]:[])];
    const availableDetails=assistantDetailCatalogue(baselineHoodie?'hoodie':baselineSweatpants?'trousers':baselineTank?'tank':'tshirt',garmentView);
    const assistantMeasurements=measurementPresetsFor(state);
    const assistantArtworkScene=():ArtworkScene=>{
      const project=studioAssetWorkspace.project;
      const ground=project?project.background??'#ffffff':primaryColor;
      const hex=/^#[0-9a-f]{6}$/i.test(ground)?ground:'#ffffff';const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));const ink=0.299*r+0.587*g+0.114*b<140?'#F4F1EA':'#171717';
      return project?{side:'front',area:{x:0,y:0,width:project.width,height:project.height},unitsPerCm:artworkTools.unitsPerCm||10,ink,sided:false}
        :{parts:stateRef.current.artworkLayoutFrames?.[showFront?'front':'back']?.frames,side:showFront?'front':'back',area:artworkTools.printArea,unitsPerCm:artworkTools.unitsPerCm||10,ink,sided:true,canvas:{width:document.querySelector<HTMLElement>('[data-print-design-zone]')?.clientWidth||800,height:document.querySelector<HTMLElement>('[data-print-design-zone]')?.clientHeight||700}};
    };
    assistantHost.current={
      builder:assistantBuilder,
      garment:{
        name:projectName||'Garment',type:baselineTank?'tank top':baselineSweatpants?'sweatpants':garmentSvgType??state.garmentType,fit:baselineHoodie?garmentSelection.hoodieFit??'boxy':activeFit,fits:assistantFits,options:assistantOptions,
        parts:fabricParts.map(part=>({id:part.id,label:part.label,role:part.role,group:part.group})),partColours:Object.fromEntries(Object.entries(renderPartColors??{}).filter((entry):entry is [string,string]=>typeof entry[1]==='string')),primary:primaryColor,
        fabricDefault:state.fabricAssignments?.garmentDefault,fabricAssignments:state.fabricAssignments?.assignments??{},fabricLooks:state.fabricAssignments?.looks,
        measurements:Object.keys(assistantMeasurements).map(id=>({id,label:id.replace(/([A-Z])/g,' $1').toLowerCase(),values:{...assistantMeasurements[id],...state.measurements[id]}})),baseSize:baseSize(state.measurementGrading),unit:state.measurementUnit,
        wash:{type:garmentWash.type,placement:garmentWash.placement,intensity:garmentWash.intensity,blend:garmentWash.blend,spread:garmentWash.spread,softness:garmentWash.softness,contrast:garmentWash.contrast,noise_scale:garmentWash.noiseScale,tone:garmentWash.tone,seed:garmentWash.seed,colour:garmentWash.colour},stitching:state.stitchingColor,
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
        details:(state.garmentDetails??[]).map(detail=>({id:detail.id,name:detail.name,type:detail.type,variant:detail.variant,view:detail.view??'front',x:detail.x,y:detail.y,scale:detail.scale,rotation:detail.rotation,colour:detail.fill,stitch:detail.stitch,hardware:detail.hardware,hidden:detail.hidden,cord:detail.hoodieTrim,patch:detail.patch?{material:detail.patch.material,shape:detail.patch.shape,text:detail.patch.text,textFont:detail.patch.textFont,textColour:detail.patch.textColour,textMethod:detail.patch.textMethod,finish:detail.patch.finish,edgeStyle:detail.patch.edgeStyle,hasArtwork:Boolean(detail.patch.artwork)}:undefined,zip:detail.type==='zip'?{zipPullStyle:detail.zipPullStyle,zipPullColor:detail.zipPullColor,zipPullScale:detail.zipPullScale,zipSliderPosition:detail.zipSliderPosition,zipTeethColor:detail.zipTeethColor}:undefined})),
        detailCatalogue:availableDetails,
        detailGeometry:garmentDetailBounds?{body_bounds:{minX:garmentDetailBounds.minX,minY:garmentDetailBounds.minY,maxX:garmentDetailBounds.maxX,maxY:garmentDetailBounds.maxY},coordinate_system:'native 2048 × 2048 drawing; use get_panelling for actual garment outlines'}:undefined,
        controls:{proportions:{width_percent:state.visualWidthPercent??0,body_crop_percent:state.torsoCrop??0,width_range:[-20,25],note:"Visual pattern proportions, not confirmed production measurements"},zip_pull_styles:ZIP_PULL_STYLES.map(row=>({id:row.id,label:row.label})),hems:assistantHemRegions.map(region=>({id:region.id,label:region.name,edge_wear:state.tshirtHemStyles?.editing?.regions?.[region.id]?.edgeWear??[],uploaded:'source' in region&&region.source==='uploaded',settings:baselineHoodie?resolveHoodieFinish(garmentSelection,state.tshirtHemStyles,region.id):baselineSweatpants?{construction:region.id==='waistband'?garmentSelection.pantsWaist:garmentSelection.pantsHem,depthCm:region.id==='waistband'?undefined:Number(garmentSelection.pantsHemDepth)||undefined}:baselineTank?{construction:garmentSelection.tankHem,depthCm:Number(garmentSelection.tankHemDepth)||undefined}:resolveHemSettings(state.tshirtHemStyles,region.id),...(baselineHoodie?{constructions:hoodieFinishChoices(region.id).map(choice=>choice.id)}:{})})),stitching:state.tshirtStitching??{},texture:state.fabricTextureIntensity,interior:state.fabricAssignments?.interior,grading:state.measurementGrading,neck_finish:state.neckFinish},
        editControl:(name,args)=>{
          if(name!=='get_fabric_fade'&&!Object.keys(args).length)throw new Error('Provide at least one setting to change.');
          if(name==='get_fabric_fade'||name==='edit_fabric_fade'){
            const layers=registrationLayers.filter(layer=>layer.kind==='solid'&&!['outline','innerBackNeck'].includes(layer.id));const parts=layers.flatMap(layer=>{const bounds=garmentPreviewLayerBounds(layer,stateRef.current.importedGarment);return bounds?[{id:layer.id,label:layer.displayName,bounds}]:[]});const bounds=garmentPreviewBounds(parts.map(part=>({...part.bounds,centerX:0,centerY:0})));if(!bounds)throw new Error('Garment geometry is not ready.');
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
            setState(prev=>{const selection={...prev.tshirtAssetSelection};if(typeof args.length_adjust_cm==='number')selection[baselineTank?'tankLengthAdjust':sweatpantsLength(selection.pantsLength)==='shorts'?'pantsShortLengthAdjust':'pantsFullLengthAdjust']=String(args.length_adjust_cm);if(typeof args.fly_length_cm==='number')selection.pantsFlyLength=String(args.fly_length_cm);let next={...prev,tshirtAssetSelection:selection,...(typeof args.width_percent==='number'?{visualWidthPercent:args.width_percent}:{}),...(typeof args.body_crop_percent==='number'?{torsoCrop:args.body_crop_percent}:{})};if(typeof args.waistband_height_cm==='number')next=editGradedMeasurement(next,measurementPresetsFor(next),'waistbandHeight',baseSize(next.measurementGrading),String(args.waistband_height_cm));return next});setRedesignSection('Fit & Measurements');return {updated:true};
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
          if(name==='edit_stitching'){
            const patch:StitchSettings={};
            if(args.style)patch.style=args.style as StitchSettings['style'];if(args.thread)patch.thread=args.thread as StitchSettings['thread'];if(args.material)patch.material=args.material as StitchSettings['material'];if(typeof args.colour==='string')patch.color=args.colour;if(typeof args.spacing_mm==='number')patch.spacingMm=args.spacing_mm;if(typeof args.density==='number')patch.density=args.density;if(typeof args.piping_width_mm==='number')patch.pipingWidthMm=args.piping_width_mm;
            if(!Object.keys(patch).length)throw new Error('Provide a stitch setting to change.');
            const all=args.region==='all',region=(all?'bottom':args.region) as StitchRegion;
            setState(prev=>({...prev,tshirtStitching:updateStitchSettings(prev.tshirtStitching??{},patch,region,all)}));setStitchRegion(region);setRedesignSection('Construction');setConstructionTool('Stitching');return {region:args.region,settings:patch};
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
            detail={...detail,...zip};
            if(detail.zipBottomOpening!==undefined)detail.zipBottomOpening=Math.min(detail.zipBottomOpening,Math.max(0,.9-(detail.zipSliderPosition??.34)));
          }
          if(args.cord){if(!['drawstring','hoodDetail'].includes(detail.type))throw new Error('Cord controls apply to a cord or hood trim.');detail.hoodieTrim={...detail.hoodieTrim,...args.cord as NonNullable<GarmentDetail['hoodieTrim']>};}
          if(args.patch){
            if(detail.type!=='patch')throw new Error('Patch settings apply to a patch/tab.');
            const previous=patchSettings(detail.patch),input=args.patch as NonNullable<GarmentDetail['patch']>,changed=input.material&&input.material!==previous.material;
            const patch=patchSettings({...previous,...(changed?{application:undefined,edgeStyle:undefined,depth:undefined,finish:undefined,preserveColours:undefined}:{}),...input});
            const requested=(args.patch as {textMethod?:string}).textMethod;
            if(requested&&!patchTextMethods(patch.material).includes(requested as never))throw new Error('That wording method is not offered for this patch material.');
            detail.patch=patch;
            if(changed&&input.material==='metal'&&args.colour===undefined)detail.fill='#B8BDC4';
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
          if(args.action==='read')return {view:garmentView,fit:panellingFit,coordinate_system:'native 2048 × 2048 drawing',surfaces:boundaries.filter(row=>row.role==='outer').map(row=>({id:row.surfaceId,outline:row.points.filter((_,i)=>i%Math.max(1,Math.ceil(row.points.length/32))===0).map(p=>({x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}))})),seams:seams.map(({id,label,parentSurfaceId,anchors,mirrorLinked,finish,seamColour,threadColour,finishWidth,stitchLength})=>({id,label,parentSurfaceId,anchors,mirrorLinked,finish:finish??'plain',seamColour,threadColour,finishWidth,stitchLength})),panels:panellingPanels.map(row=>({id:row.id,parent:row.parentId,colour:panellingColourFor(row),outline:row.points.filter((_,i)=>i%Math.max(1,Math.ceil(row.points.length/24))===0).map(p=>({x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}))}))};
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
        setMeasurement:(id,size,value)=>setState(prev=>editGradedMeasurement(prev,measurementPresetsFor(prev),id,size,String(value))),
        setWash:patch=>setState(prev=>({...prev,garmentWash:applyWashEdit(prev.garmentWash,patch)})),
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
        showSide:side=>{setShowFront(side==='front');studioSelect(null)},
        patternTargets:fabricParts.map(part=>part.id),
      },
      showSection:section=>{if(!studioAssetWorkspace.project)setRedesignSection(current=>current===section?current:section)},
      labels:{read:()=>({labels:stateRef.current.garmentLabels??[],selectedId:garmentLabelSelectedRef.current}),write:(labels,selectedId)=>{setState(prev=>({...prev,garmentLabels:labels}));if(selectedId!==undefined){garmentLabelSelectedRef.current=selectedId;setGarmentLabelSelectedId(selectedId)}}},
      packaging:{read:()=>stateRef.current.packagingDesign??packagingValue,write:value=>changePackaging(value)},
      batch:{
        begin:label=>{
          const project=studioAssetWorkspace.project;
          aiBatchRef.current={snapshot:cloneBuilderState(stateRef.current),working:stateRef.current,token:{recorded:false},...(project?{asset:{elements:project.elements,workingElements:project.elements,selectedId:studioAssetWorkspace.selectedId,workingSelectedId:studioAssetWorkspace.selectedId}}:{})};
          if(!project){aiHistoryRef.current=aiBatchRef.current.token;captureVersion({manual:true,label:`Before Ceriga AI: ${label}`.slice(0,80)})}
        },
        commit:()=>{
          const batch=aiBatchRef.current;aiBatchRef.current=null;aiHistoryRef.current=null;if(!batch)return null;
          const workspace=studioAssetWorkspace;
          if(batch.asset){
            const project=workspace.project;if(!project||batch.asset.workingElements===batch.asset.elements)return null;
            // Edits were live but untracked; record them now as one undo step.
            const final=batch.asset.workingElements,selected=batch.asset.workingSelectedId,before=batch.asset.elements;
            workspace.changeProject({elements:before},batch.asset.selectedId,{transient:true});workspace.changeProject({elements:final},selected);
            return {isLatest:()=>assistantHost.current?.artwork.read().elements===final,undo:()=>workspace.undo(),restore:()=>workspace.changeProject({elements:before},null)} satisfies BatchHandle;
          }
          if(!batch.token.recorded)return null;
          const after=batch.working,before=batch.snapshot;stateRef.current=after;_setStateRaw(after);
          return {isLatest:()=>builderStatesEqual(stateRef.current,after),undo,restore:()=>setState(()=>cloneBuilderState(before))} satisfies BatchHandle;
        },
        rollback:()=>{
          const batch=aiBatchRef.current;aiBatchRef.current=null;aiHistoryRef.current=null;if(!batch)return;
          if(batch.asset){studioAssetWorkspace.changeProject({elements:batch.asset.elements},batch.asset.selectedId,{transient:true});return}
          stateRef.current=batch.snapshot;_setStateRaw(batch.snapshot);
          if(batch.token.recorded){undoStackRef.current.pop();syncHistoryAvailability()}
        },
      },
    };
    return <ArtworkProvider layoutKey={garmentLayoutKey(state)} onGarmentFrames={registerArtworkFrames} sourceElements={resolveBaseStudioArtwork(state)} overrides={state.artworkSlotOverrides??EMPTY_ARTWORK_OVERRIDES} colourwayId={state.activeColourwayId} onSelectArtwork={studioSelect} onOverrides={artworkSlotOverrides=>setState(prev=>({...prev,artworkSlotOverrides,savedColourways:prev.savedColourways?.map(colourway=>colourway.id===prev.activeColourwayId?{...colourway,design:{...colourway.design,artworkSlotOverrides}}:colourway)}))}><ProductArtworkHistoryContext.Provider value={{onUndo:undo,onRedo:redo,canUndo:undoAvailable,canRedo:redoAvailable}}><AssetWorkspaceProvider value={studioAssetWorkspace}><SizeComparisonContext.Provider value={{measurements:state.measurements,presets:reviewPresets,grading:state.measurementGrading,enabled:redesignSection==='Fit & Measurements'&&measurementTool==='Advanced sizing'&&Boolean(state.measurementGrading?.compare?.enabled)}}><MeasurementValueContext.Provider value={{measurements:Object.fromEntries(Object.entries(reviewPresets).map(([id,defaults])=>[id,{...defaults,...state.measurements[id]}])),unit:state.measurementUnit}}>{sharedEditor}{realView&&!assetParam&&!projectHydrating&&<ArtworkRealView hostRef={assistantHost} project={realViewProject} view={showFront?'front':'back'} design={state} onClose={()=>setRealView(false)}/>}{assetParam&&!studioAssetWorkspace.project&&<div className="cl-cover"><CerigaLoader variant="inline" tone="light" label="Opening Artwork Studio" delay={0.1}/></div>}<GarmentImportProvider enabled={importPending} mode={designUpload?'design':'garment'} value={state.importedGarment} view={garmentView} onView={view=>setShowFront(view==='front')} selectedId={tshirtLayerSelectedId} onSelect={id=>setTshirtLayerSelectedId(id as GarmentLayerId|null)} onChange={changeImport} onReplace={clearImport} onAccept={acceptImport}><BuilderShell hiddenSections={[]} importFlow={importPending?{canvas:children=><GarmentImportCanvas>{children}</GarmentImportCanvas>,inspector:<GarmentImportPanel/>}:undefined} canvasWrap={state.importedGarment?.accepted?children=><GarmentBackCanvas>{children}</GarmentBackCanvas>:undefined} tankTop={baselineTank} sweatpants={baselineSweatpants} fixedHoodie={baselineHoodie} materialTool={materialTool} onMaterialTool={tool=>{setMaterialTool(tool);setMaterialBrush(null)}} sizeComparison={measurementTool==='Advanced sizing'&&redesignSection==='Fit & Measurements'?state.measurementGrading?.compare:undefined} reviewOpen={showReviewDrawer} onReview={()=>setShowReviewDrawer(v=>!v)} onWorkspaceFit={()=>{setPreviewZoom(previewZoomDefault);setPreviewPan({x:0,y:0})}} section={redesignSection} onSection={section=>{setRedesignSection(section);if(section==='Labels & Branding'&&!garmentLabelSelectedId)setGarmentLabelSelectedId(state.garmentLabels?.[0]?.id??null);if(section==='Fit & Measurements')setMeasurementTool('Core measurements')}} tool={pageReferenceOpen?'Upload reference':measurementTool} onTool={tool=>{if(tool==='Upload reference'){setPageReferenceOpen(v=>!v);return}setPageReferenceOpen(false);setRedesignSection('Fit & Measurements');setMeasurementTool(tool)}} constructionTool={constructionTool} onConstructionTool={setConstructionTool} inspector={shellInspector} topbar={<BuilderTopBar onSaveVersion={saveManualVersion} name={importPending?'':projectName} onName={setProjectName} background={previewBackground} onBackground={setPreviewBackground} onUndo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.undo:undo} onRedo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.redo:redo} canUndo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.canUndo:undoAvailable} canRedo={!surfaceTarget&&studioAssetWorkspace.project?studioAssetWorkspace.canRedo:redoAvailable} onHistory={()=>setShowVersionHistory(true)} onReview={()=>setShowReviewDrawer(true)} onSave={()=>handleSave(false)} status={saving?'Saving…':!networkOnline?'Offline':saveError?'Not synced':dirty?'Saving…':'Saved'} legacyUrl={legacyUrl} assistant={layoutTier==='phone'?undefined:<button type="button" className="cai-toggle" aria-pressed={assistantOpen} onClick={()=>setAssistantOpen(v=>!v)}><WoolMark size={15}/>Ceriga AI</button>}/>}>{redesignSection==='Order & quantities'?<OrderQuantitiesStudio garmentFrame={baselineTank?garmentFrameStyle(tankDrawingFrame(),layoutTier==='phone',previewZoomDefault*garmentZoomBaseline):undefined} garmentScale={baselineSweatpants?1.45:1} selectedRunId={orderRunId} colour={primaryColor} name={projectName} plan={state.orderQuantities} onChange={orderQuantities=>setState(prev=>({...prev,orderQuantities}))} garment={<StudioArtworkPreview elements={studioArtwork} view="front" garment={<TshirtSvgPreview savedPanelling={savedPanellingForView('front')} semanticPanels={semanticPanelsForView('front')} garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView="front" fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} partColors={renderPartColors} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} stitchingColor={state.stitchingColor} garmentDetails={state.garmentDetails} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} garmentLabels={state.garmentLabels} className="h-full w-full min-h-0"/>}/>}/>:redesignSection==='Artwork & Graphics'?<PrintDesignCanvas referenceWidthCm={Number(state.measurements.chestWidth?.m)||50} drawingBounds={canvasDrawingBounds} garmentZoomBaseline={garmentZoomBaseline} history={{onUndo:undo,onRedo:redo,canUndo:undoAvailable,canRedo:redoAvailable}} elements={studioArtwork} onChange={studioChange} selectedId={state.printsLayerSelectedId} onSelect={studioSelect} side={showFront?'front':'back'} onSide={side=>{setShowFront(side==='front');studioSelect(null)}} zoom={artworkZoom} onZoom={setArtworkZoom} onFit={()=>setArtworkZoom(100)} garment={<TshirtSvgPreview renderMeasurementsDeps={[showFront,updateRedesignDrawingBounds]} renderMeasurements={(sources,bounds)=><CustomAssetMeasurementLayer showGuides={false} sources={sources} bounds={bounds} view={showFront?'front':'back'} onDrawingBounds={updateRedesignDrawingBounds} presentation="redesign"/>} savedPanelling={savedPanellingForView(garmentView)} semanticPanels={panellingPanels} garmentType={garmentSvgType??'tshirt'} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={showFront?'front':'back'} partColors={renderPartColors} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} garmentDetails={state.garmentDetails} garmentLabels={state.garmentLabels} labelReferenceWidthMm={Number(state.measurements.chestWidth?.m) * 10 || undefined} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} stitchingColor={state.stitchingColor} className="h-full w-full min-h-0"/>}/>:redesignSection==='Labels & Branding'?<div className="label-preview-studio"><GarmentLabelsPreview onGarmentFrameStyle={baselineTank ? zoom=>garmentFrameStyle(tankDrawingFrame(),layoutTier==='phone',previewZoomDefault * garmentZoomBaseline * zoom) : baselineHoodie && garmentSelection.hoodieStyle === 'crewneck' ? zoom=>garmentFrameStyle(hoodieFrame,layoutTier==='phone',previewZoomDefault * garmentZoomBaseline * zoom) : undefined} onArtworkSelect={id=>selectPreviewArtwork(id)} artwork={studioArtwork} studio closeUpRequest={labelCloseUpRequest} labels={state.garmentLabels??[]} selectedId={garmentLabelSelectedId} onSelect={setGarmentLabelSelectedId} tagView={garmentLabelTagView} onTagViewChange={setGarmentLabelTagView} onChange={garmentLabels=>setState(prev=>({...prev,garmentLabels}))} garmentProps={{savedPanelling:savedPanellingForView(garmentView),semanticPanels:panellingPanels,garmentType:garmentSvgType,color:primaryColor,selection:garmentSelection,fit:activeFit,fabricAssignments:state.fabricAssignments,fabricTextureIntensity:state.fabricTextureIntensity,garmentWash:washProcessAllowed?washProcess:{...washProcess,type:'none'},showWash,detailView:garmentView,partColors:renderPartColors,tshirtHemStyles:state.tshirtHemStyles,neckFinish:state.neckFinish,tshirtStitching:state.tshirtStitching,stitchingColor:state.stitchingColor,garmentDetails:state.garmentDetails,customAssetState:state,customCollar:state.customCollar,customCollars:state.customCollars,layerTransforms:state.tshirtLayerTransforms,labelReferenceWidthMm:Number(baselineSweatpants?state.measurements.hip?.m??measurementPresetsFor(state).hip?.m:state.measurements.chestWidth?.m)*10||undefined,className:'h-full w-full min-h-0'}}/></div>:redesignSection==='Packaging'?<PackagingStudioPreview garmentPreview={garmentSvgType?(reverse)=><StudioArtworkPreview onArtworkSelect={id=>selectPreviewArtwork(id,reverse?'back':'front')} elements={studioArtwork} view={reverse?'back':'front'} garment={<TshirtSvgPreview savedPanelling={savedPanellingForView(reverse?'back':'front')} semanticPanels={semanticPanelsForView(reverse?'back':'front')} garmentType={garmentSvgType} color={primaryColor} selection={garmentSelection} fit={activeFit} detailView={reverse?'back':'front'} fabricAssignments={state.fabricAssignments} fabricTextureIntensity={state.fabricTextureIntensity} garmentWash={state.garmentWash} showWash={showWash} neckTrimColor={state.neckTrimColor} sleeveTrimColor={state.sleeveTrimColor} cuffTrimColor={state.cuffTrimColor} pocketTrimColor={state.pocketTrimColor} stitchingColor={state.stitchingColor} partColors={state.partColors} tshirtHemStyles={state.tshirtHemStyles} neckFinish={state.neckFinish} tshirtStitching={state.tshirtStitching} garmentDetails={state.garmentDetails} customAssetState={state} customCollar={state.customCollar} customCollars={state.customCollars} layerTransforms={state.tshirtLayerTransforms} garmentLabels={state.garmentLabels} className="h-full w-full min-h-0"/>}/>:undefined} design={packagingDesign} garmentColor={primaryColor} garmentType={baselineTank?'tanktop':garmentSvgType??'garment'} onChange={design=>changePackaging({...packagingValue,designs:{...packagingValue.designs,[packagingValue.active]:design}})} selectedId={state.packagingLayerSelectedId} onSelect={id=>setState(prev=>({...prev,packagingLayerSelectedId:id}))} limited={packagingBoundary} onBoundary={setPackagingBoundary}/>:<div ref={previewShellRef} className="new-builder-canvas" onPointerDown={event=>{if(redesignSection!=='Materials & Colour')return;const target=event.target as Element;if(target.closest('[data-tshirt-hit-target],[data-construction-region-hit],[data-tshirt-selection],button,input,select,textarea,[role="button"],[role="slider"]'))return;setTshirtLayerSelectedId(null);setMaterialBrush(null)}} data-material-brush={redesignSection==='Materials & Colour'?materialBrush?.kind:undefined} style={previewSurfaceStyle}>{redesignSection==='Materials & Colour'&&<ColourwayCanvasBar state={{...state,colors:state.colors.length?state.colors:[{hex:primaryColor,pantone:''}],partColors:{...panellingEffectiveColours,...state.partColors}}} onChange={patch=>{if('activeColourwayId' in patch)setMaterialBrush(null);setState(prev=>({...prev,...patch}))}} onOpen={()=>setMaterialTool('Colourways')}/>} <div className="new-canvas-area" onPointerDownCapture={e=>{if(redesignSection==='Construction'&&constructionTool==='Details & trims'&&e.button===0&&!(e.target as Element).closest('[data-detail-id],[data-opening-id],[data-measurement-guide],[data-asset-measurement],[data-tshirt-selection]'))selectGarmentDetail(null)}} onPointerDown={e=>{if(!(e.target as Element).closest('[data-measurement-guide],[data-asset-measurement]'))beginCanvasPanFromPointer(e)}}><div ref={previewStageRef} className="new-canvas-stage" style={{transform:`translate(${Math.round(previewPan.x)}px, ${Math.round(previewPan.y)}px)`,transition:'none'}}><div className="new-drawing-frame" style={garmentFrameStyle(canvasDrawingBounds,layoutTier==='phone',previewZoom * garmentZoomBaseline)}> <MeasurementMotionContext.Provider value={JSON.stringify(state.measurements)}><MeasurementPreview showGuides={redesignSection==='Fit & Measurements'&&showMeasurementGuides&&!importPending}  onDrawingBounds={updateRedesignDrawingBounds} presentation="redesign" onGuideSelect={setHighlightedMeasurementId}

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
                prints={displayState.prints} studioArtwork={studioArtwork} onArtworkSelect={redesignSection==='Materials & Colour'&&materialBrush?undefined:id=>selectPreviewArtwork(id)}
                measurementUnit={displayState.measurementUnit}
                selectedAssetId={selectedMeasurementAssetId}
                onAssetSelect={setSelectedMeasurementAssetId}
                onAssetMeasurementsChange={setAssetMeasurementSnapshot}
                sharedGarmentProps={{ onRegistrationLayersChange:registerGarmentLayers,semanticPanels:panellingPanels,savedPanelling:panellingActive?undefined:{seams:panellingSeams,mirror:panellingMirror,boundaries:panellingBoundaries}, ...(panellingActive&&(garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(displayState.importedGarment))?{showSelectionHint:false,semanticPanels:panellingPanels,renderPanellingOverlay:(geometryMarkup:string)=><Suspense fallback={null}><LazyPanellingCanvas key={garmentView+':'+panellingFit} className="builder-panelling-canvas absolute inset-0 h-full w-full z-[180]" editAction={panellingEditAction} onToolChange={tool=>{setPanellingTool(tool);setPanellingEditAction('reshape')}} ref={panellingCanvasRef} surfaceAware overlayOnly garmentMarkup={geometryMarkup} seamColour="#141414" parentSurfaceId="base" parentLabel="Garment" parentFill={renderPartColors.base??primaryColor} boundaries={panellingBoundaries} symmetryAxis={1024} seams={panellingSeams} panels={panellingPanels} mirror={mirrorNewSeam} legacyMirror={panellingMirror} tool={panellingTool==='pen'?'pen':'select'} selectedPanelId={selectedPanelId} onSeamsChange={updatePanellingSeams} onPanelSelect={setSelectedPanelId} onBoundariesChange={updatePanellingBoundaries} onDrawingStateChange={active=>setPanellingDraftPointCount(active?1:0)} onSelectionChange={setPanellingSelection}/></Suspense>}:{}), ...(redesignSection==='Construction'&&constructionTool==='Wash & Finish'?{garmentWash,washTool:washPainting&&washProcessAllowed&&['vintage','mineral'].includes(washProcess.type)?washTool:undefined,onWashToolChange:setWashTool,onWashChange:(wash:GarmentWash)=>changeWash({...wash,specification:{notes:wash.specification?.notes??'',confirmed:false}}),showSelectionHint:false}:{}), ...(redesignSection==='Construction'&&constructionTool==='Stitching'&&!displayState.importedGarment?{stitchEditor}:{}), ...(redesignSection==='Construction'&&constructionTool==='Details & trims'?{selectedDetailId:selectedGarmentDetailId,onDetailBoundsChange:setGarmentDetailBounds,onBuiltinDetailsChange:updateBuiltinDetails,detailEditor,onDetailSelect:selectGarmentDetail,onDetailsChange:(details:GarmentDetail[])=>setState(prev=>({...prev,garmentDetails:normaliseGarmentDetails(details)}))}:{}), ...(redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?{showSelectionHint:false,selectedLayerId:activeHemRegion,onSelectedLayerChange:(id:string|null)=>{if(id)selectHemPart(id)},materialHighlightIds:displayState.tshirtHemStyles?.editing?.applyAll!==false?hemRegions.map(r=>r.id):[activeHemRegion]}:{}), partFocus:redesignSection==='Construction'&&constructionTool==='Hem & Cuffs'?(hemCloseUp?(baselineTank?(garmentSelection.tankHem==='raw'?'rawHem':'bodyHem'):activeHemRegion):'garment'):redesignSection==='Construction'&&['Neck & Collar','Sleeves'].includes(constructionTool)?(neckCloseUp&&(!baselineTank||constructionTool==='Neck & Collar'&&garmentSelection.tankNeckFinish!=='raw')?(constructionTool==='Sleeves'?'sleeveLeft':baselineHoodie&&hoodieStyle!=='crewneck'?'hood':'neck'):'garment'):undefined, fabricAssignments:displayState.fabricAssignments,fabricTextureIntensity:displayState.fabricTextureIntensity,technicalView, ...(redesignSection==='Materials & Colour'?{showSelectionHint:false,materialHighlightIds:tshirtLayerSelectedId&&materialGroupFor(tshirtLayerSelectedId)?.group&&!displayState.fabricAssignments?.unlinkedGroups?.includes(materialGroupFor(tshirtLayerSelectedId)!.group!)?materialGroupFor(tshirtLayerSelectedId)!.partIds:[],selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>{if(id&&!fabricParts.some(p=>p.id===id))return;if(id)pickMaterialPart();setTshirtLayerSelectedId(id as GarmentLayerId|null)},onMaterialDrop:(id:string,material:MaterialDrop)=>{const group=materialGroupFor(id);const unlinked=material.kind==='fabric'?state.fabricAssignments?.unlinkedGroups:state.colourDefaults?.unlinkedGroups;applyMaterialDrop(id,material,Boolean(group?.group&&!unlinked?.includes(group.group)));setTshirtLayerSelectedId(id as GarmentLayerId)}}:{}), customAssetState: displayState, garmentWash: washProcessAllowed?washProcess:{...washProcess,type:'none'}, showWash, layerTransforms: displayState.tshirtLayerTransforms,
                  // An upload's pockets, flaps and patches move and resize on its Details & trims page.
                  ...(displayState.importedGarment&&redesignSection==='Construction'&&constructionTool==='Stitching'?{selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>setTshirtLayerSelectedId(id as GarmentLayerId|null)}:{}),...(displayState.importedGarment&&redesignSection==='Construction'&&constructionTool==='Details & trims'?{selectedLayerId:tshirtLayerSelectedId,onSelectedLayerChange:(id:string|null)=>setTshirtLayerSelectedId(id as GarmentLayerId|null),onLayerTransformChange:(id:string,transform:TshirtLayerTransform)=>setState(prev=>({...prev,tshirtLayerTransforms:{...prev.tshirtLayerTransforms,[id]:transform}}))}:{}),
                  garmentLabels: displayState.garmentLabels, labelReferenceWidthMm: Number(displayState.measurements.chestWidth?.m) * 10 || undefined,
                  customCollar: displayState.customCollar, customCollars: displayState.customCollars,
                  neckTrimColor: displayState.neckTrimColor, sleeveTrimColor: displayState.sleeveTrimColor,
                  cuffTrimColor: displayState.cuffTrimColor, pocketTrimColor: displayState.pocketTrimColor }}
              /></MeasurementMotionContext.Provider></div></div></div>{measurementTool==='Advanced sizing'&&state.measurementGrading?.compare?.enabled&&<div className="size-comparison-legend"><span><i/>{state.measurementGrading.compare.first.toUpperCase()}</span><span><i/>{state.measurementGrading.compare.second.toUpperCase()}</span></div>}{realView&&!projectHydrating&&<RealView hostRef={assistantHost} project={realViewProject} view={showFront?'front':'back'} design={state} zoom={previewZoom/100} pan={previewPan} onPan={next=>{previewPanRef.current=next;setPreviewPan(next)}} onClose={()=>setRealView(false)}/>}{/* Phase 1: one bottom-centre canvas toolbar (view · zoom · guides); same controls and handlers as before, relocated. */}<div className="cx cx-canvas-toolbar canvas-dock" role="toolbar" aria-label="Canvas controls"><div className="new-view-switch" role="group" aria-label="Garment view"><button aria-pressed={showFront} onClick={()=>{setShowFront(true);setSelectedMeasurementAssetId(null);setHighlightedMeasurementId(null)}}>Front</button><button aria-pressed={!showFront} onClick={()=>{setShowFront(false);setSelectedMeasurementAssetId(null);setHighlightedMeasurementId(null)}}>Back</button></div><span className="cx-toolbar-sep" aria-hidden="true"/><CanvasZoom className="new-zoom-control" value={previewZoom} min={PREVIEW_ZOOM_MIN} max={previewZoomMax} onChange={setPreviewZoom} onFit={()=>{setPreviewZoom(previewZoomDefault);setPreviewPan({x:0,y:0})}}/><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={realView} onClick={()=>setRealView(v=>!v)}>Real view</button>{redesignSection==='Fit & Measurements'&&<><span className="cx-toolbar-sep" aria-hidden="true"/><MeasurementGuidesToggle checked={showMeasurementGuides} onChange={setShowMeasurementGuides}/></>}
        {/* Seams & panelling: Draw / Edit and their actions live in the floating bar (moved from a separate canvas strip). */}
        {panellingActive&&(garmentSvgType==='tshirt'||baselineHoodie||baselineSweatpants||Boolean(state.importedGarment))&&<><span className="cx-toolbar-sep" aria-hidden="true"/><div className="cx-dock-group" role="group" aria-label="Seam drawing"><button type="button" className="cx-dock-toggle" aria-pressed={panellingTool==='pen'} onClick={()=>setPanellingTool('pen')}>Draw</button><button type="button" className="cx-dock-toggle" aria-pressed={panellingTool!=='pen'} onClick={()=>{setPanellingTool('select');setPanellingEditAction('reshape')}}>Edit</button></div>{panellingTool==='pen'?(panellingDraftPointCount?<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-primary" onClick={()=>panellingCanvasRef.current?.finish()}>Finish seam</button><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.cancel()}>Cancel</button></>:null):panellingSelection?<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.convertSelectedToCurve()}>Curve</button><button type="button" className="cx-dock-toggle" disabled={!panellingSelection.hasCurve} onClick={()=>panellingCanvasRef.current?.straightenSelectedSegment()}>Straighten</button><button type="button" className="cx-dock-toggle" onClick={()=>panellingCanvasRef.current?.insertSelectedPoint()}>+ Point</button></>:null}</>}
        {/* Details & trims: with a detail selected, its editing actions sit in the bar (close-up uses the editor's own state). */}
        {redesignSection==='Construction'&&constructionTool==='Details & trims'&&selectedGarmentDetailId&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-closeup" aria-pressed={detailCloseUp} title={detailCloseUp?'Back to the full garment':'Zoom in on this detail'} onClick={()=>setDetailCloseUp(!detailCloseUp)}>Close-up</button><button type="button" className="cx-dock-toggle" title="Duplicate this detail" onClick={()=>window.dispatchEvent(new CustomEvent('ceriga-detail-action',{detail:'duplicate'}))}>Duplicate</button><button type="button" className="cx-dock-toggle cx-dock-danger" title="Remove this detail" onClick={()=>window.dispatchEvent(new CustomEvent('ceriga-detail-action',{detail:'remove'}))}>Remove</button></>}
        {/* Section tools in the floating bar: each section adds only the canvas controls that help that page. */}
        {redesignSection==='Materials & Colour'&&<><span className="cx-toolbar-sep" aria-hidden="true"/>          <button type="button" className="cx-dock-toggle" aria-pressed={technicalView} title="Hide fabric texture to check colour blocking" onClick={()=>setTechnicalView(v=>!v)}>Clean view</button></>}
        {/* Construction close-up lives in the bar (same state the panel used; the panel copy hides while this shows). */}
        {redesignSection==='Construction'&&!baselineSweatpants&&(()=>{const pair:[boolean,(v:boolean)=>void]|null=constructionTool==='Stitching'?[stitchCloseUp,setStitchCloseUp]:constructionTool==='Hem & Cuffs'?[hemCloseUp,setHemCloseUp]:constructionTool==='Neck & Collar'||(constructionTool==='Sleeves'&&!tshirtSleeveless&&!hoodieSleeveless&&!baselineTank)?[neckCloseUp,setNeckCloseUp]:null;if(!pair)return null;const [on,set]=pair;const stitchBlocked=constructionTool==='Stitching'&&!on&&!stitchRegion;return <><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle cx-dock-closeup" aria-pressed={on} disabled={stitchBlocked} title={stitchBlocked?'Select stitching to zoom in':on?'Back to the full garment':'Zoom in on this part'} onClick={()=>set(!on)}>Close-up</button></>})()}
        {redesignSection==='Construction'&&constructionTool==='Wash & Finish'&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={showWash} title="Compare with and without the wash" onClick={()=>setShowWash(v=>!v)}>Show wash</button></>}</div></div>}</BuilderShell></GarmentImportProvider><div className="builder-shell-dialogs">{builderDialogs}{partJob&&<div hidden aria-hidden="true">{renderCustomAssets(partJob.category,false,partJob)??(queueMicrotask(()=>{partJob.onDone({ok:false,error:'This part cannot be drawn on this garment view.'})}),null)}</div>}{layoutTier!=='phone'&&<AssistantPanel adapter={assistantAdapter} open={assistantOpen} onClose={()=>setAssistantOpen(false)}/>}<PageReferenceDialog key={referenceKey} open={pageReferenceOpen} onClose={()=>setPageReferenceOpen(false)} entry={{...pageReferenceEntry,title:referenceTitle,confirmed:washReferencePage?washProcess.specification?.confirmed:pageReferenceEntry.confirmed}} onChange={changePageReferences} brief={washReferencePage?washSpecification(garmentWash):undefined}/></div></MeasurementValueContext.Provider></SizeComparisonContext.Provider></AssetWorkspaceProvider></ProductArtworkHistoryContext.Provider></ArtworkProvider>;

  }

  return (
    <div
      className={cn(
        'builder-surface flex min-h-0 min-w-0 max-w-[100vw] flex-col overflow-x-clip bg-[#171717]',
        'h-[100dvh] max-h-[100dvh] min-h-0 pt-[max(0px,env(safe-area-inset-top))] pb-[max(0px,env(safe-area-inset-bottom))] pl-[max(0px,env(safe-area-inset-left))] pr-[max(0px,env(safe-area-inset-right))]',
      )}
    >
      {!(isPhone && currentStep === 13) ? (
      <div
        className={cn(
          'relative flex border-b border-white/[0.09] bg-[#171717]',
          /** Above portaled design toolbars (z-[200]) so nav + dropdown trigger stay tappable. */
          isPhone && 'z-[220]',
          isPhone
            ? 'min-h-[4.5rem] items-center border-[#171717] py-1.5 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]'
            : 'flex-wrap items-center gap-2 px-2 py-2 sm:gap-3 sm:px-4 sm:py-2.5 md:px-5',
        )}
      >
        {isPhone ? (
          <div
            className="no-scrollbar flex w-full min-w-0 flex-1 items-center gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain [-webkit-overflow-scrolling:touch]"
          >
            <div className="grid shrink-0 grid-cols-2 gap-0.5" role="toolbar" aria-label="Project">
              <Button
                variant="ghost"
                size="sm"
                asChild
                aria-label="Back to catalog"
                className={cn(
                  phoneNavIconCell,
                  'p-0 !text-white/60 hover:bg-white/10 hover:!text-white active:bg-white/[0.08]',
                )}
              >
                <Link to="/create/garment" className="flex size-full items-center justify-center">
                  <ArrowLeft className={phoneNavIconClass} strokeWidth={2} />
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  phoneNavIconCell,
                  'relative z-[1] p-0 !text-white/75 hover:bg-white/10 hover:!text-white active:bg-white/[0.08]',
                )}
                aria-label="Edit project name"
                title="Edit name"
                onClick={() => setIsEditingName(true)}
              >
                <SquarePen className={phoneNavIconClass} strokeWidth={2} />
              </Button>
            </div>

            {isEditingName ? (
              <div className="flex min-w-0 flex-1 justify-center px-2">
                <Input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  onBlur={() => setIsEditingName(false)}
                  onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
                  className="h-10 min-h-10 w-full max-w-[min(100%,18rem)] rounded-lg border-white/20 bg-white/5 px-3 text-[13px] font-semibold text-white"
                  autoFocus
                />
              </div>
            ) : (
              <div
                className="flex min-w-0 flex-1 justify-center px-2"
                role="group"
                aria-label="Preview background"
              >
                <div className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg border border-[#171717] bg-white/[0.06] px-1 shadow-inner">
                  {!isLabelEditor && (['black', 'white', 'transparent'] as const).map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setPreviewBackground(bg)}
                      title={bg}
                      aria-label={`Background ${bg}`}
                      className={cn(
                        'builder-focus press-feedback size-[1.65rem] shrink-0 rounded-md border-2 transition-transform active:scale-95',
                        previewBackground === bg
                          ? 'border-[#CC2D24] ring-1 ring-[#CC2D24]/35'
                          : 'border-transparent hover:border-white/25',
                      )}
                      style={
                        bg === 'transparent'
                          ? {
                              backgroundImage:
                                'linear-gradient(45deg, #666 25%, transparent 25%, transparent 75%, #666 75%, #666), linear-gradient(45deg, #666 25%, transparent 25%, transparent 75%, #666 75%, #666)',
                              backgroundSize: '6px 6px',
                              backgroundPosition: '0 0, 3px 3px',
                            }
                          : { backgroundColor: bg === 'white' ? '#FFFFFF' : '#000000' }
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            <div
              className="grid shrink-0 grid-cols-4 gap-0.5"
              aria-live="polite"
              role="toolbar"
              aria-label="Editor actions"
            >
              <button
                type="button"
                onClick={() => setShowExtraDetails((prev) => !prev)}
                className={cn(
                  phoneNavIconCell,
                  'builder-focus press-feedback transition-colors',
                  showExtraDetails
                    ? 'bg-white/10 text-white'
                    : 'text-white/55 hover:bg-white/[0.06] hover:text-white',
                )}
                title={showExtraDetails ? 'Hide measurement callouts' : 'Show details on preview'}
                aria-label={showExtraDetails ? 'Hide details' : 'Show details'}
                aria-pressed={showExtraDetails}
              >
                <Info className={phoneNavIconClass} strokeWidth={2} />
              </button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={undo}
                disabled={!undoAvailable}
                aria-label="Undo"
                className={cn(phoneNavIconCell, 'p-0 !text-white/70 hover:!text-white disabled:opacity-30')}
              >
                <Undo2 className={phoneNavIconClass} strokeWidth={2} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={redo}
                disabled={!redoAvailable}
                aria-label="Redo"
                className={cn(phoneNavIconCell, 'p-0 !text-white/70 hover:!text-white disabled:opacity-30')}
              >
                <Redo2 className={phoneNavIconClass} strokeWidth={2} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowVersionHistory(true)}
                aria-label="Version history"
                title="Version history"
                className={cn(phoneNavIconCell, 'p-0 !text-white/70 hover:!text-white')}
              >
                <History className={phoneNavIconClass} strokeWidth={2} />
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <Button
                variant="ghost"
                size="sm"
                asChild
                aria-label="Back to catalog"
                className="h-8 w-8 shrink-0 p-0 !text-white/60 hover:bg-white/10 hover:!text-white sm:h-7 sm:w-auto sm:px-2 sm:text-[10px]"
              >
                <Link to="/create/garment">
                  <ArrowLeft className="h-4 w-4 sm:mr-1 sm:h-3 sm:w-3" />
                  <span className="hidden sm:inline">BACK</span>
                </Link>
              </Button>
            </div>

            <div
              className={cn(
                'order-last flex min-w-0 flex-1 basis-full flex-col items-center justify-center gap-1 sm:order-none sm:basis-auto sm:flex-row sm:gap-3',
              )}
            >
              <div className="min-w-0 max-w-full">
                {isEditingName ? (
                  <Input
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    onBlur={() => setIsEditingName(false)}
                    onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
                    className="h-8 border-white/20 bg-white/5 text-center text-[13px] font-semibold text-white sm:h-7"
                    autoFocus
                  />
                ) : (
                  <div
                    className="cursor-pointer truncate text-center text-[13px] font-semibold text-white hover:text-white/85"
                    onClick={() => setIsEditingName(true)}
                    title="Rename project"
                  >
                    {projectName}
                  </div>
                )}
              </div>

              <div className="hidden h-5 w-px bg-white/10 sm:block" aria-hidden />

              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtraDetails((prev) => !prev)}
                  className={cn(
                    'builder-focus press-feedback shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider sm:px-2.5',
                    showExtraDetails
                      ? 'bg-white/10 text-white hover:bg-white/15'
                      : 'text-white/55 hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  {showExtraDetails ? 'Hide details' : 'Show details'}
                </button>
                <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-[#171717] bg-white/[0.04] p-0.5">
                  {!isLabelEditor && (['black', 'white', 'transparent'] as const).map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setPreviewBackground(bg)}
                      title={bg}
                      aria-label={`Background ${bg}`}
                      className={cn(
                        'builder-focus press-feedback h-5 w-5 shrink-0 rounded border',
                        previewBackground === bg
                          ? 'border-[#FF3B30] ring-1 ring-[#FF3B30]'
                          : 'border-[#262626] hover:border-white/30',
                      )}
                      style={
                        bg === 'transparent'
                          ? {
                              backgroundImage:
                                'linear-gradient(45deg, #666 25%, transparent 25%, transparent 75%, #666 75%, #666), linear-gradient(45deg, #666 25%, transparent 25%, transparent 75%, #666 75%, #666)',
                              backgroundSize: '8px 8px',
                              backgroundPosition: '0 0, 4px 4px',
                            }
                          : { backgroundColor: bg === 'white' ? '#FFFFFF' : '#000000' }
                      }
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2" aria-live="polite">
              <div className="flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={undo}
                  disabled={!undoAvailable}
                  aria-label="Undo"
                  className="h-8 w-8 shrink-0 p-0 !text-white/70 hover:!text-white disabled:opacity-30"
                >
                  <Undo2 className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={redo}
                  disabled={!redoAvailable}
                  aria-label="Redo"
                  className="h-8 w-8 shrink-0 p-0 !text-white/70 hover:!text-white disabled:opacity-30"
                >
                  <Redo2 className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowVersionHistory(true)}
                  aria-label="Version history"
                  title="Version history"
                  className="h-8 w-8 shrink-0 p-0 !text-white/70 hover:!text-white"
                >
                  <History className="h-4 w-4" />
                </Button>
              </div>
              <span className="text-[9px] font-medium uppercase tracking-wider text-white/35">
                {saving ? 'Saving…' : !networkOnline ? 'Offline' : saveError ? 'Not synced' : dirty ? 'Saving…' : 'Saved'}
              </span>
              <button
                type="button"
                onClick={() => setShowReviewDrawer(true)}
                disabled={Boolean((importParam(searchParams) || state.importedGarment) && (!state.importedGarment?.accepted || !canAcceptImportedConstruction(state.importedGarment)))}
                className="builder-focus press-feedback flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-white px-3 text-[11px] font-bold uppercase tracking-wider text-black hover:bg-white/90"
              >
                <FileCheck className="h-3.5 w-3.5" strokeWidth={2.25} />
                Review
              </button>
            </div>
          </>
        )}
      </div>
      ) : null}

      {(!networkOnline || saveError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CC2D24]/25 bg-[#CC2D24]/[0.07] px-3 py-2 sm:px-5">
          <p className="max-w-[min(100%,560px)] text-[11px] leading-snug text-white/82">
            {!networkOnline
              ? 'You appear to be offline. Edits stay in this session; reconnect, then use Save or Continue.'
              : saveError === 'failed'
                ? 'Last save did not finish. Check your connection, then retry.'
                : 'Save again to sync your draft to the server.'}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0 border-white/22 text-[10px] !text-white hover:bg-white/10"
            onClick={retrySave}
            disabled={saving || !networkOnline}
          >
            Retry save
          </Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        {!isPhone ? (
          <aside
            className="flex w-[4.5rem] shrink-0 flex-col bg-[#171717] py-2 md:w-[5rem] lg:w-[5.75rem]"
            aria-label="Builder steps"
          >
            <div className="scrollbar-dark flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden pb-3 pl-1.5 pr-0">
              {visibleBuilderSteps.map((item) => {
                const current = currentStep === item.id;
                const enabled = visitedSteps.includes(item.id);
                const StepIcon = BUILDER_STEP_ICONS[item.id] ?? Hash;
                return (
                  <button
                    key={item.id}
                    id={`builder-step-${item.id}`}
                    type="button"
                    onClick={() => handleStepClick(item.id)}
                    disabled={!enabled}
                    title={stepTabTitle(item, techpackSpecFlow, state.garmentType)}
                    aria-current={current ? 'step' : undefined}
                    className={cn(
                      'builder-focus press-feedback group relative flex w-full shrink-0 flex-col items-center gap-1 px-1 py-2.5 text-center',
                      current
                        ? 'rounded-l-lg bg-[#171717] text-white'
                        : enabled
                          ? 'mr-1.5 rounded-lg text-white/60 hover:bg-white/[0.04] hover:text-white'
                          : 'mr-1.5 cursor-not-allowed rounded-lg text-white/22',
                    )}
                  >
                    <StepIcon
                      className={cn(
                        'h-[18px] w-[18px] shrink-0 transition-colors md:h-5 md:w-5',
                        current
                          ? 'text-white'
                          : enabled
                            ? 'text-white/55 group-hover:text-white'
                            : 'text-white/25',
                      )}
                      strokeWidth={1.75}
                    />
                    <span className="max-w-[4.75rem] text-[7.5px] font-semibold uppercase leading-tight tracking-[0.06em] md:max-w-none md:text-[9px] md:leading-snug">
                      {stepTabTitle(item, techpackSpecFlow, state.garmentType)}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {isPhone ? (
          currentStep === 13 ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#171717]">
              <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto overflow-x-hidden border-t border-white/[0.04] bg-[#171717]">
                {renderEditorMain()}
              </div>
            </div>
          ) : (
            <PanelGroup
              key="builder-phone-panels"
              direction="vertical"
              className="flex min-h-0 flex-1 flex-col"
              // Bump when phone panel constraints change so saved % from localStorage cannot block collapse.
              autoSaveId="ceriga-builder-phone-v12"
            >
              {/*
              Top: min ~48% keeps the garment visible; bottom max 52% caps how far the editor can slide up.
            */}
              <Panel
                id="phone-builder-preview"
                defaultSize={42}
                minSize={48}
                maxSize={100}
                className={cn(
                  'relative z-10 flex min-h-0 min-w-0 overflow-hidden',
                  draggingDetail && 'z-40 overflow-visible',
                )}
              >
                {livePreviewBlock}
              </Panel>
              <PanelResizeHandle
                title="Drag to resize preview and configure"
                className={cn(
                  'group relative z-20 flex shrink-0 cursor-ns-resize items-center justify-center bg-[#171717] transition-colors hover:bg-[#171717] data-[resize-handle-state=drag]:bg-[#171717]',
                  isPhone ? 'min-h-10 py-2' : 'h-3 py-0.5',
                  isPhone && phoneEditorCollapsed && 'pointer-events-none h-0 min-h-0 overflow-hidden !py-0 opacity-0',
                )}
              >
                <div className="h-1 w-[4.5rem] rounded-full bg-white/20 transition-colors group-hover:bg-white/35 group-data-[resize-handle-state=drag]:bg-[#CC2D24]/80" aria-hidden />
                <span className="sr-only">Drag to resize preview and configure panels</span>
              </PanelResizeHandle>
              <Panel
                id="phone-builder-editor"
                ref={phoneEditorPanelRef}
                defaultSize={50}
                minSize={18}
                maxSize={52}
                collapsible
                collapsedSize={0}
                onCollapse={() => setPhoneEditorCollapsed(true)}
                onExpand={() => setPhoneEditorCollapsed(false)}
                className="relative z-0 flex min-h-0 min-w-0 overflow-hidden"
              >
                <div
                  className={cn(
                    'flex h-full min-h-0 w-full flex-col border-t border-white/[0.04] bg-[#171717]',
                    // Softer upward shadow on phone so it does not visually cover the live preview toolbar.
                    'rounded-t-[1.25rem] shadow-[0_-4px_28px_rgba(0,0,0,0.38)] backdrop-blur-xl sm:rounded-t-2xl sm:shadow-[0_-12px_40px_rgba(0,0,0,0.5)]',
                  )}
                >
                  {renderEditorMain()}
                </div>
              </Panel>
            </PanelGroup>
          )
        ) : (
          <PanelGroup
            key="builder-desktop-panels"
            direction="horizontal"
            className="flex min-h-0 min-w-0 flex-1"
            autoSaveId="ceriga-builder-panels-v5"
          >
            <Panel
              ref={leftPanelRef}
              defaultSize={24}
              minSize={SIDE_PANEL_MIN_PCT}
              maxSize={32}
              collapsible
              collapsedSize={0}
              onCollapse={() => setLeftPanelCollapsed(true)}
              onExpand={() => setLeftPanelCollapsed(false)}
              onResize={handleLeftPanelResize}
              className="flex min-h-0"
            >
              <div
                key={leftPanelCollapsed ? 'collapsed' : `open-${currentStep}`}
                className={cn(
                  'flex h-full min-h-0 w-full min-w-0 flex-col bg-[#171717]',
                  !leftPanelCollapsed && 'animate-builder-slide-up-in',
                )}
              >
                {!leftPanelCollapsed ? renderEditorMain({ leftPanelCollapse: true }) : null}
              </div>
            </Panel>
            <PanelResizeHandle
              className={cn(
                'group relative z-10 flex w-3 max-w-[12px] shrink-0 cursor-col-resize items-stretch justify-center bg-transparent before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-white/12 before:content-[""] before:transition-colors hover:before:bg-white/22 data-[resize-handle-state=drag]:before:bg-[#FF3B30]/45',
                leftPanelCollapsed && 'pointer-events-none w-0 max-w-0 opacity-0',
              )}
            />
            <Panel
              defaultSize={76}
              minSize={40}
              className={cn(
                'flex min-h-0 min-w-0',
                draggingDetail && 'z-40 overflow-visible',
              )}
            >
              {livePreviewBlock}
            </Panel>
          </PanelGroup>
        )}
        </div>
      </div>

      {isPhone ? (
        <div
          className="z-[25] flex shrink-0 flex-col border-t border-white/[0.1] bg-[#171717] shadow-[0_-2px_20px_rgba(0,0,0,0.35)]"
        >
          <div className="px-2.5 pt-1.5">
            <div className="text-[7px] font-bold uppercase tracking-[0.2em] text-[#CC2D24]">Process</div>
            <div className="truncate text-[10px] text-white/50">
              Step {phoneProcessStepCount} · {phoneProcessTitle}
            </div>
          </div>
          <div className="scrollbar-dark flex min-h-[4.25rem] touch-pan-x gap-0 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1.5 [-webkit-overflow-scrolling:touch]">
            {visibleBuilderSteps.map((item) => {
              const current = currentStep === item.id;
              const enabled = visitedSteps.includes(item.id);
              const StepIcon = BUILDER_STEP_ICONS[item.id] ?? Hash;
              return (
                <button
                  key={item.id}
                  id={`builder-step-${item.id}`}
                  type="button"
                  onClick={() => handleStepClick(item.id)}
                  disabled={!enabled}
                  title={stepTabTitle(item, techpackSpecFlow, state.garmentType)}
                  className={cn(
                    'builder-focus press-feedback flex min-h-[4rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-center',
                    item.id === 10 || item.id === 11
                      ? 'w-[min(8.5rem,calc((100vw-1rem)/4.25))] min-w-[min(7rem,calc((100vw-1rem)/4.25))] max-w-[9rem]'
                      : 'w-[calc((100vw-1.25rem)/5)] min-w-[calc((100vw-1.25rem)/5)] max-w-[5.25rem]',
                    current
                      ? 'bg-[#171717] text-white'
                      : enabled
                        ? 'text-white/60 active:text-white'
                        : 'cursor-not-allowed text-white/25',
                  )}
                >
                  <StepIcon
                    className={cn('h-8 w-8 shrink-0', current ? 'text-white' : 'text-white/50')}
                    strokeWidth={1.9}
                  />
                  <span className="line-clamp-2 w-full text-[8px] font-bold uppercase leading-tight tracking-wide">
                    {stepTabTitle(item, techpackSpecFlow, state.garmentType)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {builderDialogs}
    </div>
  );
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

function CircularProgress({ value, compact }: { value: number; compact?: boolean }) {
  const radius = compact ? 15 : 22;
  const stroke = compact ? 3 : 4;
  const vb = compact ? 38 : 52;
  const c = vb / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;

  return (
    <svg
      width={vb}
      height={vb}
      viewBox={`0 0 ${vb} ${vb}`}
      className="shrink-0"
      aria-hidden
    >
      <circle
        cx={c}
        cy={c}
        r={radius}
        stroke="rgba(255,255,255,0.12)"
        strokeWidth={stroke}
        fill="none"
      />
      <circle
        cx={c}
        cy={c}
        r={radius}
        stroke="#CC2D24"
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${c} ${c})`}
      />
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

function SpecRow({
  label,
  value,
  capitalize = false,
}: {
  label: string;
  value: string;
  capitalize?: boolean;
}) {
  return (
    <div className="border-b border-[#171717] pb-4">
      <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/40">{label}</div>
      <div
        className={`flex items-center gap-2 text-sm font-semibold text-white ${
          capitalize ? 'capitalize' : ''
        }`}
      >
        <span>{value}</span>
      </div>
    </div>
  );
}
