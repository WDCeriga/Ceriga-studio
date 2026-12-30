import type { BuilderState } from '../../pages/Builder';
import type { TechPackSource } from './spec';
import { resolveGarmentLayers, type GarmentSvgGarmentType } from '../../data/garmentSvgCatalog';
import { fabricPartsFromLayers, resolvePartFabric } from '../../data/garmentFabrics';
import { resolveGarmentColours } from '../../data/garmentMaterialColours';
import { importedConstructionTypes, CONSTRUCTION_TYPE_LABELS, type ConstructionTypeField } from '../../data/importedConstructionTypes';
import { importedFrontPartner } from '../../data/importedFrontPartner';
import { productMeasurementPresets, productProfile } from '../../data/productMeasurements';
import { resolveStudioArtwork } from '../studioArtwork';
import { customMeasurementPresets } from '../customMeasurements';
import { printableReferences, techPackAssets } from './assets';
import { buildTechPackSpec } from './spec';
import { renderTechPack } from './render';

/** An uploaded or generated garment read from its saved project, for pages that do not have the Builder open. */
export function importedTechPackSource(state: BuilderState, projectName: string): TechPackSource {
  const garment = state.importedGarment!, type = (state.garmentType === 'trousers' ? 'trousers' : 'tshirt') as GarmentSvgGarmentType, main = state.colors?.[0]?.hex || '#5C7FB6';
  const parts = fabricPartsFromLayers((['front', 'back'] as const).flatMap(view => resolveGarmentLayers({ customAssetState: state, garmentType: type, view, selection: state.tshirtAssetSelection ?? {}, fit: state.fit, partColors: state.partColors })), type);
  const colours = resolveGarmentColours(parts, main, state.partColors, state.colourDefaults);
  for (const part of garment.parts) {
    if (part.view !== 'back' || state.backMatchesFront === false && state.partColors?.[part.id]) continue;
    const partner = importedFrontPartner(garment, part.id), colour = partner && state.partColors?.[partner];
    if (colour) colours[part.id] = colour;
  }
  const types = importedConstructionTypes(garment), hasFit = productProfile(garment)?.hasFit;
  const pack = state.packagingDesign;
  return {
    state, projectName, garmentLabel: garment.manifest.garmentType.replace(/[-_]/g, ' ').replace(/^./, letter => letter.toUpperCase()), fitLabel: hasFit === false ? '' : String(state.fit || 'regular'),
    parts: parts.map(part => ({ id: part.id, label: part.label, role: part.role, interior: part.interior, fabric: resolvePartFabric(state.fabricAssignments, part, parts), colour: colours[part.id] })),
    constructionRows: (Object.keys(CONSTRUCTION_TYPE_LABELS) as ConstructionTypeField[]).filter(field => types[field]).map(field => ({ label: CONSTRUCTION_TYPE_LABELS[field], value: types[field] })),
    measurementPresets: { ...productMeasurementPresets(garment, state.fit), ...customMeasurementPresets(state.customMeasurements) },
    artwork: resolveStudioArtwork(state), packaging: pack?.designs[pack.active],
  };
}

export async function downloadImportedTechPack(state: BuilderState, name: string) {
  const source = importedTechPackSource(state, name), spec = await printableReferences(buildTechPackSpec(source, { unit: state.measurementUnit === 'in' ? 'in' : 'cm' }));
  const assets = await techPackAssets({ state, artwork: spec.artwork.map(item => item.element), artworkContext: source.artwork, details: spec.details, packaging: source.packaging, length: 'standard' });
  const { blob, fileName } = renderTechPack({ spec, assets, date: new Date(), history: [], settings: { length: 'standard', brandName: '', noLogo: true, accent: '#171717', styleNumber: '', season: '', preparedFor: '', contact: '', paper: 'A4', unit: state.measurementUnit === 'in' ? 'in' : 'cm', includeQuantities: true, includeSignOff: false, confidential: true, status: 'For sampling', version: 1 } });
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = fileName; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
