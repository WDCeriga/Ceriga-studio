import {
  GARMENT_NONE,
  garmentChoiceLabel,
  getGarmentAssets,
  getGarmentAssetsForFit,
  isGarmentCategoryOptional,
  type GarmentSvgGarmentType,
} from '../../data/garmentSvgCatalog';
import { Label } from '../ui/label';
import { cn } from '../ui/utils';

export function GarmentAssetChoiceGrid({
  garmentType,
  category,
  selected,
  onSelect,
  fit,
  extraAssets,
}: {
  garmentType: GarmentSvgGarmentType;
  category: string;
  selected?: string;
  onSelect: (assetId: string) => void;
  fit?: string;
  extraAssets?: Array<{ id: string; displayName: string }>;
}) {
  const assets = [
    ...getGarmentAssetsForFit(garmentType, category, fit),
    ...(extraAssets ?? []),
  ];
  const allowNone = isGarmentCategoryOptional(garmentType, category);

  return (
    <div>
      <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
        {category === 'Neck' ? 'Neck shape' : category}
      </Label>
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
        {allowNone ? (
          <button
            type="button"
            onClick={() => onSelect(GARMENT_NONE)}
            className={cn(
              'rounded-md border px-2 py-1.5 text-center transition sm:rounded-lg sm:px-2.5 sm:py-2',
              selected === GARMENT_NONE || !selected
                ? 'border-[#FF3B30] bg-[#FF3B30]/10 text-white'
                : 'border-[#171717] bg-white/5 text-white/60 hover:border-white/20 hover:text-white',
            )}
          >
            <div className="text-[10px] font-medium leading-snug sm:text-[11px]">None</div>
          </button>
        ) : null}
        {assets.map((asset) => (
          <button
            key={asset.id}
            type="button"
            onClick={() => onSelect(asset.id)}
            className={cn(
              'rounded-md border px-2 py-1.5 text-center transition sm:rounded-lg sm:px-2.5 sm:py-2',
              selected === asset.id
                ? 'border-[#FF3B30] bg-[#FF3B30]/10 text-white'
                : 'border-[#171717] bg-white/5 text-white/60 hover:border-white/20 hover:text-white',
            )}
          >
            <div className="break-all text-[10px] font-medium leading-snug sm:text-[11px]">
              {garmentChoiceLabel(asset.displayName)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** @deprecated Use GarmentAssetChoiceGrid */
export function TshirtAssetChoiceGrid({
  category,
  selected,
  onSelect,
  allowNone = false,
}: {
  category: string;
  selected?: string;
  onSelect: (assetId: string) => void;
  allowNone?: boolean;
}) {
  return (
    <div>
      <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">
        {category}
      </Label>
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
        {allowNone ? (
          <button
            type="button"
            onClick={() => onSelect(GARMENT_NONE)}
            className={cn(
              'rounded-md border px-2 py-1.5 text-center transition sm:rounded-lg sm:px-2.5 sm:py-2',
              selected === GARMENT_NONE || !selected
                ? 'border-[#FF3B30] bg-[#FF3B30]/10 text-white'
                : 'border-[#171717] bg-white/5 text-white/60 hover:border-white/20 hover:text-white',
            )}
          >
            <div className="text-[10px] font-medium leading-snug sm:text-[11px]">None</div>
          </button>
        ) : null}
        {getGarmentAssets('tshirt', category).map((asset) => (
          <button
            key={asset.id}
            type="button"
            onClick={() => onSelect(asset.id)}
            className={cn(
              'rounded-md border px-2 py-1.5 text-center transition sm:rounded-lg sm:px-2.5 sm:py-2',
              selected === asset.id
                ? 'border-[#FF3B30] bg-[#FF3B30]/10 text-white'
                : 'border-[#171717] bg-white/5 text-white/60 hover:border-white/20 hover:text-white',
            )}
          >
            <div className="break-all text-[10px] font-medium leading-snug sm:text-[11px]">
              {garmentChoiceLabel(asset.displayName)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Readable name for a garment asset; placeholder uploads read as "Garment style N". */
export function garmentAssetLabel(displayName: string): string {
  const placeholder = /^Untitled[_ ]Artwork[-_ ](\d+)$/i.exec(displayName);
  return placeholder ? `Garment style ${placeholder[1]}` : displayName;
}
