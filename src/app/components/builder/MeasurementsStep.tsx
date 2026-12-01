import {fitMeasurements} from '../../lib/builderMeasurementDefaults';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useState, type ReactNode } from 'react';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Input } from '../ui/input';
import { fitOptions } from '../../data/builderSteps';
import type { MeasurementUnit } from '../../lib/measurements';
import {
  formatMeasurementDisplay,
  measurementUnitLabel,
  parseMeasurementInput,
} from '../../lib/measurements';
import { cn } from '../ui/utils';
import {
  getDefaultGarmentSelection,
  resolveGarmentSvgType,
  type GarmentAssetSelection,
  type GarmentSvgGarmentType,
} from '../../data/garmentSvgCatalog';
import type { GarmentType } from '../../data/builderSteps';
import { TshirtSvgPreview } from './TshirtSvgPreview';
import {
  MeasurementGuideOverlay,
  measurementGuideLetterAt,
  type MeasurementGuideGarmentId,
  type MeasurementGuideId,
  useResolvedMeasurementGuides,
} from './measurementGuides';

interface MeasurementsStepProps {
  garmentType: string;
  fit: string;
  onFitChange: (fit: string) => void;
  measurements: Record<string, Record<string, string>>;
  onMeasurementChange: (measurementId: string, size: string, value: string) => void;
  measurementUnit: MeasurementUnit;
  onMeasurementUnitChange: (unit: MeasurementUnit) => void;
  highlightedMeasurementId?: string | null;
  onHighlightedMeasurementIdChange?: (id: string | null) => void;
  assetSelection?: GarmentAssetSelection | null;
}

function MeasurementUnitToggle({
  unit,
  onChange,
}: {
  unit: MeasurementUnit;
  onChange: (u: MeasurementUnit) => void;
}) {
  useCerigaTranslation();

  return (
    <div
      className={cn(
        'inline-flex min-w-[5.75rem] shrink-0 rounded-full border border-white/12 bg-[#09090B] p-0.5 touch-manipulation',
        'md:min-w-[4.25rem] md:p-px',
      )}
      role="group"
      aria-label={cerigaTranslate("interface.text_5ff41108633ca7c1")}
    >
      {(['cm', 'in'] as const).map((u) => {
        const active = unit === u;
        return (
          <button
            key={u}
            type="button"
            onClick={() => onChange(u)}
            className={cn(
              'builder-focus relative z-0 min-h-9 min-w-[2.5rem] flex-1 rounded-full px-2 text-center text-[10px] font-bold uppercase leading-none tracking-[0.08em] transition-colors',
              'md:min-h-[1.5rem] md:min-w-0 md:px-2.5 md:py-0.5 md:text-[9px] md:tracking-[0.08em]',
              active
                ? u === 'cm'
                  ? 'rounded-l-full bg-[#CC2D24] text-white shadow-[0_1px_4px_rgba(204,45,36,0.4)]'
                  : 'rounded-r-full bg-[#CC2D24] text-white shadow-[0_1px_4px_rgba(204,45,36,0.4)]'
                : 'text-[#8b9aad]/90 hover:text-white/75',
            )}
          >
            {u}
          </button>
        );
      })}
    </div>
  );
}

export function MeasurementsStep({
  garmentType,
  fit,
  onFitChange,
  measurements,
  onMeasurementChange,
  measurementUnit,
  onMeasurementUnitChange,
  highlightedMeasurementId,
  onHighlightedMeasurementIdChange,
  assetSelection,
}: MeasurementsStepProps) {
  useCerigaTranslation();

  const currentMeasurements = fit && fitMeasurements[fit] ? fitMeasurements[fit] : fitMeasurements.regular;
  const guideGarment: MeasurementGuideGarmentId =
    resolveGarmentSvgType(garmentType as GarmentType) ?? 'tshirt';
  const guideRows = useResolvedMeasurementGuides(guideGarment, assetSelection);
  const [localHighlightedMeasurementId, setLocalHighlightedMeasurementId] =
    useState<MeasurementGuideId | null>(null);
  const activeHighlightedMeasurementId =
    highlightedMeasurementId ?? localHighlightedMeasurementId;
  const setHighlightedMeasurementId =
    onHighlightedMeasurementIdChange ?? setLocalHighlightedMeasurementId;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Fit Selector */}
      <div>
        <Label className="mb-2 block text-[10px] uppercase tracking-wider text-white/60 md:mb-3 md:text-xs">{cerigaTranslate("interface.text_aef979c96f961d1b")}</Label>
        <Select value={fit} onValueChange={onFitChange}>
          <SelectTrigger
            className={cn(
              'min-h-10 touch-manipulation border-white/12 bg-white/[0.06] px-2.5 py-2 text-[13px] leading-tight text-white',
              'data-[placeholder]:text-white/45 [&_svg]:text-white/55',
              'focus-visible:border-[#CC2D24]/50 focus-visible:ring-[#CC2D24]/25',
              'sm:min-h-9 sm:px-3 sm:py-2 sm:text-sm',
            )}
          >
            <SelectValue placeholder={cerigaTranslate("interface.text_1134f4ead141ad7d")} />
          </SelectTrigger>
          <SelectContent
            position="popper"
            side="bottom"
            sideOffset={6}
            align="start"
            collisionPadding={12}
            className={cn(
              'z-[300] max-h-[min(50vh,22rem)] w-[var(--radix-select-trigger-width)] min-w-[var(--radix-select-trigger-width)]',
              'border border-white/12 bg-[#161618] text-white shadow-[0_16px_48px_rgba(0,0,0,0.55)]',
              'data-[state=open]:animate-in data-[state=closed]:animate-out',
            )}
          >
            {fitOptions.map((option) => (
              <SelectItem
                key={option.id}
                value={option.id}
                className={cn(
                  'min-h-10 cursor-pointer py-2.5 pl-3 pr-9 text-[13px] leading-snug text-white',
                  'focus:bg-white/10 focus:text-white data-[highlighted]:bg-white/10 data-[state=checked]:bg-white/[0.08]',
                  'data-[disabled]:text-white/35',
                  '[&_svg]:text-[#CC2D24]',
                  'sm:min-h-8 sm:py-2 sm:pr-8 sm:text-sm',
                )}
              >
                {cerigaTranslateLabel(option.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Measurement Table */}
      <div>
        <div className="mb-1.5 flex min-w-0 flex-row items-center justify-between gap-2 md:mb-2 md:gap-3">
          <Label className="min-w-0 flex-1 truncate pr-1 text-[10px] uppercase leading-snug tracking-wider text-white/60 md:text-[10px]">{cerigaTranslate("interface.text_06779be2d9ef5781")}{cerigaTranslateLabel(measurementUnitLabel(measurementUnit))})
          </Label>
          <div className="shrink-0">
            <MeasurementUnitToggle unit={measurementUnit} onChange={onMeasurementUnitChange} />
          </div>
        </div>
        <p className="mb-1.5 text-[9px] leading-snug text-white/38 md:mb-2 md:text-[9px]">{cerigaTranslate("interface.text_ac8cf2128bec5a7d")}{" "}{measurementUnit === 'in' ? cerigaTranslate("interface.text_56bcdb725a5710d8") : cerigaTranslate("interface.text_b5039c325d7107d6")}{cerigaTranslate("interface.text_b6edc8c9735d61bc")}{" "}{cerigaTranslateLabel(measurementUnitLabel(measurementUnit))}.
        </p>
        <div
          className="overflow-hidden rounded-lg border border-[#252528] bg-white/5"
          onPointerLeave={() => setHighlightedMeasurementId(null)}
        >
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full text-xs md:text-xs">
              <thead>
                <tr className="border-b border-[#252528]">
                  <th className="px-1 py-1 text-left text-[10px] font-semibold text-white/70 md:px-2 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">{cerigaTranslate("interface.text_1af851907331c0ed")}</th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">{cerigaTranslate("interface.text_4e12aed95e4c368a")}</th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">
                    S
                  </th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">
                    M
                  </th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">
                    L
                  </th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">{cerigaTranslate("interface.text_f365705bb0612eed")}</th>
                  <th className="px-0.5 py-1 text-[10px] font-semibold text-white/70 md:px-1 md:py-1.5 md:text-[10px] md:font-medium md:text-white/60">{cerigaTranslate("interface.text_0a783b9b8a7de6ef")}</th>
                </tr>
              </thead>
              <tbody>
                {guideRows.map((measurement, index) => (
                  <tr
                    key={`${measurement.assignedTo}:${measurement.id}`}
                    className={cn(
                      'border-b border-white/5 hover:bg-white/5',
                      activeHighlightedMeasurementId === measurement.id && 'bg-white/7',
                    )}
                    onPointerEnter={() => setHighlightedMeasurementId(measurement.id)}
                  >
                    <td className="max-w-[5.75rem] px-1 py-0.5 text-left text-[10px] font-semibold leading-tight text-white/90 md:max-w-none md:px-2 md:py-1.5 md:text-[10px] md:font-medium md:text-white/80">
                      <div>
                        {measurementGuideLetterAt(index)}. {cerigaTranslateLabel(measurement.label)}
                      </div>
                      <div className="mt-0.5 text-[9px] font-normal normal-case tracking-normal text-white/35">
                        {measurement.assignedLabel}
                      </div>
                    </td>
                    {['xs', 's', 'm', 'l', 'xl', 'xxl'].map((size) => (
                      <td key={size} className="px-0.5 py-px md:px-1 md:py-1">
                        <Input
                          type="text"
                          inputMode="decimal"
                          aria-label={cerigaTranslate("interface.text_902103f5267dd864",{value0:(measurement.label),value1:(size.toUpperCase()),value2:(measurementUnitLabel(measurementUnit))})}
                          title={`${measurementUnitLabel(measurementUnit)}`}
                          value={formatMeasurementDisplay(
                            measurements[measurement.id]?.[size] ||
                              currentMeasurements[measurement.id]?.[size] ||
                              '0',
                            measurementUnit,
                          )}
                          onChange={(e) =>
                            onMeasurementChange(
                              measurement.id,
                              size,
                              parseMeasurementInput(e.target.value, measurementUnit),
                            )
                          }
                          className="h-6 min-h-[26px] w-full min-w-0 touch-manipulation rounded border border-white/20 bg-white/10 px-px py-0 text-center text-[9px] tabular-nums text-white/90 hover:bg-white/15 focus:bg-white/20 md:h-7 md:min-h-0 md:rounded-md md:px-2 md:text-[10px]"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MeasurementPreview({
  garmentType,
  color,
  highlightedMeasurementId,
  imgClassName,
  overlay,
  selection: selectionProp,
}: {
  garmentType?: string;
  color?: string;
  highlightedMeasurementId?: string | null;
  imgClassName?: string;
  overlay?: ReactNode;
  selection?: GarmentAssetSelection | null;
}) {
  const svgType: GarmentSvgGarmentType | null = garmentType
    ? resolveGarmentSvgType(garmentType as GarmentType)
    : 'tshirt';
  const guideGarment: MeasurementGuideGarmentId = svgType ?? 'tshirt';
  const selection =
    selectionProp ?? (svgType ? getDefaultGarmentSelection(svgType) : null);

  return (
    <div className="relative mx-auto flex h-full min-h-0 w-full max-w-full flex-1 items-center justify-center">
      {svgType && selection ? (
        <TshirtSvgPreview
          garmentType={svgType}
          color={color || '#5C7FB6'}
          selection={selection}
          contentInset
          className={cn('h-full w-full min-h-0', imgClassName)}
        >
          {overlay ?? (
            <MeasurementGuideOverlay
              garmentType={guideGarment}
              selection={selection}
              highlightedId={highlightedMeasurementId ?? null}
            />
          )}
        </TshirtSvgPreview>
      ) : (
        <div className="aspect-square w-full max-w-[576px] rounded-2xl border border-white/10 bg-[#111113]" />
      )}
    </div>
  );
}
