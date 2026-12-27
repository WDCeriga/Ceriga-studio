import {artworkPixelRatio} from '../../../lib/artworkResolution';
import {maskOutlineUrl} from '../../../lib/maskOutline';
import {isWearCutoutMutation} from './GarmentWearAppearance';
import { useEffect, useState,useRef } from 'react';
import { OPENING_PARTS, PANEL_DRAWING, isOpeningSliding,openingAtRest } from './openingWindow';

export interface GarmentDrawingMask {
  canvas: HTMLCanvasElement;
  url: string;
  vectorUrl?:string;
  width: number;
  height: number;
  axis: number;
  offsetX?:number;offsetY?:number;
}

/** Paint changes do not change the brush clipping silhouette. Keep rasterisation tied to geometry. */
export function garmentMaskGeometryKey(preview: HTMLElement, zone: HTMLElement): string {
  const bounds = zone.getBoundingClientRect();
  const geometry = ['d','points','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','viewBox','preserveAspectRatio','transform','fill-rule','clip-rule','clip-path','mask','maskUnits','maskContentUnits','clipPathUnits','href','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin','opacity','fill-opacity','stroke-opacity','display','visibility'];
  const keys = [zone.clientWidth, zone.clientHeight, bounds.width, bounds.height].map(String);
  // Element ids differ every time the garment mounts (React ids); number them in order so the same garment gives
  // the same key and its mask can be reused.
  const ids = new Map<string, number>();
  const ordinal = (id: string) => { if (!ids.has(id)) ids.set(id, ids.size); return ids.get(id)!; };
  const plain = (value: string) => value.includes('#') ? value.replace(/#([^\s)"']+)/g, (_, id: string) => '#' + ordinal(id)) : value;
  for (const svg of maskSourceSvgs(preview)) {
    const matrix = svg.getScreenCTM();
    if (!matrix) continue;
    const closed = closedFabric(svg);
    if (closed) { keys.push([matrix.a,matrix.b,matrix.c,matrix.d,matrix.e-bounds.left,matrix.f-bounds.top].join(','), closed); continue; }
    keys.push([matrix.a,matrix.b,matrix.c,matrix.d,matrix.e-bounds.left,matrix.f-bounds.top].join(','));
    for (const node of [svg, ...svg.querySelectorAll<SVGElement>('*')]) {
      if (node.closest('pattern,filter,image,foreignObject,title,desc,metadata,mask[id*="zip-lines"]')) continue;
      if (!['svg','g','path','rect','circle','ellipse','polygon','polyline','line','use','mask','clipPath'].includes(node.localName)) continue;
      keys.push(node.localName, ...geometry.map(name => plain(node.getAttribute(name) ?? '')));
      if (node.matches('mask,clipPath')) keys.push('#' + ordinal(node.id));
      // A mask's black/white values matter; ordinary opaque fabric colours do not.
      const fill=node.style.fill||node.getAttribute('fill')||'', stroke=node.style.stroke||node.getAttribute('stroke')||'';
      keys.push(node.closest('mask')?fill:fill==='none'?'none':'paint',stroke==='none'?'none':'paint',node.style.opacity,node.style.fillOpacity,node.style.strokeOpacity,node.style.strokeWidth,node.style.display,node.style.visibility,node.style.transform);
    }
  }
  return keys.join('|');
}
/** An uploaded garment's fabric as it is with its zips shut. The live zip cuts prints itself, so one outline serves every position. */
export function closedFabric(node: Element): string | undefined {
  return (node.closest('[data-closed-fabric]') as (Element & { closedFabric?: string }) | null)?.closedFabric;
}
export function closedFabricNodes(svg: string): Node[] {
  return [...new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.childNodes].map(node => document.importNode(node, true));
}
/** The part's own drawing. A zip cutting the part puts its clip, an empty svg, in front of it. */
export const partDrawing = (layer: Element) => layer.querySelector<SVGSVGElement>('svg:not([data-opening-live-part])');
function maskSourceSvgs(preview: HTMLElement) {
  return [...preview.querySelectorAll<SVGSVGElement>('svg')].filter(svg => {
    const layer = svg.closest('[data-closed-fabric]');
    return (!layer || partDrawing(layer) === svg) && !svg.closest(OPENING_PARTS+','+PANEL_DRAWING);
  }).filter(svg =>
    !svg.closest('[data-artwork-camera-layer],[data-wear-backing],[data-garment-label-overlay],[data-editor-chrome],[data-print-id]') &&
    !svg.parentElement?.closest('svg') && getComputedStyle(svg).visibility !== 'hidden');
}

// The last few garment masks, by exact geometry, so returning to Artwork (or remounting the canvas) reuses one
// instead of rasterising, reading back and re-encoding the whole garment again. That took about a second on iPad.
const builtMasks=new Map<string,GarmentDrawingMask>();
// The mask last used for this garment. A page change shows it at once and only then checks whether anything moved.
const lastMasks=new Map<string,GarmentDrawingMask>();
export function useGarmentDrawingMask(zone: HTMLDivElement | null, side: 'front' | 'back', artboard = false,_qualityScale=1,overscan=0,garment?:string) {
  const known=garment&&!artboard?[garment,side,overscan].join('|'):'';
  const [mask, showMask] = useState<GarmentDrawingMask | null>(()=>lastMasks.get(known)??null);
  const knownRef=useRef(known);knownRef.current=known;
  const setMask=(next:GarmentDrawingMask|null)=>{if(next&&knownRef.current){lastMasks.delete(knownRef.current);lastMasks.set(knownRef.current,next);if(lastMasks.size>6)lastMasks.delete(lastMasks.keys().next().value as string)}showMask(next);};
  const source=useRef<{zone:HTMLElement|null;side:string;artboard:boolean}|undefined>(undefined);
  useEffect(() => {
    if(source.current?.zone!==zone||source.current?.side!==side||source.current?.artboard!==artboard)showMask(lastMasks.get(known)??null);
    source.current={zone,side,artboard};
    if (zone && artboard) {
      const rebuild = () => {
        const width = zone.clientWidth, height = zone.clientHeight;
        if (!width || !height) return;
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
        setMask({ canvas, url: canvas.toDataURL('image/png'), width, height, axis: width / 2 });
      };
      rebuild();
      const resize = new ResizeObserver(rebuild);
      resize.observe(zone);
      return () => resize.disconnect();
    }
    const preview = zone?.closest('[data-design-canvas]')?.querySelector<HTMLElement>('[data-print-garment-preview]');
    if (!zone || !preview) return;
    let generation = 0;
    let frame = 0;
    let cameraTimer=0;
    let requestedGeometry='';
    const rebuild = async (cacheKey='') => {
      const current = ++generation;
      const reused=cacheKey?builtMasks.get(cacheKey):undefined;
      if(reused){builtMasks.delete(cacheKey);builtMasks.set(cacheKey,reused);setMask(reused);return}
      const bounds = zone.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const canvas = document.createElement('canvas');
      const resolution = artworkPixelRatio(zone.clientWidth,zone.clientHeight,bounds.width/Math.max(1,zone.clientWidth),window.devicePixelRatio||1);
      canvas.width = Math.max(1, Math.round((zone.clientWidth+overscan*2) * resolution));
      canvas.height = Math.max(1, Math.round((zone.clientHeight+overscan*2) * resolution));
      const scaleX = resolution*zone.clientWidth / bounds.width;
      const scaleY = resolution*zone.clientHeight / bounds.height;
      const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      root.setAttribute('width', String(canvas.width));
      root.setAttribute('height', String(canvas.height));
      root.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`);
      for (const svg of maskSourceSvgs(preview)) {
        const matrix = svg.getScreenCTM();
        if (!matrix || !svg.getBoundingClientRect().width) continue;
        const group = document.createElementNS(root.namespaceURI, 'g');
        group.setAttribute('transform', `matrix(${matrix.a * scaleX} ${matrix.b * scaleY} ${matrix.c * scaleX} ${matrix.d * scaleY} ${(matrix.e - bounds.left) * scaleX+overscan*resolution} ${(matrix.f - bounds.top) * scaleY+overscan*resolution})`);
        const closed = closedFabric(svg);
        for (const child of closed ? closedFabricNodes(closed) : svg.childNodes) group.appendChild(closed ? child : child.cloneNode(true));
        root.appendChild(group);
      }
      const body = preview.querySelector<SVGSVGElement>('[data-layer-id="body"] svg') ?? preview.querySelector<SVGSVGElement>('svg');
      const matrix = body?.getScreenCTM();
      const viewBox = body?.viewBox.baseVal;
      const axis = matrix && viewBox
        ? (matrix.a * (viewBox.x + viewBox.width / 2) + matrix.c * (viewBox.y + viewBox.height / 2) + matrix.e - bounds.left) / bounds.width * zone.clientWidth
        : zone.clientWidth / 2;
      // Keep the clipping silhouette as SVG for replay at any future drawing size.
      for(const decoration of root.querySelectorAll('pattern,image,foreignObject,filter'))decoration.remove();
      for(const node of root.querySelectorAll<SVGElement>('*')){node.removeAttribute('filter');node.style.filter='none';}
      for(const shape of root.querySelectorAll<SVGElement>('path,rect,circle,ellipse,polygon,polyline')){
        if(shape.getAttribute('fill')!=='none'){shape.setAttribute('fill','#fff');shape.style.fill='#fff'}
      }
      const serialized=new XMLSerializer().serializeToString(root);
      const url=URL.createObjectURL(new Blob([serialized],{type:'image/svg+xml'}));
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        await openingAtRest(preview);
        if (generation !== current) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image, 0, 0);
        // Strokes keep this outline (not the full garment drawing, which is over a megabyte) for replay at any size.
        const vectorUrl = maskOutlineUrl(canvas);
        if (generation === current) {const built={ canvas,vectorUrl, url: canvas.toDataURL('image/png'), width: zone.clientWidth+overscan*2, height: zone.clientHeight+overscan*2, offsetX:-overscan,offsetY:-overscan,axis };if(cacheKey){builtMasks.set(cacheKey,built);if(builtMasks.size>4)builtMasks.delete(builtMasks.keys().next().value as string)}setMask(built);}
      } catch {
        if (generation === current) requestedGeometry='';
      } finally { URL.revokeObjectURL(url); }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if(isOpeningSliding(preview))return;
        const key=garmentMaskGeometryKey(preview,zone);
        if(key===requestedGeometry)return;
        requestedGeometry=key;
        void rebuild([side,overscan,window.devicePixelRatio||1,key].join('|'));
      });
    };
    const observer = new MutationObserver(records=>{
      // Artwork being added, removed or edited never changes the garment's shape, so it does not trigger a re-render.
      records=records.filter(record=>record.target===zone?record.type==='attributes':!(record.target instanceof Element)||!record.target.closest('[data-artwork-camera-layer],[data-print-id],[data-editor-chrome],'+PANEL_DRAWING));
      records=records.filter(record=>!isWearCutoutMutation(record));
      if(!records.length)return;
      // Geometry stays in garment coordinates during zoom. Refresh its raster once
      // the camera settles instead of encoding a new full-size mask every frame.
      if(records.every(record=>record.target===zone)){window.clearTimeout(cameraTimer);cameraTimer=window.setTimeout(schedule,120);}
      else schedule();
    });
    observer.observe(preview, { subtree: true, childList: true, attributes: true, attributeOldValue: true });
    // The read-only camera transforms the artwork zone as well as the garment.
    observer.observe(zone, {attributes:true,attributeFilter:['style']});
    const resize = new ResizeObserver(schedule);
    resize.observe(zone);
    resize.observe(preview);
    schedule();
    return () => { window.clearTimeout(cameraTimer); generation++; observer.disconnect(); resize.disconnect(); cancelAnimationFrame(frame); };
  }, [zone, side, artboard,overscan]);
  return mask;
}

// Safari (all iPad browsers) draws a CSS mask that is an SVG wrapping a large PNG unreliably: the inner image
// decodes late or in pieces, so prints showed cut off on the garment. There the same mask is drawn to a canvas.
const webkitMasks = typeof navigator !== 'undefined' && (navigator.vendor === 'Apple Computer, Inc.' || (() => { try { return localStorage.getItem('ceriga.svgfix') === '1'; } catch { return false; } })());
/** True where rebuilding a print's garment mask on every drag frame is too slow (Safari / iPad). */
export const costlyLiveMasks = webkitMasks;
const rasterMasks = new WeakMap<HTMLCanvasElement, Map<string, string>>();
function rasterMaskCss(mask: GarmentDrawingMask, width: number, height: number, x: number, y: number, rotation: number, shadingOnly: boolean, bleed: number) {
  const fullW = width + bleed * 2, fullH = height + bleed * 2;
  if (!(fullW > 0 && fullH > 0) || !mask.canvas?.width) return null;
  const key = [fullW, fullH, x, y, rotation, shadingOnly, bleed, mask.offsetX ?? 0, mask.offsetY ?? 0, mask.width, mask.height].map(v => typeof v === 'number' ? Math.round(v * 100) / 100 : v).join('|');
  let cache = rasterMasks.get(mask.canvas);
  if (!cache) { cache = new Map(); rasterMasks.set(mask.canvas, cache); }
  const hit = cache.get(key);
  if (hit) return hit;
  const density = Math.min(3, 2048 / Math.max(fullW, fullH), Math.max(1, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1) * 1.5);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(fullW * density)); canvas.height = Math.max(1, Math.round(fullH * density));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Same placement as the SVG: viewBox starts at -bleed, then translate(w/2,h/2) rotate(-rotation) translate(-x,-y).
  ctx.scale(density, density);
  ctx.translate(bleed + width / 2, bleed + height / 2);
  ctx.rotate(-rotation * Math.PI / 180);
  ctx.translate(-x, -y);
  ctx.drawImage(mask.canvas, mask.offsetX ?? 0, mask.offsetY ?? 0, mask.width, mask.height);
  if (shadingOnly) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height), d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      const shade = Math.max(0, Math.min(1, 1 - (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255));
      d[i + 3] = Math.round(shade * d[i + 3]); d[i] = d[i + 1] = d[i + 2] = 0;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  const css = `url("${canvas.toDataURL('image/png')}")`;
  if (cache.size > 160) cache.delete(cache.keys().next().value as string);
  cache.set(key, css);
  return css;
}

export function drawingMaskCss(mask: GarmentDrawingMask, width: number, height: number, x: number, y: number, rotation: number, shadingOnly = false, bleed = 0) {
  if (webkitMasks) { try { const raster = rasterMaskCss(mask, width, height, x, y, rotation, shadingOnly, bleed); if (raster) return raster; } catch { /* fall back to the SVG mask */ } }
  // White is neutral fabric relief, not white ink. Convert neutral pixels to
  // transparency before compositing inside an isolated/masked artwork layer.
  const shading = shadingOnly ? '<defs><filter id="relief-shade" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -.2126 -.7152 -.0722 0 1" result="shade"/><feComposite in="shade" in2="SourceAlpha" operator="in"/></filter></defs>' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width + bleed * 2}" height="${height + bleed * 2}" viewBox="${-bleed} ${-bleed} ${width + bleed * 2} ${height + bleed * 2}">${shading}<image ${shadingOnly ? 'filter="url(#relief-shade)"' : ''} href="${mask.url}" x="${mask.offsetX??0}" y="${mask.offsetY??0}" width="${mask.width}" height="${mask.height}" transform="translate(${width / 2} ${height / 2}) rotate(${-rotation}) translate(${-x} ${-y})"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
