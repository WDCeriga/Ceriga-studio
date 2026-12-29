import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { isVectorImage, printQuality, TARGET_PPI } from '../components/builder/artwork-engine/image/printQuality';
import { CODE_LEAST } from './scanCodeElement';
import { likelyTypos, type Typo } from './artworkWords';

/** What a printer would send artwork back for. Each problem names one layer and says what to do. */
export type ReadyIssue = { key: string; id: string; name: string; message: string; fix: string; typo?: Typo; patch?: Partial<DesignElement> };
const LINES: Record<string, number> = { 'Screen Print': .3, 'Puff Print': .8, Embroidery: 1, DTG: .2, DTF: .3 };
const CAPS: Record<string, number> = { 'Screen Print': 3, 'Puff Print': 6, Embroidery: 5, DTG: 2, DTF: 2 };
const sizes = new Map<string, Promise<{ width: number; height: number } | null>>();
/** Picture sizes are read once and remembered under a short key, not the whole picture. */
function pictureSize(element: DesignElement) {
  if (element.imagePixels) return Promise.resolve(element.imagePixels);
  const source = element.content, key = `${source.length}:${source.slice(0, 64)}:${source.slice(-96)}`;
  if (!sizes.has(key)) { if (sizes.size > 200) sizes.clear(); sizes.set(key, new Promise(resolve => { const image = new Image(); image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = () => resolve(null); image.src = source; })); }
  return sizes.get(key)!;
}
const mm = (value: number) => value < 1 ? value.toFixed(2).replace(/0$/, '') : value.toFixed(1).replace(/\.0$/, '');

export async function artworkIssues(elements: DesignElement[], unitsPerCm: number, area?: { width: number; height: number }): Promise<ReadyIssue[]> {
  const issues: ReadyIssue[] = [], shown = elements.filter(element => !element.hidden && !element.canvasTexture && !element.canvasBackdrop && !element.tracingReference && !element.sketchOnly), unit = Math.max(.001, unitsPerCm);
  await Promise.all(shown.map(async element => {
    const name = element.layerName || (element.type === 'text' ? element.content.slice(0, 24) : element.type === 'image' ? 'Picture' : element.type === 'shape' ? 'Shape' : 'Layer'), method = element.printMethod ?? 'DTG';
    const add = (key: string, message: string, fix: string, patch?: Partial<DesignElement>) => issues.push({ key: `${element.id}:${key}`, id: element.id, name, message, fix, patch: element.locked ? undefined : patch });
    if (element.type === 'image' && !isVectorImage(element.content)) {
      const size = await pictureSize(element);
      if (size) { const quality = printQuality(size.width, size.height, element.width, element.height, unit); if (quality.ppi < TARGET_PPI) add('sharp', quality.grade === 'low' ? 'Will print blurry at this size' : 'A little soft at this size', `Print it no wider than ${(quality.widthCm * quality.fitScale).toFixed(1)} cm, or use a bigger file.`, { width: element.width * quality.fitScale, height: element.height * quality.fitScale }); }
    }
    if (element.type === 'shape' && !element.shapeBrush && (element.borderWidth ?? 0) > 0) {
      const width = element.borderWidth! / unit * 10, least = LINES[method] ?? .25; if (width < least) add('line', `${mm(width)} mm line may not hold in ${method}`, `Use ${mm(least)} mm or more.`, { borderWidth: least * unit / 10 });
    }
    if (element.type === 'text' && element.fontSize) {
      const cap = element.fontSize * .7 / unit * 10, least = CAPS[method] ?? 2; if (cap < least) add('small', `Letters are ${mm(cap)} mm tall`, `${method} needs ${mm(least)} mm or more to stay readable.`);
    }
    if (element.scanCode) {
      const width = element.width / unit * 10, least = CODE_LEAST[element.scanCode.kind], scale = least / width;
      if (width < least - .05) add('scan', `${element.scanCode.kind === 'qr' ? 'QR code' : 'Barcode'} is too small to scan`, `Make it ${least / 10} cm wide or more.`, { width: element.width * scale, height: element.height * scale });
      const [r, g, b] = [1, 3, 5].map(i => parseInt((element.shapeFillColor ?? '#111111').slice(i, i + 2), 16));
      if (.2126 * r + .7152 * g + .0722 * b > 130) add('pale', 'Too pale to scan', 'Phones need a dark code on a light background.', { shapeFillColor: '#111111' });
    }
    if (area && (element.x + element.width / 2 < 0 || element.y + element.height / 2 < 0 || element.x - element.width / 2 > area.width || element.y - element.height / 2 > area.height)) add('outside', 'Sits outside the canvas', 'Bring it back or delete it.', { x: area.width / 2, y: area.height / 2 });
  }));
  for (const typo of likelyTypos(shown)) issues.push({ key: `${typo.id}:typo:${typo.start}`, id: typo.layer, name: typo.name, message: `\u201c${typo.word}\u201d looks like a typo`, fix: `Did you mean \u201c${typo.suggestion}\u201d?`, typo });
  const inks = new Set(shown.filter(element => element.printMethod === 'Screen Print').flatMap(element => element.type === 'shape' ? [element.shapeFilled ? element.shapeFillColor : undefined, element.borderWidth ? element.shapeStrokeColor : undefined] : element.type === 'text' ? [element.color] : []).filter(Boolean).map(colour => colour!.toLowerCase()));
  if (inks.size > 6) { const first = shown.find(element => element.printMethod === 'Screen Print')!; issues.push({ key: 'inks', id: first.id, name: 'Screen print', message: `${inks.size} ink colours`, fix: 'Most screen printers stop at 6. Join close colours to save money.' }); }
  const order = new Map(elements.map((element, i) => [element.id, i]));
  return issues.sort((a, b) => (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0));
}
