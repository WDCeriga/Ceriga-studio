import type { DesignElement } from '../../PrintStudioEditor';
import { STUDIO_FONTS, ensureStudioFont, studioFontIdentity, studioFontSource } from '../../../../lib/studioFontCatalog';
import { GRID_H, GRID_W, gridOf, type FontGlyph, type FontSheet, type FoundLines, type ReadLine, type WordLine } from '../../../../lib/readWords';
import { outlineLettering } from '../../../../lib/editableLettering';
import { turn, visiblePixels, onlyCut } from './turnIntoActions';

/** One line of lettering found in a picture. It becomes text only while `on`; otherwise it stays part of the picture. */
export type PictureWord = { text: string; family: string; bold: boolean; on: boolean; line: WordLine };
export type PictureWords = { lines: PictureWord[]; width: number; height: number };

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&!?.,\'-$#%+/:@'];
/** Enough variety to read with, and the faces used most on garments. */
const READERS: [string, boolean?][] = [['Inter'], ['Inter', true], ['Montserrat', true], ['Roboto'], ['Roboto Condensed', true], ['Barlow', true], ['Archivo', true], ['Anton'], ['Bebas Neue'], ['Oswald', true], ['League Gothic'], ['Archivo Black'], ['Poppins', true], ['Work Sans', true], ['Rubik', true], ['Fjalla One'], ['Teko', true], ['Russo One'], ['Paytone One'], ['Orbitron', true], ['Playfair Display', true], ['DM Serif Display'], ['Roboto Slab', true], ['Libre Baskerville', true], ['EB Garamond'], ['Cinzel', true], ['Ultra'], ['Alfa Slab One'], ['Courier Prime', true], ['Roboto Mono'], ['Josefin Sans', true], ['Quicksand', true], ['Permanent Marker'], ['Luckiest Guy']];
/** Tried only for the shape of the letters, once the words are known. */
const MORE = ['Bangers', 'Righteous', 'Lilita One', 'Bowlby One SC', 'Passion One', 'Squada One', 'Staatliches', 'Patua One', 'Fugaz One', 'Titan One', 'Dela Gothic One', 'Big Shoulders Display', 'Antonio', 'Saira Condensed', 'Kanit', 'Chivo', 'Space Grotesk', 'Outfit', 'Sora', 'Unbounded', 'Syne', 'Michroma', 'Syncopate', 'Krona One', 'Days One', 'Rubik Mono One', 'Audiowide', 'Oxanium', 'Chakra Petch', 'Rajdhani', 'Arvo', 'Zilla Slab', 'Bitter', 'Bevan', 'Bree Serif', 'Cormorant Garamond', 'Bodoni Moda', 'Prata', 'Merriweather', 'Lora', 'Special Elite', 'Space Mono', 'Kaushan Script', 'Baloo 2', 'Fredoka', 'Comfortaa', 'Varela Round', 'New Rocker', 'Metal Mania', 'MedievalSharp', 'Grenze Gotisch'];

const sheets = new Map<string, Promise<FontSheet | null>>();
const hasBold = (family: string) => Boolean(STUDIO_FONTS.find(font => font.family === family)?.weights.includes(700)) && Boolean(studioFontSource(family, 'bold'));
/** Every letter of a font, measured the way letters in a picture are. */
function sheetOf(family: string, bold = false) {
  const key = `${family}/${bold}`; let made = sheets.get(key);
  if (!made) { made = draw(family, bold).catch(() => { sheets.delete(key); return null; }); sheets.set(key, made); }
  return made;
}
async function draw(family: string, bold: boolean): Promise<FontSheet | null> {
  const source = studioFontSource(family, bold ? 'bold' : undefined) ?? (bold ? undefined : studioFontSource(family)); if (!source) return null;
  // Under its own name, so measuring never changes a font on the page.
  const name = `cx-read ${family} ${bold ? 'bold' : ''}`.trim(), face = new FontFace(name, `url(${source})`); await face.load(); document.fonts.add(face);
  try {
    const size = 72, cell = 170, cols = 13, rows = Math.ceil(LETTERS.length / cols), canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true })!; canvas.width = cols * cell; canvas.height = rows * cell;
    pen.font = `${size}px "${name}"`; pen.textBaseline = 'alphabetic'; LETTERS.forEach((ch, i) => pen.fillText(ch, i % cols * cell + 40, Math.floor(i / cols) * cell + 112));
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height), ink = (x: number, y: number) => data[(y * canvas.width + x) * 4 + 3] > 127 ? 1 : 0;
    const boxes = LETTERS.map((_, i) => { const x0 = i % cols * cell, y0 = Math.floor(i / cols) * cell; let l = cell, r = -1, t = cell, b = -1; for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) if (ink(x0 + x, y0 + y)) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } return r < 0 ? null : { x: x0 + l, y: y0 + t, width: r - l + 1, height: b - t + 1, top: 112 - t, bottom: 112 - b - 1 }; });
    const cap = boxes[LETTERS.indexOf('H')]?.height; if (!cap) return null;
    const glyphs = LETTERS.flatMap((ch, i): FontGlyph[] => { const box = boxes[i]; return box ? [{ ch, grid: gridOf(ink, box), ratio: Math.log(box.width / box.height), top: box.top / cap, bottom: box.bottom / cap }] : []; });
    return { family, bold, glyphs, ascender: (boxes[LETTERS.indexOf('l')]?.top ?? cap) / cap, small: (boxes[LETTERS.indexOf('x')]?.top ?? cap * .7) / cap };
  } finally { document.fonts.delete(face); }
}
const load = async (list: [string, boolean?][]) => (await Promise.all(list.map(([family, bold]) => sheetOf(family, bold)))).filter((sheet): sheet is FontSheet => Boolean(sheet));

const SURE = .15, POSSIBLE = .2;
/** Finds and reads the lettering in a picture, with the closest font for each line. */
export async function readPictureWords(element: DesignElement): Promise<PictureWords> {
  const pixels = await visiblePixels(element, 1400, onlyCut(element)), found = await turn<FoundLines>(pixels, { kind: 'words' }), none = { data: new Uint8ClampedArray(0), width: 0, height: 0 };
  if (!found.lines.length) return { lines: [], width: found.width, height: found.height };
  const readers = await load(READERS); if (!readers.length) throw new Error('The fonts could not be loaded. Check your connection.');
  const usable = (read: ReadLine) => read.miss < POSSIBLE && read.text.replace(/[^\p{L}\p{N}]/gu, '').length >= 2, first = await turn<ReadLine[]>(none, { kind: 'read', lines: found.lines, sheets: readers });
  const good = found.lines.filter((_, i) => usable(first[i]) || first[i].miss < POSSIBLE + .04).sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 8).sort((a, b) => a.y - b.y || a.x - b.x); if (!good.length) return { lines: [], width: found.width, height: found.height };
  // Read again with every face: the closer the font, the surer the letters.
  const all = [...readers, ...await load([...READERS.filter(([family, bold]) => bold && family !== 'Inter').map(([family]): [string] => [family]), ...MORE.flatMap((family): [string, boolean?][] => hasBold(family) ? [[family], [family, true]] : [[family]])])], read = await turn<ReadLine[]>(none, { kind: 'read', lines: good, sheets: all });
  const lines = good.map((line, i) => ({ line: { ...line, glyphs: read[i].glyphs }, ...read[i] })), closest = await turn<({ font: number; miss: number } | null)[]>(none, { kind: 'match', items: lines.map(({ line, text }) => ({ line, text })), sheets: all });
  return { width: found.width, height: found.height, lines: lines.flatMap(({ line, text, font, miss, glyphs }, i): PictureWord[] => { if (!usable({ text, font, miss, glyphs })) return []; const sheet = closest[i] ? all[closest[i]!.font] : all[font]; return [{ text, family: sheet.family, bold: sheet.bold, on: Math.min(miss, closest[i]?.miss ?? 1) < SURE && !line.trimmed, line }]; }) };
}
/** After the customer corrects the words, the letters are matched to a font again. */
export async function matchWord(word: PictureWord): Promise<PictureWord> {
  const all = (await Promise.all([...sheets.values()])).filter((sheet): sheet is FontSheet => Boolean(sheet)), [best] = await turn<({ font: number; miss: number } | null)[]>({ data: new Uint8ClampedArray(0), width: 0, height: 0 }, { kind: 'match', items: [{ line: word.line, text: word.text }], sheets: all });
  return best ? { ...word, family: all[best.font].family, bold: all[best.font].bold } : word;
}

/** The words as real text, in the same place, size, slant and colour as in the picture. */
export async function wordLayers(element: DesignElement, words: PictureWords): Promise<DesignElement[]> {
  const angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), sx = element.width / words.width, sy = element.height / words.height, fx = element.flipHorizontal ? -1 : 1, fy = element.flipVertical ? -1 : 1;
  return Promise.all(words.lines.filter(word => word.on && word.text.trim()).map(async ({ line, text: raw, family, bold }) => {
    const text = raw.trim(), u = (line.x / words.width - .5) * element.width * fx, v = (line.y / words.height - .5) * element.height * fy, target = { x: element.x + u * cos - v * sin, y: element.y + u * sin + v * cos, width: line.width * sx, height: line.height * sy };
    await ensureStudioFont(family).catch(() => undefined);
    const base: DesignElement = {
      id: crypto.randomUUID(), type: 'text', content: text, layerName: text.slice(0, 32), x: target.x, y: target.y, width: target.width, height: target.height * 1.2, autoHeight: true, autoWidth: true, textFrameMode: 'point', rotation: element.rotation + line.angle * fx * fy,
      fontSize: Math.max(4, target.height / .72), fontFamily: family, ...studioFontIdentity(family), fontWeight: bold ? 'bold' : 'normal', color: line.colour, borderWidth: 0, borderColor: '#FFFFFF', opacity: element.opacity, locked: false, textAlign: 'center', fontStyle: 'normal', textTransform: 'none', letterSpacing: 0, lineSpacing: 115,
      textFillMode: 'filled', textCurveAmount: 0, textCurveShape: 'arc', textCurveDirection: 'up', textCurveRadius: 260, textCurveSpacing: 0, textCurveSide: 'outside', printMethod: element.printMethod, side: element.side, behindTrims: element.behindTrims, frameId: element.frameId, flipHorizontal: element.flipHorizontal, flipVertical: element.flipVertical,
    } as DesignElement;
    const first = await outlineLettering(base); if (!first.width || !first.height) throw new Error('That font could not be measured.');
    const fontSize = base.fontSize! * target.height / first.height, spare = target.width - first.width * target.height / first.height, gaps = Math.max(1, [...text].length - 1), tracking = Math.max(-fontSize * .06, Math.min(fontSize * 1.5, spare / gaps));
    let next: DesignElement = { ...base, fontSize: Math.round(fontSize * 10) / 10, letterSpacing: Math.abs(tracking) < fontSize * .012 ? 0 : Math.round(tracking * 10) / 10, height: fontSize * 1.2 };
    const second = await outlineLettering(next), stretch = target.width / (second.width || target.width); if (Math.abs(stretch - 1) > .03) next = { ...next, textScaleX: Math.round(100 * stretch) };
    const last = await outlineLettering(next); return { ...next, x: target.x - ((last.x ?? next.x) - next.x), y: target.y - ((last.y ?? next.y) - next.y) };
  }));
}
