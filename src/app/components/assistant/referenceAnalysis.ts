import { deltaE, rgbToHex, rgbToOklab, type RGB } from '../../lib/colourMath';

/**
 * Measures a reference photo so the AI can match it precisely instead of guessing:
 * the garment's own colours (the backdrop is left out), and any stripe repeat.
 * Everything is read from the pixels in the browser.
 */
export type ReferenceAnalysis = {
  image: { width: number; height: number };
  background: string;
  /** Where the garment sits in the photo, as fractions of the image. */
  garment_box: { x: number; y: number; width: number; height: number };
  /** The garment's colours, largest first. share is the fraction of the garment they cover. */
  colours: { hex: string; share: number; lightness: number }[];
  regions: { region:string; colours:{hex:string;share:number;lightness:number}[]; confidence:'approximate'; note:string }[];
  repeat_axes: {direction:'horizontal'|'vertical';repeat_fraction:number;confidence:number}[];
  pattern_hint: 'check-or-plaid'|'stripes'|'undetermined';
  stripes: null | {
    direction: 'horizontal' | 'vertical';
    /** How many full stripe repeats fit across the garment (top to bottom for horizontal). */
    repeats_across_garment: number;
    /** One repeat as a fraction of the garment's height (horizontal) or width (vertical). */
    repeat_fraction: number;
    /** The two alternating colours: the darker band and the lighter band. */
    dark: string; light: string;
    /** Share of each repeat taken by the darker band (0.5 = even stripes). */
    dark_band_share: number;
    /** 0–1: how clear the repeat is. Under ~0.35 treat it as a guess. */
    confidence: number;
  };
};

const SIZE = 480;

/** fine keeps the colours of small prints, which are a tiny share of a picture of the whole garment. */
export async function analyseReference(src: string, fine = false): Promise<ReferenceAnalysis> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const scale = Math.min(1, SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale)), h = Math.max(8, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This image could not be read.');
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const px = (x: number, y: number): RGB => { const i = (y * w + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3];

  // Backdrop: the median colour of the outer border.
  const border: RGB[] = [];
  const edge = Math.max(1, Math.round(Math.min(w, h) * 0.04));
  for (let x = 0; x < w; x++) for (let k = 0; k < edge; k++) { border.push(px(x, k), px(x, h - 1 - k)); }
  for (let y = 0; y < h; y++) for (let k = 0; k < edge; k++) { border.push(px(k, y), px(w - 1 - k, y)); }
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  const bg: RGB = [0, 1, 2].map(c => median(border.map(p => p[c]))) as RGB;
  const bgHex = rgbToHex(bg), bgLab = rgbToOklab(bg);
  const labDist = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Garment mask: grow the backdrop in from the edges through smooth, backdrop-like pixels (this follows soft
  // shadows and vignettes), then everything the backdrop didn't reach is the garment.
  // On a softened copy, so backdrop grain (concrete, paper, JPEG noise) doesn't stop the fill.
  const blurred = new Float32Array(w * h * 3), radius = Math.max(1, Math.round(Math.min(w, h) / 90));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy)), p = px(xx, yy);
      r += p[0]; g += p[1]; b += p[2]; n++;
    }
    blurred.set([r / n, g / n, b / n], (y * w + x) * 3);
  }
  const labs = new Array<[number, number, number]>(w * h);
  for (let i = 0; i < w * h; i++) labs[i] = rgbToOklab([blurred[i * 3], blurred[i * 3 + 1], blurred[i * 3 + 2]]);
  const backdrop = new Uint8Array(w * h), queue: number[] = [];
  // Every edge pixel is backdrop (photos are framed with space around the garment), however dark the corners are.
  const seed = (i: number) => { if (!backdrop[i]) { backdrop[i] = 1; queue.push(i); } };
  // Seed the whole outer band, so a frame line or crop edge can't wall the backdrop off.
  for (let k = 0; k < edge; k++) {
    for (let x = 0; x < w; x++) { seed(k * w + x); seed((h - 1 - k) * w + x); }
    for (let y = 0; y < h; y++) { seed(y * w + k); seed(y * w + w - 1 - k); }
  }
  while (queue.length) {
    const i = queue.pop()!, x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (backdrop[j]) continue;
      if (labDist(labs[j], labs[i]) < 0.04 && labDist(labs[j], bgLab) < 0.25) { backdrop[j] = 1; queue.push(j); }
    }
  }
  const mask = new Uint8Array(w * h);
  let minX = w, minY = h, maxX = 0, maxY = 0, count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (backdrop[i] || alpha(x, y) < 128) continue;
    mask[i] = 1; count++;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (count < w * h * 0.02) { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1; mask.fill(1); }
  const boxW = maxX - minX + 1, boxH = maxY - minY + 1;

  // Garment colours: k-means in OKLab over masked pixels.
  const points: { rgb: RGB; lab: [number, number, number] }[] = [];
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) if (mask[y * w + x]) { const rgb = px(x, y); points.push({ rgb, lab: rgbToOklab(rgb) }); }
  const colours = fine ? kmeans(points, 14, .002) : kmeans(points, 5);

  // Stripes: luminance profiles through the middle of the garment, then autocorrelation.
  const lum = (p: RGB) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
  const profile = (horizontal: boolean) => {
    const out: number[] = [];
    const along = horizontal ? boxH : boxW, across = horizontal ? boxW : boxH;
    const from = Math.round(across * 0.3), to = Math.round(across * 0.7);
    for (let i = 0; i < along; i++) {
      let sum = 0, n = 0;
      for (let j = from; j < to; j++) {
        const x = horizontal ? minX + j : minX + i, y = horizontal ? minY + i : minY + j;
        if (!mask[y * w + x]) continue;
        sum += lum(px(x, y)); n++;
      }
      out.push(n ? sum / n : NaN);
    }
    // Fill gaps and remove slow shading so only the repeat is left.
    const filled = out.map((v, i) => Number.isNaN(v) ? (out.find((u, k) => k > i && !Number.isNaN(u)) ?? 0) : v);
    // Soften the yarn or weave texture (a pixel or two), keep the stripes, then remove slow shading.
    const fine = Math.max(1, Math.round(filled.length / 120));
    const soft = filled.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - fine); k <= Math.min(filled.length - 1, i + fine); k++) { s += filled[k]; n++; } return s / n; });
    const window = Math.max(3, Math.round(soft.length / 6));
    return soft.map((v, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - window); k <= Math.min(soft.length - 1, i + window); k++) { s += soft[k]; n++; } return v - s / n; });
  };
  const period = (signal: number[]) => {
    const n = signal.length, energy = signal.reduce((t, v) => t + v * v, 0) || 1;
    // Nothing finer than ~1/60 of the garment: that is texture, not a stripe.
    const from = Math.max(3, Math.round(n / 60)), to = Math.floor(n / 3), scores: number[] = [];
    for (let lag = 0; lag <= to; lag++) {
      if (lag < from) { scores.push(-1); continue; }
      let s = 0;
      for (let i = 0; i + lag < n; i++) s += signal[i] * signal[i + lag];
      scores.push(s / energy * n / (n - lag));
    }
    const top = Math.max(...scores);
    // Multiples of the true repeat score well too: take the first clear peak close to the best one.
    for (let lag = from; lag <= to; lag++) {
      const peak = scores[lag] >= (scores[lag - 1] ?? -1) && scores[lag] >= (scores[lag + 1] ?? -1);
      if (peak && scores[lag] >= top * 0.8) return { lag, score: scores[lag] };
    }
    return { lag: 0, score: 0 };
  };
  const rows = profile(true), cols = profile(false);
  // Band colours for one direction: each line's average colour, split into two groups (k-means, k = 2, in OKLab).
  const bands = (dir: 'horizontal' | 'vertical', signal: number[]) => {
    const across = dir === 'horizontal' ? boxW : boxH, lines: { rgb: RGB; lab: [number, number, number] }[] = [];
    signal.forEach((_, i) => {
      const sum = [0, 0, 0]; let n = 0;
      for (let j = Math.round(across * 0.35); j < Math.round(across * 0.65); j++) {
        const x = dir === 'horizontal' ? minX + j : minX + i, y = dir === 'horizontal' ? minY + i : minY + j;
        if (!mask[y * w + x]) continue;
        px(x, y).forEach((c, k) => sum[k] += c); n++;
      }
      if (n) { const rgb = sum.map(c => c / n) as RGB; lines.push({ rgb, lab: rgbToOklab(rgb) }); }
    });
    if (lines.length < 4) return null;
    const sorted = [...lines].sort((p, q) => p.lab[0] - q.lab[0]);
    let centres = [sorted[Math.floor(sorted.length * 0.15)].lab, sorted[Math.floor(sorted.length * 0.85)].lab];
    let groups: number[][] = [[], []];
    for (let round = 0; round < 10; round++) {
      groups = [[], []];
      lines.forEach((line, i) => groups[labDist(line.lab, centres[0]) <= labDist(line.lab, centres[1]) ? 0 : 1].push(i));
      centres = groups.map((g, k) => g.length ? [0, 1, 2].map(j => g.reduce((t, i) => t + lines[i].lab[j], 0) / g.length) as [number, number, number] : centres[k]);
    }
    const mean = (g: number[]) => rgbToHex([0, 1, 2].map(j => g.reduce((t, i) => t + lines[i].rgb[j], 0) / Math.max(1, g.length)) as RGB);
    const [dark, light] = centres[0][0] <= centres[1][0] ? [0, 1] : [1, 0];
    const darkHex = mean(groups[dark]), lightHex = mean(groups[light]);
    return { darkHex, lightHex, share: groups[dark].length / lines.length, contrast: deltaE(darkHex, lightHex) };
  };
  const options = ([['horizontal', rows, boxH], ['vertical', cols, boxW]] as const).map(([dir, signal, length]) => {
    const found = period(signal);
    const band = found.lag ? bands(dir, signal) : null;
    // Stripes change colour; knit or weave texture mostly changes brightness. Weigh the repeat by the colour gap between bands.
    return { dir, length, ...found, band, weight: found.lag && band ? found.score * Math.min(1, band.contrast / 12) : 0 };
  }).sort((p, q) => q.weight - p.weight);
  const pick = options[0];
  let stripes: ReferenceAnalysis['stripes'] = null;
  if (pick.band && pick.score > 0.2 && pick.band.contrast > 4) stripes = {
    direction: pick.dir,
    repeats_across_garment: round(pick.length / pick.lag, 1),
    repeat_fraction: round(pick.lag / pick.length, 3),
    dark: pick.band.darkHex, light: pick.band.lightHex,
    dark_band_share: round(pick.band.share, 2),
    confidence: round(Math.min(1, pick.weight), 2),
  };

  return {
    image: { width: img.naturalWidth, height: img.naturalHeight },
    background: bgHex,
    garment_box: { x: round(minX / w, 3), y: round(minY / h, 3), width: round(boxW / w, 3), height: round(boxH / h, 3) },
    colours,
    regions: ([['upper',0,.28],['body',.28,.75],['lower',.75,1]] as const).map(([region,from,to])=>{
      const sample=[];for(let y=minY+Math.floor(boxH*from);y<minY+Math.floor(boxH*to);y++)for(let x=minX;x<=maxX;x++)if(mask[y*w+x]){const rgb=px(x,y);sample.push({rgb,lab:rgbToOklab(rgb)});}
      return {region,colours:kmeans(sample,4),confidence:'approximate' as const,note:'Spatial region only; not a semantic body, hood or sleeve segmentation. Verify against the photo.'};
    }),
    repeat_axes: options.filter(o=>o.lag&&o.weight>.25).map(o=>({direction:o.dir,repeat_fraction:round(o.lag/o.length,3),confidence:round(Math.min(1,o.weight),2)})),
    pattern_hint: options.filter(o=>o.lag&&o.weight>.35).length===2?'check-or-plaid':stripes?'stripes':'undetermined',
    stripes,
  };
}

function kmeans(points: { rgb: RGB; lab: [number, number, number] }[], count: number, least = .03) {
  if (!points.length) return [];
  const step = Math.max(1, Math.floor(points.length / 6000)), sample = points.filter((_, i) => i % step === 0);
  const k = Math.min(count + 2, sample.length);
  const centres: [number, number, number][] = [sample[0].lab];
  while (centres.length < k) {
    let far = sample[0].lab, farD = -1;
    for (const p of sample) { const d = Math.min(...centres.map(c => Math.hypot(c[0] - p.lab[0], c[1] - p.lab[1], c[2] - p.lab[2]))); if (d > farD) { farD = d; far = p.lab; } }
    centres.push(far);
  }
  let groups: number[][] = [];
  for (let round = 0; round < 12; round++) {
    groups = centres.map(() => []);
    sample.forEach((p, i) => {
      let bi = 0, bd = Infinity;
      centres.forEach((c, ci) => { const d = Math.hypot(c[0] - p.lab[0], c[1] - p.lab[1], c[2] - p.lab[2]); if (d < bd) { bd = d; bi = ci; } });
      groups[bi].push(i);
    });
    groups.forEach((g, ci) => { if (g.length) centres[ci] = [0, 1, 2].map(j => g.reduce((t, i) => t + sample[i].lab[j], 0) / g.length) as [number, number, number]; });
  }
  const swatches = groups.flatMap((g, ci) => g.length ? [{
    hex: rgbToHex([0, 1, 2].map(j => g.reduce((t, i) => t + sample[i].rgb[j], 0) / g.length) as RGB),
    share: g.length / sample.length, lightness: round(centres[ci][0], 2),
  }] : []);
  const merged: typeof swatches = [];
  for (const s of swatches.sort((a, b) => b.share - a.share)) {
    const twin = merged.find(m => deltaE(m.hex, s.hex) < 6);
    if (twin) twin.share += s.share; else merged.push({ ...s });
  }
  return merged.filter(m => m.share > least).slice(0, count).map(m => ({ ...m, share: round(m.share, least < .01 ? 4 : 2) }));
}

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** Diagnostic comparison, never a promise of perceptual or semantic equivalence. */
export function compareReferenceAnalyses(reference:ReferenceAnalysis, design:ReferenceAnalysis){
  const nearest=(a:ReferenceAnalysis,b:ReferenceAnalysis)=>a.colours.reduce((sum,c)=>sum+c.share*Math.min(100,...b.colours.map(d=>deltaE(c.hex,d.hex))),0)/Math.max(.01,a.colours.reduce((sum,c)=>sum+c.share,0));
  const colour_distance=round((nearest(reference,design)+nearest(design,reference))/2,2);
  const repeats=reference.repeat_axes.map(axis=>{const match=design.repeat_axes.find(d=>d.direction===axis.direction);return {direction:axis.direction,relative_period_error:match?round(Math.abs(match.repeat_fraction-axis.repeat_fraction)/axis.repeat_fraction,3):null};});
  const missing_reference_colours=reference.colours.filter(c=>c.share>=.08).map(c=>({...c,nearest_distance:round(Math.min(100,...design.colours.map(d=>deltaE(c.hex,d.hex))),2)})).filter(c=>c.nearest_distance>18);
  return {colour_distance,colour_score:Math.max(0,round(100-colour_distance*2,1)),missing_reference_colours,status:missing_reference_colours.length?'needs-correction':'not-verified',repeats,limitations:'Approximate background-mask colour and repeat diagnostics only. A missing colour is a review flag, not semantic proof. No flags does not verify silhouette, text, trademarks, artwork placement or production readiness.'};
}
