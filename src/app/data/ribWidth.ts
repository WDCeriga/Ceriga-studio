import type { ResolvedGarmentLayer } from './garmentSvgCatalog';
import { fabricRings } from './regularConstruction';
import { signedArea } from '../features/panelling/panellingGeometry';
import { neckRibbing } from './tshirtNecklineQuality';
import { neckBandRibs } from './neckBandRibs';

/*
 * Rib width: how far apart the ribs of a neckband, cuff, hem, waistband or ribbed panel sit.
 * One value works everywhere. Ceriga's own garments draw their ribs as lines, which are spaced
 * again here; uploaded garments wear a rib fabric, which is resized to match (see fabricTextureScans).
 */

/** Distance between ribs on the 2048 garment canvas. */
export const RIB_PITCH = { min: 5, max: 34 };
/** A neckband without a chosen width. */
export const NECK_RIB_PITCH = 8.5;
/** One canvas unit on a garment drawn about 56 cm wide. */
const MM_PER_UNIT = .65;
export const ribWidthMm = (pitch: number) => Math.round(pitch * MM_PER_UNIT);
export const clampRibPitch = (pitch: number) => Math.max(RIB_PITCH.min, Math.min(RIB_PITCH.max, pitch));

export const RIB_WIDTHS: { id: string; label: string; pitch?: number }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'medium', label: 'Medium', pitch: 12 },
  { id: 'wide', label: 'Wide', pitch: 18 },
  { id: 'chunky', label: 'Chunky', pitch: 26 },
];

const ribWeight = (pitch: number) => Math.round(Math.max(1, pitch * .24) * 100) / 100;

type Point = [number, number];
type Rib = [Point, Point];
const middle = ([a, b]: Rib): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const NUMBER = '(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)';
const RIB_LINE = new RegExp(`M\\s*${NUMBER}[\\s,]*${NUMBER}\\s*(?:L\\s*${NUMBER}[\\s,]*${NUMBER}|([Vv])\\s*${NUMBER})`, 'gi');

function readRibs(d: string): Rib[] {
  return [...d.matchAll(RIB_LINE)].map(match => {
    const x = Number(match[1]), y = Number(match[2]);
    if (match[5]) return [[x, y], [x, match[5] === 'v' ? y + Number(match[6]) : Number(match[6])]];
    return [[x, y], [Number(match[3]), Number(match[4])]];
  });
}

/** The same ribbing with its lines `pitch` apart. Each band keeps its own shape, so ribs still follow the curve. */
export function respaceRibs(d: string, pitch: number): string {
  // One path can hold several bands (both cuffs, or a neck in two halves), so ribs are walked band by band.
  const bands: Rib[][] = [];
  for (const rib of readRibs(d)) {
    const at = middle(rib);
    let best: Rib[] | undefined, reach = 24;
    for (const band of bands) {
      const gap = apart(middle(band[band.length - 1]), at);
      if (gap < reach) { reach = gap; best = band; }
    }
    if (best) best.push(rib); else bands.push([rib]);
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  return bands.map(band => {
    const along = [0];
    for (let i = 1; i < band.length; i++) along.push(along[i - 1] + apart(middle(band[i - 1]), middle(band[i])));
    const length = along[along.length - 1];
    if (length < pitch) return '';
    const count = Math.max(1, Math.round(length / pitch)), step = length / count;
    let from = 0, result = '';
    for (let k = 0; k < count; k++) {
      const want = (k + .5) * step;
      while (from < along.length - 2 && along[from + 1] < want) from++;
      const t = (want - along[from]) / (along[from + 1] - along[from] || 1), a = band[from], b = band[from + 1];
      const mix = (end: 0 | 1) => `${round(a[end][0] + (b[end][0] - a[end][0]) * t)},${round(a[end][1] + (b[end][1] - a[end][1]) * t)}`;
      result += `M${mix(0)}L${mix(1)}`;
    }
    return result;
  }).join('');
}

/** Which garment part a drawn rib path belongs to. */
function ribbedPartOf(tag: string, layerId: string): string | undefined {
  const named = /data-(?:hem-ribs|hoodie-hem-ribs)="([^"]+)"/.exec(tag)?.[1];
  if (named) return named;
  if (/data-(?:technical-neck-ribs|rear-ribs)=/.test(tag) || layerId === 'hoodieNeckRibs') return 'neck';
  if (layerId === 'bodyHemRib') return 'bodyHem';
  if (layerId === 'ribbing') return tag.includes('trouser-rib-waist') ? 'waistband' : tag.includes('trouser-rib-cuffs') ? 'bodyHem' : undefined;
  if (/^(neck|armholeLeft|armholeRight)Ribs$/.test(layerId) && /data-texture="rib"/.test(tag)) return layerId.slice(0, -4);
  return undefined;
}

const cache = new Map<string, string>();
/** The drawing with each part's ribs at its chosen width. Parts without a choice stay exactly as drawn. */
export function withRibWidths(layers: ResolvedGarmentLayer[], widths: Record<string, number> | undefined): ResolvedGarmentLayer[] {
  if (!widths || !Object.keys(widths).length) return layers;
  return layers.map(layer => {
    if (!/ribs|rib"|rib-/i.test(layer.svgRaw) && layer.id !== 'hoodieNeckRibs') return layer;
    const key = `${layer.id}|${JSON.stringify(widths)}|${layer.svgRaw}`;
    let svgRaw = cache.get(key);
    if (svgRaw === undefined) {
      // A clip or mask outline is never ribbing.
      const hidden = [...layer.svgRaw.matchAll(/<(defs|clipPath|mask)\b[\s\S]*?<\/\1>/g)].map(match => [match.index!, match.index! + match[0].length]);
      svgRaw = layer.svgRaw.replace(/<path\b[^>]*>/g, (tag, index: number) => {
        if (hidden.some(([from, to]) => index >= from && index < to)) return tag;
        const part = ribbedPartOf(tag, layer.id), chosen = part ? widths[part] : undefined;
        const d = /\sd="([^"]*)"/.exec(tag)?.[1];
        // Neck ribs are laid out at their own width already.
        if (!chosen || !d || /\sdata-rib-width=/.test(tag)) return tag;
        const pitch = clampRibPitch(chosen), next = respaceRibs(d, pitch);
        if (!next) return tag;
        // A wide rib is a groove, not a hairline: it gets broader and softer as the ribs grow.
        const width = ribWeight(pitch);
        const bare = tag.replace(/\s(?:d|stroke-width|stroke-opacity|opacity|data-rib-weight)="[^"]*"/g, '');
        return bare.replace(/^<path/, `<path data-rib-width="${pitch}" data-rib-weight="${width}" stroke-width="${width}" stroke-opacity=".36" d="${next}"`);
      });
      if (cache.size > 60) cache.clear();
      cache.set(key, svgRaw);
    }
    return svgRaw === layer.svgRaw ? layer : { ...layer, svgRaw };
  });
}

const ribLayer = (part: string, name: string, lines: string, clip: string, zIndex: number): ResolvedGarmentLayer => ({
  id: `${part}Ribs`, category: 'Rib lines', assetId: `generated:ribs-${part}`, displayName: name, kind: 'detail', zIndex,
  svgRaw: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><defs><clipPath id="rib-width-${part}"><path d="${clip}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#rib-width-${part})"><path data-fixed-ink="true" data-hem-ribs="${part}" fill="none" stroke="#141414" d="${lines}"/></g></svg>`,
} as ResolvedGarmentLayer);

/** Ribs running across a band, from its real outline, whichever way the band is turned. */
function bandRibs(layer: ResolvedGarmentLayer): { lines: string; clip: string } | undefined {
  const ring = fabricRings(layer.svgRaw).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
  if (!ring?.length) return undefined;
  const cx = ring.reduce((sum, p) => sum + p.x, 0) / ring.length, cy = ring.reduce((sum, p) => sum + p.y, 0) / ring.length;
  let xx = 0, yy = 0, xy = 0;
  for (const p of ring) { xx += (p.x - cx) ** 2; yy += (p.y - cy) ** 2; xy += (p.x - cx) * (p.y - cy); }
  const angle = Math.atan2(2 * xy, xx - yy) / 2, ux = Math.cos(angle), uy = Math.sin(angle);
  const along = ring.map(p => p.x * ux + p.y * uy), across = ring.map(p => p.y * ux - p.x * uy);
  const from = Math.min(...along), to = Math.max(...along), low = Math.min(...across), high = Math.max(...across);
  const at = (t: number, n: number) => `${(t * ux - n * uy).toFixed(2)},${(t * uy + n * ux).toFixed(2)}`;
  let lines = '';
  for (let t = from; t <= to; t += 5.5) lines += `M${at(t, low)}L${at(t, high)}`;
  return { lines, clip: `M${ring.map(p => `${p.x},${p.y}`).join('L')}Z` };
}

/** Ribs following an open neckband (every back view), from its upper edge to its lower one. */
function openNeckRibs(layer: ResolvedGarmentLayer): { lines: string; clip: string } | undefined {
  const ring = fabricRings(layer.svgRaw).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
  if (!ring || ring.length < 8) return undefined;
  const pick = (better: (a: { x: number; y: number }, b: { x: number; y: number }) => boolean) => ring.reduce((best, p, i) => better(p, ring[best]) ? i : best, 0);
  const left = pick((a, b) => a.x < b.x), right = pick((a, b) => a.x > b.x);
  const walk = (from: number, to: number) => { const run = [ring[from]]; for (let i = from; i !== to;) { i = (i + 1) % ring.length; run.push(ring[i]); } return run; };
  const spread = (run: { x: number; y: number }[], count: number) => {
    const along = [0];
    for (let i = 1; i < run.length; i++) along.push(along[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y));
    let from = 0;
    return Array.from({ length: count + 1 }, (_, k) => {
      const want = along[along.length - 1] * k / count;
      while (from < along.length - 2 && along[from + 1] < want) from++;
      const t = (want - along[from]) / (along[from + 1] - along[from] || 1), a = run[from], b = run[from + 1];
      return `${(a.x + (b.x - a.x) * t).toFixed(2)},${(a.y + (b.y - a.y) * t).toFixed(2)}`;
    });
  };
  const count = Math.max(8, Math.round((ring[right].x - ring[left].x) / 6));
  const one = spread(walk(left, right), count), other = spread(walk(right, left).reverse(), count);
  return { lines: one.map((point, i) => `M${point}L${other[i]}`).join(''), clip: `M${ring.map(p => `${p.x},${p.y}`).join('L')}Z` };
}

/** Ceriga's T-shirt has its ribs in the traced ink; parts with their own width get them as lines instead. */
export function withPresetRibs(layers: ResolvedGarmentLayer[], widths: Record<string, number>, neck: boolean, hems: readonly string[]): ResolvedGarmentLayer[] {
  let result = layers;
  const band = layers.find(layer => layer.id === 'neck');
  if (neck && band && !drawnRibParts(layers).has('neck')) {
    const pitch = clampRibPitch(widths.neck ?? NECK_RIB_PITCH), lines = neckBandRibs(layers, pitch);
    if (lines) result = [...result, { id: 'neckRibs', category: 'Rib lines', assetId: 'generated:ribs-neck', displayName: 'Neckband rib lines', kind: 'detail', zIndex: (band.zIndex ?? 20) + 1,
      svgRaw: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path data-fixed-ink="true" data-hem-ribs="neck" data-rib-width="${pitch}" data-rib-weight="${ribWeight(pitch)}" fill="none" stroke="#141414" stroke-width="${ribWeight(pitch)}" stroke-opacity=".36" d="${lines}"/></svg>` } as ResolvedGarmentLayer];
    // A front band is a closed loop; a back band is an open strip and needs its own spread.
    const closed = fabricRings(band.svgRaw).filter(ring => Math.abs(signedArea(ring)) > 40).length > 1;
    const ribs = lines ? undefined : closed ? neckRibbing(layers) : openNeckRibs(band);
    if (ribs?.lines && ribs.clip) result = [...result, ribLayer('neck', 'Neckband rib lines', ribs.lines, ribs.clip, (band.zIndex ?? 20) + 1)];
  }
  for (const id of hems) {
    const hem = layers.find(layer => layer.id === id);
    if (!hem || !widths[id] || layers.some(layer => layer.svgRaw.includes(`data-hem-ribs="${id}"`))) continue;
    const ribs = bandRibs(hem);
    if (!ribs) continue;
    result = [...result.map(layer => layer.svgRaw.includes(`data-hem-ribbing="${id}"`)
      ? { ...layer, svgRaw: layer.svgRaw.replace(new RegExp(`<g data-hem-ribbing="${id}"[^>]*>`), match => match.replace('<g ', '<g display="none" ')) } : layer),
    ribLayer(id, 'Rib lines', ribs.lines, ribs.clip, (hem.zIndex ?? 20) + 1)];
  }
  return result;
}

/** Parts whose ribs are drawn on the garment, so a rib fabric underneath would rib them twice. */
export const drawnRibParts = (layers: readonly ResolvedGarmentLayer[]): Set<string> => new Set(layers.flatMap(layer =>
  [...layer.svgRaw.matchAll(/<path\b[^>]*>/g)].flatMap(([tag]) => ribbedPartOf(tag, layer.id) ?? [])));
