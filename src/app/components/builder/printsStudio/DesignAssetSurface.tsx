import {captureStyles,shownInCapture} from '../../../lib/captureStyles';
import {InkWearPreview,InkWearOverlay} from './InkWearBrush';
import type{InkWearStroke}from '../../../lib/inkWearBrush';
import {finishFabricRelief} from '../../../lib/artworkFinishes';
import {vectorEffectFilter} from '../../../lib/vectorEffects';
import {surfaceArtworkClip} from '../../../lib/surfaceClipping';
import {ArtworkSurfaceContext} from './ArtworkSurfaceContext';
import {mapShapePath} from '../../../lib/artworkPathOperations';
import {shapePathData} from '../../../lib/shapeGeometry';
import {ArtworkFinishPreview} from './ArtworkFinishPreview';
import {finishMaterial} from '../../../lib/finishMaterial';
import {artworkPixelRatio} from '../../../lib/artworkResolution';
import {waitForDrawingReplay} from './DrawingArtwork';
import {useContext,useMemo} from 'react';
import {GarmentPatternReliefContext,GarmentPrintTextureContext} from './GarmentPrintTexture';
import {ArtworkResolutionContext} from './ArtworkResolutionContext';
import {ArtworkInteractionContext} from './ArtworkInteractionContext';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties, type PointerEvent } from 'react';
import { toCanvas } from 'html-to-image';
import { waitForImageFilters } from '../../../lib/imageFilterRendering';
import { artworkEffectPadding } from '../../../lib/textEffectRendering';
import { alphaBounds, boundsQuad, quadMap, validQuad, UNIT_QUAD, type Bounds, type Quad } from '../../../lib/designGeometry';
import type { DesignElement } from '../PrintStudioEditor';
import { drawingMaskCss, costlyLiveMasks, type GarmentDrawingMask } from './useGarmentDrawingMask';
import { garmentMaskStyle, useSteady } from './steadyMask';
import { OpeningClip, OpeningContext, useClipId, useOpeningLive, type GarmentFace } from './openingWindow';
import { textAppearanceBleed } from '../../../lib/textAppearance';
import { fadeStyle } from '../artwork-engine/geometry/fade';
import { sourceSignature, WarpedArtwork } from './WarpedArtwork';
import { warpAspect, warpGrid, warpRoom } from '../../../lib/warpGeometry';
import type { WarpSettings } from '../../../lib/warpGeometry';
import { projectedBox, projectRaster, quadStretch, type Box } from '../../../lib/perspectiveRaster';
import './perspective-artwork.css';
import { buildArtworkClipPath } from '../../../lib/artworkCrop';
import { registerArtworkHitTest } from '../../../lib/artworkHitTesting';

/** Short stand-in for a long drawing key, so it can sit on the page for exports to wait on. */
const shortKey=(text:string)=>{let hash=5381;for(let i=0;i<text.length;i++)hash=(hash*33^text.charCodeAt(i))|0;return `${hash>>>0}-${text.length}`;};
/** Longest side of the reading that finds a layer's edges. */
const BOUNDS_PIXELS=720;
function shrink(canvas:HTMLCanvasElement){const scale=BOUNDS_PIXELS/Math.max(canvas.width,canvas.height),small=document.createElement('canvas');small.width=Math.max(1,Math.round(canvas.width*scale));small.height=Math.max(1,Math.round(canvas.height*scale));small.getContext('2d')?.drawImage(canvas,0,0,small.width,small.height);return small;}
/** The picture as text, compressed away from the page so large prints don't freeze it. */
const pictureUrl=(canvas:HTMLCanvasElement)=>new Promise<string>((resolve,reject)=>canvas.toBlob(blob=>{if(!blob){reject(new Error('The artwork picture could not be made.'));return;}const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);},'image/png'));
const FULL_VECTOR_BOUNDS:Bounds={x:0,y:0,width:1,height:1};

export function DesignAssetSurface({ generatedLayer=false,nested=false,clipStyle,element, selected, interacting = false, editingPath = false, distort = false, scale, onChange, children, overlay, garmentMask, position, warpEditing = false, onWarpChange, cropping = false, cropOverlay, openingFace }: {
  /** Which side of the garment the print is on, so an open zip shows or cuts it. */
  openingFace?: GarmentFace;
  clipStyle?:CSSProperties;
  element: DesignElement; selected: boolean; distort?: boolean; scale: number; onChange: (patch: Partial<DesignElement>) => void; children: ReactNode; overlay: ReactNode;
  interacting?: boolean;
  editingPath?: boolean;
  /** One of many generated layers (outcome copies, blend bands): its parent already holds the print mask. */
  generatedLayer?: boolean;
  /** Inside a group or a thumbnail: never picked, framed or textured on its own, so its edges are not measured. */
  nested?: boolean;
  garmentMask?: GarmentDrawingMask | null;
  position?: { x: number; y: number };
  warpEditing?: boolean;
  onWarpChange?: (warp: WarpSettings) => void;
  cropping?: boolean;
  cropOverlay?: ReactNode;
}) {
  const [wearDraft,setWearDraft]=useState<InkWearStroke|null>(null);
  const artworkSurface=useContext(ArtworkSurfaceContext);
  const sourceCut=Boolean(element.locked&&element.svgPrecision&&!element.svgPrecision.owner);
  const surfaceMask=useMemo(()=>sourceCut?undefined:surfaceArtworkClip(artworkSurface?.surface,element,position),[sourceCut,artworkSurface?.surface,element.rotation,element.x,element.y,element.width,element.height,position?.x,position?.y]);
  const printTexture=useContext(GarmentPrintTextureContext);
  const patternTexture=useContext(GarmentPatternReliefContext);
  const pattern=element.type==='pattern'||Boolean(element.customAreaPattern);
  // Inside the garment a pattern lies under the drawing's own lines, so it carries the fabric only, not a second copy of them.
  const texture=artworkSurface?undefined:pattern&&openingFace!=='inside'?patternTexture:printTexture;
  const textured=Boolean(texture)&&element.type!=='distress'&&element.type!=='drawing';
  const [printMask,setPrintMask]=useState<{url:string;width:number;height:number;padding:number;key:string}|null>(null);
  const opening = useContext(OpeningContext), openingId = useClipId(), openingCut = useOpeningLive(openingFace) && !interacting;
  const surface = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const captureVersion = useRef(0), captured = useRef('');
  const [warpRevision, setWarpRevision] = useState(0);
  const [height, setHeight] = useState(element.height);
  const [measuredBounds, setBounds] = useState<Bounds>({ x: 0, y: 0, width: 1, height: 1 });
  const unpainted=element.type==='shape'&&!element.shapeFilled&&!(element.borderWidth??0);
  const bounds=unpainted?FULL_VECTOR_BOUNDS:measuredBounds;
  const [live, setLive] = useState<Quad | null>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  const width = Math.max(1, element.width);
  const actualHeight = Math.max(1, height);
  // Both hold the artwork's own pictures as text, so they are built only when the artwork itself changes.
  const renderSignature = useMemo(()=>sourceSignature(element)+'|'+JSON.stringify(element.eraseContours??[]),[element]);
  const printMaskKey=useMemo(()=>JSON.stringify([renderSignature,width,actualHeight,element.warp,cropping,element.cropShape]),[renderSignature,width,actualHeight,element.warp,cropping,element.cropShape]);
  const map = quadMap(live ?? element.perspective);
  const corners = boundsQuad(bounds).map(map.project);
  const selectionLeft = Math.min(...corners.map(point => point.x)) * width;
  const selectionTop = Math.min(...corners.map(point => point.y)) * actualHeight;
  const selectionWidth = Math.max(...corners.map(point => point.x)) * width - selectionLeft;
  const selectionHeight = Math.max(...corners.map(point => point.y)) * actualHeight - selectionTop;

  useLayoutEffect(() => {
    const node = content.current;
    if (!node) return;
    const measure = () => setHeight(parseFloat(getComputedStyle(node).height) || element.height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [element.height]);

  useLayoutEffect(() => {
    captureVersion.current++;
  }, [renderSignature, element.content, element.customAreaImage, element.customAreaPoints, element.shapeGeometry, element.warp, width, actualHeight, warpRevision, cropping]);

  useLayoutEffect(() => {
    const root = surface.current?.parentElement;
    if (!root?.matches('[data-print-id]')) return;
    const vectorContext=element.type==='shape'?document.createElement('canvas').getContext('2d'):null;
    const hitPaths=element.type==='shape'?Array.from(content.current?.querySelectorAll<SVGPathElement>('[data-editable-ink]')??[]).map(node=>({node,path:new Path2D(node.getAttribute('d')??'')})):[];
    return registerArtworkHitTest(root, client => {
      if ((element.type === 'drawing' || element.patternTarget) && garmentMask === null) return false;
      // Imported font metrics can extend past their original frame after fonts load.
      if (artworkSurface && element.type === 'text') {
        for (const glyph of content.current?.querySelectorAll('svg text') ?? []) {
          const box = glyph.getBoundingClientRect();
          if (client.x >= box.left - 3 && client.x <= box.right + 3 && client.y >= box.top - 3 && client.y <= box.bottom + 3) return true;
        }
      }
      const rect = root.getBoundingClientRect();
      const angle = element.rotation * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      // Preserve fractional millimetre frames when testing enlarged physical surfaces.
      const css = getComputedStyle(root);
      const w = parseFloat(css.width) || root.offsetWidth, h = parseFloat(css.height) || root.offsetHeight;
      const pixelScale = rect.width / (Math.abs(cos) * w + Math.abs(sin) * h);
      if (!pixelScale || !w || !h) return false;
      const dx = (client.x - (rect.left + rect.width / 2)) / pixelScale;
      const dy = (client.y - (rect.top + rect.height / 2)) / pixelScale;
      const local = quadMap(live ?? element.perspective).inverse({ x: (dx * cos + dy * sin) / w + 0.5, y: (-dx * sin + dy * cos) / h + 0.5 });
      if (garmentMask) {
        const zone = root.closest<HTMLElement>('[data-print-design-zone]');
        if (zone) {
          const zr = zone.getBoundingClientRect();
          const x = Math.floor(((client.x - zr.left) / zr.width * zone.clientWidth - (garmentMask.offsetX ?? 0)) / garmentMask.width * garmentMask.canvas.width);
          const y = Math.floor(((client.y - zr.top) / zr.height * zone.clientHeight - (garmentMask.offsetY ?? 0)) / garmentMask.height * garmentMask.canvas.height);
          if (x < 0 || y < 0 || x >= garmentMask.canvas.width || y >= garmentMask.canvas.height ||
            !garmentMask.canvas.getContext('2d')?.getImageData(x, y, 1, 1).data[3]) return false;
          if (openingFace && opening && !opening.shows(openingFace, (client.x - zr.left) / zr.width * zone.clientWidth, (client.y - zr.top) / zr.height * zone.clientHeight)) return false;
        }
      }
      if(element.type==='shape'&&element.shapeFilled&&!element.warp&&!element.perspective&&vectorContext&&hitPaths.length){
        return hitPaths.some(({node,path})=>{const matrix=node.getScreenCTM();if(!matrix)return false;vectorContext.setTransform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);return vectorContext.isPointInPath(path,client.x,client.y,element.shapeFillRule??'evenodd');});
      }
      if(unpainted&&!selected){
        if(local.x<-.1||local.x>1.1||local.y<-.1||local.y>1.1||!vectorContext)return false;
        return hitPaths.some(({node,path})=>{const matrix=node.getScreenCTM();if(!matrix)return false;vectorContext.setTransform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);vectorContext.lineWidth=12/Math.max(.01,Math.sqrt(Math.abs(matrix.a*matrix.d-matrix.b*matrix.c)));return vectorContext.isPointInStroke(path,client.x,client.y);});
      }
      // The whole visible selection rectangle is draggable, including gaps
      // between letters and transparent space inside an illustration.
      return local.x >= bounds.x && local.x <= bounds.x + bounds.width
        && local.y >= bounds.y && local.y <= bounds.y + bounds.height;
    });
  }, [artworkSurface,element.rotation, element.perspective, element.type, element.patternTarget, garmentMask, live, bounds,unpainted,selected,element.shapePath,element.shapeFilled,renderSignature,opening,openingFace]);

  useEffect(() => {
    const node = content.current;
    if (!node || nested || interacting || editingPath) return;
    // A blend has hundreds of lines: rasterising them to a hit mask stalls the page, so its frame is the hit area.
    if (element.artworkBlend || generatedLayer) { setPrintMask(null); setBounds({ x: 0, y: 0, width: 1, height: 1 }); return; }
    let cancelled = false;
    const version = captureVersion.current, look = `${version}@${scale}@${textured}`;
    // Only moved: the last capture still matches, so the artwork is not redrawn after every move.
    if (captured.current === look) return;
    const current = () => !cancelled && version === captureVersion.current;
    let timer: ReturnType<typeof setTimeout>, tries = 0;
    const measure = async () => {
      try {
        const htmlLettering=Boolean(node.querySelector('[data-text-body]'));
        if(htmlLettering)await document.fonts.ready;
        await waitForImageFilters(node);
        await waitForDrawingReplay(node);
        if (!current()) return;
        if (artworkSurface && element.type === 'text' && element.svgPrecision && !element.warp && !element.perspective) {
          const svg = node.querySelector<SVGSVGElement>('[data-surface-precision] svg');
          const textNodes = svg?.querySelectorAll<SVGGraphicsElement>('text');
          const viewport = svg?.getScreenCTM();
          if (viewport && textNodes?.length) {
            const points = Array.from(textNodes).flatMap(text => {
              const matrix = text.getScreenCTM();
              if (!matrix) return [];
              const box = text.getBBox();
              const local = viewport.inverse().multiply(matrix);
              return [[box.x, box.y], [box.x + box.width, box.y],
                [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
                .map(([x, y]) => new DOMPoint(x, y).matrixTransform(local));
            });
            if (points.length && current()) {
              const left = Math.min(...points.map(point => point.x));
              const top = Math.min(...points.map(point => point.y));
              setBounds({
                x: left / width, y: top / actualHeight,
                width: (Math.max(...points.map(point => point.x)) - left) / width,
                height: (Math.max(...points.map(point => point.y)) - top) / actualHeight,
              });
              return;
            }
          }
        }
        // Bent artwork reaches past its box; without that room the selection cut off the top of an arc.
        const padding = artworkEffectPadding(element) + reach;
        const captureWidth = width + padding * 2;
        const captureHeight = actualHeight + padding * 2;
        // Only the fabric texture needs the full picture; finding the edges needs a small one.
        const pixelRatio = artworkPixelRatio(captureWidth,captureHeight,scale,window.devicePixelRatio||1), enough = BOUNDS_PIXELS / Math.max(captureWidth, captureHeight);
        const canvas = await toCanvas(node, { includeStyleProperties:captureStyles(), skipFonts:!htmlLettering,preferredFontFormat:'woff2', pixelRatio: textured ? pixelRatio : Math.min(pixelRatio, enough), width: captureWidth, height: captureHeight, style: { width: `${width}px`, height: `${actualHeight}px`, transform: `translate(${padding}px, ${padding}px)`, opacity: '1' }, filter: shownInCapture });
        const small = canvas.width > BOUNDS_PIXELS || canvas.height > BOUNDS_PIXELS ? shrink(canvas) : canvas;
        const image = small.getContext('2d')?.getImageData(0, 0, small.width, small.height);
        const measured = image && alphaBounds(image), url = textured && image ? await pictureUrl(canvas) : null;
        if (current()) {
          setPrintMask(url?{url,width:captureWidth,height:captureHeight,padding,key:printMaskKey}:null);
          setBounds(measured ? { x: (measured.x * captureWidth - padding) / width, y: (measured.y * captureHeight - padding) / actualHeight, width: measured.width * captureWidth / width, height: measured.height * captureHeight / actualHeight } : { x: 0, y: 0, width: 1, height: 1 });
          captured.current = look;
        }
      } catch (error) {
        console.warn('Could not prepare artwork pixel hit area.',error);
        if (!current()) return;
        setBounds({ x: 0, y: 0, width: 1, height: 1 });
        // Heavy effects can still be drawing: measure again once they are done.
        if (++tries < 8) timer = setTimeout(() => void measure(), 1000);
      }
    // Refresh the print mask once a slider settles, so dragging stays fluid.
    };
    timer = setTimeout(() => void measure(), 240);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [renderSignature, element.content, element.customAreaImage, element.customAreaPoints, element.shapeGeometry, element.warp, width, actualHeight, warpRevision, cropping, interacting,editingPath,scale,textured,nested]);

  useEffect(() => {
    const node = content.current;
    if (!node) return;
    const onWarpBounds = (event: Event) => {
      const bounds = (event as CustomEvent<Bounds>).detail;
      if (!(event.target instanceof Element) || event.target.closest('[data-asset-content]') !== node) return;
      if (bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) {
        setBounds(bounds);
        setWarpRevision(revision => revision + 1);
      }
    };
    node.addEventListener('warp-bounds', onWarpBounds);
    return () => node.removeEventListener('warp-bounds', onWarpBounds);
  }, []);

  useEffect(() => { if (!selected || !distort) cancelDrag.current?.(); }, [selected, distort]);
  useEffect(() => () => cancelDrag.current?.(), []);

  const startCorner = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    event.stopPropagation(); event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const angle = element.rotation * Math.PI / 180;
    let next = element.perspective ?? UNIT_QUAD;
    const move = (pointer: globalThis.PointerEvent) => {
      const deltaX = (pointer.clientX - startX) / scale;
      const deltaY = (pointer.clientY - startY) / scale;
      const target = corners.map((point, corner) => corner === index ? {
        x: point.x + (deltaX * Math.cos(angle) + deltaY * Math.sin(angle)) / width,
        y: point.y + (-deltaX * Math.sin(angle) + deltaY * Math.cos(angle)) / actualHeight,
      } : point);
      if (!validQuad(target)) return;
      const projection = quadMap(target);
      const full = UNIT_QUAD.map(point => projection.project({ x: (point.x - bounds.x) / bounds.width, y: (point.y - bounds.y) / bounds.height }));
      if (!validQuad(full)) return;
      next = full;
      setLive(full);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', commit);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      setLive(null); cancelDrag.current = null;
    };
    const commit = () => { cleanup(); onChange({ perspective: next, turn3d: undefined }); };
    const cancel = () => cleanup();
    const key = (keyboard: KeyboardEvent) => { if (keyboard.key === 'Escape') { keyboard.preventDefault(); keyboard.stopImmediatePropagation(); cancel(); } };
    cancelDrag.current = cancel;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', commit, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
    window.addEventListener('keydown', key, true);
  };

  const eraseMask=element.eraseContours?.length?'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" preserveAspectRatio="none"><defs><mask id="cut" maskContentUnits="objectBoundingBox" style="mask-type:luminance"><rect width="1" height="1" fill="white"/>'+element.eraseContours.map(ps=>'<path fill="black" d="M'+ps.map(p=>p.x+','+p.y).join('L')+'Z"/>').join('')+'</mask></defs><rect width="1" height="1" fill="white" mask="url(#cut)"/></svg>')+'")':undefined;
  // Outlines and shadows may sit outside the text frame; the garment mask must reach them.
  // Glows, shadows and stickers reach past the object, so the garment mask must cover them too.
  // A freeform warp can pull the artwork up to half its size outside its box; the garment mask must reach that far too.
  const reach=element.warp?warpRoom(warpGrid(element.warp,warpAspect(width,actualHeight)),width,actualHeight):0;
  const warpBleed=warpEditing||reach>0?(warpEditing?.5*Math.max(width,actualHeight):reach)+artworkEffectPadding(element):0;
  const projected=(live??element.perspective)?.some((point,index)=>Math.abs(point.x-UNIT_QUAD[index].x)>1e-8||Math.abs(point.y-UNIT_QUAD[index].y)>1e-8);
  // Distort moves the corners, possibly outside the box: reach as far as the furthest corner (or any distance while distorting).
  const quad=live??element.perspective;
  const distortReach=distort?1:projected&&quad?quad.reduce((most,point)=>Math.max(most,-point.x,-point.y,point.x-1,point.y-1),0):0;
  const distortBleed=distortReach>0?Math.min(1,distortReach)*Math.max(width,actualHeight):0;
  const appearanceBleed=Math.max(textAppearanceBleed(element),element.textEffects?.length||element.shapeEffects?.length||element.vectorEffects||element.shadowBlur||finishMaterial(element)||element.type==='image'&&element.imageFilter?artworkEffectPadding(element):0,warpBleed,distortBleed);
  // One transform at a time while editing: the warp mesh is edited flat, then the distort comes back on Done.
  const projectionTransform=projected&&!(warpEditing&&element.warp?.mode==='freeform')?map.css(width,actualHeight):undefined;

  // A browser distorts a small copy of the artwork, which goes blurry where it is enlarged. So the finished perspective is
  // drawn here pixel by pixel from artwork captured large enough for its biggest end. The live transform shows until it is ready.
  // Whole steps, so dragging a corner a little doesn't redraw everything inside.
  const stretch=projected&&quad?Math.min(6,Math.ceil(quadStretch(quad,width,actualHeight)*2-.01)/2):1;
  // Text effects cost time per pixel, so extra detail for the big end stops at about six million pixels.
  const artDetail=stretch>1?Math.min(stretch,Math.max(1,Math.sqrt(6_000_000/Math.max(1,(width+80+reach*2)*(actualHeight+80+reach*2)))/(scale*(typeof window==='undefined'?1:window.devicePixelRatio||1)*1.25))):1;
  const fade=fadeStyle(element);
  const perspectiveWanted=Boolean(projected&&element.perspective&&!live&&!wearDraft&&!editingPath&&!warpEditing&&!cropping&&!generatedLayer);
  const perspectiveArt=perspectiveWanted?shortKey(JSON.stringify([printMaskKey,element.content.length,element.perspective,element.artworkFade,element.vectorEffects,warpRevision])):'';
  const perspectiveKey=perspectiveWanted?`${perspectiveArt}@${scale.toFixed(3)}`:'';
  const [drawn,setDrawn]=useState<{key:string;art:string;box:Box;canvas:HTMLCanvasElement|null}|null>(null);
  const perspectiveHost=useRef<HTMLDivElement>(null);
  const showDrawn=Boolean(perspectiveWanted&&drawn?.canvas&&drawn.art===perspectiveArt);
  useEffect(()=>{
    const node=content.current,shape=element.perspective;
    if(!perspectiveWanted||interacting||!node||!shape||drawn?.key===perspectiveKey)return;
    let cancelled=false;
    const timer=setTimeout(async()=>{
      try{
        const lettering=Boolean(node.querySelector('[data-text-body]'));
        if(lettering)await document.fonts.ready;
        await waitForImageFilters(node,90000);
        await waitForDrawingReplay(node);
        if(cancelled)return;
        const padding=artworkEffectPadding(element)+textAppearanceBleed(element)+reach,flatWidth=width+padding*2,flatHeight=actualHeight+padding*2,box=projectedBox(shape,width,actualHeight,padding);
        const density=window.devicePixelRatio||1,out=artworkPixelRatio(box.width,box.height,scale,density),flat=Math.min(out*stretch,8192/Math.max(flatWidth,flatHeight),Math.sqrt(16_000_000/flatWidth/flatHeight));
        const masks=[eraseMask,fade?.maskImage as string|undefined].filter(Boolean).join(',');
        const canvas=await toCanvas(node,{includeStyleProperties:captureStyles(),skipFonts:!lettering,preferredFontFormat:'woff2',pixelRatio:flat,width:flatWidth,height:flatHeight,
          style:{width:`${width}px`,height:`${actualHeight}px`,transform:`translate(${padding}px, ${padding}px)`,opacity:'1',...(masks?{maskImage:masks,maskSize:'100% 100%',maskRepeat:'no-repeat',maskComposite:'intersect'}:{})},
          filter:shownInCapture});
        const image=canvas.getContext('2d',{willReadFrequently:true})?.getImageData(0,0,canvas.width,canvas.height);
        if(cancelled||!image)return;
        const result=await projectRaster(image,shape,{width,height:actualHeight,padding},box,out,()=>cancelled);
        if(cancelled||!result)return;
        const picture=document.createElement('canvas');picture.width=result.width;picture.height=result.height;
        picture.getContext('2d')!.putImageData(new ImageData(result.data as Uint8ClampedArray<ArrayBuffer>,result.width,result.height),0,0);
        setDrawn({key:perspectiveKey,art:perspectiveArt,box,canvas:picture});
      }catch(error){
        // The live transform stays in place, so the artwork is never missing.
        console.warn('Could not draw the perspective at full quality.',error);
        if(!cancelled)setDrawn({key:perspectiveKey,art:perspectiveArt,box:{x:0,y:0,width,height:actualHeight},canvas:null});
      }
    // Once drawn, changes wait for a pause: dragging a slider or a colour would redraw everything on each step.
    },drawn?320:60);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[perspectiveKey,interacting]);
  useLayoutEffect(()=>{
    const host=perspectiveHost.current;if(!host)return;
    if(showDrawn&&drawn?.canvas){Object.assign(drawn.canvas.style,{display:'block',width:'100%',height:'100%'});host.replaceChildren(drawn.canvas);}else host.replaceChildren();
  },[showDrawn,drawn]);

  // Artwork stays on screen: a new cut or fabric texture replaces the old one only once it has loaded.
  const cut=useSteady(garmentMask&&!artworkSurface&&!(interacting&&costlyLiveMasks)?garmentMaskStyle(garmentMask,width,actualHeight,position?.x??element.x,position?.y??element.y,element.rotation,appearanceBleed):undefined,style=>style.maskImage as string);
  const reliefShown=!interacting&&!editingPath&&texture&&printMask&&printMask.key===printMaskKey&&element.type!=='distress'&&element.type!=='drawing';
  const reliefX=position?.x??element.x,reliefY=position?.y??element.y;
  // The relief picture is large text to build, so it is only written again when the art or the fabric changes.
  const reliefImage=useMemo(()=>reliefShown&&texture?{image:drawingMaskCss(texture,width,actualHeight,reliefX,reliefY,element.rotation,true)}:undefined,[reliefShown,texture,width,actualHeight,reliefX,reliefY,element.rotation]);
  const relief=useSteady(reliefImage,value=>value.image);

  return <ArtworkInteractionContext.Provider value={interacting}><ArtworkResolutionContext.Provider value={scale*artDetail}>
    <div ref={surface} data-pattern-clip={element.patternTarget} data-drawing-clip={element.type === 'drawing' && garmentMask !== undefined ? '' : undefined} className="relative w-full" style={{ height: element.type === 'text' ? undefined : '100%', ...(!artworkSurface && (element.type === 'drawing' || element.patternTarget || garmentMask) && garmentMask !== undefined ? {
      visibility: garmentMask ? undefined : 'hidden',
      // iPad: no mask rebuild on every drag frame; the print clips to the garment again when it is let go.
      ...cut,
      ...(openingCut && openingFace ? { clipPath: `url(#${openingId})` } : {}),
      // Room for effects and warps outside the artwork's box: the masked box itself grows by the bleed on every side
      // (padding keeps the artwork where it was), so the mask covers it without mask-clip: no-clip, which Safari ignores.
      ...(appearanceBleed ? { margin: -appearanceBleed, padding: appearanceBleed, boxSizing: 'border-box' as const, width: `calc(100% + ${appearanceBleed * 2}px)`, height: element.type === 'text' ? undefined : `calc(100% + ${appearanceBleed * 2}px)` } : {}),
    } : {}) }}>
    {openingCut&&openingFace&&<OpeningClip id={openingId} face={openingFace} width={width} height={actualHeight} x={position?.x??element.x} y={position?.y??element.y} rotation={element.rotation} bleed={appearanceBleed}/>}
    <div className="relative w-full" style={{height:element.type==='text'?undefined:'100%'}}>
    {/* Under the live artwork, which goes clear, so the fabric texture above still falls on the print. */}
    {perspectiveWanted&&<div ref={perspectiveHost} data-perspective-artwork className="pointer-events-none absolute" style={drawn?{left:drawn.box.x,top:drawn.box.y,width:drawn.box.width,height:drawn.box.height}:undefined}/>}
    <div data-asset-projection className="relative w-full" style={{ height: element.type === 'text' ? undefined : '100%', transformOrigin: '0 0', transform: projectionTransform, ...fade }}>
      <div ref={content} data-asset-content className="relative w-full" style={{ height: element.type === 'text' ? undefined : '100%', opacity:showDrawn?0:undefined,clipPath: buildArtworkClipPath(element, { ignoreCrop: cropping }),maskImage:eraseMask,maskSize:'100% 100%',maskRepeat:'no-repeat' }}>
        <div style={surfaceMask} className="h-full w-full"><ArtworkSurfaceContext.Provider value={null}><div data-artwork-clipped={clipStyle?true:undefined} style={{...clipStyle,filter:vectorEffectFilter(element.vectorEffects)}} className="h-full w-full"><ArtworkFinishPreview element={element}><InkWearPreview element={wearDraft?{...element,inkWear:[...(element.inkWear??[]),wearDraft]}:element}>{element.warp ? <WarpedArtwork element={element} warp={element.warp} editing={warpEditing} onCommit={onWarpChange ?? (() => {})}>{children}</WarpedArtwork> : children}</InkWearPreview></ArtworkFinishPreview></div></ArtworkSurfaceContext.Provider></div>
      </div>
      <InkWearOverlay element={element} onDraft={setWearDraft} onCommit={inkWear=>onChange({inkWear})}/>
      {reliefShown&&relief&&<div data-print-fabric-relief data-pattern-fabric-relief={pattern?'':undefined} data-editor-chrome className="pointer-events-none absolute inset-0" style={{opacity:finishFabricRelief(element),mixBlendMode:'multiply',backgroundImage:relief.image,backgroundSize:'100% 100%',maskImage:`url("${printMask.url}")`,maskSize:`${printMask.width}px ${printMask.height}px`,maskPosition:`${-printMask.padding}px ${-printMask.padding}px`,maskRepeat:'no-repeat'}}/>}
    </div>
    {perspectiveWanted&&<canvas hidden width={1} height={1} data-warp-expected={perspectiveKey} data-warp-ready={drawn?.key}/>}
    </div>
    </div>
    {cropping ? <div data-editor-chrome className="pointer-events-auto absolute inset-0" style={{ height: actualHeight, transformOrigin: '0 0', transform: projectionTransform }}>{cropOverlay}</div> : null}
    <div data-visible-bounds className="pointer-events-none absolute" style={{ left: selectionLeft, top: selectionTop, width: selectionWidth, height: selectionHeight }}>
      {selected && !distort && !(warpEditing && element.warp?.mode === 'freeform') ? overlay : null}
    </div>
    {selected && distort && !warpEditing && <div data-handles data-editor-chrome className="pointer-events-none absolute inset-0 z-50">
      <>
        <svg aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
          <polygon data-distort-outline points={corners.map(point => `${point.x * width},${point.y * actualHeight}`).join(' ')}
            fill="none" stroke="#737373" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        {corners.map((point, index) => <button key={index} type="button" aria-label={`Distort corner ${index + 1}`} onPointerDown={event => startCorner(event, index)} className="artwork-perspective-handle" style={{ left: point.x * width, top: point.y * actualHeight, transform:`translate(-50%,-50%) scale(${1/scale})` }} />)}
      </>
    </div>}
  </ArtworkResolutionContext.Provider></ArtworkInteractionContext.Provider>;
}
