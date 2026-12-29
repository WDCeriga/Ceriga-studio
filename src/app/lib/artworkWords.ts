import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { remapTextKerning, remapTextStyles } from './richArtworkText';

/** Find, replace and catch likely typos across every text layer, including text inside groups. */
export type WordHit = { layer: string; id: string; name: string; start: number; end: number; content: string; locked: boolean };
export type FindOptions = { matchCase?: boolean; wholeWord?: boolean };
const letter = /[\p{L}\p{N}]/u;
const walk = (elements: DesignElement[], visit: (element: DesignElement, root: DesignElement) => void, root?: DesignElement) => { for (const element of elements) { if (element.type === 'text') visit(element, root ?? element); if (element.children?.length) walk(element.children, visit, root ?? element); } };

function places(content: string, find: string, options: FindOptions): [number, number][] {
  if (!find) return [];
  const out: [number, number][] = [], fold = (value: string) => options.matchCase ? value : value.toLowerCase(), needle = fold(find);
  // Letters that change length in lower case would shift every position after them.
  const text = fold(content).length === content.length ? fold(content) : content;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) { const end = at + needle.length; if (options.wholeWord && (letter.test(content[at - 1] ?? '') || letter.test(content[end] ?? ''))) continue; out.push([at, end]); }
  return out;
}
export function findWords(elements: DesignElement[], find: string, options: FindOptions = {}): WordHit[] {
  const hits: WordHit[] = [];
  walk(elements, (element, root) => { for (const [start, end] of places(element.content, find, options)) hits.push({ layer: root.id, id: element.id, name: root.layerName ?? root.content?.slice(0, 24) ?? 'Text', start, end, content: element.content, locked: Boolean(root.locked || element.locked) }); });
  return hits;
}
/** Keeps capitals the way they were: LOVE stays LOVE, Love stays Love. */
export function likeCase(found: string, next: string) {
  if (!/\p{L}/u.test(found) || next !== next.toLowerCase()) return next;
  if (found.length > 1 && found === found.toUpperCase()) return next.toUpperCase();
  return found[0] === found[0].toUpperCase() && found[0] !== found[0].toLowerCase() ? next[0]?.toUpperCase() + next.slice(1) : next;
}
export function changeText(element: DesignElement, start: number, end: number, next: string): DesignElement {
  const content = element.content.slice(0, start) + next + element.content.slice(end);
  return { ...element, content, textCharacterStyles: remapTextStyles(element.content, content, element.textCharacterStyles), textKerningPairs: remapTextKerning(element.content, content, element.textKerningPairs) };
}
export function replaceWords(elements: DesignElement[], hits: WordHit[], next: string): DesignElement[] {
  const byId = new Map<string, WordHit[]>(); for (const hit of hits) if (!hit.locked) byId.set(hit.id, [...byId.get(hit.id) ?? [], hit]);
  const map = (rows: DesignElement[]): DesignElement[] => { let changed = false; const out = rows.map(element => {
    let result = element; const mine = byId.get(element.id);
    // Last first, so earlier positions stay right.
    if (mine && element.type === 'text') for (const hit of [...mine].sort((a, b) => b.start - a.start)) if (hit.content === element.content) result = changeText(result, hit.start, hit.end, likeCase(element.content.slice(hit.start, hit.end), next));
    if (element.children?.length) { const children = map(element.children); if (children !== element.children) result = { ...result, children }; }
    if (result !== element) changed = true; return result;
  }); return changed ? out : rows; };
  return map(elements);
}

/** Words that turn up on clothes, labels and packaging, so a near miss can be recognised. */
const KNOWN = 'machine wash washing cold warm hand only tumble bleach iron ironing clean cleaning separately inside colours colors similar delicate gentle cycle temperature professional cotton polyester elastane viscose nylon acrylic linen fleece jersey recycled organic merino cashmere leather spandex modal lyocell polyamide percent composition designed manufactured handmade imported portugal turkey china italy ireland bangladesh pakistan india vietnam england scotland united kingdom kingdom original originals authentic collection collective clothing apparel garment garments official limited edition exclusive premium quality standard standards heavyweight lightweight oversized regular relaxed fitted small medium large extra studio studios atelier department division athletic athletics university college varsity championship champions league football basketball baseball skateboard skateboarding racing motorsport motorcycle mountain mountains adventure explorer wilderness heritage tradition traditional vintage classic modern essential essentials everyday forever nothing something everything everywhere together tomorrow yesterday beautiful believe believer different dangerous freedom fearless legendary legend paradise revolution generation community culture creative creators creator imagination inspiration positive energy electric atmosphere midnight summer winter autumn spring worldwide international global december november october september february january august records recording records festival orchestra society brothers brotherhood sisters family friends welcome journey destination discover discovery protect protection property environment sustainable sustainability responsible responsibility guarantee guaranteed warranty address website instagram barcode packaging product products production information instructions receive separate definitely success successful disappear occurred necessary government tour concert stadium arena'.split(' ');
const TYPOS: Record<string, string> = { teh: 'the', adn: 'and', recieve: 'receive', seperate: 'separate', seperately: 'separately', definately: 'definitely', wich: 'which', beleive: 'believe', freind: 'friend', freinds: 'friends', untill: 'until', occured: 'occurred', accross: 'across', begining: 'beginning', tommorow: 'tomorrow', tommorrow: 'tomorrow', wierd: 'weird', thier: 'their', truely: 'truly', goverment: 'government', enviroment: 'environment', neccessary: 'necessary', accomodate: 'accommodate', whereever: 'wherever', foward: 'forward', knowlege: 'knowledge', existance: 'existence', independant: 'independent', persistant: 'persistent', posession: 'possession', publically: 'publicly', succesful: 'successful', suprise: 'surprise', tatoo: 'tattoo', youre: "you're", dont: "don't", cant: "can't", wont: "won't", didnt: "didn't", doesnt: "doesn't", isnt: "isn't", machin: 'machine', cottn: 'cotton', poliester: 'polyester', polyster: 'polyester', polyesther: 'polyester', elastan: 'elastane', viscos: 'viscose', portugual: 'portugal', irland: 'ireland', desinged: 'designed', desgined: 'designed', streewear: 'streetwear', orignal: 'original', orginal: 'original', limted: 'limited', colection: 'collection', collecton: 'collection', studoi: 'studio' };
/** Real words that sit one letter from a known one. */
const FINE = new Set('winner sprint concept convert bothers fiends protest qualify collage lather vantage reserve creation receiver destiny maroon creature relation relations'.split(' '));
const KNOWN_SET = new Set(KNOWN);
/** One slip apart: a missing, extra, wrong or swapped letter. */
function oneSlip(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** Endings that make a different real word, not a typo. */
const ending = (word: string, known: string) => word === `${known}s` || known === `${word}s` || word === `${known}d` || word === `${known}r` || word === `${known}y` || known === `${word}d` || known === `${word}r` || known === `${word}y`;
export type Typo = WordHit & { word: string; suggestion: string };
export function likelyTypos(elements: DesignElement[]): Typo[] {
  const out: Typo[] = [], counts = new Map<string, number>(); walk(elements, element => { for (const [word] of element.content.matchAll(/\p{L}+/gu)) counts.set(word.toLowerCase(), (counts.get(word.toLowerCase()) ?? 0) + 1); });
  walk(elements, (element, root) => {
    const add = (start: number, end: number, suggestion: string) => out.push({ layer: root.id, id: element.id, name: root.layerName ?? element.content.slice(0, 24), start, end, content: element.content, locked: Boolean(root.locked || element.locked), word: element.content.slice(start, end), suggestion: likeCase(element.content.slice(start, end), suggestion) });
    for (const match of element.content.matchAll(/\p{L}+/gu)) {
      const word = match[0].toLowerCase(), start = match.index!, end = start + match[0].length;
      const fix = TYPOS[word]; if (fix && fix !== word) { add(start, end, fix); continue; }
      // A name used more than once is meant that way.
      if (word.length < 6 || KNOWN_SET.has(word) || FINE.has(word) || (counts.get(word) ?? 0) > 1) continue;
      const near = KNOWN.find(known => known.length >= 7 && !ending(word, known) && oneSlip(word, known)); if (near) add(start, end, near);
    }
    for (const match of element.content.matchAll(/(^|[^\p{L}])(\p{L}{2,})[ ]+(\2)(?=$|[^\p{L}])/giu)) { const at = match.index! + match[1].length; if (match[2].length > 2 && !['bye', 'yeah', 'love', 'more', 'run', 'big', 'boom', 'girls', 'money', 'very', 'ha', 'la', 'na', 'no', 'go'].includes(match[2].toLowerCase()) && /^(the|and|with|for|made|from|this|that|not|only|wash)$/i.test(match[2])) add(at, at + match[0].length - match[1].length, match[2]); }
  });
  return out;
}
