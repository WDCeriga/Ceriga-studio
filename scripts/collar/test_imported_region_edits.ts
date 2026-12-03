/** Removing and moving pieces of an imported garment. Run: npx vite-node scripts/collar/test_imported_region_edits.ts */
import { readFileSync } from 'node:fs';
import { importedGarmentLayers, normalizeImportedGarment, type ImportedGarment } from '../../src/app/data/importedGarment';
import { importedRegionPlan } from '../../src/app/data/importedRegionEdits';

let passed = 0;
const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); passed++; };
const raw = JSON.parse(readFileSync('hoodie-zip-regions-result.json', 'utf8'));
const base = normalizeImportedGarment({ ...raw, accepted: true, reviewed: true }) as ImportedGarment;
const regions = base.manifest.frontView!.constructionRegions!.regions;

const plan = importedRegionPlan(regions);
check(plan.movable.some(region => region.id === 'front-pocket-left'), 'pockets move');
check(plan.movable.some(region => region.id === 'front-cord-left'), 'cords move');
check(!plan.movable.some(region => region.id === 'front-body-left'), 'panels stay put');
check(plan.host.get('front-pocket-left')?.id === 'front-body-left', 'a pocket sits on its body panel');

const kept = importedRegionPlan(regions, ['front-body-left', 'front-hood-left', 'front-sleeve-left']);
check(kept.removed.size === 0, 'body, hood and sleeves cannot be removed');

const removed = importedRegionPlan(regions, ['front-pocket-left', 'front-chest-right', 'front-sleeve-insert-left']);
check(removed.removed.size === 3, 'pieces and panels can be removed');
check(removed.host.get('front-sleeve-insert-left')?.id === 'front-sleeve-left', 'an insert merges into its sleeve');
check(removed.host.get('front-chest-right'), 'a yoke merges into a panel beside it');

const before = importedGarmentLayers(base, 'front');
const edited = { ...base, removedRegions: ['front-pocket-left', 'front-chest-right'] };
const after = importedGarmentLayers(edited, 'front');
check(before.some(layer => layer.id === 'front-pocket-left') && !after.some(layer => layer.id === 'front-pocket-left'), 'a removed pocket is gone');
check(!after.some(layer => layer.id === 'front-chest-right'), 'a removed panel is gone');
const host = after.find(layer => layer.id === removed.host.get('front-chest-right')!.id)!;
check((host.svgRaw.match(/<path/g) ?? []).length === 1 && host.svgRaw.length > before.find(layer => layer.id === host.id)!.svgRaw.length, 'the neighbour fills the area as one shape');
const ink = after.find(layer => layer.id.endsWith('source-ink'))!;
check(ink.constructionMask?.includes('<mask'), 'the seam lines of removed pieces are masked');
check(after.filter(layer => layer.stitchSvg && !plan.movable.some(region => region.id === layer.id) && layer.kind === 'solid').every(layer => layer.stitchMask), 'stitching beside removed seams is masked');
const pocket = after.find(layer => layer.id === 'front-pocket-right')!;
check(pocket.constructionSvg && pocket.constructionMask && pocket.zIndex > ink.zIndex, 'a movable pocket carries its own lines above the drawing');
check(before.length - after.length === 2, 'nothing else changes');

// A henley placket moves and comes off with its buttons.
const square = (x: number, y: number, w: number, h: number) => `M${x},${y}L${x + w},${y}L${x + w},${y + h}L${x},${y + h}Z`;
const region = (id: string, semanticType: string, path: string, parentRegionId: string | null = null) => ({ id, label: id, semanticType, path, parentRegionId,
  builderCategory: 'body', view: 'front', confidence: 1, mirroredPairId: null, colourGroupId: id, fabricGroupId: id, editableIndependently: true, zIndex: 1 }) as never;
const henley = [region('body', 'body', square(600, 400, 800, 1200)), region('placket', 'placket', square(990, 420, 70, 360), 'body'),
  region('button-1', 'button', square(1010, 480, 24, 24)), region('button-2', 'button', square(1010, 600, 24, 24))];
const henleyPlan = importedRegionPlan(henley);
check(henleyPlan.movable.some(item => item.id === 'placket'), 'a placket moves');
check(henleyPlan.attachedTo.get('button-1') === 'placket' && henleyPlan.attachedTo.get('button-2') === 'placket', 'buttons sit on their placket');
const noPlacket = importedRegionPlan(henley, ['placket']);
check(noPlacket.removed.has('placket') && noPlacket.removed.has('button-1') && noPlacket.removed.has('button-2'), 'removing a placket takes its buttons');
console.log(`Imported region edits: ${passed} checks passed`);
