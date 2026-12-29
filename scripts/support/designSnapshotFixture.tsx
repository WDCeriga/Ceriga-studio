import React,{useState} from 'react';
import {CanvasTextureControls} from '../../src/app/components/builder/printsStudio/CanvasTextureControls';
import {createRoot} from 'react-dom/client';
import {PrintsStudioProvider} from '../../src/app/components/builder/printsStudio/PrintsStudioContext';
import {PrintsDesignPreview} from '../../src/app/components/builder/PrintStudioEditor';
export function mountSnapshotFixture(host:HTMLElement){const root=createRoot(host);return{render:(zoom:number,elements:any[])=>root.render(<PrintsStudioProvider><PrintsDesignPreview assetMode canvasSize={{width:600,height:600}} elements={elements} liveCanvasScale={zoom} editable={false}/></PrintsStudioProvider>),unmount:()=>root.unmount()};}

export function mountTextureControlFixture(host:HTMLElement,elements:any[]){
 function App(){const[project,setProject]=useState<any>({id:'texture-test',name:'Texture test',width:600,height:600,elements,background:'#809cc5'});(globalThis as any).textureTestState=project;const workspace={project,busy:false,changeProject:(patch:any)=>setProject((old:any)=>({...old,...patch})),select:(id:string)=>(globalThis as any).textureSelected=id};return <><div className="as-panel" style={{position:'fixed',right:12,top:50,width:300,maxHeight:'calc(100vh - 60px)',overflowY:'auto'}}><CanvasTextureControls workspace={workspace as never}/></div><div style={{position:'relative',display:'flex',width:650,height:650}}><PrintsStudioProvider><PrintsDesignPreview assetMode canvasSize={{width:600,height:600}} elements={project.elements} editable={false}/></PrintsStudioProvider></div></>};const root=createRoot(host);root.render(<App/>);return()=>root.unmount();
}
