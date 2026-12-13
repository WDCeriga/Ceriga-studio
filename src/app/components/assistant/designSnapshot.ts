import { toCanvas } from 'html-to-image';

const MAX_SIDE = 900;

/**
 * A picture of the garment exactly as the user sees it (editor handles and toolbars left out),
 * so the AI can compare its work with a reference and correct it.
 */
export async function snapshotDesign(options:{backgroundColor?:string}={}): Promise<string> {
  await new Promise<void>(resolve => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); setTimeout(resolve, document.hidden ? 30 : 250); });
  await new Promise(resolve => setTimeout(resolve, 250));
  const candidates = [...document.querySelectorAll<HTMLElement>('[data-print-garment-preview] [data-garment-camera], [data-design-canvas], .new-drawing-frame')]
    .map(element => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 80 && box.height > 80 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth)
    .sort((a, b) => Number(b.element.hasAttribute('data-garment-camera'))-Number(a.element.hasAttribute('data-garment-camera'))||b.box.width * b.box.height - a.box.width * a.box.height);
  const root = candidates[0]?.element;
  if (!root) throw new Error('The garment preview is not on screen, so the design could not be viewed.');
  const ratio = Math.min(2, MAX_SIDE / Math.max(root.clientWidth, root.clientHeight));
  const canvas = await toCanvas(root, {
    // The clone has no editor parent to resolve the live 50%/translate/zoom camera.
    // Retaining that placement double-transforms it and hides cuffs from the AI.
    style:root.hasAttribute('data-garment-camera')?{position:'relative',left:'0',top:'0',transform:'none',margin:'0',width:`${root.clientWidth}px`,height:`${root.clientHeight}px`}:undefined,
    pixelRatio: ratio, backgroundColor: options.backgroundColor??'#FFFFFF', cacheBust: false,
    // A garment without live HTML lettering does not need the entire font library
    // embedded. SVG/path lettering is already part of the preview.
    skipFonts: !root.querySelector('[data-text-body]'), preferredFontFormat: 'woff2',
    filter: node => !(node instanceof Element) || !node.matches('[data-handles], [data-inline-toolbar], [data-editor-chrome], [data-measurement-overlay], .cai, .cai *'),
  });
  return canvas.toDataURL('image/jpeg', 0.84);
}
