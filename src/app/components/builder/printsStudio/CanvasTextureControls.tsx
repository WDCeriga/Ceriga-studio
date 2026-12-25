import {useState} from 'react';
import {CANVAS_TEXTURES,canvasTextureLayer,defaultCanvasTexture,putCanvasTexture,type CanvasTextureSettings} from '../../../lib/canvasTexture';
import type {useAssetWorkspace} from './useAssetWorkspace';
export function CanvasTextureControls({workspace}:{workspace:ReturnType<typeof useAssetWorkspace>}){
 const[placement,setPlacement]=useState<CanvasTextureSettings['placement']>('behind');const project=workspace.project;if(!project)return null;
 const layer=canvasTextureLayer(project.elements,placement),settings=layer?.canvasTexture??defaultCanvasTexture(placement);
 const apply=(patch:Partial<CanvasTextureSettings>)=>workspace.changeProject({elements:putCanvasTexture(project.elements,project,{...settings,...patch,placement},placement)});
 return <section className="as-canvas-texture" aria-label="Canvas texture"><h3>Texture</h3><div className="as-seg" role="group" aria-label="Texture placement">{(['behind','above'] as const).map(value=><button key={value} type="button" aria-pressed={placement===value} onClick={()=>setPlacement(value)}>{value==='behind'?'Behind artwork':'Over artwork'}</button>)}</div>
 <div className="as-texture-styles" role="group" aria-label="Texture style"><button type="button" aria-pressed={!layer} onClick={()=>workspace.changeProject({elements:putCanvasTexture(project.elements,project,null,placement)})}>None</button>{CANVAS_TEXTURES.map(row=><button key={row.id} type="button" aria-pressed={layer?.canvasTexture?.style===row.id} onClick={()=>apply({style:row.id})}>{row.label}</button>)}</div>
 {layer&&<><label>Strength<input aria-label="Canvas texture strength" type="range" min={0} max={100} value={layer.opacity??settings.amount} onChange={event=>apply({amount:Number(event.target.value)})}/><span>{layer.opacity??settings.amount}%</span></label><label>Grain size<input aria-label="Canvas texture grain size" type="range" min={.5} max={8} step={.5} value={settings.scale} onChange={event=>apply({scale:Number(event.target.value)})}/><span>{settings.scale}</span></label><button type="button" className="as-texture-variation" onClick={()=>apply({seed:(settings.seed+1)%1000000})}>New variation</button><button type="button" className="as-texture-variation" onClick={()=>workspace.select(layer.id)}>Select texture layer</button></>}
 <p>Over artwork prints it across everything. Each texture is a layer.</p></section>;
}
