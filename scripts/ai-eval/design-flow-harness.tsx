import {createGarmentRegressionFixture} from '../../src/app/data/garmentRegressionFixtures';
/** An uploaded design as the Builder saves it: imported garment, one graphic, nothing confirmed. */
export async function makeState(){
 const saved=await fetch('/ai-test-studies/drafts/navy-red-original.json').then(r=>r.json());
 const state=saved.state??saved;const g=createGarmentRegressionFixture('tee',true);g.accepted=true;g.reviewed=true;
 return {...state,designMode:true,importedGarment:g,extraDetails:{},measurements:{},materialSpecs:{},gsm:'',prints:[],studioArtwork:[{id:'graphic',type:'text',content:'TEST PRINT',layerName:'Chest print',x:350,y:220,width:150,height:50,rotation:0,side:'front',color:'#ffffff',printMethod:'To confirm',fontSize:24}],labelType:'none',packagingType:'none',garmentLabels:[],packagingDesign:undefined};
}
