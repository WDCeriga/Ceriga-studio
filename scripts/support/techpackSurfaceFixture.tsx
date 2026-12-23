import React from 'react';
import {LabelArtwork} from '../../src/app/components/builder/LabelArtwork';
import {renderSurfaceViewToSvg} from '../../src/app/components/builder/ArtworkSurfaceSvg';
import {svgToPngDataUrl} from '../../src/app/lib/techPackRasterize';
export async function labelPicture(label:any){const svg=await renderSurfaceViewToSvg(<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 50 25"><LabelArtwork label={label}/></svg>);return{svg,png:await svgToPngDataUrl(svg,800,400)}}

export async function artworkShot(element:any){
 const {createRoot}=await import('react-dom/client');const {ImageArtwork}=await import('../../src/app/components/builder/printsStudio/ImageArtwork');const {captureShots}=await import('../../src/app/lib/techPack/assets');
 const host=document.createElement('div');Object.assign(host.style,{position:'fixed',left:'0',top:'0',width:'800px',height:'700px',zIndex:'-10'});document.body.appendChild(host);const root=createRoot(host);
 try{root.render(<div style={{position:'relative',width:800,height:700}}><div data-layer-id="base" style={{width:600,height:650,background:'#ddd'}}/><div data-print-id="shot-fish" style={{position:'absolute',left:200,top:150,width:240,height:160,transform:'rotate(20deg)'}}><ImageArtwork element={element}/></div></div>);await new Promise(r=>setTimeout(r,80));const shots=await captureShots(()=>host,'front',[{id:'fish',selector:'[data-print-id="shot-fish"]',outline:false}]);return shots.fish?.closeUp;}finally{root.unmount();host.remove();}
}

export async function artworkPreview(element:any){const {ArtworkPicture}=await import('../../src/app/components/builder/printsStudio/ArtworkThumbnail');const {captureMounted}=await import('../../src/app/lib/techPack/assets');const canvas=await captureMounted(<ArtworkPicture element={element} size={600} ratio={2}/>,{width:600,height:600},host=>Boolean(host.querySelector('[data-group-child]')),2);if(!canvas)throw Error('Missing artwork preview');return canvas.toDataURL('image/png');}
