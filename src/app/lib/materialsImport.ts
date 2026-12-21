import { plainXml, readPdf, unescapeXml, unzip } from './factorySetupImport';
import { readNumber, type MaterialKind, type Unit } from './materials';

/** Reads a stock sheet or an invoice on this device. Nothing is uploaded; the factory checks every line before it is saved. */
export const STOCK_FILE_TYPES = '.csv,.tsv,.txt,.xlsx,.pdf';
const MAX_FILE = 20 * 1024 * 1024, MAX_ROWS = 500;
export type DraftMaterial = { name: string; kind: MaterialKind; colour: string; hex: string; gsm: string; unit: Unit; quantity: string; cost: string; supplier: string; lot: string; rolls: string; reorderAt: string; certificate: string };
export const emptyDraft = (): DraftMaterial => ({ name: '', kind: 'fabric', colour: '', hex: '', gsm: '', unit: 'metres', quantity: '', cost: '', supplier: '', lot: '', rolls: '', reorderAt: '', certificate: '' });

/** Splits a CSV, keeping quoted cells whole. The separator is the one the first lines use most. */
export function csvRows(text: string): string[][] {
  // A sheet often starts with a title line, so the separator is read from the first lines together.
  const clean = text.replace(/^\ufeff/, ''), first = clean.split(/\r?\n/, 10), separator = ['\t', ';', ','].map(mark => ({ mark, count: Math.max(...first.map(line => line.split(mark).length)) })).sort((a, b) => b.count - a.count)[0].mark;
  const rows: string[][] = [[]]; let cell = '', quoted = false;
  for (let at = 0; at < clean.length; at++) {
    const letter = clean[at];
    if (quoted) { if (letter === '"' && clean[at + 1] === '"') { cell += '"'; at++; } else if (letter === '"') quoted = false; else cell += letter; }
    else if (letter === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (letter === separator) { rows[rows.length - 1].push(cell.trim()); cell = ''; }
    else if (letter === '\n') { rows[rows.length - 1].push(cell.trim()); rows.push([]); cell = ''; }
    else if (letter !== '\r') cell += letter;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows.filter(row => row.some(Boolean));
}
const column = (reference: string) => [...reference.replace(/\d/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
async function sheetRows(buffer: ArrayBuffer): Promise<string[][]> {
  const parts = await unzip(buffer, name => name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  const shared = [...(parts.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => plainXml(match[1]));
  const sheets = [...parts].filter(([name]) => name.startsWith('xl/worksheets')).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([, xml]) => [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(row => {
    const cells: string[] = [];
    for (const [, attributes, cell = ''] of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const reference = /\br="([A-Z]+\d+)"/.exec(attributes)?.[1], value = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1], at = reference ? column(reference) : cells.length;
      if (at < 200) cells[at] = (/t="s"/.test(attributes) ? shared[Number(value)] ?? '' : value !== undefined ? unescapeXml(value) : plainXml(cell)).trim();
    }
    return Array.from(cells, cell => cell ?? '');
  }).filter(row => row.some(Boolean)));
  return sheets.find(rows => findHeader(rows)) ?? sheets[0] ?? [];
}

type Field = 'name' | 'kind' | 'colour' | 'gsm' | 'unit' | 'quantity' | 'cost' | 'supplier' | 'lot' | 'rolls' | 'reorderAt' | 'certificate';
/** Column titles in the languages the app speaks. The first match wins, so narrow titles come before wide ones. */
const COLUMNS: [Field, RegExp][] = [
  ['reorderAt', /reorder|re-order|minimum|\bmin\b|m[ií]nimo|seuil|asgari/i], ['lot', /\blots?\b|batch|dye|lote|parti|缸号|批/i], ['rolls', /\brolls?\b|rollos?|rolos?|rouleaux|\btop\b|卷/i],
  ['cost', /price|cost|rate|precio|coste?|prix|co[uû]t|pre[cç]o|custo|fiyat|单价|价格/i], ['supplier', /supplier|vendor|mill|proveedor|fournisseur|fornecedor|tedarik|供应商/i], ['certificate', /certif|sertifika|证书/i],
  ['unit', /^(?:units?|uom|unidad|unit[eé]|unidade|birim|单位)$/i], ['gsm', /gsm|g\/m|grammage|gramaje|gramatura|gramaj|weight|克重/i], ['colour', /colou?r|couleur|\bcor\b|renk|颜色/i],
  ['quantity', /qty|quantit|stock|on hand|balance|amount|met(?:re|er)s?|cantidad|existencia|quantidade|miktar|stok|数量|库存/i], ['kind', /^(?:type|kind|category|tipo|categor[ií]a|cat[eé]gorie|t[uü]r|类型)$/i],
  ['name', /material|description|item|fabric|article|product|name|tejido|descripci|tissu|tecido|descri|kuma[sş]|malzeme|名称|面料/i],
];
function findHeader(rows: string[][]): { at: number; fields: (Field | null)[] } | null {
  for (let at = 0; at < Math.min(rows.length, 15); at++) {
    const used = new Set<Field>(), fields = rows[at].map(title => { const found = title.length < 40 && COLUMNS.find(([field, pattern]) => !used.has(field) && pattern.test(title)); if (!found) return null; used.add(found[0]); return found[0]; });
    if (used.has('name') && used.size >= 2) return { at, fields };
  }
  return null;
}
const UNIT_WORDS: [Unit, RegExp][] = [['kg', /^(?:kgs?|kilos?|kilograms?|公斤)$/i], ['yards', /^(?:yds?|yards?)$/i], ['metres', /^(?:m|mt|mts|mtr|mtrs|met(?:re|er)s?|metros?|m[eè]tres?|metre|米)$/i], ['rolls', /^(?:rolls?|rollos?|rolos?|top|卷)$/i], ['cones', /^cones?$/i], ['units', /^(?:pcs?|pieces?|units?|each|ea|nos?|pzas?|un|adet|个|件)$/i]];
export const readUnit = (text: string): Unit | null => UNIT_WORDS.find(([, pattern]) => pattern.test(text.trim().replace(/\.$/, '')))?.[0] ?? null;
const guessKind = (text: string): MaterialKind => /zip|button|label|thread|cord|elastic|eyelet|drawstring|snap|rivet|tag\b|tape/i.test(text) ? 'trim' : /poly ?bag|carton|\bbox|mailer|hanger|packag/i.test(text) ? 'packaging' : 'fabric';
const plainNumber = (text: string) => { const value = readNumber(text.replace(/[€£$]|EUR|GBP|USD/gi, '').replace(/[a-z%²]+\.?$/i, '')); return value === null ? '' : String(value); };
const gsmOf = (text: string) => /(\d{2,4})\s*(?:gsm|g\/m|gr\/m)/i.exec(text)?.[1] ?? '';

export function draftsFromRows(rows: string[][]): DraftMaterial[] {
  const header = findHeader(rows);
  if (!header) return [];
  return rows.slice(header.at + 1).flatMap(row => {
    const get = (field: Field) => { const at = header.fields.indexOf(field); return at < 0 ? '' : row[at] ?? ''; }, name = get('name').slice(0, 200);
    if (!name || /^(?:sub)?total\b/i.test(name)) return [];
    const said = get('quantity'), unit = readUnit(get('unit')) ?? readUnit(/[\d.,]\s*([a-z]+)\.?$/i.exec(said)?.[1] ?? '') ?? readUnit(/\(?\b(m|kg|yds?|pcs|metres|meters)\)?$/i.exec(rows[header.at][header.fields.indexOf('quantity')] ?? '')?.[1] ?? '');
    const kind = guessKind(get('kind') + ' ' + name);
    return [{ ...emptyDraft(), name, kind, colour: get('colour').slice(0, 80), gsm: plainNumber(get('gsm')) || gsmOf(name), unit: unit ?? (kind === 'fabric' ? 'metres' : 'units'), quantity: plainNumber(said), cost: plainNumber(get('cost')), supplier: get('supplier').slice(0, 120), lot: get('lot').slice(0, 80), rolls: plainNumber(get('rolls')).split('.')[0], reorderAt: plainNumber(get('reorderAt')), certificate: get('certificate').slice(0, 120) }];
  }).slice(0, MAX_ROWS);
}
/** An invoice has no columns once it is text, so a line counts when it names something and says how much in a known unit. */
export function draftsFromText(text: string): DraftMaterial[] {
  return text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).flatMap(line => {
    const match = /^(?:\d{1,3}[.)]?\s+)?(.*?[a-z\u00c0-\uffff]{3}.*?)\s+(\d[\d.,]*)\s*(kgs?|yds?|yards?|mtrs?|mts?|met(?:re|er)s?|m|pcs|pieces|rolls?|cones?)\b\.?\s*(.*)$/i.exec(line);
    if (!match || /\btotal\b|\bmin(?:imum)?\b/i.test(match[1])) return [];
    const [, name, quantity, unit, rest] = match, price = /(\d+[.,]\d{1,4})/.exec(rest)?.[1] ?? '', kind = guessKind(name);
    return [{ ...emptyDraft(), name: name.replace(/[-–·,:]+$/, '').trim().slice(0, 200), kind, gsm: gsmOf(name), unit: readUnit(unit) ?? 'metres', quantity: plainNumber(quantity), cost: plainNumber(price), lot: /\b(?:lot|batch)\s*[:#]?\s*([\w-]+)/i.exec(line)?.[1] ?? '' }];
  }).slice(0, MAX_ROWS);
}
export async function readStockFile(file: File): Promise<DraftMaterial[]> {
  const kind = file.name.toLowerCase().split('.').pop() ?? '';
  if (!file.size || file.size > MAX_FILE) throw new Error('Choose files smaller than 20 MB.');
  if (kind === 'xlsx') return draftsFromRows(await sheetRows(await file.arrayBuffer()));
  if (kind === 'pdf') return draftsFromText(await readPdf(await file.arrayBuffer()));
  if (!['csv', 'tsv', 'txt'].includes(kind)) throw new Error('Choose an Excel, CSV or PDF file.');
  const text = await file.text(), rows = draftsFromRows(csvRows(text));
  return rows.length ? rows : draftsFromText(text);
}
