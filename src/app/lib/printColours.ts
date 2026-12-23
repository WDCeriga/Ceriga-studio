import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { SYSTEM_LOOKS, lookSettings, lookStack, type ImageLook } from './imageFilters';

type RGB = [number, number, number];
const far = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const hex = (c: RGB) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const rgb = (value: string): RGB => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16)) as RGB;

/** The flat inks a picture is made of, largest area first, and how many it seems to need. */
export function printColours(data: Uint8ClampedArray, count?: number): { colours: string[]; suggested: number } {
  const bins = new Map<number, { c: RGB; n: number }>(), step = Math.max(1, Math.floor(data.length / 4 / 60000)) * 4;
  let total = 0;
  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 200) continue;
    const key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3, bin = bins.get(key);
    if (bin) { bin.c[0] += data[i]; bin.c[1] += data[i + 1]; bin.c[2] += data[i + 2]; bin.n++; } else bins.set(key, { c: [data[i], data[i + 1], data[i + 2]], n: 1 });
    total++;
  }
  if (!total) return { colours: [], suggested: 0 };
  const rows = [...bins.values()].map(({ c, n }) => ({ c: c.map(v => v / n) as RGB, n })).sort((a, b) => b.n - a.n).slice(0, 4096);
  const find = (size: number) => {
    // Start from the biggest flat area, then the largest areas that look least like the ones already chosen.
    let centres: RGB[] = [rows[0].c];
    const nearest = rows.map(row => far(row.c, centres[0]));
    while (centres.length < size) {
      let pick = -1, score = 0;
      rows.forEach((row, i) => { const value = nearest[i] < 900 ? 0 : row.n * Math.min(nearest[i], 12000); if (value > score) { score = value; pick = i; } });
      if (pick < 0) break;
      centres.push(rows[pick].c);
      rows.forEach((row, i) => { nearest[i] = Math.min(nearest[i], far(row.c, rows[pick].c)); });
    }
    let owned: { row: typeof rows[number]; d: number }[][] = [];
    for (let pass = 0; pass < 8; pass++) {
      owned = centres.map(() => []);
      for (const row of rows) {
        let best = 0, d = Infinity;
        centres.forEach((c, k) => { const value = far(row.c, c); if (value < d) { d = value; best = k; } });
        owned[best].push({ row, d });
      }
      centres = centres.map((c, k) => { const n = owned[k].reduce((sum, item) => sum + item.row.n, 0); return n ? [0, 1, 2].map(at => owned[k].reduce((sum, item) => sum + item.row.c[at] * item.row.n, 0) / n) as RGB : c; });
    }
    let close = 0;
    const found = centres.map((c, k) => {
      const n = owned[k].reduce((sum, item) => sum + item.row.n, 0), top = owned[k].reduce<typeof rows[number] | null>((best, item) => !best || item.row.n > best.n ? item.row : best, null);
      close += owned[k].reduce((sum, item) => sum + (item.d < 1100 ? item.row.n : 0), 0);
      // Flat art: use its real ink, not an average dulled by soft edges.
      return { c: top && top.n > n * .3 ? top.c : c, n };
    }).filter(item => item.n > 0).sort((a, b) => b.n - a.n);
    return { found, close: close / total };
  };
  let suggested = 1;
  for (; suggested < 8; suggested++) if (find(suggested).close >= .95) break;
  const { found } = find(Math.max(1, count ?? suggested));
  return { colours: [...new Set(found.map(item => hex(item.c)))], suggested };
}

const NAMES: [string, string][] = [['Black', '#111111'], ['Charcoal', '#3c3c3c'], ['Grey', '#8a8a8a'], ['Silver', '#c4c4c4'], ['White', '#ffffff'], ['Cream', '#f3ead2'], ['Sand', '#d3bc92'], ['Brown', '#6b4527'], ['Tan', '#a9794a'], ['Maroon', '#6e1f28'], ['Red', '#d32f2f'], ['Orange', '#ee7d22'], ['Yellow', '#f3cf36'], ['Olive', '#6f6e2e'], ['Green', '#2f9a4c'], ['Forest', '#1f4a34'], ['Teal', '#1e8a8a'], ['Sky', '#7fc4ec'], ['Blue', '#2d62d3'], ['Navy', '#182a52'], ['Purple', '#6b3fb0'], ['Pink', '#ef8fb5'], ['Magenta', '#d0358f']];
export const inkName = (value: string) => NAMES.reduce((best, row) => far(rgb(row[1]), rgb(value)) < far(rgb(best[1]), rgb(value)) ? row : best)[0];

const isInk = (look: ImageLook) => SYSTEM_LOOKS.includes(look.id);
export const inkLayerOf = (element: DesignElement) => element.type === 'image' ? lookStack(element.imageFilter).find(isInk) : undefined;
export const isInkGroup = (element: DesignElement) => element.type === 'group' && Boolean(element.children?.length) && element.children!.every(child => inkLayerOf(child));
/** The white ink printed first on dark garments: everything in the picture, pulled in slightly so it never shows at the edges. */
export const isBase = (element: DesignElement) => inkLayerOf(element)?.plateIndex === -1;

const PICTURE_KEYS = ['content', 'imageFilter', 'imageGrade', 'imagePixels', 'imageVersions', 'flipHorizontal', 'flipVertical', 'cropTop', 'cropRight', 'cropBottom', 'cropLeft', 'cropShape', 'cornerRadius'] as const;

function inkChild(element: DesignElement, look: ImageLook, name: string, id: string): DesignElement {
  const picture = Object.fromEntries(PICTURE_KEYS.map(key => [key, element[key]]).filter(([, value]) => value !== undefined)) as Partial<DesignElement>;
  const looks = lookStack(element.imageFilter).filter(item => !isInk(item));
  return {
    ...picture, id, type: 'image', content: element.content, layerName: name, x: element.width / 2, y: element.height / 2, width: element.width, height: element.height,
    rotation: 0, opacity: 100, aspectLocked: true, side: element.side, printMethod: element.printMethod, imageFilter: lookSettings([...looks, look]),
  } as DesignElement;
}
const freshId = () => crypto.randomUUID();

/** Turns a picture into one layer per print colour. The picture itself is kept inside every layer, so it can be joined again. */
export function splitIntoInks(element: DesignElement, colours: string[], keep: string[] = colours, makeId: () => string = freshId): Partial<DesignElement> {
  const children = colours.flatMap((colour, index) => keep.includes(colour) ? [inkChild(element, { id: 'ink-layer', intensity: 100, plateColours: colours, plateIndex: index, inkColor: colour }, `${inkName(colour)} ink`, makeId())] : []);
  if (!children.length) throw new Error('Keep at least one colour.');
  const cleared = Object.fromEntries(PICTURE_KEYS.map(key => [key, undefined]));
  return { ...cleared, type: 'group', content: 'ink-layers', children, groupSourceWidth: element.width, groupSourceHeight: element.height, color: undefined, colourSlots: undefined, layerName: element.layerName ?? 'Split picture' };
}

export function joinInks(group: DesignElement): Partial<DesignElement> {
  const first = group.children?.find(child => inkLayerOf(child));
  if (!first) throw new Error('This group has no ink layers.');
  const picture = Object.fromEntries(PICTURE_KEYS.map(key => [key, first[key]]));
  // Looks added to one ink stay with that ink; only the ones the picture had before the split come back.
  const looks = lookStack(first.imageFilter), at = looks.findIndex(isInk);
  // A flip made while it was split still counts.
  const flips = { flipHorizontal: Boolean(first.flipHorizontal) !== Boolean(group.flipHorizontal), flipVertical: Boolean(first.flipVertical) !== Boolean(group.flipVertical) };
  return { ...picture, ...flips, type: 'image', content: first.content, imageFilter: lookSettings(looks.slice(0, at)), children: undefined, groupSourceWidth: undefined, groupSourceHeight: undefined, colourSlots: undefined };
}

export function setInk(child: DesignElement, patch: Partial<ImageLook>): DesignElement {
  return { ...child, imageFilter: lookSettings(lookStack(child.imageFilter).map(look => isInk(look) ? { ...look, ...patch } : look)) };
}

export function toggleBase(group: DesignElement, makeId: () => string = freshId): Partial<DesignElement> {
  const children = group.children ?? [];
  if (children.some(isBase)) return { children: children.filter(child => !isBase(child)), colourSlots: undefined };
  const first = children[0], ink = inkLayerOf(first)!;
  const looks = lookStack(first.imageFilter), before = looks.slice(0, looks.findIndex(isInk));
  const base: DesignElement = { ...first, id: makeId(), hidden: undefined, colourSlots: undefined, layerName: 'White base', imageFilter: lookSettings([...before, { id: 'ink-layer', intensity: 100, plateColours: ink.plateColours, plateIndex: -1, inkColor: '#ffffff', edgeShift: 2 }]) };
  return { children: [base, ...children], colourSlots: undefined };
}
