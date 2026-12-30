import {GarmentBackToCheck} from '../garmentImport/GarmentImportStudio';
import { isCanvasLayer } from '../../../lib/canvasBackdrop';
import { ViewMenu } from '../artwork-engine/interaction/ViewMenu';
import { Maximize2 } from 'lucide-react';
import { useArtworkWorkspaceState, useArtworkFocus, useArtworkFocusShortcut, SnapMenu } from '../artwork-engine';
import {TabletCanvasGestures} from './TabletCanvasGestures';
import {useBuilderDevice} from './builderDevice';
import { GuidesMenu } from '../artwork-engine/interaction/StudioGuides';
import { ReferenceToggle, ReferenceWindow } from '../artwork-engine/interaction/ReferenceWindow';
import { CanvasOverview, OverviewToggle } from '../artwork-engine/interaction/CanvasOverview';
import {StudioDisclosureScope} from './StudioControls';
import {ArtworkSelectionPanel} from './ArtworkSelectionPanel';
import {useContext} from 'react';
import {ArtworkSurfaceContext} from '../printsStudio/ArtworkSurfaceContext';
import {AddArtworkMenu,UnifiedArtworkTools} from './UnifiedArtworkTools';
import {FontDropDialog} from './FontUploadControls';
import {useArtworkNavigation} from './useArtworkNavigation';
import {HemWearContext,type HemWearBinding} from './HemDistressControls';
import {artworkViewBounds} from '../../../lib/artworkViewBounds';
import {garmentFrameStyle,type GarmentDrawingBounds} from '../../../lib/garmentCanvasFrame';
import {WearCanvasTools} from './WearTextureStudio';
import {useCanvasTouchNavigation} from './useCanvasTouchNavigation';
import {InspectorHeading} from './InspectorHeading';
import {ArtworkCanvasTools} from './ArtworkCanvasTools';
import {orderDesignLayers} from '../../../lib/designLayerOrdering';
import {GarmentViewSwitch} from './GarmentViewSwitch';
import {TypographyCanvasTools} from './TypographyStudio';
import { ShapeCanvasActions,ShapeCanvasTools } from './ShapesStudio';
import { TabletBrushControls, DrawPaintCanvasTools, DrawPaintQuickSettings, type DrawHistory } from './DrawPaintStudio';
import { useEffect, useLayoutEffect, useMemo, useState, useRef, Fragment, type ReactNode } from 'react';
import { Brush, Shapes, Type, Grid3X3, ImagePlus, Sparkles, ChevronLeft,Library } from 'lucide-react';
import { PrintsDesignStep, PrintsDesignPreview, type DesignElement } from '../PrintStudioEditor';
import { usePrintsStudio } from '../printsStudio/PrintsStudioContext';
import { useAssetWorkspaceContext, AssetWorkspaceEntry, AssetWorkspaceHeader, AssetWorkspaceDialogs, GarmentOnly } from '../printsStudio/AssetWorkspace';
import { CanvasZoom } from './CanvasZoom';
import { useResponsiveBuilder, useBuilderWidth } from './responsiveBuilder';
import { StudioCreationPanel } from './StudioCreationPanel';
import { StudioObjectPanel } from './StudioObjectPanel';
import { StudioLayerDock } from './StudioLayerDock';
import { DesignTools } from '../artwork-engine/interaction/DesignTools';
import './print-design-studio.css';
import './artwork-inspector-polish.css';

const inspectorScrollMemory=new Map<string,number>();
export const PRINT_TOOL_GROUPS = [
 // Artwork plan R2: Text · Shapes · Draw · Images · Library · Patterns (· Effects in Phase 3). Ids are unchanged.
 {id:'text',label:'Text',hint:'Type, lettering and text styles',icon:Type,group:'CREATE'},
 {id:'shapes',label:'Shapes',hint:'Shapes, badges and paths',icon:Shapes,group:'CREATE'},
 {id:'brush',label:'Draw',hint:'Brushes and freehand',icon:Brush,group:'CREATE'},
 {id:'upload',label:'Images',hint:'Upload, clean up and trace',icon:ImagePlus,group:'CREATE'},
 {id:'library',label:'Library',hint:'Your saved artwork and examples',icon:Library,group:'REUSE'},
 {id:'patterns',label:'Patterns',hint:'Repeats and all-over prints',icon:Grid3X3,group:'REUSE'},
 {id:'distress',label:'Finishes & texture',hint:'Print finishes and wear',icon:Sparkles,group:'FINISH'},
] as const;
export function PrintDesignNavigation({onActivate}:{onActivate?:()=>void}){
 const studio=usePrintsStudio(),inAssetStudio=Boolean(useAssetWorkspaceContext()?.project),items=inAssetStudio?PRINT_TOOL_GROUPS.filter(item=>item.id!=='distress'):PRINT_TOOL_GROUPS;
 // Fabric wear belongs to a garment, so Asset Studio opens on a tool it can use.
 useEffect(()=>{if(inAssetStudio&&studio.panel==='distress')studio.setPanel('text');},[inAssetStudio,studio.panel]);
 return <div className="print-family-navigation">{items.map(({id,label,icon:Icon,group},index)=><Fragment key={id}>{items[index-1]?.group!==group&&<h2>{group}</h2>}<button className={studio.panel===id?'is-selected':''} aria-label={label} aria-current={studio.panel===id?'true':undefined} onClick={()=>{studio.openPanel(id);onActivate?.();}}><Icon size={19} strokeWidth={1.7}/><span>{label}</span></button></Fragment>)}<AddArtworkMenu onActivate={onActivate}/></div>;
}


type EditorProps = { elements: DesignElement[]; onChange: (elements: DesignElement[], selectedId?: string,options?:{transient?:boolean}) => void; selectedId: string | null; onSelect: (id: string | null) => void; side: 'front' | 'back' };
export function PrintDesignInspector(props: EditorProps & {hemWear?:HemWearBinding}) {
 const studio=usePrintsStudio(),workspace=useAssetWorkspaceContext(),surface=useContext(ArtworkSurfaceContext);
 props=workspace?.project?{...props,elements:workspace.project.elements,onChange:workspace.change,selectedId:workspace.selectedId,onSelect:workspace.select,side:'front'}:props;
 const ordered=useMemo(()=>orderDesignLayers(props.elements),[props.elements]);
 const write=props.onChange;props={...props,elements:ordered,onChange:(elements,id,options)=>write(orderDesignLayers(elements),id,options)};
 const inspectorScroll=useRef<HTMLDivElement>(null),scrollPositions=useRef(inspectorScrollMemory);const browsing=studio.browsing&&(studio.panel==='library'||studio.panel==='patterns'),inspectorKey=(browsing?null:props.selectedId)??studio.panel;
 const mode=props.selectedId&&!browsing?'edit':'create';const family=PRINT_TOOL_GROUPS.find(item=>item.id===studio.panel)??PRINT_TOOL_GROUPS[0];const selected=props.elements.find(el=>el.id===props.selectedId);
 useEffect(()=>{if(studio.deselectRequest){studio.setDeselectRequest(false);props.onSelect(null)}},[studio.deselectRequest]);
 const shownSelection=useRef(props.selectedId);useEffect(()=>{if(shownSelection.current!==props.selectedId){shownSelection.current=props.selectedId;studio.setBrowsing(false)}},[props.selectedId]);
 // Opening garment wear must not leave the inspector trapped on the previously selected text/image.
 useEffect(()=>{if(studio.panel==='distress'&&selected&&selected.type!=='distress'){studio.setSelectionIds([]);props.onSelect(null)}},[studio.panel]);

 useLayoutEffect(()=>{const main=inspectorScroll.current;if(main)main.scrollTop=scrollPositions.current.get(inspectorKey)??0},[props.selectedId,studio.panel]);
 return <HemWearContext.Provider value={workspace?.project?null:props.hemWear??null}><div className="studio-inspector-v2 studio-clean" data-mode={mode} data-family={studio.panel}>{<InspectorHeading className="studio-inspector-header" title={!browsing&&studio.selectionIds.length>1?`${studio.selectionIds.length} objects`:mode==='edit'&&selected?selected.artworkBlend?'Blend':selected.artworkRepeat?'Repeat':selected.logoTrace?(selected.logoTrace.selectedRegion?'Shape':'Logo'):selected.type==='text'?'Text':selected.type==='image'?'Artwork':isCanvasLayer(selected)?'Background':selected.content==='vector-trace'?'Vector':selected.type==='customArea'?'Custom shape':selected.type==='distress'?'Wear mark':selected.type.charAt(0).toUpperCase()+selected.type.slice(1):family.label} leading={browsing&&props.selectedId?<button className="studio-back" aria-label="Back to selected artwork" onClick={()=>studio.setBrowsing(false)}><ChevronLeft size={16}/></button>:mode==='edit'||surface?<button className="studio-back" title="Back to tools" aria-label="Back to tools" onClick={()=>{studio.setTool('select');studio.setSelectionIds([]);props.onSelect(null)}}><ChevronLeft size={16}/></button>:undefined}/>}<StudioDisclosureScope scope={inspectorKey}><div className="studio-inspector-main" ref={inspectorScroll} onScroll={event=>scrollPositions.current.set(inspectorKey,event.currentTarget.scrollTop)}>{!browsing&&studio.selectionIds.length>1?<ArtworkSelectionPanel {...props} ids={studio.selectionIds} onSelection={studio.setSelectionIds}/>:<PrintsDesignStep elements={props.elements} onChange={props.onChange} selectedLayerId={props.selectedId} onSelectedLayerIdChange={props.onSelect} garmentSide={props.side} renderTools={api=><StudioCreationPanel key={studio.panel} api={api}/>} renderSelection={(element,update,fonts)=><StudioObjectPanel key={element.id} element={element} update={update} fonts={fonts}/>}/>}</div></StudioDisclosureScope><StudioLayerDock {...props} onSelect={id=>{props.onSelect(id);}}/></div></HemWearContext.Provider>;
}
export function PrintDesignCanvas({ garment, side, onSide, zoom, onZoom, onFit, history,drawingBounds,garmentZoomBaseline=1,referenceWidthCm, ...props }: EditorProps & { garment: ReactNode; side: 'front' | 'back'; onSide:(side:'front'|'back')=>void; zoom:number; onZoom:(n:number)=>void; onFit:()=>void; history?:DrawHistory;drawingBounds?:GarmentDrawingBounds;garmentZoomBaseline?:number;referenceWidthCm?:number }) {
  const studio = usePrintsStudio();
  const responsive = useResponsiveBuilder();
  const viewportWidth=useBuilderWidth();
  const {device}=useBuilderDevice();
  const phone=device==='phone'||device!=='tablet'&&viewportWidth<768;
  const [artworkView,setArtworkView] = useState(false);
  const [panMode,setPanMode] = useState(false);
  const workspace = useAssetWorkspaceContext();
  const project = workspace?.project;
  const [assetZoom,setAssetZoom]=useState(100);
  if(project){zoom=assetZoom;onZoom=value=>setAssetZoom(Number.isFinite(value)?Math.max(.01,Math.min(1000000,value)):100);}
  const elements = project?.elements ?? props.elements;
  const selectedId = project ? workspace!.selectedId : props.selectedId;
  // Artwork engine workspace state (browse / create / select / direct-edit / multi-select…) drives what the UI shows.
  const artworkState = useArtworkWorkspaceState(selectedId);
  // Focus mode (F): canvas only, with tool, context bar, zoom, undo/redo and Exit focus kept (plan R11).
  const [focusMode,setFocusMode]=useArtworkFocus();useArtworkFocusShortcut(true);
  const write = project ? workspace!.change : props.onChange;
  const pendingDrawing=useRef<string|null>(null);
  const change = (next:DesignElement[],id?:string,options?:{transient?:boolean})=>{
    if(studio.tool==='brush'){const drawn=next.find(el=>el.type==='drawing'&&elements.find(old=>old.id===el.id)?.content!==el.content);if(drawn)pendingDrawing.current=drawn.id;}
    write(orderDesignLayers(!project&&studio.tool==='brush'?next.map(element=>element.type==='drawing'&&!elements.some(old=>old.id===element.id)?{...element,sketchOnly:true}:element):next),id,options);
  };
  const select = project ? workspace!.select : props.onSelect;
  useEffect(()=>{const shortcuts=(event:KeyboardEvent)=>{if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||(event.target as Element)?.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]'))return;const key=event.key.toLowerCase();if(key==='h'){event.preventDefault();setPanMode(value=>!value)}if(key==='v'){event.preventDefault();setPanMode(false);studio.setTool('select')}if(key==='p'){event.preventDefault();select(null);studio.setPanel('shapes');studio.setPenTargetId(null);studio.setSelectionIds([]);studio.setTool('shapePolygon')}if(key==='b'||key==='e'){event.preventDefault();select(null);studio.setPanel('brush');studio.setTool(key==='b'?'brush':'eraser')}if(key==='n'){event.preventDefault();select(null);studio.setPanel('shapes');studio.setPenTargetId(null);studio.setSelectionIds([]);studio.setTool('shapePencil')}};window.addEventListener('keydown',shortcuts);return()=>window.removeEventListener('keydown',shortcuts)},[studio.setTool,studio.setPanel,select]);
  useEffect(()=>setPanMode(false),[studio.tool]);
  const touchSurface = useRef<HTMLDivElement>(null);
  const navigation = useCanvasTouchNavigation(touchSurface, responsive.canvasFocus, zoom, onZoom, project ? {min:.01,max:1000000} : {min:10,max:1600});
  const fitCanvas = () => { navigation.reset(); if(project)setAssetZoom(100);else onFit(); };
  useArtworkNavigation(touchSurface,{pinch:!responsive.canvasFocus,pasteboardPan:true,panMode,zoom,pan:navigation.pan,onPan:navigation.setPan,onZoom,onFit:fitCanvas,selection:studio.selectionIds.length?studio.selectionIds:selectedId?[selectedId]:[],minZoom:project ? .01 : 10,maxZoom:project?1000000:1600,penActive:studio.tool==='shapePolygon'||studio.tool==='shapePencil'});
  useEffect(()=>navigation.reset(),[side,project?.id,artworkView]);
  useEffect(()=>{pendingDrawing.current=null},[side,project?.id]);
  useEffect(()=>{if(studio.tool!=='brush')pendingDrawing.current=null},[studio.tool]);
  const garmentFrame=!artworkView&&!project&&drawingBounds?garmentFrameStyle({...drawingBounds,scale:(drawingBounds.scale ?? 1) * garmentZoomBaseline},phone):null;

  return <div onPointerDownCapture={event=>{
    const target=event.target as Element,id=pendingDrawing.current;
    if(panMode||event.currentTarget.hasAttribute('data-space-pan')||studio.tool!=='brush'||!id||!elements.some(el=>el.id===id)||target.closest('[data-print-design-zone],button,input,select,textarea,label,summary,a,[role="button"],[role="slider"],[role="dialog"],[role="listbox"],[role="menu"],[data-editor-chrome]'))return;
    event.preventDefault();event.stopPropagation();pendingDrawing.current=null;studio.setTool('select');select(id);responsive.setInspectorSnap('half');
  }} className="print-design-canvas" data-artwork-state={artworkState} data-pan-tool={panMode} data-asset-workspace={Boolean(project)} data-artwork-family={studio.panel} data-draw-studio={studio.panel==='brush'}>{project&&<AssetWorkspaceHeader/>}{project&&<ReferenceWindow/>}{project&&<CanvasOverview project={project} pan={navigation.pan} onPan={navigation.setPan}/>}<AssetWorkspaceDialogs/><FontDropDialog/>{device==='tablet'&&<TabletCanvasGestures history={project?{onUndo:workspace!.undo,onRedo:workspace!.redo,canUndo:workspace!.canUndo,canRedo:workspace!.canRedo}:history}/>}<div className="studio-canvas-heading" aria-hidden="true" style={{pointerEvents:'none'}}/><UnifiedArtworkTools pan={{active:panMode,onChange:setPanMode}} elements={elements} selectedId={selectedId} onChange={change} onSelect={select} history={project?{onUndo:workspace!.undo,onRedo:workspace!.redo,canUndo:workspace!.canUndo,canRedo:workspace!.canRedo}:history}/>{phone&&selectedId&&elements.some(el=>el.id===selectedId)&&<div className="phone-artwork-selection" role="group" aria-label="Selected artwork actions"><button onClick={()=>responsive.setInspectorSnap('half')}>Edit artwork</button><button aria-label="Deselect artwork" onClick={()=>select(null)}>Done</button></div>}<button className="touch-canvas-fit" onClick={fitCanvas} aria-label="Fit artwork and garment to canvas">Fit</button><div ref={touchSurface} className="print-garment-stage"><div data-unified-garment-frame={garmentFrame?true:undefined} className={garmentFrame?'new-drawing-frame':undefined} style={garmentFrame?{...garmentFrame,transform:`translate3d(${navigation.pan.x}px,${navigation.pan.y}px,0) ${garmentFrame.transform}`}:{transform:`translate3d(${navigation.pan.x}px,${navigation.pan.y}px,0)`}}><PrintsDesignPreview referenceWidthCm={referenceWidthCm} artworkView={artworkView&&!project} canvasToolbar={false} assetMode={Boolean(project)} canvasSize={project ? {width:project.width,height:project.height} : {width:800,height:700}} garmentPreview={garment} garmentSide={project ? 'front' : side} elements={elements} onChange={change} selectedLayerId={selectedId} onWrappedArtworkSelect={(id,face)=>{onSide(face);select(id);if(device!=='tablet'&&window.innerWidth>=768)responsive.setInspectorSnap('half')}} onSelectedLayerIdChange={id=>{select(id);if(id&&device!=='tablet'&&window.innerWidth>=768)responsive.setInspectorSnap('half')}} editable={!responsive.canvasFocus} liveCanvasScale={(!garmentFrame&&phone?1.35:1)*zoom / 100}/></div></div>{(studio.tool==='brush'||studio.tool==='eraser')&&(device==='tablet'?<TabletBrushControls/>:<DrawPaintQuickSettings/>)}<footer className="print-canvas-footer"><>{studio.panel==='shapes'&&<ShapeCanvasActions elements={elements} selectedId={selectedId} onChange={change} onSelect={select}/>}</><div className="cx cx-canvas-toolbar canvas-dock" role="toolbar" aria-label="Canvas controls">{!project&&<><GarmentViewSwitch value={side} onChange={onSide}/><span className="cx-toolbar-sep" aria-hidden="true"/></>}<CanvasZoom value={zoom} min={project ? .01 : 10} max={project?1000000:1600} factor={1.25} onChange={onZoom} onFit={fitCanvas}/>{!project&&<><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="artwork-view-toggle" aria-pressed={artworkView} disabled={!artworkView&&!artworkViewBounds(elements,side)} title={artworkView?'Return to garment':'View artwork without the garment'} onClick={()=>setArtworkView(value=>!value)}>Artwork view</button></>}{!project&&<GarmentBackToCheck/>}{!project&&<RealViewToggle/>}<span className="cx-toolbar-sep" aria-hidden="true"/><DesignTools elements={elements} selectionIds={studio.selectionIds.length?studio.selectionIds:selectedId?[selectedId]:[]} unitsPerCm={studio.unitsPerCm} area={project} onChange={change} onSelect={select}/><ViewMenu><SnapMenu/>{project&&<><GuidesMenu selection={elements.find(el=>el.id===selectedId)}/><ReferenceToggle/><OverviewToggle/></>}{!focusMode&&<button type="button" className="cx-dock-toggle cx-focus-toggle" onClick={()=>setFocusMode(true)}><Maximize2 size={15}/><span>Focus on canvas</span></button>}</ViewMenu>{focusMode&&<button type="button" className="cx-dock-toggle cx-focus-toggle" aria-pressed onClick={()=>setFocusMode(false)}>Exit focus</button>}</div></footer></div>;
}

/** Real view (AI photo of the real garment) from the Artwork toolbar; the Builder owns the state. */
function RealViewToggle(){
  const [on,setOn]=useState(()=>Boolean((window as Window&{cerigaRealView?:boolean}).cerigaRealView));
  useEffect(()=>{const sync=(e:Event)=>setOn(Boolean((e as CustomEvent<boolean>).detail));window.addEventListener('ceriga-real-view-state',sync);return()=>window.removeEventListener('ceriga-real-view-state',sync)},[]);
  return <><span className="cx-toolbar-sep" aria-hidden="true"/><button type="button" className="cx-dock-toggle" aria-pressed={on} onClick={()=>window.dispatchEvent(new Event('ceriga-real-view-toggle'))}>Real view</button></>;
}
