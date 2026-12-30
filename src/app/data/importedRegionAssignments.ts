import type { ImportedGarment } from './importedGarment';
import type { FabricAssignments } from './garmentFabrics';
import { constructionRegionsForView } from './importedConstructionRegions';

/** True when a side that was already there now has another drawing. */
export function importedViewRedrawn(previous: ImportedGarment, next: ImportedGarment, view: 'front' | 'back') {
  const drawing = (garment: ImportedGarment) => garment.manifest[view === 'front' ? 'frontView' : 'backView']?.cleanDrawing ?? (garment.manifest.view === view ? garment.cleanDrawing : '');
  const old = drawing(previous);
  return Boolean(old) && old !== drawing(next);
}

export function reconcileImportedRegionAssignments(
  previous: ImportedGarment | undefined,
  next: ImportedGarment,
  partColors: Record<string, string> | undefined,
  fabricAssignments: FabricAssignments | undefined,
) {
  const regions = (garment: ImportedGarment | undefined) => garment
    ? (['front', 'back'] as const).flatMap(view => constructionRegionsForView(garment, view)?.regions ?? []) : [];
  const before = regions(previous);
  const after = regions(next);
  if (!before.length) return { partColors, fabricAssignments };
  // A side drawn again has new parts, even where a part keeps its old id: nothing carries over to them by id.
  const redrawn = (['front', 'back'] as const).filter(view => previous && importedViewRedrawn(previous, next, view));
  const removed = new Set(before.filter(region => redrawn.includes(region.view) || !after.some(item => item.id === region.id)).map(region => region.id));
  const carried = (region: { id: string; view: string }) => redrawn.includes(region.view as 'front') ? before.find(item => item.view === region.view && item.id === next.carriedFrom?.[region.id]) : undefined;
  const remap = <Value,>(values: Record<string, Value>) => {
    const result = Object.fromEntries(Object.entries(values).filter(([id]) => !removed.has(id)));
    for (const region of after) {
      if (result[region.id] !== undefined || !next.parts.some(part => part.id === region.id && part.colorable)) continue;
      const candidates = new Set(region.candidateIds ?? []);
      const source = redrawn.includes(region.view) ? carried(region) : before.find(item => item.view === region.view && candidates.size > 0
        && [...candidates].every(id => item.candidateIds?.includes(id)));
      if (source && values[source.id] !== undefined) result[region.id] = values[source.id];
    }
    return result;
  };
  // A colour the customer just asked for in words beats the one carried over.
  const asked = Object.fromEntries(next.parts.filter(part => redrawn.includes(part.view) && previous && next.carriedFrom?.[part.id] && part.wantedColour).map(part => [part.id, part.wantedColour!]));
  const removedGroups = new Set(before.map(region => region.fabricGroupId).filter(group => group && !after.some(region => region.fabricGroupId === group)));
  return {
    partColors: partColors || Object.keys(asked).length ? { ...remap(partColors ?? {}), ...asked } : partColors,
    fabricAssignments: fabricAssignments ? {
      ...fabricAssignments,
      assignments: remap(fabricAssignments.assignments),
      ...(fabricAssignments.ribWidths ? { ribWidths: remap(fabricAssignments.ribWidths) } : {}),
      unlinkedGroups: fabricAssignments.unlinkedGroups.filter(group => !removedGroups.has(group)),
    } : fabricAssignments,
  };
}
