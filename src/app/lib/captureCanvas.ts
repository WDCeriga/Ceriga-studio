import { captureStyles } from './captureStyles';
import { toCanvas, toSvg } from 'html-to-image';

type Options = NonNullable<Parameters<typeof toCanvas>[1]>;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Safari, and every browser on iPad and iPhone. */
export const isWebKit = () => typeof navigator !== 'undefined' && navigator.vendor === 'Apple Computer, Inc.';

/** A coarse reading of the picture, to tell when it has stopped changing. */
function reading(picture: HTMLCanvasElement) {
  const probe = document.createElement('canvas'); probe.width = probe.height = 256;
  const context = probe.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(picture, 0, 0, 256, 256);
  const { data } = context.getImageData(0, 0, 256, 256);
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum = (Math.imul(sum, 31) + data[i]) | 0;
  return sum;
}

/**
 * html-to-image's toCanvas, but complete in Safari. A garment picture contains pictures of its own (embroidery, print
 * effects, photos). Safari says the outer picture is ready before those are decoded, so a single draw silently leaves
 * them out. Here the same picture stays on the page and is drawn again until it has stopped changing.
 */
export async function captureCanvas(node: HTMLElement, options: Options = {}): Promise<HTMLCanvasElement> {
  options = { includeStyleProperties: captureStyles(), ...options };
  if (!isWebKit()) return toCanvas(node, options);
  const source = await toSvg(node, options);
  if (!/data(:|%3A)image/i.test(source.slice(20))) return toCanvas(node, options);
  const ratio = options.pixelRatio || devicePixelRatio || 1;
  const width = options.canvasWidth || options.width || node.clientWidth, height = options.canvasHeight || options.height || node.clientHeight;
  const image = new Image();
  // Safari only decodes the pictures inside for an image that is on the page.
  image.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;opacity:.001;pointer-events:none;z-index:-1`;
  image.src = source;
  document.body.append(image);
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d')!;
    // Always drawn at the final size: Safari decodes the pictures inside again for every new size.
    const draw = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (options.backgroundColor) { context.fillStyle = options.backgroundColor; context.fillRect(0, 0, canvas.width, canvas.height); }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return reading(canvas);
    };
    // Nothing changing at first can mean nothing has loaded yet, so a picture that never changes is watched for longer.
    const began = performance.now();
    let last = draw(), steady = 0, changed = false;
    while (performance.now() - began < 8000 && (steady < 4 || !changed && performance.now() - began < 1800)) {
      await wait(80);
      const next = draw();
      if (next === last) steady++; else { steady = 0; changed = true; }
      last = next;
    }
    return canvas;
  } finally { image.remove(); }
}
