import { createBrushTip, loadBrushTip, restoreBrushTip } from './brushTips';
import { readCustomBrushes, type CustomBrush } from './customBrushes';
import { DEFAULT_BRUSH_SETTINGS } from './drawingBrush';

/** Share brushes as a file, and bring in tips made in Photoshop (.abr) or Procreate (.brush, .brushset). */
export const BRUSH_FILES = '.cerigabrush,.abr,.brush,.brushset';
export const isBrushFile = (name: string) => /\.(cerigabrush|abr|brush|brushset)$/i.test(name);
const MOST = 40, BIGGEST = 120 * 1024 * 1024, TIP_SIDE = 4096;
export type Tip = { name?: string; width: number; height: number; /** 255 is full ink. */ mask: Uint8Array };

export async function brushFile(brushes: CustomBrush[]): Promise<Blob> {
  const tips: Record<string, string> = {};
  for (const brush of brushes) { const id = brush.settings.brushTip; if (!id || tips[id]) continue; const tip = await loadBrushTip(id); if (tip) tips[id] = tip.levels[0].toDataURL('image/png'); }
  return new Blob([JSON.stringify({ format: 'ceriga-brushes', version: 1, brushes, tips })], { type: 'application/json' });
}

/** Only settings we know, of the right kind, are taken from a file someone else made. */
function safe(brush: CustomBrush): CustomBrush {
  const known = DEFAULT_BRUSH_SETTINGS as unknown as Record<string, unknown>, extra: Record<string, string> = { brushTip: 'string', brushTipFollow: 'boolean' };
  const settings = Object.fromEntries(Object.entries(brush.settings).filter(([key, value]) => (extra[key] ?? typeof known[key]) === typeof value && (typeof value !== 'number' || Number.isFinite(value)) && (typeof value !== 'string' || value.length < 80)));
  return { id: crypto.randomUUID(), name: brush.name.slice(0, 40), base: brush.base, size: Math.min(400, Math.max(1, brush.size)), grain: Math.min(100, Math.max(0, brush.grain)), settings };
}
async function readOurs(text: string): Promise<CustomBrush[]> {
  const file = JSON.parse(text); if (file?.format !== 'ceriga-brushes') throw new Error('This is not a Ceriga brush file.');
  const out: CustomBrush[] = [];
  for (const brush of readCustomBrushes(JSON.stringify(file.brushes)).slice(0, MOST).map(safe)) {
    const id = brush.settings.brushTip;
    if (id) {
      const source = file.tips?.[id]; if (!/^tip-[\w-]{1,60}$/.test(id) || typeof source !== 'string' || !source.startsWith('data:image/png;base64,')) continue;
      const blob = await (await fetch(source)).blob(), bitmap = await createImageBitmap(blob).catch(() => null); if (!bitmap || bitmap.width > TIP_SIDE || bitmap.height > TIP_SIDE) { bitmap?.close(); continue; } bitmap.close();
      await restoreBrushTip(id, blob); if (!await loadBrushTip(id)) continue;
    }
    out.push(brush);
  }
  return out;
}

/** The picture tips in a Photoshop brush file. Settings Photoshop keeps with them are not read. */
export function readAbr(buffer: ArrayBuffer): Tip[] {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), version = view.getInt16(0), out: Tip[] = [];
  const pixels = (at: number, end: number): Tip | null => {
    const top = view.getInt32(at), left = view.getInt32(at + 4), bottom = view.getInt32(at + 8), right = view.getInt32(at + 12), depth = view.getInt16(at + 16), packed = view.getInt8(at + 18), width = right - left, height = bottom - top; at += 19;
    if (width < 1 || height < 1 || width > 8192 || height > 8192 || depth !== 8 && depth !== 16) return null;
    const wide = depth / 8, line = width * wide, raw = new Uint8Array(line * height);
    if (!packed) { if (at + raw.length > end) return null; raw.set(bytes.subarray(at, at + raw.length)); }
    else {
      const lengths = Array.from({ length: height }, (_, i) => view.getUint16(at + i * 2)); at += height * 2;
      for (let y = 0; y < height; y++) { const stop = Math.min(end, at + lengths[y]); let to = y * line; const last = to + line; while (at < stop && to < last) { const n = view.getInt8(at++); if (n >= 0) for (let i = 0; i <= n && to < last; i++) raw[to++] = bytes[at++]; else if (n !== -128) { const value = bytes[at++]; for (let i = 0; i < 1 - n && to < last; i++) raw[to++] = value; } } at = stop; }
    }
    if (wide === 1) return { width, height, mask: raw };
    const mask = new Uint8Array(width * height); for (let i = 0; i < mask.length; i++) mask[i] = raw[i * 2]; return { width, height, mask };
  };
  try {
    if (version === 1 || version === 2) {
      let at = 4; for (let i = 0; i < view.getInt16(2) && out.length < MOST; i++) {
        const type = view.getInt16(at), size = view.getInt32(at + 2), end = at + 6 + size; let from = at + 12, name: string | undefined; at = end; if (type !== 2) continue;
        if (version === 2) { const count = view.getInt32(from); from += 4; name = Array.from({ length: Math.min(count, 60) }, (_, k) => String.fromCharCode(view.getUint16(from + k * 2))).join('').replace(/\0/g, ''); from += count * 2; }
        const tip = pixels(from + 9, end); if (tip) out.push({ ...tip, name });
      }
    } else if (version >= 6 && version <= 10) {
      let at = 4; const skip = view.getInt16(2) === 1 ? 47 : 301;
      while (at + 12 <= bytes.length) {
        const key = String.fromCharCode(...bytes.subarray(at, at + 8)), size = view.getInt32(at + 8), end = at + 12 + size; if (!key.startsWith('8BIM')) break;
        if (key === '8BIMsamp') for (let from = at + 12; from + 4 < end && out.length < MOST;) { const length = view.getInt32(from); from += 4; const stop = from + length; const tip = length > skip + 19 ? pixels(from + skip, stop) : null; if (tip) out.push(tip); from = from + Math.ceil(length / 4) * 4; if (length < 1) break; }
        at = end;
      }
    }
  } catch (error) { if (!(error instanceof RangeError)) throw error; /* A file that stops early still gives the tips before that. */ }
  return out;
}

/** The brush shapes inside a Procreate brush or set, which is a zip. */
export async function readProcreate(buffer: ArrayBuffer): Promise<Blob[]> {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), out: Blob[] = []; let tail = bytes.length - 22; while (tail >= 0 && view.getUint32(tail, true) !== 0x06054b50) tail--; if (tail < 0) return out;
  let at = view.getUint32(tail + 16, true); const count = view.getUint16(tail + 10, true);
  for (let i = 0; i < count && out.length < MOST; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), full = view.getUint32(at + 24, true), nameSize = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize)); at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!/(^|\/)Shape\.png$/i.test(name) || /Reset|Sub01|__MACOSX/i.test(name) || full > 30e6) continue;
    const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.slice(from, from + size);
    if (method === 0) out.push(new Blob([data], { type: 'image/png' }));
    else if (method === 8) out.push(new Blob([await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()], { type: 'image/png' }));
  }
  return out;
}

export const tipBrush = (id: string, name: string): CustomBrush => ({ id: crypto.randomUUID(), name: name.slice(0, 40) || 'Image brush', base: 'pen', size: 80, grain: 0, settings: { brushTip: id, brushTipFollow: false, brushSpacing: 35, brushRotation: 0, taperStart: 0, taperEnd: 0, texture: 'smooth' } });
async function maskFile(tip: Tip) {
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!; canvas.width = tip.width; canvas.height = tip.height;
  const picture = context.createImageData(tip.width, tip.height); for (let i = 0; i < tip.mask.length; i++) { picture.data[i * 4] = picture.data[i * 4 + 1] = picture.data[i * 4 + 2] = 255; picture.data[i * 4 + 3] = tip.mask[i]; } context.putImageData(picture, 0, 0);
  return new File([await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not read this brush.')), 'image/png'))], 'tip.png', { type: 'image/png' });
}
export async function readBrushFile(file: File): Promise<CustomBrush[]> {
  if (file.size > BIGGEST) throw new Error('Use a brush file under 120 MB.');
  const label = file.name.replace(/\.[^.]+$/, ''), named = (index: number, total: number, name?: string) => name?.trim() || (total > 1 ? `${label.slice(0, 34)} ${index + 1}` : label);
  if (/\.cerigabrush$/i.test(file.name)) { const found = await readOurs(await file.text()).catch(() => []); if (!found.length) throw new Error('No brushes could be read from this file.'); return found; }
  const buffer = await file.arrayBuffer(), out: CustomBrush[] = [];
  if (/\.abr$/i.test(file.name)) { const tips = buffer.byteLength > 4 ? readAbr(buffer) : []; for (const [i, tip] of tips.entries()) { if (!tip.mask.some(value => value > 8)) continue; out.push(tipBrush((await createBrushTip(await maskFile(tip))).id, named(i, tips.length, tip.name))); } }
  else { const shapes = await readProcreate(buffer); for (const [i, blob] of shapes.entries()) { try { out.push(tipBrush((await createBrushTip(new File([blob], 'tip.png', { type: 'image/png' }))).id, named(i, shapes.length))); } catch { /* One bad shape does not stop the rest. */ } } }
  if (!out.length) throw new Error('No picture tips were found in this brush file.');
  return out;
}
