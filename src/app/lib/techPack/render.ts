/**
 * Tech pack PDF layout. Landscape, the way factories file and print them.
 *
 * Three lengths share one page system:
 *  short    — a spec sheet: views, key facts, measurements, materials. Enough to quote.
 *  standard — everything a factory needs to make the first sample without emailing back.
 *  full     — the production file: adds a page per artwork, labels at full size, packaging,
 *             notes, references and the revision history.
 */
import { jsPDF } from 'jspdf';
import type { TechPackAssets, Picture, Shot } from './assets';
import type { TechPackSettings, TechPackSpec, Row } from './spec';

type Pdf = jsPDF;
type Cell = string | { text: string; swatch?: string; bold?: boolean; muted?: boolean; image?: Picture; ground?: string };
type Column = { title: string; width: number; align?: 'left' | 'right' | 'center' };

const INK = '#171717', MUTED = '#737373', FAINT = '#A3A3A3', LINE = '#E5E5E5', TILE = '#F5F5F4', WHITE = '#FFFFFF';

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', ''), full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(full.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const light = (hex: string) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 1000 > 200; };

export type RenderInput = { spec: TechPackSpec; settings: TechPackSettings; assets: TechPackAssets; date: Date; history: { version: number; date: string; length: string }[] };

class Doc {
  pdf: Pdf; W: number; H: number; M = 12; top = 40; bottom: number; y = 40; font = 'helvetica';
  sections: { title: string; page: number }[] = [];
  pageTitles: string[] = [];
  constructor(public input: RenderInput) {
    const { settings, assets } = input;
    this.pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: settings.paper === 'Letter' ? 'letter' : 'a4', compress: true });
    this.W = this.pdf.internal.pageSize.getWidth(); this.H = this.pdf.internal.pageSize.getHeight(); this.bottom = this.H - 19;
    if (assets.fonts) {
      try {
        this.pdf.addFileToVFS('Inter-Regular.ttf', assets.fonts.regular); this.pdf.addFont('Inter-Regular.ttf', 'Inter', 'normal');
        this.pdf.addFileToVFS('Inter-SemiBold.ttf', assets.fonts.semibold); this.pdf.addFont('Inter-SemiBold.ttf', 'Inter', 'bold');
        this.font = 'Inter';
      } catch { this.font = 'helvetica'; }
    }
    this.pdf.setLineHeightFactor(1.3);
  }
  get accent() { return /^#[\da-f]{6}$/i.test(this.input.settings.accent) ? this.input.settings.accent : INK; }
  /** The accent for text and thin lines; a very light brand colour would not read on white, so ink stands in. */
  get accentInk() { return light(this.accent) ? INK : this.accent; }
  get content() { return this.W - this.M * 2; }
  type(size: number, weight: 'normal' | 'bold' = 'normal', colour = INK) { this.pdf.setFont(this.font, weight); this.pdf.setFontSize(size); this.pdf.setTextColor(...rgb(colour)); }
  fill(hex: string) { this.pdf.setFillColor(...rgb(hex)); }
  stroke(hex: string, width = .2) { this.pdf.setDrawColor(...rgb(hex)); this.pdf.setLineWidth(width); }
  lines(value: string, width: number): string[] { return this.pdf.splitTextToSize(value || '', width) as string[]; }
  lineHeight(size: number) { return size * .3528 * 1.3; }

  /** A new page with its section heading. Pages that continue a section repeat the heading quietly. */
  page(title: string, subtitle?: string, continued = false) {
    if (this.pageTitles.length) this.pdf.addPage(this.input.settings.paper === 'Letter' ? 'letter' : 'a4', 'landscape');
    this.pageTitles.push(title);
    if (!continued) this.sections.push({ title, page: this.pageTitles.length });
    const number = String(this.sections.length).padStart(2, '0');
    this.type(7, 'bold', this.accentInk); this.pdf.text(number, this.M, 28.6);
    this.type(14, 'bold'); this.pdf.text(title + (continued ? ' (continued)' : ''), this.M + 6.5, 29);
    if (subtitle && !continued) { this.type(7.2, 'normal', MUTED); this.pdf.text(subtitle, this.M + 6.5, 33.8); }
    this.y = this.top;
  }
  room(height: number, title: string) { if (this.y + height > this.bottom) { this.page(title, undefined, true); return true; } return false; }

  /** Header and footer go on last, when the page count is known. */
  chrome() {
    const { settings, spec, date } = this.input;
    const total = this.pageTitles.length;
    const stamp = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const lengthName = { short: 'Spec sheet', standard: 'Tech pack', full: 'Full production pack' }[settings.length];
    for (let i = 1; i <= total; i++) {
      this.pdf.setPage(i);
      // Header: the brand on the left, the style on the right, one hairline under it.
      let x = this.M;
      if (settings.logo) {
        try {
          const props = this.pdf.getImageProperties(settings.logo), h = 8, w = Math.min(34, h * props.width / props.height);
          const lh = w * props.height / props.width;
          this.pdf.addImage(settings.logo, 'PNG', x, 11 - lh / 2, w, lh, undefined, 'FAST'); x += w + 3.5;
        } catch { /* Logo that cannot be read: the brand name is still printed. */ }
      }
      const brand = settings.brandName.trim();
      if (brand) { this.type(9.5, 'bold'); this.pdf.text(brand, x, 12.6); }
      else if (!settings.logo) { this.type(7, 'normal', MUTED); this.pdf.text(lengthName, x, 12.4); }
      this.type(8.5, 'bold'); this.pdf.text(spec.title, this.W - this.M, 12.4, { align: 'right' });
      const titleWidth = this.pdf.getTextWidth(spec.title);
      if (brand || settings.logo) { this.type(7, 'normal', MUTED); this.pdf.text(lengthName + '   ', this.W - this.M - titleWidth, 12.4, { align: 'right' }); }
      this.stroke(LINE, .2); this.pdf.line(this.M, 17, this.W - this.M, 17);

      // Footer title block, the bordered box factories read first: what this sheet is, and which version.
      const top = this.H - 13.5, h = 8.5;
      const cells: [string, string, number][] = [
        ['Style', settings.styleNumber || '—', 26], ['Season', settings.season || '—', 22], ['Version', String(settings.version), 15],
        ['Date', stamp, 24], ['Status', settings.status, 26], ['Page', `${i} of ${total}`, 16],
      ];
      const blockWidth = cells.reduce((sum, [, , w]) => sum + w, 0);
      let cx = this.W - this.M - blockWidth;
      this.stroke('#D4D4D4', .2); this.pdf.rect(cx, top, blockWidth, h, 'S');
      cells.forEach(([label, value, w], index) => {
        if (index) this.pdf.line(cx, top, cx, top + h);
        this.type(5.2, 'normal', FAINT); this.pdf.text(label.toUpperCase(), cx + 2, top + 3.1, { charSpace: .25 });
        if (label === 'Status') { this.fill(this.accent); this.pdf.circle(cx + 2.7, top + 5.9, .7, 'F'); }
        this.type(6.8, label === 'Page' || label === 'Style' ? 'bold' : 'normal', INK);
        this.pdf.text(value, cx + (label === 'Status' ? 4.4 : 2), top + 6.6);
        cx += w;
      });
      this.type(6.5, 'bold', INK); this.pdf.text(this.pageTitles[i - 1], this.M, top + 3.6);
      const left = [settings.confidential ? 'Confidential' : '', settings.preparedFor ? `Prepared for ${settings.preparedFor}` : '', settings.contact].filter(Boolean).join('   ·   ');
      this.type(6.2, 'normal', MUTED); if (left) this.pdf.text(left, this.M, top + 7.4);
    }
  }

  tile(x: number, y: number, w: number, h: number, colour = TILE) { this.fill(colour); this.pdf.roundedRect(x, y, w, h, 1.6, 1.6, 'F'); }
  eyebrow(textValue: string, x: number, y: number) { this.type(6.5, 'bold', MUTED); this.pdf.text(textValue.toUpperCase(), x, y, { charSpace: .35 }); }
  swatch(x: number, y: number, hex: string, size = 3.2) {
    this.fill(hex); this.pdf.roundedRect(x, y, size, size, .6, .6, 'F');
    if (light(hex)) { this.stroke('#D4D4D4', .15); this.pdf.roundedRect(x, y, size, size, .6, .6, 'S'); }
  }
  picture(picture: Picture | undefined, x: number, y: number, w: number, h: number, placeholder = 'Preview not available') {
    if (!picture) { this.type(7, 'normal', FAINT); this.pdf.text(placeholder, x + w / 2, y + h / 2, { align: 'center' }); return; }
    const scale = Math.min(w / picture.width, h / picture.height), pw = picture.width * scale, ph = picture.height * scale;
    try { this.pdf.addImage(picture.src, picture.src.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', x + (w - pw) / 2, y + (h - ph) / 2, pw, ph, undefined, 'FAST'); }
    catch { this.type(7, 'normal', FAINT); this.pdf.text(placeholder, x + w / 2, y + h / 2, { align: 'center' }); }
  }

  /** Label / value list with hairlines. Returns the height used. */
  facts(rows: Row[], x: number, y: number, w: number, { labelWidth = 32, size = 7.8, title = '' } = {}) {
    let cy = y;
    for (const row of rows) {
      const valueX = x + labelWidth + (row.swatch ? 5 : 0), valueWidth = w - labelWidth - (row.swatch ? 5 : 0);
      const value = this.lines(row.value || '—', valueWidth), note = row.note ? this.lines(row.note, valueWidth) : [];
      const height = Math.max(1, value.length) * this.lineHeight(size) + note.length * this.lineHeight(size - 1) + 3.2;
      if (title && cy + height > this.bottom) { this.page(title, undefined, true); cy = this.y; }
      this.type(size - .6, 'normal', MUTED); this.pdf.text(this.lines(row.label, labelWidth - 3), x, cy + 3.2);
      if (row.swatch) this.swatch(x + labelWidth, cy + .7, row.swatch, 3.2);
      this.type(size, 'normal', INK); this.pdf.text(value, valueX, cy + 3.2);
      if (note.length) { this.type(size - 1, 'normal', MUTED); this.pdf.text(note, valueX, cy + 3.2 + value.length * this.lineHeight(size)); }
      cy += height;
      this.stroke(LINE, .15); this.pdf.line(x, cy - 1, x + w, cy - 1);
    }
    return cy - y;
  }

  /** A wrapping table that continues on the next page with its header repeated. */
  table(columns: Column[], rows: Cell[][], { x = this.M, w = this.content, size = 7.4, title = '', zebra = false, rowHeight = 0 } = {}) {
    const total = columns.reduce((sum, column) => sum + column.width, 0);
    const widths = columns.map(column => column.width / total * w);
    const header = () => {
      this.fill('#F4F4F3'); this.pdf.rect(x, this.y, w, 6.4, 'F');
      this.stroke(this.accentInk, .4); this.pdf.line(x, this.y + 6.4, x + w, this.y + 6.4);
      let cx = x;
      columns.forEach((column, i) => {
        this.type(6, 'bold', '#525252');
        const tx = column.align === 'right' ? cx + widths[i] - 2 : column.align === 'center' ? cx + widths[i] / 2 : cx + 2;
        this.pdf.text(column.title.toUpperCase(), tx, this.y + 4.2, { align: column.align ?? 'left', charSpace: .2 });
        cx += widths[i];
      });
      this.y += 6.4;
    };
    header();
    rows.forEach((row, r) => {
      const cells = row.map(cell => typeof cell === 'string' ? { text: cell } : cell);
      const wrapped = cells.map((cell, i) => cell.image ? [] : this.lines(cell.text || '—', widths[i] - 4 - (cell.swatch ? 4.5 : 0)));
      const height = Math.max(rowHeight, ...wrapped.map(lines => lines.length * this.lineHeight(size) + 3.4));
      if (this.y + height > this.bottom) { this.page(title, undefined, true); header(); }
      if (zebra && r % 2) { this.fill('#FBFBFA'); this.pdf.rect(x, this.y, w, height, 'F'); }
      let cx = x;
      cells.forEach((cell, i) => {
        const column = columns[i];
        if (cell.image) { if (cell.ground) this.tile(cx + 1, this.y + 1, widths[i] - 2, height - 2, cell.ground); this.picture(cell.image, cx + 1.5, this.y + 1.2, widths[i] - 3, height - 2.4, ''); }
        else {
          let tx = cx + 2;
          if (cell.swatch) { this.swatch(tx, this.y + 1.5, cell.swatch, 3); tx += 4.5; }
          this.type(size, cell.bold ? 'bold' : 'normal', cell.muted || !cell.text ? MUTED : INK);
          const ax = column.align === 'right' ? cx + widths[i] - 2 : column.align === 'center' ? cx + widths[i] / 2 : tx;
          this.pdf.text(wrapped[i], ax, this.y + 4, { align: column.align ?? 'left' });
        }
        cx += widths[i];
      });
      this.y += height;
      this.stroke(LINE, .15); this.pdf.line(x, this.y, x + w, this.y);
    });
    this.y += 4;
  }

  paragraph(value: string, x: number, w: number, size = 7.8, colour = INK) {
    const lines = this.lines(value, w);
    this.type(size, 'normal', colour); this.pdf.text(lines, x, this.y + 3);
    this.y += lines.length * this.lineHeight(size) + 2;
  }
}

/**
 * Where something sits, measured from the drawing: side as worn, then the distance below the shoulder line and from the
 * centre line. The drawing is scaled by the base size's chest width (or the artwork's own print width when known).
 */
function pxPerCm(doc: Doc, view: 'front' | 'back') {
  const { spec, assets } = doc.input;
  const fromArtwork = spec.artwork.filter(item => item.side === view && item.widthCm > .5).map(item => assets.shots?.[item.id]).filter(Boolean) as Shot[];
  const values = spec.artwork.filter(item => item.side === view && assets.shots?.[item.id]).map(item => assets.shots![item.id].widthPx / item.widthCm).filter(value => value > 0).sort((a, b) => a - b);
  if (values.length && fromArtwork.length) return values[Math.floor(values.length / 2)];
  const any = Object.values(assets.shots ?? {}).find(shot => shot.bodyWidthPx > 0);
  return any && spec.scale.bodyWidth ? any.bodyWidthPx / spec.scale.bodyWidth : 0;
}
function placementFrom(doc: Doc, shot: Shot | undefined, view: 'front' | 'back', fallback: string) {
  if (!shot || !shot.bodyWidthPx) return fallback;
  const perCm = pxPerCm(doc, view);
  const onSleeve = shot.offsetPx > shot.bodyWidthPx / 2;
  const v = shot.topPx / Math.max(1, shot.bodyHeightPx);
  const zone = onSleeve ? 'sleeve' : view === 'front' ? (v < .35 ? 'chest' : v < .65 ? 'front body' : 'lower front') : (v < .3 ? 'upper back' : v < .65 ? 'centre back' : 'lower back');
  const area = shot.across === 'centre' ? `Centre ${zone}` : `Wearer’s ${shot.across} ${zone}`;
  if (!perCm) return area;
  const down = `top edge ${Math.max(0, shot.topPx / perCm).toFixed(1)} cm below the shoulder line`;
  const across = shot.across === 'centre' ? 'centred on the centre line' : `centre ${(shot.offsetPx / perCm).toFixed(1)} cm from the centre line`;
  return [area, down, onSleeve ? '' : across].filter(Boolean).join(' · ');
}
function sizeFrom(doc: Doc, shot: Shot | undefined, view: 'front' | 'back') {
  const perCm = shot ? pxPerCm(doc, view) : 0;
  return shot && perCm ? `about ${(shot.widthPx / perCm).toFixed(1)} × ${(shot.heightPx / perCm).toFixed(1)} cm (W × H)${doc.input.spec.sizes.length > 1 ? `, size ${doc.input.spec.baseSize}` : ''}` : undefined;
}

const artworkSize = (item: TechPackSpec['artwork'][number]) => item.sizeText || (item.widthCm > 0 ? `${item.widthCm.toFixed(1)} × ${item.heightCm.toFixed(1)} cm` : 'To confirm');
const missingView = (doc: Doc, view: 'front' | 'back') => doc.input.spec.missingViews?.includes(view) ? `No ${view} view supplied` : undefined;

/* ── pages ─────────────────────────────────────────────────────────────── */

function views(doc: Doc, pictures: TechPackAssets['flats'], x: number, y: number, w: number, h: number) {
  const gap = 4, each = (w - gap) / 2;
  (['front', 'back'] as const).forEach((view, i) => {
    const tx = x + i * (each + gap);
    doc.tile(tx, y, each, h);
    doc.eyebrow(view, tx + 4, y + 6);
    doc.picture(pictures[view], tx + 5, y + 9, each - 10, h - 13, missingView(doc, view));
  });
}

function cover(doc: Doc, contents: { title: string; page: number }[]) {
  const { spec, settings, assets, date } = doc.input;
  doc.pageTitles.push('Cover'); doc.sections.push({ title: 'Cover', page: 1 });
  const split = doc.W * .54;
  doc.tile(doc.M, 24, split - doc.M - 4, doc.bottom - 24);
  doc.picture(assets.flats.front ?? assets.flats.back, doc.M + 10, 30, split - doc.M - 24, doc.bottom - 36);
  const x = split + 4, w = doc.W - doc.M - x;
  let y = 32;
  if (settings.logo) {
    try {
      const props = doc.pdf.getImageProperties(settings.logo), h = 14, lw = Math.min(46, h * props.width / props.height), lh = lw * props.height / props.width;
      doc.pdf.addImage(settings.logo, 'PNG', x, y - 6, lw, lh, undefined, 'FAST'); y += lh + 2;
    } catch { /* Unreadable logo: the brand name below still shows. */ }
  }
  doc.type(6.5, 'bold', doc.accentInk); doc.pdf.text([spec.garment, spec.fit].filter(Boolean).join(' · ').toUpperCase(), x, y, { charSpace: .35 }); y += 9;
  doc.type(24, 'bold'); const title = doc.lines(spec.title, w); doc.pdf.text(title, x, y); y += title.length * 9.5;
  if (settings.brandName) { doc.type(10, 'bold', doc.accentInk); doc.pdf.text(settings.brandName, x, y); }
  y += 9;
  y += doc.facts([
    { label: 'Style number', value: settings.styleNumber || '—' },
    ...(settings.season ? [{ label: 'Season', value: settings.season }] : []),
    { label: 'Version', value: `${settings.version} · ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` },
    { label: 'Status', value: settings.status },
    { label: spec.sizes.length > 1 ? 'Base size' : 'Sizes', value: `${spec.baseSize} · measurements in ${spec.unitLabel}` },
    ...(settings.preparedFor ? [{ label: 'Prepared for', value: settings.preparedFor }] : []),
    ...(settings.contact ? [{ label: 'Contact', value: settings.contact }] : []),
  ], x, y, w, { labelWidth: 30 });
  const contentsTop = doc.bottom - 8 - contents.length * 5.2;
  const glance = spec.overview.filter(row => !['Garment', 'Fit', 'Sizes'].includes(row.label));
  if (contentsTop - y > 30) {
    y += 6; doc.eyebrow('At a glance', x, y); y += 2;
    const fit: Row[] = [];
    let used = 0;
    for (const row of glance) { const height = doc.lines(row.value, w - 35).length * doc.lineHeight(7.8) + 3.2; if (y + used + height > contentsTop - 10) break; fit.push(row); used += height; }
    doc.facts(fit, x, y, w, { labelWidth: 30 });
  }
  y = contentsTop;
  doc.eyebrow('Contents', x, y - 3);
  for (const item of contents) {
    doc.type(7.8, 'normal', INK); doc.pdf.text(item.title, x, y + 2.5);
    doc.type(7.8, 'normal', MUTED); doc.pdf.text(String(item.page).padStart(2, '0'), doc.W - doc.M, y + 2.5, { align: 'right' });
    doc.stroke(LINE, .15); doc.pdf.line(x, y + 4, doc.W - doc.M, y + 4);
    y += 5.2;
  }
}

function specSheet(doc: Doc) {
  const { spec, assets, settings } = doc.input;
  doc.page('Spec sheet', 'The essentials for quoting and sampling');
  const left = doc.content * .6, h = spec.artwork.length ? 80 : 84;
  views(doc, assets.flats, doc.M, doc.y, left, h);
  doc.facts(spec.overview, doc.M + left + 6, doc.y, doc.content - left - 6, { labelWidth: 26 });
  doc.y += h + 6;
  // Key construction, so a quote can be priced without the full pack.
  const key = [...spec.construction.filter(row => !row.label.startsWith('Other')), ...spec.wash].slice(0, spec.artwork.length ? 6 : 9);
  if (spec.stitchingHidden) key.push({ label: 'Stitching', value: 'No visible stitching' });
  else if (spec.stitching[0]) key.push({ label: 'Stitching', value: `${spec.stitching[0].style} · ${spec.stitching[0].density}` });
  if (key.length) {
    doc.eyebrow('Construction', doc.M, doc.y); doc.y += 3;
    const per = Math.ceil(key.length / 3), w = (doc.content - 16) / 3, top = doc.y;
    const heights = [0, 1, 2].map(i => doc.facts(key.slice(i * per, (i + 1) * per), doc.M + i * (w + 8), top, w, { labelWidth: 30, size: 7.2 }));
    doc.y = top + Math.max(...heights) + 4;
  }
  if (spec.artwork.length) {
    doc.room(20, 'Spec sheet');
    doc.eyebrow('Artwork', doc.M, doc.y); doc.y += 2;
    doc.table([{ title: '#', width: 6 }, { title: 'Artwork', width: 40 }, { title: 'Method', width: 24 }, { title: 'Size (W × H)', width: 24 }, { title: 'Placement', width: 70 }],
      spec.artwork.map(item => [String(item.number), item.name, item.method, artworkSize(item), item.placement]), { title: 'Spec sheet', size: 7 });
  }
  if (settings.includeQuantities && spec.quantities.length) quantityTable(doc, 'Spec sheet');
}

/** Front and back with the lettered points of measure, and a legend, so the factory measures in the same places. */
function measurementGuide(doc: Doc) {
  const { spec, assets } = doc.input;
  const views = (['front', 'back'] as const).filter(view => assets.measureGuide?.[view]);
  if (!views.length || !spec.measurements.length) return;
  doc.page('Measurement guide', 'Where each point of measure is taken · letters match the measurement table');
  const legendWidth = 62, gap = 6, area = doc.content - legendWidth - gap, top = doc.y, h = doc.bottom - top;
  const each = (area - gap * (views.length - 1)) / views.length;
  views.forEach((view, i) => {
    const x = doc.M + i * (each + gap);
    doc.tile(x, top, each, h);
    doc.eyebrow(view, x + 4, top + 6);
    doc.picture(assets.measureGuide![view], x + 5, top + 9, each - 10, h - 13);
  });
  const x = doc.M + area + gap;
  doc.eyebrow('Points of measure', x, top + 3);
  let y = top + 7;
  for (const row of spec.measurements) {
    if (y > doc.bottom - 6) break;
    doc.fill(doc.accent); doc.pdf.circle(x + 2.6, y + 2.1, 2.4, 'F');
    doc.type(6.6, 'bold', light(doc.accent) ? INK : '#FFFFFF'); doc.pdf.text(row.code, x + 2.6, y + 3.1, { align: 'center' });
    doc.type(7.4, 'normal', INK); const lines = doc.lines(row.name, legendWidth - 8); doc.pdf.text(lines, x + 7.5, y + 3.1);
    y += Math.max(6.4, lines.length * doc.lineHeight(7.4) + 2.6);
    doc.stroke(LINE, .15); doc.pdf.line(x, y - 1.2, x + legendWidth, y - 1.2);
  }
}

function measurements(doc: Doc, withHowTo: boolean) {
  const { spec, assets } = doc.input;
  doc.page('Measurements', `Finished garment, measured flat · ${spec.unitLabel} · ${spec.sizes.length === 1 ? 'one size' : `base size ${spec.baseSize}`}`);
  if (!spec.measurements.length) { doc.paragraph('No measurements have been set for this style yet.', doc.M, doc.content, 8, MUTED); return; }
  // On the spec sheet the lettered front sits beside the table (the full pack has its own guide page).
  const diagram = !withHowTo ? assets.measureGuide?.front : undefined;
  const side = diagram ? doc.content * .34 : 0, top = doc.y;
  if (diagram) { doc.tile(doc.M, top, side, doc.bottom - top - 8); doc.picture(diagram, doc.M + 4, top + 4, side - 8, doc.bottom - top - 16); }
  const x = doc.M + (side ? side + 6 : 0), w = doc.content - (side ? side + 6 : 0);
  const base = spec.baseSize.toLowerCase();
  const columns: Column[] = [{ title: '', width: 5 }, { title: 'Point of measure', width: 30 }, ...(withHowTo ? [{ title: 'How to measure', width: 62 }] : []), { title: 'Tol ±', width: 11, align: 'right' as const },
    ...spec.sizes.map(size => ({ title: spec.sizes.length > 1 && size.toLowerCase() === base ? `${size} ·base` : size, width: spec.sizes.length > 1 ? 11 : 16, align: 'right' as const }))];
  doc.table(columns, spec.measurements.map(row => [
    { text: row.code, bold: true }, { text: row.name, bold: true }, ...(withHowTo ? [{ text: row.howTo, muted: true }] : []),
    row.tolerance.replace('± ', '') || '—',
    ...spec.sizes.map(size => ({ text: row.values[size.toLowerCase()] || '—', bold: size.toLowerCase() === base })),
  ]), { x, w, title: 'Measurements', zebra: true });
  if (spec.measurementNote) { doc.eyebrow('Fit notes', x, doc.y + 2); doc.y += 4; doc.paragraph(spec.measurementNote, x, w * .9); }
  doc.type(6.5, 'normal', MUTED); doc.pdf.text(doc.lines(spec.sizes.length > 1 ? 'Measure the finished garment flat and relaxed. Bold column is the base (sample) size; other sizes are graded from it.' : 'Measure the finished product flat and relaxed.', w), x, Math.min(doc.y + 4, doc.bottom));
}

function materials(doc: Doc, full: boolean) {
  const { spec } = doc.input;
  doc.page('Materials & colour', 'Bill of materials: every fabric, thread, trim, label and packaging item');
  doc.table([{ title: 'Component', width: 24 }, { title: 'Material', width: 64 }, { title: 'Colour', width: 26 }, { title: 'Colour reference', width: 26 }, { title: 'Used on', width: 70 }],
    spec.bom.map(row => [{ text: row.component, bold: true }, row.material, { text: row.colour ?? '', swatch: row.colour }, row.reference ?? (row.colour ? 'To match swatch' : '—'), { text: row.placement + (row.note ? ` · ${row.note}` : ''), muted: false }]),
    { title: 'Materials & colour' });
  if (!spec.colours.length) return;
  doc.room(26, 'Materials & colour');
  doc.eyebrow('Colourway', doc.M, doc.y + 2); doc.y += 5;
  const each = Math.min(52, doc.content / Math.max(4, Math.min(spec.colours.length, full ? 6 : 5)));
  let x = doc.M;
  for (const colour of spec.colours.slice(0, full ? 12 : 5)) {
    if (x + each > doc.W - doc.M + 1) { x = doc.M; doc.y += 24; doc.room(24, 'Materials & colour'); }
    doc.fill(colour.hex); doc.pdf.roundedRect(x, doc.y, each - 4, 10, 1.2, 1.2, 'F');
    if (light(colour.hex)) { doc.stroke('#D4D4D4', .15); doc.pdf.roundedRect(x, doc.y, each - 4, 10, 1.2, 1.2, 'S'); }
    doc.type(7.2, 'bold'); doc.pdf.text(colour.hex, x, doc.y + 14);
    doc.type(6.6, 'normal', MUTED); doc.pdf.text(doc.lines([colour.reference ?? 'No reference', colour.parts.join(', ')].join(' · '), each - 5).slice(0, 2), x, doc.y + 17.5);
    x += each;
  }
  doc.y += 24;
}

function construction(doc: Doc) {
  const { spec, assets } = doc.input;
  doc.page('Construction', 'How the garment is sewn and finished');
  const right = doc.content * .34, left = doc.content - right - 6, start = doc.y;
  if (assets.plain.front || assets.plain.back) {
    const x = doc.M + left + 6, h = (doc.bottom - start - 4) / 2;
    (['front', 'back'] as const).forEach((view, i) => { doc.tile(x, start + i * (h + 4), right, h); doc.eyebrow(view, x + 3, start + i * (h + 4) + 5); doc.picture(assets.plain[view], x + 4, start + i * (h + 4) + 7, right - 8, h - 10, missingView(doc, view)); });
  }
  const rows = [...spec.construction, ...spec.wash];
  if (rows.length) { doc.eyebrow('Construction details', doc.M, doc.y + 2); doc.y += 4; doc.y += doc.facts(rows, doc.M, doc.y, left, { labelWidth: 34, title: 'Construction' }) + 4; }
  doc.room(16, 'Construction');
  doc.eyebrow('Stitching', doc.M, doc.y + 2); doc.y += 4;
  if (spec.stitchingHidden) doc.paragraph('No visible stitching on the outside of the garment. Use blind or internal seams wherever possible.', doc.M, left);
  else if (!spec.stitching.length) doc.paragraph('Not specified. Confirm on the first sample.', doc.M, left);
  else doc.table([{ title: 'Seam / area', width: 30 }, { title: 'Stitch', width: 28 }, { title: 'Thread', width: 16 }, { title: 'Density', width: 26 }, { title: 'Colour', width: 22 }],
    spec.stitching.map(row => [{ text: row.area, bold: true }, row.style, row.thread, row.density, { text: row.colour ?? 'Match body', swatch: row.colour }]), { w: left, title: 'Construction' });
  if (spec.trims.length) {
    doc.room(16, 'Construction');
    doc.eyebrow('Trims & hardware', doc.M, doc.y + 2); doc.y += 4;
    doc.facts(spec.trims, doc.M, doc.y, left, { labelWidth: 34, title: 'Construction' });
  }
}

/** Pockets, zips, patches, hardware and the customer's own uploaded parts: a close-up of each with its specification beside it. */
function measuredDetail(doc: Doc, listed: TechPackSpec['details'][number]) {
  const shot = doc.input.assets.shots?.[listed.id], size = sizeFrom(doc, shot, listed.side);
  const rows = listed.rows.filter(row => row.label !== 'Placement' && !(size && row.label === 'Size'));
  rows.splice(rows.findIndex(row => row.label === 'Side') + 1, 0, ...(shot ? [{ label: 'Placement', value: placementFrom(doc, shot, listed.side, '') }] : listed.rows.filter(row => row.label === 'Placement')), ...(size ? [{ label: 'Size', value: size }] : []));
  return { ...listed, rows: rows.filter(row => row.value) };
}

/** Spec sheet and tech pack: every part in one table, with a small picture. The full pack shows each one large. */
function detailsTable(doc: Doc, compact: boolean) {
  const { spec, assets } = doc.input;
  if (!spec.details.length) return;
  const title = 'Details & trims';
  if (compact) { doc.room(24, title); doc.eyebrow(title, doc.M, doc.y + 2); doc.y += 4; }
  else doc.page(title, 'Every part added to the garment, where it sits and how to make it');
  const value = (rows: Row[], label: string) => rows.find(row => row.label === label)?.value ?? '';
  doc.table([{ title: '#', width: 5 }, ...(compact ? [] : [{ title: 'Close-up', width: 16 }]), { title: 'Part', width: 26 }, { title: 'Make', width: 42 }, { title: 'Placement', width: 36 }, { title: 'Size', width: 26 }],
    spec.details.map(listed => {
      const item = measuredDetail(doc, listed), picture = assets.details[item.id];
      const make = item.rows.filter(row => !['Side', 'Placement', 'Size', 'Type'].includes(row.label)).map(row => `${row.label}: ${row.value}`).join('\n');
      return [{ text: String(item.number), bold: true }, ...(compact ? [] : [{ text: '', image: picture?.closeUp ?? picture?.drawing }]),
        { text: `${item.name}\n${value(item.rows, 'Type')}`, bold: false }, make || '—', `${item.side === 'back' ? 'Back' : 'Front'} · ${value(item.rows, 'Placement') || 'as drawn'}`, value(item.rows, 'Size').replace(/^about /, '≈ ') || 'As drawn'];
    }), { title, rowHeight: compact ? 0 : 22, size: 6.8 });
}

/** Full pack: each part large, a close-up where it sits and its own drawing, with the specification beside it. */
function details(doc: Doc) {
  const { spec, assets } = doc.input;
  if (!spec.details.length) return;
  const title = 'Details & trims';
  doc.page(title, 'Every part added to the garment, shown where it sits, with how to make it');
  const columnWidth = (doc.content - 6) / 2, tile = 48;
  let column = 0, rowTop = doc.y, rowHeight = 0;
  for (const listed of spec.details) {
    const item = measuredDetail(doc, listed);
    const pictures = assets.details[item.id] ?? {};
    const shots = [pictures.closeUp && { picture: pictures.closeUp, label: item.side === "back" ? "Part · back" : "Part · front" }, pictures.drawing && { picture: pictures.drawing, label: 'Part drawing' }].filter(Boolean) as { picture: NonNullable<typeof pictures.closeUp>; label: string }[];
    const textWidth = columnWidth - tile - 5;
    const rowsHeight = item.rows.reduce((sum, row) => sum + Math.max(1, doc.lines(row.value, textWidth - 26).length) * doc.lineHeight(7) + 3.2, 0);
    const height = Math.max(shots.length ? shots.length * (tile + 3) - 3 : tile, 10 + rowsHeight);
    if (rowTop + height > doc.bottom) { doc.page(title, undefined, true); rowTop = doc.y; column = 0; rowHeight = 0; }
    const x = doc.M + column * (columnWidth + 6), y = rowTop;
    if (shots.length) shots.forEach((shot, i) => {
      const ty = y + i * (tile + 3);
      doc.tile(x, ty, tile, tile);
      doc.picture(shot.picture, x + 2.5, ty + 5.5, tile - 5, tile - 8);
      doc.type(5.6, 'bold', MUTED); doc.pdf.text(shot.label.toUpperCase(), x + 2.5, ty + 3.6, { charSpace: .3 });
    });
    else { doc.tile(x, y, tile, tile); doc.picture(undefined, x, y, tile, tile, 'Shown on the flats'); }
    const tx = x + tile + 5;
    doc.type(7, 'bold', doc.accentInk); doc.pdf.text(String(item.number).padStart(2, '0'), tx, y + 3.6);
    doc.type(9, 'bold'); doc.pdf.text(doc.lines(item.name, textWidth - 8)[0] ?? '', tx + 6, y + 3.8);
    doc.facts(item.rows, tx, y + 6.5, textWidth, { labelWidth: 26, size: 7 });
    rowHeight = Math.max(rowHeight, height);
    if (column === 1) { rowTop += rowHeight + 6; rowHeight = 0; column = 0; } else column = 1;
  }
}

function artworkPlacement(doc: Doc) {
  const { spec, assets } = doc.input;
  for (const side of ['front', 'back'] as const) {
    const items = spec.artwork.filter(item => item.side === side);
    if (!items.length) continue;
    doc.page(`Artwork · ${side}`, 'Placement, size and print method for each artwork');
    const left = doc.content * .42, start = doc.y;
    doc.tile(doc.M, start, left, doc.bottom - start);
    doc.picture(assets.flats[side], doc.M + 6, start + 6, left - 12, doc.bottom - start - 12, missingView(doc, side));
    doc.table([{ title: '#', width: 5 }, { title: 'Preview', width: 18 }, { title: 'Artwork', width: 30 }, { title: 'Method & finish', width: 24 }, { title: 'Size', width: 18 }, { title: 'Placement', width: 40 }],
      items.map(item => [
        { text: String(item.number), bold: true }, { text: '', image: assets.artwork[item.id], ground: spec.colours[0]?.hex },
        { text: [item.name, item.colours.length ? `${item.colours.length} colour${item.colours.length > 1 ? 's' : ''}: ${item.colours.slice(0, 4).join(', ')}${item.colours.length > 4 ? '…' : ''}` : ''].filter(Boolean).join('\n') },
        `${item.method}\n${item.finish}`, artworkSize(item), placementFrom(doc, assets.shots?.[item.id], item.side, item.placement) + (item.notes ? `\n${item.notes}` : ''),
      ]), { x: doc.M + left + 6, w: doc.content - left - 6, title: `Artwork · ${side}`, rowHeight: 18, size: 7 });
    doc.type(6.5, 'normal', MUTED);
    doc.pdf.text(doc.lines('Positions are measured on the base size and are approximate. Match the sample to this view; send a strike-off for approval before bulk.', doc.content - left - 6), doc.M + left + 6, Math.min(doc.y + 2, doc.bottom));
  }
}

function artworkDetail(doc: Doc) {
  const { spec, assets } = doc.input;
  for (const item of spec.artwork) {
    doc.page(`Artwork ${item.number} · ${item.name}`.slice(0, 60), `${item.side === 'back' ? 'Back' : 'Front'} · ${item.method}`);
    const left = doc.content * .55, start = doc.y;
    // Shown on the garment's main colour, so light inks stay visible.
    doc.tile(doc.M, start, left, doc.bottom - start, spec.colours[0]?.hex ?? '#EFEFEE');
    doc.picture(assets.artwork[item.id], doc.M + 8, start + 8, left - 16, doc.bottom - start - 16);
    const x = doc.M + left + 6, w = doc.content - left - 6;
    doc.facts([
      { label: 'Print size', value: item.sizeText || !item.widthCm ? artworkSize(item) : `${artworkSize(item)} (W × H)` },
      { label: 'Method', value: item.method }, { label: 'Finish', value: item.finish },
      { label: 'Placement', value: placementFrom(doc, assets.shots?.[item.id], item.side, item.placement) },
      ...(item.fonts.length ? [{ label: 'Fonts', value: item.fonts.join(', '), note: 'Outline text before printing, or use the supplied artwork file.' }] : []),
      ...(item.notes ? [{ label: 'Notes', value: item.notes }] : []),
    ], x, start, w, { labelWidth: 26 });
    if (item.colours.length) {
      let y = start + 70;
      doc.eyebrow(`Ink colours (${item.colours.length})`, x, y); y += 3;
      item.colours.slice(0, 16).forEach((colour, i) => {
        const cx = x + (i % 2) * (w / 2), cy = y + Math.floor(i / 2) * 6;
        doc.swatch(cx, cy, colour, 3.6); doc.type(7.2, 'normal'); doc.pdf.text(colour, cx + 5.5, cy + 2.8);
      });
    }
  }
}

function labelsAndPackaging(doc: Doc, full: boolean) {
  const { spec, assets } = doc.input;
  if (!spec.labels.length && !spec.packaging && !spec.branding?.length) return;
  doc.page('Labels & packaging', 'Branding the factory attaches and packs with the garment');
  const columnWidth = (doc.content - 6) / 2;
  let column = 0, rowTop = doc.y, rowHeight = 0;
  const block = (height: number, draw: (x: number, y: number) => void) => {
    if (rowTop + height > doc.bottom) { doc.page('Labels & packaging', undefined, true); rowTop = doc.y; column = 0; rowHeight = 0; }
    draw(doc.M + column * (columnWidth + 6), rowTop);
    rowHeight = Math.max(rowHeight, height);
    if (column === 1) { rowTop += rowHeight + 6; rowHeight = 0; column = 0; } else column = 1;
  };
  for (const label of spec.labels) {
    const height = 12 + label.rows.length * 5.6 + (label.warnings.length ? 6 : 0);
    block(Math.max(60, height), (x, y) => {
      const pictureWidth = 42;
      doc.tile(x, y, pictureWidth, 54);
      doc.picture(assets.labels[label.label.id]?.[0], x + 4, y + 4, pictureWidth - 8, 46);
      doc.type(9, 'bold'); doc.pdf.text(label.title, x + pictureWidth + 5, y + 4);
      doc.facts(label.rows, x + pictureWidth + 5, y + 6, columnWidth - pictureWidth - 5, { labelWidth: 24, size: 7 });
    });
  }
  if (spec.packaging) {
    const rows = spec.packaging.rows.filter(row => full || !row.label.includes(' / ')).slice(0, full ? 40 : 9);
    block(Math.max(60, 10 + rows.length * 6), (x, y) => {
      const pictureWidth = 42;
      doc.tile(x, y, pictureWidth, 54);
      doc.picture(assets.packaging, x + 4, y + 4, pictureWidth - 8, 46, spec.packaging!.design.category === 'none' ? 'Standard packing' : 'Preview not available');
      doc.type(9, 'bold'); doc.pdf.text('Packaging', x + pictureWidth + 5, y + 4);
      doc.facts(rows, x + pictureWidth + 5, y + 6, columnWidth - pictureWidth - 5, { labelWidth: 24, size: 7 });
    });
  }
  for (const item of spec.branding ?? []) {
    const height = item.rows.reduce((sum, row) => sum + Math.max(1, doc.lines(row.value, columnWidth - 34).length) * doc.lineHeight(7.4) + 3.2, 10);
    block(height, (x, y) => { doc.type(9, 'bold'); doc.pdf.text(item.title, x, y + 4); doc.facts(item.rows, x, y + 6, columnWidth, { labelWidth: 34, size: 7.4 }); });
  }
  if (full) for (const label of spec.labels) {
    const pictures = assets.labels[label.label.id] ?? [];
    if (!pictures.length) continue;
    doc.page(`${label.title} artwork`, 'Shown at actual size where it fits the page');
    const scale = Math.min(1, (doc.content / pictures.length - 8) / label.label.widthMm, (doc.bottom - doc.y - 14) / label.label.heightMm);
    pictures.forEach((picture, i) => {
      const x = doc.M + i * (doc.content / pictures.length);
      doc.picture(picture, x, doc.y + 6, label.label.widthMm * scale, label.label.heightMm * scale);
      doc.type(7, 'normal', MUTED); doc.pdf.text(`${pictures.length > 1 ? (i ? 'Back' : 'Front') + ' · ' : ''}${label.label.widthMm} × ${label.label.heightMm} mm · ${Math.round(scale * 100)}%`, x, doc.y + 3);
    });
    if (label.warnings.length) { doc.y = doc.bottom - 10; doc.paragraph('Check: ' + label.warnings.join(' · '), doc.M, doc.content, 7, MUTED); }
  }
}

function quantityTable(doc: Doc, title: string) {
  const { spec } = doc.input;
  doc.room(20, title);
  doc.eyebrow('Quantities', doc.M, doc.y + 2); doc.y += 4;
  doc.table([{ title: 'Order', width: 26 }, ...spec.sizes.map(size => ({ title: size, width: 12, align: 'right' as const })), { title: 'Total', width: 14, align: 'right' }],
    spec.quantities.map(line => [{ text: line.label, bold: true }, ...spec.sizes.map(size => String(line.bySize[size.toLowerCase() as keyof typeof line.bySize] || '—')), { text: String(line.total), bold: true }]), { title });
}

function orderAndSignOff(doc: Doc, full: boolean) {
  const { spec, settings, history } = doc.input;
  const hasNotes = spec.notes.length > 0;
  doc.page(full ? 'Notes, order & approval' : 'Order & approval', 'Quantities, instructions and sign-off');
  if (settings.includeQuantities && spec.quantities.length) quantityTable(doc, 'Order & approval');
  const steps: Row[] = [
    { label: 'Sample', value: `${spec.sizes.length > 1 ? 'Size ' : ''}${spec.baseSize}. Send photos and a measurement report (actual against spec) before dispatch.` },
    ...(spec.colours.length ? [{ label: 'Colour', value: 'Lab dip for each fabric colour, approved before bulk fabric is dyed.' }] : []),
    ...(spec.artwork.length ? [{ label: 'Artwork', value: 'Print or embroidery strike-off on the production fabric, approved before bulk.' }] : []),
    ...(spec.labels.length ? [{ label: 'Labels', value: 'Label proofs before ordering. Care label to match the final fabric and destination country.' }] : []),
    { label: 'Changes', value: 'Any change to fabric, trims or measurements is agreed in writing and added to the next version of this pack.' },
  ];
  doc.room(30, 'Order & approval');
  const columnTop = doc.y, wide = full && history.length > 1 ? doc.content * .64 : doc.content * .72;
  doc.eyebrow('Sampling & approval steps', doc.M, doc.y + 2); doc.y += 4;
  doc.y += doc.facts(steps, doc.M, doc.y, wide, { labelWidth: 34, title: 'Order & approval' }) + 4;
  if (hasNotes) {
    doc.eyebrow('Production notes', doc.M, doc.y + 2); doc.y += 4;
    doc.y += doc.facts(spec.notes, doc.M, doc.y, wide, { labelWidth: 34, title: 'Order & approval' }) + 4;
  }
  if (full && history.length > 1) {
    // Beside the steps, so the approval boxes keep their place on this page.
    const below = doc.y, x = doc.M + wide + 8;
    doc.y = columnTop;
    doc.eyebrow('Revision history', x, doc.y + 2); doc.y += 4;
    doc.table([{ title: 'Version', width: 12 }, { title: 'Date', width: 24 }, { title: 'Exported as', width: 30 }],
      history.slice(-6).reverse().map(entry => [`v${entry.version}`, entry.date, entry.length]), { x, w: doc.content - wide - 8, title: 'Order & approval', size: 6.8 });
    doc.y = Math.max(below, doc.y);
  }
  if (settings.includeSignOff) {
    doc.room(30, 'Order & approval');
    const y = Math.max(doc.y + 4, doc.bottom - 28), w = (doc.content - 12) / 3;
    ['Approved by brand', 'Accepted by factory', 'Sample approved'].forEach((label, i) => {
      const x = doc.M + i * (w + 6);
      doc.stroke('#D4D4D4', .2); doc.pdf.roundedRect(x, y, w, 24, 1.4, 1.4, 'S');
      doc.eyebrow(label, x + 4, y + 5.5);
      doc.type(6.5, 'normal', FAINT); doc.pdf.text('Name', x + 4, y + 13); doc.pdf.text('Signature', x + 4, y + 20); doc.pdf.text('Date', x + w * .62, y + 20);
      doc.stroke(LINE, .15); doc.pdf.line(x + 13, y + 13.5, x + w - 4, y + 13.5); doc.pdf.line(x + 17, y + 20.5, x + w * .58, y + 20.5); doc.pdf.line(x + w * .62 + 8, y + 20.5, x + w - 4, y + 20.5);
    });
  }
}

/** Full pack: what the factory checks before shipping. Sensible defaults for this garment, to agree with the factory. */
function qualityControl(doc: Doc) {
  const { spec, settings } = doc.input;
  doc.page('Quality control', 'Standards the bulk must meet · defaults to confirm with your factory');
  const knit = /fleece|terry|jersey|rib|knit|interlock|pique/i.test(spec.bom.map(row => row.material).join(' '));
  const rows: Row[] = [
    { label: 'Measurements', value: `Every point of measure within the tolerance in the Measurements table (${spec.sizes.length > 1 ? 'base size ' : ''}${spec.baseSize}). Measure garments flat after a relaxation of 24 hours.` },
    { label: 'Shrinkage', value: `${knit ? '5' : '3'}% maximum in length and width after 3 home washes at 30 °C (ISO 6330, ISO 5077).` },
    { label: 'Colour fastness', value: 'Washing grade 4 or better (ISO 105-C06). Rubbing grade 4 dry, 3 wet (ISO 105-X12). Light grade 4 (ISO 105-B02).' },
    { label: 'Pilling', value: 'Grade 3–4 or better after 2,000 cycles (ISO 12945-2).' },
    { label: 'Spirality', value: knit ? 'Side seam twist no more than 5% after washing.' : 'Not applicable to woven fabric.' },
    ...(spec.artwork.length ? [{ label: 'Prints & embroidery', value: 'No cracking, peeling or fading after 5 home washes at 30 °C, inside out. Embroidery backing trimmed, no loose threads, no puckering.' }] : []),
    { label: 'Stitching', value: spec.stitchingHidden ? 'No stitches visible on the outside. Inside seams secure, no open or skipped stitches.' : 'Stitch type, density and thread colour as in the Stitching table. No skipped, broken or loose stitches; back-tacks at every seam end.' },
    ...(spec.details.length ? [{ label: 'Details & trims', value: 'Every part in Details & trims present, placed within 0.5 cm of the stated position, securely attached (zips run smoothly, pulls and patches pass a 70 N pull test).' }] : []),
    { label: 'Labels', value: spec.labels.length ? 'Labels as specified, straight, centred and securely attached; care label matches the final fabric.' : 'Care and content labels required by the destination country.' },
    { label: 'Appearance', value: 'Clean, pressed, no stains, holes, shading between panels or loose threads. Colour matched to the approved lab dip.' },
    { label: 'Inspection', value: 'Final random inspection to AQL 2.5 for major and 4.0 for minor defects (ISO 2859-1). Critical defects (broken needle, sharp parts, mould): zero.' },
    { label: 'Approved sample', value: `Bulk to match the approved sample of version ${settings.version}${settings.styleNumber ? ` (${settings.styleNumber})` : ''}. Keep one sealed sample per colour.` },
  ];
  doc.facts(rows, doc.M, doc.y, doc.content * .72, { labelWidth: 38, title: 'Quality control' });
}

function references(doc: Doc) {
  const { spec } = doc.input;
  if (!spec.references.length) return;
  doc.page('References', 'Supporting images and instructions from the customer');
  for (const entry of spec.references) {
    doc.room(22, 'References');
    doc.type(9, 'bold'); doc.pdf.text(entry.title, doc.M, doc.y + 3); doc.y += 6;
    if (entry.text) doc.paragraph(entry.text, doc.M, doc.content * .7, 7.6, MUTED);
    const images = entry.files.filter(file => file.src);
    let x = doc.M;
    for (const file of images) {
      if (x + 60 > doc.W - doc.M) { x = doc.M; doc.y += 50; }
      if (doc.room(50, 'References')) x = doc.M;
      doc.tile(x, doc.y, 58, 44);
      try { const props = doc.pdf.getImageProperties(file.src!); doc.picture({ src: file.src!, width: props.width, height: props.height }, x + 2, doc.y + 2, 54, 40); } catch { /* Unreadable reference: its name is listed below. */ }
      x += 62;
    }
    if (images.length) doc.y += 48;
    const others = entry.files.filter(file => !file.src).map(file => file.name);
    if (others.length) doc.paragraph('Files: ' + others.join(', '), doc.M, doc.content, 7, MUTED);
  }
}

/** The garment as it will really look: the Real view photos, front and back. */
function realView(doc: Doc) {
  const photos = doc.input.assets.realView;
  // The export window only fills these when the customer chose a Real view page.
  if (!photos || !Object.keys(photos).length) return;
  const views = (['front', 'back'] as const).filter(view => photos[view]);
  doc.page('Real view', 'How the finished garment should look · for look and feel only');
  const gap = 6, noteHeight = 12, w = (doc.content - gap * (views.length - 1)) / views.length, top = doc.y, h = doc.bottom - top - noteHeight;
  views.forEach((view, i) => {
    const photo = photos[view]!, x = doc.M + i * (w + gap);
    doc.tile(x, top, w, h);
    doc.picture(photo, x + 3, top + 8, w - 6, h - 11);
    doc.eyebrow(view, x + 4, top + 5);
    if (!photo.current) {
      doc.type(6.5, 'normal', MUTED);
      doc.pdf.text('Made before the latest design changes', x + w - 4, top + 5, { align: 'right' });
    }
  });
  doc.type(7, 'normal', MUTED);
  doc.pdf.text(doc.lines('AI photo of the finished garment, to show colour, fabric and print as they should look. Where it differs from the flats, measurements or specs in this pack, the specs are correct.', doc.content), doc.M, doc.bottom - noteHeight + 5);
}

function layout(doc: Doc, contents: { title: string; page: number }[]) {
  const { settings } = doc.input;
  const length = settings.length;
  if (length === 'short') {
    specSheet(doc);
    realView(doc);
    measurements(doc, false);
    materials(doc, false);
    detailsTable(doc, true);
    return;
  }
  cover(doc, contents);
  realView(doc);
  measurementGuide(doc);
  measurements(doc, true);
  materials(doc, length === 'full');
  construction(doc);
  if (length === 'full') details(doc); else detailsTable(doc, false);
  artworkPlacement(doc);
  if (length === 'full') artworkDetail(doc);
  labelsAndPackaging(doc, length === 'full');
  if (length === 'full') qualityControl(doc);
  if (length === 'full' || doc.input.spec.originals) references(doc);
  orderAndSignOff(doc, length === 'full');
}

export function renderTechPack(input: RenderInput) {
  // First pass finds where each section starts, so the cover can list real page numbers.
  const draft = new Doc(input);
  layout(draft, []);
  const contents = draft.sections.filter(section => section.title !== 'Cover' && !section.title.includes('(continued)'))
    .reduce<{ title: string; page: number }[]>((list, section) => {
      const title = section.title.startsWith('Artwork ') && /^Artwork \d/.test(section.title) ? 'Artwork details' : section.title.replace(/ · (front|back)$/, '');
      return list.some(item => item.title === title) ? list : [...list, { title, page: section.page }];
    }, []);
  const doc = new Doc(input);
  layout(doc, contents);
  doc.chrome();
  const safe = (doc.input.spec.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'Style');
  const lengthName = { short: 'Spec-Sheet', standard: 'Tech-Pack', full: 'Full-Tech-Pack' }[input.settings.length];
  return { blob: doc.pdf.output('blob'), fileName: `${safe}${input.settings.styleNumber ? '-' + input.settings.styleNumber.replace(/[^a-z0-9-]+/gi, '') : ''}-${lengthName}-v${input.settings.version}.pdf`, pages: doc.pageTitles.length };
}
