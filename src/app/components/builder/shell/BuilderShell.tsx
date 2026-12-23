import {tabletDrawerHeights} from './TabletWorkspace';
import {useViewport} from '../../../lib/viewportStore';
import {frameGesture} from '../../../lib/frameGesture';
import {Link,useLocation} from 'react-router';
import {RETURN_STATE,useEditorExit} from '../../../lib/navigation';
import {useAssetWorkspaceContext} from '../printsStudio/AssetWorkspace';
import {useArtworkDismissal} from './useArtworkDismissal';
import './artwork-workspace-polish.css';
import {BuilderTooltips} from './BuilderTooltips';
import {PRINT_TOOL_GROUPS} from './PrintDesignStudio';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import './phone-builder-refinements.css';
import './builder-tablet.css';
import './builder-tablet-studio.css';
import {useBuilderDevice} from './builderDevice';
import {InterfaceSizeMenu} from './InterfaceSizeMenu';
import {installBuilderCursors} from '../../../lib/builderCursors';
import './builder-cursors.css';
installBuilderCursors();
import { PrintDesignNavigation } from './PrintDesignStudio';
import {StudioWorkflowContext,useStudioWorkflow,LABEL_TOOLS,PACKAGING_TOOLS} from './StudioWorkflow';
import {MobileToolTabs,MobileSectionTools,MobileSectionToolsContext} from './MobileToolTabs';
import {MATERIAL_TOOLS,type MaterialTool} from './MaterialsInspector';
import {BuilderSheet,ResponsiveBuilderContext,useResponsiveBuilder,useBuilderWidth,sheetSnapHeight,type BuilderPanel,type SheetSnap} from './responsiveBuilder';
import {Maximize2,MoreHorizontal,Plus,SlidersHorizontal,Palette,Grid2X2,BookOpen,Blend} from 'lucide-react';
import { useRef, useState, useEffect, useMemo, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Ruler, FileText, Layers, Settings2, PenLine, Tag, Package, ClipboardCheck, Upload, Undo2, Redo2, History, CirclePlus, ScanLine, TableProperties, FileUp, Shirt, Scissors, FoldVertical, Unplug, Droplets, Rows3, ClipboardList, Settings } from 'lucide-react';
import './builder-shell.css';
import './builder-harmony.css';
import './builder-responsive.css';
import './builder-canvas-first.css';
import './artwork-usability.css';
import './builder-experience.css';
import './builder-laptop.css';
import '../design-system';
import './builder-shell-cx.css';
import './builder-light.css';
import './builder-scale.css';
import './artwork-panels.css';
import {PackagingPanelPreviewProvider} from '../PackagingPanelPreviewContext';
import {useInspectorMemory} from './useInspectorMemory';
import {SectionPageBack,SectionPageList,constructionPages,importedPageIcon,MEASUREMENT_PAGES,MATERIAL_PAGES,LABEL_PAGES,PACKAGING_PAGES,type SectionPage} from './SectionPages';
export const BUILDER_SECTIONS = ['Fit & Measurements', 'Materials & Colour', 'Construction', 'Artwork & Graphics', 'Labels & Branding', 'Packaging', 'Order & quantities'] as const;
export type BuilderSection = typeof BUILDER_SECTIONS[number];
export type MeasurementTool = 'Core measurements' | 'Advanced sizing' | 'Add custom measurement' | 'Import measurements' | 'Upload reference';
const icons = [Ruler, Layers, Settings, PenLine, Tag, Package, ClipboardList];
const SECTION_SHORT = ['Fit', 'Fabric', 'Details', 'Artwork', 'Labels', 'Packaging', 'Quote'];
/** What each section is called on screen. The keys stay as saved in projects; see docs/ux-writing/GUIDE.md. */
export const SECTION_LABEL: Record<BuilderSection, string> = {
  'Fit & Measurements': 'Fit & sizing',
  'Materials & Colour': 'Fabric & colour',
  Construction: 'Garment details',
  'Artwork & Graphics': 'Artwork & prints',
  'Labels & Branding': 'Labels & tags',
  Packaging: 'Packaging',
  'Order & quantities': 'Quantities & quote',
};
/** One line on what you will find inside, shown as the section's description. */
export const SECTION_HINT: Record<BuilderSection, string> = {
  'Fit & Measurements': 'Choose the fit and set measurements for every size',
  'Materials & Colour': 'Choose fabrics and colours for the whole garment or each part',
  Construction: 'Necklines, sleeves, hems, pockets, seams, stitching and washes',
  'Artwork & Graphics': 'Add logos, prints, text and embroidery',
  'Labels & Branding': 'Neck labels, care labels and hang tags',
  Packaging: 'Bags, mailers and boxes for your garments',
  'Order & quantities': 'Choose how many of each size, then request a quote',
};
function ConstructionToolIcon({index}:{index:number}){
 const iconIndex=index===4?6:index===5?4:index===6?5:index; const paths=[
  <><path d="m3 6 5-3 4 5 4-5 5 3-4 6-5-4-5 4Z"/><path d="m8 3 1 4m7-4-1 4"/></>,
  <><path d="m4 6 7-3 10 12-7 5L5 11Z"/><path d="m12 16 7-5"/></>,
  <><path d="M4 4v15h16V4M4 15h16"/><path d="M7 17h1m3 0h2m3 0h1"/></>,
  <><path d="M8 3v18m8-18v18M12 3v18"/><path d="M10 5h2m0 3h2m-4 3h2m0 3h2m-4 3h2m0 3h2"/><rect x="9" y="4" width="6" height="5" rx="1"/></>,
  <><path d="M3 8h3m3 0h3m3 0h3m3 0h1M3 16h3m3 0h3m3 0h3m3 0h1"/></>,
  <><path d="M12 3s-7 8-7 12a7 7 0 0 0 14 0c0-4-7-12-7-12Z"/><path d="M8 15a4 4 0 0 0 4 4"/></>
 ];if(iconIndex===6)return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 4h16v16H4ZM4 16 20 8M12 4v16" strokeDasharray="3 2"/></svg>;return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[iconIndex]}</svg>
}
export const MEASUREMENT_TOOLS=['Core measurements','Advanced sizing','Add custom measurement','Import measurements'] as const;
const construction = ['Neck & Collar', 'Sleeves', 'Hem & Cuffs', 'Details & trims', 'Seams & panelling', 'Stitching', 'Wash & Finish'];
export function BuilderTopBar({
  name,
  onName,
  background,
  onBackground,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onHistory,
  onReview,
  onSave,
  status,
  onSaveVersion,assistant
}: {
  name: string;
  onName: (v: string) => void;
  background: string;
  onBackground: (v: 'white' | 'black' | 'beige' | 'transparent') => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onHistory: () => void;
  onReview: () => void;
  onSave: () => void;
  status: string;
  onSaveVersion:()=>void;
  /** Ceriga AI toggle, shown before Version history. */
  assistant?: ReactNode;
}) {
  const [rename, setRename] = useState(false);
  const saveComplete = /^saved\b/i.test(status);
 const responsive=useResponsiveBuilder();const menu=responsive.panel==='menu';
  // Exit returns to the page the Builder was opened from; opened directly, a saved project goes to Projects, a new one to Garments.
  const exit=useEditorExit(new URLSearchParams(useLocation().search).has('projectId')?{to:'/projects',label:'Projects'}:{to:'/create/garment',label:'Garments'});
  return <header className="builder-topbar"><div className="builder-breadcrumb"><Link to={exit.to} state={RETURN_STATE} className="builder-back-link" aria-label={`Back to ${exit.label}`}><ArrowLeft size={16} /><span className="desktop-breadcrumb-prefix">{exit.label}</span></Link><span className="builder-crumb-sep desktop-breadcrumb-prefix" aria-hidden="true">/</span>{rename ? <input className="builder-name-input" size={Math.max(8,Math.min(name.length,34))} aria-label="Product name" value={name} onChange={e => onName(e.target.value)} onBlur={() => setRename(false)} onKeyDown={e => e.key === 'Enter' && setRename(false)} autoFocus /> : <button className="builder-name" onClick={() => setRename(true)} title="Rename project">{name}</button>}<span className="builder-draft">Draft</span><button className="builder-save" data-save-complete={saveComplete} aria-live="polite" onClick={onSave} title="Save project">{status}</button><span className="builder-doc-divider" aria-hidden="true" /><div className="builder-history-group" role="group" aria-label="Edit history"><button aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}><Undo2 size={16} /></button><button aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={onRedo}><Redo2 size={16} /></button></div></div><div className="phone-history-actions"><button aria-label="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={16}/></button><button aria-label="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={16}/></button></div><button className="phone-overflow" aria-label="Builder menu" onClick={()=>responsive.setPanel('menu')}><MoreHorizontal size={22}/></button>{menu&&<BuilderSheet title="Builder menu" initialSnap="half" onClose={()=>responsive.setPanel(null)}><div className="responsive-menu"><button onClick={()=>{responsive.setPanel(null);onHistory()}}>Version history</button><button onClick={()=>{responsive.setPanel(null);onSaveVersion()}}>Save version</button><button onClick={()=>{onSave();responsive.setPanel(null)}}>Save · {status}</button></div></BuilderSheet>}<div className="builder-project-actions">{assistant}<InterfaceSizeMenu/><button aria-label="Version history" title="Version history" onClick={onHistory}><History size={16} /></button><button className="builder-primary" onClick={onReview}>Review & export</button></div></header>;
}
export function BuilderSidebar({
  importedConstruction,
  locked = false,
  hiddenSections = [],
  fixedHoodie = false,
  sweatpants = false,
  tankTop = false,
  materialTool,onMaterialTool,
  section,
  onSection,
  tool,
  onTool,
  collapsed,
  onCollapse,
  constructionTool,
  onConstructionTool,
  onOpenTools
}: {
  /** A tab was chosen, so its panel must be visible. */
  onOpenTools?: () => void;
  /** An uploaded garment's own Garment details pages, instead of the preset garment's. */
  importedConstruction?: { id: string; label: string; hint: string }[];
  fixedHoodie?: boolean;
  sweatpants?: boolean;
  tankTop?: boolean;
  materialTool?:MaterialTool;onMaterialTool?:(tool:MaterialTool)=>void;
  section: BuilderSection;
  onSection: (s: BuilderSection) => void;
  tool: MeasurementTool;
  onTool: (s: MeasurementTool) => void;
  collapsed: boolean;
  onCollapse: () => void;
  constructionTool: string;
  onConstructionTool: (s: string) => void;
  locked?: boolean;
  /** Sections this project does not use, e.g. Construction for a finished design. */
  hiddenSections?: readonly BuilderSection[];
}) {
  const workflow=useStudioWorkflow(),assetEditing=Boolean(useAssetWorkspaceContext()?.project);
 return <aside className="builder-sidebar" data-asset-navigation={assetEditing} data-collapsed={collapsed}><button className="builder-collapse" aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!collapsed} onClick={onCollapse}>{collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>{assetEditing?<div className="asset-navigation-heading"><span>ARTWORK STUDIO</span><strong>Design tools</strong></div>:<nav aria-label="Builder sections">{BUILDER_SECTIONS.map((s, i) => {if(hiddenSections.includes(s))return null;
        const Icon = icons[i];
        return <button key={s} disabled={locked} className={section === s ? 'is-selected' : ''} onClick={() => onSection(s)} aria-current={section === s ? 'page' : undefined} aria-label={SECTION_LABEL[s]} title={SECTION_HINT[s]}><Icon size={21} /><span>{SECTION_LABEL[s]}</span><small className="builder-section-short" aria-hidden="true">{SECTION_SHORT[i]}</small>{section === s && <i className="builder-status-dot" />}</button>;
      })}</nav>}{assetEditing&&<div className="builder-context"><h2 hidden={assetEditing||section==='Order & quantities'}>{section === 'Materials & Colour'?'Material tools':section === 'Construction' ? 'Construction tools' : section === 'Fit & Measurements' ? 'Measurement tools' : section==='Artwork & Graphics'?'Artwork tools':'Section tools'}</h2>{section === 'Fit & Measurements' ? MEASUREMENT_TOOLS.map((s, i) => {
        const Icon = [Ruler, TableProperties, CirclePlus, FileUp][i];
        // Display label only; the tool value stays 'Add custom measurement' for state and logic.
        const label = s === 'Add custom measurement' ? 'Custom measurement' : s;
        return <button key={s} className={tool === s ? 'is-selected' : ''} onClick={() => onTool(s)} aria-label={s} title={s}><Icon size={20} /><span>{label}</span></button>;
      }) : section==='Materials & Colour'?MATERIAL_TOOLS.map((s,i)=><button key={s} className={materialTool===s?'is-selected':''} onClick={()=>onMaterialTool?.(s)} title={s}>{(()=>{const Icon=[Palette,Shirt,Grid2X2,BookOpen,Blend][i];return <Icon size={20}/>})()}<span>{s}</span></button>):section === 'Construction' ? (importedConstruction?.map(page=>page.id)??construction).map((s,index) => {return <button key={s} className={constructionTool === s ? 'is-selected' : ''} onClick={() => onConstructionTool(s)} title={importedConstruction?importedConstruction[index].label:tankTop?['Neck & armhole','Tank construction','Hem'][index]??s:sweatpants?['Waistband','Leg construction','Hems & cuffs'][index]??s:fixedHoodie&&index===0?'Hood & neckline':s}><ConstructionToolIcon index={index}/><span>{tankTop?['Neck & armhole','Tank construction','Hem'][index]??s:sweatpants?['Waistband','Leg construction','Hems & cuffs'][index]??s:fixedHoodie&&index===0?'Hood & neckline':s}</span></button>}) : section==='Artwork & Graphics'?<PrintDesignNavigation onActivate={onOpenTools}/> : (section==='Labels & Branding'||section==='Packaging')?(section==='Labels & Branding'?LABEL_TOOLS:PACKAGING_TOOLS).map((name,i)=><button key={name} className={workflow.tool===name?'is-selected':''} onClick={()=>workflow.setTool(name)}>{(()=>{const Icon=[Tag,PenLine,Settings,ScanLine][i];return <Icon size={20}/>})()}<span>{name}</span></button>): section==='Order & quantities'?null:<p>More tools will appear here.</p>}</div>}<div className="builder-sidebar-footer"><button aria-label="Upload reference" disabled={locked} onClick={() => onTool('Upload reference')} title="Upload reference"><Upload size={19} /><span>Upload reference</span></button><small>Reference / inspiration only</small></div></aside>;
}
export function BuilderWorkspace({
  children,
  section
}: {
  children: ReactNode;
  materialTool?:MaterialTool;onMaterialTool?:(tool:MaterialTool)=>void;
  section: BuilderSection;
}) {
  return <main className="builder-workspace" aria-label="Garment workspace"><div className="builder-preview-persistent" data-persistent-workspace>{children}</div></main>;
}
export function BuilderInspector({
  children,
  contentKey, collapsed, onCollapse, onResize, onResizeKey, pageNav, pageMenu=false, drawerBar
}: {
  children: ReactNode;pageNav?:ReactNode;pageMenu?:boolean;drawerBar?:ReactNode;
  contentKey: string;
  onResizeKey:(direction:number)=>void; collapsed:boolean; onCollapse:()=>void; onResize:(event:ReactPointerEvent<HTMLDivElement>)=>void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useInspectorMemory(ref,contentKey);
  useEffect(()=>{
    const panel=ref.current;if(!panel)return;
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
      let node=event.target instanceof Element?event.target as HTMLElement:null;
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?panel.clientHeight:1);
      while(node&&panel.contains(node)){
        if(node.scrollHeight>node.clientHeight+1&&['auto','scroll'].includes(getComputedStyle(node).overflowY)&&((delta<0&&node.scrollTop>0)||(delta>0&&node.scrollTop+node.clientHeight<node.scrollHeight-1))){
          event.preventDefault();event.stopPropagation();node.scrollTop+=delta;return;
        }
        if(node===panel)break;node=node.parentElement;
      }
    };
    panel.addEventListener('wheel',wheel,{capture:true,passive:false});
    return()=>panel.removeEventListener('wheel',wheel,true);
  },[]);


  return <aside className="builder-inspector-rail" data-collapsed={collapsed} aria-label="Inspector panel">{drawerBar}<div className="builder-inspector-resize" role="separator" aria-label="Resize inspector" aria-orientation="vertical" tabIndex={0} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();onResizeKey(e.key==='ArrowLeft'?20:-20)}}} onPointerDown={onResize}/><button className="builder-inspector-collapse" aria-label={collapsed?'Expand inspector':'Collapse inspector'} aria-expanded={!collapsed} onClick={onCollapse}>{collapsed?<ChevronLeft size={15}/>:<ChevronRight size={15}/>}</button><div ref={ref} className="builder-inspector" aria-label="Section inspector" aria-hidden={collapsed}><div className="builder-inspector-content" key={contentKey} data-page-menu={pageMenu||undefined}>{pageNav}{children}</div></div></aside>;
}
export function BuilderPlaceholder({
  section,
  detail
}: {
  section: string;
  detail?: string;
}) {
  return <div className="builder-placeholder"><span className="builder-eyebrow">Coming next</span><h2>{detail || section}</h2><p>{detail || section} redesign coming next.</p><p>Your design is preserved. This section’s existing tools remain available in the standard Builder.</p></div>;
}
export function BuilderShell({
  importedConstruction,
  fixedHoodie = false,
  sweatpants = false,
  tankTop = false,
  materialTool,onMaterialTool,
  onWorkspaceFit,onReview,reviewOpen,sizeComparison,
  topbar,
  children,
  inspector,
  section,
  onSection,
  tool,
  onTool,
  constructionTool,
  onConstructionTool,
  importFlow,
  canvasWrap,
  hiddenSections = []
}: {
  /** An uploaded garment's own Garment details pages, instead of the preset garment's. */
  importedConstruction?: { id: string; label: string; hint: string }[];
  hiddenSections?: readonly BuilderSection[];
  /** While a garment is being imported the canvas and panel belong to the import, and sections wait. */
  /** Wraps the canvas outside an import, e.g. to add a missing back. */
  canvasWrap?: (children: ReactNode) => ReactNode;
  importFlow?: { canvas: (children: ReactNode) => ReactNode; inspector: ReactNode };
  fixedHoodie?: boolean;
  sweatpants?: boolean;
  tankTop?: boolean;
  onWorkspaceFit:()=>void;onReview:()=>void;reviewOpen:boolean;sizeComparison?:{enabled:boolean;first:string;second:string};
  topbar: ReactNode;
  children: ReactNode;
  inspector: ReactNode;
  materialTool?:MaterialTool;onMaterialTool?:(tool:MaterialTool)=>void;
  section: BuilderSection;
  onSection: (s: BuilderSection) => void;
  tool: MeasurementTool;
  onTool: (s: MeasurementTool) => void;
  constructionTool: string;
  onConstructionTool: (s: string) => void;
}) {
  const {height:viewportHeight,top:viewportTop}=useViewport();
 const assetWorkspace=useAssetWorkspaceContext(),assetEditing=Boolean(assetWorkspace?.project);useArtworkDismissal(section==='Artwork & Graphics');
 const width=useBuilderWidth();
 const {device,landscape}=useBuilderDevice();const touchTablet=device==='tablet';
 const phone=!touchTablet&&width<768;const tablet=touchTablet||width>=768&&width<1200;
 useEffect(()=>{if(!phone)return;const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=oldOverflow}},[phone]);
 const rememberedWorkflow=useRef<Record<string,string>>({});
 const [workflowTool,setWorkflowTool]=useState('Your labels'),[workflowSelection,setWorkflowSelection]=useState<string|null>(null),[controlsHost,setControlsHost]=useState<HTMLElement|null>(null);
 useEffect(()=>{setWorkflowTool(rememberedWorkflow.current[section]??(section==='Packaging'?'Packaging type':'Your labels'));setWorkflowSelection(null)},[section]);
 const [panel,setPanel]=useState<BuilderPanel>(null);const [inspectorSnap,setInspectorSnap]=useState<SheetSnap>('half');const [size,setSize]=useState('m');
 const [canvasFocus,setCanvasFocus]=useState(false);
 useEffect(()=>{if(phone){setInspectorSnap('half');setCanvasFocus(false);setPanel(null)}},[phone]);
 useEffect(()=>{if(phone){setCanvasFocus(false);setPanel(null)}},[section]);
 const openInspector=(snap:SheetSnap)=>{setInspectorSnap(snap);if(snap!=='peek'){setCanvasFocus(false);if(tablet||touchTablet)setInspectorCollapsed(false);if(touchTablet&&!landscape)setDrawer(d=>d==='peek'?'half':d)}};
 const [detailAddRequest,setDetailAddRequest]=useState(0);
 const [detailMode,setDetailMode]=useState<'add'|'edit'|null>(null);
 const [tabletExpanded,setTabletExpanded]=useState(false);
 const [collapsed, setCollapsed] = useState(touchTablet);
 // Canvas bounds respond through CSS containers; do not reset shared zoom on breakpoint changes.
  const [desktopInspectorWidth,setDesktopInspectorWidth]=useState(()=>{try{const saved=Number(sessionStorage.getItem('ceriga-inspector-width'));return saved>=300&&saved<=480?saved:innerWidth/Math.max(1,innerHeight)>=2.1?420:340}catch{return 340}});
  const [tabletInspectorWidth,setTabletInspectorWidth]=useState(()=>{try{const saved=Number(sessionStorage.getItem('ceriga-tablet-inspector-width'));const roomy=Math.round(Math.min(372,Math.max(320,innerWidth*.3)));return saved>=280&&saved<=430?saved:roomy}catch{return 320}});
  const [assetInspectorWidth,setAssetInspectorWidth]=useState(360);
  const inspectorWidth=assetEditing?assetInspectorWidth:tablet?tabletInspectorWidth:desktopInspectorWidth;const setInspectorWidth=assetEditing?setAssetInspectorWidth:tablet?setTabletInspectorWidth:setDesktopInspectorWidth;
  useEffect(()=>{try{sessionStorage.setItem('ceriga-inspector-width',String(desktopInspectorWidth));sessionStorage.setItem('ceriga-tablet-inspector-width',String(tabletInspectorWidth))}catch{}},[desktopInspectorWidth,tabletInspectorWidth]);
  // Touch tablets keep the panel open: on an iPad the controls are the point, and hiding them hides the Builder.
  const [inspectorCollapsed,setInspectorCollapsed]=useState(tablet&&!touchTablet);
  // An import's steps live in the side panel, so it opens with the import.
  useEffect(()=>{if(importFlow)setInspectorCollapsed(false)},[Boolean(importFlow)]);
 useEffect(()=>{setInspectorCollapsed(tablet&&!touchTablet&&!importFlow)},[tablet,touchTablet]);
  const [resizing,setResizing]=useState(false);
  // iPad portrait: the controls are a drawer above the section tabs. It rests as a title bar, half or tall; the canvas fits above it.
  const portraitTablet=touchTablet&&!landscape;
  type DrawerSnap='peek'|'half'|'full';
  const [drawer,setDrawer]=useState<DrawerSnap>('peek');
  const [drawerDrag,setDrawerDrag]=useState<number|null>(null);
  const [viewControls,setViewControls]=useState(false);
  const drawerHeights:Record<DrawerSnap,number>=tabletDrawerHeights(viewportHeight);
  const drawerHeight=drawerDrag??drawerHeights[drawer];
  const resizeCleanup=useRef<(()=>void)|null>(null);
  useEffect(()=>()=>resizeCleanup.current?.(),[]);
  const startDrawer=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(event.button!==0)return;
    resizeCleanup.current?.();
    const target=event.currentTarget,shell=target.closest<HTMLElement>('.ceriga-builder-shell');if(!shell)return;
    const startY=event.clientY,startH=drawerHeight;let moved=false;
    target.setPointerCapture(event.pointerId);setDrawerDrag(startH);
    const live=frameGesture<number>(height=>shell.style.setProperty('--tablet-live-drawer-h',`${height}px`));
    const move=(e:PointerEvent)=>{if(Math.abs(e.clientY-startY)>6)moved=true;if(moved)live.push(Math.max(drawerHeights.peek,Math.min(drawerHeights.full,startH+startY-e.clientY)))};
    const cleanup=()=>{live.cancel();shell.style.removeProperty('--tablet-live-drawer-h');setDrawerDrag(null);target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',stop);target.removeEventListener('pointercancel',cancel);target.removeEventListener('lostpointercapture',cancel);window.removeEventListener('resize',cancel);resizeCleanup.current=null;};
    const cancel=()=>cleanup();
    const stop=(e:PointerEvent)=>{live.flush();const h=Math.max(drawerHeights.peek,Math.min(drawerHeights.full,startH+startY-e.clientY));cleanup();if(!moved){setDrawer(d=>d==='peek'?'half':'peek');return}const next=(Object.keys(drawerHeights) as DrawerSnap[]).reduce((a,b)=>Math.abs(drawerHeights[b]-h)<Math.abs(drawerHeights[a]-h)?b:a);setDrawer(next);};
    resizeCleanup.current=cleanup;target.addEventListener('pointermove',move);target.addEventListener('pointerup',stop);target.addEventListener('pointercancel',cancel);target.addEventListener('lostpointercapture',cancel);window.addEventListener('resize',cancel);
  };
  const startResize=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(inspectorCollapsed||event.button!==0)return;
    resizeCleanup.current?.();event.preventDefault();const target=event.currentTarget,shell=target.closest<HTMLElement>('.ceriga-builder-shell');if(!shell)return;
    const start=event.clientX,width=inspectorWidth;let latest=width;
    target.setPointerCapture(event.pointerId);setResizing(true);
    const live=frameGesture<number>(value=>shell.style.setProperty('--builder-live-inspector-width',`${value}px`));
    const move=(e:PointerEvent)=>{latest=Math.max(tablet?280:300,Math.min(tablet?430:480,window.innerWidth-(collapsed||tablet&&(!tabletExpanded||window.innerWidth<1000)?64:tablet?190:205)-300,width+start-e.clientX));live.push(latest);};
    const cleanup=()=>{live.cancel();shell.style.removeProperty('--builder-live-inspector-width');setResizing(false);target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',stop);target.removeEventListener('pointercancel',cancel);target.removeEventListener('lostpointercapture',cancel);window.removeEventListener('resize',cancel);resizeCleanup.current=null;};
    const cancel=()=>cleanup();const stop=()=>{live.flush();setInspectorWidth(latest);cleanup();};
    resizeCleanup.current=cleanup;target.addEventListener('pointermove',move);target.addEventListener('pointerup',stop);target.addEventListener('pointercancel',cancel);target.addEventListener('lostpointercapture',cancel);window.addEventListener('resize',cancel);
  };

  // Advanced sizing is a size × measurement grid: on desktop the inspector temporarily widens to show every
  // size column (≤700px), keeping ≥460px of canvas for the garment. The user's saved width is not changed.
  const sizingTable=!tablet&&section==='Fit & Measurements'&&tool==='Advanced sizing';
  const baseWidth=tablet?Math.max(280,Math.min(430,inspectorWidth, width-(collapsed||!tabletExpanded||width<1000?64:190)-300)):Math.max(300,inspectorWidth);
  const effectiveWidth=sizingTable?Math.max(baseWidth,Math.min(700,width-(collapsed?64:190)-460)):baseWidth;
 const artworkStudio=usePrintsStudio();
 // iPad portrait: picking a section or tool family raises the drawer; Artwork Studio opens with it lowered so the artboard gets the screen.
 const tabletToolRequest=useRef(section);
 useEffect(()=>{const next=section,changed=tabletToolRequest.current!==next;tabletToolRequest.current=next;if(portraitTablet&&changed){setInspectorCollapsed(false);setDrawer(d=>d==='peek'?'half':d)}},[section,portraitTablet]);
 useEffect(()=>{if(portraitTablet&&assetEditing)setDrawer('peek')},[assetEditing,portraitTablet]);
 useEffect(()=>{setViewControls(false)},[section,assetEditing]);
 const revealInspector=()=>openInspector(inspectorSnap==='peek'?'half':inspectorSnap);
 const mobileTools=section==='Artwork & Graphics'?<MobileToolTabs label="Artwork tools" items={PRINT_TOOL_GROUPS.map(t=>({id:t.id,label:t.label}))} value={artworkStudio.panel} onChange={id=>{artworkStudio.setPanel(id as typeof artworkStudio.panel);revealInspector()}}/>:section==='Materials & Colour'?<MobileToolTabs label="Material tools" items={MATERIAL_TOOLS.map(t=>({id:t,label:t}))} value={materialTool??MATERIAL_TOOLS[0]} onChange={id=>{onMaterialTool?.(id as MaterialTool);revealInspector()}}/>:section==='Construction'?<MobileToolTabs label="Construction tools" items={importedConstruction?importedConstruction.map(page=>({id:page.id,label:page.label})):construction.map((t,index)=>({id:t,label:tankTop?['Neck & armhole','Tank construction','Hem'][index]??t:sweatpants?['Waistband','Leg construction','Hems & cuffs'][index]??t:fixedHoodie&&index===0?'Hood & neckline':t}))} value={constructionTool} onChange={id=>{onConstructionTool(id);revealInspector()}}/>:section==='Fit & Measurements'?<MobileToolTabs label="Measurement tools" items={MEASUREMENT_TOOLS.map(t=>({id:t,label:t}))} value={tool} onChange={id=>{onTool(id as MeasurementTool);revealInspector()}}/>:null;
 const garment=fixedHoodie?'hoodie':sweatpants?'trousers':tankTop?'tank':'tee';
 const constructionLabel=(s:string,index:number)=>tankTop?['Neck & armhole','Tank construction','Hem'][index]??s:sweatpants?['Waistband','Leg construction','Hems & cuffs'][index]??s:fixedHoodie&&index===0?'Hood & neckline':s;
 const sectionPages:SectionPage[]=section==='Fit & Measurements'?MEASUREMENT_TOOLS.map(id=>({id,...MEASUREMENT_PAGES[id]})):section==='Materials & Colour'?MATERIAL_TOOLS.map(id=>({id,label:id,...MATERIAL_PAGES[id]})):section==='Construction'?(importedConstruction?importedConstruction.map(page=>({...page,icon:importedPageIcon(page.id)})):constructionPages(construction,constructionLabel,garment)):section==='Artwork & Graphics'?[...PRINT_TOOL_GROUPS.map(({id,label,hint,icon:Icon,group})=>({id,label,hint,icon:<Icon size={20} strokeWidth={1.7}/>,group:group[0]+group.slice(1).toLowerCase()})),...(assetWorkspace?[{id:'asset-studio',label:assetWorkspace.recovery?'Resume Artwork Studio':'Artwork Studio',hint:'Make artwork on its own canvas',icon:<Layers size={20} strokeWidth={1.7}/>,group:'Artwork Studio'}]:[])]:section==='Labels & Branding'?LABEL_TOOLS.map(id=>({id,label:id,...LABEL_PAGES[id]})):section==='Packaging'?PACKAGING_TOOLS.map(id=>({id,label:id,...PACKAGING_PAGES[id]})):[];
 const pageKey=section==='Construction'?constructionTool:section==='Materials & Colour'?materialTool??'':section==='Fit & Measurements'?tool:section==='Artwork & Graphics'?artworkStudio.panel:workflowTool;
 const openPage=(id:string)=>{setPageMenu(false);if(section==='Fit & Measurements')onTool(id as MeasurementTool);else if(section==='Materials & Colour')onMaterialTool?.(id as MaterialTool);else if(section==='Construction')onConstructionTool(id);else if(section==='Artwork & Graphics'&&id==='asset-studio'){if(assetWorkspace?.authReady&&!assetWorkspace.busy){if(assetWorkspace.recovery)assetWorkspace.resume();else assetWorkspace.enter();}}else if(section==='Artwork & Graphics')artworkStudio.setPanel(id as typeof artworkStudio.panel);else{rememberedWorkflow.current[section]=id;setWorkflowTool(id)}};
 // A new section opens on its list. Anything that opens a page from the canvas (a tapped part, a selected print, a chosen label) shows that page.
 const [pageMenu,setPageMenu]=useState(true);
 const pageWatch=useRef({section,pageKey,at:0});
 useEffect(()=>{const prev=pageWatch.current,now=performance.now();if(prev.section!==section){pageWatch.current={section,pageKey,at:now};setPageMenu(true);return}if(prev.pageKey!==pageKey){pageWatch.current={...prev,pageKey};if(now-prev.at>400)setPageMenu(false)}},[section,pageKey]);
 useEffect(()=>{if(artworkStudio.selectionIds.length&&section==='Artwork & Graphics')setPageMenu(false)},[artworkStudio.selectionIds.length,section]);
 useEffect(()=>{if(workflowSelection)setPageMenu(false)},[workflowSelection]);
 useEffect(()=>{const open=()=>{if(section==='Materials & Colour')setPageMenu(false)};window.addEventListener('ceriga-material-part-picked',open);return()=>window.removeEventListener('ceriga-material-part-picked',open)},[section]);
 // Picking a layer from the Artwork list opens that artwork's options.
 useEffect(()=>{const open=()=>{if(section==='Artwork & Graphics')setPageMenu(false)};window.addEventListener('ceriga-artwork-layer-picked',open);return()=>window.removeEventListener('ceriga-artwork-layer-picked',open)},[section]);
 useEffect(()=>{if(section==='Artwork & Graphics'&&artworkStudio.tool!=='select')setPageMenu(false)},[artworkStudio.tool]);
 useEffect(()=>{if(tool==='Upload reference')setPageMenu(false)},[tool]);
 // A detail opened from the garment shows its own page, even when that also changes the section.
 useEffect(()=>{const open=()=>{setPageMenu(false);setInspectorCollapsed(false)};window.addEventListener('ceriga-detail-opened',open);return()=>window.removeEventListener('ceriga-detail-opened',open)},[]);
 const pagesOn=!importFlow&&!phone&&!assetEditing&&sectionPages.length>0&&tool!=='Upload reference';
 const shownSections=BUILDER_SECTIONS.filter(s=>!hiddenSections.includes(s)),sectionIndex=shownSections.indexOf(section),nextSection=shownSections[sectionIndex+1];
 const pageNav=!pagesOn?undefined:pageMenu?<SectionPageList hint={section==='Construction'&&importedConstruction?'The parts read from your garment, plus seams, stitching and washes':undefined} section={section} step={sectionIndex+1} total={shownSections.length} pages={sectionPages} current={pageKey} onOpen={openPage} next={nextSection} onNext={nextSection?()=>onSection(nextSection):undefined}/>:<SectionPageBack section={section} onBack={()=>setPageMenu(true)}/>;
 const responsiveValue=useMemo(()=>({detailMode,setDetailMode,detailAddRequest,onDetailAddHandled:()=>setDetailAddRequest(0),size,setSize,panel,setPanel,canvasFocus:phone&&canvasFocus,inspectorSnap,setInspectorSnap:openInspector,openSections:()=>setPanel('sections')}),[size,panel,inspectorSnap,detailAddRequest,detailMode,phone,tablet,touchTablet,canvasFocus]);
 return <PackagingPanelPreviewProvider enabled={section==='Packaging'}><StudioWorkflowContext.Provider value={{tool:workflowTool,setTool:name=>{rememberedWorkflow.current[section]=name;setWorkflowTool(name);if(name!=='Design')setWorkflowSelection(null);revealInspector()},selection:workflowSelection,setSelection:setWorkflowSelection,controlsHost,setControlsHost}}><MobileSectionToolsContext.Provider value={mobileTools}><ResponsiveBuilderContext.Provider value={responsiveValue}><div className="ceriga-builder-shell" data-device={device} data-orientation={landscape?'landscape':'portrait'} data-drawer={portraitTablet?drawer:undefined} data-drawer-dragging={drawerDrag!==null||undefined} data-view-controls={portraitTablet?(viewControls?'open':'closed'):undefined} data-asset-editing={assetEditing} data-sizing-table={sizingTable||undefined} style={{'--builder-viewport-top':`${viewportTop}px`,'--builder-viewport-height':`${viewportHeight}px`,'--builder-inspector-width':`var(--builder-live-inspector-width, ${inspectorCollapsed?40:effectiveWidth}px)`,'--tablet-drawer-h':`var(--tablet-live-drawer-h, ${drawerHeight}px)`,'--phone-inspector-height':`${canvasFocus||panel||reviewOpen?0:sheetSnapHeight(inspectorSnap,viewportHeight,true)}px`} as CSSProperties} data-canvas-focus={phone&&canvasFocus} data-inspector-collapsed={inspectorCollapsed} data-resizing={resizing} data-section={section} data-importing={Boolean(importFlow)||undefined} data-construction-tool={section==='Construction'?constructionTool:undefined} data-size-compare={Boolean(sizeComparison?.enabled)} data-tool={tool} data-phone-snap={inspectorSnap} data-nav-collapsed={collapsed||tablet&&(!tabletExpanded||width<1000)}><BuilderTooltips/>{!assetEditing&&topbar}<div className="builder-shell-grid" onClickCapture={portraitTablet?event=>{const tab=(event.target as Element).closest?.('.builder-sidebar :is(nav,.builder-context) button');if(!tab)return;const current=tab.classList.contains('is-selected')||tab.getAttribute('aria-current')==='page'||tab.getAttribute('aria-pressed')==='true';setDrawer(d=>current?(d==='peek'?'half':'peek'):(d==='peek'?'half':d))}:undefined}><BuilderSidebar {...{
        section,materialTool,onMaterialTool,fixedHoodie,sweatpants,tankTop,importedConstruction,locked:Boolean(importFlow),hiddenSections,
        onSection:(next:BuilderSection)=>{onSection(next)},
        tool,
        onTool,
        collapsed:collapsed||tablet&&(!tabletExpanded||width<1000),
        constructionTool,
        onConstructionTool,
        onOpenTools:()=>setInspectorCollapsed(false)
      }} onCollapse={() => {if(tablet&&width<1000)setPanel('sections');else if(tablet)setTabletExpanded(v=>!v);else setCollapsed(v => !v)}} />{portraitTablet&&<button type="button" className="tablet-view-toggle" aria-expanded={viewControls} aria-label={viewControls?'Hide view controls':'Show view controls'} onClick={()=>setViewControls(v=>!v)}>{viewControls?<ChevronLeft size={18}/>:<SlidersHorizontal size={18}/>}<span>View</span></button>}<BuilderWorkspace section={section}>{importFlow?importFlow.canvas(children):canvasWrap?canvasWrap(children):children}</BuilderWorkspace><BuilderInspector drawerBar={portraitTablet?<div className="tablet-drawer-bar" role="button" tabIndex={0} aria-label={drawer==='peek'?'Show controls':'Lower controls'} aria-expanded={drawer!=='peek'} onPointerDown={startDrawer} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setDrawer(d=>d==='peek'?'half':'peek')}}}><span className="tablet-drawer-grip" aria-hidden="true"/><strong>{assetEditing?'Design tools':SECTION_LABEL[section]}</strong><span className="tablet-drawer-action">{drawer==='peek'?'Show controls':'More canvas'}</span>{drawer==='peek'?<ChevronUp size={18} aria-hidden="true"/>:<ChevronDown size={18} aria-hidden="true"/>}</div>:undefined} pageNav={pageNav} pageMenu={pagesOn&&pageMenu} collapsed={!phone&&inspectorCollapsed} onCollapse={()=>{setInspectorCollapsed(v=>!v)}} onResizeKey={direction=>{setInspectorWidth(w=>Math.max(tablet?280:300,Math.min(tablet?430:480,w+direction)))}} onResize={startResize} contentKey={[section,section==='Construction'?constructionTool:section==='Materials & Colour'?materialTool:section==='Fit & Measurements'?tool:section==='Artwork & Graphics'?artworkStudio.panel:workflowTool].join('/')}>{phone&&reviewOpen?null:phone&&!(section==='Fit & Measurements'&&(tool==='Core measurements'||tool==='Advanced sizing'))?(!panel&&<BuilderSheet persistent={section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics'} snap={section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics'?inspectorSnap:undefined} onSnap={section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics'?openInspector:undefined} title={section==='Fit & Measurements'?tool:section==='Materials & Colour'?materialTool??section:section==='Construction'?constructionTool:section} onClose={()=>{if(section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics')setInspectorSnap('peek');else onTool('Core measurements')}} initialSnap={section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics'?'half':'full'}><div className="mobile-tool-content">{(section==='Order & quantities'||section==='Materials & Colour'||section==='Construction'||section==='Labels & Branding'||section==='Packaging'||section==='Artwork & Graphics')&&inspectorSnap==='peek'?null:<><MobileSectionTools/>{importFlow?.inspector??inspector}</>}</div></BuilderSheet>):importFlow?.inspector??inspector}</BuilderInspector></div>{phone&&<MobileBuilderDock onUpload={()=>{setPanel(null);onTool('Upload reference')}} canvasFocus={canvasFocus} onEdit={()=>{setPanel(null);if(reviewOpen)onReview();if(tool==='Upload reference')onTool('Upload reference');setCanvasFocus(false);setInspectorSnap(canvasFocus?'half':inspectorSnap==='peek'?'half':'peek')}} onCanvas={()=>{setPanel(null);if(tool==='Upload reference')onTool('Upload reference');setCanvasFocus(true);setInspectorSnap('peek');if(reviewOpen)onReview();}} reviewOpen={reviewOpen} panel={panel} onPanel={next=>{setCanvasFocus(false);if(reviewOpen)onReview();if(next==='add'&&section==='Construction'&&constructionTool==='Seams & panelling'){openInspector('half');setPanel(null)}else if(next==='add'&&section==='Construction'){onConstructionTool('Details & trims');setDetailAddRequest(n=>n+1);openInspector('full');setPanel(null)}else setPanel(next)}} onReview={()=>{setPanel(null);onReview()}}/>}
 {(panel==='sections'||panel==='tools'||panel==='add')&&<BuilderSheet title={panel==='sections'?'Sections':panel==='tools'?'Tools':'Add to product'} initialSnap={panel==='sections'?'full':'half'} onClose={()=>setPanel(null)}><div className="responsive-menu">{panel==='sections'?<>{BUILDER_SECTIONS.map((s,i)=>{if(hiddenSections.includes(s))return null;const Icon=icons[i];return <button key={s} aria-current={s===section?'page':undefined} onClick={()=>{setPanel(null);setCanvasFocus(false);setInspectorSnap('half');onSection(s)}}><span className="mobile-nav-label"><Icon size={20}/>{SECTION_LABEL[s]}</span>{s===section&&<span>✓</span>}</button>})}</>:panel==='tools'?<><h3>{SECTION_LABEL[section]}</h3>{section==='Fit & Measurements'?MEASUREMENT_TOOLS.map(t=><button key={t} aria-current={t===tool?'page':undefined} onClick={()=>{onTool(t);setPanel(null)}}>{t}</button>):section==='Materials & Colour'?MATERIAL_TOOLS.map(t=><button key={t} aria-current={materialTool===t?'page':undefined} onClick={()=>{onMaterialTool?.(t);setPanel(null)}}>{t}</button>):section==='Construction'?(importedConstruction??construction.map(t=>({id:t,label:t}))).map(t=><button key={t.id} onClick={()=>{onConstructionTool(t.id);setPanel(null)}}>{t.label}</button>):section==='Artwork & Graphics'?<PrintDesignNavigation onActivate={()=>{openInspector('half');setPanel(null)}}/>:(section==='Labels & Branding'||section==='Packaging')?(section==='Labels & Branding'?LABEL_TOOLS:PACKAGING_TOOLS).map(name=><button key={name} aria-current={workflowTool===name?'page':undefined} onClick={()=>{setWorkflowTool(name);openInspector('half');setPanel(null)}}>{name}</button>):<p>No additional tools for this section.</p>}</>:section==='Fit & Measurements'?<><button onClick={()=>{onTool('Import measurements');setPanel(null)}}>Import measurements <small>Preview</small></button><p>Custom measurement creation is coming later. Existing garment and asset measurements remain editable.</p></>:section==='Artwork & Graphics'?<PrintDesignNavigation onActivate={()=>{openInspector('half');setPanel(null)}}/>:section==='Labels & Branding'?<button onClick={()=>{setWorkflowTool('Your labels');openInspector('half');setPanel(null)}}>Add or manage labels</button>:section==='Packaging'?<button onClick={()=>{setWorkflowTool('Design');openInspector('half');setPanel(null)}}>Add packaging artwork or text</button>:<p>No additional creation tools are available in this section yet.</p>}{panel==='add'&&<button onClick={()=>{setPanel(null);onTool('Upload reference')}}><span className="mobile-nav-label"><Upload size={20}/>Upload reference</span></button>}</div></BuilderSheet>}</div></ResponsiveBuilderContext.Provider></MobileSectionToolsContext.Provider></StudioWorkflowContext.Provider></PackagingPanelPreviewProvider>;

}
function MobileBuilderDock({onUpload,canvasFocus,onEdit,onCanvas,panel,onPanel,onReview,reviewOpen}:{onUpload:()=>void;canvasFocus:boolean;onEdit:()=>void;onCanvas:()=>void;reviewOpen:boolean;panel:BuilderPanel;onPanel:(panel:BuilderPanel)=>void;onReview:()=>void}){
 const toggle=(next:BuilderPanel)=>onPanel(panel===next?null:next);
 const items=[{name:'Upload',Icon:Upload,action:onUpload,active:false},{name:'Edit',Icon:SlidersHorizontal,action:onEdit,active:!canvasFocus&&!panel&&!reviewOpen},{name:'Sections',Icon:Layers,action:()=>toggle('sections'),active:panel==='sections'},{name:'Canvas',Icon:Maximize2,action:onCanvas,active:canvasFocus&&!panel&&!reviewOpen},{name:'Review',Icon:ClipboardList,action:onReview,active:reviewOpen}];
 return <nav className="mobile-builder-dock" aria-label="Builder commands">{items.map(({name,Icon,action,active})=><button key={name} data-primary={name==='Sections'} aria-pressed={active} onClick={action}><Icon size={21}/><span>{name}</span></button>)}</nav>
}
