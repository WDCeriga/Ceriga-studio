/**
 * Print films: one black film per ink, at true size, with registration marks.
 * Everything here works on plain arrays, so it runs in a worker and in tests.
 */
import { applyImageFilter } from './imageFilters';
import { crc32 } from './techPack/zip';

export type FilmMode = 'solid' | 'dots' | 'soft';
export type FilmSettings = { mode: FilmMode; /** Dots per inch across the screen, such as 45. */ lines: number; angle: number; /** How far lighter inks slip under darker ones, in millimetres, so a small shift on press leaves no gap. */ trap?: number };
/** How much of each pixel an ink covers, 0–255. */
export type Plate = { name: string; colour: string; base?: boolean; cover: Uint8Array };
export type Sheet = { width: number; height: number; /** Printed width in millimetres. */ widthMm: number };

export const DEFAULT_FILM: FilmSettings = { mode: 'solid', lines: 45, angle: 22.5 };
/** iPad draws at most 16.7 million pixels in one picture. */
const MAX_PIXELS = 16_000_000, MAX_DPI = 600;
export const filmDpi = (widthMm: number, heightMm: number) => Math.floor(Math.min(MAX_DPI, Math.sqrt(MAX_PIXELS / Math.max(1, widthMm * heightMm)) * 25.4));
export const sheetDpi = (sheet: Sheet) => sheet.width / sheet.widthMm * 25.4;

/** The area holding ink, or null when the picture is empty. */
export function inkBox(data: Uint8ClampedArray, width: number, height: number) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 8) {
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export function alphaCover(data: Uint8ClampedArray) {
  const cover = new Uint8Array(data.length / 4);
  for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4 + 3];
  return cover;
}

/** Where one of the chosen colours prints. */
export const colourCover = (data: Uint8ClampedArray, width: number, height: number, colours: string[], index: number) =>
  alphaCover(applyImageFilter(data, width, height, { id: 'ink-layer', intensity: 100, plateColours: colours, plateIndex: index }));

/** White printed first: everything the inks cover, pulled in so it never shows at an edge. */
export function whiteBase(plates: Plate[], sheet: Sheet, chokeMm = .3): Plate {
  const { width, height } = sheet, cover = new Uint8Array(width * height), radius = Math.max(1, Math.round(chokeMm / sheet.widthMm * width));
  for (const plate of plates) for (let i = 0; i < cover.length; i++) if (plate.cover[i] > cover[i]) cover[i] = plate.cover[i];
  const row = new Uint8Array(width * height);
  const pull = (from: Uint8Array, to: Uint8Array, lineCount: number, length: number, step: number, lineStep: number) => {
    for (let line = 0; line < lineCount; line++) for (let at = 0; at < length; at++) {
      let low = 255;
      for (let k = at - radius; k <= at + radius && low; k++) { const value = k < 0 || k >= length ? 0 : from[line * lineStep + k * step]; if (value < low) low = value; }
      to[line * lineStep + at * step] = low;
    }
  };
  pull(cover, row, height, width, 1, width); pull(row, cover, width, height, width, 1);
  return { name: 'White base', colour: '#ffffff', base: true, cover };
}

const lightness = (hex: string) => { const value = parseInt(hex.slice(1), 16); return .2126 * (value >> 16) + .7152 * (value >> 8 & 255) + .0722 * (value & 255); };
/** Each ink grows a little, but only where a darker ink covers it, so the design looks the same and no gap can open. */
export function trapPlates(plates: Plate[], sheet: Sheet, mm: number): Plate[] {
  const reach = Math.min(12, Math.round(mm / sheet.widthMm * sheet.width)); if (reach < 1 || plates.filter(plate => !plate.base).length < 2) return plates;
  const { width, height } = sheet, order = plates.filter(plate => !plate.base).sort((a, b) => lightness(a.colour) - lightness(b.colour)), over = new Uint8Array(width * height), done = new Map<Plate, Plate>();
  for (const plate of order) {
    if (done.size) {
      // Only edge pixels under darker ink can change, so only they are followed. One pixel further each round.
      const now = plate.cover.slice(), near = (i: number) => { const x = i % width; let most = now[i]; if (x && now[i - 1] > most) most = now[i - 1]; if (x < width - 1 && now[i + 1] > most) most = now[i + 1]; if (i >= width && now[i - width] > most) most = now[i - width]; if (i < now.length - width && now[i + width] > most) most = now[i + width]; return most; };
      let edge: number[] = []; for (let i = 0; i < now.length; i++) if (over[i] > now[i] && near(i) > now[i]) edge.push(i);
      for (let step = 0; step < reach && edge.length; step++) {
        const values = edge.map(i => Math.min(near(i), over[i])), wave: number[] = []; edge.forEach((i, k) => { if (values[k] > now[i]) { now[i] = values[k]; wave.push(i); } });
        const following = new Set<number>(); for (const i of wave) { const x = i % width; for (const j of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (j >= 0 && j < now.length && over[j] > now[j]) following.add(j); } edge = [...following];
      }
      done.set(plate, { ...plate, cover: now });
    } else done.set(plate, plate);
    for (let i = 0; i < over.length; i++) if (plate.cover[i] > over[i]) over[i] = plate.cover[i];
  }
  return plates.map(plate => done.get(plate) ?? plate);
}

/** Thresholds for one round dot, ranked so a 30% tone prints as 30% ink. */
const CELL = 64;
let dot: Uint8Array | undefined;
function dotCell() {
  if (dot) return dot;
  const spots = Array.from({ length: CELL * CELL }, (_, i) => ({ i, value: Math.cos((i % CELL + .5) / CELL * 2 * Math.PI) + Math.cos((Math.floor(i / CELL) + .5) / CELL * 2 * Math.PI) })).sort((a, b) => b.value - a.value);
  dot = new Uint8Array(CELL * CELL);
  spots.forEach((spot, rank) => { dot![spot.i] = 1 + Math.floor(rank / spots.length * 254); });
  return dot;
}

/** The film itself: 255 where ink prints. Solid and dots are pure black and white; soft leaves the dots to the printer's software. */
export function exposeFilm(cover: Uint8Array, sheet: Sheet, film: FilmSettings): Uint8Array {
  if (film.mode === 'soft') return cover;
  const { width, height } = sheet, out = new Uint8Array(cover.length);
  if (film.mode === 'solid') { for (let i = 0; i < out.length; i++) out[i] = cover[i] >= 128 ? 255 : 0; return out; }
  const cell = dotCell(), per = Math.max(10, film.lines) / sheetDpi(sheet) * CELL, turn = film.angle * Math.PI / 180, cos = Math.cos(turn) * per, sin = Math.sin(turn) * per;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, value = cover[i];
    if (!value) continue;
    if (value >= 250) { out[i] = 255; continue; }
    const u = Math.floor(x * cos + y * sin) & CELL - 1, v = Math.floor(y * cos - x * sin) & CELL - 1;
    if (value >= cell[v * CELL + u]) out[i] = 255;
  }
  return out;
}

const channel = (colour: string, at: number) => parseInt(colour.slice(at, at + 2), 16) || 0;
/** The inks printed over each other on the garment colour, first plate at the bottom. */
export function proofPixels(plates: { colour: string; film: Uint8Array }[], width: number, height: number, ground?: string) {
  const out = new Uint8ClampedArray(width * height * 4), paint = ground ? [1, 3, 5].map(at => channel(ground, at)) : [0, 0, 0];
  for (let i = 0; i < out.length; i += 4) { out[i] = paint[0]; out[i + 1] = paint[1]; out[i + 2] = paint[2]; out[i + 3] = ground ? 255 : 0; }
  for (const plate of plates) {
    const ink = [1, 3, 5].map(at => channel(plate.colour, at));
    for (let p = 0; p < plate.film.length; p++) {
      const amount = plate.film[p] / 255; if (!amount) continue;
      const i = p * 4, under = out[i + 3] / 255, alpha = amount + under * (1 - amount);
      for (let c = 0; c < 3; c++) out[i + c] = (ink[c] * amount + out[i + c] * under * (1 - amount)) / alpha;
      out[i + 3] = alpha * 255;
    }
  }
  return out;
}

/* ── Files ───────────────────────────────────────────────── */
/** zlib data, as PNG and PDF both use. Stored uncompressed where the browser cannot compress. */
async function zlib(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const blocks = Math.max(1, Math.ceil(data.length / 65535)), out = new Uint8Array(2 + blocks * 5 + data.length + 4);
  out[0] = 0x78; out[1] = 0x01;
  let at = 2, a = 1, b = 0;
  for (let k = 0; k < blocks; k++) {
    const part = data.subarray(k * 65535, (k + 1) * 65535), size = part.length;
    out.set([k === blocks - 1 ? 1 : 0, size & 255, size >> 8, ~size & 255, ~size >> 8 & 255], at); out.set(part, at + 5); at += 5 + size;
  }
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  new DataView(out.buffer).setUint32(at, (b * 65536 + a) >>> 0);
  return out;
}

/** Film rows with ink as black: one bit per pixel for solid and dots, eight for soft. `lead` adds PNG's filter byte. */
function filmRows(film: Uint8Array, width: number, height: number, bits: 1 | 8, lead: 0 | 1) {
  const row = (bits === 1 ? Math.ceil(width / 8) : width) + lead, out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const start = y * row + lead;
    if (bits === 8) { for (let x = 0; x < width; x++) out[start + x] = 255 - film[y * width + x]; continue; }
    out.fill(255, start, start + row - lead);
    for (let x = 0; x < width; x++) if (film[y * width + x]) out[start + (x >> 3)] &= ~(128 >> (x & 7));
  }
  return out;
}

export async function filmPng(film: Uint8Array, sheet: Sheet, mode: FilmMode): Promise<Uint8Array> {
  const { width, height } = sheet, bits = mode === 'soft' ? 8 : 1, perMetre = Math.round(width / sheet.widthMm * 1000);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
    view.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8); view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
  };
  const head = new Uint8Array(13), size = new Uint8Array(9);
  new DataView(head.buffer).setUint32(0, width); new DataView(head.buffer).setUint32(4, height); head[8] = bits;
  // The true size travels with the file, so it opens at the right measurements.
  new DataView(size.buffer).setUint32(0, perMetre); new DataView(size.buffer).setUint32(4, perMetre); size[8] = 1;
  return join([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('pHYs', size), chunk('IDAT', await zlib(filmRows(film, width, height, bits, 1))), chunk('IEND', new Uint8Array())]);
}

function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

const MM = 72 / 25.4, MARGIN = 16, HEAD = 10, FOOT = 12;
const n = (value: number) => String(Math.round(value * 1000) / 1000);
const plain = (value: string) => value.replace(/[^\x20-\x7e\xa0-\xff]/g, '').replace(/[\\()]/g, '\\$&');
export type Film = { name: string; colour: string; film: Uint8Array };

/** One page per ink at true size, after a colour page. Every page has the same marks in the same place. */
export async function filmsPdf(films: Film[], sheet: Sheet, info: { title: string; mode: FilmMode; screen?: string; proof: { rgb: Uint8Array; width: number; height: number } }): Promise<Uint8Array> {
  const w = sheet.widthMm, h = w * sheet.height / sheet.width, pageW = Math.max(w + MARGIN * 2, 90), swatches = films.length * 6 + 6, pageH = h + HEAD + MARGIN * 2 + Math.max(FOOT, swatches);
  const left = (pageW - w) / 2, top = HEAD + MARGIN, base = pageH - top - h;
  const text = (x: number, y: number, size: number, value: string) => `BT /F1 ${size} Tf ${n(x * MM)} ${n(y * MM)} Td (${plain(value)}) Tj ET\n`;
  const mark = (x: number, y: number) => {
    const r = 2, k = r * .5523, p = (a: number, b: number) => `${n((x + a) * MM)} ${n((y + b) * MM)}`;
    return `${p(-4, 0)} m ${p(4, 0)} l S ${p(0, -4)} m ${p(0, 4)} l S ${p(r, 0)} m ${p(r, k)} ${p(k, r)} ${p(0, r)} c ${p(-k, r)} ${p(-r, k)} ${p(-r, 0)} c ${p(-r, -k)} ${p(-k, -r)} ${p(0, -r)} c ${p(k, -r)} ${p(r, -k)} ${p(r, 0)} c S\n`;
  };
  const marks = `0 G 0 g .35 w ${mark(left + w / 2, base + h + 8)}${mark(left + w / 2, base - 8)}${mark(left - 8, base + h / 2)}${mark(left + w + 8, base + h / 2)}`;
  const picture = `q ${n(w * MM)} 0 0 ${n(h * MM)} ${n(left * MM)} ${n(base * MM)} cm /Im Do Q\n`;
  const size = `${(w / 10).toFixed(1)} x ${(h / 10).toFixed(1)} cm`, encoder = new TextEncoder();
  const latin = (value: string) => Uint8Array.from(value, c => c.charCodeAt(0) & 255);
  const objects: Uint8Array[] = [], pages: number[] = [];
  const add = (head: string, stream?: Uint8Array) => { objects.push(stream ? join([latin(head.replace('>>', `/Length ${stream.length} >>`) + '\nstream\n'), stream, latin('\nendstream')]) : latin(head)); return objects.length; };
  add('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>'); add(''); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const page = async (image: Uint8Array, imageHead: string, content: string) => {
    const im = add(`<< /Type /XObject /Subtype /Image /Filter /FlateDecode ${imageHead} >>`, await zlib(image));
    const body = add('<< >>', latin(content));
    pages.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pageW * MM)} ${n(pageH * MM)}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im ${im} 0 R >> >> /Contents ${body} 0 R >>`));
  };
  // Two lines above the top mark, so they never run through it on a small print. A long name is cut to the page.
  const room = Math.floor((pageW - 12) / 1.8), title = info.title.length > room ? info.title.slice(0, room - 3).trimEnd() + '...' : info.title;
  const heading = (note: string) => text(6, pageH - 6, 8, title) + text(6, pageH - 10.5, 8, `${size}   ${note}`);
  const list = films.map((film, i) => {
    const y = base - 18 - i * 6, rgb = [1, 3, 5].map(at => n(channel(film.colour, at) / 255)).join(' ');
    return `q ${rgb} rg .6 G .5 w ${n(6 * MM)} ${n((y - .8) * MM)} ${n(4 * MM)} ${n(4 * MM)} re B Q\n0 g ${text(12, y, 8, `${i + 1}. ${film.name}   ${film.colour.toUpperCase()}`)}`;
  }).join('');
  await page(info.proof.rgb, `/Width ${info.proof.width} /Height ${info.proof.height} /ColorSpace /DeviceRGB /BitsPerComponent 8`,
    `${picture}${marks}${heading('Colour guide, not a film')}${list}`);
  const bits = info.mode === 'soft' ? 8 : 1;
  for (const [i, film] of films.entries()) await page(filmRows(film.film, sheet.width, sheet.height, bits, 0), `/Width ${sheet.width} /Height ${sheet.height} /ColorSpace /DeviceGray /BitsPerComponent ${bits}`,
    `${picture}${marks}${heading('Print at 100%')}${text(6, base - 18, 9, `Film ${i + 1} of ${films.length}   ${film.name}   ${film.colour.toUpperCase()}`)}${info.screen ? text(6, base - 23, 7, info.screen) : ''}`);
  objects[1] = latin(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(id => `${id} 0 R`).join(' ')}] >>`);
  const parts = [encoder.encode('%PDF-1.4\n')], offsets: number[] = []; let at = parts[0].length;
  objects.forEach((body, i) => { offsets.push(at); const part = join([latin(`${i + 1} 0 obj\n`), body, latin('\nendobj\n')]); parts.push(part); at += part.length; });
  parts.push(latin(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`));
  return join(parts);
}

/** The colour page is a guide, so it is kept small. */
function smallProof(films: Film[], sheet: Sheet, ground?: string, longest = 1400) {
  const step = Math.max(1, Math.ceil(Math.max(sheet.width, sheet.height) / longest)), width = Math.floor(sheet.width / step) || 1, height = Math.floor(sheet.height / step) || 1;
  const small = films.map(({ colour, film }) => {
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) sum += film[(y * step + b) * sheet.width + x * step + a];
      out[y * width + x] = sum / step / step;
    }
    return { colour, film: out };
  });
  const pixels = proofPixels(small, width, height, ground ?? '#ffffff'), rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) rgb.set(pixels.subarray(i * 4, i * 4 + 3), i * 3);
  return { rgb, width, height };
}

export type FilmJob = {
  title: string; sheet: Sheet; film: FilmSettings; ground?: string; base: boolean; /** Ink names the designer typed, such as an ink book number, by colour. */ inkNames?: Record<string, string>;
  /** Either the finished picture and the inks to find in it, or ready plates. */
  picture?: { data: Uint8ClampedArray; colours: { colour: string; name: string; keep: boolean }[] }; plates?: Plate[];
};
/** The plates of a job, white base first. */
export function platesOf(job: Pick<FilmJob, 'sheet' | 'picture' | 'plates' | 'base' | 'inkNames'>): Plate[] {
  const { sheet, picture } = job, all = picture?.colours.map(item => item.colour) ?? [];
  const plates: Plate[] = (job.plates ?? picture!.colours.flatMap((item, index) => item.keep ? [{ name: item.name, colour: item.colour, cover: colourCover(picture!.data, sheet.width, sheet.height, all, index) }] : [])).map(plate => { const name = job.inkNames?.[plate.colour]?.trim(); return name ? { ...plate, name } : plate; });
  if (!job.base) return plates.filter(plate => !plate.base);
  return plates.some(plate => plate.base) ? plates : plates.length ? [whiteBase(plates, sheet), ...plates] : plates;
}
export async function makeFilms(job: FilmJob): Promise<{ path: string; data: Uint8Array }[]> {
  const { sheet, film } = job;
  const films = trapPlates(platesOf(job), sheet, film.trap ?? 0).map(plate => ({ name: plate.name, colour: plate.colour, film: exposeFilm(plate.cover, sheet, film) }));
  if (!films.length) throw new Error('Keep at least one colour.');
  const screen = film.mode === 'dots' ? `${film.lines} lines per inch, ${film.angle} degrees` : film.mode === 'soft' ? 'Grey tones: add dots in your print software' : undefined;
  const files = [{ path: 'Films.pdf', data: await filmsPdf(films, sheet, { title: job.title, mode: film.mode, screen, proof: smallProof(films, sheet, job.ground) }) }];
  for (const [i, item] of films.entries()) files.push({ path: `Films as pictures/${i + 1} ${item.name.replace(/[\\/:*?"<>|]+/g, '-')}.png`, data: await filmPng(item.film, sheet, film.mode) });
  return files;
}
