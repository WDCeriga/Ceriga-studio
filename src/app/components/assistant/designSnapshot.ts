import { captureCanvas, isWebKit } from '../../lib/captureCanvas';
import { waitForImageFilters } from '../../lib/imageFilterRendering';

const MAX_SIDE = 900;

/**
 * A picture of the garment exactly as the user sees it (editor handles and toolbars left out),
 * so the AI can compare its work with a reference and correct it.
 */
export async function snapshotDesign(options:{backgroundColor?:string}={}): Promise<string> {
  return (await captureDesign(options)).canvas.toDataURL('image/jpeg', 0.84);
}

export type ArtworkCrop = { id: string; image: string; box: { x: number; y: number; w: number; h: number } };

/** The garment's own outline in the picture (non-background pixels), so placement is measured on the garment, not the frame. */
function garmentBounds(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { x: 0, y: 0, w: canvas.width, h: canvas.height };
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let l = width, r = -1, t = height, b = -1;
  for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3) {
    const i = (y * width + x) * 4;
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  }
  return r < 0 ? { x: 0, y: 0, w: width, h: height } : { x: l, y: t, w: r - l, h: b - t };
}

/** The picture without its empty surroundings: the garment fills it, so every detail reaches the AI larger. */
function aroundGarment(canvas: HTMLCanvasElement, garment: { x: number; y: number; w: number; h: number }) {
  const margin = Math.max(garment.w, garment.h) * .06;
  const x = Math.max(0, Math.floor(garment.x - margin)), y = Math.max(0, Math.floor(garment.y - margin));
  const w = Math.min(canvas.width, Math.ceil(garment.x + garment.w + margin)) - x, h = Math.min(canvas.height, Math.ceil(garment.y + garment.h + margin)) - y;
  if (garment.w < 40 || garment.h < 40) return canvas;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
  return out;
}

/**
 * Real view: a sharper picture of the garment plus a crisp close-up of each artwork piece, cut from that same
 * picture, so the AI can copy wording, logos and colours exactly. Boxes are fractions of the garment picture.
 */
export async function snapshotDesignWithArtwork(ids: string[], options:{backgroundColor?:string}={}): Promise<{ reference: string; crops: ArtworkCrop[] }> {
  let { canvas, root } = await captureDesign({ ...options, maxSide: 1536 });
  // Safari can leave artwork out of a picture without an error. Never photograph a garment that has lost its artwork.
  if (isWebKit() && ids.length) {
    let missing = await missingArtwork(canvas, root, ids, options.backgroundColor);
    for (let tries = 0; missing && tries < 2; tries++) { ({ canvas, root } = await captureDesign({ ...options, maxSide: 1536 })); missing = await missingArtwork(canvas, root, ids, options.backgroundColor); }
    if (missing) throw new Error('Your artwork was still loading. Try again in a moment.');
  }
  const frame = root.getBoundingClientRect(), crops: ArtworkCrop[] = [], garment = garmentBounds(canvas);
  for (const id of ids) {
    const nodes = artworkNodes(root, id);
    const rects = nodes.map(node => node.getBoundingClientRect()).filter(r => r.width > 2 && r.height > 2);
    if (!rects.length || !frame.width || !frame.height) continue;
    const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
    const right = Math.max(...rects.map(r => r.right)), bottom = Math.max(...rects.map(r => r.bottom));
    const box = { x: (left - frame.left) / frame.width, y: (top - frame.top) / frame.height, w: (right - left) / frame.width, h: (bottom - top) / frame.height };
    // A little fabric around the print, so the AI sees how it sits on the garment.
    const pad = .15, sx = Math.max(0, (box.x - box.w * pad) * canvas.width), sy = Math.max(0, (box.y - box.h * pad) * canvas.height);
    const sw = Math.min(canvas.width - sx, box.w * (1 + 2 * pad) * canvas.width), sh = Math.min(canvas.height - sy, box.h * (1 + 2 * pad) * canvas.height);
    if (sw < 8 || sh < 8) continue;
    const scale = Math.min(4, 768 / Math.max(sw, sh)), out = document.createElement('canvas');
    out.width = Math.round(sw * scale); out.height = Math.round(sh * scale);
    const ctx = out.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
    // Placement as fractions of the garment itself (0..1 across its width and height).
    const onGarment = { x: (box.x * canvas.width - garment.x) / garment.w, y: (box.y * canvas.height - garment.y) / garment.h, w: box.w * canvas.width / garment.w, h: box.h * canvas.height / garment.h };
    crops.push({ id, image: out.toDataURL('image/jpeg', 0.92), box: onGarment });
    if (crops.length >= 4) break;
  }
  return { reference: aroundGarment(canvas, garment).toDataURL('image/jpeg', 0.92), crops };
}

const artworkNodes = (root: Element, id: string) => [...root.querySelectorAll<Element>(`[data-native-artwork="${CSS.escape(id)}"], [data-print-id="${CSS.escape(id)}"]`)];

/** True when an artwork drawn as a picture made no difference to the garment: compared with the same capture without artwork. */
async function missingArtwork(canvas: HTMLCanvasElement, root: HTMLElement, ids: string[], backgroundColor?: string): Promise<boolean> {
  const pictures = ids.flatMap(id => artworkNodes(root, id)).filter(node => node.querySelector('canvas, img, image'));
  if (!pictures.length) return false;
  const bare = (await captureDesign({ backgroundColor, maxSide: 1536, without: node => pictures.includes(node) })).canvas;
  const full = canvas.getContext('2d')!, plain = bare.getContext('2d')!, frame = root.getBoundingClientRect();
  return pictures.some(node => {
    const box = node.getBoundingClientRect(), sx = bare.width / frame.width, sy = bare.height / frame.height;
    const x = Math.max(0, Math.floor((box.left - frame.left) * sx)), y = Math.max(0, Math.floor((box.top - frame.top) * sy));
    const w = Math.min(bare.width - x, Math.ceil(box.width * sx)), h = Math.min(bare.height - y, Math.ceil(box.height * sy));
    if (w < 3 || h < 3) return false;
    const a = full.getImageData(x, y, w, h).data, b = plain.getImageData(x, y, w, h).data;
    let differ = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) differ++;
    return differ < Math.max(3, w * h * .004);
  });
}

async function captureDesign(options:{backgroundColor?:string; maxSide?: number; without?: (node: Element) => boolean}): Promise<{ canvas: HTMLCanvasElement; root: HTMLElement }> {
  await new Promise<void>(resolve => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); setTimeout(resolve, document.hidden ? 30 : 250); });
  await new Promise(resolve => setTimeout(resolve, 250));
  const candidates = [...document.querySelectorAll<HTMLElement>('[data-asset-artboard], [data-print-garment-preview] [data-garment-camera], [data-design-canvas], .new-drawing-frame')]
    .map(element => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 80 && box.height > 80 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth)
    .sort((a,b)=>{const rank=(element:HTMLElement)=>element.hasAttribute('data-asset-artboard')?3:element.hasAttribute('data-garment-camera')?2:element.hasAttribute('data-design-canvas')?1:0;return rank(b.element)-rank(a.element)||b.box.width*b.box.height-a.box.width*a.box.height;});
  const root = candidates[0]?.element;
  if (!root) throw new Error('The garment preview is not on screen, so the design could not be viewed.');
  // Just after opening, pictures show plain until their effects are drawn. A photo or AI check of that would be wrong.
  await Promise.race([document.fonts.ready, new Promise((_, reject) => setTimeout(() => reject(new Error('Fonts are still loading. Inspect the design again once they finish.')), 10000))]);
  await waitForImageFilters(root);
  // Font outlining can resize/re-anchor live text after React has painted. A view of
  // the old frame is not evidence that the final lettering fits.
  const deadline = performance.now() + 10000;
  let previous = '', stable = 0;
  while (stable < 3) {
    await waitForImageFilters(root, Math.max(100, deadline - performance.now()));
    const signature = JSON.stringify([...root.querySelectorAll<HTMLElement>('[data-print-id], [data-text-body], [data-vector-text]')].map(node => { const r=node.getBoundingClientRect();return [node.dataset.printId,r.x,r.y,r.width,r.height]; }));
    stable = signature === previous ? stable + 1 : 0; previous = signature;
    if (performance.now() > deadline) throw new Error('The lettering layout is still changing. Wait, then inspect the design again.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const ratio = Math.min(3, (options.maxSide ?? MAX_SIDE) / Math.max(root.clientWidth, root.clientHeight));
  const canvas = await captureCanvas(root, {
    width:root.clientWidth,height:root.clientHeight,
    // The clone has no editor parent to resolve the live 50%/translate/zoom camera.
    // Retaining that placement double-transforms it and hides cuffs, or the edges of an artwork, from the AI.
    style:{position:'relative',left:'0',top:'0',right:'auto',bottom:'auto',transform:'none',margin:'0',width:`${root.clientWidth}px`,height:`${root.clientHeight}px`,boxShadow:'none',...(root.hasAttribute('data-asset-artboard')?{overflow:'hidden'}:{})},
    pixelRatio: ratio, backgroundColor: options.backgroundColor??'#FFFFFF', cacheBust: false,
    // A garment without live HTML lettering does not need the entire font library
    // embedded. SVG/path lettering is already part of the preview.
    skipFonts: !root.querySelector('[data-text-body]'), preferredFontFormat: 'woff2',
    filter: node => !(node instanceof Element) || !options.without?.(node) && !node.matches('[data-handles], [data-inline-toolbar], [data-editor-chrome]:not([data-wrapped-artwork]), [data-part-outline], [data-measurement-overlay], .cai, .cai *'),
  });
  return { canvas, root };
}

/** Measured from the same settled live artboard used for the picture. Cropped imagery
 * is separate from text warnings: an intentional photo bleed is not a broken word. */
export function canvasLayoutCheck(elements: {id:string;type:string;content:string;hidden?:boolean}[]) {
  const root=[...document.querySelectorAll<HTMLElement>('[data-asset-artboard]')].find(node=>node.getBoundingClientRect().width>80);
  if(!root)return undefined;
  const board=root.getBoundingClientRect();
  const rows=elements.filter(element=>!element.hidden).flatMap(element=>{
    const node=[...root.querySelectorAll<HTMLElement>(':scope > [data-print-id]')].find(node=>node.dataset.printId===element.id);
    if(!node)return [];
    const box=node.getBoundingClientRect(),bounds={left:(box.left-board.left)/board.width,top:(box.top-board.top)/board.height,right:(box.right-board.left)/board.width,bottom:(box.bottom-board.top)/board.height};
    const edges=Object.entries(bounds).filter(([edge,value])=>edge==='left'||edge==='top'?value<-.002:value>1.002).map(([edge])=>edge);
    return edges.length?[{id:element.id,type:element.type,text:element.type==='text'?element.content:undefined,edges,bounds}]:[];
  });
  return {potentially_clipped_text:rows.filter(row=>row.type==='text'),other_edge_crops:rows.filter(row=>row.type!=='text'),note:'Measured rendered frames, fractions of the artboard. Inspect the image too. Fix accidental text clipping; preserve deliberate cropping requested by the user.'};
}
