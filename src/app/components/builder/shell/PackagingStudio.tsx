import './brand-studio-controls.css';
import {PackagingPanelPicker} from './PackagingPanelPicker';
import {PackDesignTools,PackLive} from './PackDesignTools';
import {MaterialLayer,PackPanelMaterial,edgeTone} from '../ItemMaterial';
import {usePackagingPanelPreview} from '../PackagingPanelPreviewContext';
import {PackagingDesigner,PackagingDesignerPreview} from '../PackagingDesigner';
import {EmbeddedSurfaceArtworkEditor} from '../SurfaceArtworkEditor';
import {readPackagingSurfaces,savePackagingSurface} from '../../../lib/surfaceMigration';
import {packagingTemplate,PANEL_NAMES,shippingLabelRect} from '../../../data/packaging';
import {MobileToolTabs} from './MobileToolTabs';
import {MaterialSelect} from './MaterialSelect';
import {PACKAGING_TOOLS,useStudioWorkflow} from './StudioWorkflow';
import {useEffect,useMemo,useRef,useState,type ComponentProps} from 'react';
import './label-canvas.css';
import './packaging-studio.css';
import './packaging-polish.css';
export function PackagingStudioInspector(props:ComponentProps<typeof PackagingDesigner>){
 const workflow=useStudioWorkflow(),design=props.value.designs[props.value.active],template=packagingTemplate(design.templateId);
 const changeDesign=(next:typeof design)=>props.onChange({...props.value,designs:{...props.value.designs,[props.value.active]:next}});
 const changePanel=(panel:typeof design.selectedPanel)=>{workflow.setSelection(null);props.onSelect(null);props.onChange({...props.value,designs:{...props.value.designs,[props.value.active]:{...design,selectedPanel:panel}}})};
 return <div className="materials-editor packaging-studio" data-editing={workflow.tool==='Design'&&Boolean(workflow.selection)||undefined}><header className="materials-heading packaging-heading"><h2>Packaging</h2></header><MobileToolTabs label="Packaging tools" value={workflow.tool} items={PACKAGING_TOOLS.map(id=>({id,label:id}))} onChange={workflow.setTool}/>
 {workflow.tool==='Design'&&design.category!=='none'?<div className="packaging-shared-controls"><PackagingPanelPicker design={design} panels={template.panels} value={design.selectedPanel} onChange={changePanel}/><PackDesignTools key={design.templateId} design={design} selection={workflow.selection} onSelect={workflow.setSelection} onChange={changeDesign} setControlsHost={workflow.setControlsHost}/></div>:<PackagingDesigner {...props} studioTool={workflow.tool}/>}</div>
}
export function PackagingStudioPreview(props:ComponentProps<typeof PackagingDesignerPreview>){
 const workflow=useStudioWorkflow(),[preview,setPreview]=useState(false),[zoomHost,setZoomHost]=useState<HTMLElement|null>(null),hover=usePackagingPanelPreview();
 const modeSwitch=<div className="new-view-switch" role="group" aria-label="Packaging workspace view"><button type="button" aria-pressed={!preview} onClick={()=>setPreview(false)}>Edit</button><button type="button" aria-pressed={preview} onClick={()=>setPreview(true)}>Preview</button></div>;
 const selectArtwork=(id:string|null)=>{if(!id)return;const panels=readPackagingSurfaces(props.design);const entry=Object.entries(panels).find(([,value])=>value?.document.elements.some(element=>element.id===id||element.svgPrecision?.owner===id));const element=entry?.[1]?.document.elements.find(element=>element.id===id||element.svgPrecision?.owner===id);setPreview(false);workflow.setSelection(element?.id??id);props.onSelect(id);workflow.setTool('Design');};
 // Opening or turning the pack inside Preview also picks a side; only a side picked elsewhere goes back to Edit.
 const turning=useRef(false),turnPreview:typeof props.onChange=next=>{turning.current=next.selectedPanel!==props.design.selectedPanel;props.onChange(next)};
 useEffect(()=>setPreview(false),[props.design.templateId,workflow.tool]);
 useEffect(()=>{if(turning.current)turning.current=false;else setPreview(false)},[props.design.selectedPanel]);
 const surface=useMemo(()=>workflow.tool==='Design'?readPackagingSurfaces(props.design)[props.design.selectedPanel]:undefined,[props.design,workflow.tool]);
 const substrate=surface?<svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${surface.surface.width} ${surface.surface.height}`} preserveAspectRatio="none" width="100%" height="100%" aria-label={`${PANEL_NAMES[props.design.selectedPanel]} packaging panel`}><rect width={surface.surface.width} height={surface.surface.height} fill={surface.surface.background} fillOpacity={packagingTemplate(props.design.templateId).transparency?Math.max(.3,props.design.opacity):1} stroke={edgeTone(surface.surface.background,.3)} strokeWidth="1" vectorEffect="non-scaling-stroke"/>{!props.design.selectedPanel.startsWith('interior')&&props.design.category!=='box'&&<path d={`M1 ${packagingTemplate(props.design.templateId).topExclusion}H${surface.surface.width-1}`} fill="none" stroke={edgeTone(surface.surface.background,.3)} strokeWidth=".6" vectorEffect="non-scaling-stroke"/>}</svg>:undefined;
 const finish=surface?<MaterialLayer width={surface.surface.width} height={surface.surface.height}><PackPanelMaterial design={props.design} width={surface.surface.width} height={surface.surface.height} inside={props.design.selectedPanel.startsWith('interior')}/>{props.design.category==='mailer'&&props.design.shippingLabel&&props.design.selectedPanel==='front'&&(()=>{const label=shippingLabelRect(surface.surface.width,surface.surface.height);return <g data-shipping-label-guide=""><rect {...label} rx="2" fill="#fbfbfa" stroke="#00000024" strokeWidth=".6"/><text x={label.x+label.width/2} y={label.y+label.height/2} fontSize={label.width*.085} textAnchor="middle" dominantBaseline="middle" fill="#8a8a86" fontFamily="Inter,sans-serif">Shipping label</text></g>})()}</MaterialLayer>:undefined;
 const openPanel=(panel:typeof props.design.selectedPanel)=>{if(panel===props.design.selectedPanel)return;workflow.setSelection(null);props.onSelect(null);props.onChange({...props.design,selectedPanel:panel})};
 if(hover.panel&&hover.panel!==props.design.selectedPanel)return <div className="packaging-studio-canvas"><span className="builder-preview-badge">Preview · {PANEL_NAMES[hover.panel]}</span><PackagingDesignerPreview {...props} design={{...props.design,selectedPanel:hover.panel,view:props.design.category==='box'?(hover.panel.startsWith('interior')?'open':['back','left'].includes(hover.panel)?'reverse':'closed'):hover.panel==='back'?'back':'front'}} studio onSelect={selectArtwork}/></div>;
 if(workflow.tool==='Design'&&props.design.category!=='none'&&surface)return <div className="packaging-studio-canvas packaging-shared-canvas">{preview?<PackagingDesignerPreview {...props} onChange={turnPreview} studio dockLead={modeSwitch} onSelect={selectArtwork}/>:<><div className="cx cx-canvas-toolbar canvas-dock label-canvas-dock pkg-canvas-dock" role="toolbar" aria-label="Packaging canvas controls">{modeSwitch}<span className="cx-toolbar-sep" aria-hidden="true"/><span ref={setZoomHost} className="label-dock-zoom" onPointerDown={event=>event.stopPropagation()}/></div><EmbeddedSurfaceArtworkEditor zoomHost={zoomHost} artboardBackground={substrate} artboardFinish={finish} canvasExtra={<PackLive design={props.design} onPanel={openPanel}/>} key={surface.surface.id} title="Packaging artwork" value={surface} selectedId={workflow.selection} controlsHost={workflow.controlsHost} onSelection={workflow.setSelection} onCommit={next=>props.onChange(savePackagingSurface(props.design,props.design.selectedPanel,next))}/></>}</div>;
 return <div className="packaging-studio-canvas"><PackagingDesignerPreview {...props} studio onSelect={selectArtwork}/></div>
}
