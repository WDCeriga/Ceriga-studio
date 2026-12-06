/**
 * Colour maths shared by the Brand Kit and the Builder pickers.
 * Distances use OKLab, which follows how people see colour, so a dark green is never "closer" to a grey than to another green.
 */

export type RGB = [number, number, number];

export const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

export function normaliseHex(value: string): string | null {
  const v = value.trim().replace(/^#?/, '#');
  if (/^#[0-9a-f]{3}$/i.test(v)) return ('#' + v.slice(1).split('').map((c) => c + c).join('')).toUpperCase();
  return isHex(v) ? v.toUpperCase() : null;
}

export const hexToRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
export const rgbToHex = ([r, g, b]: RGB) => '#' + [r, g, b].map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')).join('').toUpperCase();

export function rgbToHsv([r, g, b]: RGB): [number, number, number] {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb), d = max - min;
  const h = d === 0 ? 0 : max === rr ? 60 * (((gg - bb) / d + 6) % 6) : max === gg ? 60 * ((bb - rr) / d + 2) : 60 * ((rr - gg) / d + 4);
  return [h, max === 0 ? 0 : d / max, max];
}

export function hsvToRgb(h: number, s: number, v: number): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

const lin = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };

export function rgbToOklab([r, g, b]: RGB): [number, number, number] {
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** ΔE in OKLab, scaled ×100 so ~2 is a just-visible difference and >6 is clearly a different colour. */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = rgbToOklab(hexToRgb(a));
  const [l2, a2, b2] = rgbToOklab(hexToRgb(b));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2) * 100;
}

/** Nearest entry within `limit` ΔE, or null. Never forces a match onto a colour that is clearly different. */
export function nearest<T extends { hex: string }>(hex: string, list: T[], limit = 6): (T & { deltaE: number }) | null {
  if (!isHex(hex)) return null;
  let best: (T & { deltaE: number }) | null = null;
  for (const item of list) {
    if (!isHex(item.hex)) continue;
    const d = deltaE(hex, item.hex);
    if (!best || d < best.deltaE) best = { ...item, deltaE: d };
  }
  return best && best.deltaE <= limit ? best : null;
}

/** WCAG contrast ratio between two colours. */
export function contrast(a: string, b: string): number {
  const L = (hex: string) => { const [r, g, b2] = hexToRgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export const readableOn = (hex: string) => (isHex(hex) && contrast(hex, '#FFFFFF') < 3.2 ? '#1F1F1D' : '#FFFFFF');

/**
 * Pull the main colours out of an image (a logo or photo): k-means in OKLab on a small copy.
 * Transparent and near-identical pixels are skipped, and results are ordered by how much of the image they cover.
 */
export async function extractPalette(src: string, count = 6): Promise<{ hex: string; share: number }[]> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const size = 72;
  const scale = Math.min(1, size / Math.max(img.naturalWidth || size, img.naturalHeight || size));
  const w = Math.max(1, Math.round((img.naturalWidth || size) * scale)), h = Math.max(1, Math.round((img.naturalHeight || size) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const points: { rgb: RGB; lab: [number, number, number] }[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const rgb: RGB = [data[i], data[i + 1], data[i + 2]];
    points.push({ rgb, lab: rgbToOklab(rgb) });
  }
  if (!points.length) return [];
  const k = Math.min(count + 2, points.length);
  // Spread the starting centres: each new one is the point furthest from those already chosen.
  const centres: [number, number, number][] = [points[0].lab];
  while (centres.length < k) {
    let far = points[0].lab, farD = -1;
    for (const p of points) { const d = Math.min(...centres.map((c) => Math.hypot(c[0] - p.lab[0], c[1] - p.lab[1], c[2] - p.lab[2]))); if (d > farD) { farD = d; far = p.lab; } }
    centres.push(far);
  }
  let groups: number[][] = [];
  for (let round = 0; round < 10; round++) {
    groups = centres.map(() => []);
    points.forEach((p, i) => {
      let bi = 0, bd = Infinity;
      centres.forEach((c, ci) => { const d = Math.hypot(c[0] - p.lab[0], c[1] - p.lab[1], c[2] - p.lab[2]); if (d < bd) { bd = d; bi = ci; } });
      groups[bi].push(i);
    });
    groups.forEach((g, ci) => { if (g.length) centres[ci] = [0, 1, 2].map((j) => g.reduce((t, i) => t + points[i].lab[j], 0) / g.length) as [number, number, number]; });
  }
  const swatches = groups.map((g) => g.length ? {
    hex: rgbToHex([0, 1, 2].map((j) => g.reduce((t, i) => t + points[i].rgb[j], 0) / g.length) as RGB),
    share: g.length / points.length,
  } : null).filter(Boolean) as { hex: string; share: number }[];
  // Merge colours people would call the same.
  const merged: { hex: string; share: number }[] = [];
  for (const s of swatches.sort((a, b) => b.share - a.share)) {
    const twin = merged.find((m) => deltaE(m.hex, s.hex) < 5);
    if (twin) twin.share += s.share; else merged.push({ ...s });
  }
  return merged.filter((m) => m.share > 0.01).slice(0, count);
}
