import {sampleCanvasColor} from '../../../lib/canvasEyedropper';
import {canEditPoints,withEditablePoints} from '../../../lib/pointEditing';
import {loadFontLibrary} from '../printsStudio/designLibrary';
import {useEffect,useRef} from 'react';
import {MousePointer2,MousePointer,PenTool,Pencil,Brush,Square,Type,Eraser,Pipette,PaintBucket,Layers,FlipHorizontal2,Hand,Ellipsis,Check} from 'lucide-react';
import {toast} from 'sonner';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {copiedStyle,copyStyle,pasteStyle} from '../artwork-engine/state/artworkStyle';
import type {DesignElement} from '../PrintStudioEditor';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {useAssetWorkspaceContext} from '../printsStudio/AssetWorkspace';
import {shapeToEditablePath} from '../../../lib/shapeGeometry';
import {PaintInput} from '../PrintStudioColorPopover';
import {ArtworkHistoryControls} from './ArtworkHistoryControls';
import {useNewObjectInk} from '../artwork-engine/state/useNewObjectInk';
import type {DrawHistory} from './DrawPaintStudio';
import { friendlyError } from '../../../lib/friendlyError';
export function AddArtworkMenu({ onActivate }: { onActivate?: () => void }) {
  const workspace = useAssetWorkspaceContext();
  if (!workspace || workspace.project) return null;

  return <>
    <h2>Artwork Studio</h2>
    <button type="button" className="asset-workspace-nav" disabled={!workspace.authReady || workspace.busy} onClick={() => {
      if (workspace.recovery) workspace.resume();
      else workspace.enter();
      onActivate?.();
    }}>
      <Layers size={19} strokeWidth={1.7} aria-hidden="true" />
      <span>{workspace.recovery ? 'Resume draft' : 'Open Artwork Studio'}</span>
    </button>
  </>;
}
export function UnifiedArtworkTools({elements,selectedId,onChange,onSelect,history,pan}:{elements:DesignElement[];selectedId:string|null;onChange:(elements:DesignElement[],id?:string)=>void;onSelect:(id:string|null)=>void;history?:DrawHistory;pan?:{active:boolean;onChange:(active:boolean)=>void}}){
 // Undo/redo sit in the Builder top bar on garments; the Asset Workspace replaces that bar, so it keeps them on the rail.
 const assetProject=useAssetWorkspaceContext()?.project;
 const picker=useRef<AbortController|null>(null);useEffect(()=>()=>picker.current?.abort(),[]);const studio=usePrintsStudio(),selected=elements.find(element=>element.id===selectedId),editable=selected&&!selected.locked;const newInk=useNewObjectInk(studio.color);
 const select=()=>{pan?.onChange(false);studio.setTool('select');studio.setPathEditingId(null);studio.setLogoRegionEditing(null);studio.setCropEditingId(null);studio.setWarpEditingId(null);studio.setDistortEditingId(null);studio.setAdjustLettersId(null);};
 const direct=()=>{if(!editable||!selected)return;select();if(selected.type==='customArea'){studio.setTool('customAreaEdit');return;}if(!canEditPoints(selected,Boolean(assetProject)))return;const snapshot=elements;void withEditablePoints(selected,loadFontLibrary()).then(next=>{if(!next)return;if(next!==selected)onChange(snapshot.map(element=>element.id===next.id?next:element),next.id);studio.setPathEditingId(next.id);}).catch(error=>toast.error(friendlyError(error, 'This artwork can’t be edited point by point. Try selecting a single shape.')));};
 const tool=(kind:'pen'|'pencil'|'brush'|'shape'|'type'|'eraser')=>{select();if(kind==='pen'||kind==='pencil'||kind==='shape'){studio.setPanel('shapes');studio.setPenTargetId(null);studio.setSelectionIds([]);if(kind==='shape')studio.setLiveShape('rect');studio.setTool(kind==='pen'?'shapePolygon':kind==='pencil'?'shapePencil':'shapeLive')}else{studio.setPanel(kind==='type'?'text':'brush');studio.setTool(kind==='type'?'textPlace':kind)}onSelect(null);};
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||(event.target as Element)?.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="listbox"]'))return;if(event.key==='Escape'){event.preventDefault();/* Escape steps back: from a tool to Select, then clears the selection (plan §6.5). */if(studio.tool==='select'&&!studio.pathEditingId&&(selected||studio.selectionIds.length)){studio.setSelectionIds([]);onSelect(null);}else select()}else if(event.key.toLowerCase()==='a'&&editable){event.preventDefault();direct()}else if(event.key.toLowerCase()==='t'){event.preventDefault();tool('type')}else if(event.key.toLowerCase()==='b'){event.preventDefault();tool('brush')}else if(event.key.toLowerCase()==='n'){event.preventDefault();tool('pencil')}else if(event.key.toLowerCase()==='s'){event.preventDefault();tool('shape')}else if(event.key.toLowerCase()==='g'){event.preventDefault();bucket()}else if(event.key.toLowerCase()==='e'){event.preventDefault();tool('eraser')}else if(event.key.toLowerCase()==='i'){event.preventDefault();void eyedropper()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[studio.tool,studio.pathEditingId,selected,elements]);
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(!event.altKey||!(event.ctrlKey||event.metaKey)||!(event.code==='KeyC'||event.code==='KeyV'||/^[cv]$/i.test(event.key))||(event.target as Element)?.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]'))return;const ids=studio.selectionIds.length?studio.selectionIds:selectedId?[selectedId]:[];if(!ids.length)return;event.preventDefault();event.stopPropagation();if(event.code==='KeyC'||event.key.toLowerCase()==='c'){const source=elements.find(element=>element.id===ids[0]);if(source)copyStyle(source);}else{const source=copiedStyle();if(source)onChange(pasteStyle(elements,ids,source),ids[0]);}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)});
 const eyedropper=async()=>{picker.current?.abort();const controller=new AbortController();picker.current=controller;try{paint(await sampleCanvasColor(controller.signal))}catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))toast.error(friendlyError(error, 'The colour couldn’t be picked here. Try clicking on the artwork itself.'))}};
 const bucket=()=>{if(studio.tool==='bucket'){select();return;}select();studio.setSelectionIds([]);studio.setTool('bucket');onSelect(null);};
 const paint=(color:string)=>{studio.setColor(color);if(!editable||selected.type==='image')return;onChange(elements.map(element=>element.id!==selected.id?element:element.type==='text'?{...element,color,textAppearance:element.textAppearance?.map(item=>item.type==='fill'?{...item,colour:color,preserveCharacterColours:false}:item)}:element.type==='shape'?{...element,color,...(element.shapeFilled?{shapeFillColor:color}:{shapeStrokeColor:color})}:{...element,color}));};
 // The rail shows the everyday tools; a tool picked from More shows its own icon there while it is on.
 const extra=pan?.active?'hand':studio.tool==='shapePencil'?'pencil':studio.tool==='bucket'?'fill':studio.symmetry?'mirror':null;
 return <div className="shape-canvas-tools artwork-canvas-tools" role="toolbar" aria-label="Artwork tools" onKeyDownCapture={event=>{if((event.key==='Backspace'||event.key==='Delete')&&event.target instanceof HTMLButtonElement)event.target.blur();}}>
 <button aria-label="Select artwork" data-tip="Select (V)" aria-pressed={!pan?.active&&studio.tool==='select'&&!studio.pathEditingId} onClick={select}><MousePointer2 size={18}/><span>Select</span></button>
 {(Boolean(studio.pathEditingId)||studio.tool==='customAreaEdit'||editable&&(canEditPoints(selected,Boolean(assetProject))||selected.type==='customArea'))&&<button aria-label="Direct select" data-tip="Edit points (A)" aria-pressed={Boolean(studio.pathEditingId)||studio.tool==='customAreaEdit'} onClick={direct}><MousePointer size={18}/><span>Points</span></button>}
 <i/>
 <button aria-label="Pen tool" data-tip="Pen (P)" aria-pressed={studio.tool==='shapePolygon'} onClick={()=>tool('pen')}><PenTool size={18}/><span>Pen</span></button>
 <button aria-label="Shape tool" data-tip="Shape (S)" aria-pressed={studio.tool==='shapeLive'} onClick={()=>tool('shape')}><Square size={18}/><span>Shape</span></button>
 <button aria-label="Type tool" data-tip="Type (T)" aria-pressed={studio.tool==='textPlace'} onClick={()=>tool('type')}><Type size={18}/><span>Type</span></button>
 <button aria-label="Brush tool" data-tip="Brush (B)" aria-pressed={studio.tool==='brush'} onClick={()=>tool('brush')}><Brush size={18}/><span>Brush</span></button>
 <button aria-label="Eraser tool" data-tip="Eraser (E)" aria-pressed={studio.tool==='eraser'} onClick={()=>tool('eraser')}><Eraser size={18}/><span>Eraser</span></button>
 <Menu.Root modal={false}><Menu.Trigger asChild><button type="button" aria-label="More tools" data-tip="More tools" aria-pressed={Boolean(extra)}>{extra==='pencil'?<Pencil size={18}/>:extra==='fill'?<PaintBucket size={18}/>:extra==='hand'?<Hand size={18}/>:extra==='mirror'?<FlipHorizontal2 size={18}/>:<Ellipsis size={18}/>}<span>More</span></button></Menu.Trigger>
 <Menu.Portal><Menu.Content className="cx-context-menu" side="right" align="start" sideOffset={10} collisionPadding={12} aria-label="More tools">{[
  {id:'pencil',label:'Pencil',key:'N',Icon:Pencil,on:extra==='pencil',run:()=>tool('pencil')},
  {id:'fill',label:'Fill',key:'G',Icon:PaintBucket,on:extra==='fill',run:bucket},
  {id:'eyedropper',label:'Pick a colour',key:'I',Icon:Pipette,on:false,run:()=>void eyedropper()},
  {id:'mirror',label:'Mirror while drawing',key:'',Icon:FlipHorizontal2,on:studio.symmetry,run:()=>studio.patchBrush({symmetry:!studio.symmetry})},
  ...(pan?[{id:'hand',label:'Move the canvas',key:'H',Icon:Hand,on:pan.active,run:()=>{if(!pan.active)select();pan.onChange(!pan.active);}}]:[]),
 ].map(({id,label,key,Icon,on,run})=><Menu.Item key={id} className="cx-context-menu__item" data-on={on||undefined} onSelect={run}><Icon size={16}/><span>{label}</span>{on?<Check className="cx-context-menu__more"/>:key&&<kbd>{key}</kbd>}</Menu.Item>)}</Menu.Content></Menu.Portal></Menu.Root>
 <i/>
 <div className="shape-tool-paint"><PaintInput ariaLabel="Artwork ink colour" value={selected?.shapeFilled?selected.shapeFillColor??selected.color??newInk:selected?.shapeStrokeColor??selected?.color??newInk} onChange={event=>paint(event.target.value)}/><span>Colour</span></div>
 <ArtworkHistoryControls history={assetProject?history:undefined}/>
 </div>;
}
