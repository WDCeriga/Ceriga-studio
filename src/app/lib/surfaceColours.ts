import type { GarmentLabel } from '../data/garmentLabels';
import { packagingTemplate, type PackagingDesign, type PackagingPanel } from '../data/packaging';
import { readLabelSurface, readPackagingSurfaces, reconcileLabelSurface, reconcilePackagingSurfaces, saveLabelSurface, savePackagingSurface } from './surfaceMigration';
import { editSurfaceDocument } from './surfaceDocumentEditing';
import { artworkColours, contrast, hex6, keepWordsReadable, layoutAreas, paintArtwork, recolourArtwork, replaceAreas, surfaceAreas, type SurfacePalette } from './surfaceAreas';

/** One list of colours for a whole label or pack, so a colour is changed once and changes everywhere. */
export interface DesignColour { hex: string; name: string; uses: number }
function gather(entries: { hex?: string; use: string }[]): DesignColour[] {
  const found = new Map<string, Set<string>>(), count = new Map<string, number>();
  for (const entry of entries) { const hex = hex6(entry.hex); if (!hex) continue; if (!found.has(hex)) found.set(hex, new Set()); found.get(hex)!.add(entry.use); count.set(hex, (count.get(hex) ?? 0) + 1); }
  return [...found].map(([hex, uses]) => ({ hex, name: [...uses].slice(0, 2).join(' and ').replace(/ and (.)/, (_, first: string) => ` and ${first.toLowerCase()}`), uses: count.get(hex)! }));
}
export const LABEL_GROUND = { card: 'Card', woven: 'Fabric', fabric: 'Fabric' } as Record<string, string>;

export function labelColours(label: GarmentLabel): DesignColour[] {
  const sewn = label.construction === 'physical', stitched = sewn && Boolean(label.stitchingPlacement && label.stitchingPlacement !== 'none');
  return gather([...(sewn ? [{ hex: label.background, use: LABEL_GROUND[label.method] ?? 'Label' }] : []), ...artworkColours(readLabelSurface(label)), ...(label.borderEnabled && sewn ? [{ hex: label.border, use: 'Outline' }] : []), ...(stitched ? [{ hex: label.stitchingColour ?? '#555555', use: 'Thread' }] : [])]);
}
const same = (a: string | undefined, b: string) => hex6(a) === hex6(b);
export function recolourLabel(label: GarmentLabel, from: string, to: string): GarmentLabel {
  const value = readLabelSurface(label), next = recolourArtwork(value, from, to), painted = next === value ? label : saveLabelSurface(label, next);
  return reconcileLabelSurface({ ...painted, ...(same(label.background, from) ? { background: to, colourReferences: { ...label.colourReferences, label: undefined } } : {}), ...(same(label.foreground, from) ? { foreground: to } : {}), ...(same(label.border, from) ? { border: to } : {}), ...(same(label.stitchingColour ?? '#555555', from) ? { stitchingColour: to } : {}),
    blocks: painted.blocks?.map(block => same(block.color, from) ? { ...block, color: to } : block) });
}
export function paintLabel(label: GarmentLabel, colours: SurfacePalette): GarmentLabel {
  const painted = saveLabelSurface(label, paintArtwork(readLabelSurface(label), colours, { ground: label.background, ink: label.foreground })), thread = colours.tones.find(tone => tone !== colours.ground) ?? colours.ink;
  return reconcileLabelSurface({ ...painted, ...(label.construction === 'physical' ? { background: colours.ground } : {}), foreground: colours.ink, border: colours.ink, stitchingColour: thread, colourReferences: undefined, blocks: painted.blocks?.map(block => ({ ...block, color: colours.ink })) });
}
/** Colours to build new areas from: what the design uses now, or a quiet set that suits its fabric. */
export function tonesFor(ground: string, ink: string, areas: string[]): string[] {
  const used = [...new Set(areas.map(hex6).filter((hex): hex is string => Boolean(hex) && hex !== hex6(ground)))];
  return [...used, ...[ink, '#c9c2b3', '#8a857a', '#dcd8ce'].map(hex => hex6(hex)!).filter(hex => hex !== hex6(ground) && !used.includes(hex))].slice(0, 3);
}
export function layoutLabel(label: GarmentLabel, layout: string): GarmentLabel {
  const value = readLabelSurface(label), tones = tonesFor(label.background, label.foreground, surfaceAreas(value).map(area => area.shapeFillColor ?? ''));
  const next = replaceAreas(value, layoutAreas(layout, value.surface.width, value.surface.height, tones));
  return saveLabelSurface(label, keepWordsReadable(next, label.background, [label.foreground, label.background]));
}

/* ── Packs ───────────────────────────────────────────────── */
const inside = (panel: PackagingPanel) => panel.startsWith('interior');
export const packGround = (design: PackagingDesign, panel: PackagingPanel) => inside(panel) ? design.interior : design.exterior;
export function packColours(design: PackagingDesign): DesignColour[] {
  const panels = readPackagingSurfaces(design), box = design.category === 'box';
  return gather([{ hex: design.exterior, use: box ? 'Outside' : 'Pack' }, ...(box ? [{ hex: design.interior, use: 'Inside' }] : []), ...Object.values(panels).flatMap(value => value ? artworkColours(value) : [])]);
}
export function editPackPanels(design: PackagingDesign, edit: (value: NonNullable<PackagingDesign['artworkSurfaces']>[PackagingPanel] & object, panel: PackagingPanel) => typeof value, only?: PackagingPanel[]): PackagingDesign {
  const panels = readPackagingSurfaces(design); let next = design;
  for (const panel of only ?? packagingTemplate(design.templateId).panels) { const value = panels[panel]; if (!value) continue; const changed = edit(value, panel); if (changed !== value) next = savePackagingSurface(next, panel, changed); }
  return next;
}
export function recolourPack(design: PackagingDesign, from: string, to: string): PackagingDesign {
  const next = editPackPanels(design, value => recolourArtwork(value, from, to));
  return reconcilePackagingSurfaces({ ...next, ...(same(design.exterior, from) ? { exterior: to } : {}), ...(same(design.interior, from) && design.category === 'box' ? { interior: to } : {}) });
}
export function paintPack(design: PackagingDesign, colours: SurfacePalette, ink = '#171717'): PackagingDesign {
  const lining = colours.tones[1] === colours.ground ? colours.tones[2] : colours.tones[1];
  const next = editPackPanels(design, (value, panel) => value.document.elements.length ? paintArtwork(value, inside(panel) ? { ...colours, ground: lining, tones: [colours.ground, colours.tones[0], colours.tones[2]] } : colours, { ground: packGround(design, panel), ink }) : value);
  return reconcilePackagingSurfaces({ ...next, exterior: colours.ground, ...(design.category === 'box' ? { interior: lining } : {}) });
}
export function layoutPack(design: PackagingDesign, layout: string, panels: PackagingPanel[], ink: string): PackagingDesign {
  const all = readPackagingSurfaces(design), used = Object.values(all).flatMap(value => value ? surfaceAreas(value).map(area => area.shapeFillColor ?? '') : []);
  return editPackPanels(design, (value, panel) => { const ground = packGround(design, panel); return keepWordsReadable(replaceAreas(value, layoutAreas(layout, value.surface.width, value.surface.height, tonesFor(ground, ink, used))), ground, [ink, ground]); }, panels);
}
/** Put one side's artwork on other sides, fitted to their size. */
export function copyPackPanel(design: PackagingDesign, from: PackagingPanel, to: PackagingPanel[]): PackagingDesign {
  const source = readPackagingSurfaces(design)[from]; if (!source) return design;
  return editPackPanels(design, value => {
    const sx = value.surface.width / source.surface.width, sy = value.surface.height / source.surface.height, fit = Math.min(sx, sy), ids = new Map(source.document.elements.map(element => [element.id, crypto.randomUUID()]));
    const elements = source.document.elements.map(element => { const { svgPrecision, ...plain } = structuredClone(element), area = element.surfaceRole === 'frame', id = ids.get(element.id)!;
      return { ...plain, id, x: element.x * sx, y: element.y * sy, width: element.width * (area ? sx : fit), height: element.height * (area ? sy : fit), ...(element.fontSize ? { fontSize: element.fontSize * fit } : {}), ...(element.letterSpacing ? { letterSpacing: element.letterSpacing * fit } : {}), ...(element.borderWidth ? { borderWidth: element.borderWidth * fit } : {}), frameId: element.frameId ? ids.get(element.frameId) : undefined }; });
    const frames = source.document.frames.filter(frame => frame.leaderId && ids.has(frame.leaderId)).map(frame => ({ ...frame, id: ids.get(frame.id) ?? ids.get(frame.leaderId!)!, leaderId: ids.get(frame.leaderId!), x: frame.x * sx, y: frame.y * sy, width: frame.width * sx, height: frame.height * sy, artworks: frame.artworks.flatMap(id => ids.get(id) ?? []) }));
    return { ...value, document: { ...editSurfaceDocument(value, []), elements, frames } };
  }, to.filter(panel => panel !== from));
}
/** The same colours in other places, kept only when the words can still be read. */
export function shuffled(colours: SurfacePalette): SurfacePalette {
  const all = [...new Set([colours.ground, colours.ink, ...colours.tones])];
  for (let i = 0; i < 24; i++) {
    const mixed = all.map(hex => ({ hex, at: Math.random() })).sort((a, b) => a.at - b.at).map(item => item.hex), ground = mixed[0], ink = mixed.slice(1).find(hex => contrast(hex, ground) >= 4);
    if (ground === colours.ground && all.length > 2 || !ink) continue;
    const tones = mixed.filter(hex => hex !== ground); if (tones.join() === colours.tones.join()) continue;
    return { ...colours, id: 'shuffled', ground, ink, tones: [tones[0], tones[1] ?? tones[0], tones[2] ?? tones[0]] };
  }
  return colours;
}
