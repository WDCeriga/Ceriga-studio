import {TextEffectsPanel} from '../printsStudio/TextEffectsPanel';
import type {DesignElement} from '../PrintStudioEditor';
import {ShapeEffectsPanel} from '../printsStudio/ShapeEffectsPanel';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {StudioFold,StudioNumber,StudioRange} from './StudioControls';
import {createWarpSettings,warpGrid,resizeWarpGrid,type WarpPreset,type WarpSettings} from '../../../lib/warpGeometry';
import './studio-advanced.css';
import {ReshapeControls} from './ReshapeControls';
const presets:WarpPreset[]=['arc','arc-lower','arc-upper','arch','bulge','squeeze','wave','flag','fish','climb'];
function WarpPreview({preset}:{preset:WarpPreset}){const points=warpGrid({...createWarpSettings(),preset,bend:65});return <svg viewBox="-10 -25 120 150" aria-hidden="true">{[0,1,2].map(row=>{const[a,b,c]=points.slice(row*3,row*3+3);return <path key={row} d={`M${a.x*100},${a.y*100} Q${(2*b.x-(a.x+c.x)/2)*100},${(2*b.y-(a.y+c.y)/2)*100} ${c.x*100},${c.y*100}`} fill="none" stroke="currentColor" strokeWidth={row===1?3:1.5}/>})}</svg>}

export function ShapeAdvancedEditor({element:el,update,images=[],assetMode=false,reshapeOnly=false}:{element:DesignElement;update:(p:Partial<DesignElement>)=>void;images?:{name:string;src:string}[];assetMode?:boolean;reshapeOnly?:boolean}){const studio=usePrintsStudio(),warp=el.warp??createWarpSettings();const patchWarp=(patch:Partial<WarpSettings>)=>update({warp:{...warp,...patch}});const editWarp=()=>{studio.setTool('select');studio.setPathEditingId(null);studio.setCropEditingId(null);studio.setDistortEditingId(null);studio.setWarpEditingId(studio.warpEditingId===el.id?null:el.id);if(!el.warp)update({warp:createWarpSettings()})};return <div className="shape-advanced-editor">{reshapeOnly?null:el.type==='text'?<TextEffectsPanel defaultOpen element={el} onChange={update} images={images}/>:<ShapeEffectsPanel defaultOpen element={el} onChange={update} images={images}/>}{el.type==='customArea'&&<StudioFold title="Surface finish"><StudioRange label="Grain" value={el.filterGrain??0} onChange={filterGrain=>update({filterGrain})}/><StudioRange label="Texture" value={el.filterNoise??0} onChange={filterNoise=>update({filterNoise})}/></StudioFold>}<ReshapeControls element={el} update={update}/></div>}
