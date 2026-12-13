import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {DesignTechPackInspector} from '../../src/app/components/builder/garmentImport/DesignTechPackInspector';
import {designTechPackChecks,invalidateDesignConfirmation} from '../../src/app/lib/designTechPack';
import {createGarmentRegressionFixture} from '../../src/app/data/garmentRegressionFixtures';
export async function makeState(){
 const saved=await fetch('/ai-test-studies/drafts/navy-red-original.json').then(r=>r.json());
 const state=saved.state??saved;const g=createGarmentRegressionFixture('tee',true);g.accepted=true;g.reviewed=true;
 return {...state,designMode:true,importedGarment:g,extraDetails:{},measurements:{},materialSpecs:{},gsm:'',prints:[],studioArtwork:[{id:'graphic',type:'text',content:'TEST PRINT',layerName:'Chest print',x:350,y:220,width:150,height:50,rotation:0,side:'front',color:'#ffffff',printMethod:'To confirm',fontSize:24}],labelType:'none',packagingType:'none',garmentLabels:[],packagingDesign:undefined};
}
export async function mount(){const state=await makeState();let host=document.getElementById('design-test');if(!host){host=document.createElement('div');host.id='design-test';document.body.append(host)}Object.assign(host.style,{position:'fixed',inset:'0',background:'white',zIndex:'99999',overflow:'auto',padding:'20px'});const root=createRoot(host);function Test(){const [value,setValue]=useState(state),[section,setSection]=useState<any>('Materials & Colour');(window as any).designTestState=value;return <div style={{maxWidth:440}}><DesignTechPackInspector state={value} section={section} onSection={setSection} onChange={patch=>setValue(prev=>invalidateDesignConfirmation(prev,{...prev,...patch,...(patch.extraDetails?{extraDetails:{...prev.extraDetails,...patch.extraDetails}}:{})}))}/><pre data-checks>{JSON.stringify(designTechPackChecks(value))}</pre></div>}root.render(<Test/>)}
