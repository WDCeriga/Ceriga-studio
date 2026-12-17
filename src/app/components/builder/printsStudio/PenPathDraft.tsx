import {fitDraftEdge,referenceEdgeFit,fitWholeReference} from '../../../lib/referenceEdgeFit';
import {StudioNumber} from '../shell/StudioControls';
import {useTraceEdges} from './useTraceEdges';
import {usePrintsStudio} from './PrintsStudioContext';
import type {DesignElement} from '../PrintStudioEditor';
import {autoCurve} from '../../../lib/curvaturePath';
import {frameGesture} from '../../../lib/frameGesture';
import {deleteShapePoints,smoothShapePoints,splitShapeSegment} from '../../../lib/shapePathEditing';
import {createPortal} from 'react-dom';
import {usePenControlsHost} from './usePenControlsHost';
import {pointerHitScale,pointerSlop} from '../shell/tabletInput';
import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {shapePathData,type ShapePath,type ShapePathNode} from '../../../lib/shapeGeometry';
import {reversePenPath,closeMirroredPenPath,nearestPenSegment,constrainPenPoint,copyPenPoint,dragPenHandle,offsetPenNode,snapPenPoint,type PenPoint as Point} from '../../../lib/penGeometry';
import {snapAngle,snapToGuides,symmetryTransforms,type GuideSegment,type StudioGuides} from '../artwork-engine/geometry/studioGuides';
import '../shell/artwork-path-tools.css';
import { friendlyError } from '../../../lib/friendlyError';
type Gesture={pointer:number;index:number;kind:'place'|'move'|'handle'|'close';handle?:'in'|'out';before:ShapePathNode[];base:ShapePathNode[];start:Point;last:Point;dragged:boolean;cornerClick?:boolean};
const clone=(nodes:ShapePathNode[])=>nodes.map(n=>({...copyPenPoint(n),in:n.in?copyPenPoint(n.in):undefined,out:n.out?copyPenPoint(n.out):undefined}));
// Ignore Bézier edges: matching their endpoint distance would misreport the drawn length.
function findEqualLengthGuide(preview: ShapePathNode[], tolerance: number) {
  const start = preview.at(-2);
  const end = preview.at(-1);
  if (!start || !end || start.out || end.in) return null;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length <= tolerance * 2) return null;

  let match: { from: Point; to: Point; difference: number } | null = null;
  for (let index = 0; index < preview.length - 2; index++) {
    const from = preview[index];
    const to = preview[index + 1];
    if (from.out || to.in) continue;
    const difference = Math.abs(Math.hypot(to.x - from.x, to.y - from.y) - length);
    if (difference <= tolerance && (!match || difference < match.difference)) {
      match = { from, to, difference };
    }
  }
  return match && { ...match, start, end };
}

function lengthTick(from: Point, to: Point, size: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const x = (from.x + to.x) / 2;
  const y = (from.y + to.y) / 2;
  const offsetX = -dy * size / length;
  const offsetY = dx * size / length;
  return 'M' + (x - offsetX) + ',' + (y - offsetY) + 'L' + (x + offsetX) + ',' + (y + offsetY);
}

export function PenPathDraft({width,height,color,emphasizeStroke=false,mirrorAxis,guideLines,guideAngle,symmetry,tracingElements=[],cutting=false,operation='subtract',error,initialPath,snapTargets=[],openPaths=[],onContinue,onComplete,onCancel}:{width:number;height:number;color:string;emphasizeStroke?:boolean;mirrorAxis?:number;guideLines?:GuideSegment[];guideAngle?:number;symmetry?:StudioGuides['symmetry'];tracingElements?:DesignElement[];cutting?:boolean;operation?:'subtract'|'join'|'continue'|'split';error?:string;initialPath?:ShapePath;snapTargets?:Point[];openPaths?:{id:string;path:ShapePath}[];onContinue?:(id:string,fromStart:boolean)=>void;onComplete:(path:ShapePath,mirrored?:boolean)=>void;onCancel:()=>void}){
 const studio=usePrintsStudio(),[snapEdges,setSnapEdges]=useState(false),[fitEnabled,setFitEnabled]=useState(false),[fitIndex,setFitIndex]=useState(0),[otherRoute,setOtherRoute]=useState(false),[fitError,setFitError]=useState(''),edges=useTraceEdges(tracingElements,snapEdges||fitEnabled,studio.layerRenderer.current);
 const curvature=studio.penCurvature,setCurvature=studio.setPenCurvature;
 const controlsHost=usePenControlsHost(),[nodes,setNodes]=useState<ShapePathNode[]>(()=>clone(initialPath?.nodes??[])),[cursor,setCursor]=useState<Point|null>(null),[selected,setSelected]=useState<number|null>(null),[dragging,setDragging]=useState(false),[editMode,setEditMode]=useState(false),[preview,setPreview]=useState(true),[snapping,setSnapping]=useState(true),[grid,setGrid]=useState(false),[independent,setIndependent]=useState(false),[guides,setGuides]=useState<{vertical?:number;horizontal?:number}>({}),[revision,setRevision]=useState(0);
 const corners=useRef(new Set<number>()),curving=useRef(false);curving.current=curvature;
 const svg=useRef<SVGSVGElement>(null),draft=useRef(nodes),gesture=useRef<Gesture|null>(null),space=useRef(false),history=useRef<ShapePathNode[][]>([]),redo=useRef<ShapePathNode[][]>([]);
 const latest=useRef({onComplete,onCancel,cutting});latest.current={onComplete,onCancel,cutting};
 const complete=(path:ShapePath,mirrored?:boolean)=>{studio.penDraftExit.current=null;gesture.current=null;latest.current.onComplete(path,mirrored)};
 const cancel=()=>{studio.penDraftExit.current=null;latest.current.onCancel()};
 const write=(next:ShapePathNode[])=>{draft.current=next;setNodes(next);};
 const remember=(before:ShapePathNode[])=>{if(JSON.stringify(before)===JSON.stringify(draft.current))return;history.current=[...history.current.slice(-79),clone(before)];redo.current=[];setRevision(n=>n+1);};
 const change=(next:ShapePathNode[])=>{const before=clone(draft.current);write(next);remember(before);};
 const continueFromFirst=()=>{if(draft.current.length<2||gesture.current)return;const count=draft.current.length;corners.current=new Set([...corners.current].map(index=>count-1-index));change(reversePenPath({closed:false,nodes:draft.current}).nodes);setSelected(count-1);setCursor(null);setGuides({});svg.current?.focus({preventScroll:true});};
 const finishMirrored=()=>{if(mirrorAxis===undefined||draft.current.length<2)return;const path={closed:false,nodes:curving.current?autoCurve(draft.current,corners.current):clone(draft.current)};gesture.current=null;complete(closeMirroredPenPath(path,mirrorAxis),true);};
 const undo=()=>{const previous=history.current.pop();if(!previous)return;redo.current.push(clone(draft.current));write(clone(previous));setSelected(null);setRevision(n=>n+1);};
 const redoLast=()=>{const next=redo.current.pop();if(!next)return;history.current.push(clone(draft.current));write(clone(next));setSelected(null);setRevision(n=>n+1);};
 const fitEdge=(index:number)=>{try{const next=fitDraftEdge(draft.current,index,edges.contours,otherRoute);setCurvature(false);change(next);setSelected(index);setFitError('');}catch(error){setFitError(friendlyError(error, 'Could not fit this edge.'));}};
 const fitAll=(closed=false)=>{try{if(closed){complete(fitWholeReference({closed:true,nodes:draft.current},edges.contours));return;}const before=draft.current,next:ShapePathNode[]=[];for(let i=0;i<before.length-(closed?0:1);i++){const segment=referenceEdgeFit(before[i],before[(i+1)%before.length],edges.contours,otherRoute);if(next.length){next[next.length-1].out=segment.nodes[0].out;next.push(...segment.nodes.slice(1));}else next.push(...segment.nodes);}if(closed&&next.length>2){next[0].in=next.at(-1)!.in;next.pop();complete({closed:true,nodes:next});return;}setCurvature(false);change(next);setSelected(null);setFitError('');}catch(error){setFitError(friendlyError(error, 'Could not fit the outline.'));}};
 const finish=(closed:boolean)=>{if(draft.current.length>=(closed?3:2)){gesture.current=null;complete({closed,nodes:curving.current?autoCurve(draft.current,corners.current,closed):clone(draft.current)});}};
 const actions=useRef({undo,redoLast,finish,remove:()=>change(draft.current.slice(0,-1))});actions.current={undo,redoLast,finish,remove:()=>{const index=editMode&&selected!==null?selected:draft.current.length-1;change(draft.current.filter((_,i)=>i!==index));setSelected(null);}};
 useEffect(()=>{const exit=()=>{if(!latest.current.cutting&&draft.current.length>=2)actions.current.finish(false);else{studio.penDraftExit.current=null;latest.current.onCancel()}};studio.penDraftExit.current=exit;return()=>{if(studio.penDraftExit.current===exit)studio.penDraftExit.current=null}},[studio.penDraftExit]);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   if((event.target as Element)?.closest('input,textarea,select,[contenteditable="true"]'))return;
   if(event.isComposing||event.repeat)return;
   if(event.code==='Space'&&(event.target as Element)?.closest('button,summary'))return;
   if(event.key.toLowerCase()==='c'&&!event.ctrlKey&&!event.metaKey){event.preventDefault();event.stopImmediatePropagation();setCurvature(value=>!value);return;}
   if(event.code==='Space'){event.preventDefault();event.stopImmediatePropagation();space.current=true;return;}
   if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();event.stopImmediatePropagation();if(gesture.current)return;if(event.shiftKey||event.key.toLowerCase()==='y')actions.current.redoLast();else actions.current.undo();return;}
   if(event.key.toLowerCase()==='v'&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();if(!latest.current.cutting&&draft.current.length>=2)actions.current.finish(false);else cancel();return;}
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();if(gesture.current){write(clone(gesture.current.before));gesture.current=null;setDragging(false);return;}if(!latest.current.cutting&&draft.current.length>=2)actions.current.finish(false);else cancel();}
   if(event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();actions.current.finish((latest.current.cutting&&operation!=='split')||event.shiftKey);}
   if(event.key==='Backspace'||event.key==='Delete'){event.preventDefault();event.stopImmediatePropagation();if(!gesture.current)actions.current.remove();}
  };
  const up=(event:KeyboardEvent)=>{if(event.code==='Space')space.current=false;};
  const blur=()=>{space.current=false;if(gesture.current){write(clone(gesture.current.before));gesture.current=null;setDragging(false);}};
  window.addEventListener('keydown',key,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',blur);return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',blur);};
 },[]);
 const point=(event:ReactPointerEvent):Point=>{const matrix=svg.current?.getScreenCTM();return matrix?copyPenPoint(new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse())):{x:0,y:0};};
 const radius=3*width/Math.max(1,svg.current?.getBoundingClientRect().width??width);
 const [barHost,setBarHost]=useState<Element|null>(null);
 useEffect(()=>{setBarHost(svg.current?.closest('.print-design-canvas')??null);},[]);
 const coarse=typeof matchMedia!=='undefined'&&matchMedia('(pointer: coarse)').matches,hit=coarse?1.7:1,dot=coarse?1.4:1;
 const snap=(p:Point,exclude=-1,heldOff=false)=>{if(snapEdges&&!heldOff){const edge=edges.snap(p,radius*8/3);if(edge!==p){setGuides({});return edge;}}if(guideLines?.length&&!heldOff){const onGuide=snapToGuides(guideLines,p.x,p.y,radius*2.8);if(onGuide){setGuides({});return copyPenPoint({...p,...onGuide});}}if(!snapping||heldOff){setGuides({});return p;}const result=snapPenPoint(p,[...snapTargets,{x:width/2,y:height/2},...draft.current.filter((_,i)=>i!==exclude)],radius*2.8,grid?10:0);setGuides({vertical:result.vertical,horizontal:result.horizontal});return result.point;};
 const begin=(event:ReactPointerEvent,g:Omit<Gesture,'pointer'|'last'|'dragged'>)=>{event.preventDefault();event.stopPropagation();svg.current?.focus({preventScroll:true});gesture.current={...g,pointer:event.pointerId,last:g.start,dragged:false};try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* the press already ended */}};
 const start=(event:ReactPointerEvent)=>{
  if(event.button!==0)return;
  if(!draft.current.length&&onContinue){const p=point(event);for(const candidate of openPaths){for(const fromStart of [true,false]){const end=fromStart?candidate.path.nodes[0]:candidate.path.nodes.at(-1);if(end&&Math.hypot(end.x-p.x,end.y-p.y)<radius*2.5*pointerHitScale(event.pointerType)){event.preventDefault();event.stopPropagation();onContinue(candidate.id,fromStart);return;}}}}
  if((event.ctrlKey||event.metaKey)&&!cutting){event.preventDefault();event.stopPropagation();finish(false);return;}
  if(editMode)return;
  let p=point(event),before=clone(draft.current);p=event.shiftKey&&before.length?constrainPenPoint(before.at(-1)!,p):snap(p,-1,event.ctrlKey||event.metaKey);if(guideAngle&&before.length&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey)p=copyPenPoint(snapAngle(before.at(-1)!,p,guideAngle));
  if(before.length>=3&&Math.hypot(p.x-before[0].x,p.y-before[0].y)<radius*3*pointerHitScale(event.pointerType)){setSelected(0);begin(event,{index:0,kind:'close',before,base:before,start:point(event)});return;}
  if(event.altKey)corners.current.add(before.length);else corners.current.delete(before.length);const placed=[...before,copyPenPoint(p)],next=curvature?autoCurve(placed,corners.current):placed;write(next);setSelected(next.length-1);begin(event,{index:next.length-1,kind:'place',before,base:clone(next),start:p});
 };
 const processMove=(event:ReactPointerEvent)=>{
  let p=point(event);const g=gesture.current;if(!g){setCursor(event.shiftKey&&draft.current.length?constrainPenPoint(draft.current.at(-1)!,p):guideAngle&&draft.current.length&&!event.ctrlKey&&!event.metaKey?copyPenPoint(snapAngle(draft.current.at(-1)!,snap(p),guideAngle)):snap(p));return;}if(g.pointer!==event.pointerId)return;
  if(space.current){const delta={x:p.x-g.last.x,y:p.y-g.last.y};write(draft.current.map((n,i)=>i===g.index?offsetPenNode(n,delta):n));g.base=clone(draft.current);g.start={...g.start,x:g.start.x+delta.x,y:g.start.y+delta.y};g.last=p;g.dragged=true;setDragging(true);return;}
  if(!g.dragged&&Math.hypot(p.x-g.start.x,p.y-g.start.y)<radius/3*pointerSlop(event.pointerType)){g.last=p;return;}
  g.dragged=true;setDragging(true);const node=g.base[g.index];
  if(g.kind==='move'){
   p=event.shiftKey?constrainPenPoint(g.start,p):snap(p,g.index,event.ctrlKey||event.metaKey);const delta={x:p.x-g.start.x,y:p.y-g.start.y};write(g.base.map((n,i)=>i===g.index?offsetPenNode(n,delta):n));
  }else if(g.kind==='handle'){
   const next=dragPenHandle(node,p,g.handle??'out',!independent&&!event.altKey,event.shiftKey);write(g.base.map((n,i)=>i===g.index?next:n));
  }else{
   if(event.shiftKey)p=constrainPenPoint(node,p);const incoming=event.altKey||independent?draft.current[g.index].in:{x:2*node.x-p.x,y:2*node.y-p.y};
   write(g.base.map((n,i)=>i===g.index?{x:node.x,y:node.y,in:incoming?copyPenPoint(incoming):undefined,out:copyPenPoint(p)}:n));
  }
  g.last=p;setCursor(p);
 };
 const moveAction=useRef(processMove);moveAction.current=processMove;
 const moveQueue=useRef<ReturnType<typeof frameGesture<ReactPointerEvent>>|null>(null);if(!moveQueue.current)moveQueue.current=frameGesture(event=>moveAction.current(event));
 useEffect(()=>()=>moveQueue.current?.cancel(),[]);
 const move=(event:ReactPointerEvent)=>{const events=event.nativeEvent.getCoalescedEvents?.(),last=events?.at(-1);moveQueue.current?.push((last??event) as ReactPointerEvent);};
 const end=(event:ReactPointerEvent)=>{
  moveQueue.current?.flush();
  const g=gesture.current;if(!g||g.pointer!==event.pointerId)return;
  if(curvature&&g.kind==='place'&&!g.dragged)write(autoCurve(draft.current,corners.current));
  if(!g.dragged&&g.cornerClick){const node=draft.current[g.index];write(smoothShapePoints({closed:false,nodes:draft.current},[g.index],!node.in&&!node.out).nodes);}
  remember(g.before);gesture.current=null;setDragging(false);setGuides({});setCursor(null);if(g.kind==='close')finish(true);
 };
 const anchor=(event:ReactPointerEvent,index:number)=>{
  if(event.button!==0)return;if(index===0&&event.shiftKey&&!editMode&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();event.stopPropagation();continueFromFirst();return;}const before=clone(draft.current),modifying=editMode||event.ctrlKey||event.metaKey,closing=index===0&&nodes.length>=3&&!modifying&&!event.altKey;
  if(curvature&&!closing&&!event.altKey){setSelected(index);begin(event,{index,kind:'move',before,base:before,start:point(event)});return;}
  if(!modifying&&!closing&&!event.altKey&&index===before.length-1){event.preventDefault();event.stopPropagation();if(before.length>=2)finish(false);else setSelected(index);return;}
  if(!modifying&&!closing&&!event.altKey&&event.pointerType!=='mouse'){setSelected(index);begin(event,{index,kind:'move',before,base:before,start:point(event)});return;}
  if(!modifying&&!closing&&!event.altKey){event.preventDefault();event.stopPropagation();change(before.length>2?deleteShapePoints({closed:false,nodes:before},[index]).nodes:before.filter((_,i)=>i!==index));setSelected(null);return;}
  setSelected(index);begin(event,{index,kind:closing?'close':event.altKey?'handle':'move',before,base:before,start:point(event),cornerClick:event.altKey});
 };
 const reference=tracingElements.find(e=>e.type==='image'&&!e.hidden&&!e.referenceHidden),loupeSize=radius*24;
 const paint=/^#[0-9a-f]{3,8}$/i.test(color)?color:'#262626',active=nodes[selected??nodes.length-1],canClose=nodes.length>=3,closing=canClose&&cursor&&Math.hypot(cursor.x-nodes[0].x,cursor.y-nodes[0].y)<radius*3&&!editMode;
 const rawPreviewNodes=[...nodes,...(!dragging&&preview&&cursor&&!editMode?[closing?nodes[0]:cursor]:[])];
 const previewNodes=curvature?autoCurve(rawPreviewNodes,corners.current):rawPreviewNodes;
 const equalLength = previewNodes.length > nodes.length ? findEqualLengthGuide(previewNodes, radius) : null;
 const lengthTicks = equalLength ? lengthTick(equalLength.from, equalLength.to, radius * 1.6)
   + lengthTick(equalLength.start, equalLength.end, radius * 1.6) : '';
 const guideOnLeft = Boolean(equalLength && cursor && cursor.x > width * .6);
 const previewPath = nodes.length ? shapePathData({closed:gesture.current?.kind==='close',nodes:previewNodes}) : '';
 const guideStroke = radius / 3;
 return <div data-pen-path-draft data-editor-chrome data-history-revision={revision} className="absolute inset-0 z-[60] pointer-events-auto" style={{touchAction:'none',cursor:closing?'alias':editMode?'default':'crosshair'}}>
  {barHost&&createPortal(<div className="pen-touch-bar pen-canvas-bar" data-editor-chrome role="toolbar" aria-label="Pen" onPointerDown={event=>event.stopPropagation()}>
   <span>{nodes.length} {nodes.length===1?'point':'points'}</span>
   <button type="button" disabled={!nodes.length||dragging} onClick={()=>actions.current.remove()}>Undo point</button>
   <button type="button" disabled={!canClose||dragging} onClick={()=>finish(true)}>Close shape</button>
   {nodes.length>=2&&!(cutting&&operation!=='split')?<button type="button" className="is-primary" disabled={dragging} onClick={()=>finish(false)}>Done</button>:<button type="button" onClick={cancel}>Cancel</button>}
  </div>,barHost??document.body)}
  {controlsHost&&createPortal(<div className="pen-inspector-controls pen-draft-controls" data-editor-chrome>
   <div className="pen-controls-heading"><strong>{cutting?'Draw a region':'Pen tool'}</strong><span>{nodes.length} points</span></div><p className="pen-controls-hint">{operation==='split'&&!dragging?'Draw edge to edge and finish the path, or close a shape inside to separate it.':dragging?'Drag for a curve. Hold Alt to move one handle.':nodes.length===1?'Add a second point to create a path.':nodes.length===2?'Add a third point for a shape, or finish this line.':nodes.length?'Shift-click the first point to draw from that end. Click it normally to close.':curvature?'Click to follow a curve. Alt-click makes a corner.':'Click for a corner. Drag for a curve.'}</p><div className="pen-draft-actions"><button disabled={!canClose} onClick={()=>finish(true)}>{cutting?(operation==='split'?'Separate region':operation==='subtract'?'Cut region':'Unite region'):'Close shape'}</button><button disabled={nodes.length<2||(cutting&&operation!=='split')} onClick={()=>finish(false)}>Finish path <kbd>↵</kbd></button></div>
   <div className="pen-draft-actions pen-endpoint-actions"><button disabled={nodes.length<2||dragging} onClick={continueFromFirst}>Continue from first point</button>{mirrorAxis!==undefined&&!cutting&&<button disabled={nodes.length<2||dragging} onClick={finishMirrored}>Close mirrored shape</button>}</div>
   {error&&<p role="alert" className="pen-inline-error">{error}</p>}
   <label className="studio-switch">Snap to artwork edges<input type="checkbox" checked={snapEdges} onChange={event=>setSnapEdges(event.target.checked)}/></label>{snapEdges&&<p className="path-workflow-help">{edges.loading?'Finding edges…':edges.error||`${edges.count.toLocaleString()} edge samples ready. Snaps within 8 screen pixels.`}</p>}<details className="pen-precision-options" onToggle={event=>setFitEnabled(event.currentTarget.open)}><summary>Fit edges to reference</summary><p className="path-workflow-help">Place rough points around the reference, then fit each edge. The reference stays unchanged.</p><StudioNumber label="Edge to fit" value={Math.min(fitIndex+1,Math.max(1,nodes.length-1))} min={1} max={Math.max(1,nodes.length-1)} step={1} unit="" onChange={value=>setFitIndex(value-1)}/><label className="studio-switch">Take the other route<input type="checkbox" checked={otherRoute} onChange={event=>setOtherRoute(event.target.checked)}/></label><div className="pen-draft-actions"><button disabled={edges.loading||!edges.contours.length||nodes.length<2} onClick={()=>fitEdge(Math.min(fitIndex,nodes.length-2))}>{edges.loading?'Reading outline…':'Fit selected edge'}</button><button disabled={edges.loading||!edges.contours.length||nodes.length<2} onClick={()=>fitAll(false)}>Fit all placed edges</button></div>{nodes.length>=3&&<button className="studio-outline-action" disabled={edges.loading||!edges.contours.length} onClick={()=>fitAll(true)}>Fit and close outline</button>}<p className="path-workflow-help">Click an edge on the canvas while this section is open to fit it. Use the other route if the reference has two possible ways around the shape.</p>{fitError&&<p role="alert" className="pen-inline-error">{fitError}</p>}</details><label className="studio-switch">Curvature drawing<input type="checkbox" checked={curvature} onChange={event=>{setCurvature(event.target.checked);if(event.target.checked)write(autoCurve(draft.current,corners.current));}}/></label><details className="pen-precision-options"><summary>Precision & shortcuts</summary><label><input type="checkbox" checked={snapping} onChange={e=>{setSnapping(e.target.checked);setGuides({});}}/> Snap to points & alignment</label><label><input type="checkbox" checked={grid} onChange={e=>setGrid(e.target.checked)}/> Snap to 10 px grid</label><label><input type="checkbox" checked={preview} onChange={e=>setPreview(e.target.checked)}/> Preview next segment</label><label><input type="checkbox" checked={independent} onChange={e=>setIndependent(e.target.checked)}/> Independent handles</label><p>Click for corners; drag for curves. Shift constrains angles. Alt separates handles or converts points. Space repositions a point while dragging. Ctrl/Cmd temporarily moves anchors. Enter, Escape or double-click finishes a line. Click the first point to close; Shift-click it to continue drawing from that end. Close mirrored shape joins both halves with a single outer outline. Backspace removes the last point; Ctrl/Cmd+Z undoes a gesture.</p></details>
  </div>,controlsHost)}
  <svg strokeWidth={radius/3} ref={svg} tabIndex={-1} style={{outline:'none'}} viewBox={`0 0 ${Math.max(1,width)} ${Math.max(1,height)}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-label="Pen drawing canvas" onDoubleClick={event=>{event.preventDefault();event.stopPropagation();if(!cutting){const current=draft.current;if(current.length>2&&Math.hypot(current.at(-1)!.x-current.at(-2)!.x,current.at(-1)!.y-current.at(-2)!.y)<radius)write(current.slice(0,-1));finish(false)}}} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={() => {
   if (gesture.current) return;
   moveQueue.current?.cancel();
   setCursor(null);
   setGuides({});
  }} onPointerCancel={()=>{const g=gesture.current;if(g)write(clone(g.before));gesture.current=null;setDragging(false);setGuides({});}}>
   {guides.vertical!==undefined&&!dragging&&<line x1={guides.vertical} y1={0} x2={guides.vertical} y2={height} stroke="#737373" strokeOpacity=".35" strokeDasharray="3 5" />}{guides.horizontal!==undefined&&!dragging&&<line x1={0} y1={guides.horizontal} x2={width} y2={guides.horizontal} stroke="#737373" strokeOpacity=".35" strokeDasharray="3 5" />}
   {symmetry&&previewNodes.length>=2&&symmetryTransforms(symmetry,width,height).map((matrix,index)=><path key={index} d={shapePathData({closed:false,nodes:previewNodes})} transform={`matrix(${matrix.join(' ')})`} fill="none" stroke="#737373" strokeOpacity=".7" vectorEffect="non-scaling-stroke" pointerEvents="none"/>)}
   {mirrorAxis !== undefined && <g pointerEvents="none" stroke="#737373" strokeOpacity=".65" fill="none">
     <line x1={mirrorAxis} x2={mirrorAxis} y1={0} y2={height} strokeDasharray="3 5" vectorEffect="non-scaling-stroke"/>
     {previewNodes.length > 1 && <path d={shapePathData({closed:gesture.current?.kind==='close',nodes:previewNodes})}
       transform={`translate(${2 * mirrorAxis} 0) scale(-1 1)`} vectorEffect="non-scaling-stroke"/>}
   </g>}
   {previewNodes.length>=3&&<path d={shapePathData(mirrorAxis!==undefined?closeMirroredPenPath({closed:false,nodes:previewNodes},mirrorAxis):{closed:true,nodes:previewNodes})} fill={cutting?'#737373':paint} fillOpacity={emphasizeStroke ? .22 : .12} stroke="none" pointerEvents="none"/>}
   <path data-pen-preview-underlay d={previewPath} fill="none" stroke="white" strokeWidth={guideStroke * (emphasizeStroke ? 4 : 3)} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/>
   <path data-pen-preview-guide d={previewPath} fill="none" stroke={cutting?'#404040':paint} strokeWidth={guideStroke * (emphasizeStroke ? 2 : 1)} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/>
   {equalLength && <g data-pen-equal-length pointerEvents="none" aria-hidden="true" fill="none" strokeLinecap="round">
     <path d={lengthTicks} stroke="white" strokeWidth={radius} />
     <path d={lengthTicks} stroke="#404040" strokeWidth={radius / 3} />
   </g>}
   {nodes.slice(0,-1).map((node,index)=><path key={'segment-'+index} d={shapePathData({closed:false,nodes:[node,nodes[index+1]]})} fill="none" stroke="transparent" strokeWidth={12*hit*radius/3}  style={{cursor:'copy'}} aria-label={`Add pen point on segment ${index+1}`} onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();if(fitEnabled){fitEdge(index);return;}const before=clone(draft.current),nearest=nearestPenSegment({closed:false,nodes:before},point(event));const next=splitShapeSegment({closed:false,nodes:before},nearest.index,nearest.t).nodes;write(next);setSelected(nearest.index+1);begin(event,{index:nearest.index+1,kind:'move',before,base:clone(next),start:point(event)});}}/>)}
   {active&&(['in','out'] as const).map(handle=>active[handle]&&<g key={handle}><line x1={active.x} y1={active.y} x2={active[handle]!.x} y2={active[handle]!.y} stroke="#737373" /><circle aria-label={`Draft ${handle} handle`} cx={active[handle]!.x} cy={active[handle]!.y} r={radius*3.2*hit} fill="transparent" onPointerDown={event=>{const index=selected??nodes.length-1,before=clone(nodes);begin(event,{index,kind:'handle',handle,before,base:before,start:point(event)});}}/><circle data-pen-node-visual cx={active[handle]!.x} cy={active[handle]!.y} r={radius*.75*dot} fill="#404040" stroke="white" strokeWidth={.7*radius/3}  pointerEvents="none"/></g>)}
   {nodes.map((n,i)=><g key={i}><rect x={n.x-radius*3.2*hit} y={n.y-radius*3.2*hit} width={radius*6.4*hit} height={radius*6.4*hit} fill="transparent" aria-label={i===0?'Close pen path':`Pen point ${i+1}`} onContextMenu={event=>{if(i!==0)return;event.preventDefault();event.stopPropagation();continueFromFirst();}} style={{cursor:i===0&&nodes.length>=3||i===nodes.length-1?'alias':'not-allowed'}} onPointerDown={event=>anchor(event,i)}/><rect data-pen-node-visual x={n.x-radius*dot} y={n.y-radius*dot} width={radius*dot*(i===0&&closing?2.6:2)} height={radius*dot*(i===0&&closing?2.6:2)} rx={radius*.2} fill={selected===i?'#404040':'white'} stroke="#404040" strokeWidth={.9*radius/3}  pointerEvents="none"/></g>)}
   {snapEdges&&cursor&&reference&&radius<1.5&&<g pointerEvents="none"><defs><clipPath id="pen-trace-loupe"><circle cx={cursor.x+loupeSize} cy={cursor.y-loupeSize} r={loupeSize*.7}/></clipPath></defs><g clipPath="url(#pen-trace-loupe)"><rect x={cursor.x+loupeSize*.3} y={cursor.y-loupeSize*1.7} width={loupeSize*1.4} height={loupeSize*1.4} fill="white"/><g transform={`translate(${cursor.x+loupeSize} ${cursor.y-loupeSize}) scale(3) translate(${-cursor.x} ${-cursor.y})`}><g transform={`translate(${reference.x} ${reference.y}) rotate(${reference.rotation})`}><image href={reference.imageTrace?.sourceImage??reference.content} x={-reference.width/2} y={-reference.height/2} width={reference.width} height={reference.height}/></g></g></g><circle cx={cursor.x+loupeSize} cy={cursor.y-loupeSize} r={loupeSize*.7} fill="none" stroke="#737373" /><path d={`M${cursor.x+loupeSize-radius*2},${cursor.y-loupeSize}h${radius*4}M${cursor.x+loupeSize},${cursor.y-loupeSize-radius*2}v${radius*4}`} stroke="#b14343" /></g>}
   {cursor&&nodes.length>0&&!dragging&&<text x={cursor.x+(guideOnLeft?-1:1)*radius*5} textAnchor={guideOnLeft?"end":"start"} y={cursor.y-radius*4} fontSize={11*radius/3} fill="#404040" stroke="white" strokeWidth={2*radius/3} paintOrder="stroke" pointerEvents="none">{(Math.hypot(cursor.x-nodes.at(-1)!.x,cursor.y-nodes.at(-1)!.y)/studio.unitsPerCm).toFixed(2)} cm · {Math.round(Math.atan2(cursor.y-nodes.at(-1)!.y,cursor.x-nodes.at(-1)!.x)*180/Math.PI)}°{equalLength && (equalLength.difference <= radius / 6 ? " · Same length" : " · Nearly equal")}</text>}
  </svg>
 </div>;
}
