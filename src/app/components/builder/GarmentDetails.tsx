import {TankDetailsLibrary} from './TankDetailsLibrary';
import { ILLUSTRATOR_ACCEPT } from '../../lib/illustrator';
import {TrouserDetailsLibrary,type TrouserDetailConstruction} from './TrouserDetailsLibrary';
import {mirrorZipCurve,zipRoute} from '../../lib/zipCurve';
import * as DetailMenu from '@radix-ui/react-dropdown-menu';
import {MoreHorizontal} from 'lucide-react';
import {useResponsiveBuilder,useBuilderWidth} from './shell/responsiveBuilder';
import { cordEnds, cordPull, EYELET_STYLES, pullCord, TIP_STYLES, type HoodieTrimSettings } from '../../data/hoodieTrimAssets';
import { AgletShapeEditor } from './shell/AgletShapeEditor';
import { CordTipPicker } from './shell/CordTipPicker';
import { useCerigaTranslation } from '../../i18n/i18n';
import {MaterialSelect} from './shell/MaterialSelect';
import {useTechnicalDrawing,normalizeTechnicalSvg,useTshirtPreviewInk} from '../../lib/technicalDrawing';
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Copy, CopyPlus, Plus, Upload, Trash2, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, ArrowDownToLine, Maximize, ZoomIn, AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, AlignStartVertical, AlignEndVertical } from 'lucide-react';
import type { GarmentView } from '../../data/garmentView';
import { createOpening, openingNecklineReach, garmentPanelSpanAtY, zipEdgeFit, zipNeckFit, type ZipEdgeFit } from '../../data/garmentOpenings';
import { OpeningControls } from './OpeningControls';
import { BUTTON_COLOUR, canOpenWithButtons, createButtonRow, opensCentreFront, pipingFor, type ButtonRowLength } from '../../data/buttonRow';
import { ButtonOpeningPrompt, ButtonOpeningTiles, ButtonRowControls } from './ButtonRowControls';
import { ButtonRowLayer, type ButtonRowCloth } from './ButtonRowLayer';
import { ZipLookControls } from './ZipLookControls';
import { ZipPullControls } from './ZipPullControls';
import { pullArtBox } from '../../data/zipLook';
import { isZipAsDrawn } from '../../data/importedZips';
import { GARMENT_DETAIL_ASSETS, GARMENT_DETAIL_OPTIONS, keepsDrawnPull, zipPullAngle, zipTabY, zipPullStyle, zipPullScale, zipHardwareGeometry, adjustZipPull, anchorHoodTrim, createGarmentDetail, detailAsset, detailAxisScale, detailPlacement, detailLocksProportions, detailScale, detailSvg, resizeGarmentDetail, detailRotation, alignGarmentZip, setDetailTransform, detailGesture, alignGarmentDetail,
  placeTrouserUtility, type GarmentDetail, type ZipArtworkFit, type GarmentDetailType, type GarmentDetailVariant, type DetailBounds, type DetailGuide, type DetailAlignment } from '../../data/garmentDetails';
import { ClothingFontPicker } from './shell/ClothingFontPicker';
import { ensureStudioFont } from '../../lib/studioFontCatalog';
import { PatchEditOverlay, type PatchTarget } from './PatchEditOverlay';
import { PatchControls } from './PatchControls';
import { PatchLibrary } from './PatchLibrary';
import { PatchPicture } from './PatchPicture';
import { AdvancedColorPopover } from './PrintStudioColorPopover';
function TrimColorFamilyPicker({label,value,onChange,onClear}:{label:string;value?:string;onChange:(hex:string)=>void;onClear?:()=>void}) {
  return <div className="detail-colour-field"><AdvancedColorPopover value={value ?? '#FFFFFF'} onChange={onChange} colourLibrary={false}>
    <button type="button" className="detail-colour-chip" aria-label={label}><i style={{background:value ?? '#FFFFFF'}}/><span>{label.replace(/ colour$/, '')}<small>{value ?? 'Inherited'}</small></span></button>
  </AdvancedColorPopover>{onClear && <button type="button" className="detail-colour-reset" aria-label={`Reset ${label.toLowerCase()}`} onClick={onClear}>Reset</button>}</div>;
}

import { formatMeasurementDisplay, parseMeasurementInput, type MeasurementUnit } from '../../lib/measurements';
import { isEnamel, patchRatio, patchSettings, refitPatch } from '../../data/garmentPatches';
import { friendlyError } from '../../lib/friendlyError';
import { PATTERN_THROUGH, usePatternedTrims } from '../../lib/patternedTrims';

interface DetailEditorProps {
  details: GarmentDetail[];
  selectedId?: string | null;
  onSelect: (id: string | null) => void;
  onChange: (details: GarmentDetail[]) => void;
  editor?: DetailEditorState;
}

export interface DetailEditorState {
  part: 'zip' | 'pull';
  closeUp: boolean;
  onPartChange: (part: 'zip' | 'pull') => void;
  onCloseUpChange: (closeUp: boolean) => void;
  snap?: boolean;
  onSnapChange?: (snap: boolean) => void;
  openingSnap?: boolean;
  onOpeningSnapChange?: (snap: boolean) => void;
  draft?: GarmentDetail | null;
  onDraftChange?: (draft: GarmentDetail | null) => void;
  openingStage?: 'before' | 'path' | 'construction' | 'final';
  onOpeningStageChange?: (stage: 'before' | 'path' | 'construction' | 'final') => void;
  /** Away from the Details page only zip pulls can be dragged; a double-click on a detail opens its controls. */
  pullsOnly?: boolean;
  onOpenDetail?: (id: string) => void;
}

function DetailNumberInput({ value, onChange, label, step = .1, min, max }: { value: number; onChange: (value: number) => void; label: string; step?: number; min?: number; max?: number }) {
  const [text, setText] = useState<string | null>(null);
  return <input type="number" step={step} min={min} max={max} aria-label={label} value={text ?? Number(value.toFixed(1))}
    onFocus={() => setText(String(Number(value.toFixed(1))))} onBlur={() => setText(null)}
    onChange={event => { setText(event.target.value); if (Number.isFinite(event.target.valueAsNumber)) onChange(event.target.valueAsNumber); }}
    className="mt-1 w-full min-w-0 rounded border border-white/15 bg-white/5 p-2 text-white" />;
}

export function DetailPositionControls({ detail, bounds, onChange, referenceWidthCm, unit = 'cm', view='front' }: { view?:GarmentView; detail: GarmentDetail; bounds: DetailBounds; onChange: (detail: GarmentDetail) => void; referenceWidthCm: number; unit?: MeasurementUnit }) {
  const [error, setError] = useState('');
  const placement = detailPlacement(detail, bounds);
  const bodyWidth = bounds.maxX - bounds.minX;
  const bodyHeight = bounds.maxY - bounds.minY;
  const cmPerUnit = referenceWidthCm / bodyWidth;
  const display = (designUnits: number) => Number(Number(formatMeasurementDisplay(String(designUnits * cmPerUnit), unit)).toFixed(unit==='in'?2:1));
  const values = { x: display(placement.x * bodyWidth), y: display(placement.y * bodyHeight), width: display(placement.width), height: display(placement.height), rotation: detailRotation(detail) };
  // A bent zip flips by mirroring its path, so the opening in the fabric follows it.
  const flip = (axis: 'x' | 'y'): GarmentDetail => detail.opening?.curve?.length ? { ...detail, opening: { ...detail.opening, curve: mirrorZipCurve(detail.opening, axis === 'y') } }
    : axis === 'x' ? { ...detail, flipX: !detail.flipX } : { ...detail, flipY: !detail.flipY };
  const labels = { x: 'Centre from left', y: 'Centre from top', width: 'Width', height: detail.type === 'patch' ? 'Height' : 'Length', rotation: 'Rotation' };
  return <details open className="border-y border-white/15 py-3">
    <summary className="cursor-pointer text-xs font-semibold text-white">Position &amp; size</summary>
    <p className="mt-2 text-[10px] leading-relaxed text-white/50">Size M · {formatMeasurementDisplay(String(referenceWidthCm), unit)} {unit} {bounds.trousers?'hip width':'chest'}. Position is measured to the detail centre.</p>
    {detail.type==='pocket'&&<div className="detail-quick-placement" role="group" aria-label="Quick pocket placement">{(bounds.trousers?[{label:'Left hip',x:.14,y:.17},{label:'Right hip',x:.86,y:.17},{label:'Left thigh',x:.25,y:.42},{label:'Right thigh',x:.75,y:.42}]:[{label:'Left chest',x:view==='front'?.72:.28,y:.32},{label:'Centre',x:.5,y:.32},{label:'Right chest',x:view==='front'?.28:.72,y:.29}]).map(p=><button type="button" key={p.label} onClick={()=>onChange(setDetailTransform(detail,bounds,{x:p.x,y:p.y}))}>{p.label}</button>)}</div>}
    <div className="mt-3 grid grid-cols-2 gap-3">
      {(['x', 'y', 'width', 'height', 'rotation'] as const).map(field => <label key={field} className="min-w-0 text-[11px] capitalize text-white/60">
        {labels[field]} ({field === 'rotation' ? 'deg' : unit})
        <DetailNumberInput key={`${detail.id}-${unit}`} step={field === 'rotation' ? 1 : .1} label={`Detail ${labels[field].toLowerCase()} (${field === 'rotation' ? 'deg' : unit})`} value={values[field]}
          onChange={value => {
            const designUnits = Number(parseMeasurementInput(String(value), unit)) / cmPerUnit;
            const converted = field === 'x' ? designUnits / bodyWidth : field === 'y' ? designUnits / bodyHeight : field === 'rotation' ? value : designUnits;
            const next = setDetailTransform(detail, bounds, { [field]: converted });
            setError(next === detail ? 'That size or rotation does not fit here. Move the detail or use a smaller value.' : '');
            if (next !== detail) onChange(next);
          }} />
      </label>)}
    </div>
    {error && <p role="status" className="mt-2 text-[11px] text-amber-300">{error}</p>}
    <div role="group" aria-label="Detail alignment" className="mt-3 flex flex-wrap gap-2">
      {([
        ['horizontal', 'Centre horizontally on garment', AlignHorizontalJustifyCenter], ['vertical', 'Centre vertically in panel', AlignVerticalJustifyCenter],
        ['top', 'Align to panel top', AlignStartVertical], ['bottom', 'Align to bottom hem', AlignEndVertical],
      ] as const).map(([alignment, label, Icon]) => <button key={alignment} type="button" aria-label={label} title={label}
        onClick={() => onChange(alignGarmentDetail(detail, bounds, alignment as DetailAlignment))}
        className="flex h-9 w-9 items-center justify-center rounded border border-white/15 text-white"><Icon size={16} /><span>{alignment==='horizontal'?'Centre X':alignment==='vertical'?'Centre Y':alignment==='top'?'Top':'Hem'}</span></button>)}
    </div>
    <div role="group" aria-label="Detail orientation" className="mt-2 flex gap-2">
      {[
        { label: 'Rotate detail left 90 degrees', icon: RotateCcw, action: () => onChange(setDetailTransform(detail, bounds, { rotation: detailRotation(detail) - 90 })) },
        { label: 'Rotate detail right 90 degrees', icon: RotateCw, action: () => onChange(setDetailTransform(detail, bounds, { rotation: detailRotation(detail) + 90 })) },
        { label: 'Flip detail horizontally', icon: FlipHorizontal2, pressed: detail.flipX ?? false, action: () => onChange(flip('x')) },
        { label: 'Flip detail vertically', icon: FlipVertical2, pressed: detail.flipY ?? false, action: () => onChange(flip('y')) },
      ].map(({ label, icon: Icon, action, pressed }) => <button key={label} type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={action}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/15 text-white ${pressed ? 'bg-white/20' : 'bg-white/5'}`}><Icon size={16} /><span>{label.includes('left')?'Rotate left':label.includes('right')?'Rotate right':label.includes('horizontally')?'Flip X':'Flip Y'}</span></button>)}
    </div>
  </details>;
}

function ZipPullMeasurements({ detail, bounds, onChange, referenceWidthCm, unit }: { detail: GarmentDetail; bounds: DetailBounds; onChange: (detail: GarmentDetail) => void; referenceWidthCm: number; unit: MeasurementUnit }) {
  const placement = detailPlacement(detail, bounds);
  const sourceWidth = Number(new DOMParser().parseFromString(detailAsset(detail).svg, 'image/svg+xml').documentElement.getAttribute('viewBox')?.split(/\s+/)[2]) || 48;
  const geometry = zipHardwareGeometry(detail, sourceWidth, sourceWidth * placement.height / placement.width);
  const factor = placement.width / sourceWidth * geometry.hardwareScale * zipPullScale(detail);
  const cmPerUnit = referenceWidthCm / (bounds.maxX - bounds.minX);
  const display = (designUnits: number) => Number(formatMeasurementDisplay(String(designUnits * cmPerUnit), unit));
  const width = display(28 * factor);
  const height = display((zipPullStyle(detail).id === 'short' ? 22 : 50) * factor);
  const trackLength = display(geometry.travel * placement.width / sourceWidth);
  const sliderScale = Math.max(.5, Math.min(1.25, detail.zipSliderScale ?? 1));
  const sliderFactor = placement.width / sourceWidth * geometry.hardwareScale * sliderScale;
  return <details open className="border-b border-white/15 pb-3"><summary className="cursor-pointer text-xs text-white">Pull position &amp; size</summary>
    <p className="mt-2 text-[10px] text-white/50">Drawing-scaled pull envelope, size M. Width and length stay proportional. Travel is measured from the top stop.</p>
    <div className="mt-3 grid grid-cols-2 gap-3 text-[11px] text-white/60">
      {(['width', 'height'] as const).map(axis => <label key={axis} className="capitalize">{axis === 'height' ? 'Length' : 'Width'} ({unit})<DetailNumberInput key={`${detail.id}-${unit}`} label={`Zip pull ${axis === 'height' ? 'length' : 'width'} (${unit})`} value={axis === 'width' ? width : height}
        onChange={value => onChange({ ...detail, zipPullScale: zipPullScale({ zipPullScale: zipPullScale(detail) * value / (axis === 'width' ? width : height) }) })} /></label>)}
      {detail.variant !== 'zip-07' && <label>Travel from top ({unit})<DetailNumberInput key={`${detail.id}-${unit}`} label={`Zip pull travel (${unit})`} value={(detail.zipSliderPosition ?? (detail.variant === 'zip-05' ? .34 : 0)) * trackLength} min={0} max={trackLength}
        onChange={value => onChange({ ...detail, zipSliderPosition: trackLength > 0 ? Math.max(0, Math.min(1, value / trackLength)) : 0 })} /></label>}
      {(['width', 'length'] as const).map(axis => {
        const dimension = display((axis === 'width' ? 16 : 22) * sliderFactor);
        return <label key={axis}>Slider {axis} ({unit})<DetailNumberInput key={`${detail.id}-${unit}`} label={`Zip slider ${axis} (${unit})`} value={dimension}
          onChange={value => onChange({ ...detail, zipSliderScale: Math.max(.5, Math.min(1.25, sliderScale * value / dimension)) })} /></label>;
      })}
    </div>
  </details>;
}

/** A copy of a drawn zip is an ordinary zip: it no longer belongs to the drawing. */
const freeZip = (detail: GarmentDetail): Partial<GarmentDetail> => detail.zipDrawing ? { importedClosureId: undefined, importedClosureParts: undefined, zipDrawing: undefined, zipAsDrawn: undefined, zipSliderPosition: 0,
  ...(detail.opening ? { opening: { ...detail.opening, rails: undefined } } : {}) } : {};
function DetailArtwork({ detail, ratio, joinedNeckline, garmentWidth, integratedPlacket, fit }: {
  fit?: ZipEdgeFit | ZipArtworkFit;
  detail: GarmentDetail; ratio: number; joinedNeckline: boolean; garmentWidth: number; integratedPlacket: boolean;
}) {
  const technical=useTechnicalDrawing();
  const previewInk = useTshirtPreviewInk();
  const [fontRevision, setFontRevision] = useState(0);
  useEffect(() => { const font = detail.patch?.textFont; let alive = true; if (font) void ensureStudioFont(font)?.then(() => {if (alive) setFontRevision(v => v + 1)}).catch(() => {}); return () => {alive = false}; }, [detail.patch?.textFont]);
  const sourceWidth=Number(new DOMParser().parseFromString(detailAsset(detail).svg,'image/svg+xml').documentElement.getAttribute('viewBox')?.split(/\s+/)[2])||48;
  const normalize=(raw:string)=>technical && !(detail.type === 'patch' && !detail.customAsset) && !(previewInk && detail.type === 'zip')
    ? normalizeTechnicalSvg(raw,garmentWidth/sourceWidth,'outline',false,previewInk) : raw;
  const clipId = useId();
  const body = useMemo(() => detailSvg(detail, ratio, 'body', joinedNeckline, integratedPlacket, true, fit && { ...fit, clipId }), [fit, ratio, joinedNeckline, integratedPlacket, detail.type, detail.variant, detail.scale, detail.scaleX, detail.scaleY,
    detail.fill, detail.outline, detail.stitch, detail.hardware, detail.zipSliderColor, detail.zipSliderScale, detail.zipTeethColor, detail.zipTeeth, detail.zipTab, detail.zipPullColor, detail.zipPullSide, detail.zipSliderPosition, detail.zipBottomOpening, detail.zipPullStyle, detail.zipPullMaterial, detail.zipPullArt, detail.zipPullScale, detail.zipHardwareScale, detail.flipX, detail.flipY, detail.catalogueAsset, detail.customAsset, detail.patch, detail.hoodieTrim, detail.integratedCordLock, detail.splitPocketGap, detail.opening, detail.id, fontRevision]);
  return <><span data-placket-preview={detail.variant === 'zip-07' ? detail.placketPreviewOpen ? 'open' : 'closed' : undefined} className={`pointer-events-none absolute inset-0 [&>svg]:h-full [&>svg]:w-full ${detail.type === 'drawstring' ? '[&>svg]:overflow-visible' : ''}`} dangerouslySetInnerHTML={{ __html: normalize(body) }} />
    {detail.type === 'zip' && !detail.customAsset && <span className="pointer-events-none absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: normalize(detailSvg(detail, ratio, 'pull', false, false, false, fit)) }} />}</>;
}

const detailCategoryLabels: Partial<Record<GarmentDetailType, string>> = {
  utility:'Utility details', zip: 'Zips', patch: 'Patches & pins', eyelet: 'Cord holes (eyelets)', aglet: 'Cord tips (aglets)', toggle: 'Cord locks',
};
const categoryLabel = (type: GarmentDetailType) => detailCategoryLabels[type] ?? `${GARMENT_DETAIL_ASSETS[type].label}s`;
const primaryDetailCategories = ['pocket', 'zip', 'button', 'patch'] as const;
const hoodTrimCategories = ['drawstring', 'toggle', 'hoodDetail'] as const;
const canCopyToOtherSide = (detail: GarmentDetail) => !detail.opening && !['drawstring', 'hoodDetail'].includes(detail.type) && !detail.variant?.startsWith('hoodie-');
const thumbnail = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg.replace(
  /var\(--detail-(fill|outline|stitch|hardware), (?:none|black)\)/g,
  (_, channel: 'fill' | 'outline' | 'stitch' | 'hardware') => ({ fill: '#B7BDC6', outline: '#25282C', stitch: '#FFFFFF', hardware: '#E1E4E8' }[channel]),
))}`;

function HoodieTrimControls({ detail, onChange, bounds }: {
  detail: GarmentDetail; onChange: (patch: Partial<GarmentDetail>) => void; bounds?: DetailBounds;
}) {
  const { t: cordText } = useCerigaTranslation();
  const settings = detail.hoodieTrim ?? {};
  const update = (patch: Partial<HoodieTrimSettings>) => onChange({ hoodieTrim: { ...settings, ...patch } });
  const materialOptions = detail.type === 'pocket' ? ['Main fabric', 'Contrast fabric', 'Ripstop']
    : detail.type === 'drawstring' ? ['Cotton', 'Polyester', 'Nylon', 'Elastic'] : ['Metal', 'Plastic', 'Rubber', 'Thread'];
  const positions = [
    ['Centre chest', .5, .35], ['Left chest', .73, .35], ['Right chest', .27, .35],
    ['Lower front', .5, .79], ['Lower left', .75, .79], ['Lower right', .25, .79],
    ['Side seam', .95, .69], ['Upper back', .5, .29], ['Centre back', .5, .49],
    ['Upper sleeve', -.10, .31], ['Bicep', -.16, .42], ['Elbow', -.18, .57],
    ['Forearm', -.22, .77], ['Cuff', -.24, .95], ['Bottom hem', .5, .97],
    ['Left hem', .8, .95], ['Right hem', .2, .95], ['Adjustable hem', .83, .93],
  ] as const;
  const hoodOnly = detail.type === 'drawstring' || detail.type === 'hoodDetail';
  return <details open className="detail-construction-fold">
    <summary>Trim construction</summary>
    <div className="patch-editor space-y-3">
      <label>Material<MaterialSelect aria-label="Trim material" value={settings.material ?? ''} onChange={event => update({ material: event.target.value })}>
        <option value="">Preset material</option>{materialOptions.map(value => <option key={value}>{value}</option>)}
      </MaterialSelect></label>
      <label>Finish<MaterialSelect aria-label="Trim finish" value={settings.finish ?? ''} onChange={event => update({ finish: event.target.value })}>
        <option value="">Preset finish</option><option>Matte</option><option>Satin</option><option>Polished</option>
      </MaterialSelect></label>
      {detail.type === 'hoodDetail' && <div className="hood-loop-position"><span>Position</span><div role="group" aria-label="Hanging loop position">{([['Left', -.7], ['Centre', 0], ['Right', .7]] as const).map(([name, value]) => <button key={name} type="button" aria-pressed={Math.abs((settings.loopOffset ?? 0) - value) < .01} onClick={() => update({ loopOffset: value })}>{name}</button>)}</div><input type="range" aria-label="Hanging loop offset" min={-1} max={1} step={.05} value={settings.loopOffset ?? 0} onChange={event => update({ loopOffset: event.currentTarget.valueAsNumber })} /></div>}
      {bounds && !['drawstring', 'toggle', 'hoodDetail'].includes(detail.type) && <label>Placement<MaterialSelect aria-label="Hoodie trim placement" value="" onChange={event => {
        const position = positions.find(([label]) => label === event.target.value);
        if (position) onChange({ x: position[1], y: detail.type === 'pocket' && position[0] === 'Right chest' ? .32 : position[2], placementArea: 'canvas', hoodAnchor: null });
        else if (bounds.hoodOpeningY !== undefined && event.target.value.startsWith('Hood')) {
          const anchor = (bounds.hoodOpeningY - bounds.minY) / (bounds.maxY - bounds.minY);
          const offset = event.target.value === 'Hood opening' ? 0 : event.target.value === 'Hood centre seam' ? -.13 : .045;
          onChange({ x: event.target.value === 'Hood side' ? .71 : .5, y: anchor + offset, placementArea: 'canvas', hoodAnchor: anchor });
        }
      }}>
        <option value="">Choose a placement</option>
        {!hoodOnly && positions.filter(([label]) => detail.view === 'back' ? !['chest','front'].some(word => label.toLowerCase().includes(word)) : !label.includes('back')).map(([label]) => <option key={label}>{label}</option>)}
        {bounds.hoodOpeningY !== undefined && ['Hood front', 'Hood opening', 'Hood side', 'Hood base', 'Hood centre seam'].map(label => <option key={label}>{label}</option>)}
      </MaterialSelect></label>}
      {detail.type === 'drawstring' && <>
        <label title="Eyelet: the reinforced hole the cord comes through">Cord hole (eyelet)<MaterialSelect aria-label="Drawstring eyelet" value={settings.eyelet ?? 'stitched'} onChange={event => update({ eyelet: event.target.value as HoodieTrimSettings['eyelet'] })}>
          {EYELET_STYLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </MaterialSelect></label>
        {detail.variant !== 'cord-elastic' && <label title="Aglet: the tip on the end of the cord">Cord tip (aglet)<MaterialSelect aria-label="Drawstring aglet" value={settings.tip ?? 'cylinder'} onChange={event => update({ tip: event.target.value as HoodieTrimSettings['tip'] })}>
          {TIP_STYLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </MaterialSelect></label>}
        {detail.variant !== 'cord-elastic' && settings.tip === 'custom' && <AgletShapeEditor value={settings.customTip} onChange={customTip => update({ customTip })} />}
      </>}
    </div>
    {detail.type === 'drawstring' && <details className="detail-construction-fold">
      <summary>Dimensions</summary>
      <div className="patch-editor space-y-3">
        {([['spacing', 'Cord spacing', .55, 1.45], ['thickness', 'Cord thickness', .65, 1.6], ['visibleLength', 'Visible cord length', .45, 1], ...(bounds?.hoodOpeningY === undefined ? [] : [['pull', cordText('hoodCord.tightness'), 0, 1]] as const), ['eyeletSize', 'Cord hole ring size', .7, 1.3], ['eyeletBore', 'Cord hole opening', .45, .75],
          ...(detail.variant === 'cord-elastic' ? [] : [['tipLength', 'Cord tip length', .6, 1.25], ['tipWidth', 'Cord tip width', .6, 1.45]] as const)] as const)
          .map(([key, label, min, max]) => <label key={key}>{label}<input type="range" aria-label={label} min={min} max={max} step=".05"
            value={settings[key] ?? (key === 'eyeletBore' ? .57 : key === 'pull' ? 0 : 1)} onChange={event => update({ [key]: event.currentTarget.valueAsNumber })} /></label>)}
      </div>
    </details>}
  </details>;
}

export function GarmentDetailsPanel({ details, selectedId, onSelect, onChange, color, view = 'front', onDuplicateToOtherView, onMoveToView, bounds, editor, copiedIds = [], builtins = [], referenceWidthCm, unit = 'cm', customUpload, hoodie = false, trousers, tankTop=false, onTankFinish, onTankOpenings }: DetailEditorProps & {
  hoodie?: boolean;
  tankTop?: boolean; onTankOpenings?:()=>void; onTankFinish?:(finish:string)=>void;
  trousers?:TrouserDetailConstruction;
  customUpload?: ReactNode; color: string; view?: GarmentView; onDuplicateToOtherView?: (detail: GarmentDetail) => void; bounds?: DetailBounds; copiedIds?: string[];
  onMoveToView?: (detail: GarmentDetail, view: GarmentView) => void;
  builtins?: GarmentDetail[];
  referenceWidthCm?: number;
  unit?: MeasurementUnit;
}) {
  const responsive=useResponsiveBuilder(),phone=useBuilderWidth()<768,workbenchRef=useRef<HTMLDivElement>(null);
  const [category, setCategory] = useState<GarmentDetailType>('pocket');
  const [hoodTrimCategory, setHoodTrimCategory] = useState<GarmentDetailType>('drawstring');
  const categories: GarmentDetailType[] = trousers?['pocket','drawstring','toggle','zip','utility','patch']:hoodie ? [...primaryDetailCategories, ...hoodTrimCategories] : [...primaryDetailCategories];
  const activeCategory = categories.includes(category) ? category : 'pocket';
  const hoodTrimsActive = hoodTrimCategories.some(type => type === activeCategory);
  const hoodOnly = activeCategory === 'drawstring' || activeCategory === 'toggle';
  const selectedHoodTrim = selectedId && details.find(detail => detail.id === selectedId)?.type === 'drawstring';
  const [builtinError, setBuiltinError] = useState('');
  const [localLibraryOpen,setLocalLibraryOpen]=useState(!selectedId);
  const libraryOpen=!details.some(detail=>!detail.hidden)||(responsive.detailMode?responsive.detailMode==='add':localLibraryOpen);
  const setLibraryOpen=(open:boolean)=>{setLocalLibraryOpen(open);responsive.setDetailMode(open?'add':'edit')};
  const previousSelection=useRef(selectedId);
  const selected = editor?.draft && editor.draft.id === selectedId ? editor.draft : details.find(detail => detail.id === selectedId);
  const asset = selected && detailAsset(selected);
  const visibleDetails=details.filter(d=>!d.hidden);
  const showLibrary=()=>{setLibraryOpen(true);if(phone)responsive.setInspectorSnap('full')};
  const editDetail=(id:string)=>{onSelect(id);setLibraryOpen(false);if(phone)responsive.setInspectorSnap('half')};
  useEffect(() => {
    const editLoop = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!details.some(detail => detail.id === id && detail.type === 'hoodDetail' && !detail.hidden)) return;
      editDetail(id);
    };
    window.addEventListener('ceriga-edit-hanging-loop', editLoop);
    return () => window.removeEventListener('ceriga-edit-hanging-loop', editLoop);
  }, [details, editDetail]);
  useEffect(()=>{if(selectedId&&selectedId!==previousSelection.current)setLibraryOpen(false);previousSelection.current=selectedId},[selectedId]);
  useEffect(()=>{if(responsive.detailAddRequest){showLibrary();responsive.onDetailAddHandled()}},[responsive.detailAddRequest]);
  useEffect(()=>{workbenchRef.current?.closest('.responsive-sheet-content,.builder-inspector')?.scrollTo({top:0,behavior:'smooth'})},[libraryOpen,selectedId]);
  const duplicateSelected=()=>{if(!selected||selected.buttonRow)return;const identity=createGarmentDetail(selected.type,details,selected.fill);const copy={...selected,id:identity.id,name:identity.name,sourceLayerId:undefined,arrangementId:undefined,selected:true,scale:detailScale(selected.scale),...freeZip(selected)};const next=bounds?setDetailTransform(copy,bounds,{x:selected.x+.04,y:selected.y+.04}):copy;onChange([...details,next]);editDetail(next.id)};
  const removeSelected=()=>{if(!selected)return;const remaining=selected.sourceLayerId||selected.zipDrawing||selected.buttonParts?details.map(d=>d.id===selected.id?{...d,hidden:true,selected:false}:d):details.filter(d=>d.id!==selected.id);onChange(remaining);const next=remaining.find(d=>!d.hidden);onSelect(next?.id??null);if(!next)showLibrary()};
  // Floating-bar actions (Duplicate / Remove) reuse the panel's own handlers, exactly as the ⋯ menu does.
  const detailActionRef=useRef({duplicateSelected,removeSelected});detailActionRef.current={duplicateSelected,removeSelected};
  useEffect(()=>{const onAction=(event:Event)=>{const action=(event as CustomEvent<string>).detail;if(action==='duplicate')detailActionRef.current.duplicateSelected();else if(action==='remove')detailActionRef.current.removeSelected()};window.addEventListener('ceriga-detail-action',onAction);return()=>window.removeEventListener('ceriga-detail-action',onAction)},[]);
  // The front opens one way at a time, so a new opening takes the place of the last one.
  const openWithButtons = (length: ButtonRowLength, from?: GarmentDetail) => {
    if (!bounds) return;
    const row = createButtonRow(details, bounds, length, from);
    editor?.onOpeningStageChange?.('final');
    onChange([...details.filter(detail => detail.id !== row.id && !opensCentreFront(detail)).map(detail => detail.selected ? { ...detail, selected: false } : detail), row]);
    editDetail(row.id);
  };
  const buttonsOpen = canOpenWithButtons(bounds, view);
  const update = (patch: Partial<GarmentDetail>) => onChange(details.map(detail => detail.id === selectedId ? { ...detail, ...patch } : detail));
  const add = (type: GarmentDetailType, variant?: GarmentDetailVariant, length?: 'quarter' | 'half' | 'full', overrides:Partial<GarmentDetail>={}) => {
    const fill = type === 'patch' ? '#D4D4D4' : type === 'drawstring' ? '#DDD6C7' : color;
    const overlay = { ...createGarmentDetail(type, details, fill, variant), view,...(tankTop?{freeResize:true}:{}),...Object.fromEntries(Object.entries(overrides).filter(([,value])=>value!==undefined)),
      ...(hoodie && type === 'pocket' && variant?.startsWith('hoodie-') ? { stitch: '#B0B0B0' } : {}) };
    let detail = type === 'zip' && bounds ? createOpening(overlay, bounds, trousers?'free':'neckline') : overlay;
    if (!trousers && view === 'front' && bounds && (variant === 'zip-06' || variant === 'zip-07')) {
      detail = alignGarmentZip(detail, bounds, 'full');
      if (variant === 'zip-06') detail = { ...detail, zipBottomOpening: .22, zipSliderPosition: .34 };
    }
    if (length && bounds) detail = alignGarmentZip(detail, bounds, length);
    if (bounds) detail = anchorHoodTrim(detail, bounds);
    if (bounds && trousers && type === 'utility') detail = placeTrouserUtility(detail, bounds);
    if (bounds && tankTop && type === 'utility' && ['tank-slit','tank-dropped-slit','tank-side-tape','tank-piping','tank-bartack','tank-mesh'].includes(variant ?? '')) {
      const bodyWidth=bounds.maxX-bounds.minX;
      const span=garmentPanelSpanAtY(bounds.openingGeometry,'base',bounds.minY+detail.y*(bounds.maxY-bounds.minY));
      if(span){
        const halfWidth=detailAsset(detail).width*bodyWidth*detailScale(detail.scale)/2;
        detail={...detail,x:(span[0]-bounds.minX+halfWidth+3)/bodyWidth};
      }
    }
    editor?.onOpeningStageChange?.('final');
    const nextDetails = (hoodie||trousers) && type === 'toggle' && !details.some(item => item.type === 'drawstring' && !item.hidden && (item.view ?? 'front') === 'front')
      ? [...details, { ...createGarmentDetail('drawstring', details, '#DDD6C7', 'cord-round'), view: 'front' as const, selected: false,...(trousers?{trouserAnchor:'waist' as const,drawstringPosition:'external' as const}:{}) }]
      : details;
    const retained = nextDetails.filter(item => !(detail.type === 'zip' && item.buttonRow && opensCentreFront(detail)) && !((hoodie && (type === 'toggle' || type === 'hoodDetail')||trousers&&['drawstring','toggle'].includes(type)) && item.type === type));
    onChange([...retained.map(item => item.selected ? { ...item, selected: false } : item), detail]);
    editDetail(detail.id);
    if (hoodie && type === 'hoodDetail') editor?.onCloseUpChange(true);
  };
  return <div ref={workbenchRef} className="detail-workbench space-y-5" data-mode={libraryOpen?'add':'edit'}>
    <div className="detail-mode-tabs" role="group" aria-label="Detail workspace"><button type="button" aria-pressed={!libraryOpen} disabled={!visibleDetails.length} onClick={()=>setLibraryOpen(false)}>Edit details <span>{visibleDetails.length}</span></button><button type="button" aria-pressed={libraryOpen} onClick={showLibrary}><Plus size={14}/>Add a detail</button></div>
    {!libraryOpen&&selected&&<div className="detail-switcher"><div className="detail-picker-caption"><label className="detail-field-caption">Editing · {view}</label>{phone&&<button type="button" className="detail-expand-editor" onClick={()=>responsive.setInspectorSnap(responsive.inspectorSnap==='full'?'half':'full')}>{responsive.inspectorSnap==='full'?'Show garment ↗':'Expand editor ↗'}</button>}</div><div><MaterialSelect aria-label="Choose detail to edit" value={selected.id} onChange={e=>editDetail(e.target.value)}>{visibleDetails.map(d=><option key={d.id} value={d.id}>{d.name}{d.buttonRow?.count===0 ? "" : ` · ${detailAsset(d).label}`}</option>)}</MaterialSelect><DetailMenu.Root><DetailMenu.Trigger className="detail-actions-trigger" aria-label="Detail actions"><MoreHorizontal size={19}/><span>Actions</span></DetailMenu.Trigger><DetailMenu.Portal><DetailMenu.Content className="detail-actions-menu" sideOffset={6} align="end" collisionPadding={12}><DetailMenu.Label>{selected.name}</DetailMenu.Label><DetailMenu.Item onSelect={duplicateSelected}><Copy size={15}/>Duplicate detail</DetailMenu.Item>{onDuplicateToOtherView&&canCopyToOtherSide(selected)&&<DetailMenu.Item disabled={copiedIds.includes(selected.id)} onSelect={()=>onDuplicateToOtherView(selected)}><CopyPlus size={15}/>Copy to {view==='front'?'back':'front'}</DetailMenu.Item>}<DetailMenu.Separator/><DetailMenu.Item className="detail-remove-action" onSelect={removeSelected}><Trash2 size={15}/>Remove detail</DetailMenu.Item></DetailMenu.Content></DetailMenu.Portal></DetailMenu.Root></div></div>}

    {editor?.onSnapChange && <label title="Aligns nearby centres and edges while dragging. Hold Alt to move freely." className="flex items-center gap-2 text-xs text-white/70"><input type="checkbox" aria-label="Snap to alignment guides" checked={editor.snap ?? true}
      onChange={event => editor.onSnapChange?.(event.target.checked)} />Snap to alignment guides</label>}
    {builtins.length > 0 && <div className="space-y-2"><h3 className="text-xs font-semibold text-white">Built-in trims</h3>
      {builtins.map(detail => <button key={detail.id} type="button" className="block w-full border-b border-white/15 py-2 text-left text-xs text-white/70"
        onClick={() => {
          if (!bounds) return;
          if (detail.draftedPocket) {
            const next = { ...detail, id: crypto.randomUUID(), selected: true };
            onChange([...details.filter(item => item.sourceLayerId !== detail.sourceLayerId), next]);
            editDetail(next.id);
            return;
          }
          if (!detail.catalogueAsset) return;
          const placed = detailPlacement(detail, bounds);
          const crop = detail.catalogueAsset.crop;
          if (Math.abs(placed.x - detail.x) > .00001 || Math.abs(placed.y - detail.y) > .00001 ||
            Math.abs(placed.width - (crop.maxX - crop.minX) * detailAxisScale(detail, 'x')) > .01 ||
            Math.abs(placed.height - (crop.maxY - crop.minY) * detailAxisScale(detail, 'y')) > .01) {
            setBuiltinError(`${detail.name} extends outside the editable body area. Its original placement has been kept.`);
            return;
          }
          setBuiltinError('');
          const next = { ...detail, id: crypto.randomUUID(), selected: true }; onChange([...details.filter(item => item.sourceLayerId !== detail.sourceLayerId), next]); onSelect(next.id);
        }}>
        Edit {detail.name}</button>)}
      {builtinError && <p role="status" className="text-xs text-amber-300">{builtinError}</p>}
    </div>}
    <section className="detail-library" hidden={!libraryOpen}><div className="detail-library-content">
      {tankTop?<TankDetailsLibrary view={view} add={add} onFinish={onTankFinish} onEditOpenings={onTankOpenings}/>:trousers?<TrouserDetailsLibrary construction={trousers} details={details} onChange={onChange} onSelect={editDetail} add={add} bounds={bounds} view={view}/>:<>
      <div role="group" aria-label="Detail category" className="detail-category-grid">
        {primaryDetailCategories.map(type => <button key={type} type="button"
          aria-pressed={activeCategory === type} onClick={() => setCategory(type)}>
          {type === 'zip' ? 'Zips & pulls' : categoryLabel(type)}
        </button>)}
        {hoodie && <button type="button" aria-pressed={hoodTrimsActive} onClick={() => setCategory(hoodTrimCategory)}>Hood trims</button>}
      </div>
      {hoodTrimsActive && <div role="group" aria-label="Hood trim category" className="detail-category-grid detail-subcategory-grid">
        {hoodTrimCategories.map(type => <button key={type} type="button" aria-pressed={activeCategory === type}
          onClick={() => { setHoodTrimCategory(type); setCategory(type); }}>
          {categoryLabel(type)}
        </button>)}
      </div>}
      {activeCategory === 'zip' && view === 'front' && <div role="group" aria-label="Front zip lengths" className="detail-category-grid detail-zip-length-grid">
        {(['full','half','quarter'] as const).map(length => <button type="button" key={length} disabled={!bounds}
          onClick={() => add('zip', 'zip-01', length)}>{length} front zip</button>)}
      </div>}
      {activeCategory === 'button' && (buttonsOpen
        ? <ButtonOpeningPrompt title="Opens and closes" hint="Comes with its placket. Press a button on the garment to undo it."><ButtonOpeningTiles onPick={length => openWithButtons(length)} /></ButtonOpeningPrompt>
        : null)}
      {activeCategory === 'button' && <p className="detail-library-hint">{buttonsOpen ? 'Single buttons are decoration.' : 'Buttons here are decoration.'}</p>}
      {activeCategory==='patch'?<PatchLibrary onAdd={overrides=>add('patch',undefined,undefined,{x:.77,y:.27,...overrides})}/>:
      <div role="group" aria-label={`${GARMENT_DETAIL_ASSETS[activeCategory].label} options`} className="grid grid-cols-3 gap-2">
        {GARMENT_DETAIL_OPTIONS[activeCategory].filter(option => !option.id.startsWith('trouser-')&&(!option.id.startsWith('hoodie-') || hoodie && view === 'front')).map(option => <button key={option.id} type="button"
          aria-label={'svg' in option ? `Add ${option.label}` : `Add ${GARMENT_DETAIL_ASSETS[activeCategory].label} ${option.id.slice(-2)}: ${option.label}`}
          title={option.label} disabled={activeCategory === 'zip' && !bounds || hoodOnly && (view !== 'front' || bounds?.hoodOpeningY === undefined)} onClick={() => add(activeCategory, option.id)}
          className="flex min-w-0 flex-col items-center gap-2 rounded-md border border-white/15 bg-white/5 p-2 text-[10px] leading-tight text-white hover:border-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#CC2D24]">
          <img alt="" src={thumbnail(detailAsset({ type: activeCategory, variant: option.id }).svg)} className="h-16 w-full bg-white object-contain p-1.5" />
          <span className="detail-option-label"><Plus size={12} className="shrink-0" /><span className="break-words">{option.label}</span></span>
        </button>)}
      </div>}
      {hoodOnly && (view !== 'front' || bounds?.hoodOpeningY === undefined) && <p className="detail-library-hint">Switch to the front of a hooded garment to place this detail.</p>}
      </>}
      {customUpload}
    </div></section>
    <div className="detail-placed" role="group" aria-label="Added details"><div className="detail-section-title"><span>On your garment</span><small>{details.filter(d=>!d.hidden).length} {details.filter(d=>!d.hidden).length===1?'detail':'details'} · {view}</small></div>
      {details.length === 0 && <div className="detail-empty"><Plus size={20}/><strong>Make room for the details</strong><p>Choose from the library or create a drawing from your photo.</p></div>}
      {categories.map(type => {
        const items = details.filter(detail => !detail.hidden && detail.type === type);
        const heading = categoryLabel(type);
        return items.length > 0 && <section key={type} aria-label={`Added ${heading.toLowerCase()}`} className="space-y-1 pt-2">
          <h3 className="text-xs font-semibold text-white">{heading}</h3>
          {items.map(detail => <div key={detail.id} className="detail-placed-row" data-selected={detail.id===selectedId}>
        <button type="button" aria-pressed={detail.id === selectedId} onClick={() => { if (type !== 'patch') setCategory(type); onSelect(detail.id); setLibraryOpen(false); }}
          className={`min-w-0 flex-1 rounded px-2 py-2 text-left text-xs ${detail.id === selectedId ? 'bg-white/10 text-white' : 'text-white/60'}`}>
          {detail.type==='patch'&&!detail.customAsset&&detail.patch?<span className="detail-row-patch"><PatchPicture look={detail as GarmentDetail&{patch:NonNullable<GarmentDetail['patch']>}} ratio={patchRatio(detail)}/></span>:<img className="detail-row-thumbnail" alt="" src={thumbnail(detailAsset(detail).svg)}/>}{detail.name}{detail.variant && <span className="mt-0.5 block text-[10px] text-white/45">{detailAsset(detail).label}</span>}</button>
        {!detail.buttonRow && <button type="button" title={`Duplicate ${detail.name}`} aria-label={`Duplicate ${detail.name}`} className="p-2 text-white/60 hover:text-white"
          onClick={() => { const identity = createGarmentDetail(detail.type, details, detail.fill);
            const copy = { ...detail, id: identity.id, name: identity.name, sourceLayerId: undefined, arrangementId: undefined, selected: true, scale: detailScale(detail.scale), ...freeZip(detail) };
            const next = bounds ? setDetailTransform(copy, bounds, { x: detail.x + .04, y: detail.y + .04 }) : { ...copy, x: detail.x + .04, y: detail.y + .04 };
            onChange([...details, next]); onSelect(next.id); }}><Copy size={14} /></button>}
        <button type="button" title={`Remove ${detail.name}`} aria-label={`Remove ${detail.name}`} className="p-2 text-white/60 hover:text-red-400"
          onClick={() => { onChange(detail.sourceLayerId || detail.zipDrawing || detail.buttonParts ? details.map(item => item.id === detail.id ? { ...item, hidden: true, selected: false } : item) : details.filter(item => item.id !== detail.id)); if (selectedId === detail.id) onSelect(null); }}><Trash2 size={14} /></button>
        {onDuplicateToOtherView && canCopyToOtherSide(detail) && <button type="button" title={copiedIds.includes(detail.id) ? 'Opposite-side copy already exists' : `Copy ${detail.name} to opposite side (${view === 'front' ? 'back' : 'front'})`}
          aria-label={`Copy ${detail.name} to opposite side`} disabled={copiedIds.includes(detail.id)} className="p-2 text-white/60 hover:text-white disabled:opacity-30"
          onClick={() => onDuplicateToOtherView(detail)}><CopyPlus size={14} /></button>}
      </div>)}
        </section>;
      })}
    </div>
    {!libraryOpen && selected && asset && <div className="detail-selected-editor space-y-4">
      <div className="detail-selected-heading">{selected.type==='patch'&&!selected.customAsset&&selected.patch?<span className="detail-row-patch"><PatchPicture look={selected as GarmentDetail&{patch:NonNullable<GarmentDetail['patch']>}} ratio={patchRatio(selected)}/></span>:<img alt="" src={thumbnail(asset.svg)}/>}<div><small>EDITING DETAIL</small><h3>{selected.name}</h3><p>{asset.label} · {view}</p></div></div>
      <label className="detail-name-field">Name<input aria-label="Detail name" type="text" maxLength={100} value={selected.name} placeholder={asset.label} onChange={event=>update({name:event.target.value})} onBlur={event=>{const name=event.target.value.trim();if(name!==selected.name)update({name:name||asset.label})}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur()}}}/></label>
      {selected.type === 'patch' && onMoveToView && <div role="group" aria-label="Patch side" className="flex gap-1">
        {(['front', 'back'] as const).map(side => <button key={side} type="button" aria-pressed={view === side} onClick={() => onMoveToView(selected, side)} className={`flex-1 rounded border border-white/15 py-2 text-xs capitalize text-white ${view === side ? 'bg-white/20' : ''}`}>{side}</button>)}
      </div>}
      {selected.type === 'button' && !selected.customAsset && (selected.buttonRow && selected.opening
        ? <ButtonRowControls key={selected.id} fabric={color} detail={selected} details={details} bounds={bounds} cmPerUnit={bounds && referenceWidthCm ? referenceWidthCm / (bounds.maxX - bounds.minX) : undefined}
          onChange={next => onChange(details.map(detail => detail.id === next.id ? next : detail))} onDraft={editor?.onDraftChange} />
        : buttonsOpen && <ButtonOpeningPrompt title="Make it open" hint="Adds a placket down the front. On its own, this button is decoration."><ButtonOpeningTiles onPick={length => openWithButtons(length, selected)} /></ButtonOpeningPrompt>)}
      {selected.type==='zip'&&!selected.customAsset&&selected.opening&&<ZipLookControls detail={selected} draft={editor?.draft} onChange={update} onDraft={editor?.onDraftChange}/>}
      {selected.type==='zip'&&!selected.customAsset&&<ZipPullControls detail={selected} details={details} onChange={update}/>}
      {editor && <div className="flex flex-wrap items-center justify-between gap-2">
        {selected.type === 'zip' && !selected.customAsset && <div role="group" aria-label="Edit zip part" className="flex border-b border-white/15">
          {(['zip', 'pull'] as const).map(part => <button key={part} type="button" aria-pressed={editor.part === part} onClick={() => editor.onPartChange(part)}
            className={`border-b-2 px-3 py-2 text-xs ${editor.part === part ? 'border-[#CC2D24] text-white' : 'border-transparent text-white/50'}`}>{part === 'zip' ? 'Whole zip' : 'Pull'}</button>)}
        </div>}
        <div role="group" aria-label="Detail preview" className="flex gap-1">
          {[{ closeUp: false, label: 'Full garment', icon: Maximize }, { closeUp: true, label: 'Close-up', icon: ZoomIn }].map(({ closeUp, label, icon: Icon }) =>
            <button key={label} type="button" title={label} aria-label={label} aria-pressed={editor.closeUp === closeUp} onClick={() => {editor.onCloseUpChange(closeUp);if(phone)responsive.setInspectorSnap('half')}}
              className={`flex h-9 w-9 items-center justify-center rounded border border-white/15 text-white ${editor.closeUp === closeUp ? 'bg-white/20' : ''}`}><Icon size={16} /><span>{label}</span></button>)}
        </div>
      </div>}
      {selected.type==='zip'&&<button type="button" className="detail-remove-zip" onClick={removeSelected}><Trash2 size={14}/><span>Remove zip</span><small>Restore the fabric underneath</small></button>}
      <section className="detail-colours-first" aria-label="Colours"><h4>Colours</h4>
      {selected.variant === 'zip-07' && selected.opening && <div role="group" aria-label="Hidden placket preview" className="detail-category-grid">
        <button type="button" aria-pressed={!selected.placketPreviewOpen} onClick={() => update({ placketPreviewOpen: false })}>Closed</button>
        <button type="button" aria-pressed={Boolean(selected.placketPreviewOpen)} onClick={() => update({ placketPreviewOpen: true })}>Open</button>
      </div>}
      {selected.type==='patch'&&!selected.customAsset&&<div className="detail-colour-grid">    <TrimColorFamilyPicker label={patchSettings(selected.patch).designMode === 'logo' ? 'Patch material colour' : patchSettings(selected.patch).material === 'metal' ? 'Metal colour' : 'Patch background colour'} value={selected.fill} onChange={fill => update({ fill })} onClear={() => update({ fill: '#D4D4D4' })} />
    {(patchSettings(selected.patch).designMode !== 'logo' ? patchSettings(selected.patch).material !== 'metal' : patchSettings(selected.patch).cutBorder > 0) && <TrimColorFamilyPicker label={isEnamel(patchSettings(selected.patch).material) ? 'Plating colour' : 'Patch border colour'} value={selected.outline} onChange={outline => update({ outline })} onClear={() => update({ outline: '#141414' })} />}
    {patchSettings(selected.patch).designMode !== 'logo' && patchSettings(selected.patch).stitchedEdge && (patchSettings(selected.patch).finish === 'stitched' || patchSettings(selected.patch).finish === 'sewOn') && <TrimColorFamilyPicker label="Patch thread colour" value={selected.stitch} onChange={stitch => update({ stitch })} onClear={() => update({ stitch: '#707070' })} />}</div>}
      {(selected.type !== 'patch' || selected.customAsset) && <section aria-label={selected.type === 'zip' ? 'Zip colours' : 'Detail colours'} className="detail-colour-grid">

      {(selected.type !== 'zip' || editor?.part !== 'pull' || selected.variant === 'zip-07') && <>
      <TrimColorFamilyPicker label={selected.buttonRow ? 'Button colour' : selected.variant === 'zip-07' && selected.opening ? 'Placket colour' : selected.type === 'zip' ? 'Tape colour' : `${selected.name} colour`} value={selected.fill} onChange={fill => update({ fill })} onClear={() => update({ fill: selected.buttonRow ? BUTTON_COLOUR : color })} />
      {selected.buttonRow && <TrimColorFamilyPicker label="Placket colour" value={selected.buttonRow.colour ?? color} onChange={colour => update({ buttonRow: { ...selected.buttonRow!, colour } })} onClear={() => update({ buttonRow: { ...selected.buttonRow!, colour: undefined } })} />}
      {selected.buttonRow?.placket === 'piped' && <TrimColorFamilyPicker label="Piping colour" value={selected.buttonRow.piping ?? pipingFor(selected.buttonRow.colour ?? color)} onChange={piping => update({ buttonRow: { ...selected.buttonRow!, piping } })} onClear={() => update({ buttonRow: { ...selected.buttonRow!, piping: undefined } })} />}
      <TrimColorFamilyPicker label="Outline colour" value={selected.outline} onChange={outline => update({ outline })} onClear={() => update({ outline: '#141414' })} />
      {(asset.stitch || selected.buttonRow) && <TrimColorFamilyPicker label="Stitch colour" value={selected.stitch} onChange={stitch => update({ stitch })} onClear={() => update({ stitch: '#707070' })} />}
      {asset.hardware && <TrimColorFamilyPicker label={selected.type === 'zip' ? 'Rails & stops colour' : 'Hardware colour'} value={selected.hardware}
        onChange={hardware => update(selected.type === 'zip' ? { hardware, zipPullColor: selected.zipPullColor ?? selected.hardware, zipSliderColor: selected.zipSliderColor ?? selected.hardware } : { hardware })}
        onClear={() => update(selected.type === 'zip' ? { hardware: '#D4D4D4', zipPullColor: selected.zipPullColor ?? selected.hardware, zipSliderColor: selected.zipSliderColor ?? selected.hardware } : { hardware: '#D4D4D4' })} />}
      {selected.type === 'zip' && !selected.customAsset && <TrimColorFamilyPicker label="Teeth colour" value={selected.zipTeethColor ?? selected.outline} onChange={zipTeethColor => update({ zipTeethColor })} onClear={() => update({ zipTeethColor: undefined })} />}
      </>}
      {selected.type === 'zip' && !selected.customAsset && <>
        {/* A drawn slider and its pull are one piece, so one colour covers both. */}
        {!(keepsDrawnPull(selected) && (selected.zipTab!.from ?? 0) >= -20) && <TrimColorFamilyPicker label="Slider colour" value={selected.zipSliderColor ?? selected.hardware} onChange={zipSliderColor => update({ zipSliderColor })} onClear={() => update({ zipSliderColor: undefined })} />}
        <TrimColorFamilyPicker label={keepsDrawnPull(selected) && (selected.zipTab!.from ?? 0) >= -20 ? 'Slider and pull colour' : 'Pull colour'} value={selected.zipPullColor ?? selected.hardware} onChange={zipPullColor => update({ zipPullColor })} onClear={() => update({ zipPullColor: undefined })} />
      </>}
      </section>}</section>
      {selected.type==='patch'&&!selected.customAsset&&<details open className="detail-construction-fold"><summary>{isEnamel(patchSettings(selected.patch).material)||patchSettings(selected.patch).material==='buttonBadge'?'Pin':'Patch'} settings</summary><PatchControls key={selected.id} detail={selected} onChange={update} onCloseUp={()=>editor?.onCloseUpChange(true)}/></details>}
      {(hoodie||trousers) && (selectedHoodTrim || selected.variant?.startsWith('hoodie-') || ['aglet', 'eyelet', 'toggle', 'hoodDetail'].includes(selected.type)) && <HoodieTrimControls detail={selected} onChange={update} bounds={bounds} />}
      {trousers&&selected.type==='drawstring'&&<label className="studio-field">Drawstring position<MaterialSelect aria-label="Drawstring position" value={selected.drawstringPosition??'external'} onChange={event=>update({drawstringPosition:event.target.value as 'internal'|'external'})}><option value="external">External</option><option value="internal">Internal</option></MaterialSelect></label>}

      {selected.type==='zip'&&!selected.customAsset&&!selected.opening?.rails&&<details open className="detail-construction-fold"><summary>Placement &amp; path</summary><OpeningControls key={selected.id} detail={selected} bounds={bounds} onChange={update} editor={editor}/></details>}
      {selected.type === 'zip' && !selected.customAsset && <div className="patch-editor space-y-3">

        {editor?.part !== 'pull' && !trousers && !selected.opening?.rails && <>
        <label className="detail-zip-length-field">Zip length
          <MaterialSelect aria-label="Zip length preset" value="" disabled={!bounds}
            onChange={event => { if (bounds && event.target.value) update(alignGarmentZip(selected, bounds, event.target.value as 'chest' | 'quarter' | 'half' | 'full')); }}
            className="detail-zip-length-select">
            <option value="">Custom</option><option value="chest">Short chest</option><option value="quarter">Long quarter</option><option value="half">Half length</option><option value="full">Full-body / centre-front</option>
          </MaterialSelect>
        </label>
        <button type="button" disabled={!bounds || Math.abs(Math.cos(detailRotation(selected) * Math.PI / 180)) < .001} onClick={() => { if (bounds) update(alignGarmentZip(selected, bounds, 'hem')); }}
          className="flex w-full items-center justify-center gap-2 rounded border border-white/15 p-2 text-xs text-white disabled:opacity-40"><ArrowDownToLine size={14} />Extend to hem</button>
        </>}
        {!selected.opening && <label className="flex items-center gap-3 text-xs text-white/60">Pull position
          <input className="min-w-0 flex-1 accent-[#CC2D24]" type="range" min="0" max="100" step="1" aria-label="Zip pull position"
            value={Math.round((selected.zipSliderPosition ?? (selected.variant === 'zip-05' ? .34 : 0)) * 100)}
            onChange={event => update({ zipSliderPosition: event.currentTarget.valueAsNumber / 100 })} />
        </label>}
        {view === 'front' && selected.variant === 'zip-06' && selected.opening && <label className="flex items-center gap-3 text-xs text-white/60">
          Bottom opening
          <input className="min-w-0 flex-1" type="range" min="0" max={Math.max(0, Math.round((.9 - (selected.zipSliderPosition ?? .34)) * 100))}
            value={Math.min(Math.round((selected.zipBottomOpening ?? 0) * 100), Math.max(0, Math.round((.9 - (selected.zipSliderPosition ?? .34)) * 100)))}
            onChange={event => update({ zipBottomOpening: event.currentTarget.valueAsNumber / 100 })} />
        </label>}
        <label className="flex items-center justify-between gap-3 text-xs text-white/60">Pull orientation
          <MaterialSelect aria-label="Zip pull orientation" value={selected.zipPullSide ?? 'center'} onChange={event => update({ zipPullSide: event.target.value as GarmentDetail['zipPullSide'] })}
            className="rounded border border-white/15 bg-[#171717] p-2 text-white"><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></MaterialSelect>
        </label>
      </div>}

      {selected.type === 'zip' && !selected.customAsset && <>
        {bounds && Number.isFinite(referenceWidthCm) && referenceWidthCm! > 0
          ? <ZipPullMeasurements detail={selected} bounds={bounds} onChange={update} referenceWidthCm={referenceWidthCm!} unit={unit} />
          : editor?.part === 'pull' && <p role="status" className="text-xs text-amber-300">Set a positive size M chest width in Measurements to use physical trim dimensions.</p>}
      </>}
      {(selected.type !== 'zip' || editor?.part !== 'pull') && !selected.opening?.rails && !selected.buttonRow && <>
      {bounds && Number.isFinite(referenceWidthCm) && referenceWidthCm! > 0
        ? <DetailPositionControls detail={selected} bounds={bounds} onChange={update} referenceWidthCm={referenceWidthCm!} unit={unit} view={view} />
        : <p role="status" className="text-xs text-amber-300">Set a positive size M chest width in Measurements to use physical trim dimensions.</p>}
      {!selected.opening && <label className="flex items-center gap-2 text-xs text-white/60">
        <input type="checkbox" checked={detailLocksProportions(selected)} onChange={event => update({ freeResize: !event.target.checked })} />
        Lock proportions
      </label>}
      </>}
    </div>}
  </div>;
}

export function GarmentDetailsOverlay({ details, bounds, selectedId, onSelect, onChange, view = 'front', editor, fabric = '#D9D9D6', neckband, rowCloth }: {
  /** The body colour, which a placket takes until it has its own. */
  fabric?: string; neckband?: string; rowCloth?: ButtonRowCloth;
  details: GarmentDetail[]; bounds: DetailBounds; selectedId?: string | null;
  view?: GarmentView;
  editor?: DetailEditorState;
  onSelect?: (id: string | null) => void; onChange?: (details: GarmentDetail[]) => void;
}) {
  const patternedTrims = usePatternedTrims();
  const [wordSelection, setWordChoice] = useState<string|null>(null), [patchTarget, setPatchTarget] = useState<PatchTarget|null>(null);
  const choosePatchPart = (id: string, target: PatchTarget|null) => { setWordChoice(target ? id : null); setPatchTarget(target); window.dispatchEvent(new CustomEvent('ceriga-patch-select', { detail: { id, target, node: null } })); };
  const setWordSelection = (id: string|null) => { if (id === null && wordSelection) choosePatchPart(wordSelection, null); else setWordChoice(id); };
  const copiedDetail = useRef<GarmentDetail|null>(null);
  // The panel asks for a part of a patch; the handles for it appear on the garment.
  useEffect(() => { const select = (event: Event) => { const { id, target } = (event as CustomEvent<{ id: string; target: PatchTarget|null }>).detail; if (!onChange || !details.some(d => d.id === id)) return; setWordChoice(target ? id : null); setPatchTarget(target); if (target) { onSelect?.(id); requestAnimationFrame(() => document.querySelector<SVGSVGElement>(`[data-detail-id="${id}"] .patch-edit-overlay`)?.focus({ preventScroll: true })); } }; window.addEventListener('ceriga-patch-select', select); return () => window.removeEventListener('ceriga-patch-select', select); }, [details, onSelect, onChange]);
  useEffect(() => { if (wordSelection && wordSelection !== selectedId) setWordSelection(null); }, [selectedId]);
  const rootRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointerId: number; startX: number; startY: number; origin: GarmentDetail;
    canvasScale: number; corner?: { x: number; y: number }; pullAction?: 'move' | 'resize'; rotationCenter?: { x: number; y: number }; startAngle?: number } | null>(null);
  const { t: cordText } = useCerigaTranslation();
  const [tipPick, setTipPick] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<GarmentDetail | null>(null);
  const draftRef = useRef<GarmentDetail | null>(null);
  const [guides, setGuides] = useState<DetailGuide[]>([]);
  const moveFrame = useRef<number | null>(null);
  type MovePoint = Pick<PointerEvent<HTMLElement>, 'pointerId' | 'clientX' | 'clientY' | 'altKey'>;
  const pendingMove = useRef<MovePoint | null>(null);
  const editable = Boolean(onChange), pullsOnly = Boolean(editor?.pullsOnly);
  const openDetail = useRef<(event: MouseEvent) => void>(() => {});
  openDetail.current = event => {
    if (event.defaultPrevented || !rootRef.current || event.target instanceof Element && event.target.closest('input, textarea, select, a, [contenteditable=true], [data-measurement-source-ids] *')) return;
    // A pull can hang outside its zip, so the pull itself always counts.
    const pulled = event.target instanceof Element ? event.target.closest('[data-pull-of]')?.getAttribute('data-pull-of') : null;
    if (pulled) { event.preventDefault(); editor?.onOpenDetail?.(pulled); return; }
    const canvas = rootRef.current.getBoundingClientRect(), x = (event.clientX - canvas.left) / canvas.width * 2048, y = (event.clientY - canvas.top) / canvas.height * 2048;
    const hit = details.filter(detail => !detail.hidden).map(detail => { const p = detailPlacement(detail, bounds), turn = -detailRotation(detail) * Math.PI / 180, dx = x - p.left - p.width / 2, dy = y - p.top - p.height / 2;
      return { id: detail.id, area: p.width * p.height, inside: Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) <= Math.max(p.width / 2, 14) && Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) <= Math.max(p.height / 2, 14) }; })
      .filter(item => item.inside).sort((a, b) => a.area - b.area)[0];
    if (hit) { event.preventDefault(); editor?.onOpenDetail?.(hit.id); }
  };
  useEffect(() => {
    const surface = editable && editor?.onOpenDetail ? rootRef.current?.closest('[data-measurement-preview]') ?? rootRef.current?.parentElement : null;
    if (!surface) return;
    const open = (event: Event) => openDetail.current(event as MouseEvent);
    surface.addEventListener('dblclick', open);
    return () => surface.removeEventListener('dblclick', open);
  }, [editable, Boolean(editor?.onOpenDetail)]);
  useEffect(() => {
    const selected = details.find(detail => detail.id === selectedId && !detail.hidden && (detail.view ?? 'front') === view);
    if (!selected || !onChange) return;
    const deleteSelected = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        (event.key !== 'Backspace' && event.key !== 'Delete')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      onChange(selected.sourceLayerId || selected.zipDrawing || selected.buttonParts
        ? details.map(detail => detail.id === selected.id ? { ...detail, hidden: true, selected: false } : detail)
        : details.filter(detail => detail.id !== selected.id));
      onSelect?.(null);
    };
    window.addEventListener('keydown', deleteSelected);
    return () => window.removeEventListener('keydown', deleteSelected);
  }, [details, selectedId, view, onChange, onSelect]);
  const move = (event: MovePoint) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = (event.clientX - active.startX) / active.canvasScale;
    const dy = (event.clientY - active.startY) / active.canvasScale;
    if (active.origin.opening?.rails && Math.hypot(dx, dy) * active.canvasScale < 3 && !draftRef.current) return;
    const cord = active.origin.type === 'drawstring' && active.pullAction;
    if (cord && Math.hypot(dx, dy) * active.canvasScale < 3 && !draftRef.current) return;
    const result = cord ? { detail: { ...active.origin, hoodieTrim: pullCord(active.origin.hoodieTrim, dy / detailPlacement(active.origin, bounds).height * 100) }, guides: [] }
      : active.pullAction ? { detail: adjustZipPull(active.origin, bounds, dx, dy, active.pullAction), guides: [] }
      : active.rotationCenter ? { detail: setDetailTransform(active.origin, bounds, { rotation: detailRotation(active.origin) +
        Math.atan2(event.clientY - active.rotationCenter.y, event.clientX - active.rotationCenter.x) * 180 / Math.PI - active.startAngle! }), guides: [] }
      : detailGesture(active.origin, bounds, details, dx, dy, active.corner,
        (active.origin.opening ? editor?.openingSnap ?? false : editor?.snap ?? true) && !event.altKey ? 6 / active.canvasScale : 0);
    draftRef.current = result.detail;
    setGuides(result.guides);
    setDraft(draftRef.current);
    editor?.onDraftChange?.(draftRef.current);
  };
  const latestMove = useRef(move);
  latestMove.current = move;
  const clearQueuedMove = () => {
    if (moveFrame.current !== null) cancelAnimationFrame(moveFrame.current);
    moveFrame.current = null;
    pendingMove.current = null;
  };
  useEffect(() => () => clearQueuedMove(), []);
  const queueMove = (event: MovePoint) => {
    if (gesture.current?.pointerId !== event.pointerId) return;
    pendingMove.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, altKey: event.altKey };
    if (moveFrame.current !== null) return;
    moveFrame.current = requestAnimationFrame(() => {
      moveFrame.current = null;
      const point = pendingMove.current;
      pendingMove.current = null;
      if (point) latestMove.current(point);
    });
  };
  const start = (event: PointerEvent<HTMLElement | SVGElement>, detail: GarmentDetail, corner?: { x: number; y: number }, pullAction?: 'move' | 'resize', rotate = false) => {
    if (!editable || event.button !== 0 || pullsOnly && !pullAction) return;
    event.preventDefault(); event.stopPropagation(); (event.currentTarget as HTMLElement).focus?.(); setWordSelection(null); onSelect?.(detail.id);
    editor?.onPartChange(pullAction ? 'pull' : 'zip');
    const placement = detailPlacement(detail, bounds);
    const canvas = rootRef.current!.getBoundingClientRect();
    const rotationCenter = rotate ? { x: canvas.left + (placement.left + placement.width / 2) / 2048 * canvas.width, y: canvas.top + (placement.top + placement.height / 2) / 2048 * canvas.height } : undefined;
    gesture.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      origin: pullAction ? detail : { ...detail, x: placement.x, y: placement.y, scale: detailScale(detail.scale), selected: true },
      canvasScale: canvas.width / 2048, corner, pullAction, rotationCenter,
      startAngle: rotationCenter ? Math.atan2(event.clientY - rotationCenter.y, event.clientX - rotationCenter.x) * 180 / Math.PI : undefined };
    draftRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const cancel = () => { clearQueuedMove(); gesture.current = null; draftRef.current = null; setDraft(null); setGuides([]); editor?.onDraftChange?.(null); };
  return <div ref={rootRef} tabIndex={-1} className="pointer-events-none absolute inset-0" data-garment-details={view} onKeyDown={event => {
    if (!editable || event.defaultPrevented || (event.target as Element).closest('input,textarea,[contenteditable=true]')) return;
    if (event.key === 'Escape') { setWordSelection(null); return; }
    const command = event.ctrlKey || event.metaKey, key = event.key.toLowerCase(), selected = details.find(d => d.id === selectedId);
    if (!command || !['c','x','v','d'].includes(key)) return;
    if ((key === 'c' || key === 'x') && selected) {
      event.preventDefault(); event.stopPropagation(); copiedDetail.current = structuredClone(selected);
      if (key === 'x') { onChange?.(details.filter(d => d.id !== selected.id)); onSelect?.(null); rootRef.current?.focus(); }
    } else if ((key === 'v' && copiedDetail.current) || (key === 'd' && selected)) {
      event.preventDefault(); event.stopPropagation(); const source = key === 'd' ? selected! : copiedDetail.current!, identity = createGarmentDetail(source.type, details, source.fill);
      const copy = {...source, id:identity.id, name:identity.name, sourceLayerId:undefined, x:source.x+.025, y:source.y+.025, selected:true, ...freeZip(source)};
      onChange?.([...details.map(d => ({...d,selected:false})),copy]); onSelect?.(copy.id); setWordSelection(null);
    }
  }}>
    {tipPick && (() => { const cord = details.find(item => item.id === tipPick.id); return cord && <CordTipPicker at={tipPick} cord={cord} onClose={() => setTipPick(null)}
      onPick={tip => onChange?.(details.map(item => item.id === cord.id ? { ...item, hoodieTrim: { ...item.hoodieTrim, tip } } : item))}
      onDraw={editor?.onOpenDetail && (() => { setTipPick(null); onChange?.(details.map(item => item.id === cord.id ? { ...item, hoodieTrim: { ...item.hoodieTrim, tip: 'custom' } } : item)); editor.onOpenDetail!(cord.id); })} />; })()}
    {guides.length > 0 && <svg viewBox="0 0 2048 2048" className="pointer-events-none absolute inset-0 h-full w-full" style={{ zIndex: 253 }} aria-hidden="true" data-detail-guides="">
      {guides.map(guide => <line key={`${guide.axis}:${guide.value}`} x1={guide.axis === 'x' ? guide.value : bounds.minX} x2={guide.axis === 'x' ? guide.value : bounds.maxX}
        y1={guide.axis === 'y' ? guide.value : bounds.minY} y2={guide.axis === 'y' ? guide.value : bounds.maxY} stroke="#A76556" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />)}
    </svg>}
    {details.filter(detail => !detail.hidden).map(detail => {
      const current = draft?.id === detail.id ? draft : editor?.draft?.id === detail.id ? editor.draft : detail;
      if (detail.buttonRow && detail.opening) return <ButtonRowLayer key={detail.id} detail={current} bounds={bounds} fabric={fabric} neckband={neckband} cloth={rowCloth} selected={editable && selectedId === detail.id} editable={editable && !pullsOnly}
        onSelect={onSelect} onDraft={editor?.onDraftChange} onChange={onChange && (next => onChange(details.map(item => item.id === next.id ? next : item)))} />;
      const placement = detailPlacement(current, bounds);
      const selected = editable && selectedId === detail.id;
      const pullSelected = selected && detail.type === 'zip' && !detail.customAsset && editor?.part === 'pull';
      const sourceWidth = Number(new DOMParser().parseFromString(detailAsset(current).svg, 'image/svg+xml').documentElement.getAttribute('viewBox')?.split(/\s+/)[2]) || 48;
      const sourceHeight = sourceWidth * placement.height / placement.width;
      const curveRoute=current.opening?.curve?.length?zipRoute(current.opening):undefined;
      const hardwareHeight=curveRoute?curveRoute.length/current.opening!.width*sourceWidth:sourceHeight;
      const fit = detail.type === 'zip' ? zipEdgeFit(current, bounds) ?? zipNeckFit(current, bounds) : undefined;
      const hardware = zipHardwareGeometry(current, sourceWidth, hardwareHeight, fit ? fit.enter * sourceWidth / current.opening!.width : 0);
      const curvedPull=curveRoute?(()=>{const o=current.opening!,scale=placement.width/sourceWidth,dy=o.end.y-o.start.y,dx=o.end.x-o.start.x,len=Math.hypot(dx,dy)||1,at=hardware.pullY*scale,p=curveRoute.at(at),q=curveRoute.at(at+1),rx=p.x-o.start.x,ry=p.y-o.start.y;return{x:sourceWidth/2+(rx*dy/len-ry*dx/len)/scale,y:(rx*dx/len+ry*dy/len)/scale,angle:(Math.atan2(q.y-p.y,q.x-p.x)-Math.atan2(dy,dx))*180/Math.PI}})():undefined;
      const flipX = current.flipX && !curveRoute, flipY = current.flipY && !curveRoute;
      const localRoute = curveRoute && (() => {
        const { start, end, width } = current.opening!, unit = sourceWidth / width, dx = end.x - start.x, dy = end.y - start.y, chord = Math.hypot(dx, dy) || 1;
        return curveRoute.points.map((point, i) => { const rx = point.x - start.x, ry = point.y - start.y;
          return `${i ? 'L' : 'M'}${sourceWidth / 2 + (rx * dy - ry * dx) / chord * unit},${(rx * dx + ry * dy) / chord * unit}`; }).join('');
      })();
      const pullScale = hardware.hardwareScale * zipPullScale(current);
      const sideways = detailRotation(current) % 180 !== 0;
      const fitted = Boolean(current.opening?.rails);
      const patternThrough = detail.type === 'pocket' && !detail.customAsset && !detail.catalogueAsset && !patternedTrims.has(detail.id) && patternedTrims.has(PATTERN_THROUGH + detail.id);
      return <div key={detail.id} data-detail-id={detail.id} data-pattern-trim-kind={detail.type} data-pattern-trim-id={detail.id} data-pattern-trim-name={detail.name} data-detail-variant={detail.variant} data-detail-scale={detailScale(current.scale)}
        data-detail-scale-x={detailAxisScale(current, 'x')} data-detail-scale-y={detailAxisScale(current, 'y')}
        className="pointer-events-none absolute"
        style={{ left: `${placement.left / 2048 * 100}%`, top: `${placement.top / 2048 * 100}%`, width: `${placement.width / 2048 * 100}%`, height: `${placement.height / 2048 * 100}%`,
          transform: `rotate(${detailRotation(current)}deg)`, zIndex: trimDepth(detail, selected), mixBlendMode: patternThrough ? 'multiply' : undefined }}
        onPointerMove={event => { event.stopPropagation(); queueMove(event); }}
        onPointerUp={event => {
          if (gesture.current?.pointerId !== event.pointerId) return;
          event.stopPropagation(); clearQueuedMove(); move(event);
          const next = draftRef.current;
          // Preview props can already contain the draft; compare against the drag origin instead.
          const origin = gesture.current.origin;
          // A tap on a cord end, without pulling, offers the other tips.
          if (!next && origin.type === 'drawstring' && gesture.current.pullAction && origin.variant !== 'cord-elastic') setTipPick({ id: origin.id, x: event.clientX, y: event.clientY });
          if (next && (next.x !== origin.x || next.y !== origin.y || next.scale !== detailScale(origin.scale) || next.scaleX !== origin.scaleX || next.scaleY !== origin.scaleY || next.zipSliderPosition !== origin.zipSliderPosition || next.zipPullScale !== origin.zipPullScale || cordPull(next.hoodieTrim) !== cordPull(origin.hoodieTrim) || next.rotation !== origin.rotation || JSON.stringify(next.opening) !== JSON.stringify(origin.opening))) {
            onChange?.(details.map(item => item.id === next.id ? next : { ...item, selected: false }));
          }
          cancel();
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={event => { if (gesture.current?.pointerId === event.pointerId) cancel(); }}>
        <button type="button" aria-label={`${detail.name} on garment`} aria-pressed={editable ? selected : undefined} tabIndex={editable && !pullsOnly ? 0 : -1}
        className={`garment-detail-hit absolute inset-0 h-full w-full touch-none bg-transparent p-0 ${editable && !pullsOnly && !(curveRoute && editor && !fitted) ? `pointer-events-auto ${fitted ? 'cursor-ns-resize' : 'cursor-move'}` : 'pointer-events-none'}`}
        style={{ outline: selected && !fitted && !curveRoute && !pullSelected && wordSelection !== detail.id ? '1.5px solid #2f6fed' : undefined, outlineOffset: 12 }}
        onPointerDown={event => start(event, detail, undefined, fitted ? 'move' : undefined)}
        onClick={event => { event.stopPropagation(); if (editable && !pullsOnly) { setWordSelection(null); onSelect?.(detail.id); editor?.onPartChange('zip'); } }}
        onKeyDown={event => {
          if (!editable || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation();
          const increment = event.shiftKey ? 10 : 1;
          if (fitted) {
            const slid = adjustZipPull(detail, bounds, event.key === 'ArrowLeft' ? -increment * 4 : event.key === 'ArrowRight' ? increment * 4 : 0, event.key === 'ArrowUp' ? -increment * 4 : event.key === 'ArrowDown' ? increment * 4 : 0, 'move');
            onChange?.(details.map(item => item.id === detail.id ? slid : item));
            return;
          }
          const next = setDetailTransform(detail, bounds, {
            x: placement.x + (event.key === 'ArrowLeft' ? -increment : event.key === 'ArrowRight' ? increment : 0) / (bounds.maxX - bounds.minX),
            y: placement.y + (event.key === 'ArrowUp' ? -increment : event.key === 'ArrowDown' ? increment : 0) / (bounds.maxY - bounds.minY),
          });
          onChange?.(details.map(item => item.id === detail.id ? next : item));
        }}>
        {editable && detail.type === 'zip' && <span aria-hidden="true" className="absolute inset-y-0 left-1/2 -translate-x-1/2" style={{ width: 'max(100%, 24px)' }} />}
        {!isZipAsDrawn(current) && <DetailArtwork garmentWidth={placement.width} detail={patternThrough||patternedTrims.has(detail.id)?{...current,fill:'#FFFFFF'}:current} ratio={placement.width / placement.height}
          fit={fit} integratedPlacket={false} joinedNeckline={openingNecklineReach(current, bounds) > 0} />}
        </button>
        {editable && !bounds.trousers && bounds.hoodOpeningY !== undefined && detail.type === 'drawstring' && !detail.customAsset && <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 80 100" preserveAspectRatio="none">
          {cordEnds(current.hoodieTrim, current.integratedCordLock).map((end, side) => {
            const top = pullsOnly ? 16 : end.tipY - 4, pull = (distance: number) => onChange?.(details.map(item => item.id === detail.id ? { ...item, hoodieTrim: pullCord(item.hoodieTrim, distance) } : item));
            return <rect key={side} role="slider" tabIndex={0} data-pull-of={detail.id} data-cord-end={side ? 'right' : 'left'} aria-label={side ? cordText('hoodCord.pullRight', { name: detail.name }) : cordText('hoodCord.pullLeft', { name: detail.name })} aria-orientation="vertical"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cordPull(current.hoodieTrim) * 100)} aria-valuetext={cordPull(current.hoodieTrim) ? cordText('hoodCord.tight', { n: Math.round(cordPull(current.hoodieTrim) * 100) }) : cordText('hoodCord.loose')}
              x={end.x - 8} y={top} width={16} height={end.tipY + end.tipHeight + 5 - top} rx="3" fill="transparent" className="cord-end-grip pointer-events-auto touch-none cursor-ns-resize"
              onPointerDown={event => start(event, detail, undefined, 'move')} onClick={event => event.stopPropagation()}
              onKeyDown={event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); pull((event.key === 'ArrowDown' ? 1 : -1) * (event.shiftKey ? 12 : 3)); }
                else if ((event.key === 'Enter' || event.key === ' ') && detail.variant !== 'cord-elastic') { event.preventDefault(); event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); setTipPick({ id: detail.id, x: box.left + box.width / 2, y: box.bottom }); }
              }} />; })}
        </svg>}
        {editable && !pullsOnly && detail.type === 'patch' && !detail.customAsset && <PatchEditOverlay detail={current} ratio={placement.width / placement.height} target={selected && wordSelection === detail.id ? patchTarget : null}
          onTarget={target => { onSelect?.(detail.id); choosePatchPart(detail.id, target); }}
          onPreview={next => {setDraft(next);draftRef.current=next;editor?.onDraftChange?.(next)}}
          onCommit={next => onChange?.(details.map(item => item.id === next.id ? refitPatch(next, bounds) : item))} />}
        {editable && detail.type === 'zip' && !detail.customAsset && editor && <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${sourceWidth} ${sourceHeight}`}>
          {localRoute && !fitted && !pullsOnly && <path d={localRoute} fill="none" stroke="transparent" strokeWidth={sourceWidth} className="touch-none cursor-move" style={{ pointerEvents: 'stroke' }}
            onPointerDown={event => start(event, detail)} onClick={event => { event.stopPropagation(); onSelect?.(detail.id); editor.onPartChange('zip'); }} />}
          <g transform={`translate(${flipX ? sourceWidth : 0} ${flipY ? sourceHeight : 0}) scale(${flipX ? -1 : 1} ${flipY ? -1 : 1})`}>
            {current.zipTab && current.opening && !current.zipPullArt && (!current.zipTab.metal || keepsDrawnPull(current)) && (() => { const unit = sourceWidth / current.opening.width;
              return <rect role="button" tabIndex={-1} data-pull-of={detail.id} aria-label={`Slide ${detail.name} by its strap`} x={hardware.center - current.zipTab.half * unit} y={zipTabY(current, sourceWidth, sourceHeight) + (current.zipTab.from ?? 0) * unit} width={current.zipTab.half * 2 * unit} height={(current.zipTab.length - (current.zipTab.from ?? 0)) * unit} fill="transparent"
                className="pointer-events-auto touch-none cursor-ns-resize" onPointerDown={event => start(event, detail, undefined, 'move')} onClick={event => { event.stopPropagation(); onSelect?.(detail.id); editor.onPartChange('pull'); }}/>; })()}
            <g transform={`translate(${curvedPull?.x??hardware.center} ${curvedPull?.y??hardware.pullY}) rotate(${curvedPull?.angle??0}) rotate(${zipPullAngle(current)}) scale(${pullScale})`}>
              <rect role="button" tabIndex={0} data-pull-of={detail.id} aria-label={`Select ${detail.name} pull`} aria-pressed={pullSelected} {...(fitted && pullsOnly && !current.zipPullArt ? artworkGrip(current) : fitted ? { x: -24, y: -24, width: 48, height: 84 } : current.zipPullArt ? pullArtBox(current.zipPullArt.ratio) : { x: -14, y: 0, width: 28, height: zipPullStyle(current).id === 'short' ? 22 : 50 })}
                fill="transparent" stroke={pullSelected && !fitted ? '#171717' : 'none'} strokeWidth=".6" className={`pointer-events-auto touch-none ${fitted ? 'cursor-ns-resize' : 'cursor-move'}`}
                onPointerDown={event => start(event, detail, undefined, 'move')} onClick={event => { event.stopPropagation(); onSelect?.(detail.id); editor.onPartChange('pull'); }}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(detail.id); editor.onPartChange('pull'); }
                  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); const increment = event.shiftKey ? 40 : 8;
                    const next = adjustZipPull(detail, bounds, event.key === 'ArrowLeft' ? -increment : event.key === 'ArrowRight' ? increment : 0, event.key === 'ArrowUp' ? -increment : event.key === 'ArrowDown' ? increment : 0, 'move');
                    onChange?.(details.map(item => item.id === detail.id ? next : item)); } }} />
              {pullSelected && !fitted && <rect role="button" tabIndex={0} aria-label={`Resize ${detail.name} pull`} x="10" y={zipPullStyle(current).id === 'short' ? 18 : 46} width="8" height="8" rx="1.5" fill="white" stroke="#171717" strokeWidth=".6"
                className="pointer-events-auto touch-none cursor-nwse-resize" onPointerDown={event => start(event, detail, undefined, 'resize')}
                onKeyDown={event => { if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return; event.preventDefault(); event.stopPropagation();
                  const next = { ...detail, zipPullScale: zipPullScale({ zipPullScale: zipPullScale(detail) + (['ArrowUp', 'ArrowLeft'].includes(event.key) ? -.05 : .05) }) };
                  onChange?.(details.map(item => item.id === detail.id ? next : item)); }} />}
            </g>
          </g>
        </svg>}
        {selected && !fitted && !curveRoute && !pullSelected && wordSelection !== detail.id && <button type="button" aria-label={`Rotate ${detail.name}`} title={`Rotate ${detail.name}`} className="cx-live-rotate pointer-events-auto absolute touch-none"
                  style={{ left: '50%', top: -40, transform: 'translateX(-50%)' }} onPointerDown={event => start(event, detail, undefined, undefined, true)}
          onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return; event.preventDefault(); event.stopPropagation();
            const next = setDetailTransform(detail, bounds, { rotation: detailRotation(detail) + (['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 1) * (event.shiftKey ? 15 : 1) });
            onChange?.(details.map(item => item.id === detail.id ? next : item)); }}><span className="cx-live-rotate-dot" aria-hidden="true" /></button>}
        {selected && !fitted && !curveRoute && !pullSelected && wordSelection !== detail.id && [
          { name: 'top left', x: -1, y: -1 }, { name: 'top right', x: 1, y: -1 },
          { name: 'bottom left', x: -1, y: 1 }, { name: 'bottom right', x: 1, y: 1 },
          { name: 'top center', x: 0, y: -1 }, { name: 'bottom center', x: 0, y: 1 },
          { name: 'left center', x: -1, y: 0 }, { name: 'right center', x: 1, y: 0 },
        ].map(corner => <button key={corner.name} type="button" aria-label={`Resize ${detail.name} ${corner.name}`} title={`Resize ${detail.name}`}
          className="pointer-events-auto absolute flex h-5 w-5 touch-none items-center justify-center bg-transparent p-0"
          style={{ left: !corner.x ? '50%' : corner.x < 0 ? -12 : 'calc(100% + 12px)', top: !corner.y ? '50%' : corner.y < 0 ? -12 : 'calc(100% + 12px)', transform: 'translate(-50%, -50%)',
            cursor: !corner.x ? (sideways ? 'ew-resize' : 'ns-resize') : !corner.y ? (sideways ? 'ns-resize' : 'ew-resize')
              : (corner.x === corner.y) !== sideways ? 'nwse-resize' : 'nesw-resize' }}
          onPointerDown={event => start(event, detail, corner)}
          onClick={event => event.stopPropagation()}
          onKeyDown={event => {
            if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            const increment = event.shiftKey ? 40 : 8;
            const dx = event.key === 'ArrowLeft' ? -increment : event.key === 'ArrowRight' ? increment : 0;
            const dy = event.key === 'ArrowUp' ? -increment : event.key === 'ArrowDown' ? increment : 0;
            const next = resizeGarmentDetail(detail, bounds, corner.x, corner.y, dx, dy);
            onChange?.(details.map(item => item.id === detail.id ? next : item));
          }}><span className="cx-live-handle" data-kind={!corner.x ? (sideways ? 'v' : 'h') : !corner.y ? (sideways ? 'h' : 'v') : 'corner'} aria-hidden="true" /></button>)}
      </div>;
    })}
  </div>;
}

/**
 * Patterns are fabric and sit at 239, prints at 250, a pattern on one trim at 252. Zips, buttons and cords are on top of
 * anything printed. Pockets, patches and tabs can be printed on, so they stay between the pattern and the prints.
 */
const trimDepth = (detail: GarmentDetail, selected: boolean) => ['pocket', 'patch', 'utility'].includes(detail.type) ? selected ? 241 : 240 : 251;

/** While artwork is being placed, only the slider and the pull you can see take a press, so art beside or below them stays reachable. */
const artworkGrip = (detail: GarmentDetail) => ({ x: -17, y: -16, width: 34,
  height: detail.zipTab && (!detail.zipTab.metal || keepsDrawnPull(detail)) ? 30 : zipPullStyle(detail).id === 'short' ? 40 : 68 });
