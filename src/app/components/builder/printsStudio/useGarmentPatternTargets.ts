import {isWearCutoutMutation} from './GarmentWearAppearance';
import {garmentPatternViewport,inheritedSvgFill} from '../../../lib/garmentPatternMask';
import {artworkPixelRatio} from '../../../lib/artworkResolution';
import { useEffect, useState,useRef } from 'react';
import {closedFabric,closedFabricNodes,garmentMaskGeometryKey,type GarmentDrawingMask} from './useGarmentDrawingMask';
import {isOpeningSliding,openingAtRest} from './openingWindow';

export interface GarmentPatternTarget extends GarmentDrawingMask {
  id: string;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  alpha: Uint8ClampedArray;
  /** Fabric seen only through an opening. */
  inside?: boolean;
}

const names: Record<string, string> = {
  body: 'Body', base: 'Body', bodyHem: 'Hem', sleeveLeft: 'Left sleeve', sleeveRight: 'Right sleeve',
  sleeveHemLeft: 'Left cuff', sleeveHemRight: 'Right cuff', neck: 'Hood / collar',
  hood: 'Hood', pocket: 'Pocket', hem: 'Hem', sleeves: 'Sleeves', sleeveHem: 'Cuffs',
};

export function targetContains(target: GarmentPatternTarget, x: number, y: number) {
  const px = Math.floor((x-(target.offsetX??0)) / target.width * target.canvas.width);
  const py = Math.floor((y-(target.offsetY??0)) / target.height * target.canvas.height);
  return px >= 0 && py >= 0 && px < target.canvas.width && py < target.canvas.height
    && target.alpha[(py * target.canvas.width + px) * 4 + 3] > 32;
}

/** Mask building is split across tasks so clicks and painting are never held up. */
const breathe = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));

// The last few built target sets, by exact garment geometry: returning to Artwork reuses them instead of
// rasterising and reading back every garment part again.
const builtTargets=new Map<string,GarmentPatternTarget[]>();
const lastTargets=new Map<string,GarmentPatternTarget[]>();
export function useGarmentPatternTargets(zone: HTMLDivElement | null, side: 'front' | 'back',_qualityScale=1,disabled=false,garment?:string,zipTrims=true,/** Something is printed on the zip itself, so its shape has to follow the slider. */zipTargeted=false) {
  const known=garment?garment+'|'+side:'';
  const [targets, showTargets] = useState<GarmentPatternTarget[]>(()=>!disabled&&lastTargets.get(known)||[]);
  const knownRef=useRef(known);knownRef.current=known;
  const setTargets=(next:GarmentPatternTarget[])=>{if(next.length&&knownRef.current){lastTargets.delete(knownRef.current);lastTargets.set(knownRef.current,next);if(lastTargets.size>2)lastTargets.delete(lastTargets.keys().next().value as string)}showTargets(next);};
  const source=useRef<{zone:HTMLElement|null;side:string}|undefined>(undefined);
  useEffect(() => {
    if(source.current?.zone!==zone||source.current?.side!==side)showTargets(!disabled&&lastTargets.get(known)||[]);
    source.current={zone,side};
    const preview = zone?.closest('[data-design-canvas]')?.querySelector<HTMLElement>('[data-print-garment-preview]');
    if (disabled || !zone || !preview) {setTargets([]);return;}
    let generation = 0;
    let frame = 0;
    let cameraTimer=0;
    let requestedGeometry='';
    let targetCacheKey='';
    const rebuild = async (version: number) => {
      await breathe();
      if (version !== generation) return;
      const rect = zone.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const {padding,width,height}=garmentPatternViewport(zone.clientWidth,zone.clientHeight);
      const resolution=artworkPixelRatio(width,height,rect.width/Math.max(1,width),window.devicePixelRatio||1);
      const pixelWidth = Math.max(1, Math.round(width * resolution));
      const pixelHeight = Math.max(1, Math.round(height * resolution));
      const sx = resolution*zone.clientWidth / rect.width;
      const sy = resolution*zone.clientHeight / rect.height;
      const layers = Array.from(preview.querySelectorAll<HTMLElement>('[data-layer-id], [data-pattern-trim-id]'))
        .filter(layer => !['outline','stitching','construction','stitch','zip-seam'].includes(layer.dataset.layerId??''))
        .filter(layer => zipTrims || layer.dataset.patternTrimKind !== 'zip')
        .filter(layer => getComputedStyle(layer).visibility !== 'hidden' && getComputedStyle(layer).display !== 'none')
        .sort((a, b) => (a.dataset.patternTrimId?1000:Number(getComputedStyle(a).zIndex)||0) - (b.dataset.patternTrimId?1000:Number(getComputedStyle(b).zIndex)||0));
      // Every part is measured in the same instant as the canvas: the garment can be resized while the parts are drawn one by one.
      const placed = new Map(layers.map(layer => [layer, layer.querySelector<SVGSVGElement>('svg')?.getScreenCTM()]));
      const rasterise = async (layer: HTMLElement) => {
        const svg = layer.querySelector<SVGSVGElement>('svg');
        const matrix = placed.get(layer);
        if (!svg || !matrix) return null;
        const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        root.setAttribute('width', String(pixelWidth));
        root.setAttribute('height', String(pixelHeight));
        const group = document.createElementNS(root.namespaceURI, 'g');
        group.setAttribute('transform', `matrix(${matrix.a * sx} ${matrix.b * sy} ${matrix.c * sx} ${matrix.d * sy} ${(matrix.e - rect.left) * sx+padding*resolution} ${(matrix.f - rect.top) * sy+padding*resolution})`);
        const closed = closedFabric(layer);
        for (const child of closed ? closedFabricNodes(closed) : svg.childNodes) group.appendChild(closed ? child : child.cloneNode(true));
        let coverageRoot:SVGSVGElement|undefined;
        if(layer.dataset.patternTrimKind==='zip'&&group.querySelector('[data-opening-tape]')){
          // Only the textile tapes can be printed. Cut hardware out of the mask,
          // including a slider or pull that overlaps the fabric.
          coverageRoot=root.cloneNode(false) as SVGSVGElement;coverageRoot.appendChild(group.cloneNode(true));
          const hardware=group.cloneNode(true) as SVGGElement;
          hardware.removeAttribute('transform');
          const hardwareSelector='[data-zip-teeth],[data-zip-slider],[data-zip-pull],[data-zip-stops],[data-zip-joined]';
          for(const shape of hardware.querySelectorAll<SVGElement>('path,rect,circle,ellipse,polygon,polyline,line,text,image,use')){
            if(shape.closest('defs'))continue;
            if(!shape.closest(hardwareSelector)){shape.remove();continue}
            shape.setAttribute('fill','#000');shape.setAttribute('stroke','#000');shape.style.fill='#000';shape.style.stroke='#000';
          }
          const mask=document.createElementNS(root.namespaceURI,'mask'),maskId='trim-tape-'+layer.dataset.patternTrimId;
          mask.setAttribute('id',maskId);mask.setAttribute('maskUnits','userSpaceOnUse');mask.setAttribute('x','-4096');mask.setAttribute('y','-4096');mask.setAttribute('width','8192');mask.setAttribute('height','8192');mask.setAttribute('style','mask-type:luminance');
          const backdrop=document.createElementNS(root.namespaceURI,'rect');for(const [key,value] of Object.entries({x:'-4096',y:'-4096',width:'8192',height:'8192',fill:'white'}))backdrop.setAttribute(key,value);mask.append(backdrop,hardware);
          for(const shape of group.querySelectorAll<SVGElement>('path,rect,circle,ellipse,polygon,polyline,line,text,image,use')){
            if(shape.closest('defs'))continue;
            if(!shape.hasAttribute('data-opening-tape')){shape.remove();continue}
            shape.setAttribute('stroke','none');shape.style.stroke='none';
          }
          const tape=document.createElementNS(root.namespaceURI,'g');tape.setAttribute('mask','url(#'+maskId+')');while(group.firstChild)tape.appendChild(group.firstChild);
          const defs=document.createElementNS(root.namespaceURI,'defs');defs.appendChild(mask);group.append(defs,tape);
        }
        // Part targeting uses the closed fabric geometry, not the alpha of a
        // fabric scan/texture tile. Preserve construction masks and their images.
        for(const pattern of group.querySelectorAll('pattern'))pattern.remove();
        for(const shape of group.querySelectorAll<SVGElement>('path,rect,circle,ellipse,polygon,polyline')){
          if(shape.closest('defs,mask,clipPath'))continue;
          // Construction paths often inherit fill=none from their group. Treating an
          // absent path-level fill as fabric filled the entire hood opening and
          // occluded the lining mask beneath its outline.
          const paint=inheritedSvgFill(shape);
          if(paint==='none'){shape.setAttribute('stroke','none');shape.style.stroke='none';continue;}
          shape.setAttribute('fill','#fff');shape.style.fill='#fff';
        }
        let clip = 'none';
        for (let parent = svg.parentElement; parent && parent !== layer; parent = parent.parentElement) {
          const value = getComputedStyle(parent).clipPath;
          if (value?.startsWith('inset(')) { clip = value; break; }
        }
        if (clip && clip !== 'none') {
          const box = svg.viewBox.baseVal;
          const inset = clip.match(/^inset\(([^)]+)\)$/)?.[1].trim().split(/\s+/);
          const left = Number.parseFloat(inset?.[1] ?? '0') === 50;
          const defs = document.createElementNS(root.namespaceURI, 'defs');
          const clipPath = document.createElementNS(root.namespaceURI, 'clipPath');
          clipPath.id = 'pattern-side-clip';
          const clipRect = document.createElementNS(root.namespaceURI, 'rect');
          clipRect.setAttribute('x', String(box.x + (left ? 0 : box.width / 2)));
          clipRect.setAttribute('y', String(box.y));
          clipRect.setAttribute('width', String(box.width / 2));
          clipRect.setAttribute('height', String(box.height));
          clipPath.appendChild(clipRect); defs.appendChild(clipPath); group.prepend(defs);
          const content = document.createElementNS(root.namespaceURI, 'g');
          content.setAttribute('clip-path', 'url(#pattern-side-clip)');
          while (group.childNodes.length > 1) content.appendChild(group.childNodes[1]);
          group.appendChild(content);
        }
        root.appendChild(group);
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
        try {
          const image = new Image(); image.src = url; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = pixelWidth; canvas.height = pixelHeight;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) return null;
          context.drawImage(image, 0, 0);
          let coverage:HTMLCanvasElement|undefined;
          if(coverageRoot){
            const coverageUrl=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(coverageRoot)],{type:'image/svg+xml'}));
            try{const full=new Image();full.src=coverageUrl;await full.decode();coverage=document.createElement('canvas');coverage.width=pixelWidth;coverage.height=pixelHeight;coverage.getContext('2d')?.drawImage(full,0,0)}finally{URL.revokeObjectURL(coverageUrl)}
          }
          return { id: layer.dataset.patternTrimId?'trim:'+layer.dataset.patternTrimId:layer.dataset.layerId!, label: layer.dataset.patternTrimName ?? names[layer.dataset.layerId!] ?? layer.dataset.asset ?? layer.dataset.layerId!, canvas, coverage, inside: layer.dataset.openingInside !== undefined, zip: layer.dataset.patternTrimKind === 'zip' };
        } finally { URL.revokeObjectURL(url); }
      };
      const occlusion = document.createElement('canvas'); occlusion.width = pixelWidth; occlusion.height = pixelHeight;
      const cover = occlusion.getContext('2d')!;
      const next: GarmentPatternTarget[] = [];
      // One full-size work surface for the whole set, topmost part first: a garment can have dozens of parts, and
      // keeping a full picture of each one used to fill the memory of tablets.
      const work = document.createElement('canvas'); work.width = pixelWidth; work.height = pixelHeight;
      const context = work.getContext('2d', { willReadFrequently: true })!;
      for (const source of [...layers].reverse()) {
        if (version !== generation) return;
        await openingAtRest(preview);
        if (version !== generation) return;
        const layer = await rasterise(source);
        if (!layer) continue;
        await breathe();
        if (version !== generation) return;
        context.globalCompositeOperation = 'source-over'; context.clearRect(0, 0, pixelWidth, pixelHeight);
        context.drawImage(layer.canvas, 0, 0);
        // Fabric behind a zip is whole here too: the opening shows exactly as much of it as the zip lets through.
        if (!layer.inside) { context.globalCompositeOperation = 'destination-out'; context.drawImage(occlusion, 0, 0); }
        // The zip cuts what is under it live, wherever it sits, so its position is never baked into the parts.
        if (!layer.zip && !layer.inside) cover.drawImage(layer.coverage??layer.canvas, 0, 0);
        layer.canvas.width = 0; if (layer.coverage) layer.coverage.width = 0;
        const full = context.getImageData(0, 0, pixelWidth, pixelHeight).data;
        let minX = pixelWidth, minY = pixelHeight, maxX = -1, maxY = -1;
        for (let y = 0; y < pixelHeight; y++) for (let x = 0; x < pixelWidth; x++) {
          if (full[(y * pixelWidth + x) * 4 + 3] > 32) {
            if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
          }
        }
        if (maxX < minX) continue;
        // Only the part itself is kept, placed by its offset.
        const left = Math.max(0, minX - 2), top = Math.max(0, minY - 2), cutWidth = Math.min(pixelWidth, maxX + 3) - left, cutHeight = Math.min(pixelHeight, maxY + 3) - top;
        const canvas = document.createElement('canvas'); canvas.width = cutWidth; canvas.height = cutHeight;
        const part = canvas.getContext('2d', { willReadFrequently: true })!; part.drawImage(work, -left, -top);
        const alpha = part.getImageData(0, 0, cutWidth, cutHeight).data;
        next.push({ id: layer.id, label: layer.label, inside: layer.inside, canvas, alpha, url: canvas.toDataURL('image/png'), width: cutWidth / pixelWidth * width, height: cutHeight / pixelHeight * height,
          offsetX: left / pixelWidth * width - padding, offsetY: top / pixelHeight * height - padding, axis: zone.clientWidth / 2,
          bounds: { x: (minX + maxX + 1) / 2 / pixelWidth * width-padding, y: (minY + maxY + 1) / 2 / pixelHeight * height-padding,
            width: (maxX - minX + 1) / pixelWidth * width, height: (maxY - minY + 1) / pixelHeight * height } });
      }
      if (version === generation) {if(targetCacheKey){builtTargets.set(targetCacheKey,next);if(builtTargets.size>2)builtTargets.delete(builtTargets.keys().next().value as string)}setTargets(next);}
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if(isOpeningSliding(preview))return;
        const parts=[...preview.querySelectorAll<HTMLElement>('[data-layer-id],[data-pattern-trim-id]')].map(layer=>{const style=getComputedStyle(layer);return [layer.dataset.layerId,layer.dataset.patternTrimId,layer.dataset.patternTrimKind,layer.dataset.patternTrimName,style.zIndex,style.clipPath,style.display,style.visibility].join(':')}).join('|');
        const zips=zipTargeted?[...preview.querySelectorAll<HTMLElement>('[data-pattern-trim-kind="zip"]')].map(zip=>zip.getAttribute('style')+'|'+[...zip.querySelectorAll('[data-opening-tape],[data-zip-slider]')].map(node=>(node.getAttribute('d')??'')+(node.getAttribute('transform')??'')).join()).join():'';
        const key=garmentMaskGeometryKey(preview,zone)+'|'+parts+'|'+zips;
        if(key===requestedGeometry)return;
        requestedGeometry=key;
        const version=++generation;
        const cacheKey=[side,window.devicePixelRatio||1,key].join('|'),reused=builtTargets.get(cacheKey);
        if(reused){builtTargets.delete(cacheKey);builtTargets.set(cacheKey,reused);setTargets(reused);return}
        targetCacheKey=cacheKey;
        void rebuild(version).catch(error => { if(import.meta.env.DEV)console.warn('[garment-pattern-mask]',error instanceof Error?error.message:String(error));if (version === generation) requestedGeometry=''; });
      });
    };
    const observer = new MutationObserver(records=>{
      // Artwork being added, removed or edited never changes the garment's shape, so it does not trigger a re-render.
      records=records.filter(record=>record.target===zone?record.type==='attributes':!(record.target instanceof Element)||!record.target.closest('[data-artwork-camera-layer],[data-print-id],[data-editor-chrome]'));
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
    const resize = new ResizeObserver(schedule); resize.observe(zone); resize.observe(preview);
    schedule();
    return () => { window.clearTimeout(cameraTimer); generation++; cancelAnimationFrame(frame); observer.disconnect(); resize.disconnect(); };
  }, [zone, side,disabled,zipTrims,zipTargeted]);
  return targets;
}
