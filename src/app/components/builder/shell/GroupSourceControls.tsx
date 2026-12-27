import {refreshBoolean} from '../../../lib/booleanArtwork';
import {useEffect,useState} from 'react';
import {PathBrushControls} from '../artwork-engine/inspector/PathBrushControls';
import {ShapeEffectsPanel} from '../printsStudio/ShapeEffectsPanel';
import type {DesignElement} from '../PrintStudioEditor';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {shapeBasePath} from '../../../lib/shapeGeometry';
import {StudioFold,StudioNumber,StudioPaint} from './StudioControls';
import {MaterialSelect} from './MaterialSelect';
import {ClothingFontPicker} from './ClothingFontPicker';
import {fontIdentity} from '../../../lib/workspaceFonts';
export function GroupSourceControls({element,update}:{element:DesignElement;update:(patch:Partial<DesignElement>)=>void}){
 const studio=usePrintsStudio(),[path,setPath]=useState<string[]>([]),[selected,setSelected]=useState('');let parent=element,scale=1;
 // Double-clicking a shape on the canvas opens that shape here.
 const picked=studio.logoRegionEditing?.rootId===element.id?studio.logoRegionEditing.regionId:'';useEffect(()=>{if(picked&&element.children?.some(item=>item.id===picked)){setPath([]);setSelected(picked)}},[picked]);
 for(const id of path){const next=parent.children?.find(child=>child.id===id);if(!next)break;scale*=Math.min(parent.width/(parent.groupSourceWidth??parent.width),parent.height/(parent.groupSourceHeight??parent.height));parent=next;}
 scale*=Math.min(parent.width/(parent.groupSourceWidth??parent.width),parent.height/(parent.groupSourceHeight??parent.height));
 const child=parent.children?.find(item=>item.id===selected)??parent.children?.[0],units=studio.unitsPerCm/Math.max(.0001,scale);
 if(!child)return null;
 const change=(patch:Partial<DesignElement>)=>{const visit=(root:DesignElement):DesignElement=>refreshBoolean({...root,children:root.children?.map(item=>item.id===child.id?refreshBoolean({...item,...patch}):item.children?visit(item):item)});update({children:visit(element).children});};
 return <>{path.length>0&&<div className="path-workflow-actions"><button onClick={()=>{setPath(path.slice(0,-1));setSelected('');studio.setLogoRegionEditing(null)}}>Back to group</button></div>}<label className="studio-field">Shape<MaterialSelect aria-label="Group source" value={child.id} onChange={event=>{setSelected(event.target.value);studio.setLogoRegionEditing(null)}}>{parent.children?.map((item,index)=><option key={item.id} value={item.id}>{item.layerName??item.type+' '+(index+1)}</option>)}</MaterialSelect></label>
 <fieldset disabled={child.locked}>
 {child.type==='text'&&<><label className="studio-field">Text<textarea aria-label="Group source text" style={{resize:'none'}} value={child.content} onChange={event=>change({content:event.target.value})}/></label><ClothingFontPicker value={child.fontFamily??'Inter'} onChange={fontFamily=>change({fontFamily,...fontIdentity(fontFamily)})}/></>}
 {child.type==='shape'&&<div style={{display:'grid',gap:12,margin:'12px 0'}}><label className="studio-switch">Fill<input type="checkbox" checked={child.shapeFilled!==false} onChange={event=>change({shapeFilled:event.target.checked,shapeFillColor:child.shapeFillColor??child.color})}/></label>{child.shapeFilled!==false&&<StudioPaint label="Colour" value={child.shapeFillColor??child.color??'#171717'} onChange={shapeFillColor=>change({shapeFillColor,shapeFilled:true})}/>}
  <StudioPaint label="Line" value={child.shapeStrokeColor??child.shapeFillColor??child.color??'#171717'} onChange={shapeStrokeColor=>change({shapeStrokeColor,borderWidth:child.borderWidth||units/10})}/><StudioNumber label="Line width" unit="mm" min={0} max={100} step={.1} value={(child.borderWidth??0)*10/units} onChange={value=>change({borderWidth:value*units/10})}/>
  <button className="studio-outline-action" disabled={!!child.booleanOperation} title={child.booleanOperation?'Edit the source shapes to update this live boolean':undefined} onClick={()=>{if(child.booleanOperation)return;if(!child.shapePath)change({shapePath:shapeBasePath(child),shapeCornerRadius:0});studio.setTool('select');studio.setPathEditingId(null);studio.setLogoRegionEditing({rootId:element.id,regionId:child.id})}}>Edit points</button>
  <PathBrushControls key={'brush-'+child.id} element={child} update={change}/><ShapeEffectsPanel key={'effects-'+child.id} element={child} onChange={change} defaultOpen={Boolean(child.shapeEffects?.length)}/></div>}
 {child.children&&<button className="studio-outline-action" onClick={()=>{setPath([...path,child.id]);setSelected('');studio.setLogoRegionEditing(null)}}>Edit its shapes</button>}
 </fieldset><StudioFold title="Name, size & position"><fieldset disabled={child.locked}><label className="studio-field">Name<input aria-label="Group source name" value={child.layerName??''} onChange={event=>change({layerName:event.target.value})}/></label><div className="studio-two-columns">{(['x','y','width','height'] as const).map(key=><StudioNumber key={key} label={{x:'Across',y:'Down',width:'Width',height:'Height'}[key]} unit="cm" min={key==='width'||key==='height'?.01:-200} max={200} value={child[key]/units} onChange={value=>change({[key]:value*units})}/>)}</div><StudioNumber label="Turn" unit="°" min={-360} max={360} value={child.rotation} onChange={rotation=>change({rotation})}/></fieldset><label className="studio-switch">Show<input type="checkbox" checked={!child.hidden} onChange={event=>change({hidden:!event.target.checked})}/></label><label className="studio-switch">Lock<input type="checkbox" checked={child.locked??false} onChange={event=>change({locked:event.target.checked})}/></label></StudioFold>
 </>;
}
