import assert from 'node:assert/strict';
import {surfaceRuntime} from './surface-test-runtime.mjs';
const {api}=await surfaceRuntime(`export * from './src/app/data/importedRegionAssignments';export * from './src/app/data/garmentRegressionFixtures';export * from './src/app/data/importedGarmentMeasurements';export * from './src/app/data/importedGarmentBack';export * from './src/app/data/customAssets';export {normalizeImportedGarment,importedControlGroups} from './src/app/data/importedGarment';export * from './src/app/data/customAssetTargets';`);
for(const family of ['tee','hoodie','trousers','shorts']){
 const garment=api.createGarmentRegressionFixture(family,true);
 const guides=api.importedMeasurementGuides(garment,'front').filter(item=>item.length>0);
 assert.ok(guides.length>1,family+' needs geometry based guide lines');
 assert.ok(guides.every(item=>item.millimetres===null),family+' must not invent numeric values');
 const original=guides[0],points=original.points.map(point=>[...point]);points[0][0]=Math.min(.95,points[0][0]+.02);
 const edited=api.setImportedGuidePoints(garment,'front',original.id,points);
 assert.deepEqual(api.importedMeasurementGuides(edited,'front').find(item=>item.id===original.id).points,points);
 assert.equal(api.importedMeasurementGuides(edited,'front').find(item=>item.id===original.id).millimetres,null);
 assert.equal(garment.measurementGuidePlacements,undefined);
 const changed=structuredClone(edited);changed.parts.find(item=>item.view==='front').outline[0][0]+=.001;
 assert.notDeepEqual(api.importedMeasurementGuides(changed,'front').find(item=>item.id===original.id).points,points,'edited guide must reset when source geometry changes');
 assert.throws(()=>api.setImportedGuidePoints(garment,'front',original.id,[[NaN,0],[0,1]]));
}
assert.equal(api.supportsCustomCategory('trousers','collar'),false);
assert.equal(api.supportsCustomCategory('tanktop','sleeve'),false);
assert.equal(api.supportsCustomCategory('hoodie','sleeve'),true);
for(const family of ['tshirt','hoodie','trousers','tanktop']){
 const asset={version:1,id:'test-'+family,category:'pocket',detailType:'pocket',name:'Custom pocket',svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path d="M100 100H400V500H100Z" fill="black"/></svg>',provenance:'front',source:'drawing',analysis:{category:'pocket',name:'Pocket',construction:'Sewn pocket',provider:'local-test'},compatibility:{garmentTypes:[family],fits:['regular'],views:['front']},registration:{profile:'PocketPlacementProfile',version:1,layerId:'pocket',socket:'free-placement-v1',defaultTransform:{x:.25,y:.4,scale:1,rotation:0},width:.2,ratio:.75},validation:{version:1,status:'passed',checks:['boundary','trace','registration','render-nonempty','canvas-bounds']}};
 assert.equal(api.compatibleAsset(asset,family,'regular','front'),true);
 assert.equal(api.compatibleAsset(asset,family==='tshirt'?'tanktop':'tshirt','regular','front'),false);
}
console.log('PASS: preset-scoped custom parts; garment-specific guide placement; blank measurements; manual guide adjustments and invalidation.');

const routed=api.createGarmentRegressionFixture('hoodie',true);
const mislabeled={...routed,parts:routed.parts.map(part=>({...part,builderCategory:'fabric-colour'}))};
const normalized=api.normalizeImportedGarment(mislabeled);
for(const part of normalized.parts){
 if(part.semanticType==='sleeve')assert.equal(part.builderCategory,'sleeves');
 if(part.semanticType==='hood')assert.equal(part.builderCategory,'neck-hood');
 if(part.semanticType==='pocket')assert.equal(part.builderCategory,'pockets-zips');
 if(part.semanticType==='cuff'||part.semanticType==='hem')assert.equal(part.builderCategory,'hem-cuffs');
}
console.log('PASS: detected necks, hoods, sleeves, pockets and hems override incorrect page assignments.');

const panelSleeve=api.createGarmentRegressionFixture('tee');
panelSleeve.parts=panelSleeve.parts.map(part=>part.semanticType==='sleeve'?{...part,semanticType:'panel',structuralRole:'sleeve',builderCategory:'fabric-colour'}:part);
assert.ok(api.normalizeImportedGarment(panelSleeve).parts.filter(part=>part.structuralRole==='sleeve').every(part=>part.builderCategory==='sleeves'));

const region=(id,view)=>({id,view,candidateIds:[id]});
const withBack=drawing=>({cleanDrawing:'front',parts:[{id:'body',view:'front',colorable:true},{id:'back-body',view:'back',colorable:true}],
 manifest:{view:'front',frontView:{cleanDrawing:'front',constructionRegions:{version:1,regions:[region('body','front')]}},backView:{cleanDrawing:drawing,constructionRegions:{version:1,regions:[region('back-body','back')]}}}});
const chosen=[{body:'#222222','back-body':'#111111'},{assignments:{body:'mesh','back-body':'rib-wide'},unlinkedGroups:[],garmentDefault:'french-terry',ribWidths:{body:12,'back-body':18}}];
const redrawn=api.reconcileImportedRegionAssignments(withBack('one'),withBack('two'),...chosen);
assert.deepEqual(redrawn,{partColors:{body:'#222222'},fabricAssignments:{assignments:{body:'mesh'},unlinkedGroups:[],garmentDefault:'french-terry',ribWidths:{body:12}}});
assert.deepEqual(api.reconcileImportedRegionAssignments(withBack('one'),withBack('one'),...chosen),{partColors:chosen[0],fabricAssignments:chosen[1]});
console.log('PASS: a redrawn back drops the old back\'s fabrics; the front, rib widths and default fabric stay.');
