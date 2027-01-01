import { collarLeafEdge } from '../../data/buttonRow';
import { fillStitchHoles } from '../../data/inkStitches';
import {namespaceGarmentSvg} from '../../lib/tshirtSvgUtils';
import {withHemEdgeWear,hemWearColour} from '../../data/hemEdgeWear';
import { memo } from 'react';
import { shapedState } from '../../data/importedReshape';
import { drawnZipOpening, isZipAsDrawn } from '../../data/importedZips';
import { isRowAsDrawn } from '../../data/importedButtons';
import { drawnFlaps } from '../../data/importedFlaps';
import type { ImportedGarment } from '../../data/importedGarment';
import { hoodBack, hoodParting, importedOpenings, isInsideLayer, isSewnZip } from '../../data/importedOpenings';
import { importedBodyPart } from '../../data/importedGarmentNeckBacking';
import { lighterInteriorColour } from '../../data/interiorColour';
import polygonClipping from 'polygon-clipping';
import { samePreviewProps, useStableHandlers } from './artwork-engine/state/stablePreviewProps';
import {TANK_PRESET} from '../../data/tankTop';
import { hoodiePartColour } from '../../data/interiorColour';
import {poloRepairPanel} from '../../lib/poloPanelRepair';
import {withGarmentOutlineOwnership} from '../../data/garmentOutlineOwnership';
import {withCleanSleeveOpenings} from '../../data/cleanSleeveOpenings';
import {fabricRings} from '../../data/regularConstruction';
import { rawNeckBoundary, rawNeckEdgeInk } from '../../data/rawNeckEdge';
import { flattenPathContours } from '../../features/panelling/panellingGeometry';
import svgpath from 'svgpath';
import {withDistressedHem} from '../../data/distressedHem';
import {withTorsoCrop} from '../../data/torsoCrop';
import {measuredCrop,measuredShape,measuredWidthPercent,withMeasuredShape,ORIGINAL_SHAPE} from '../../data/measuredShape';
import {hoodieMeasurementPresets} from '../../data/hoodieMeasurements';
import {tshirtMeasurementPresets} from '../../data/tshirtMeasurements';
import {withVisualGarmentWidth} from '../../data/visualGarmentWidth';
import {withRoundedShoulderCaps} from '../../data/tshirtShoulderGeometry';
import {refreshCroppedTshirtHem,refreshRawTshirtCuffs,registerTshirtBottomHem,withTshirtCasing} from '../../data/tshirtLiveHems';
import {withoutBodyHemFoldInk} from '../../data/tshirtHemInk';
import {PanellingReadOnlyOverlay} from './shell/PanellingReadOnlyOverlay';
import {withPanellingFabricParts} from '../../features/panelling/panellingMaterials';
import {washAvailability} from '../../data/washCapabilities';
import {stitchRegionsWithInk,chooseStitchFocusRegion} from '../../data/tshirtStitching';
import {applyGarmentSelectionLinks, garmentSvgAssetsReady, getGarmentAsset, preloadGarmentSvgAssets, preloadTshirtNeckPack} from '../../data/garmentSvgCatalog';
import {withRegularConstruction} from '../../data/regularConstruction';
import {withTshirtSurfaceQuality} from '../../data/tshirtSurfaceQuality';
import React, {
  useId,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { resolveHemSettings, type TshirtHemStyles } from '../../data/tshirtHemStyles';
import { fabricPartsFromLayers, resolvePartMaterial, type FabricPart, type FabricAssignments, type GarmentFabric } from '../../data/garmentFabrics';
import { importedGarmentLayers } from '../../data/importedGarment';
import { importedRegionPlan } from '../../data/importedRegionEdits';
import { renderTexturedFabricSvg } from '../../lib/fabricRendering';
import { useClothPaint } from './clothPaint';
import { getFabricScanAssetRevision, preloadFabricScanSurfaces } from '../../lib/fabricTextureScans';
import { partTextureIntensity, type FabricTextureIntensity } from '../../data/fabricTextureIntensity';
import { washSvg, type GarmentWash, type WashBounds, type WashTool } from '../../data/garmentWash';
import { WashEditor } from './WashFinish';
import { FadeEditor } from './FadeEditor';
import { SewnStitchLayer, StitchLineEditor, type StitchLineTools } from './SewnStitches';
import { constructionStitchRows, extraStitchRows } from '../../data/constructionStitchRows';
import { normaliseStitchLines } from '../../data/stitchLines';
import { washedThread } from '../../data/garmentFades';
import { LayerOutline, PartOutline } from './PartOutline';
import { ConstructionRegionHitTargets } from './ConstructionRegionHitTargets';
import { useMaterialDrop, type MaterialDropHandler } from './materialDrop';
import { availableStitchRegions, stitchFocus, type TshirtStitching } from '../../data/tshirtStitching';
import { StitchRegionOverlay, TshirtStitchingLayer, useStitchGeometry, type StitchEditor } from './TshirtStitching';
import { GARMENT_PREVIEW_CANVAS_CLASS, GARMENT_PREVIEW_CONTAINER_CLASS } from './measurementPreviewSizing';
import { measuredLayerBounds, garmentPreviewBounds, garmentPreviewLayerBounds } from './garmentPreviewBounds';
import { anchorHoodTrim, detailPlacement, detailRotation, zipHardwareGeometry, detailAsset, type GarmentDetail, type DetailBounds } from '../../data/garmentDetails';
import { GarmentDetailsOverlay, type DetailEditorState } from './GarmentDetails';
import { reanchorOpening, compileOpeningGeometry, constructOpenings, openingLayerClip, openingPolygonPath, panellingFullZipCut, zipTapeMouth, poloZipThroat, hoodZipMouth as hoodMouthOf, type OpeningSource } from '../../data/garmentOpenings';
import { joinHoodFaceToZip } from '../../data/regularHoodie';
import { OpeningConstruction } from './OpeningConstruction';
import { GarmentLabelOverlay } from './GarmentLabelOverlay';
import type { GarmentLabel } from '../../data/garmentLabels';
import { decorationsForView } from '../../data/garmentView';
import {
  DEFAULT_TSHIRT_LAYER_TRANSFORM,
  resolveLayerScale,
  TSHIRT_CANVAS,
  type TshirtLayerTransform,
} from '../../data/tshirtLayerAssets';
import {
  getGarmentSvgConfig,
  getGarmentAssetRevision,
  garmentSourceLayerId,
  garmentTransformStorageId,
  resolveGarmentLayers,
  resolveGarmentPackFit,
  type GarmentAssetSelection,
  type GarmentSvgGarmentType,
  type ResolvedGarmentLayer,
  type CustomCollarSvgs,
} from '../../data/garmentSvgCatalog';
import {
  mergeCuffSideTransform,
  resolveCuffAlignOffset,
} from '../../data/tshirtCuffDefaults';
import {
  TSHIRT_DETAIL_COLOR,
  constructionColor,
  inlineTshirtKeepMasks,
  renderConstructionSvg,
  computeSleeveHemAlignOffsetForSide,
  getPotraceSvgBBoxFast,
  isValidBBox,
  splitPotraceSvgBBoxAtCenter,
  type PotraceSvgBBox,
  type SleeveSide,
} from '../../lib/tshirtSvgUtils';
import { cn } from '../ui/utils';
import {useTechnicalDrawing,normalizeTechnicalSvg,TechnicalDrawingContext,RegularConstructionContext,TshirtPreviewInkContext} from '../../lib/technicalDrawing';
import {drawnRibParts,NECK_RIB_PITCH,withPresetRibs,withRibWidths} from '../../data/ribWidth';
import {TechnicalLinework} from '../../features/panelling/TechnicalLinework';
import type { PanelRegion,BoundaryLoop } from '../../features/panelling/panellingTypes';
import { faceGeometry } from '../../features/panelling/panellingMaterials';
import { livePanellingMarkup } from '../../features/panelling/livePanellingGeometry';
import type { NeckFinish } from '../../data/tshirtNeckFinish';
import { toast } from 'sonner';
import type { MeasurementSource } from './measurementGeometry';
import { applyGarmentPanels, GarmentPanelOverlay, type GarmentPanel, type GarmentPanellingEditor } from '../../data/garmentPanelling';
import { prepareTshirtCollarContours } from '../../data/tshirtCollarContours';
import { prepareRearCollarProfile } from '../../data/tshirtBackView';
import { prepareTshirtNeckFinish } from '../../data/tshirtNeckFinish';
import { tshirtNeckPackKind } from '../../data/tshirtNeckPack';
import { hoodieNeckline, hoodiePositionOption } from '../../data/hoodieNecklines';
import { cordPull } from '../../data/hoodieTrimAssets';
import { useCerigaTranslation } from '../../i18n/i18n';
import { preloadTshirtSleeveAssets, tshirtSleeveAssetsReady, tshirtSleeveVariant } from '../../data/tshirtLongSleeves';

type GestureMode = 'move' | 'rotate' | 'scale';

/** Edge/corner that stays fixed while the opposite side is dragged. */
type ScaleAnchor =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

const FABRIC_ID_TOKEN = "cgfabricidtoken";
const SCALE_MIN = 0.2;
const SCALE_MAX = 3;

function clampScale(value: number) {
  return Math.max(SCALE_MIN, Math.min(SCALE_MAX, value));
}

function anchorOriginPoint(
  bbox: PotraceSvgBBox,
  anchor: ScaleAnchor,
): { x: number; y: number } {
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;

  switch (anchor) {
    case 'top':
      return { x: cx, y: bbox.minY };
    case 'bottom':
      return { x: cx, y: bbox.maxY };
    case 'left':
      return { x: bbox.minX, y: cy };
    case 'right':
      return { x: bbox.maxX, y: cy };
    case 'top-left':
      return { x: bbox.minX, y: bbox.minY };
    case 'top-right':
      return { x: bbox.maxX, y: bbox.minY };
    case 'bottom-left':
      return { x: bbox.minX, y: bbox.maxY };
    case 'bottom-right':
      return { x: bbox.maxX, y: bbox.maxY };
  }
}

function viewBoxToCanvasPx(value: number, canvasSize: number) {
  return value * (canvasSize / TSHIRT_CANVAS);
}

function bboxBaseSizePx(bbox: PotraceSvgBBox, canvasSize: number) {
  return {
    width: viewBoxToCanvasPx(bbox.maxX - bbox.minX, canvasSize),
    height: viewBoxToCanvasPx(bbox.maxY - bbox.minY, canvasSize),
  };
}

/** Re-express a center-origin transform so scaling uses a fixed edge/corner pivot. */
function toAnchorOriginTransform(
  t: TshirtLayerTransform,
  bbox: PotraceSvgBBox,
  anchor: ScaleAnchor,
  canvasSize: number,
): TshirtLayerTransform {
  const { x: ox, y: oy } = anchorOriginPoint(bbox, anchor);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const cxPx = viewBoxToCanvasPx(cx, canvasSize);
  const cyPx = viewBoxToCanvasPx(cy, canvasSize);
  const oxPx = viewBoxToCanvasPx(ox, canvasSize);
  const oyPx = viewBoxToCanvasPx(oy, canvasSize);
  const { scaleX, scaleY } = resolveLayerScale(t);

  return {
    ...t,
    x: t.x + cxPx - oxPx + scaleX * (oxPx - cxPx),
    y: t.y + cyPx - oyPx + scaleY * (oyPx - cyPx),
  };
}

/** Convert back to center-origin after scaling from a fixed edge/corner. */
function bakeTransformToCenterOrigin(
  t: TshirtLayerTransform,
  bbox: PotraceSvgBBox,
  anchor: ScaleAnchor,
  canvasSize: number,
): TshirtLayerTransform {
  const { x: ox, y: oy } = anchorOriginPoint(bbox, anchor);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const cxPx = viewBoxToCanvasPx(cx, canvasSize);
  const cyPx = viewBoxToCanvasPx(cy, canvasSize);
  const oxPx = viewBoxToCanvasPx(ox, canvasSize);
  const oyPx = viewBoxToCanvasPx(oy, canvasSize);
  const { scaleX, scaleY } = resolveLayerScale(t);

  return {
    ...t,
    x: t.x + oxPx - cxPx + scaleX * (cxPx - oxPx),
    y: t.y + oyPx - cyPx + scaleY * (cyPx - oyPx),
  };
}

function resolveScalingTransform(
  base: TshirtLayerTransform,
  bbox: PotraceSvgBBox,
  anchor: ScaleAnchor,
  dx: number,
  dy: number,
  canvasSize: number,
): TshirtLayerTransform {
  const anchorSpace = toAnchorOriginTransform(base, bbox, anchor, canvasSize);
  return applyScaleFromPointerDelta(anchorSpace, bbox, anchor, dx, dy, canvasSize);
}

/** Scale so the dragged edge/corner follows the pointer 1:1 in canvas space. */
function applyScaleFromPointerDelta(
  origin: TshirtLayerTransform,
  bbox: PotraceSvgBBox,
  anchor: ScaleAnchor,
  dx: number,
  dy: number,
  canvasSize: number,
): TshirtLayerTransform {
  const { scaleX: sx0, scaleY: sy0 } = resolveLayerScale(origin);
  const { width: baseW, height: baseH } = bboxBaseSizePx(bbox, canvasSize);
  let sx = sx0;
  let sy = sy0;

  switch (anchor) {
    case 'top':
      sy = clampScale(sy0 + dy / baseH);
      break;
    case 'bottom':
      sy = clampScale(sy0 - dy / baseH);
      break;
    case 'left':
      sx = clampScale(sx0 + dx / baseW);
      break;
    case 'right':
      sx = clampScale(sx0 - dx / baseW);
      break;
    case 'bottom-left':
      sx = clampScale(sx0 - dx / baseW);
      sy = clampScale(sy0 + dy / baseH);
      break;
    case 'bottom-right':
      sx = clampScale(sx0 + dx / baseW);
      sy = clampScale(sy0 + dy / baseH);
      break;
    case 'top-left':
      sx = clampScale(sx0 - dx / baseW);
      sy = clampScale(sy0 - dy / baseH);
      break;
    case 'top-right':
      sx = clampScale(sx0 + dx / baseW);
      sy = clampScale(sy0 - dy / baseH);
      break;
  }

  return { ...origin, scaleX: sx, scaleY: sy, scale: (sx + sy) / 2 };
}

/** Selected layer + its handles render above all garment layers. */
const SELECTED_LAYER_Z = 200;

import { activeCustomAssets, attachRegisteredParts, customAssetTransforms } from '../../data/customAssets';
import { CustomAssetEditorOverlay } from './CustomAssetEditor';
import { collarEditGeometry, type CollarManualEdits } from '../../data/customCollarEditing';
import type { AssetUserTransform } from '../../data/customAssetEditing';

export interface TshirtSvgPreviewProps {
  regularConstruction?: boolean;
  constructionPanels?: GarmentPanel[];
  panellingEditor?: GarmentPanellingEditor;
  creationEditing?: boolean;
  technicalView?: boolean;
  onMaterialDrop?: MaterialDropHandler;
  fabricAssignments?: FabricAssignments;
  fabricTextureIntensity?: FabricTextureIntensity;
  canvasOverlay?: React.ReactNode;
  /** Resolved live geometry, mounted in the same canvas as the material and construction layers. */
  renderPanellingOverlay?: (geometryMarkup: string) => React.ReactNode;
  semanticPanels?: PanelRegion[];
  savedPanelling?: {seams:import('../../features/panelling/panellingTypes').PanellingSeam[];mirror:boolean;boundaries?:BoundaryLoop[]};
  customAssetState?: import('../../data/customAssets').CustomAssetState & {
    measurements?: Record<string, Record<string, string>>;
    measurementGrading?: {baseSize?: string};
  };
  onCustomAssetTransformChange?: (id: string, transform?: AssetUserTransform) => void;
  onCustomCollarEditsChange?: (id: string, edits?: CollarManualEdits) => void;
  onCustomAssetCanvasSizeChange?: (size: number) => void;
  /** The finished native drawing before uploaded parts; uploads are fitted to exactly this. */
  onRegistrationLayersChange?: (layers: ResolvedGarmentLayer[]) => void;
  garmentWash?: GarmentWash;
  showWash?: boolean;
  washTool?: WashTool;
  stitchLineTools?: StitchLineTools;
  fadeEditor?: { selectedId: string | null; onSelect: (id: string | null) => void };
  onWashToolChange?: (tool: WashTool) => void;
  onWashChange?: (wash: GarmentWash) => void;
  garmentType: GarmentSvgGarmentType;
  color: string;
  selection: GarmentAssetSelection;
  neckTrimColor?: string;
  sleeveTrimColor?: string;
  cuffTrimColor?: string;
  pocketTrimColor?: string;
  /** Thread colour for the dashed topstitch overlay. */
  stitchingColor?: string;
  /** Per-part colour keyed by layer id; wins over the fabric colour and trim colours. */
  partColors?: Partial<Record<string, string>>;
  tshirtHemStyles?: TshirtHemStyles;
  neckFinish?: NeckFinish;
  tshirtStitching?: TshirtStitching;
  stitchEditor?: StitchEditor;
  hemEditor?: { regions: { id: string; name: string }[]; region: string; closeUp: boolean; onSelect: (id: string) => void };
  garmentDetails?: GarmentDetail[];
  garmentLabels?: GarmentLabel[];
  labelReferenceWidthMm?: number;
  labelEditor?: {
    interior: boolean;
    hoodieNeckCloseUp?: boolean;
    selectedId?: string | null;
    onSelect?: (id: string | null) => void;
    onChange?: (labels: GarmentLabel[]) => void;
    onFocus?: (point: { id: string; x: number; y: number; width: number; height: number }) => void;
  };
  detailView?: 'front' | 'back';
  selectedDetailId?: string | null;
  onDetailSelect?: (id: string | null) => void;
  onDetailsChange?: (details: GarmentDetail[]) => void;
  onDetailBoundsChange?: (bounds: DetailBounds | undefined) => void;
  renderMeasurements?: (sources: MeasurementSource[], bounds: DetailBounds | undefined) => React.ReactNode;
  /** The data renderMeasurements draws from, so an unchanged overlay does not redraw the garment. */
  renderMeasurementsDeps?: unknown;
  onBuiltinDetailsChange?: (details: GarmentDetail[]) => void;
  detailEditor?: DetailEditorState;
  layerTransforms?: Partial<Record<string, TshirtLayerTransform>>;
  onLayerTransformChange?: (id: string, transform: TshirtLayerTransform) => void;
  partFocus?:string;
  showSelectionHint?:boolean;
  materialHighlightIds?:string[];
  selectedLayerId?: string | null;
  selectionContext?: string;
  onSelectedLayerChange?: (id: string | null) => void;
  /** Undo or do up a flap the AI drew with one button or snap. */
  onFlapToggle?: (id: string) => void;
  /** Put the hood up or down by clicking it. */
  onHoodToggle?: () => void;
  liveCanvasScale?: number;
  className?: string;
  fit?: string;
  customCollar?: CustomCollarSvgs | null;
  customCollars?: CustomCollarSvgs[];
}

function mergeTransform(id: string, map?: Partial<Record<string, TshirtLayerTransform>>) {
  if (id === 'stitching') return { ...DEFAULT_TSHIRT_LAYER_TRANSFORM };
  return { ...DEFAULT_TSHIRT_LAYER_TRANSFORM, ...map?.[id] };
}

function mergeSleeveSideTransform(
  side: SleeveSide,
  map?: Partial<Record<string, TshirtLayerTransform>>,
): TshirtLayerTransform {
  const sideId = side === 'left' ? 'sleeveLeft' : 'sleeveRight';
  return {
    ...DEFAULT_TSHIRT_LAYER_TRANSFORM,
    ...map?.sleeves,
    ...map?.[sideId],
  };
}

function mergeSleeveHemSideTransform(
  side: SleeveSide,
  sleeveAssetId: string | undefined,
  hemAssetId: string | undefined,
  map?: Partial<Record<string, TshirtLayerTransform>>,
): TshirtLayerTransform {
  return mergeCuffSideTransform(side, sleeveAssetId, hemAssetId, map as Partial<Record<string, TshirtLayerTransform>>);
}

function transformStorageId(id: string): string {
  return garmentTransformStorageId(id);
}

function sleeveSideClipStyle(side: SleeveSide): CSSProperties {
  return side === 'left'
    ? { clipPath: 'inset(0 50% 0 0)' }
    : { clipPath: 'inset(0 0 0 50%)' };
}

interface ExpandedPreviewLayer {
  id: string;
  sourceLayer: ResolvedGarmentLayer;
  side?: SleeveSide;
  transform: TshirtLayerTransform;
  alignOffset?: { x: number; y: number };
  bbox: PotraceSvgBBox | null;
}

function layerTransformStyle(
  t: TshirtLayerTransform,
  bbox?: PotraceSvgBBox | null,
  alignOffset?: { x: number; y: number },
  scaleFixedAnchor?: ScaleAnchor | null,
): CSSProperties {
  const { scaleX, scaleY } = resolveLayerScale(t);
  if (!t.x && !t.y && !t.rotation && scaleX === 1 && scaleY === 1 && !alignOffset?.x && !alignOffset?.y) return {};
  const alignX = alignOffset ? `${(alignOffset.x / TSHIRT_CANVAS) * 100}%` : null;
  const alignY = alignOffset ? `${(alignOffset.y / TSHIRT_CANVAS) * 100}%` : null;

  let originX = '50%';
  let originY = '50%';
  if (bbox) {
    if (scaleFixedAnchor) {
      const pt = anchorOriginPoint(bbox, scaleFixedAnchor);
      originX = `${(pt.x / TSHIRT_CANVAS) * 100}%`;
      originY = `${(pt.y / TSHIRT_CANVAS) * 100}%`;
    } else {
      originX = `${((bbox.minX + bbox.maxX) / 2 / TSHIRT_CANVAS) * 100}%`;
      originY = `${((bbox.minY + bbox.maxY) / 2 / TSHIRT_CANVAS) * 100}%`;
    }
  }

  return {
    transform:
      alignX != null && alignY != null
        ? `translate(${t.x}px, ${t.y}px) rotate(${t.rotation}deg) scale(${scaleX}, ${scaleY}) translate(${alignX}, ${alignY})`
        : `translate(${t.x}px, ${t.y}px) rotate(${t.rotation}deg) scale(${scaleX}, ${scaleY})`,
    transformOrigin: `${originX} ${originY}`,
  };
}

function bboxToPercentRect(bbox: PotraceSvgBBox): React.CSSProperties {
  return {
    left: `${(bbox.minX / TSHIRT_CANVAS) * 100}%`,
    top: `${(bbox.minY / TSHIRT_CANVAS) * 100}%`,
    width: `${((bbox.maxX - bbox.minX) / TSHIRT_CANVAS) * 100}%`,
    height: `${((bbox.maxY - bbox.minY) / TSHIRT_CANVAS) * 100}%`,
  };
}

function lightenHex(hex: string, amount = 0.32): string {
  const raw = hex.replace('#', '');
  if (raw.length !== 6) return hex;
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);
  const r = mix(parseInt(raw.slice(0, 2), 16));
  const g = mix(parseInt(raw.slice(2, 4), 16));
  const b = mix(parseInt(raw.slice(4, 6), 16));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function resolveLayerFill(
  layer: ResolvedGarmentLayer,
  fabricColor: string,
  bodyColor: string,
): string {
  if (layer.id === 'innerBackNeck' && !layer.fabricRegion?.hoodieColour) return layer.tint ?? bodyColor;
  if (layer.colorBinding === 'body') return bodyColor;
  if (layer.id === 'outline') return constructionColor(bodyColor);
  if (layer.kind === 'detail') return constructionColor(bodyColor, layer.tint ?? TSHIRT_DETAIL_COLOR);
  return layer.tint ?? (layer.fabricRegion?.hoodieColour ? hoodiePartColour(bodyColor, layer.fabricRegion.hoodieColour) : fabricColor);
}

function InlineSvg({
  paintMask,
  raw,
  fill,
  fabricColor,
  linework = false,
  regions,
  edgeSealWidth = 0,
  fabric,
  interior = false,
  textureIntensity = 40,
}: {
  fabric?: GarmentFabric;
  interior?: boolean;
  textureIntensity?: number;
  raw: string;
  paintMask?: string;
  fill: string;
  fabricColor?: string;
  linework?: boolean;
  regions?: { raw: string; color: string }[];
  /** Extra same-colour coverage under construction seams, in SVG user units. */
  edgeSealWidth?: number;
}) {
  const id = useId().replace(/:/g, '');
  const technical=useTechnicalDrawing();
  // Preserve every original asset path and collar join; normalize paint only.
  const source=raw;
  const fabricScanRevision = getFabricScanAssetRevision();
  // Fabric layers render with a fixed placeholder id and get this instance's id swapped in afterwards, so the
  // cached fabric and linework results are reused when the garment remounts (every Builder page switch).
  const markup = useMemo(
    () => inlineTshirtKeepMasks(linework ? renderConstructionSvg(raw, fabricColor ?? fill, fill, id, regions)
      : renderTexturedFabricSvg(source, fill, fabric, FABRIC_ID_TOKEN, interior, edgeSealWidth, textureIntensity)),
    [raw,source, fill, fabricColor, linework, regions, id, edgeSealWidth, fabric, interior, textureIntensity, fabricScanRevision],
  );
  const paintedMarkup = useMemo(() => {
    let painted = technical && !raw.includes('data-hem-fray')
      ? normalizeTechnicalSvg(markup, 1, linework ? 'outline' : 'construction', linework) : markup;
    if(!linework)painted=painted.replaceAll(FABRIC_ID_TOKEN,id);
    // Torn knit is dyed fabric, even when its source hem was a construction layer.
    // Reapply its parent fabric colour after linework normalization, never black ink.
    if(painted.includes('data-hem-loose-knit')||painted.includes('data-hem-edge-fibres')){
      const doc=new DOMParser().parseFromString(painted,'image/svg+xml');
      for(const path of doc.querySelectorAll<SVGElement>('[data-hem-loose-knit]')){path.setAttribute('fill',fabricColor??fill);path.style.fill=fabricColor??fill;}
      for(const path of doc.querySelectorAll<SVGElement>('[data-hem-edge-fibres] path')){path.setAttribute('stroke',fabricColor??fill);path.style.stroke=fabricColor??fill;}
      painted=new XMLSerializer().serializeToString(doc.documentElement);
    }
    if (!paintMask) return namespaceGarmentSvg(painted,id);
    const maskId = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + paintMask + '</svg>', 'image/svg+xml').querySelector('mask')?.id;
    return namespaceGarmentSvg(maskId ? painted.replace(/(<svg[^>]*>)/, '$1' + paintMask + '<g mask="url(#' + maskId + ')">')
      .replace(/<\/svg>\s*$/, '</g></svg>') : painted,id);
  }, [technical, raw, markup, linework, paintMask,fabricColor,fill,id]);

  return (
    <div
      className="pointer-events-none absolute inset-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: paintedMarkup }}
    />
  );
}

/** Base handle caps in px; `cqmin` scales them down on thin/small selection boxes. */
const SEL_HANDLE = {
  corner: 6,
  edgeLong: 10,
  edgeShort: 4,
  rotate: 16,
  stem: 10,
} as const;

function SelectionHandle({
  anchor,
  variant = 'corner',
  scaleAnchor = 'top-left',
  onPointerDown,
}: {
  anchor: CSSProperties;
  variant?: 'corner' | 'edge-h' | 'edge-v';
  scaleAnchor?: ScaleAnchor;
  onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>, fixedAnchor: ScaleAnchor) => void;
}) {
  const size: CSSProperties =
    variant === 'edge-h'
      ? {
          width: `min(${SEL_HANDLE.edgeLong}px, 42cqmin)`,
          height: `min(${SEL_HANDLE.edgeShort}px, 16cqmin)`,
        }
      : variant === 'edge-v'
        ? {
            width: `min(${SEL_HANDLE.edgeShort}px, 16cqmin)`,
            height: `min(${SEL_HANDLE.edgeLong}px, 42cqmin)`,
          }
        : {
            width: `min(${SEL_HANDLE.corner}px, 28cqmin)`,
            height: `min(${SEL_HANDLE.corner}px, 28cqmin)`,
          };

  const cursor =
    variant === 'edge-v' ? 'ew-resize' : variant === 'edge-h' ? 'ns-resize' : 'nwse-resize';

  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label="Scale"
      className={cn(
        'absolute rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]',
        onPointerDown ? 'pointer-events-auto' : 'pointer-events-none',
      )}
      style={{
        ...anchor,
        ...size,
        border: '1px solid rgba(0,0,0,0.2)',
        cursor: onPointerDown ? cursor : undefined,
      }}
      onPointerDown={
        onPointerDown
          ? (e) => {
              e.stopPropagation();
              onPointerDown(e, scaleAnchor);
            }
          : undefined
      }
    />
  );
}

function SelectionOutline({
  bbox,
  transform,
  alignOffset,
  scaleFixedAnchor,
  zIndex,
  onMove,
  onScale,
  onRotate,
}: {
  bbox: PotraceSvgBBox;
  transform: TshirtLayerTransform;
  alignOffset?: { x: number; y: number };
  scaleFixedAnchor?: ScaleAnchor | null;
  zIndex: number;
  onMove?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onScale?: (e: ReactPointerEvent<HTMLDivElement>, anchor: ScaleAnchor) => void;
  onRotate?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const rect = bboxToPercentRect(bbox);

  return (
    <div
      className="pointer-events-none absolute inset-0"
      data-tshirt-selection=""
      style={{ ...layerTransformStyle(transform, bbox, alignOffset, scaleFixedAnchor), zIndex }}
    >
      <div className="absolute [container-type:size]" style={rect}>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ outline: '1px solid rgba(91, 140, 245, 0.85)', outlineOffset: '-1px' }}
        />

        {onMove ? (
          <div
            className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing pointer-events-auto"
            onPointerDown={(e) => {
              e.stopPropagation();
              onMove(e);
            }}
          />
        ) : null}

        <SelectionHandle anchor={{ left: 0, top: 0, transform: 'translate(-50%, -50%)' }} scaleAnchor="bottom-right" onPointerDown={onScale} />
        <SelectionHandle anchor={{ right: 0, top: 0, transform: 'translate(50%, -50%)' }} scaleAnchor="bottom-left" onPointerDown={onScale} />
        <SelectionHandle anchor={{ left: 0, bottom: 0, transform: 'translate(-50%, 50%)' }} scaleAnchor="top-right" onPointerDown={onScale} />
        <SelectionHandle anchor={{ right: 0, bottom: 0, transform: 'translate(50%, 50%)' }} scaleAnchor="top-left" onPointerDown={onScale} />

        <SelectionHandle
          anchor={{ left: '50%', top: 0, transform: 'translate(-50%, -50%)' }}
          variant="edge-h"
          scaleAnchor="bottom"
          onPointerDown={onScale}
        />
        <SelectionHandle
          anchor={{ left: '50%', bottom: 0, transform: 'translate(-50%, 50%)' }}
          variant="edge-h"
          scaleAnchor="top"
          onPointerDown={onScale}
        />
        <SelectionHandle
          anchor={{ left: 0, top: '50%', transform: 'translate(-50%, -50%)' }}
          variant="edge-v"
          scaleAnchor="right"
          onPointerDown={onScale}
        />
        <SelectionHandle
          anchor={{ right: 0, top: '50%', transform: 'translate(50%, -50%)' }}
          variant="edge-v"
          scaleAnchor="left"
          onPointerDown={onScale}
        />

        {onRotate ? (
          <div className="pointer-events-none absolute left-1/2 top-full flex -translate-x-1/2 flex-col items-center">
            <div className="w-px bg-black/15" style={{ height: SEL_HANDLE.stem }} />
            <div
              role="button"
              tabIndex={-1}
              aria-label="Rotate"
              className="mt-0.5 cursor-grab rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] active:cursor-grabbing pointer-events-auto"
              style={{
                width: SEL_HANDLE.rotate,
                height: SEL_HANDLE.rotate,
                border: '1px solid rgba(0,0,0,0.2)',
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                onRotate(e);
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A panel cut away: the inside of the garment, shaded under the cut edge. */
function PanelOpening({ path, transform, colour, mask }: { path: string; transform: string; colour: string; mask: string }) {
  const id = useId().replace(/:/g, ''), image = `url("data:image/svg+xml,${encodeURIComponent(mask)}")`;
  return <div data-panel-opening="" data-panel-drawing="" className="pointer-events-none absolute inset-0" style={{ maskImage: image, WebkitMaskImage: image, maskSize: '100% 100%', WebkitMaskSize: '100% 100%', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat' }}>
    <svg viewBox="0 0 2048 2048" className="h-full w-full"><defs><clipPath id={id}><path d={path} clipRule="evenodd" /></clipPath><filter id={id + 's'} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13" /></filter></defs>
      <g transform={transform}><path d={path} fill={colour} fillRule="evenodd" /><g clipPath={`url(#${id})`}><path d={path} fill="none" stroke="#000" strokeWidth="34" strokeOpacity=".42" strokeLinejoin="round" filter={`url(#${id}s)`} transform="translate(0 5)" /></g></g>
    </svg>
  </div>;
}
function PreviewLayer({
  layer,
  layers,
  fabricColor,
  bodyColor,
  transform,
  bbox,
  alignOffset,
  clipSide,
  scaleFixedAnchor,
  layerId,
  garmentWash,
  washBounds,
  washTorso,
  detailView,
  canvasSize,
  openingCut,
  fabric,
  fabricAssignments,
  fabricTextureIntensity,
  interior,
  textureIntensity,
  technicalView,
  appearanceColor,
  partColors,
  materialParts,
  constructionPanels,
  panellingEditor,
  semanticPanels,
  panelInside,
}: {
  /** What shows where a panel has been cut away. */
  panelInside?: string;
  constructionPanels?: GarmentPanel[];
  panellingEditor?: GarmentPanellingEditor;
  semanticPanels?: PanelRegion[];
  partColors?: Partial<Record<string, string>>;
  materialParts: FabricPart[];
  technicalView?: boolean;
  appearanceColor?: string;
  fabricAssignments?: FabricAssignments;
  fabricTextureIntensity?: FabricTextureIntensity;
  textureIntensity?: number;
  fabric?: GarmentFabric;
  interior?: boolean;
  layer: ResolvedGarmentLayer;
  layers: ResolvedGarmentLayer[];
  fabricColor: string;
  bodyColor: string;
  transform: TshirtLayerTransform;
  bbox?: PotraceSvgBBox | null;
  alignOffset?: { x: number; y: number };
  clipSide?: SleeveSide;
  scaleFixedAnchor?: ScaleAnchor | null;
  layerId: string;
  garmentWash?: GarmentWash;
  washBounds?: WashBounds;
  washTorso?: WashBounds;
  detailView: 'front' | 'back';
  canvasSize: number;
  openingCut?: ReturnType<typeof constructOpenings>['removed'];
}) {
  const technicalDrawing=useTechnicalDrawing();
  const fill = appearanceColor ?? resolveLayerFill(layer, fabricColor, bodyColor);
  const registeredFabric = /data-(?:clean-sleeve-opening|live-hem-finish|shoulder-construction|raster-neck)=/.test(layer.svgRaw);
  const sealFabricEdge = technicalDrawing && layer.kind === 'solid'
    && !['neck', 'innerBackNeck'].includes(layer.id)
    && !/data-(?:distressed-hem|no-fabric-edge-seal)/.test(layer.svgRaw);
  const regions = useMemo(() => layers.filter(part => part.kind === 'solid' && !['base', 'outline', 'innerBackNeck'].includes(part.id))
    .flatMap(part => [{ raw: part.svgRaw, color: partColors?.[part.id] ?? resolveLayerFill(part, fabricColor, bodyColor) }, ...(part.colourPanels ?? []).map(panel => ({ raw: panel.svgRaw, color: partColors?.[panel.id] ?? panel.tint ?? partColors?.[part.id] ?? resolveLayerFill(part, fabricColor, bodyColor) }))]), [layers, fabricColor, bodyColor, partColors]);
  const washId = useId();
  const origin = bbox ? (scaleFixedAnchor ? anchorOriginPoint(bbox, scaleFixedAnchor) : { x: bbox.centerX, y: bbox.centerY }) : { x: 1024, y: 1024 };
  const scale = resolveLayerScale(transform);
  const placementTransform = new DOMMatrix().translate(origin.x + transform.x * 2048 / canvasSize, origin.y + transform.y * 2048 / canvasSize)
    .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY).translate((alignOffset?.x ?? 0) - origin.x, (alignOffset?.y ?? 0) - origin.y).inverse().toString();
  const washExterior = layer.washable !== false && !layer.fabricRegion?.interior &&
    !['outline', 'innerBackNeck', 'hoodLining', 'hoodInterior'].includes(layer.id);
  const finish = useMemo(() => washExterior && (!garmentWash||washAvailability(garmentWash.type,fabric?.composition??'').available) && washBounds && layer.kind === 'solid'
    ? washSvg(layer.svgRaw, fill, washBounds, layer.id, garmentWash, detailView, washId, placementTransform, washTorso) : '',
    [layer.svgRaw, layer.kind, layer.id, washExterior, fill, washBounds, washTorso, garmentWash, detailView, washId, placementTransform,fabric?.composition]);
  // Selection raises handles and hit targets only. Raising the fabric itself
  // covers its construction outline and stitches with the selected colour.
  const zIndex = layer.zIndex;
  const openingClipId = `${washId.replace(/:/g, '')}-opening`;
  const openingClip = useMemo(() => openingCut?.length ? openingLayerClip(openingCut, new DOMMatrix(placementTransform)) : '', [openingCut, placementTransform]);
  const layerPanellingEditor = panellingEditor && {
    ...panellingEditor,
    onCreateZip: (panelId: string, start: [number, number], end: [number, number]) => {
      const sourceToGarment = new DOMMatrix(placementTransform).inverse();
      const mappedStart = sourceToGarment.transformPoint(new DOMPoint(start[0], start[1]));
      const mappedEnd = sourceToGarment.transformPoint(new DOMPoint(end[0], end[1]));
      panellingEditor.onCreateZip(panelId, [mappedStart.x, mappedStart.y], [mappedEnd.x, mappedEnd.y]);
    },
  };

  return (
    <>
    <div
      className="pointer-events-none absolute inset-0 touch-none"
      style={{
        ...layerTransformStyle(transform, bbox, alignOffset, scaleFixedAnchor),
        zIndex,
      }}
      data-layer-id={layerId}
      ref={layer.closedSvg ? node => { if (node) (node as HTMLDivElement & { closedFabric?: string }).closedFabric = layer.closedSvg; } : undefined}
      data-closed-fabric={layer.closedSvg ? '' : undefined}
      data-opening-inside={layer.openingInside ? '' : undefined}
      data-fabric-id={fabric?.id}
      data-asset={layer.displayName}
    >
      {openingClip && <svg data-opening-live-part="" className="absolute h-0 w-0" aria-hidden><defs><clipPath id={openingClipId} clipPathUnits="objectBoundingBox"><path d={openingClip} transform="scale(0.00048828125)" clipRule="evenodd" /></clipPath></defs></svg>}
      <div className="absolute inset-0" data-opening-cut={openingClip ? layerId : undefined} style={openingClip ? { clipPath: `url(#${openingClipId})` } : undefined}>
      <div className="absolute inset-0"
        style={clipSide ? sleeveSideClipStyle(clipSide) : undefined}
      >
        <InlineSvg
          paintMask={layer.necklinePaintMask}
          raw={['neck','innerBackNeck'].includes(layer.id)&&!layer.svgRaw.includes('data-no-fabric-edge-seal')?layer.svgRaw.replace('<svg ','<svg data-no-fabric-edge-seal="true" '):layer.svgRaw}
          edgeSealWidth={sealFabricEdge ? (registeredFabric ? 6 : 36) : 0}
          fabric={fabric}
          interior={interior}
          textureIntensity={textureIntensity}
          fill={['outline', 'hoodFaceOutline', 'hoodFaceSeams'].includes(layer.id) ? '#141414' : fill}
          fabricColor={/^edgeWear(?:Fray|Knit)-/.test(layer.id)?hemWearColour(layer.id,partColors,bodyColor):bodyColor}
          linework={layer.id === 'outline' || layer.kind === 'detail'}
          regions={regions}
        />
        {semanticPanels?.filter(panel => panel.parentId === layerId && (panel.seamIds.length>0||panel.fillOverride)).map(panel => {
          if (panel.opening) return <PanelOpening key={panel.id} path={panel.path} transform={placementTransform} colour={panelInside ?? bodyColor} mask={layer.svgRaw} />;
          const panelPart=materialParts.find(part=>part.id===panel.id);
          const material=panelPart?resolvePartMaterial(fabricAssignments,panelPart,materialParts):undefined;
          const panelFabric=technicalView?undefined:material?.fabric??fabric;
          return <div key={panel.id} data-panel-drawing="" data-semantic-panel-fill={panel.id} data-fabric-id={panelFabric?.id} className="pointer-events-none absolute inset-0" style={{maskImage:`url("data:image/svg+xml,${encodeURIComponent(layer.svgRaw)}")`,WebkitMaskImage:`url("data:image/svg+xml,${encodeURIComponent(layer.svgRaw)}")`,maskSize:'100% 100%',WebkitMaskSize:'100% 100%',maskRepeat:'no-repeat',WebkitMaskRepeat:'no-repeat'}}>
            <InlineSvg raw={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path d="${fillStitchHoles(panel.path)}" transform="${placementTransform}" fill="#000000" fill-rule="evenodd"/></svg>`}
              fill={partColors?.[panel.id]??panel.fillOverride??fill} fabric={panelFabric} interior={material?.interior??interior} textureIntensity={partTextureIntensity(fabricTextureIntensity,panel.id)} fabricColor={bodyColor} />
          </div>;
        })}
        {layer.colourPanels?.map(panel => {
          const panelPart = materialParts.find(part => part.id === panel.id);
          const material = panelPart ? resolvePartMaterial(fabricAssignments, panelPart, materialParts) : undefined;
          const panelFabric = technicalView ? undefined : material?.fabric ?? fabric;
          return <div key={panel.id} data-colour-panel={panel.id} data-fabric-id={panelFabric?.id} className="pointer-events-none absolute inset-0"><InlineSvg raw={panel.svgRaw} fill={partColors?.[panel.id] ?? (panel.tint || fill)} fabricColor={bodyColor} fabric={panelFabric} interior={material?.interior ?? interior} textureIntensity={partTextureIntensity(fabricTextureIntensity, panel.id)} /></div>;
        })}
        {finish && <div className="pointer-events-none absolute inset-0 [&>svg]:h-full [&>svg]:w-full" aria-hidden dangerouslySetInnerHTML={{ __html: finish }} />}
        {layer.constructionSvg && <div className="absolute inset-0"><InlineSvg paintMask={layer.constructionMask} raw={layer.constructionSvg} fill="#141414" fabricColor={fill} linework regions={regions} /></div>}
        {layer.stitchSvg && <div className="absolute inset-0 [&_path:not([data-sewn-thread]_*)]:[stroke:var(--imported-thread)] [&_path:not([data-sewn-thread]_*)]:[stroke-width:var(--imported-thread-weight)] [&_path:not([data-sewn-thread]_*)]:[stroke-linejoin:round]" style={{ '--imported-thread': layer.stitchColor ?? '#b09c72', '--imported-thread-weight': Math.max(0, (layer.stitchWeight ?? 1) - 1) * 20 } as CSSProperties}><InlineSvg paintMask={layer.stitchMask} raw={layer.stitchSvg} fill={layer.stitchColor ?? '#b09c72'} fabricColor={fill} linework /></div>}
      </div>
      </div>
    </div>
    {(constructionPanels?.length || panellingEditor?.enabled) && layer.panellingClipSvgRaw && (
      <div
        className="pointer-events-none absolute inset-0 touch-none"
        data-panelling-overlay-layer={layerId}
        style={{
          ...layerTransformStyle(transform, bbox, alignOffset, scaleFixedAnchor),
          zIndex: 1000,
          ...(clipSide ? sleeveSideClipStyle(clipSide) : {}),
          ...(openingClip ? { clipPath: `url(#${openingClipId})` } : {}),
        }}
      >
        <GarmentPanelOverlay panels={constructionPanels ?? []} view={detailView} parentPartId={layerId}
          sourceSvgRaw={layer.panellingClipSvgRaw} editor={layerPanellingEditor} />
      </div>
    )}
    </>
  );
}

function LayerHitTarget({ layerId, displayName, raw, side, zIndexBase, bbox, transform, alignOffset, selected, hovered, onHover, onPointerDown, onMaterialDrop }: {
  layerId: string;
  displayName: string;
  raw: string;
  onMaterialDrop?: MaterialDropHandler;
  side?: SleeveSide;
  zIndexBase: number;
  bbox: PotraceSvgBBox;
  transform: TshirtLayerTransform;
  alignOffset?: { x: number; y: number };
  selected: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const { dragHovered, handlers } = useMaterialDrop(layerId, onMaterialDrop);
  const uid = useId().replace(/:/g, '');
  const markup = useMemo(() => renderTexturedFabricSvg(raw, 'transparent', undefined, 'selection-' + uid), [raw, uid]);
  return <><div className="pointer-events-none absolute inset-0" style={{ ...layerTransformStyle(transform, bbox, alignOffset), zIndex: 100 + zIndexBase * 2 }}>
    <div data-tshirt-hit-target={layerId} data-construction-region-hit={layerId} role="button" tabIndex={0}
      aria-label={`Select ${displayName}`} aria-pressed={selected}
      className="pointer-events-none absolute inset-0 cursor-pointer [&>svg]:h-full [&>svg]:w-full [&_path]:[pointer-events:fill] [&_polygon]:[pointer-events:fill] [&_rect]:[pointer-events:fill]"
      style={{ ...(side ? sleeveSideClipStyle(side) : undefined), }}
      {...handlers}
      data-material-highlight-active={selected || hovered || dragHovered ? true : undefined}
      data-selection-highlight={selected ? 'selected' : hovered || dragHovered ? 'hover' : undefined}
      onPointerMove={event => { if (event.pointerType !== 'touch') onHover(layerId); }}
      onPointerLeave={() => onHover(null)} onPointerCancel={() => onHover(null)} onPointerDown={onPointerDown}
      onKeyDown={event => { if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPointerDown(event as unknown as ReactPointerEvent<HTMLDivElement>); } }}
      dangerouslySetInnerHTML={{ __html: markup }} />
  </div>
    {(selected || hovered || dragHovered) && <div className="pointer-events-none absolute inset-0" style={{ ...layerTransformStyle(transform, bbox, alignOffset), zIndex: 230 }}>
      <LayerOutline raw={raw} selected={selected} style={side ? sleeveSideClipStyle(side) : undefined} /></div>}
  </>;
}

/** The button or snap of a drawn flap undoes it; the folded flap or the snap under it does it up again. */
function FlapTargets({ garment, view, onToggle }: { garment: ImportedGarment; view: 'front' | 'back'; onToggle: (id: string) => void }) {
  const { t } = useCerigaTranslation();
  return <>{drawnFlaps(garment, view).filter(flap => !garment.removedRegions?.includes(flap.id) && !garment.removedRegions?.includes(flap.part)).map(flap => {
    const open = Boolean(garment.openFlaps?.includes(flap.id)), r = flap.radius + 12, { x, y } = flap.at, label = t(open ? 'flap.close' : 'flap.open');
    return <HoodToggleTarget key={flap.id} path={`${open ? flap.turned : ''}M${x - r},${y}a${r},${r} 0 1 0 ${r * 2},0a${r},${r} 0 1 0 ${-r * 2},0Z`} down={open} onToggle={() => onToggle(flap.id)} label={label} hint={label} />;
  })}</>;
}
/** The hood itself is the switch: click it to put it up or down. Dragging over it still moves the canvas. */
function HoodToggleTarget({ path, down, onToggle, label, hint }: { path: string; down: boolean; onToggle: () => void; label?: string; hint?: string }) {
  const { t } = useCerigaTranslation();
  return <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{ zIndex: 176 }}>
    <path d={path} fillRule="evenodd" className="hood-toggle-target" style={{ pointerEvents: 'fill', cursor: 'pointer' }} role="button" tabIndex={0} aria-label={label ?? (down ? t('hoodCord.hoodUp') : t('hoodCord.hoodDown'))}
      {...{ title: hint ?? (down ? t('hoodCord.clickUp') : t('hoodCord.clickDown')) }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        // The canvas takes the pointer so it can be moved, so the release is watched on the window.
        const { clientX, clientY, pointerId } = event, stop = () => { window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', stop, true); };
        const up = (next: PointerEvent) => { if (next.pointerId !== pointerId) return; stop(); if (Math.hypot(next.clientX - clientX, next.clientY - clientY) < 5) onToggle(); };
        window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', stop, true);
      }}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggle(); } }} />
  </svg>;
}

function SeamPanelMaterialTarget({panel,selected,hovered,onHover,onSelect,onMaterialDrop}:{panel:PanelRegion;selected:boolean;hovered:boolean;onHover:(id:string|null)=>void;onSelect?:(id:string)=>void;onMaterialDrop?:MaterialDropHandler}){
 const {dragHovered,handlers}=useMaterialDrop(panel.id,onMaterialDrop);
 return <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{zIndex:175}}><path d={panel.path} className="seam-panel-material-target" fill="transparent" stroke="none" fillRule="evenodd" style={{pointerEvents:'fill',cursor:'pointer'}} data-tshirt-hit-target={panel.id} data-construction-region-hit={panel.id} data-material-highlight-active={selected||hovered||dragHovered?true:undefined} data-selection-highlight={selected?'selected':hovered||dragHovered?'hover':undefined} role="button" tabIndex={0} aria-label={'Select '+panel.label} aria-pressed={selected} {...handlers} onPointerMove={event=>{if(event.pointerType!=='touch')onHover(panel.id)}} onPointerLeave={()=>onHover(null)} onPointerCancel={()=>onHover(null)} onPointerDown={event=>{event.stopPropagation();onSelect?.(panel.id)}} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect?.(panel.id)}}}/>{(selected||hovered||dragHovered)&&<PartOutline d={panel.path} selected={selected}/>}</svg>;
}

function expandPreviewLayers(
  layers: ResolvedGarmentLayer[],
  layerTransforms: TshirtSvgPreviewProps['layerTransforms'],
  sleeveAssetId: string | undefined,
  hemAssetId: string | undefined,
  sleeveHemAlign: { left: { x: number; y: number }; right: { x: number; y: number } },
  garmentType: GarmentSvgGarmentType,
  importedGarment?: NonNullable<TshirtSvgPreviewProps['customAssetState']>['importedGarment'],
): ExpandedPreviewLayer[] {
  const config = getGarmentSvgConfig(garmentType);
  const expanded: ExpandedPreviewLayer[] = [];

  for (const layer of layers) {
    const fullBbox = garmentPreviewLayerBounds(layer, importedGarment);

    if (config.splitSleeves && layer.id === 'sleeves') {
      const { left, right } = splitPotraceSvgBBoxAtCenter(layer.svgRaw);
      if (left && isValidBBox(left)) {
        expanded.push({
          id: 'sleeveLeft',
          sourceLayer: layer,
          side: 'left',
          transform: mergeSleeveSideTransform('left', layerTransforms),
          bbox: left,
        });
      }
      if (right && isValidBBox(right)) {
        expanded.push({
          id: 'sleeveRight',
          sourceLayer: layer,
          side: 'right',
          transform: mergeSleeveSideTransform('right', layerTransforms),
          bbox: right,
        });
      }
      continue;
    }

    if (config.splitSleeveHems && layer.id === 'sleeveHem') {
      const { left, right } = splitPotraceSvgBBoxAtCenter(layer.svgRaw);
      if (left && isValidBBox(left)) {
        expanded.push({
          id: 'sleeveHemLeft',
          sourceLayer: layer,
          side: 'left',
          transform: mergeSleeveHemSideTransform('left', sleeveAssetId, hemAssetId, layerTransforms),
          alignOffset: sleeveHemAlign.left,
          bbox: left,
        });
      }
      if (right && isValidBBox(right)) {
        expanded.push({
          id: 'sleeveHemRight',
          sourceLayer: layer,
          side: 'right',
          transform: mergeSleeveHemSideTransform('right', sleeveAssetId, hemAssetId, layerTransforms),
          alignOffset: sleeveHemAlign.right,
          bbox: right,
        });
      }
      continue;
    }

    expanded.push({
      id: layer.id,
      sourceLayer: layer,
      transform: mergeTransform(layer.transformLayerId ?? layer.id, layerTransforms),
      bbox: fullBbox,
    });
  }

  return expanded;
}

function buildLayerLayouts(
  layers: ResolvedGarmentLayer[],
  layerTransforms: TshirtSvgPreviewProps['layerTransforms'],
  sleeveAssetId: string | undefined,
  hemAssetId: string | undefined,
  sleeveHemAlign: { left: { x: number; y: number }; right: { x: number; y: number } },
  garmentType: GarmentSvgGarmentType,
  importedGarment?: NonNullable<TshirtSvgPreviewProps['customAssetState']>['importedGarment'],
) {
  return expandPreviewLayers(
    layers,
    layerTransforms,
    sleeveAssetId,
    hemAssetId,
    sleeveHemAlign,
    garmentType,
    importedGarment,
  );
}

/** The garment only redraws when its own data changes, not on every artwork edit. */
export function TshirtSvgPreview(props: TshirtSvgPreviewProps) {
  return <MemoTshirtSvgPreview {...useStableHandlers(props)} />;
}
const MemoTshirtSvgPreview = memo(TshirtSvgPreviewView, (previous, next) => {
  return samePreviewProps(previous as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
});
function TshirtSvgPreviewView({
  constructionPanels,
  panellingEditor,
  fabricAssignments,
  fabricTextureIntensity,
  canvasOverlay,
  renderPanellingOverlay,
  semanticPanels,
  savedPanelling,
  garmentWash,
  showWash = true,
  washTool,
  fadeEditor,
  stitchLineTools,
  onWashToolChange,
  onWashChange,
  garmentType,
  color,
  selection: chosenSelection,
  neckTrimColor,
  sleeveTrimColor,
  cuffTrimColor,
  pocketTrimColor,
  stitchingColor,
  partColors,
  tshirtHemStyles,
  neckFinish: chosenNeckFinish,
  tshirtStitching,
  stitchEditor,
  hemEditor,
  garmentDetails = [],
  garmentLabels = [],
  labelReferenceWidthMm,
  labelEditor,
  detailView = 'front',
  selectedDetailId,
  onDetailSelect,
  onDetailsChange,
  onDetailBoundsChange,
  renderMeasurements,
  onBuiltinDetailsChange,
  detailEditor,
  layerTransforms: builtinLayerTransforms,
  onLayerTransformChange,
  partFocus,
  showSelectionHint=true,
  materialHighlightIds=[],
  selectedLayerId = null,
  selectionContext,
  onSelectedLayerChange,
  onHoodToggle,
  onFlapToggle,
  liveCanvasScale = 1,
  className,
  fit,
  customCollar,
  customCollars,
  customAssetState: givenAssetState,
  creationEditing = false,
  technicalView = false,
  regularConstruction = true,
  onMaterialDrop,
  onCustomAssetTransformChange,
  onCustomCollarEditsChange,
  onCustomAssetCanvasSizeChange,
  onRegistrationLayersChange,
}: TshirtSvgPreviewProps) {
  // An uploaded product is drawn to its measurements; the saved drawing stays as it was made.
  const customAssetState=useMemo(()=>shapedState(givenAssetState),[givenAssetState]);
  const previewInstance=useId();
  const inheritedTechnical=useTechnicalDrawing();
  // Traced ribbed neckbands have ragged ribs in the ink, so the band starts smooth and its ribs are drawn again, edge to edge.
  const ribWidths = fabricAssignments?.ribWidths;
  const tankRibbedAgain = chosenSelection?.base === TANK_PRESET && !customAssetState?.importedGarment && (chosenSelection.tankNeckFinish ?? 'rib') === 'rib';
  const selection = useMemo(() => tankRibbedAgain ? { ...chosenSelection, tankNeckFinish: 'self' } : chosenSelection, [chosenSelection, tankRibbedAgain]);
  const regularSleeveCleanup=selection?.base!==TANK_PRESET&&regularConstruction&&garmentType==='tshirt'&&fit==='regular'&&(!customAssetState?.shoulderConstruction||customAssetState.shoulderConstruction==='set-in');
  const regularCleanup=regularSleeveCleanup&&detailView==='front';
  // Every T-shirt consumer uses the same SVG pipeline; explicit false is reserved for the comparison proof.
  const technical=inheritedTechnical??(garmentType==='tshirt');
  const [, setFabricScanRevision] = useState(0);
  const [washDraft, setWashDraft] = useState<GarmentWash | null>(null);
  const [openingDraft, setOpeningDraft] = useState<GarmentDetail | null>(null);
  const [collarContourRevision, setCollarContourRevision] = useState(0);
  const [collarContourError, setCollarContourError] = useState(false);
  const openingClipPrefix = useId().replace(/:/g, '');
  useEffect(() => setWashDraft(null), [garmentWash, detailView, Boolean(washTool)]);
  const washEditable = Boolean(washTool && onWashChange && garmentWash?.type !== 'none');
  const gestureRef = useRef<{
    layerId: string;
    storageId: string;
    pointerId: number;
    startX: number;
    startY: number;
    origin: TshirtLayerTransform;
    bbox: PotraceSvgBBox;
    mode: GestureMode;
    scaleAnchor?: ScaleAnchor;
  } | null>(null);

  const [gestureLayerId, setGestureLayerId] = useState<string | null>(null);
  const [activeScaleAnchor, setActiveScaleAnchor] = useState<ScaleAnchor | null>(null);
  const [scaleGestureStorageId, setScaleGestureStorageId] = useState<string | null>(null);
  const [scaleGestureOrigin, setScaleGestureOrigin] = useState<TshirtLayerTransform | null>(null);
  const [scaleGestureBbox, setScaleGestureBbox] = useState<PotraceSvgBBox | null>(null);
  const [scaleDragDelta, setScaleDragDelta] = useState({ dx: 0, dy: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState(TSHIRT_CANVAS);
  const layerTransforms = useMemo(() => customAssetTransforms(customAssetState ?? {}, garmentType, fit ?? 'slim', detailView ?? 'front', builtinLayerTransforms, canvasSize),
    [customAssetState, garmentType, fit, detailView, builtinLayerTransforms, canvasSize]);
  useEffect(() => { onCustomAssetCanvasSizeChange?.(canvasSize); }, [canvasSize, onCustomAssetCanvasSizeChange]);
  const customEditableIds = creationEditing && onCustomAssetTransformChange ? activeCustomAssets(customAssetState ?? {}, garmentType, fit ?? 'slim', detailView)
    .filter(item => item.definition.category !== 'pocket').map(item => item.definition.registration.layerId) : [];
  const hasRegisteredParts=activeCustomAssets(customAssetState??{},garmentType,fit??'slim',detailView).some(item=>item.definition.category!=='pocket');

  const fabricColor = color || '#5C7FB6';
  const threadFade = showWash ? garmentWash?.threadFade ?? 0 : 0;
  const bodyColor = partColors?.base ?? fabricColor;
  const editable = (!renderPanellingOverlay || Boolean(onMaterialDrop)) && Boolean(onSelectedLayerChange) && !washEditable && !labelEditor && !stitchEditor;
  const garmentAssetRevision = getGarmentAssetRevision();
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);
  const hoodieMaterialSelection = (selection?.base === TANK_PRESET || garmentType === 'hoodie' || garmentType === 'trousers' && selection?.base === 'studio-sweatpants:performance') && Boolean(onMaterialDrop);

  const [visibleSurfaces,setVisibleSurfaces]=useState<BoundaryLoop[]>([]);
  const receiveVisibleSurfaces=useCallback((next:BoundaryLoop[])=>setVisibleSurfaces(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next),[]);
  const bodyHitSvg=useMemo(()=>{const loops=visibleSurfaces.filter(loop=>loop.surfaceId==='base');return loops.length?'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000000"><path fill-rule="evenodd" d="'+loops.map(loop=>'M'+loop.points.map(p=>p.x+','+p.y).join('L')+'Z').join('')+'"/></g></svg>':undefined},[visibleSurfaces]);
  useEffect(() => setHoveredLayerId(null), [selectedLayerId, selectionContext, detailView, editable]);
  useEffect(() => {
    const clearHover = () => setHoveredLayerId(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearHover();
      onSelectedLayerChange?.(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', clearHover);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', clearHover);
    };
  }, [onSelectedLayerChange]);

  const structuralHemKey=JSON.stringify(tshirtHemStyles,(key,value)=>['distressAmount','distressDepth','frayAmount','distressSeed'].includes(key)?undefined:value);
  const tankTop=chosenSelection?.base===TANK_PRESET;
  const nativeTshirt = garmentType === 'tshirt' && !tankTop && !customAssetState?.importedGarment;
  const crewneck = garmentType === 'hoodie' && !customAssetState?.importedGarment && selection?.hoodieStyle === 'crewneck';
  const ribbedAgain = tankRibbedAgain || (nativeTshirt || crewneck) && !customCollar && (chosenNeckFinish ?? 'ribbed') === 'ribbed' && !/polo/i.test(getGarmentAsset(selection?.Neck ?? '')?.displayName ?? '');
  const neckFinish = ribbedAgain && !tankRibbedAgain ? 'clean' : chosenNeckFinish;
  const selectedSvgIds = useMemo(() => nativeTshirt
    ? Object.values(applyGarmentSelectionLinks('tshirt', selection, fit))
    : customAssetState?.importedGarment ? [] : tankTop ? [TANK_PRESET]
    : garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck' ? [selection.base ?? '', 'crewneck'] : [],
  [nativeTshirt, tankTop, garmentType, selection, fit, customAssetState?.importedGarment]);
  const catalogueReady = garmentSvgAssetsReady(selectedSvgIds);
  useEffect(() => {
    if (catalogueReady) return;
    let active = true;
    void preloadGarmentSvgAssets(selectedSvgIds).then(() => {
      if (active) setCollarContourRevision(revision => revision + 1);
    }).catch(error => {
      if (active) console.error('Could not load the T-shirt drawing.', error);
    });
    return () => { active = false; };
  }, [catalogueReady, selectedSvgIds]);
  const structuralHemStyles=useMemo(()=>structuralHemKey?JSON.parse(structuralHemKey) as TshirtHemStyles:undefined,[structuralHemKey]);
  const usesDraftDimensions=tankTop||selection?.base==='studio-sweatpants:performance';
  const tankMeasurements=usesDraftDimensions?customAssetState?.measurements:undefined;
  const tankGrading=usesDraftDimensions?customAssetState?.measurementGrading:undefined;
  // While a zip on an AI-made garment is being dragged, the fabric around it follows.
  const zipDraft=openingDraft??detailEditor?.draft;
  const heldZip=useRef<GarmentDetail|null>(null);
  // A zip that cuts the cloth itself only needs its drawn version lifted off once; the cut does the rest.
  const sameHold=(held:GarmentDetail|null)=>Boolean(held&&zipDraft&&held.id===zipDraft.id&&!zipDraft.opening?.rails&&isZipAsDrawn(held)===isZipAsDrawn(zipDraft)&&isRowAsDrawn(held)===isRowAsDrawn(zipDraft)&&Boolean(held.hidden)===Boolean(zipDraft.hidden));
  if(!zipDraft?.zipDrawing&&!zipDraft?.buttonParts)heldZip.current=null;else if(!sameHold(heldZip.current))heldZip.current=zipDraft;
  const slidingZip=heldZip.current;
  // Measurements and seam surfaces wait until the zip is let go.
  // The hood opening draws in while its cord is being pulled.
  const heldCord=garmentType==='hoodie'&&zipDraft?.type==='drawstring'?zipDraft:undefined;
  const slidingCord=useMemo(()=>heldCord,[heldCord?.id,heldCord?Math.round(cordPull(heldCord.hoodieTrim)*14):0]);
  const zipSliding=Boolean(slidingZip||slidingCord);
  // Details sit on top of a built-in T-shirt; changing one never redraws the shirt itself.
  const plainTshirt=nativeTshirt&&!customAssetState?.importedGarment;
  const drawnDetails=useMemo(()=>slidingCord?customAssetState?.garmentDetails?.map(detail=>detail.id===slidingCord.id?slidingCord:detail):slidingZip?customAssetState?.garmentDetails?.map(detail=>detail.id===slidingZip.id?slidingZip:detail):plainTshirt?undefined:customAssetState?.garmentDetails,[plainTshirt?undefined:customAssetState?.garmentDetails,slidingZip,slidingCord]);
  // T-shirts and hoodies follow their numbers; tanks and joggers already draft from them.
  const followsNumbers=!customAssetState?.importedGarment&&(garmentType==='hoodie'||nativeTshirt);
  const numberPresets=useMemo(()=>garmentType==='hoodie'?hoodieMeasurementPresets(selection??{}):tshirtMeasurementPresets(selection,fit||'regular'),[garmentType,fit,selection,catalogueReady]);
  const wantedShape=followsNumbers?measuredShape(customAssetState,numberPresets):ORIGINAL_SHAPE;
  const garmentShape=useMemo(()=>wantedShape,[wantedShape.width,wantedShape.length,wantedShape.hem,wantedShape.sleeve]);
  const drawnCrop=followsNumbers&&garmentType==='hoodie'?measuredCrop(customAssetState,numberPresets):customAssetState?.torsoCrop;
  const structuralCustomAssetState=useMemo(()=>customAssetState?{torsoCrop:drawnCrop,shoulderConstruction:customAssetState.shoulderConstruction,importedGarment:customAssetState.importedGarment,garmentDetails:drawnDetails,customAssets:customAssetState.customAssets,customAssetInstances:customAssetState.customAssetInstances,customSleevesLinked:customAssetState.customSleevesLinked,customAssetAspectLocked:customAssetState.customAssetAspectLocked,removedUploadPanels:customAssetState.removedUploadPanels,measurements:tankMeasurements,measurementGrading:tankGrading}:undefined,[tankMeasurements,tankGrading,drawnCrop,customAssetState?.shoulderConstruction,customAssetState?.importedGarment,drawnDetails,customAssetState?.customAssets,customAssetState?.customAssetInstances,customAssetState?.customSleevesLinked,customAssetState?.customAssetAspectLocked,customAssetState?.removedUploadPanels]);
  // Native tees are cleaned first and registered uploads are attached to the finished drawing (see resolvedLayers).
  const uploadedThread=tshirtStitching?.global?.color||stitchingColor||'#B0B0B0';
  const attachPartsLast=nativeTshirt&&hasRegisteredParts;
  const sourceCustomAssetState=useMemo(()=>attachPartsLast&&structuralCustomAssetState?{...structuralCustomAssetState,customAssetInstances:undefined}:structuralCustomAssetState,[attachPartsLast,structuralCustomAssetState]);
  const sourceResolvedLayers = useMemo(() => {if (!catalogueReady) return [];const result=resolveGarmentLayers({
        garmentType,
        view: detailView,
        selection,
        neckTrimColor,
        sleeveTrimColor,
        cuffTrimColor,
        pocketTrimColor,
        stitchingColor,
        partColors,
        tshirtHemStyles:structuralHemStyles,
        neckFinish,
        fit,
        customCollar,
        customCollars,
        customAssetState:sourceCustomAssetState,
      });const joined=regularSleeveCleanup?withRegularConstruction(result):result;return joined;}, [catalogueReady,technical,regularSleeveCleanup,garmentType, detailView, selection, neckTrimColor, sleeveTrimColor, cuffTrimColor,
    pocketTrimColor, stitchingColor, partColors, structuralHemStyles, neckFinish, fit, customCollar,
    customCollars, sourceCustomAssetState, collarContourRevision, garmentAssetRevision]);
  const preparedLayers=useMemo(()=>{
    return technical&&garmentType==='tshirt'&&!tankTop&&!customAssetState?.importedGarment?withTshirtSurfaceQuality(sourceResolvedLayers,fit,neckFinish,detailView,structuralHemStyles):sourceResolvedLayers;
  },[tankTop,technical,garmentType,customAssetState?.importedGarment,sourceResolvedLayers,fit,neckFinish,detailView,structuralHemStyles]);
  const lastReadyDrawing=useRef<ResolvedGarmentLayer[]>([]);
  const sleevePackFit = nativeTshirt ? resolveGarmentPackFit('tshirt', fit) ?? 'slim' : '';
  const sleevePackVariant = nativeTshirt
    ? tshirtSleeveVariant(getGarmentAsset(selection?.['Sleeve length'] ?? '')?.displayName ?? '')
    : undefined;
  const unshapedLayers=useMemo(()=>{
    // Keep the last drawing up while a tank or crewneck collar loads.
    if(!nativeTshirt&&!catalogueReady)return lastReadyDrawing.current;
    if(tankTop)return preparedLayers;
    const selectedNeck=getGarmentAsset(selection?.Neck??'');
    const awaitsTrace=garmentType==='tshirt'&&!customAssetState?.importedGarment&&tshirtNeckPackKind(selectedNeck?.displayName??sourceResolvedLayers.find(l=>l.id==='neck')?.displayName??'')&&!sourceResolvedLayers.some(l=>l.svgRaw.includes('data-raster-neck="true"'));
    // Keep the last complete traced drawing on screen until all new neck parts are ready.
    // Never publish the legacy fallback between the selection change and the async asset load.
    if((nativeTshirt && (!catalogueReady || !sourceResolvedLayers.some(layer => layer.id === 'base' && layer.kind === 'solid')))
      || awaitsTrace || !tshirtSleeveAssetsReady(sleevePackFit, sleevePackVariant)
      ||(nativeTshirt&&fit==='oversized'&&!sourceResolvedLayers.some(l=>l.svgRaw.includes('data-oversized-reference'))))return lastReadyDrawing.current;
    let ready = preparedLayers;
    if (garmentType === 'tshirt' && !customAssetState?.importedGarment) {
      ready = withTorsoCrop(withCleanSleeveOpenings(withRoundedShoulderCaps(ready)), customAssetState?.torsoCrop);
      ready = refreshCroppedTshirtHem(ready, tshirtHemStyles);
      ready = refreshRawTshirtCuffs(ready, tshirtHemStyles);
      ready = withDistressedHem(ready, tshirtHemStyles);
      ready = withTshirtCasing(ready, tshirtHemStyles, detailView === 'front');
      ready = registerTshirtBottomHem(ready);
      ready = withoutBodyHemFoldInk(ready, tshirtHemStyles);
      if (neckFinish === 'raw' && !/polo/i.test(selectedNeck?.displayName ?? ready.find(layer => layer.id === 'neck')?.displayName ?? '')) {
        const bodyZ = ready.find(layer => layer.id === 'base')?.zIndex ?? 10;
        ready = ready.map(layer => {
          if (layer.id === 'innerBackNeck') return { ...layer, zIndex: bodyZ - 1, tint: lightenHex(bodyColor, .095) };
          if (layer.id !== 'base' || ![layer.svgRaw, layer.panellingClipSvgRaw].some(raw => raw?.includes('data-neck-support'))) return layer;
          const removeBacking = (raw: string) => raw.replace(/<g\b[^>]*data-neck-support="true"[^>]*>[\s\S]*?<\/g>/g, '');
          return { ...layer, svgRaw: removeBacking(layer.svgRaw),
            panellingClipSvgRaw: layer.panellingClipSvgRaw && removeBacking(layer.panellingClipSvgRaw) };
        });
      }
    }
    const rawOpening = neckFinish === 'raw' && !ready.some(layer => layer.id === 'neck');
    const neckKind=tshirtNeckPackKind(ready.find(layer=>layer.id==='neck')?.displayName??'');
    // Only the ragged ribbed drawing doubles its upper edge; the smooth one is right as it is.
    const cleanUpperNeck=detailView==='front'&&!ribbedAgain&&((fit==='slim'&&neckKind==='thincrew')||
      ((fit==='regular'||fit==='oversized')&&(neckKind==='scoop'||neckKind==='polo')));
    const owned=garmentType==='tshirt'&&!rawOpening&&!customAssetState?.importedGarment&&(technical||['slim','regular','boxy','oversized'].includes(fit??''))?withGarmentOutlineOwnership(ready,cleanUpperNeck):ready;
    return owned;
  },[tankTop,catalogueReady,technical,garmentType,nativeTshirt,sleevePackFit,sleevePackVariant,customAssetState?.importedGarment,preparedLayers,sourceResolvedLayers,fit,neckFinish,ribbedAgain,detailView,selection,tshirtHemStyles,customAssetState?.torsoCrop,bodyColor]);
  // The last step, on its own, so a new number only reshapes the finished drawing.
  const widthPercent=measuredWidthPercent(customAssetState,garmentShape);
  const nativeLayers=useMemo(()=>followsNumbers
    ?withVisualGarmentWidth(withMeasuredShape(unshapedLayers,garmentType==='hoodie'?{...garmentShape,length:1}:garmentShape),widthPercent):unshapedLayers,
    [followsNumbers,garmentType,garmentShape,widthPercent,unshapedLayers]);
  useLayoutEffect(() => {
    if (nativeTshirt || catalogueReady) lastReadyDrawing.current = unshapedLayers;
  }, [nativeTshirt, catalogueReady, unshapedLayers]);
  useEffect(() => { if (!zipSliding) onRegistrationLayersChange?.(nativeLayers); }, [nativeLayers, onRegistrationLayersChange, zipSliding]);
  const drawnLayers=useMemo(()=>attachPartsLast&&structuralCustomAssetState
    ? withHemEdgeWear(attachRegisteredParts(nativeLayers,structuralCustomAssetState,garmentType,fit??'slim',detailView,tshirtHemStyles,uploadedThread),tshirtHemStyles):withHemEdgeWear(nativeLayers,tshirtHemStyles),
    [attachPartsLast,nativeLayers,structuralCustomAssetState,garmentType,fit,detailView,tshirtHemStyles,uploadedThread]);
  const resolvedLayers=useMemo(()=>{
    if(customAssetState?.importedGarment||!ribWidths&&!ribbedAgain)return drawnLayers;
    const widths=ribbedAgain?{...ribWidths,neck:ribWidths?.neck??NECK_RIB_PITCH}:ribWidths!;
    const hems=nativeTshirt?drawnLayers.filter(layer=>/Hem/.test(layer.id)&&resolveHemSettings(tshirtHemStyles,layer.id).finish==='ribbed').map(layer=>layer.id):[];
    return withRibWidths(withPresetRibs(drawnLayers,widths,ribbedAgain,hems),widths);
  },[customAssetState?.importedGarment,drawnLayers,ribWidths,nativeTshirt,ribbedAgain,tshirtHemStyles]);
  // Ribs drawn on the garment replace the rib fabric once they have their own width.
  const ribsDrawn=useMemo(()=>ribWidths&&!customAssetState?.importedGarment?drawnRibParts(resolvedLayers):undefined,[ribWidths,customAssetState?.importedGarment,resolvedLayers]);
  useEffect(() => {
    if (tshirtSleeveAssetsReady(sleevePackFit, sleevePackVariant)) return;
    let active = true;
    void preloadTshirtSleeveAssets(sleevePackFit, sleevePackVariant).then(() => {
      if (active) setCollarContourRevision(revision => revision + 1);
    }).catch(error => {
      if (active) console.error('Could not load the T-shirt sleeve drawing.', error);
    });
    return () => { active = false; };
  }, [sleevePackFit, sleevePackVariant]);
  useEffect(() => {
    let active = true;
    // An uploaded garment brings its own neck and never gets the oversized T-shirt drawing awaited below.
    if (tankTop || customAssetState?.importedGarment) return;
    void (async () => {
      if (garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck') {
        const { label } = hoodieNeckline(selection.hoodieNeckline);
        const finish = neckFinish === 'raw' && /polo/i.test(label) ? 'clean' : neckFinish ?? 'ribbed';
        return preloadTshirtNeckPack('regular', label, detailView, finish);
      }
      const packNeck = getGarmentAsset(selection?.Neck??'') ?? sourceResolvedLayers.find(layer => layer.id === 'neck');
      if (garmentType === 'tshirt' && packNeck && tshirtNeckPackKind(packNeck.displayName)) {
        return preloadTshirtNeckPack(resolveGarmentPackFit(garmentType, fit) ?? 'slim', packNeck.displayName,
          detailView === 'back' ? 'back' : 'front', neckFinish==='raw'&&/polo/i.test(packNeck.displayName)?'clean':neckFinish ?? 'ribbed');
      }
      let prepared = await prepareTshirtCollarContours(sourceResolvedLayers);
      if (garmentType === 'tshirt' && (detailView === 'back' || neckFinish === 'clean' || neckFinish === 'raw')) {
        const neck = sourceResolvedLayers.find(layer => layer.id === 'neck');
        const outline = sourceResolvedLayers.find(layer => layer.id === 'outline');
        if (neck && outline) {
          const bounds = getPotraceSvgBBoxFast(neck.svgRaw);
          if (bounds) {
            const halfWidth = (bounds.maxX - bounds.minX) / 2;
            await prepareRearCollarProfile(neck, 1024 - halfWidth, 1024 + halfWidth, outline);
            prepared = true;
          }
        }
      }
      if (garmentType === 'tshirt' && neckFinish && neckFinish !== 'ribbed') {
        prepared = await prepareTshirtNeckFinish(sourceResolvedLayers, neckFinish) || prepared;
      }
      return prepared;
    })().then(prepared => {
      if (active && (prepared || (garmentType==='tshirt'&&fit==='oversized'&&!sourceResolvedLayers.some(l=>l.svgRaw.includes('data-oversized-reference'))))) {
        setCollarContourError(false);
        setCollarContourRevision(revision => revision + 1);
      }
    }).catch(error => {
      if (!active) return;
      console.error('T-shirt collar contour preparation failed.', error);
      setCollarContourError(true);
    });
    return () => { active = false; };
  }, [tankTop, Boolean(customAssetState?.importedGarment), sourceResolvedLayers, garmentType, detailView, neckFinish, fit, selection?.hoodieStyle, selection?.hoodieNeckline]);
  const layers = useMemo(
    () => constructionPanels?.length || panellingEditor?.enabled
      ? applyGarmentPanels(resolvedLayers, constructionPanels ?? [], detailView)
      : resolvedLayers,
    [resolvedLayers, constructionPanels, detailView, panellingEditor?.enabled],
  );

  const imported = customAssetState?.importedGarment;
  const constructionRegions = imported?.manifest[detailView === 'back' ? 'backView' : 'frontView']?.constructionRegions
    ?? (imported?.manifest.view === detailView ? imported.constructionRegions : undefined);
  const semanticRegionIds = new Set(constructionRegions?.regions.map(region => region.id));
  const replacedZipParts = new Set(layers.some(layer => layer.shownPath) ? constructionRegions?.regions.filter(region => region.view === detailView && !layers.some(layer => layer.id === region.id)).map(region => region.id) : []);
  // Pockets, cords and other sewn-on pieces of an imported garment move and resize like Builder parts.
  const importedMovableIds = useMemo(() => imported && constructionRegions && onLayerTransformChange
    ? (() => { const plan = importedRegionPlan(constructionRegions.regions, imported.removedRegions); return plan.movable.filter(region => !plan.attachedTo.has(region.id)).map(region => region.id); })() : [],
  [imported, constructionRegions, onLayerTransformChange]);
  const semanticInkIds = new Set(imported?.parts.filter(part => part.structuralRole === 'source-ink').map(part => part.id));
  const fabricParts = useMemo(() => new Map(withPanellingFabricParts(fabricPartsFromLayers(imported
    ? [...importedGarmentLayers(imported, 'front'), ...importedGarmentLayers(imported, 'back')]
    : layers, garmentType),semanticPanels??[]).map(part => [part.id, part])), [layers, garmentType, imported,semanticPanels]);
  const fabricScanSurfaces = useMemo(() => {
    const parts = [...fabricParts.values()];
    const surfaces = new Map<string, { fabric: GarmentFabric; interior: boolean }>();
    for (const part of parts) {
      const { fabric, interior } = resolvePartMaterial(fabricAssignments, part, parts);
      if (fabric) surfaces.set(`${fabric.id}:${interior ? 'reverse' : 'face'}`, { fabric, interior });
    }
    return [...surfaces.values()];
  }, [fabricAssignments, fabricParts]);
  useEffect(() => {
    if (!fabricScanSurfaces.length) return;
    let active = true;
    void preloadFabricScanSurfaces(fabricScanSurfaces).then(() => {
      if (active) setFabricScanRevision(revision => revision + 1);
    }).catch(error => {
      if (!active) return;
      console.error('Could not load assigned fabric texture maps.', error);
      toast.error('Could not load one or more fabric texture maps.');
    });
    return () => { active = false; };
  }, [fabricScanSurfaces]);
  const garmentConfig = getGarmentSvgConfig(garmentType);
  const washBounds = useMemo(() => garmentPreviewBounds(
    layers.filter(layer => layer.kind === 'solid' && !['outline', 'innerBackNeck'].includes(layer.id))
      .map(layer => garmentPreviewLayerBounds(layer, customAssetState?.importedGarment)),
  ), [layers, customAssetState?.importedGarment]);
  // Centre, shoulder and hem fades sit on the body panel itself, not the box around hood, sleeves or straps.
  const washTorso = useMemo(() => {
    const body = layers.filter(layer => layer.kind === 'solid' && (layer.id === 'base' || layer.id === 'bodyHem'));
    return garmentPreviewBounds(body.map(layer => customAssetState?.importedGarment ? garmentPreviewLayerBounds(layer, customAssetState.importedGarment) : measuredLayerBounds(layer.svgRaw) ?? garmentPreviewLayerBounds(layer))) ?? washBounds;
  }, [layers, customAssetState?.importedGarment, washBounds]);
  const sleeveLayer = layers.find((layer) => layer.id === 'sleeves');
  const sleeveHemLayer = layers.find((layer) => layer.id === 'sleeveHem');

  const sleeveHemAlign = useMemo(() => {
    if (!garmentConfig.splitSleeveHems || !sleeveLayer || !sleeveHemLayer) {
      return { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
    }
    const sleeveAssetId = sleeveLayer.assetId;
    const hemAssetId = sleeveHemLayer.assetId;
    return {
      left: resolveCuffAlignOffset(
        computeSleeveHemAlignOffsetForSide(sleeveLayer.svgRaw, sleeveHemLayer.svgRaw, 'left'),
        sleeveAssetId,
        hemAssetId,
        'left',
      ),
      right: resolveCuffAlignOffset(
        computeSleeveHemAlignOffsetForSide(sleeveLayer.svgRaw, sleeveHemLayer.svgRaw, 'right'),
        sleeveAssetId,
        hemAssetId,
        'right',
      ),
    };
  }, [garmentConfig.splitSleeveHems, sleeveLayer?.assetId, sleeveHemLayer?.assetId, sleeveLayer?.svgRaw, sleeveHemLayer?.svgRaw]);

  const layerLayouts = useMemo(() =>
    buildLayerLayouts(
      layers,
      layerTransforms,
      sleeveLayer?.assetId,
      sleeveHemLayer?.assetId,
      sleeveHemAlign,
      garmentType,
      customAssetState?.importedGarment,
    ),
    [layers, layerTransforms, sleeveHemAlign, sleeveLayer?.assetId, sleeveHemLayer?.assetId, garmentType, customAssetState?.importedGarment],
  );

  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const updateSize = () => {
      const size = el.clientWidth;
      if (size > 0) setCanvasSize(size);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hitTargets = useMemo(
    () =>
      [...layerLayouts]
        .filter((entry) => {
          if (hoodieMaterialSelection ? entry.sourceLayer.kind !== 'solid' : ['outline', 'stitching'].includes(entry.sourceLayer.id)) {
            return false;
          }
          return entry.bbox && isValidBBox(entry.bbox);
        })
        .sort((a, b) => b.sourceLayer.zIndex - a.sourceLayer.zIndex),
    [layerLayouts, hoodieMaterialSelection],
  );

  const selectedLayout = useMemo(
    () => layerLayouts.find((entry) => entry.id === selectedLayerId && entry.sourceLayer.id !== 'stitching') ?? null,
    [layerLayouts, selectedLayerId],
  );

  const resolveLayerDisplayTransform = useCallback(
    (
      id: string,
      transform: TshirtLayerTransform,
      bbox: PotraceSvgBBox | null,
    ): TshirtLayerTransform => {
      if (
        !scaleGestureStorageId ||
        !activeScaleAnchor ||
        !scaleGestureOrigin ||
        !scaleGestureBbox ||
        !bbox ||
        transformStorageId(id) !== scaleGestureStorageId
      ) {
        return transform;
      }

      return resolveScalingTransform(
        scaleGestureOrigin,
        scaleGestureBbox,
        activeScaleAnchor,
        scaleDragDelta.dx,
        scaleDragDelta.dy,
        canvasSize,
      );
    },
    [
      activeScaleAnchor,
      canvasSize,
      scaleDragDelta.dx,
      scaleDragDelta.dy,
      scaleGestureBbox,
      scaleGestureOrigin,
      scaleGestureStorageId,
    ],
  );

  const selectedDisplayTransform = useMemo(() => {
    if (!selectedLayout?.bbox) return null;
    return resolveLayerDisplayTransform(
      selectedLayout.id,
      selectedLayout.transform,
      selectedLayout.bbox,
    );
  }, [resolveLayerDisplayTransform, selectedLayout]);

  const selectedDisplayName = useMemo(() => {
    if (!selectedLayout) return 'part';
    if (selectedLayout.side) {
      return `${selectedLayout.side === 'left' ? 'Left' : 'Right'} ${selectedLayout.sourceLayer.displayName}`;
    }
    return selectedLayout.sourceLayer.displayName;
  }, [selectedLayout]);

  const finishGesture = useCallback(
    (pointerId: number, e?: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.pointerId !== pointerId) return;

      if (
        gesture.mode === 'scale' &&
        gesture.scaleAnchor &&
        gesture.bbox &&
        scaleGestureOrigin &&
        e &&
        onLayerTransformChange
      ) {
        const s = Math.max(0.0001, liveCanvasScale);
        const dx = (e.clientX - gesture.startX) / s;
        const dy = (e.clientY - gesture.startY) / s;
        const scaled = resolveScalingTransform(
          scaleGestureOrigin,
          gesture.bbox,
          gesture.scaleAnchor,
          dx,
          dy,
          canvasSize,
        );
        onLayerTransformChange(
          gesture.storageId,
          bakeTransformToCenterOrigin(scaled, gesture.bbox, gesture.scaleAnchor, canvasSize),
        );
      }

      gestureRef.current = null;
      setGestureLayerId(null);
      setActiveScaleAnchor(null);
      setScaleGestureStorageId(null);
      setScaleGestureOrigin(null);
      setScaleGestureBbox(null);
      setScaleDragDelta({ dx: 0, dy: 0 });
    },
    [canvasSize, liveCanvasScale, onLayerTransformChange, scaleGestureOrigin],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || !onLayerTransformChange) return;

      const s = Math.max(0.0001, liveCanvasScale);
      const dx = (e.clientX - gesture.startX) / s;
      const dy = (e.clientY - gesture.startY) / s;

      if (gesture.mode === 'move') {
        onLayerTransformChange(gesture.storageId, {
          ...gesture.origin,
          x: gesture.origin.x + dx,
          y: gesture.origin.y + dy,
        });
        return;
      }

      if (gesture.mode === 'rotate') {
        onLayerTransformChange(gesture.storageId, {
          ...gesture.origin,
          rotation: gesture.origin.rotation + dx * 0.4,
        });
        return;
      }

      if (gesture.mode === 'scale' && gesture.scaleAnchor) {
        setScaleDragDelta({ dx, dy });
        return;
      }
    },
    [liveCanvasScale, onLayerTransformChange],
  );

  const onPointerUp = useCallback(
    (e: PointerEvent) => {
      finishGesture(e.pointerId, e);
    },
    [finishGesture],
  );

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  const startGesture = useCallback(
    (
      layerId: string,
      e: ReactPointerEvent<Element>,
      mode: GestureMode,
      scaleAnchor?: ScaleAnchor,
    ) => {
      if ((!creationEditing && !importedMovableIds.includes(layerId)) || !onLayerTransformChange) return;
      const layout = layerLayouts.find((entry) => entry.id === layerId);
      if (!layout?.bbox) return;

      const storageId = transformStorageId(layerId);

      e.preventDefault();
      e.stopPropagation();
      setGestureLayerId(layerId);

      if (mode === 'scale' && scaleAnchor) {
        setScaleGestureOrigin({ ...layout.transform });
        setScaleGestureBbox(layout.bbox);
        setActiveScaleAnchor(scaleAnchor);
        setScaleGestureStorageId(storageId);
        setScaleDragDelta({ dx: 0, dy: 0 });
      } else {
        setScaleGestureOrigin(null);
        setScaleGestureBbox(null);
        setActiveScaleAnchor(null);
        setScaleGestureStorageId(null);
        setScaleDragDelta({ dx: 0, dy: 0 });
      }

      gestureRef.current = {
        layerId,
        storageId,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origin: { ...layout.transform },
        bbox: layout.bbox,
        mode,
        scaleAnchor: mode === 'scale' ? scaleAnchor : undefined,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [creationEditing, importedMovableIds, layerLayouts, onLayerTransformChange],
  );

  const handleLayerPointerDown = useCallback(
    (layerId: string, e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (hemEditor?.regions.some(region => region.id === layerId)) hemEditor.onSelect(layerId);
      onSelectedLayerChange?.(layerId);
    },
    [onSelectedLayerChange, hemEditor],
  );

  const handleBackgroundPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-tshirt-hit-target]')) return;
      if (target.closest('[data-tshirt-selection]')) return;
      setHoveredLayerId(null);
      onSelectedLayerChange?.(null);
    },
    [onSelectedLayerChange],
  );

  const layerDisplayMatrix = (layout: typeof layerLayouts[number]) => {
      if (!layout.bbox) return new DOMMatrix();
      const { bbox } = layout;
      const transform = resolveLayerDisplayTransform(layout.id, layout.transform, bbox);
      const { scaleX, scaleY } = resolveLayerScale(transform);
      return new DOMMatrix().translate(bbox.centerX + transform.x * 2048 / canvasSize, bbox.centerY + transform.y * 2048 / canvasSize)
        .rotate(transform.rotation).scale(scaleX, scaleY)
        .translate((layout.alignOffset?.x ?? 0) - bbox.centerX, (layout.alignOffset?.y ?? 0) - bbox.centerY);
  };
  const displayBounds = (id: string) => {
      const layout = layerLayouts.find(item => item.id === id);
      if (!layout?.bbox) return undefined;
      const { bbox } = layout;
      const matrix = layerDisplayMatrix(layout);
      const points = [[bbox.minX, bbox.minY], [bbox.maxX, bbox.minY], [bbox.maxX, bbox.maxY], [bbox.minX, bbox.maxY]]
        .map(([pointX, pointY]) => matrix.transformPoint({ x: pointX, y: pointY }));
      return { minX: Math.min(...points.map(point => point.x)), maxX: Math.max(...points.map(point => point.x)),
        minY: Math.min(...points.map(point => point.y)), maxY: Math.max(...points.map(point => point.y)) };
  };
  const openingGeometry = useMemo(() => {
    const sources: OpeningSource[] = [];
    let poloOpeningY:number|undefined;
    for (const layout of layerLayouts) {
      const { sourceLayer, bbox } = layout;
      if (!bbox || sourceLayer.kind !== 'solid') continue;
      const role = layout.id === 'base' || layout.id === 'sleeves' || garmentType==='trousers'&&sourceLayer.fabricRegion?.role==='body' ? 'body' : layout.id === 'neck' || layout.id === 'hood' && detailView === 'front' ? 'neck' : layout.id === 'bodyHem' ? 'hem' : detailView === 'front' && ['hoodLining', 'hoodInterior', 'innerBackNeck'].includes(layout.id) ? 'aperture' : undefined;
      if (!role) continue;
      const transform = resolveLayerDisplayTransform(layout.id, layout.transform, bbox);
      const scale = resolveLayerScale(transform);
      const matrix = new DOMMatrix().translate(bbox.centerX + transform.x * 2048 / canvasSize, bbox.centerY + transform.y * 2048 / canvasSize)
        .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY).translate((layout.alignOffset?.x ?? 0) - bbox.centerX, (layout.alignOffset?.y ?? 0) - bbox.centerY);
      sources.push({ id: layout.id, raw: sourceLayer.panellingClipSvgRaw ?? sourceLayer.svgRaw, role, matrix });
      if(role==='neck'&&/polo/i.test(sourceLayer.displayName)){
        const rings=fabricRings(sourceLayer.svgRaw).sort((a,b)=>{const area=(r:{x:number;y:number}[])=>Math.abs(r.reduce((n,p,i)=>{const q=r[(i+1)%r.length];return n+p.x*q.y-q.x*p.y},0));return area(b)-area(a)});
        if(rings[1]?.length){
          const throat=rings[1].map(point=>matrix.transformPoint(point));
          const center=(Math.min(...throat.map(p=>p.x))+Math.max(...throat.map(p=>p.x)))/2;
          // Stop at the collar opening, before the narrow V-shaped button-placket tail.
          const sides=throat.filter(point=>Math.abs(Math.abs(point.x-center)-40)<4);
          poloOpeningY=Math.max(...(sides.length?sides:throat).map(point=>point.y));
        }
      }
    }
    return {...compileOpeningGeometry(sources),poloOpeningY};
  }, [layerLayouts, resolveLayerDisplayTransform, canvasSize, detailView]);
  const importedCloth = useMemo(() => customAssetState?.importedGarment ? importedOpenings(layerLayouts.filter(layout => layout.bbox).map(layout => ({ layer: layout.sourceLayer, matrix: layerDisplayMatrix(layout) })), detailView, garmentType === 'trousers') : undefined,
    [Boolean(customAssetState?.importedGarment), layerLayouts, resolveLayerDisplayTransform, canvasSize, detailView, garmentType]);
  const clothGeometry = importedCloth?.openingGeometry ?? openingGeometry;
  const hoodTarget = useMemo(() => {
    if (!onHoodToggle || garmentType !== 'hoodie') return undefined;
    const layout = layerLayouts.find(item => item.id === 'hood');
    if (!layout) return undefined;
    const matrix = layerDisplayMatrix(layout), rings = fabricRings(layout.sourceLayer.svgRaw).map(ring => ring.map(point => matrix.transformPoint(point)));
    if (!rings.flat().length) return undefined;
    return { path: rings.map(ring => 'M' + ring.map(point => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('L') + 'Z').join(''),
      down: hoodiePositionOption(selection?.hoodiePosition, selection?.hoodieProfile)[0] === 'relaxed' };
  }, [Boolean(onHoodToggle), garmentType, layerLayouts, resolveLayerDisplayTransform, canvasSize, selection?.hoodiePosition, selection?.hoodieProfile]);
  const rawNeckEdge = useMemo(() => {
    if (neckFinish !== 'raw' || customAssetState?.importedGarment) return [];
    if (garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck') {
      const layout = layerLayouts.find(item => item.id === 'neck' && item.sourceLayer.svgRaw.includes('data-raw-hoodless-neck'));
      if (!layout) return [];
      const d = layout.sourceLayer.svgRaw.match(/<path\b[^>]*\sd="([^"]+)"/)?.[1];
      const points = d ? flattenPathContours(d, 2, true)[0] ?? [] : [];
      if (points.length > 1 && points[0].x > points.at(-1)!.x) points.reverse();
      const matrix = layerDisplayMatrix(layout);
      return points.map(point => matrix.transformPoint(point));
    }
    if (garmentType !== 'tshirt' || layerLayouts.some(item => item.id === 'neck')) return [];
    const outline = layerLayouts.find(item => item.id === 'outline');
    const edge = outline?.sourceLayer.svgRaw.match(/<path\b[^>]*(?:data-ink-preserve|data-shoulder-neck-boundary)="true"[^>]*\/>/)?.[0];
    if (!outline || !edge) return [];
    const matrix = layerDisplayMatrix(outline);
    return rawNeckBoundary(fabricRings(`<svg xmlns="http://www.w3.org/2000/svg">${edge}</svg>`), detailView)
      .map(point => matrix.transformPoint(point));
  }, [neckFinish, customAssetState?.importedGarment, garmentType, detailView, selection?.hoodieStyle, layerLayouts, resolveLayerDisplayTransform, canvasSize]);
  const rawBackLip = useMemo(() => {
    if (detailView !== 'front' || rawNeckEdge.length < 2) return [];
    const back = layerLayouts.find(item => item.id === 'innerBackNeck');
    if (!back) return [];
    const matrix = layerDisplayMatrix(back);
    return rawNeckBoundary(fabricRings(back.sourceLayer.svgRaw), 'back')
      .map(point => matrix.transformPoint(point));
  }, [detailView, rawNeckEdge, layerLayouts, resolveLayerDisplayTransform, canvasSize]);
  const rawBackLipPath = rawBackLip.length > 1
    ? 'M' + rawBackLip.map(({ x, y }) => `${x},${y}`).join('L') : undefined;
  const detailBounds: DetailBounds | undefined = (() => {
    if (customAssetState?.importedGarment) {
      const bounds = layers.filter(layer => layer.kind === 'solid').map(layer => displayBounds(layer.id)).filter(Boolean);
      return bounds.length ? { minX: Math.min(...bounds.map(bound => bound!.minX)), minY: Math.min(...bounds.map(bound => bound!.minY)),
        maxX: Math.max(...bounds.map(bound => bound!.maxX)), maxY: Math.max(...bounds.map(bound => bound!.maxY)), ...importedCloth } : undefined;
    }
    if(garmentType==='trousers'&&selection?.base==='studio-sweatpants:performance'){
      const bounds=['base','trouserLegRight','waistband','bodyHem','trouserCuffRight'].map(displayBounds).filter(Boolean);
      if(!bounds.length)return undefined;
      const waist=displayBounds('waistband');
      const pocket=displayBounds(detailView==='back'?'pocketFacingRight':'pocketFacingLeft');
      const pocketEnd=pocket?{x:detailView==='back'?pocket.maxX-4:pocket.minX+4,y:pocket.maxY-3}:undefined;
      return {minX:Math.min(...bounds.map(b=>b!.minX)),maxX:Math.max(...bounds.map(b=>b!.maxX)),minY:Math.min(...bounds.map(b=>b!.minY)),maxY:Math.max(...bounds.map(b=>b!.maxY)),trousers:true,pocketEnd,waistbandY:waist?.minY,waistbandHeight:waist?waist.maxY-waist.minY:56,shorts:['shorts','above-knee','knee'].includes(selection.pantsLength),openingGeometry};
    }
    const body = displayBounds('base');
    if (!body) return undefined;
    const hoodOpeningY = garmentType === 'hoodie' && detailView === 'front'
      ? (displayBounds('hoodLining') ?? displayBounds('hoodInterior'))?.maxY : undefined;
    const hoodZipY = hoodOpeningY === undefined ? undefined : (displayBounds('hood')?.maxY ?? hoodOpeningY) - 2;
    // A sweatshirt without a hood has a neckband like a T-shirt's.
    const banded = garmentType === 'tshirt' || garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck';
    const frontNeck = banded && detailView === 'front' ? displayBounds('neck') : undefined;
    const centerEdge = rawNeckEdge.filter(point => Math.abs(point.x - 1024) < 12);
    const rawThroat = detailView === 'front' && centerEdge.length ? Math.max(...centerEdge.map(point => point.y)) : undefined;
    return { ...body, maxY: Math.max(body.maxY, displayBounds('bodyHem')?.maxY ?? body.maxY),
      necklineY: hoodZipY ?? frontNeck?.maxY ?? rawThroat ?? displayBounds('neck')?.maxY, hoodOpeningY, hoodZipY,
      tshirtFront: banded && detailView === 'front',
      frontNeckCenterX: frontNeck ? (frontNeck.minX + frontNeck.maxX) / 2
        : banded && detailView === 'front' && neckFinish === 'raw' ? 1024 : undefined,
      polo: /polo/i.test(layers.find(layer => layer.id === 'neck')?.displayName ?? ''), openingGeometry };
  })();
  useEffect(() => { onDetailBoundsChange?.(detailBounds); }, [onDetailBoundsChange, detailBounds?.minX, detailBounds?.minY, detailBounds?.maxX, detailBounds?.maxY, detailBounds?.necklineY, detailBounds?.pocketEnd?.x, detailBounds?.pocketEnd?.y, clothGeometry]);
  // "Show stitching" off: no thread anywhere — seams, hems, cuffs, collars, hood, zips, pockets and other details.
  const stitchingHidden = Boolean(tshirtStitching?.hidden);
  const liveDetails = useMemo(() => decorationsForView(garmentType === 'hoodie' ? garmentDetails.map(detail =>
    detail.type === 'hoodDetail' ? { ...detail, view: 'back' as const } : detail) : garmentDetails, detailView).map(detail => {
    const draft = openingDraft ?? detailEditor?.draft;
    const current=draft?.id === detail.id ? draft : detail;
    return detailBounds&&draft?.id!==detail.id?anchorHoodTrim(reanchorOpening(current,detailBounds),detailBounds):current;
  }).map(detail => stitchingHidden && !isZipAsDrawn(detail) && !isRowAsDrawn(detail) ? { ...detail, stitch: 'none' } : detail), [garmentType, garmentDetails, detailView, openingDraft, detailEditor?.draft,detailBounds?.minX,detailBounds?.maxX,detailBounds?.minY,detailBounds?.necklineY,clothGeometry,stitchingHidden]);
  const anchorAsked=useRef<GarmentDetail[]|undefined>(undefined);
  useEffect(()=>{
    if(!detailBounds||!onDetailsChange||detailEditor?.pullsOnly||openingDraft||detailEditor?.draft)return;
    let changed=false;
    const next=garmentDetails.map(detail=>{if((detail.view??'front')!==detailView)return detail;const anchored=anchorHoodTrim(reanchorOpening(detail,detailBounds),detailBounds);if(anchored!==detail)changed=true;return anchored;});
    // Asked once per change: the answer can arrive a few redraws later, and asking again would only delay it.
    if(!changed||anchorAsked.current===garmentDetails)return;
    anchorAsked.current=garmentDetails;
    onDetailsChange(next);
  },[garmentDetails,detailView,detailBounds?.minX,detailBounds?.maxX,detailBounds?.minY,detailBounds?.necklineY,openingDraft,detailEditor?.draft,onDetailsChange,clothGeometry]);
  const openingStage = detailEditor?.openingStage ?? 'final';
  const openingCutsVisible = openingStage === 'construction' || openingStage === 'final';
  const openings = useMemo(() => detailBounds && openingCutsVisible ? constructOpenings(liveDetails.filter(isSewnZip), detailBounds) : undefined,
    [liveDetails, openingCutsVisible, clothGeometry, detailBounds?.minX, detailBounds?.minY, detailBounds?.maxX, detailBounds?.maxY]);
  const hoodieFront = garmentType === 'hoodie' && detailView === 'front' && !!detailBounds && !customAssetState?.importedGarment;
  const centerFrontZip = hoodieFront ? openings?.active.find(({ opening }) => opening &&
    ['neckline', 'full-front'].includes(opening.attachment) &&
    Math.abs(opening.start.x - (detailBounds!.minX + detailBounds!.maxX) / 2) <= 12 &&
    Math.abs(opening.start.x - opening.end.x) <= 12 && !opening.curve?.length &&
    Math.abs(opening.start.y - (detailBounds!.necklineY ?? opening.start.y)) < opening.width) : undefined;
  const hoodZipMouth = hoodieFront ? openings?.active.map(detail => hoodMouthOf(detail, detailBounds!)).find(Boolean) : undefined;
  // On a drawn hood the folds at the front part into the zip as well.
  const importedMouth = importedCloth?.hoodZipY !== undefined ? openings?.active.map(detail => hoodMouthOf(detail, detailBounds!)).find(Boolean) : undefined;
  const parting = useMemo(() => importedMouth && importedCloth ? hoodParting(importedMouth, importedCloth.openingGeometry, importedCloth.hoodLining) : undefined, [importedMouth?.left.x, importedMouth?.left.y, importedMouth?.right.x, importedMouth?.right.y, importedCloth]);
  const neckBack = useMemo(() => parting ? hoodBack(importedCloth, parting.cut) : undefined, [parting, importedCloth]);
  const importedCuts = useMemo(() => importedCloth && openings?.active.length ? { lining: parting ? polygonClipping.union(openings.removed, parting.ink) : openings.removed,
    // A neckband's cloth runs on under its outline, past the shape that was measured, so a button row clears that edge as well.
    hood: parting ? polygonClipping.union(openings.removed, parting.cut) : openings.active.some(detail => detail.buttonRow) ? openings.collarCut : openings.removed,
    ink: parting ? polygonClipping.union(openings.inkCut, parting.ink) : openings.inkCut } : undefined, [importedCloth, openings, parting]);
  const poloZip = detailBounds?.polo && openings?.active.find(({ opening }) => opening &&
    ['neckline', 'full-front'].includes(opening.attachment) && !opening.curve?.length &&
    Math.abs(opening.start.x - (detailBounds.frontNeckCenterX ?? (detailBounds.minX + detailBounds.maxX) / 2)) <= 16 &&
    Math.abs(opening.start.x - opening.end.x) <= 12);
  const poloMouth = poloZip ? zipTapeMouth(poloZip) : undefined;
  const poloLeafEdge = poloZip && (garmentType === 'tshirt' || selection?.hoodieStyle === 'crewneck') && !customAssetState?.importedGarment ? collarLeafEdge(detailBounds!, poloZip.opening!.start.x, poloZip.opening!.start.y) : '';
  // A button row draws its own collar stand.
  const poloJoin = poloMouth && poloZip && !poloZip.buttonRow
    ? poloZipThroat(poloZip, detailBounds!)?.line ?? [poloMouth.left, poloMouth.right].map((edge, index) => {
        const center = (poloMouth.left.x + poloMouth.right.x) / 2;
        const offset = garmentType === 'tshirt' ? 60 : 40;
        const startX = center + (index === 0 ? -offset : offset);
        const startY = (openingGeometry.poloOpeningY ?? edge.y) - (garmentType === 'tshirt' ? 5 : 0);
        return `M${startX},${startY}Q${(startX + edge.x) / 2},${edge.y} ${edge.x},${edge.y}`;
      }).join('') : undefined;
  const rawHoodLayout = garmentType === 'hoodie' && detailView === 'front' && selection?.hoodOpeningFinish === 'raw'
    ? layerLayouts.find(layout => layout.id === 'hoodFaceOutline') : undefined;
  const rawHoodEdge = rawHoodLayout ? (() => {
    const matrix = layerDisplayMatrix(rawHoodLayout);
    const inverse = matrix.inverse();
    const raw = rawHoodLayout.sourceLayer.svgRaw;
    const facing = hoodZipMouth
      ? joinHoodFaceToZip(raw, inverse.transformPoint(hoodZipMouth.left), inverse.transformPoint(hoodZipMouth.right))
      : raw;
    const path = new DOMParser().parseFromString(facing, 'image/svg+xml').querySelector('path[d]');
    if (!path) return [];
    const d = svgpath(path.getAttribute('d')!).transform(path.getAttribute('transform') ?? '').toString();
    return flattenPathContours(d, 2, true).map(points => points.map(point => matrix.transformPoint(point)));
  })() : [];
  const fullFrontZip = centerFrontZip?.opening && (centerFrontZip.opening.attachment === 'full-front' ||
    centerFrontZip.opening.end.y >= (detailBounds?.maxY ?? Infinity) - 15) ? centerFrontZip.opening : undefined;
  const hoodPocket = hoodieFront && liveDetails.some(detail => !detail.hidden && detail.type === 'pocket' && detail.variant?.startsWith('hoodie-'));
  const trouserFront=garmentType==='trousers'&&detailView==='front';
  const hoodCord = (hoodieFront||trouserFront) && liveDetails.find(detail => !detail.hidden && detail.type === 'drawstring');
  const addedHoodCord = Boolean(hoodCord);
  const cordLock = (hoodieFront||trouserFront) && liveDetails.find(detail => !detail.hidden && detail.type === 'toggle');
  const loopSeam = garmentType === 'hoodie'
    ? displayBounds('hood')?.maxY ?? displayBounds('neck')?.maxY : undefined;
  const insideLoop = loopSeam !== undefined && detailEditor?.closeUp
    ? garmentDetails.find(detail => detail.type === 'hoodDetail' && detail.id === selectedDetailId && !detail.hidden) : undefined;
  const insideNeckLabel = labelEditor?.hoodieNeckCloseUp && loopSeam !== undefined;
  const neckCloseUpLoop = insideLoop || (insideNeckLabel
    ? garmentDetails.find(detail => detail.type === 'hoodDetail' && !detail.hidden) : undefined);
  const insideNeckLabelLayer = insideNeckLabel && loopSeam !== undefined ? (() => {
    // The upper edge follows the central section of the visible collar seam.
    const svgRaw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="#000000" d="M824 ${loopSeam - 22}Q1024 ${loopSeam + 14} 1224 ${loopSeam - 22}V${loopSeam + 264}H824Z"/></svg>`;
    const bbox = { minX: 824, maxX: 1224, minY: loopSeam - 22, maxY: loopSeam + 264,
      centerX: 1024, centerY: loopSeam + 121 };
    return { id: 'innerBackNeck', svgRaw, bbox, matrix: new DOMMatrix().toString() };
  })() : undefined;
  const loopShift = (neckCloseUpLoop?.hoodieTrim?.loopOffset ?? 0) * 170;
  const dragLoop = (event: ReactPointerEvent<SVGRectElement>, id: string) => {
    event.stopPropagation();
    if (event.button !== 0 || !onDetailsChange) return;
    const start = event.clientX, base = neckCloseUpLoop?.hoodieTrim?.loopOffset ?? 0, unit = (event.currentTarget.ownerSVGElement?.getBoundingClientRect().width ?? 2048) / 2048, pointer = event.pointerId;
    const move = (next: PointerEvent) => { if (next.pointerId !== pointer) return; const loopOffset = Math.round(Math.max(-1, Math.min(1, base + (next.clientX - start) / unit / 170)) * 100) / 100; onDetailsChange(garmentDetails.map(detail => detail.id === id ? { ...detail, hoodieTrim: { ...detail.hoodieTrim, loopOffset } } : detail)); };
    const end = (next: PointerEvent) => { if (next.pointerId !== pointer) return; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  };
  const visibleDetailHardware = liveDetails.filter(detail => (openingStage === 'final' || !detail.opening) &&
    (!['hoodie','trousers'].includes(garmentType) || (detail.type !== 'toggle' && detail.type !== 'hoodDetail')) &&
    (garmentType!=='trousers'||detail.type!=='drawstring'||detail.drawstringPosition!=='internal') &&
    (detail.type !== 'drawstring' || !hoodieFront || detailBounds?.hoodOpeningY !== undefined)).map(detail => {
      if (hoodCord && detail.id === hoodCord.id && cordLock) return { ...detail, integratedCordLock: {
        style: cordLock.variant?.replace('toggle-', '') ?? 'round', fill: cordLock.fill,
        outline: cordLock.outline, hardware: cordLock.hardware, paired: Boolean(hoodZipMouth),
      } };
      if (!fullFrontZip || !detailBounds || !['hoodie-kangaroo', 'hoodie-hidden-zip', 'hoodie-split'].includes(detail.variant ?? '')) return detail;
      const split: GarmentDetail = { ...detail, variant: 'hoodie-split', x: .5, rotation: 0 };
      return { ...split, splitPocketGap: 200 * fullFrontZip.width / detailPlacement(split, detailBounds).width };
    });
  const stockPocket = hoodieFront && fullFrontZip && !hoodPocket && layers.some(layer => layer.id === 'pocket') && detailBounds
    ? ({ id: 'stock-split-pocket', type: 'pocket', variant: 'hoodie-split', name: 'Split kangaroo pocket', x: .5, y: .73, scale: 1,
        fill: partColors?.pocket ?? bodyColor, outline: '#202020', stitch: stitchingColor ?? '#B0B0B0', hardware: '#D4D4D4',
        splitPocketGap: 200 * fullFrontZip.width / ((detailBounds.maxX - detailBounds.minX) * .69), selected: false } satisfies GarmentDetail)
    : undefined;
  // Panels made into openings: seams, stitching and prints stop at their edge, like at an open zip.
  const panelOpenings = useMemo(() => (semanticPanels ?? []).filter(panel => panel.opening).flatMap(panel => faceGeometry(panel)), [semanticPanels]);
  const stitchOpeningClip = useMemo(() => openings?.inkCut.length || panelOpenings.length ? openingLayerClip([...(openings?.inkCut ?? []), ...panelOpenings]) : '', [openings, panelOpenings]);
  const backNeckLayer = layers.find(layer => layer.id === 'innerBackNeck');
  const frontNeckLayer = layers.find(layer => layer.id === 'neck');
  const neckLayerColour = frontNeckLayer ? partColors?.neck ?? resolveLayerFill(frontNeckLayer, fabricColor, bodyColor) : undefined;
  const openingInteriorColor = backNeckLayer
    ? resolveLayerFill(backNeckLayer, fabricColor, bodyColor)
    : bodyColor;

  // An open zip shows the inside of the garment: its lining or inside neck, whatever colour that has.
  const insideLayer = backNeckLayer ?? layers.find(layer => layer.id === 'hoodLining' || layer.id === 'hoodInterior');
  const insideColor = insideLayer ? partColors?.[insideLayer.id] ?? resolveLayerFill(insideLayer, fabricColor, bodyColor)
    : (garmentType === 'hoodie' ? partColors?.hoodLining ?? partColors?.hoodInterior : partColors?.innerBackNeck) ?? bodyColor;
  const openingInsideColor = insideColor.toLowerCase() === bodyColor.toLowerCase() ? hoodiePartColour(bodyColor, 'hood-inside') : insideColor;

  const importedBody = customAssetState?.importedGarment && importedBodyPart(customAssetState.importedGarment, detailView);
  const importedInside = importedBody ? lighterInteriorColour(partColors?.[importedBody.id] ?? bodyColor ?? importedBody.color) : undefined;
  // The button row is cut from the garment's own cloth, and its inside is the lining that already shows at the neck.
  const hasButtonRow = Boolean(openings?.active.some(detail => detail.buttonRow));
  /** The inside seen through an opening is the same cloth as the inside of the neck above it. */
  const clothInside = hasButtonRow || (garmentType === 'tshirt' || garmentType === 'hoodie') && !customAssetState?.importedGarment && Boolean(openings?.active.length);
  const rowParts = useMemo(() => {
    if (!clothInside) return undefined;
    const drawn = Boolean(customAssetState?.importedGarment);
    const band = drawn ? layers.find(layer => layer.fabricRegion && !isInsideLayer(layer) && ['neckband', 'collar'].includes(layer.category)) : layers.find(layer => layer.id === 'neck');
    const lining = layers.find(layer => layer.id === 'innerBackNeck') ?? (drawn ? layers.find(layer => layer.fabricRegion && isInsideLayer(layer)) : layers.find(layer => layer.id === 'hoodLining' || layer.id === 'hoodInterior'));
    const cloth = (id: string | undefined) => {
      const part = id ? fabricParts.get(id) : undefined, material = part ? resolvePartMaterial(fabricAssignments, part, [...fabricParts.values()]) : undefined;
      return material && !technicalView ? { fabric: material.fabric, interior: material.interior, intensity: partTextureIntensity(fabricTextureIntensity, id!) } : undefined;
    };
    const ribbed = !drawn && (garmentType === 'tshirt' || selection?.hoodieStyle === 'crewneck') && !detailBounds?.polo && (chosenNeckFinish ?? 'ribbed') === 'ribbed';
    return { band, lining, liningCloth: cloth(lining?.id), cloth: { body: cloth(importedBody ? importedBody.id : 'base'), band: !drawn && garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck' ? null : cloth(band?.id), ribPitch: ribbed ? ribWidths?.neck ?? NECK_RIB_PITCH : 0 } };
  }, [clothInside, layers, fabricParts, fabricAssignments, fabricTextureIntensity, technicalView, garmentType, selection?.hoodieStyle, detailBounds?.polo, chosenNeckFinish, ribWidths?.neck, importedBody ? importedBody.id : undefined, customAssetState?.importedGarment]);
  const layerColour = (layer: ResolvedGarmentLayer | undefined) => layer && (partColors?.[layer.id] ?? resolveLayerFill(layer, fabricColor, bodyColor));
  const liningColour = layerColour(rowParts?.lining), outsideColour = importedBody ? layerColour(layers.find(layer => layer.id === importedBody.id)) : undefined;
  // The same colour inside and out would hide the opening, so the inside then takes its usual lighter shade.
  const rowInside = (liningColour && liningColour.toLowerCase() !== outsideColour?.toLowerCase() ? liningColour : undefined) ?? importedInside ?? openingInsideColor;
  const insidePaint = useClothPaint(`${useId().replace(/:/g, '')}inside`, rowInside, rowParts?.liningCloth);
  const hoodLayer = importedBody && parting ? layers.find(layer => layer.id === importedCloth?.hoodInsideId) ?? backNeckLayer : undefined;
  const hoodInside = hoodLayer && resolveLayerFill(hoodLayer, fabricColor, bodyColor);

  // What an open zip shows, for the artwork on this garment: prints inside appear through it, prints outside stop at the tape.
  const zipView = useMemo(() => {
    const zips = openings?.active ?? [];
    const drawn = customAssetState?.importedGarment ? drawnZipOpening(liveDetails.filter(detail => !isSewnZip(detail))) : undefined;
    if (!zips.length || !detailBounds) return drawn;
    const through = openingPolygonPath(openings!.removed), taken = openingPolygonPath(zips.some(detail => detail.zipTeeth === 'concealed') ? openings!.removed : openings!.inkCut);
    return { widest: drawn?.widest ? drawn.widest + through : '', through: (drawn?.through ?? '') + through, taken: (drawn?.taken ?? '') + taken };
  }, [openings, liveDetails, customAssetState?.importedGarment]);
  const openingView = useMemo(() => {
    if (!panelOpenings.length) return zipView;
    const path = openingPolygonPath(panelOpenings);
    return { widest: zipView?.widest ? zipView.widest + path : '', through: (zipView?.through ?? '') + path, taken: (zipView?.taken ?? '') + path };
  }, [zipView, panelOpenings]);

  const trouserPockets = useMemo(() => {
    if (garmentType !== 'trousers' || !onBuiltinDetailsChange || !detailBounds) return [];
    const bodyWidth = detailBounds.maxX - detailBounds.minX;
    const bodyHeight = detailBounds.maxY - detailBounds.minY;
    const names: Record<string, string> = {
      pocketFacingLeft: 'Left side pocket', pocketFacingRight: 'Right side pocket', backPocket: 'Back pocket',
    };
    return layerLayouts.flatMap(({id, bbox, sourceLayer}) => {
      if (!names[id] || !bbox) return [];
      const crop = { x: bbox.minX - 16, y: bbox.minY - 8, width: bbox.maxX - bbox.minX + 32, height: bbox.maxY - bbox.minY + 16 };
      const fragments = (ids: string[], colour: string) => layers.filter(layer => ids.includes(layer.id)).map(layer => {
        const root = new DOMParser().parseFromString(layer.svgRaw, 'image/svg+xml').documentElement;
        const markup = id === 'backPocket' && ['pocket','pocketStitch'].includes(layer.id) ? root.innerHTML
          : root.querySelector(`[data-trouser-pocket="${id}"]`)?.outerHTML ?? '';
        return markup.replace(/(fill|stroke)="(?!none")[^"]+"/g, '$1="var(--detail-' + colour + ', black)"');
      }).join('');
      const facing = new DOMParser().parseFromString(sourceLayer.svgRaw, 'image/svg+xml').documentElement.innerHTML
        .replaceAll('#000000', 'var(--detail-fill, none)');
      const outline = fragments(['pocketEdges','pocket'], 'outline');
      const stitch = fragments(['stitching','pocketStitch'], 'stitch');
      const hardware = fragments(['pocketZipTeeth'], 'hardware');
      const draft: GarmentDetail = {
        id: `builtin-${detailView}-${id}`, type: 'pocket', name: names[id], view: detailView,
        x: (bbox.centerX - detailBounds.minX) / bodyWidth, y: (bbox.centerY - detailBounds.minY) / bodyHeight,
        scale: 1, fill: partColors?.[id] ?? bodyColor, outline: '#202020', stitch: stitchingColor ?? '#eeeeea',
        hardware: '#d8d5c8', selected: false, sourceLayerId: id,
        draftedPocket: {
          svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${crop.width} ${crop.height}"><g transform="translate(${-crop.x} ${-crop.y})">${facing}<g fill="none" stroke="var(--detail-outline, black)" stroke-width="2.6">${outline}</g><g fill="none" stroke="var(--detail-stitch, black)" stroke-width="2.4" stroke-dasharray="7 5">${stitch}</g>${hardware}</g></svg>`,
          width: crop.width / bodyWidth, ratio: crop.width / crop.height,
          stitch: Boolean(stitch), hardware: Boolean(hardware),
        },
      };
      return [draft];
    });
  }, [garmentType, onBuiltinDetailsChange, detailBounds, layerLayouts, layers, detailView, partColors, bodyColor, stitchingColor]);

  useEffect(() => {
    if (!onBuiltinDetailsChange || !detailBounds) return;
    const bodyWidth = detailBounds.maxX - detailBounds.minX;
    const bodyHeight = detailBounds.maxY - detailBounds.minY;
    const categories = getGarmentSvgConfig(garmentType).stepCategories[6] ?? [];
    const candidates: GarmentDetail[] = [...trouserPockets];
    for (const layout of layerLayouts) {
      if (!layout.bbox || !categories.includes(layout.sourceLayer.category)) continue;
      const { bbox, transform, sourceLayer } = layout;
      const scale = resolveLayerScale(transform);
      const matrix = new DOMMatrix().translate(bbox.centerX + transform.x * 2048 / canvasSize, bbox.centerY + transform.y * 2048 / canvasSize)
        .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY).translate((layout.alignOffset?.x ?? 0) - bbox.centerX, (layout.alignOffset?.y ?? 0) - bbox.centerY);
      const center = matrix.transformPoint({ x: bbox.centerX, y: bbox.centerY });
      candidates.push({ id: `builtin-${detailView}-${layout.id}`, type: 'pocket', name: `${sourceLayer.category}: ${sourceLayer.displayName}`, view: detailView,
        x: (center.x - detailBounds.minX) / bodyWidth, y: (center.y - detailBounds.minY) / bodyHeight,
        scale: 1, scaleX: Math.abs(scale.scaleX), scaleY: Math.abs(scale.scaleY), rotation: transform.rotation,
        flipX: scale.scaleX < 0, flipY: scale.scaleY < 0, lockProportions: /pull|button|toggle|aglet/i.test(sourceLayer.category),
        fill: resolveLayerFill(sourceLayer, fabricColor, bodyColor), outline: '#141414', stitch: '#707070', hardware: '#D4D4D4', selected: false,
        sourceLayerId: layout.id, catalogueAsset: { id: sourceLayer.assetId, crop: bbox, width: (bbox.maxX - bbox.minX) / bodyWidth, ratio: (bbox.maxX - bbox.minX) / (bbox.maxY - bbox.minY) } });
    }
    onBuiltinDetailsChange(candidates);
  }, [onBuiltinDetailsChange, layerLayouts, canvasSize, garmentType, detailView, fabricColor, bodyColor, detailBounds?.minX, detailBounds?.minY, detailBounds?.maxX, detailBounds?.maxY, trouserPockets]);
  const overriddenTrimIds = new Set(decorationsForView(garmentDetails, detailView).map(detail => detail.sourceLayerId).filter(Boolean));
  const trouserPocketLayers = useMemo(() => {
    const ids = decorationsForView(garmentDetails, detailView).filter(detail => detail.draftedPocket && detail.sourceLayerId).map(detail => detail.sourceLayerId);
    if (garmentType !== 'trousers' || !ids.length) return layers;
    return layers.map(layer => {
      if (!layer.svgRaw.includes('data-trouser-pocket=')) return layer;
      const root = new DOMParser().parseFromString(layer.svgRaw, 'image/svg+xml').documentElement;
      root.querySelectorAll('[data-trouser-pocket]').forEach(node => {
        if (ids.includes(node.getAttribute('data-trouser-pocket') ?? '')) node.remove();
      });
      return { ...layer, svgRaw: new XMLSerializer().serializeToString(root) };
    });
  }, [garmentType, garmentDetails, detailView, layers]);

  const { geometry: drawnStitchGeometry } = useStitchGeometry(layers, fit ?? 'slim', Boolean(stitchEditor),technical);
  const wantsExtraSeams = Boolean(stitchEditor || tshirtStitching?.added?.length) && !customAssetState?.importedGarment;
  const extraSeams = useMemo(() => wantsExtraSeams ? extraStitchRows(layers, constructionStitchRows(layers)) : {}, [wantsExtraSeams, layers]);
  const stitchGeometry = useMemo(() => drawnStitchGeometry && { ...drawnStitchGeometry, rows: { ...drawnStitchGeometry.rows, ...extraSeams }, extra: Object.keys(extraSeams) as (keyof typeof extraSeams)[] }, [drawnStitchGeometry, extraSeams]);
  const styledHoodieStitches = garmentType === 'hoodie' && Boolean(tshirtStitching &&
    Object.values(tshirtStitching).some(settings => settings && !Array.isArray(settings) && Object.keys(settings).length));
  const visibleStitchRegions = stitchGeometry ? availableStitchRegions(stitchGeometry, tshirtHemStyles) : [];
  const focusedStitchRegion = stitchEditor&&stitchGeometry?visibleStitchRegions.includes(stitchEditor.region)?stitchEditor.region:chooseStitchFocusRegion(stitchRegionsWithInk(stitchGeometry,tshirtStitching??{},tshirtHemStyles),stitchEditor.region):undefined;
  const stitchCamera = stitchEditor?.closeUp && stitchGeometry && focusedStitchRegion
    ? stitchFocus(stitchGeometry, focusedStitchRegion) : { x: 1024, y: 1024, scale: 1 };
  const detailCamera = (() => {
    if ((insideLoop || insideNeckLabel) && loopSeam !== undefined) return { x: 1024, y: loopSeam + (insideNeckLabel ? 70 : 35), scale: 4 };
    const selected = decorationsForView(garmentDetails, detailView).find(detail => detail.id === selectedDetailId);
    if (!detailEditor?.closeUp || !selected || !detailBounds) return undefined;
    const placement = detailPlacement(selected, detailBounds);
    const radians = detailRotation(selected) * Math.PI / 180;
    let left = placement.left, top = placement.top, width = placement.width, height = placement.height;
    if (selected.type === 'zip') {
      const sourceWidth = Number(new DOMParser().parseFromString(detailAsset(selected).svg, 'image/svg+xml').documentElement.getAttribute('viewBox')?.split(/\s+/)[2]) || 48;
      const sourceHeight = sourceWidth * placement.height / placement.width;
      const hardware = zipHardwareGeometry(selected, sourceWidth, sourceHeight);
      const pullY = hardware.pullY + 22 * hardware.hardwareScale;
      if (detailEditor.part === 'pull') {
        const offsetY = ((selected.flipY ? 1 - pullY / sourceHeight : pullY / sourceHeight) - .5) * placement.height;
        return {x:left+width/2-Math.sin(radians)*offsetY,y:top+height/2+Math.cos(radians)*offsetY,scale:Math.min(6, Math.max(1, 700 / Math.max(width, 70 * hardware.hardwareScale * width/sourceWidth)))};
      }
      // Include hardware extending beyond the tape before fitting the whole zip.
      const extra = Math.max(0, hardware.pullY + 70 * hardware.hardwareScale - sourceHeight) * width / sourceWidth;
      height += extra;
      if (selected.flipY) top -= extra;
    }
    const offset = (top + height/2) - (placement.top + placement.height/2);
    const rotatedWidth = Math.abs(Math.cos(radians))*width + Math.abs(Math.sin(radians))*height;
    const rotatedHeight = Math.abs(Math.sin(radians))*width + Math.abs(Math.cos(radians))*height;
    return {x:left+width/2-Math.sin(radians)*offset,y:placement.top+placement.height/2+Math.cos(radians)*offset,
      scale:Math.min(6, 1350 / Math.max(rotatedWidth,rotatedHeight,1))};
  })();
  const hemBounds = hemEditor ? displayBounds(hemEditor.region) : undefined;
  const hemCamera = hemEditor?.closeUp && hemBounds ? {
    x: (hemBounds.minX + hemBounds.maxX) / 2, y: (hemBounds.minY + hemBounds.maxY) / 2,
    scale: Math.min(5, Math.max(1.2, 1500 / Math.max(hemBounds.maxX - hemBounds.minX, hemBounds.maxY - hemBounds.minY))),
  } : undefined;
  const selectedCollar = creationEditing && editable && !hemEditor && onCustomCollarEditsChange && activeCustomAssets(customAssetState ?? {}, garmentType, fit ?? 'slim', detailView)
    .find(item => item.definition.category === 'collar' && item.definition.registration.layerId === selectedLayerId);
  const collarGeometry = selectedCollar ? collarEditGeometry(selectedCollar.definition.svg) : undefined;
  const collarCamera = collarGeometry ? { x: collarGeometry.left + collarGeometry.width / 2,
    y: collarGeometry.top + collarGeometry.height * .8, scale: 3 } : undefined;
  const focusedPart=partFocus?layerLayouts.find(layer=>layer.id===partFocus):undefined;
  const fixedHoodieCloseUp = garmentType === 'hoodie' && !customAssetState?.importedGarment && (partFocus === 'hood' || partFocus === 'neck');
  // Frame the part where it is actually painted. Stored layer bboxes are in each asset's own
  // coordinate space (sleeves especially), so measure the rendered shapes relative to the camera
  // box instead; the ratio is unaffected by the camera's own scale/translate.
  const [paintedFocus, setPaintedFocus] = useState<{ id: string; minX: number; maxX: number; minY: number; maxY: number }>();
  useLayoutEffect(() => {
    if (!partFocus) { setPaintedFocus(undefined); return; }
    // Some garments paint their part artwork a few frames after mount, so retry briefly.
    let frameId = 0, attempts = 0;
    const measure = () => {
      const camera = canvasRef.current;
      const layer = camera?.querySelector<HTMLElement>(`[data-layer-id="${CSS.escape(partFocus)}"]`);
      const frame = camera?.getBoundingClientRect();
      const shapes = layer ? [...layer.querySelectorAll<SVGGraphicsElement>('path,polygon,rect,image,use')]
        .filter(el => !el.closest('defs,mask,clipPath')).map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0) : [];
      if (!frame?.width || !shapes.length) {
        if (++attempts < 30) frameId = requestAnimationFrame(measure);
        return;
      }
      const toX = (v: number) => (v - frame.left) / frame.width * 2048, toY = (v: number) => (v - frame.top) / frame.height * 2048;
      const next = { id: partFocus, minX: toX(Math.min(...shapes.map(r => r.left))), maxX: toX(Math.max(...shapes.map(r => r.right))),
        minY: toY(Math.min(...shapes.map(r => r.top))), maxY: toY(Math.max(...shapes.map(r => r.bottom))) };
      setPaintedFocus(prev => prev && prev.id === next.id && Math.abs(prev.minX - next.minX) < 1 && Math.abs(prev.maxX - next.maxX) < 1
        && Math.abs(prev.minY - next.minY) < 1 && Math.abs(prev.maxY - next.maxY) < 1 ? prev : next);
    };
    measure();
    return () => cancelAnimationFrame(frameId);
  }, [partFocus, layerLayouts, detailView, fit, garmentType]);
  const focusedBounds = paintedFocus && paintedFocus.id === partFocus ? paintedFocus
    : focusedPart?.bbox ? { minX: focusedPart.bbox.minX, maxX: focusedPart.bbox.maxX, minY: focusedPart.bbox.minY, maxY: focusedPart.bbox.maxY } : undefined;
  const partCamera = fixedHoodieCloseUp ? { x: 1024, y: 440, scale: 2 }
    : focusedBounds ? { x: (focusedBounds.minX + focusedBounds.maxX) / 2, y: (focusedBounds.minY + focusedBounds.maxY) / 2,
      // Floor of 1.2 (not 1.8) so long parts such as hoodie sleeves fit the square preview frame.
      scale: Math.max(1.2, Math.min(4, 1100 / Math.max(focusedBounds.maxX - focusedBounds.minX, focusedBounds.maxY - focusedBounds.minY))) }
      : undefined;
  const previewCamera = partCamera ?? (partFocus ? {x:1024,y:1024,scale:1} : undefined) ?? collarCamera ?? hemCamera ?? detailCamera ?? stitchCamera;

  const settledGeometryRef = useRef('');
  // While a zip slides, only its own live cut moves: tracing every seam again for each step took about half a second.
  // The traced garment is whole meanwhile (the cut hides what is inside the opening) and gets its opening on release.
  const zipHeld = zipDraft?.type === 'zip' || Boolean(zipDraft?.buttonRow), heldDetailsRef = useRef(garmentDetails);
  if (!zipHeld) heldDetailsRef.current = garmentDetails;
  const tracedDetails = heldDetailsRef.current, tracedOpenings = zipHeld ? undefined : openings;
  const wholeGeometry = useMemo(() => {
    if (zipHeld && renderPanellingOverlay) return '';
    if (!renderPanellingOverlay&&!technical&&!['regular','boxy'].includes(fit??'')) return '';
    const fullCut = renderPanellingOverlay && tracedOpenings && detailBounds ? panellingFullZipCut(tracedOpenings.active, detailBounds) : '';
    const cuts = tracedOpenings?.removed.length
      ? Object.fromEntries(openingGeometry.panels.map(panel => [panel.id,
        fullCut && ['base', 'bodyHem'].includes(panel.id) ? fullCut : openingPolygonPath(panel.id === 'neck' ? tracedOpenings.collarCut : tracedOpenings.removed)]))
      : {};
    return livePanellingMarkup(layerLayouts.filter(layout => !decorationsForView(tracedDetails, detailView).some(detail => detail.sourceLayerId === layout.id)).map(layout => {
      const {bbox} = layout;
      const transform = resolveLayerDisplayTransform(layout.id, layout.transform, bbox);
      const scale = resolveLayerScale(transform);
      const cx = bbox?.centerX ?? 1024, cy = bbox?.centerY ?? 1024;
      const matrix = new DOMMatrix().translate(cx + transform.x * 2048 / canvasSize, cy + transform.y * 2048 / canvasSize)
        .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY)
        .translate((layout.alignOffset?.x ?? 0) - cx, (layout.alignOffset?.y ?? 0) - cy);
      return { id:layout.id, source:layout.sourceLayer, side:layout.side, matrix:matrix.toString() };
    }), cuts);
  }, [Boolean(renderPanellingOverlay),technical,layerLayouts,resolveLayerDisplayTransform,canvasSize,tracedDetails,detailView,tracedOpenings,zipHeld,openingGeometry,detailBounds?.frontNeckCenterX]);
  const panellingGeometry = zipHeld && renderPanellingOverlay ? settledGeometryRef.current : wholeGeometry;
  const settledLayoutsRef = useRef<typeof layerLayouts | null>(null);
  if (!zipSliding) { settledGeometryRef.current = panellingGeometry; settledLayoutsRef.current = layerLayouts; }
  const settledGeometry = settledGeometryRef.current;

  const toolHint = useMemo(() => {
    if (!editable || !selectedLayerId || hemEditor || collarGeometry) return null;
    if (gestureLayerId) return `Adjusting ${selectedDisplayName}…`;
    return creationEditing ? 'Drag to move or use geometry handles' : `${selectedDisplayName} - select and configure`;
  }, [creationEditing, editable, gestureLayerId, selectedDisplayName, selectedLayerId, hemEditor, collarGeometry]);

  return (
    <RegularConstructionContext.Provider value={regularCleanup}><TechnicalDrawingContext.Provider value={technical}><TshirtPreviewInkContext.Provider value={nativeTshirt && !technicalView}><div
      className={cn(
        GARMENT_PREVIEW_CONTAINER_CLASS,
        className,
      )}
      data-tshirt-preview=""
      data-fold-geometry={JSON.stringify(layerLayouts.filter(layout=>layout.bbox&&['neck','base','waistband'].includes(layout.id)).map(layout=>{const box=layout.bbox!,t=resolveLayerDisplayTransform(layout.id,layout.transform,box),scale=resolveLayerScale(t);const matrix=new DOMMatrix().translate(box.centerX+t.x*2048/canvasSize,box.centerY+t.y*2048/canvasSize).rotate(t.rotation).scale(scale.scaleX,scale.scaleY).translate((layout.alignOffset?.x??0)-box.centerX,(layout.alignOffset?.y??0)-box.centerY);const points=[[box.minX,box.minY],[box.maxX,box.minY],[box.minX,box.maxY],[box.maxX,box.maxY]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));return {id:layout.id,left:Math.min(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),bottom:Math.max(...points.map(p=>p.y))}}))}
      data-preview-instance={previewInstance}
      onPointerDown={editable ? handleBackgroundPointerDown : undefined}
      onPointerLeave={() => setHoveredLayerId(null)}
      onPointerCancel={() => setHoveredLayerId(null)}
      style={stitchEditor || detailCamera || hemEditor || collarCamera || partFocus ? { overflow: 'hidden' } : undefined}
    >
      <div
        ref={canvasRef}
      data-garment-camera="true"
        data-stitching-hidden={stitchingHidden || undefined}
        data-garment-interior-color={openingInteriorColor}
        className={cn(GARMENT_PREVIEW_CANVAS_CLASS, 'motion-reduce:!transition-none')}
        data-stitch-camera={stitchEditor ? `${focusedStitchRegion}:${stitchEditor.closeUp ? 'close-up' : 'garment'}` : undefined}
        data-detail-camera={detailCamera ? 'close-up' : 'garment'}
        data-part-focus={partFocus}
        data-hem-camera={hemEditor ? `${hemEditor.region}:${hemEditor.closeUp ? 'close-up' : 'garment'}` : undefined}
        style={stitchEditor || detailCamera || hemEditor || collarCamera || partFocus ? {
          width: `calc(min(100cqh, 100cqw) * ${partFocus ? 1 : previewCamera.scale})`,
          height: `calc(min(100cqh, 100cqw) * ${partFocus ? 1 : previewCamera.scale})`,
          transform: `${partFocus ? `scale(${previewCamera.scale}) ` : ''}translate(${(1024 - previewCamera.x) / 2048 * 100}%, ${(1024 - previewCamera.y) / 2048 * 100}%)`,
          transition: partFocus ? 'transform 700ms cubic-bezier(.22,1,.36,1)' : detailCamera || collarCamera ? undefined : 'width 850ms cubic-bezier(.22,.68,0,1), height 850ms cubic-bezier(.22,.68,0,1), transform 850ms cubic-bezier(.22,.68,0,1)',
          transformOrigin: 'center',
        } : undefined}
      >
        {openingView && <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" data-opening-live-part="" data-opening-window="" data-widest={openingView.widest || undefined} data-through={openingView.through} data-taken={openingView.taken} data-opening-sliding={openingDraft || detailEditor?.draft?.opening ? '' : undefined} />}
        {!!openings?.removed.length && <svg data-opening-live-part="" viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          {clothInside && insidePaint.defs && <g dangerouslySetInnerHTML={{ __html: insidePaint.defs }} />}
          <path data-opening-interior="" d={openingPolygonPath(openings.removed)} {...(clothInside ? { fill: insidePaint.fill, stroke: insidePaint.fill, strokeWidth: importedCloth ? 10 : 3, strokeLinejoin: 'round' as const } : { fill: importedInside ?? openingInsideColor })} fillRule="evenodd" />
        </svg>}
        {parting && neckBack && (() => {
          // The hood's own lining cloth, so it carries on behind the opening without a change of shade.
          const part = hoodLayer && fabricParts.get(hoodLayer.id), material = part ? resolvePartMaterial(fabricAssignments, part, [...fabricParts.values()]) : undefined;
          return <div className="pointer-events-none absolute inset-0" data-opening-live-part="" data-hood-back="" aria-hidden="true">
            <InlineSvg raw={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="#000000" d="${openingPolygonPath(neckBack.shape)}"/></svg>`} fill={(hoodLayer && partColors?.[hoodLayer.id]) ?? hoodInside ?? importedInside ?? openingInsideColor}
              fabricColor={bodyColor} fabric={technicalView ? undefined : material?.fabric} interior={material?.interior} textureIntensity={partTextureIntensity(fabricTextureIntensity, hoodLayer?.id ?? 'base')} />
            <svg viewBox="0 0 2048 2048" className="absolute inset-0 h-full w-full">
              <path d={neckBack.seam} fill="none" stroke="#141414" strokeWidth="4" />
              {neckBack.seams && <path d={neckBack.seams} fill="none" stroke="#141414" strokeWidth="4.5" />}
            </svg>
          </div>;
        })()}
        {parting?.edges && <svg data-opening-live-part="" viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{ zIndex: 116 }} aria-hidden="true">
          <path data-hood-parting="" d={parting.edges} fill="none" stroke="#141414" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
        {layerLayouts.map(layout => {
          const { id, side, transform, alignOffset, bbox } = layout;
          const sourceLayer = trouserPocketLayers === layers ? layout.sourceLayer
            : trouserPocketLayers.find(layer => layer.id === layout.sourceLayer.id) ?? layout.sourceLayer;
          if (overriddenTrimIds.has(id)) return null;
          if (stitchingHidden && /stitch/i.test(`${id} ${sourceLayer.displayName ?? ''}`)) return null;
          if (garmentType === 'trousers' && labelEditor?.interior &&
              ['pocketFacingLeft','pocketFacingRight','pocketEdges','pocketZipTeeth','backPocket','pocket','pocketStitch','drawstring','eyelets','frontRiseSeam'].includes(id)) return null;
          if (garmentType === 'trousers' && overriddenTrimIds.has('backPocket') && ['pocket','pocketStitch'].includes(id)) return null;
          if (styledHoodieStitches && sourceLayer.displayName === 'Edge stitching' &&
              /^(bodyHem|sleeveHemLeft|sleeveHemRight)Stitching$/.test(id)) return null;
          if (id === 'stitchingHoodFacing' && !hoodZipMouth) return null;
          if (id === 'hoodiePocketStitching' && (tshirtStitching?.hidden || tshirtStitching?.added?.includes('pocket'))) return null;
          if (hoodieFront && ((hoodPocket || fullFrontZip) && ['pocket', 'hoodiePocketOutline', 'hoodiePocketStitching'].includes(id) ||
            addedHoodCord && id === 'drawstring' || hoodZipMouth && ['hoodOverlap', 'hoodFaceSeams'].includes(id))) return null;
          if (sourceLayer.id === 'stitching' && (garmentType === 'tshirt'||garmentType==='trousers'&&selection.base==='studio-sweatpants:performance') ||
              sourceLayer.id === 'bodyStitching' && styledHoodieStitches) {
            return <React.Fragment key="stitching">
              {stitchOpeningClip && <svg data-opening-live-part="" className="absolute h-0 w-0" aria-hidden><defs><clipPath id={`${openingClipPrefix}-stitch`} clipPathUnits="objectBoundingBox"><path d={stitchOpeningClip} transform="scale(0.00048828125)" clipRule="evenodd" /></clipPath></defs></svg>}
              <div className="pointer-events-none absolute inset-0" style={{ clipPath: stitchOpeningClip ? `url(#${openingClipPrefix}-stitch)` : undefined, zIndex: Math.min(sourceLayer.zIndex,90) }}>
                <TshirtStitchingLayer previewInk={!technicalView && !customAssetState?.importedGarment} layers={trouserPocketLayers} fit={fit ?? 'slim'} settings={tshirtStitching ?? {}} hems={tshirtHemStyles} fabricColor={fabricColor} threadFade={threadFade} />
              </div>
            </React.Fragment>;
          }
          const rawHem=/^(bodyHem|sleeveHem(?:Left|Right)|underlayerHem(?:Left|Right))$/.test(id)&&resolveHemSettings(tshirtHemStyles,id).finish==='none'&&sourceLayer.hemSource!=='uploaded';
          if(rawHem && selection?.base !== TANK_PRESET)return null;
          const scaleFixedAnchor =
            scaleGestureStorageId && transformStorageId(id) === scaleGestureStorageId
              ? activeScaleAnchor
              : null;
          const displayTransform = resolveLayerDisplayTransform(id, transform, bbox);
          const fabricPart = fabricParts.get(id);
          const material = fabricPart ? resolvePartMaterial(fabricAssignments, fabricPart, [...fabricParts.values()]) : undefined;
          const rawBodyEdge = id === 'base' && garmentType === 'tshirt' && detailView === 'front' && rawNeckEdge.length > 1
            ? rawNeckEdge.map(point => layerDisplayMatrix(layout).inverse().transformPoint(point)) : undefined;
          const rawBodyMask = rawBodyEdge && (() => {
            const start = rawBodyEdge[0], end = rawBodyEdge.at(-1)!;
            const cut = `M${start.x},0V${start.y}L${rawBodyEdge.slice(1).map(p => `${p.x},${p.y}`).join('L')}V0Z`;
            const maskId = openingClipPrefix + '-raw-body';
            return `<defs><mask id="${maskId}" maskUnits="userSpaceOnUse" width="2048" height="2048"><rect width="2048" height="2048" fill="white"/><path d="${cut}" fill="black"/></mask></defs>`;
          })();
          const hoodFace = hoodZipMouth && sourceLayer.svgRaw.includes('data-hood-face=');
          const shapedLayer = hoodFace ? (() => {
            const inverse = layerDisplayMatrix(layout).inverse();
            return { ...sourceLayer, svgRaw: joinHoodFaceToZip(sourceLayer.svgRaw,
              inverse.transformPoint(hoodZipMouth.left), inverse.transformPoint(hoodZipMouth.right)) };
          })() : rawBodyMask ? { ...sourceLayer, necklinePaintMask: rawBodyMask } : sourceLayer;
          const drawingLayer = threadFade && (/stitch/i.test(id) || shapedLayer.stitchSvg) ? { ...shapedLayer,
            ...(/stitch/i.test(id) ? { tint: washedThread(shapedLayer.tint, threadFade) } : {}), ...(shapedLayer.stitchSvg ? { stitchColor: washedThread(shapedLayer.stitchColor ?? '#b09c72', threadFade) } : {}) } : shapedLayer;

          return (
            <PreviewLayer
              key={`${sourceLayer.category}-${id}`}
              layerId={id}
              fabric={technicalView || sourceLayer.svgRaw.includes('data-drawn-hem-ribbing') || ribWidths?.[id] && ribsDrawn?.has(id) ||
                garmentType === 'hoodie' && selection?.hoodieStyle === 'crewneck' && id === 'neck' ? undefined : material?.fabric}
              textureIntensity={partTextureIntensity(fabricTextureIntensity, id) *
                (selection.hoodieFit === 'slim' && sourceLayer.assetId?.startsWith('studio-hoodie:') &&
                  /^(bodyHem|sleeveHemLeft|sleeveHemRight)$/.test(id) ? .65 : 1)}
              materialParts={[...fabricParts.values()]}
              partColors={partColors}
              constructionPanels={constructionPanels}
              semanticPanels={semanticPanels}
              panelInside={openingInsideColor}
              panellingEditor={panellingEditor}
              technicalView={technicalView}
              appearanceColor={sourceLayer.kind === 'solid' && id !== 'outline' ? partColors?.[id] : undefined}
              fabricAssignments={fabricAssignments}
              fabricTextureIntensity={fabricTextureIntensity}
              interior={material?.interior}
              openingCut={importedCloth ? importedCuts ? isInsideLayer(sourceLayer) ? id === 'innerBackNeck' ? importedCuts.hood : importedCuts.lining : sourceLayer.fabricRegion ? importedCuts.hood : importedCuts.ink : undefined
                : id === 'outline' || id === 'neckOutline' ? openings?.collarInkCut
                : hoodieFront && (id === 'hoodieBodyLinework' || id === 'bodyStitching' || id.startsWith('stitching') || sourceLayer.svgRaw.includes('data-hoodie-hem-ribs')) ? openings?.inkCut
                : id === 'neck' || id === 'neckRibs' || id === 'hoodieNeckRibs' ? openings?.collarCut
                : id === 'innerBackNeck' && detailBounds?.polo || hoodFace && id !== 'hoodFaceOutline' || openingGeometry.panels.some(panel => panel.id === id) ? openings?.removed : undefined}
              layer={drawingLayer}
              layers={layers}
              garmentWash={showWash ? washDraft ?? garmentWash : undefined}
              washBounds={washBounds}
              washTorso={washTorso}
              detailView={detailView}
              canvasSize={canvasSize}
              fabricColor={fabricColor}
              bodyColor={bodyColor}
              transform={displayTransform}
              bbox={bbox}
              alignOffset={alignOffset}
              clipSide={side}
              scaleFixedAnchor={scaleFixedAnchor}
            />
          );
        })}

        {!!openings?.placketFill.length&&(()=>{
          const repair='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="white" fill-rule="evenodd" d="'+openingPolygonPath(openings.placketFill)+'"/></svg>';
          const mask='url("data:image/svg+xml,'+encodeURIComponent(repair)+'")';
          const bodyPart=fabricParts.get('base'),bodyMaterial=bodyPart?resolvePartMaterial(fabricAssignments,bodyPart,[...fabricParts.values()]):undefined;
          const panelFill=(id:string,raw:string,fallback:string)=>{const part=fabricParts.get(id),material=part?resolvePartMaterial(fabricAssignments,part,[...fabricParts.values()]):undefined;return <InlineSvg key={id} raw={raw} fill={partColors?.[id]??fallback} fabricColor={bodyColor} fabric={material?.fabric??bodyMaterial?.fabric} interior={material?.interior??bodyMaterial?.interior} textureIntensity={partTextureIntensity(fabricTextureIntensity,id)}/>};
          const collarZ = layers.find(layer => layer.id === 'neck')?.zIndex ?? 32;
          return <div className="pointer-events-none absolute inset-0" data-polo-placket-fill="true" style={{zIndex:collarZ-1,maskImage:mask,WebkitMaskImage:mask,maskSize:'100% 100%',WebkitMaskSize:'100% 100%',maskRepeat:'no-repeat',WebkitMaskRepeat:'no-repeat'}}>
            {panelFill('base',repair.replace('fill="white"','fill="#000000"'),bodyColor)}
            {([-1,1] as const).map(side=>{
              const points=openings.placketFill.flat(2),center=detailBounds?(detailBounds.minX+detailBounds.maxX)/2:1024,top=Math.min(...points.map(point=>point[1]));
              const panel=poloRepairPanel(semanticPanels??[],{x:center+side*110,y:top+60});if(!panel)return null;
              const half='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><rect x="'+(side<0?0:center)+'" y="0" width="'+(side<0?center:2048-center)+'" height="2048" fill="#000000"/></svg>';
              return <div key={'adjacent-'+side} className="absolute inset-0" data-polo-adjacent-panel={panel.id}>{panelFill(panel.id,half,panel.fillOverride??partColors?.base??bodyColor)}</div>;
            })}
            {semanticPanels?.filter(panel=>panel.parentId==='base'&&(panel.seamIds.length>0||panel.fillOverride)).map(panel=><div key={panel.id} className="absolute inset-0" data-polo-panel-repair={panel.id}>{panelFill(panel.id,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="#000000" fill-rule="evenodd" d="'+panel.path+'"/></svg>',panel.fillOverride??partColors?.base??bodyColor)}</div>)}
            {layers.find(layer=>layer.id==='base')?.colourPanels?.map(panel=><div key={panel.id} className="absolute inset-0">{panelFill(panel.id,panel.svgRaw,panel.tint??partColors?.base??bodyColor)}</div>)}
          </div>;
        })()}

        {garmentType==='tshirt'&&!tankTop&&(technical||['slim','regular','boxy','oversized'].includes(fit??''))&&
          <TechnicalLinework previewInk={!technicalView && !customAssetState?.importedGarment} polo={Boolean(detailBounds?.polo)} completeOutline={!customAssetState?.importedGarment} visibleClip={stitchOpeningClip} onSurfacesChange={receiveVisibleSurfaces} repairOnly geometryMarkup={settledGeometry} colour={constructionColor(bodyColor)} stitchOnlyHems={['sleeveHemLeft','sleeveHemRight','bodyHem','underlayerHemLeft','underlayerHemRight'].join(',')}/>}
        {washBounds && (tshirtStitching?.added?.length || tshirtStitching?.lines?.length) ? <div className="pointer-events-none absolute inset-0" style={{ clipPath: stitchOpeningClip ? `url(#${openingClipPrefix}-sewn)` : undefined, zIndex: garmentType === 'hoodie' ? 44 : 90 }}>
          {stitchOpeningClip && <svg className="absolute h-0 w-0" aria-hidden><defs><clipPath id={`${openingClipPrefix}-sewn`} clipPathUnits="objectBoundingBox"><path d={stitchOpeningClip} transform="scale(0.00048828125)" clipRule="evenodd"/></clipPath></defs></svg>}
          <SewnStitchLayer layers={layers} settings={tshirtStitching} extras={extraSeams} bounds={washBounds} view={detailView} colour={stitchingColor ?? '#B0B0B0'} fabric={fabricColor} partColors={partColors} threadFade={threadFade} zIndex={1}/></div> : null}
        {stitchLineTools && washBounds && <StitchLineEditor key={`lines-${detailView}`} lines={normaliseStitchLines(tshirtStitching?.lines)} bounds={washBounds} view={detailView} tools={stitchLineTools}/>}
        {poloLeafEdge && <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{zIndex:252}} aria-hidden="true">
          <path data-polo-leaf-edge="" d={poloLeafEdge} fill="none" stroke={constructionColor(bodyColor)} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
        {poloJoin && <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{zIndex:115}} aria-hidden="true">
          <path data-polo-zip-join="" d={poloJoin} fill="none" stroke={constructionColor(bodyColor)} strokeWidth="3.5" strokeLinecap="round"/>
        </svg>}
        {(rawNeckEdge.length > 1 || rawHoodEdge.length > 0) && <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{zIndex:115}} aria-hidden="true">
          {stitchOpeningClip && <defs><clipPath id={openingClipPrefix + '-raw-neck'}><path d={stitchOpeningClip} clipRule="evenodd"/></clipPath></defs>}
          <path data-raw-neck-edge="" d={rawNeckEdgeInk(rawNeckEdge)} fill="none"
            stroke={lightenHex(bodyColor, .58)} strokeWidth="1.65" strokeLinecap="round" opacity=".85"
            clipPath={stitchOpeningClip ? `url(#${openingClipPrefix}-raw-neck)` : undefined}/>
          {rawBackLipPath && <g data-raw-back-neck-edge="">
            <path d={rawBackLipPath} fill="none" stroke={bodyColor} strokeWidth="4.4" strokeLinejoin="round"/>
            <path d={rawNeckEdgeInk(rawBackLip, 1.8)} fill="none" stroke={lightenHex(bodyColor, .55)} strokeWidth="2" strokeLinecap="round"/>
          </g>}
          {rawHoodEdge.length > 0 && <path data-raw-hood-edge="" d={rawHoodEdge.map(rawNeckEdgeInk).join('')} fill="none"
            stroke={lightenHex(partColors?.hood ?? bodyColor, .62)} strokeWidth="1.7" strokeLinecap="round" opacity=".85"
            clipPath={stitchOpeningClip ? `url(#${openingClipPrefix}-raw-neck)` : undefined}/>}
        </svg>}
        {canvasOverlay}
        {savedPanelling?.seams.length? <PanellingReadOnlyOverlay {...savedPanelling}/>:null}
        {renderPanellingOverlay?.(panellingGeometry)}
        {editable && !panellingEditor?.enabled
          ? hitTargets.map(({ id, sourceLayer, side, transform, alignOffset, bbox }) =>
              bbox && (!semanticRegionIds.has(id) || importedMovableIds.includes(id)) && !semanticInkIds.has(id) && !overriddenTrimIds.has(id) && !customEditableIds.includes(id) && !id.startsWith('flap-') ? (
                <React.Fragment key={`hit-${id}`}>
                <LayerHitTarget
                  layerId={id}
                  displayName={
                    side
                      ? `${side === 'left' ? 'Left' : 'Right'} ${sourceLayer.displayName}`
                      : sourceLayer.displayName
                  }
                  onMaterialDrop={onMaterialDrop}
                  raw={technical&&id==='base'&&bodyHitSvg?bodyHitSvg:sourceLayer.svgRaw}
                  side={side}
                  zIndexBase={sourceLayer.zIndex}
                  bbox={bbox}
                  transform={technical&&id==='base'&&bodyHitSvg?{x:0,y:0,scale:1,rotation:0}:transform}
                  alignOffset={technical&&id==='base'&&bodyHitSvg?undefined:alignOffset}
                  selected={selectedLayerId === id||materialHighlightIds.includes(id)}
                  hovered={hoveredLayerId === id}
                  onHover={setHoveredLayerId}
                  onPointerDown={(e) => handleLayerPointerDown(id, e)}
                />
                {sourceLayer.colourPanels?.map((panel, index) => <LayerHitTarget key={panel.id}
                  layerId={panel.id} displayName={`${sourceLayer.displayName} panel ${index + 1}`}
                  raw={panel.svgRaw} side={side} zIndexBase={sourceLayer.zIndex + 0.5}
                  bbox={bbox} transform={transform} alignOffset={alignOffset}
                  selected={selectedLayerId === panel.id} onMaterialDrop={onMaterialDrop}
                  hovered={hoveredLayerId === panel.id} onHover={setHoveredLayerId}
                  onPointerDown={event => handleLayerPointerDown(panel.id, event)} />)}
                </React.Fragment>
              ) : null,
            )
          : null}

        {editable && constructionRegions && <ConstructionRegionHitTargets
          regions={constructionRegions.regions.filter(region => region.view === detailView && !importedMovableIds.includes(region.id)
            // A part split by a seam is picked panel by panel; its own target would cover them.
            && !(onMaterialDrop && semanticPanels?.some(panel => panel.seamIds.length > 0 && panel.parentId === region.id))
            // A zip that was restyled replaced its drawn tape and pull: they are not there to point at any more.
            && !replacedZipParts.has(region.id))
            .map(region => { const shown = layers.find(layer => layer.id === region.id)?.shownPath; return shown && shown !== region.path ? { ...region, path: shown } : region; })}
          selectedId={selectedLayerId} linkedIds={materialHighlightIds} onSelect={onSelectedLayerChange} onMaterialDrop={onMaterialDrop} />}

        {editable&&onMaterialDrop&&semanticPanels?.filter(panel=>panel.seamIds.length>0).map(panel=><SeamPanelMaterialTarget key={panel.id} panel={panel} selected={selectedLayerId===panel.id} hovered={hoveredLayerId===panel.id} onHover={setHoveredLayerId} onSelect={onSelectedLayerChange} onMaterialDrop={onMaterialDrop}/>)}

        {onFlapToggle && customAssetState?.importedGarment && <FlapTargets garment={customAssetState.importedGarment} view={detailView} onToggle={onFlapToggle} />}
        {onHoodToggle && hoodTarget && <HoodToggleTarget path={hoodTarget.path} down={hoodTarget.down} onToggle={onHoodToggle} />}

        {stitchEditor && stitchGeometry && focusedStitchRegion && <StitchRegionOverlay geometry={stitchGeometry}
          hems={tshirtHemStyles} editor={{ ...stitchEditor, region: focusedStitchRegion }} />}

        {(creationEditing || Boolean(selectedLayerId && importedMovableIds.includes(selectedLayerId))) && !washEditable && !labelEditor && !stitchEditor && !hemEditor && selectedLayout?.bbox && selectedLayerId && (!semanticRegionIds.has(selectedLayerId) || importedMovableIds.includes(selectedLayerId)) && !semanticInkIds.has(selectedLayerId) && !customEditableIds.includes(selectedLayerId) && selectedDisplayTransform ? (
          <SelectionOutline
            bbox={selectedLayout.bbox}
            transform={selectedDisplayTransform}
            alignOffset={selectedLayout.alignOffset}
            scaleFixedAnchor={activeScaleAnchor}
            zIndex={SELECTED_LAYER_Z + 20}
            onMove={editable ? (e) => startGesture(selectedLayerId, e, 'move') : undefined}
            onScale={editable ? (e, anchor) => startGesture(selectedLayerId, e, 'scale', anchor) : undefined}
            onRotate={editable ? (e) => startGesture(selectedLayerId, e, 'rotate') : undefined}
          />
        ) : null}
        {creationEditing && editable && !hemEditor && onCustomAssetTransformChange && <CustomAssetEditorOverlay state={customAssetState ?? {}} garmentType={garmentType}
          fit={fit ?? 'slim'} view={detailView} selectedId={selectedLayerId} canvasSize={canvasSize}
          onSelect={id => onSelectedLayerChange?.(id)} onChange={onCustomAssetTransformChange}
          onCollarChange={onCustomCollarEditsChange} cameraScale={previewCamera.scale} />}
        {stockPocket && detailBounds && <GarmentDetailsOverlay view={detailView} details={[stockPocket]} bounds={detailBounds} />}
        {(insideLoop || insideNeckLabel) && loopSeam !== undefined && detailBounds && <div data-interior-back-neck="" className="pointer-events-none absolute inset-0 z-[145]">
          <svg viewBox="0 0 2048 2048" className="h-full w-full" role="img" aria-label="Inside back neckline with hanging loop">
            <g transform={`translate(1024 ${loopSeam})`}>
              <path d="M-400 -320H400V320H-400Z" fill={lightenHex(bodyColor, .15)}/>
              <path d="M-400 -320H400V-76Q0 68 -400 -76Z" fill={partColors?.hood ?? bodyColor}/>
              <path d="M-400 -76Q0 68 400 -76" fill="none" stroke={constructionColor(bodyColor)} strokeWidth="4"/>
              <path d="M-400 -66Q0 78 400 -66" fill="none" stroke={stitchingColor ?? '#B0B0B0'} strokeWidth="2" strokeDasharray="5 4"/>
            </g>
          </svg>
        </div>}
        {neckCloseUpLoop && loopSeam !== undefined && detailBounds && <svg viewBox="0 0 2048 2048" className={`pointer-events-none absolute inset-0 ${labelEditor ? "z-[146]" : "z-[251]"} h-full w-full`} aria-label="Inside hanging loop">
          <g transform={`translate(${1024 + loopShift} ${loopSeam})`}>
              <svg x={-(detailBounds.maxX - detailBounds.minX) * .0225} y="1" width={(detailBounds.maxX - detailBounds.minX) * .045} height={(detailBounds.maxX - detailBounds.minX) * .036}
                viewBox="0 0 30 24" style={{'--detail-fill':neckCloseUpLoop.fill,'--detail-outline':neckCloseUpLoop.outline} as React.CSSProperties}
                dangerouslySetInnerHTML={{__html: detailAsset(neckCloseUpLoop).svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>[\s\S]*$/g, '')}}/>
              {insideLoop && onDetailSelect && <rect data-detail-id={insideLoop.id} role="button" tabIndex={0} aria-label="Edit hanging loop"
                className="pointer-events-auto cursor-pointer focus-visible:stroke-white"
                x={-(detailBounds.maxX - detailBounds.minX) * .025} y="0"
                width={(detailBounds.maxX - detailBounds.minX) * .05} height={(detailBounds.maxX - detailBounds.minX) * .038}
                fill="transparent" style={{ cursor: 'ew-resize', touchAction: 'none' }} onPointerDown={event => dragLoop(event, insideLoop.id)}
                onClick={event => {
                  event.stopPropagation();
                  window.dispatchEvent(new CustomEvent('ceriga-edit-hanging-loop', { detail: insideLoop.id }));
                }}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  event.stopPropagation();
                  window.dispatchEvent(new CustomEvent('ceriga-edit-hanging-loop', { detail: insideLoop.id }));
                }}/>}
          </g>
        </svg>}
        {detailBounds && onDetailsChange && trouserPockets.length > 0 &&
          <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{ zIndex: 140 }}>
            {trouserPockets.filter(detail => !overriddenTrimIds.has(detail.sourceLayerId)).map(detail => {
              const width = detail.draftedPocket!.width * (detailBounds.maxX - detailBounds.minX);
              const height = width / detail.draftedPocket!.ratio;
              const edit = () => {
                const placed = { ...detail, id: crypto.randomUUID(), selected: true };
                onDetailsChange([...garmentDetails.map(item => item.selected ? { ...item, selected: false } : item), placed]);
                onDetailSelect?.(placed.id);
              };
              return <rect key={detail.id} x={detailBounds.minX + detail.x * (detailBounds.maxX - detailBounds.minX) - width / 2}
                y={detailBounds.minY + detail.y * (detailBounds.maxY - detailBounds.minY) - height / 2} width={width} height={height}
                fill="transparent" className="pointer-events-auto cursor-pointer" role="button" tabIndex={0} aria-label={`Select ${detail.name}`}
                onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); edit(); }}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); edit(); } }}/>;
            })}
          </svg>}
        {garmentDetails.length > 0 && !(garmentType === 'trousers' && labelEditor?.interior) && (() => {
          const bodyBounds = detailBounds;
          return bodyBounds ? <GarmentDetailsOverlay key={detailView} view={detailView}
            details={garmentType==='trousers'&&detailView==='back'?visibleDetailHardware.filter(detail=>
              !detail.draftedPocket||!['pocketFacingLeft','pocketFacingRight'].includes(detail.sourceLayerId??'')):visibleDetailHardware} bounds={bodyBounds}
            selectedId={selectedDetailId} onSelect={onDetailSelect} fabric={outsideColour ?? partColors?.base ?? bodyColor} neckband={layerColour(rowParts?.band) ?? neckLayerColour} rowCloth={rowParts?.cloth}
            editor={detailEditor}
            onChange={onDetailsChange ? details => onDetailsChange([...garmentDetails.flatMap(detail => {
              if ((detail.view ?? 'front') !== detailView || (openingStage !== 'final' && detail.opening)) return [detail];
              if (!visibleDetailHardware.some(candidate => candidate.id === detail.id)) return [detail];
              const next = details.find(candidate => candidate.id === detail.id);
              return next ? [{ ...next, variant: detail.variant, splitPocketGap: undefined, integratedCordLock: undefined }] : [];
            }), ...details.filter(candidate => !garmentDetails.some(detail => detail.id === candidate.id)).map(detail => ({...detail,view:detailView}))]) : undefined} /> : null;
        })()}
        {detailBounds && openingStage !== 'before' && liveDetails.some(detail => detail.opening) && <OpeningConstruction stage={openingStage} details={liveDetails} bounds={detailBounds} selectedId={selectedDetailId}
          onSelect={onDetailSelect} stitching={tshirtStitching} shaping={detailEditor?.part !== 'pull'}
          onDraftChange={draft => { setOpeningDraft(draft); detailEditor?.onDraftChange?.(draft); }}
          onChange={onDetailsChange && !detailEditor?.pullsOnly ? next => onDetailsChange(garmentDetails.map(detail => detail.id === next.id ? next : detail)) : undefined} />}
        {(garmentType === 'tshirt' || garmentType === 'hoodie' || garmentType === 'trousers' || customAssetState?.importedGarment) && garmentLabels.length > 0 && <GarmentLabelOverlay
          labels={insideNeckLabelLayer ? garmentLabels.filter(label => label.category === 'neck' || label.position.startsWith('neck-')) : garmentLabels} view={insideNeckLabelLayer ? 'front' : detailView} referenceWidthMm={labelReferenceWidthMm}
          manualPlacement={Boolean(customAssetState?.importedGarment)} manualBounds={detailBounds}
          interior={labelEditor?.interior} selectedId={labelEditor?.selectedId}
          onSelect={labelEditor?.onSelect} onChange={labelEditor?.onChange} onFocus={labelEditor?.onFocus}
          layers={[...(insideNeckLabelLayer ? [insideNeckLabelLayer] : []), ...layerLayouts.filter(layout => layout.bbox &&
            layout.sourceLayer.kind === 'solid' && (!insideNeckLabelLayer || layout.id === 'base')).map(layout => {
            const bbox = layout.bbox!;
            const transform = resolveLayerDisplayTransform(layout.id, layout.transform, bbox);
            const scale = resolveLayerScale(transform);
            const matrix = new DOMMatrix().translate(bbox.centerX + transform.x * 2048 / canvasSize, bbox.centerY + transform.y * 2048 / canvasSize)
              .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY).translate((layout.alignOffset?.x ?? 0) - bbox.centerX, (layout.alignOffset?.y ?? 0) - bbox.centerY);
            return { id: layout.id, svgRaw: layout.sourceLayer.svgRaw, bbox, matrix: matrix.toString() };
          })]} />}
        {renderMeasurements?.((zipSliding && settledLayoutsRef.current || layerLayouts).filter(layout => layout.bbox && layout.sourceLayer.kind === 'solid' && !overriddenTrimIds.has(layout.id)).map(layout => {
          const bbox = layout.bbox!;
          const transform = resolveLayerDisplayTransform(layout.id, layout.transform, bbox);
          const scale = resolveLayerScale(transform);
          const matrix = new DOMMatrix().translate(bbox.centerX + transform.x * 2048 / canvasSize, bbox.centerY + transform.y * 2048 / canvasSize)
            .rotate(transform.rotation).scale(scale.scaleX, scale.scaleY).translate((layout.alignOffset?.x ?? 0) - bbox.centerX, (layout.alignOffset?.y ?? 0) - bbox.centerY);
          const assetName = getGarmentSvgConfig(garmentType).stepCategories[6]?.includes(layout.sourceLayer.category)
            ? `${layout.sourceLayer.category}: ${layout.sourceLayer.displayName}` : undefined;
          return { id: layout.id, svgRaw: layout.sourceLayer.svgRaw, bbox, matrix: matrix.toString(), assetName, shoulderPoint:layout.sourceLayer.measurementShoulder, underarmPoint:layout.sourceLayer.measurementUnderarm };
        }), detailBounds)}
        {washEditable && showWash && garmentWash && washBounds && washTool && onWashChange && onWashToolChange && <WashEditor
          key={detailView} wash={washDraft ?? garmentWash} bounds={washBounds} view={detailView} tool={washTool}
          onToolChange={onWashToolChange} onDraft={setWashDraft} onCommit={onWashChange} />}
        {fadeEditor && !washEditable && showWash && washBounds && onWashChange && garmentWash?.fades?.length ? <FadeEditor key={`fades-${detailView}`}
          fades={garmentWash.fades} bounds={washBounds} view={detailView} selectedId={fadeEditor.selectedId} onSelect={fadeEditor.onSelect}
          onChange={fades => onWashChange({ ...garmentWash, fades })} /> : null}
      </div>

      {collarContourError && <p role="alert" className="sr-only">
        Garment geometry preparation failed. The original preview is still shown.
      </p>}
      {hemEditor && <div className="pointer-events-none absolute left-2 top-2 z-[260] bg-white/90 px-2 py-1 text-xs text-[#171717]">
        {hemEditor.regions.find(region => region.id === hemEditor.region)?.name}
      </div>}
      {showSelectionHint&&toolHint ? (
        <p className="pointer-events-none absolute -bottom-6 left-1/2 z-10 w-max max-w-full -translate-x-1/2 text-center text-[9px] leading-snug text-white/35">
          {toolHint}
        </p>
      ) : null}
    </div></TshirtPreviewInkContext.Provider></TechnicalDrawingContext.Provider></RegularConstructionContext.Provider>
  );
}
