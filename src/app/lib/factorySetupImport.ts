import { CERTIFICATE_NAMES, DECORATION_GROUPS, GARMENT_CATALOGUE, HOW_GROUPS, LABEL_GROUPS, type ImportItem } from '../data/factorySetup';

/** Reads factory files on this device only. Nothing is uploaded and no outside service is called. */
export const IMPORT_TYPES = '.pdf,.docx,.xlsx,.csv,.txt,.tsv';
const MAX_FILE = 20 * 1024 * 1024, MAX_TEXT = 40 * 1024 * 1024;

async function inflate(data: Uint8Array): Promise<string> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder(); let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length; if (size > MAX_TEXT) { await reader.cancel(); throw new Error('This file is too large to read.'); }
    text += decoder.decode(value, { stream: true });
  }
}
/** Word and Excel files are zip archives. Only the parts asked for are unpacked. */
export async function unzip(buffer: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), found = new Map<string, string>();
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This file could not be read.');
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0 && at + 46 <= buffer.byteLength && view.getUint32(at, true) === 0x02014b50; left--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), nameLength = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wanted(name) && found.size < 60) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.subarray(start, start + size);
      found.set(name, method === 0 ? new TextDecoder().decode(data) : await inflate(data));
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return found;
}
export const unescapeXml = (text: string) => text.replace(/&(lt|gt|quot|apos|amp|#x?[\da-f]+);/gi, (_, code: string) =>
  ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[code.toLowerCase()] ?? String.fromCodePoint(Math.min(0x10ffff, code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)) || 32)));
export const plainXml = (xml: string) => unescapeXml(xml.replace(/<[^>]+>/g, ''));

export async function readPdf(buffer: ArrayBuffer): Promise<string> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const task = getDocument({ data: new Uint8Array(buffer) });
  try {
    const pdf = await task.promise; let text = '';
    for (let n = 1; n <= Math.min(60, pdf.numPages); n++) {
      const page = await pdf.getPage(n);
      for (const item of (await page.getTextContent()).items) if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ');
      text += '\n'; page.cleanup();
    }
    return text;
  } finally { await task.destroy(); }
}
export async function readFactoryFile(file: File): Promise<string> {
  const kind = file.name.toLowerCase().split('.').pop() ?? '';
  if (!file.size || file.size > MAX_FILE) throw new Error('Choose files smaller than 20 MB.');
  if (['csv', 'tsv', 'txt'].includes(kind)) return file.text();
  if (!['pdf', 'docx', 'xlsx'].includes(kind)) throw new Error('Choose a PDF, Word, Excel or CSV file.');
  const buffer = await file.arrayBuffer();
  if (kind === 'pdf') return readPdf(buffer);
  if (kind === 'docx') {
    const xml = (await unzip(buffer, name => name === 'word/document.xml')).get('word/document.xml') ?? '';
    return plainXml(xml.replace(/<w:tab\/>|<\/w:tc>/g, '  ').replace(/<\/w:p>(?![^<]*<\/w:tc>)|<\/w:tr>|<w:br\/>/g, '\n'));
  }
  const parts = await unzip(buffer, name => name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  const shared = [...(parts.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => plainXml(match[1]));
  return [...parts].filter(([name]) => name.startsWith('xl/worksheets')).map(([, xml]) => [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(row =>
    [...row[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)].map(([, attributes, cell]) => {
      const value = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1];
      return /t="s"/.test(attributes) ? shared[Number(value)] ?? '' : value !== undefined ? unescapeXml(value) : plainXml(cell);
    }).join('  ')).join('\n')).join('\n');
}

// ---------------------------------------------------------------- Finding answers in the text
const SYNONYMS: Record<string, RegExp> = {
  'T-shirts': /\bt-?\s?shirts?\b|\btees?\b/i, 'Zip-up hoodies': /\bzip[- ]?(?:up )?hood(?:ie|ies|y)\b|\bzip-?ups?\b/i, Hoodies: /\bhood(?:ie|ies|y)\b/i, Sweatshirts: /\bsweat-?shirts?\b|\bcrewneck sweats?\b/i,
  'Polo shirts': /\bpolos?\b|\bpolo shirts?\b/i, Shirts: /\b(?:woven|dress|oxford|casual) shirts?\b/i, Joggers: /\bjoggers?\b|\bsweatpants\b|\btrack ?pants\b/i, Trousers: /\btrousers?\b|\bchinos?\b/i, Jeans: /\bjeans?\b|\bdenim (?:pants|trousers)\b/i,
  Bombers: /\bbombers?\b/i, Puffers: /\bpuffers?\b|\bpadded jackets?\b/i, Jumpers: /\bjumpers?\b|\bknit(?:ted)? sweaters?\b|\bpullovers?\b/i, Coats: /\bcoats?\b/i, Caps: /\bcaps?\b(?! ?acity)/i, Socks: /\bsocks?\b/i,
  'Screen printing': /\bscreen ?-?print(?:ing|s)?\b|\bsilk ?screen\b|\bserigraph/i, 'DTG (Direct to Garment)': /\bdtg\b|\bdirect[- ]to[- ]garment\b/i, 'DTF (Direct to Film)': /\bdtf\b|\bdirect[- ]to[- ]film\b/i,
  'Puff printing': /\bpuff ?print/i, 'High-density printing': /\bhigh[- ]density print/i, 'Foil printing': /\bfoil\b/i, 'Heat transfer': /\bheat[- ]transfer/i, Sublimation: /\bsublimation\b/i, 'All-over printing': /\ball[- ]?over ?print/i,
  'Standard / flat embroidery': /(?<!3d |puff |chenille |chain stitch |patch )\bembroidery\b(?! machine)/i, '3D puff embroidery': /\b3d (?:puff )?embroidery\b|\bpuff embroidery\b/i, 'Chenille embroidery': /\bchenille\b/i, 'Appliqué embroidery': /\bappliqu[eé]/i,
  'Garment dyeing': /\bgarment[- ]dye(?:d|ing)?\b/i, 'Stone wash': /\bstone[- ]?wash/i, 'Enzyme wash': /\benzyme/i, 'Acid wash': /\bacid[- ]?wash/i, 'Tie-dye': /\btie[- ]?dye/i,
  'Cut and sew': /\bcut[- ]?(?:and|&|n)[- ]?sew/i, 'Flatlock stitching': /\bflat-?lock/i, Coverstitch: /\bcover-?stitch/i, 'Overlock stitching': /\boverlock|\bserger/i, 'Seam sealing': /\bseam[- ](?:seal|tap)/i,
  'Woven labels': /\bwoven (?:neck )?labels?\b/i, 'Printed neck labels': /\b(?:printed|tagless) (?:neck )?labels?\b/i, 'Care labels': /\bcare labels?\b/i, Hangtags: /\bhang ?-?tags?\b|\bswing ?tags?\b/i, 'Custom polybags': /\bpoly-?bags?\b/i,
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordPattern = (name: string) => SYNONYMS[name] ?? new RegExp('\\b' + escape(name).replace(/ies$/, '(?:y|ies)').replace(/s$/, 's?').replace(/ /g, '[- ]') + '\\b', 'i');
const GARMENT_WORDS = GARMENT_CATALOGUE.filter(item => !['Kidswear', 'Uniforms'].includes(item.name) || SYNONYMS[item.name]).map(item => [item.name, wordPattern(item.name)] as const);
const METHOD_WORDS = [...DECORATION_GROUPS, ...HOW_GROUPS.filter(group => group.title !== 'Necklines, sleeves & hems'), ...LABEL_GROUPS].flatMap(group => group.items).map(name => [name, wordPattern(name)] as const);
const REGION_WORDS: [string, RegExp][] = [['UK', /\bUK\b|\bUnited Kingdom\b|\bGreat Britain\b/], ['EU', /\bEU\b|\bEurope(?:an Union)?\b/], ['US', /\bUSA?\b|\bUnited States\b/], ['Canada', /\bCanada\b/], ['Australia & Oceania', /\bAustralia\b|\bNew Zealand\b/], ['Middle East', /\bMiddle East\b|\bUAE\b/], ['Worldwide', /\bworld-?wide\b/i]];
const COUNTRIES = ['Türkiye', 'Turkey', 'Portugal', 'China', 'India', 'Pakistan', 'Bangladesh', 'Vietnam', 'Italy', 'Spain', 'Morocco', 'Tunisia', 'Egypt', 'Romania', 'Bulgaria', 'Poland', 'United Kingdom', 'Sri Lanka', 'Indonesia', 'Peru', 'Mexico'];
const NUMBER = '(\\d[\\d.,\\u00a0 ]*\\d|\\d)';
const amount = (text: string) => text.replace(/[^\d]/g, '');
const refuses = (line: string, index: number) => /\b(?:no|not|don'?t|without|except|excluding|cannot|can't)\b[^.,;]{0,24}$/i.test(line.slice(0, index));

/** Garment and method names mentioned in a short text, such as a photo's file name. */
export function namesIn(text: string): { garments: string[]; methods: string[] } {
  const clean = text.replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ');
  return { garments: GARMENT_WORDS.filter(([, pattern]) => pattern.test(clean)).map(([name]) => name), methods: METHOD_WORDS.filter(([, pattern]) => pattern.test(clean)).map(([name]) => name) };
}

type Find = Omit<ImportItem, 'id' | 'options'>;
export function findAnswers(text: string, source: string, now = new Date()): Find[] {
  const finds: Find[] = [], lines = text.replace(/\u00a0/g, ' ').split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20000);
  const add = (target: string, value: string, line: string, state: Find['state'] = 'clear') => { if (value.trim()) finds.push({ target, value: value.trim(), source, state, quote: line.slice(0, 160) }); };
  for (const line of lines) {
    const take = (pattern: RegExp, use: (match: RegExpExecArray) => void) => { const match = pattern.exec(line); if (match && !refuses(line, match.index)) use(match); };
    take(new RegExp(`\\b(?:MOQ|minimum order(?: quantity)?|min\\.? ?(?:order|qty))\\b\\D{0,30}${NUMBER}`, 'i'), m => add('field:generalMoq', amount(m[1]), line, /per|each|colou?r|\/|hood|tee|shirt/i.test(line.replace(/per (?:style|design|order)/i, '')) ? 'look' : 'clear'));
    const monthly = new RegExp(`(?:capacity|output|produce)\\D{0,40}${NUMBER}\\s*(?:pcs|pieces|units|garments|items)?\\s*(?:\\/|per|a|each)\\s*month|monthly (?:capacity|output|production)\\D{0,20}${NUMBER}|${NUMBER}\\s*(?:pcs|pieces|units|garments|items)\\s*(?:\\/|per|a|each)\\s*month`, 'i');
    take(monthly, m => add('field:monthlyCapacity', amount(m[1] ?? m[2] ?? m[3]), line));
    const range = '(\\d{1,3})\\s*(?:-|–|to)\\s*(\\d{1,3})\\s*(working |business |calendar )?(day|week)s?', days = (m: RegExpExecArray) => { const by = m[m.length - 1].toLowerCase() === 'week' ? 7 : 1; return `${Number(m[1]) * by}–${Number(m[2]) * by}`; };
    take(new RegExp(`\\bsampl\\w*\\D{0,40}${range}`, 'i'), m => add('field:sampleLead', days(m), line));
    if (!/\bsampl/i.test(line)) take(new RegExp(`\\b(?:bulk|production|lead ?-?time)\\D{0,40}${range}`, 'i'), m => add('field:bulkLead', days(m), line, /bulk|production/i.test(line) ? 'clear' : 'look'));
    take(/[\w.+-]+@[\w-]+\.[\w.-]*[a-z]/i, m => add('field:contactEmail', m[0], line));
    take(/(?:\+|00)\d[\d ().-]{7,17}\d/, m => add('field:contactPhone', m[0], line));
    take(/\b(?:https?:\/\/|www\.)[\w.-]+\.[a-z]{2,}\b/i, m => add('field:website', m[0], line));
    take(/\b(?:established|founded|since|est\.)\D{0,12}((?:19|20)\d\d)\b/i, m => { const years = now.getFullYear() - Number(m[1]); if (years > 0) add('field:yearsInOperation', String(years), line, 'look'); });
    take(new RegExp(`${NUMBER}\\s*\\+?\\s*(?:employees|workers|staff|people|operators)\\b`, 'i'), m => add('field:employeeCount', amount(m[1]), line));
    take(new RegExp(`${NUMBER}\\s*\\+?\\s*(?:sewing )?machines\\b`, 'i'), m => add('value:machines', amount(m[1]), line));
    take(new RegExp(`${NUMBER}\\s*(?:m²|m2|sqm|sq\\.? ?m)`, 'i'), m => add('value:floorArea', amount(m[1]), line));
    take(/\b[\p{Lu}][\p{L}\d&.' -]{1,60}?\s(?:Ltd|Limited|GmbH|A\.Ş\.|Ltd\. Şti\.|Co\., ?Ltd|Lda|S\.?A\.?|S\.?r\.?l\.?|Inc)\b\.?/u, m => add('value:legalName', m[0], line, 'look'));
    for (const country of COUNTRIES) if (new RegExp(`(?:based|located|factory|made|address)[^.]{0,40}\\b${country}\\b`, 'i').test(line)) add('field:country', country === 'Turkey' ? 'Türkiye' : country, line, 'look');
    const zipHoodie = SYNONYMS['Zip-up hoodies'].test(line);
    for (const [name, pattern] of GARMENT_WORDS) if (!(name === 'Hoodies' && zipHoodie && !pattern.test(line.replace(SYNONYMS['Zip-up hoodies'], '')))) take(pattern, () => add('garment:' + name, name, line));
    for (const [name, pattern] of METHOD_WORDS) take(pattern, () => {
      const outside = /\bout-?sourc|\bpartner|\bsub-?contract/i.test(line), inside = /\bin[- ]?house\b/i.test(line);
      add('cap:' + name, outside && !inside ? 'outsourced' : 'in_house', line, outside !== inside ? 'clear' : 'look');
    });
    if (/ship|deliver|export|market/i.test(line)) for (const [region, pattern] of REGION_WORDS) take(pattern, () => add('region:' + region, region, line));
    for (const name of CERTIFICATE_NAMES) take(new RegExp('\\b' + escape(name).replace('-', '[- ]?').replace(' ', ' ?') + '\\b', 'i'), () => add('cert:' + name, name, line));
  }
  return finds;
}
/** One suggestion per question. Two different numbers for the same question become a choice, never a guess. */
export function mergeFinds(finds: Find[]): ImportItem[] {
  const byTarget = new Map<string, Find[]>();
  for (const find of finds) byTarget.set(find.target, [...(byTarget.get(find.target) ?? []), find]);
  return [...byTarget].map(([target, all]) => {
    const isMethod = target.startsWith('cap:'), clear = all.filter(find => find.state === 'clear'), use = isMethod && clear.length ? clear : all;
    const values = [...new Set(use.map(find => find.value))], sources = [...new Set(all.map(find => find.source))].join(', ');
    return { id: target, target, value: values[0], source: sources, quote: use[0].quote, ...(values.length > 1 ? { options: values.slice(0, 5), state: 'conflict' as const } : { state: clear.length ? 'clear' as const : 'look' as const }) };
  });
}
