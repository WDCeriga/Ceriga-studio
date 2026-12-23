import { useCallback, useEffect, useState } from 'react';
import { PartOutline } from './PartOutline';
import { useMaterialDrop, type MaterialDropHandler } from './materialDrop';

interface RegionTarget {
  id: string;
  label: string;
  path: string;
  editableIndependently: boolean;
  zIndex: number;
}

function ConstructionTarget({ region, selectedId, linked = false, onSelect, onMaterialDrop, onPoint }: {
  region: RegionTarget; selectedId?: string | null; linked?: boolean; onPoint: (id: string, on: boolean) => void; onSelect?: (id: string) => void; onMaterialDrop?: MaterialDropHandler;
}) {
  const { dragHovered, handlers } = useMaterialDrop(region.id, onMaterialDrop);
  useEffect(() => { onPoint(region.id, dragHovered); return () => { if (dragHovered) onPoint(region.id, false); }; }, [dragHovered, region.id, onPoint]);
  const active = region.id === selectedId || linked;
  return <path d={region.path} fillRule="evenodd" data-construction-region-hit={region.id}
    fill="transparent" stroke="none"
    pointerEvents="fill" role="button" tabIndex={0} aria-label={`Select ${region.label}`} aria-pressed={active}
    className="cursor-pointer" onPointerEnter={event => { if (event.pointerType !== 'touch') onPoint(region.id, true); }} onPointerLeave={() => onPoint(region.id, false)}
    onFocus={event => { if (event.currentTarget.matches(':focus-visible')) onPoint(region.id, true); }} onBlur={() => onPoint(region.id, false)}
    {...handlers} onPointerDown={event => event.stopPropagation()}
    onClick={event => { event.stopPropagation(); onSelect?.(region.id); }}
    onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onSelect?.(region.id); }
    }}/>;
}

export function ConstructionRegionHitTargets({ regions, selectedId, linkedIds = [], onSelect, onMaterialDrop }: {
  regions: RegionTarget[];
  selectedId?: string | null;
  /** Other parts that change with the selected one, such as the second half of a linked pair. */
  linkedIds?: string[];
  onSelect?: (id: string) => void;
  onMaterialDrop?: MaterialDropHandler;
}) {
  const [pointed, setPointed] = useState<string | null>(null);
  const onPoint = useCallback((id: string, on: boolean) => setPointed(current => on ? id : current === id ? null : current), []);
  const picked = (id: string) => id === selectedId || linkedIds.includes(id);
  return <svg viewBox="0 0 2048 2048" aria-label="Construction region selection"
    className="pointer-events-none absolute inset-0 z-[201] h-full w-full">
    {[...regions].sort((a, b) => a.zIndex - b.zIndex).filter(region => region.editableIndependently).map(region =>
      <ConstructionTarget key={region.id} region={region} selectedId={selectedId} linked={linkedIds.includes(region.id)} onSelect={onSelect} onMaterialDrop={onMaterialDrop} onPoint={onPoint} />)}
    {/* Drawn last, so no other part can cover the outline. */}
    {regions.filter(region => region.editableIndependently && (picked(region.id) || pointed === region.id)).map(region => <PartOutline key={`outline-${region.id}`} d={region.path} selected={picked(region.id)} />)}
  </svg>;
}
