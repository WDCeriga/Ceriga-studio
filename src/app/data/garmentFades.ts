import type { GarmentView } from './garmentView';

/*
 * Placed fade looks. Each one is its own layer on the garment: it has a box that can be dragged,
 * resized and turned, and it stays editable. They sit on top of the overall wash and work without one.
 * All sizes are fractions of the garment's bounds, so a fade keeps its place when the fit changes.
 */
export type FadeLook = 'sun' | 'dip' | 'tiedye' | 'splatter' | 'spray' | 'tint' | 'sanded' | 'crease' | 'whiskers';
export type FadePattern = 'spiral' | 'rings' | 'stripes' | 'vee' | 'crumple';
/** `colours`: a hex, 'natural' (the fabric's own faded tone) or 'fabric' (left undyed). Empty means natural. */
export type GarmentFade = {
  id: string; look: FadeLook; view: GarmentView | 'both';
  x: number; y: number; width: number; height: number; rotation: number;
  strength: number; softness: number; detail: number; seed: number;
  colours?: string[]; pattern?: FadePattern; mirror?: boolean; hidden?: boolean; parts?: string[];
};
export type FadeBounds = { minX: number; minY: number; maxX: number; maxY: number };

export const FADE_PATTERNS: Record<FadePattern, string> = { spiral: 'Spiral', rings: 'Bullseye', stripes: 'Stripes', vee: 'Chevron', crumple: 'Crumple' };

/** `make` is how a factory produces it; `detailLabel` names what the detail control changes for this look. */
export const FADE_LOOKS: Record<FadeLook, { name: string; hint: string; make: string; softnessLabel: string; detailLabel: string }> = {
  sun: { name: 'Sun fade', hint: 'Bleached by the sun, strongest in the middle', make: 'Potassium permanganate or ozone spray, blended by hand, then neutralised and washed', softnessLabel: 'Edge blend', detailLabel: 'Unevenness' },
  dip: { name: 'Dip dye', hint: 'Colour or bleach rising from one end', make: 'Finished garment dipped to the marked line and lifted slowly to blend', softnessLabel: 'Blend height', detailLabel: 'Uneven dye line' },
  tiedye: { name: 'Tie dye', hint: 'Spiral, bullseye, stripes, chevron or crumple', make: 'Garment folded and tied by hand, dyed section by section with reactive dye, then fixed and washed. Needs cotton or another plant fibre: polyester stays pale. Every piece differs slightly', softnessLabel: 'Dye bleed', detailLabel: 'Pattern size' },
  splatter: { name: 'Bleach splatter', hint: 'Drops and flicks of bleach or dye', make: 'Discharge or pigment flicked on by hand, then neutralised and washed. Every piece differs slightly', softnessLabel: 'Soak-in', detailLabel: 'Number of drops' },
  spray: { name: 'Spray fade', hint: 'An airbrushed cloud with a fine grain', make: 'Spray gun, pigment or discharge, cured and washed', softnessLabel: 'Edge blend', detailLabel: 'Grain' },
  tint: { name: 'Dirty tint', hint: 'A brown, dusty cast, like years of wear', make: 'Tint bath or local pigment spray after washing', softnessLabel: 'Edge blend', detailLabel: 'Patchiness' },
  sanded: { name: 'Sanded wear', hint: 'Rubbed thin where the fabric gets used', make: 'Hand sanding or laser before washing', softnessLabel: 'Edge blend', detailLabel: 'Roughness' },
  crease: { name: 'Crease marks', hint: 'Pale veins from being washed scrunched up', make: 'Garment twisted or netted before the wash to hold the creases', softnessLabel: 'Edge blend', detailLabel: 'Number of creases' },
  whiskers: { name: 'Whiskers', hint: 'Fine lines where fabric folds at the hip or elbow', make: 'Laser or hand sanding over a whisker template before washing', softnessLabel: 'Line blur', detailLabel: 'Number of lines' },
};

const looks = Object.keys(FADE_LOOKS) as FadeLook[];
const START: Record<FadeLook, Partial<GarmentFade>> = {
  sun: { x: .5, y: .3, width: .62, height: .46, strength: 70, softness: 80, detail: 35 },
  dip: { x: .5, y: .72, width: .9, height: .34, strength: 90, softness: 60, detail: 40 },
  tiedye: { x: .5, y: .5, width: .8, height: .8, strength: 92, softness: 35, detail: 50, pattern: 'spiral', colours: ['#e4572e', '#f3b61f', '#2e86ab', '#7b4fa3'] },
  splatter: { x: .5, y: .5, width: .7, height: .7, strength: 85, softness: 35, detail: 50 },
  spray: { x: .5, y: .45, width: .5, height: .32, strength: 75, softness: 70, detail: 50 },
  tint: { x: .5, y: .5, width: 1.1, height: 1.1, strength: 45, softness: 40, detail: 60 },
  sanded: { x: .5, y: .45, width: .4, height: .42, strength: 65, softness: 75, detail: 55 },
  crease: { x: .5, y: .5, width: 1.1, height: 1.1, strength: 65, softness: 30, detail: 50 },
  whiskers: { x: .36, y: .2, width: .24, height: .16, strength: 80, softness: 40, detail: 45, mirror: true },
};

export function newFade(look: FadeLook, view: GarmentFade['view'], seed = 17, patch: Partial<GarmentFade> = {}): GarmentFade {
  const whole = look === 'tint' || look === 'crease' || look === 'dip' || look === 'tiedye';
  return { id: crypto.randomUUID(), look, view: whole ? 'both' : view, x: .5, y: .5, width: .5, height: .5, rotation: 0,
    strength: 70, softness: 60, detail: 50, seed, ...structuredClone(START[look]), ...patch };
}

const number = (value: unknown, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value as number)) : fallback;
const hexOk = (value: unknown): value is string => typeof value === 'string' && (/^#[\da-f]{6}$/i.test(value) || value === 'natural' || value === 'fabric');
/** Saved or AI-written fades, made safe to draw. */
export function normaliseFades(value: unknown): GarmentFade[] {
  if (!Array.isArray(value)) return [];
  return value.filter(item => item && looks.includes(item.look)).slice(0, 24).map((item, index) => ({
    id: typeof item.id === 'string' && /^[\w-]{1,64}$/.test(item.id) ? item.id : `fade-${index}`, look: item.look as FadeLook,
    view: item.view === 'back' || item.view === 'both' ? item.view : 'front',
    x: number(item.x, -.5, 1.5, .5), y: number(item.y, -.5, 1.5, .5), width: number(item.width, .03, 3, .5), height: number(item.height, .03, 3, .5),
    rotation: number(item.rotation, -360, 360, 0), strength: number(item.strength, 0, 100, 70), softness: number(item.softness, 0, 100, 60),
    detail: number(item.detail, 0, 100, 50), seed: Math.round(number(item.seed, 0, 99999, 17)),
    ...(Array.isArray(item.colours) ? { colours: item.colours.filter(hexOk).slice(0, 6) } : {}),
    ...(item.look === 'tiedye' ? { pattern: item.pattern in FADE_PATTERNS ? item.pattern as FadePattern : 'spiral' } : {}),
    ...(item.mirror ? { mirror: true } : {}), ...(item.hidden ? { hidden: true } : {}),
    ...(Array.isArray(item.parts) && item.parts.length ? { parts: item.parts.filter((part: unknown) => typeof part === 'string') } : {}),
  }));
}

const rgb = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
export function mixHex(from: string, to: string, amount: number) {
  const a = rgb(from), b = rgb(to);
  return '#' + a.map((value, at) => Math.round(value + (b[at] - value) * amount).toString(16).padStart(2, '0')).join('');
}
/** Cotton thread that went through the wash with the garment. */
export const washedThread = (colour: string | undefined, amount = 0) => amount > 0 ? mixHex(/^#[\da-f]{6}$/i.test(colour ?? '') ? colour! : '#b0b0b0', '#e6dfd1', Math.min(100, amount) / 100 * .7) : colour;
/** What each look does to this fabric colour when no dye colour is chosen. */
export function naturalFadeTone(base: string, look: FadeLook): string {
  const colour = /^#[\da-f]{6}$/i.test(base) ? base : '#808080', [r, g, b] = rgb(colour);
  const light = (r * .3 + g * .59 + b * .11) / 255, spread = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  if (look === 'tint') return mixHex(colour, '#8b6a3e', .62);
  // Black and charcoal are built from several dyes: bleach takes the blue first and leaves rust.
  if (look === 'splatter') return light > .74 ? mixHex(colour, '#a9763f', .62) : light < .35 && spread < .16 ? '#bd8660' : mixHex(colour, '#f6ecdc', .8);
  // There is no dye to lose on white and cream: age shows as a warm, tea-coloured tone instead.
  if (light > .74) return mixHex(colour, '#a98352', { sun: .42, dip: .66, tiedye: .7, spray: .5, sanded: .36, crease: .34, whiskers: .4 }[look]);
  const amount = { sun: .62, dip: .8, tiedye: .82, spray: .7, sanded: .5, crease: .46, whiskers: .6 }[look];
  return mixHex(colour, '#f0e9dc', amount);
}

function randomFrom(seed: number) {
  let state = (seed * 2654435761 + 12345) >>> 0;
  return () => { state = (Math.imul(state ^ (state >>> 15), 2246822519) + 1013904223) >>> 0; return ((state ^ (state >>> 13)) >>> 0) / 4294967296; };
}
const n = (value: number) => Math.round(value * 10) / 10;
const points = (list: [number, number][]) => 'M' + list.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z';

/** The shapes of a tie dye, before the dye bleeds. */
function tiedyeShapes(fade: GarmentFade, width: number, height: number, paint: string[], resist: string) {
  const random = randomFrom(fade.seed), size = Math.max(width, height) * .5, out: string[] = [], lines: string[] = [];
  const reach = 2.4, detail = fade.detail / 100;
  const sx = width / (2 * size), sy = height / (2 * size);
  const at = (radius: number, angle: number): [number, number] => [Math.cos(angle) * radius * size * sx, Math.sin(angle) * radius * size * sy];
  const shape = (d: string, colour: string) => { if (colour) out.push(`<path d="${d}" fill="${colour}"/>`); };
  if (fade.pattern === 'rings') {
    const step = .1 + detail * .2, count = Math.ceil(reach / step);
    for (let ring = count; ring > 0; ring--) {
      const circle = Array.from({ length: 72 }, (_, i) => at(ring * step * (1 + Math.sin(i / 72 * Math.PI * 2 * 7 + ring) * .035), i / 72 * Math.PI * 2));
      out.push(`<path d="${points(circle)}" fill="${paint[ring % paint.length] || 'var(--fade-fabric)'}"/>`);
      lines.push(points(circle));
    }
  } else if (fade.pattern === 'stripes' || fade.pattern === 'vee') {
    const step = (.1 + detail * .22) * height * .5, across = Math.max(width, 2400), count = Math.ceil(2600 / step), drop = fade.pattern === 'vee' ? .55 : 0;
    for (let band = -count; band <= count; band++) {
      const top = band * step, bottom = top + step;
      const d = points([[-across, top - across * drop], [0, top], [across, top - across * drop], [across, bottom - across * drop], [0, bottom], [-across, bottom - across * drop]]);
      shape(d, paint[((band % paint.length) + paint.length) % paint.length]);
      lines.push(`M${n(-across)} ${n(top - across * drop)}L0 ${n(top)}L${n(across)} ${n(top - across * drop)}`);
    }
  } else if (fade.pattern === 'crumple') {
    const blob = size * (.09 + detail * .22), count = Math.round(150 / (.35 + detail));
    for (let i = 0; i < count; i++) {
      const cx = (random() * 2 - 1) * size * 1.7 * Math.max(.6, sx), cy = (random() * 2 - 1) * size * 1.7 * Math.max(.6, sy), radius = blob * (.45 + random()), turn = random() * 6.28;
      shape(points(Array.from({ length: 11 }, (_, k) => { const r = radius * (.55 + random() * .75), a = turn + k / 11 * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number]; })), paint[i % paint.length]);
    }
  } else {
    const arms = Math.max(paint.length, Math.round((18 - detail * 12) / paint.length) * paint.length), swirl = 5.2;
    const arm = (offset: number, back: boolean) => Array.from({ length: 46 }, (_, i) => { const t = (back ? 45 - i : i) / 45, radius = t * reach; return at(radius, offset + swirl * Math.pow(radius, .72)); });
    for (let k = 0; k < arms; k++) {
      const wobble = (random() - .5) * .9 / arms, from = (k + wobble) / arms * Math.PI * 2, to = (k + 1.04) / arms * Math.PI * 2;
      shape(points([...arm(from, false), ...arm(to, true)]), paint[k % paint.length]);
      lines.push('M' + arm(from, false).map(([x, y]) => `${n(x)} ${n(y)}`).join('L'));
    }
  }
  // Where the cloth was folded or tied, the dye never reached.
  const line = size * (.012 + (100 - fade.softness) / 100 * .03);
  return `<g>${out.join('')}</g>${lines.length ? `<path d="${lines.join('')}" fill="none" stroke="${resist}" stroke-width="${n(line)}" stroke-opacity=".75"/>` : ''}`;
}

function splatterShapes(fade: GarmentFade, width: number, height: number, paint: string[], halo: (colour: string) => string) {
  const random = randomFrom(fade.seed), unit = Math.min(width, height), count = Math.round(14 + fade.detail * 1.5);
  const under: string[] = [], over: string[] = [], soak = .18 + fade.softness / 100 * .75;
  const drop = (cx: number, cy: number, radius: number, angle: number, stretch: number, colour: string) => {
    if (!colour) return;
    const blob = (grow: number) => points(Array.from({ length: 20 }, (_, k) => {
      const a = k / 20 * Math.PI * 2, r = radius * grow * (.93 + random() * .14), x = Math.cos(a) * r * stretch, y = Math.sin(a) * r;
      return [cx + x * Math.cos(angle) - y * Math.sin(angle), cy + x * Math.sin(angle) + y * Math.cos(angle)] as [number, number];
    }));
    under.push(`<path d="${blob(1 + soak)}" fill="${halo(colour)}" fill-opacity=".62"/>`);
    over.push(`<path d="${blob(1)}" fill="${colour}"/>`);
  };
  for (let i = 0; i < count; i++) {
    // Most of a flick lands as small drops, with a few big splashes that run into each other.
    const big = random(), radius = unit * (.0035 + Math.pow(big, 7) * .046 + random() * .006);
    const spin = random() * Math.PI * 2, far = Math.sqrt(random()) * .5, cx = Math.cos(spin) * far * width, cy = Math.sin(spin) * far * height;
    const angle = random() * Math.PI * 2, colour = paint[Math.floor(random() * paint.length)];
    drop(cx, cy, radius, angle, radius < unit * .012 && random() > .7 ? 1.6 + random() * 1.6 : 1 + random() * .25, colour);
    if (big < .8) continue;
    for (let s = 0; s < 3; s++) { const a = random() * 6.28, lobe = radius * (.35 + random() * .4); drop(cx + Math.cos(a) * radius * .85, cy + Math.sin(a) * radius * .85, lobe, a, 1.1, colour); }
    // A tail of droplets thrown on past the splash, each smaller than the last.
    for (let s = 1; s < 7; s++) { const a = angle + (random() - .5) * .7, r = radius * (1.3 + s * (.55 + random() * .3)); drop(cx + Math.cos(a) * r, cy + Math.sin(a) * r, radius * (.34 - s * .04) * (.5 + random() * .6), a, 1.3, colour); }
  }
  return `<g>${under.join('')}</g><g>${over.join('')}</g>`;
}

function whiskerShapes(fade: GarmentFade, width: number, height: number) {
  const random = randomFrom(fade.seed), count = Math.round(3 + fade.detail / 100 * 9), out: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? .5 : i / (count - 1), y0 = (t - .5) * height, y1 = (t - .5) * height * .55 + height * .1;
    const from = -width * (.5 - random() * .08), to = width * (.12 + random() * .38), thick = height / count * (.26 + random() * .22), bow = height * (.05 + random() * .09);
    const mid = (from + to) / 2;
    out.push(`<path d="M${n(from)} ${n(y0 - thick)}Q${n(mid)} ${n((y0 + y1) / 2 + bow - thick)} ${n(to)} ${n(y1)}Q${n(mid)} ${n((y0 + y1) / 2 + bow + thick)} ${n(from)} ${n(y0 + thick)}Z" fill="#fff" fill-opacity="${n(.65 + random() * .35)}"/>`);
  }
  return out.join('');
}

/** The noise a look is broken up with, as alpha. */
const noise = (frequency: string, octaves: number, seed: number, slope: number, middle: number, result: string) =>
  `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}" stitchTiles="noStitch"/><feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .5 .5 0 0 0"/><feComponentTransfer result="${result}"><feFuncA type="linear" slope="${slope}" intercept="${middle - slope * .5}"/></feComponentTransfer>`;

/** One placed fade as SVG in the garment's own space. Drag and resize only change the transform of `data-fade-shape`. */
export function fadeMarkup(fade: GarmentFade, base: string, bounds: FadeBounds, region: FadeBounds, prefix: string, placement = ''): { defs: string; body: string } {
  const garmentWidth = bounds.maxX - bounds.minX, garmentHeight = bounds.maxY - bounds.minY;
  const width = fade.width * garmentWidth, height = fade.height * garmentHeight, unit = Math.min(garmentWidth, garmentHeight);
  const key = `${prefix}-${fade.id}`.replace(/[^\w-]/g, ''), soft = fade.softness / 100, detail = fade.detail / 100, seed = fade.seed % 9973;
  const natural = naturalFadeTone(base, fade.look);
  const resolve = (colour: string) => colour === 'natural' ? natural : colour === 'fabric' ? '' : colour;
  const chosen = (fade.colours?.length ? fade.colours : ['natural']).map(resolve);
  const colour = chosen.find(Boolean) ?? natural;
  const area = `filterUnits="userSpaceOnUse" x="${n(region.minX)}" y="${n(region.minY)}" width="${n(region.maxX - region.minX)}" height="${n(region.maxY - region.minY)}" color-interpolation-filters="sRGB"`;
  let shapes = '', gradient = '', filter = '';
  const ellipse = () => {
    const inner = (1 - soft) * .9, at = (t: number) => (inner + (1 - inner) * t).toFixed(3);
    gradient = `<radialGradient id="${key}-g"><stop offset="${at(0)}" stop-color="#fff"/><stop offset="${at(.3)}" stop-color="#fff" stop-opacity=".8"/><stop offset="${at(.55)}" stop-color="#fff" stop-opacity=".45"/><stop offset="${at(.8)}" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
    shapes = `<ellipse rx="${n(width / 2)}" ry="${n(height / 2)}" fill="url(#${key}-g)"/>`;
  };
  const paint = (alpha: string) => `<feFlood flood-color="${colour}"/><feComposite in2="${alpha}" operator="in"/>`;
  // alpha = shape x (1 - amount + amount x noise)
  const broken = (amount: number, source = 'SourceAlpha') => `<feComposite in="${source}" in2="n" operator="arithmetic" k1="${n(amount * 100) / 100}" k2="${n((1 - amount) * 100) / 100}" k3="0" k4="0" result="a"/>`;
  switch (fade.look) {
    case 'sun': ellipse(); filter = noise('.006 .008', 4, seed, 2.4, .62, 'n') + broken(.25 + detail * .6) + paint('a'); break;
    case 'tint': ellipse(); filter = noise('.009', 5, seed, 3.4, .5, 'n') + broken(.3 + detail * .7) + paint('a'); break;
    case 'spray': ellipse(); filter = noise('.19', 3, seed, 2 + detail * 3.5, .62, 'n')
      + `<feComposite in="SourceAlpha" in2="n" operator="arithmetic" k1="${(.35 + detail * .95).toFixed(2)}" k2="${(.75 - detail * .6).toFixed(2)}" k3="0" k4="0" result="a"/>` + paint('a'); break;
    case 'sanded': ellipse(); filter = noise('.075 .022', 4, seed, 2.8, .58, 'n') + broken(.2 + detail * .6)
      + `<feComposite in="a" in2="n" operator="arithmetic" k1=".3" k2=".9" k3="0" k4="0" result="a"/>` + paint('a'); break;
    case 'crease': {
      ellipse();
      const fine = .0032 + detail * .0075;
      // Veins are the thin band where the noise crosses its middle value.
      const veins = (frequency: number, at: number, result: string, edge: string) => `<feTurbulence type="fractalNoise" baseFrequency="${frequency} ${frequency * 1.25}" numOctaves="3" seed="${at}"/><feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0"/><feComponentTransfer result="${result}"><feFuncA type="table" tableValues="${edge}"/></feComponentTransfer>`;
      filter = veins(fine, seed, 'v1', '0 0 0 0 .04 .12 .3 .95 .3 .12 .04 0 0 0 0') + veins(fine * 2.3, seed + 31, 'v2', '0 0 0 0 0 .05 .16 .6 .16 .05 0 0 0 0 0')
        + `<feComposite in="v1" in2="v2" operator="arithmetic" k1="0" k2="1" k3=".7" k4=".06" result="v"/><feComposite in="SourceAlpha" in2="v" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="a"/>` + paint('a');
      break;
    }
    case 'whiskers': shapes = whiskerShapes(fade, width, height);
      filter = `<feGaussianBlur in="SourceAlpha" stdDeviation="${n(1.5 + soft * height * .05)}" result="s"/>` + noise('.1 .03', 3, seed, 2.6, .6, 'n') + broken(.5, 's') + paint('a'); break;
    case 'dip': {
      const far = 4200;
      gradient = `<linearGradient id="${key}-g" gradientUnits="userSpaceOnUse" x1="0" y1="${n(-height / 2)}" x2="0" y2="${n(height / 2)}"><stop offset="${n((1 - soft) * 4.5) / 10}" stop-color="#fff" stop-opacity="0"/><stop offset="${n(.5 * 100) / 100}" stop-color="#fff" stop-opacity=".45"/><stop offset="${n((.55 + soft * .45) * 100) / 100}" stop-color="#fff"/></linearGradient>`;
      shapes = `<rect x="${-far}" y="${n(-height / 2)}" width="${far * 2}" height="${far}" fill="url(#${key}-g)"/>`;
      filter = `<feTurbulence type="fractalNoise" baseFrequency=".006 .0035" numOctaves="4" seed="${seed}" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="${n(10 + detail * unit * .22)}" xChannelSelector="R" yChannelSelector="G" result="d"/><feColorMatrix in="d" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="s"/>`
        + noise('.012', 4, seed + 7, 2, .75, 'n') + broken(.3, 's') + paint('a');
      break;
    }
    case 'splatter':
      shapes = splatterShapes(fade, width, height, chosen, drop => mixHex(drop, /^#[\da-f]{6}$/i.test(base) ? base : '#808080', .5));
      filter = `<feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="2" seed="${seed}" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="${n(unit * .016)}" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="${n(1.2 + soft * 3.6)}"/>`;
      break;
    case 'tiedye': {
      const fabric = /^#[\da-f]{6}$/i.test(base) ? base : '#808080';
      // Undyed folds show the cloth; on dark cloth the tie is bleached first.
      const pale = mixHex(fabric, '#fbf7ee', .78);
      shapes = tiedyeShapes(fade, width, height, chosen, pale).replaceAll('var(--fade-fabric)', fabric);
      filter = `<feTurbulence type="fractalNoise" baseFrequency=".0075" numOctaves="3" seed="${seed}" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="${n(unit * (.05 + soft * .13))}" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="${n(2.5 + soft * 11)}" result="d"/>`
        + noise('.014', 4, seed + 3, 1.5, .93, 'n') + `<feComposite in="d" in2="n" operator="in"/>`;
      break;
    }
  }
  const place = (x: number, rotation: number, flip: boolean) => `<g data-fade-shape="${fade.id}"${flip ? ' data-fade-mirror="true"' : ''} transform="${fadeTransform({ ...fade, x, rotation }, bounds, width, height, flip)}">${shapes}</g>`;
  const body = `<g data-fade="${fade.id}" opacity="${fade.strength / 100}"><g filter="url(#${key}-f)"><g transform="${placement}">${place(fade.x, fade.rotation, false)}${fade.mirror ? place(1 - fade.x, -fade.rotation, true) : ''}</g></g></g>`;
  return { defs: `${gradient}<filter id="${key}-f" ${area}>${filter}</filter>`, body };
}

/** Placement of a fade drawn at `drawnWidth` x `drawnHeight`; resizing live scales what is already drawn. */
export function fadeTransform(fade: Pick<GarmentFade, 'x' | 'y' | 'width' | 'height' | 'rotation'>, bounds: FadeBounds, drawnWidth: number, drawnHeight: number, flip = false) {
  const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
  const sx = fade.width * width / (drawnWidth || 1) * (flip ? -1 : 1), sy = fade.height * height / (drawnHeight || 1);
  return `translate(${n(bounds.minX + fade.x * width)} ${n(bounds.minY + fade.y * height)}) rotate(${n(fade.rotation)})${sx === 1 && sy === 1 ? '' : ` scale(${sx.toFixed(4)} ${sy.toFixed(4)})`}`;
}

export const visibleFades = (fades: GarmentFade[] | undefined, view: GarmentView, region?: string) =>
  (fades ?? []).filter(fade => !fade.hidden && fade.strength > 0 && (fade.view === view || fade.view === 'both') && (!fade.parts?.length || region === undefined || fade.parts.includes(region)));

const place = (value: number, low: string, middle: string, high: string) => value < .36 ? low : value > .64 ? high : middle;
/** Each fade in words and sizes a factory can work from. `widthCm`: the garment's flat width across its bounds, when known. */
export function fadeSpecification(fade: GarmentFade, size?: { widthCm: number; heightCm: number }, partName: (id: string) => string = id => id): { label: string; value: string } {
  const look = FADE_LOOKS[fade.look], colours = (fade.colours?.length ? fade.colours : ['natural']).filter(colour => colour !== 'fabric');
  const where = fade.look === 'dip' ? `line starts ${Math.round((fade.y - fade.height / 2) * 100)}% down from the top, full colour by ${Math.round(Math.min(1, fade.y + fade.height / 2) * 100)}%`
    : fade.width > .95 && fade.height > .95 ? 'whole garment'
    : `centred ${place(fade.y, 'upper', 'mid', 'lower')} ${place(fade.x, 'left', 'centre', 'right')}${fade.mirror ? ', mirrored on the other side' : ''}`;
  // Without a real size, a share of the garment still tells the factory how big it is on every size.
  const measured = (fade.width > .95 && fade.height > .95) || fade.look === 'dip' ? '' : size ? `, about ${Math.round(fade.width * size.widthCm)} × ${Math.round(fade.height * size.heightCm)} cm` : `, ${Math.round(fade.width * 100)}% of the garment's width × ${Math.round(fade.height * 100)}% of its height laid flat${fade.rotation ? `, turned ${Math.round(Math.abs(fade.rotation))}° ${fade.rotation > 0 ? 'clockwise' : 'anticlockwise'}` : ''}`;
  const strength = fade.strength < 35 ? 'light' : fade.strength < 70 ? 'medium' : 'strong';
  const tone = colours.every(colour => colour === 'natural') ? fade.look === 'tint' ? 'brown tint' : 'faded tone of the fabric colour' : `colour ${colours.map(colour => colour === 'natural' ? 'faded fabric tone' : colour.toUpperCase()).join(', ')}`;
  return { label: fade.look === 'tiedye' ? `${look.name}, ${FADE_PATTERNS[fade.pattern ?? 'spiral'].toLowerCase()}` : look.name,
    value: `${fade.view === 'both' ? 'Front and back' : fade.view === 'front' ? 'Front' : 'Back'}, ${where}${measured}${fade.parts?.length ? `, on ${fade.parts.map(partName).join(', ')} only` : ''}. ${strength[0].toUpperCase() + strength.slice(1)}, ${tone}. ${look.make}. Approve on a sample first.` };
}
