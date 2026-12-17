import { captureGarment } from './garmentPicture';
import type { Drop, DropPiece } from './drops';
import { money, pieceFacts, styleCode } from './drops';
import { hexToRgb, isHex } from './colourMath';
import type { ProjectListItem } from './projectsDb';

/**
 * The line sheet: an A4 landscape PDF a brand sends to shops and investors.
 * Cover, three pieces per page, then an order form. Garment pictures are taken from the drop page itself,
 * so they are exactly what the Builder draws. Facts come from the saved projects; blanks stay blank.
 */
type Row = { piece: DropPiece; project: ProjectListItem; index: number };
type Img = { data: string; w: number; h: number };

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

async function pictureOf(projectId: string): Promise<Img | null> {
  // Drawn at print resolution (about 300 dpi for a 90 mm tile).
  const cropped = await captureGarment(projectId, 1800);
  return cropped ? { data: cropped.toDataURL('image/png'), w: cropped.width, h: cropped.height } : null;
}

export async function downloadLineSheet({ drop, pieces, brandName }: { drop: Drop; pieces: Row[]; brandName: string }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = 297, H = 210, M = 16;
  const ink: [number, number, number] = [31, 31, 29], muted: [number, number, number] = [118, 117, 112], faint: [number, number, number] = [205, 203, 197];
  const tiles: [number, number, number][] = [[236, 235, 230], [229, 233, 226], [236, 229, 218]];
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const title = [brandName, drop.name].filter(Boolean).join(' · ');
  const pictures = new Map<string, Img | null>();
  for (const r of pieces) pictures.set(r.project.id, await pictureOf(r.project.id));
  let page = 1;

  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...muted);
    doc.text(`${title} · Line sheet · ${date}`, M, H - 8);
    doc.text(String(page), W - M, H - 8, { align: 'right' });
  };
  const newPage = () => { doc.addPage(); page += 1; footer(); };
  const fitIn = (img: Img, x: number, y: number, bw: number, bh: number) => {
    const s = Math.min(bw / img.w, bh / img.h);
    doc.addImage(img.data, 'PNG', x + (bw - img.w * s) / 2, y + (bh - img.h * s) / 2, img.w * s, img.h * s, undefined, 'SLOW');
  };
  const swatch = (hex: string, x: number, y: number, r = 2.2) => {
    const [cr, cg, cb] = hexToRgb(isHex(hex) ? hex : '#FFFFFF');
    doc.setFillColor(cr, cg, cb); doc.setDrawColor(...faint); doc.setLineWidth(0.2); doc.circle(x, y, r, 'FD');
  };

  // Cover
  doc.setFillColor(244, 243, 240); doc.rect(0, 0, W, H, 'F');
  doc.setTextColor(...muted); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text((brandName || 'Line sheet').toUpperCase(), M, M + 4, { charSpace: 0.6 });
  doc.setTextColor(...ink); doc.setFontSize(40); doc.text(drop.name, M, 64);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(...muted);
  doc.text([drop.season, `${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'}`, drop.launch && `Launch ${drop.launch}`].filter(Boolean).join('   ·   '), M, 74);
  const strip = pieces.slice(0, 6);
  if (strip.length) {
    const gap = 6, cw = Math.min(42, (W - 2 * M - gap * (strip.length - 1)) / strip.length), ch = cw * 1.2, y0 = H - 26 - ch;
    strip.forEach((r, i) => {
      const x = M + i * (cw + gap);
      doc.setFillColor(...tiles[i % 3]!); doc.roundedRect(x, y0, cw, ch, 3, 3, 'F');
      const img = pictures.get(r.project.id); if (img) fitIn(img, x + cw * 0.12, y0 + ch * 0.1, cw * 0.76, ch * 0.8);
    });
  }
  doc.setFontSize(7.5); doc.setTextColor(...muted); doc.text(`Line sheet · ${date}`, M, H - 8);

  // Pieces, three to a page
  const colW = (W - 2 * M - 2 * 10) / 3;
  for (let start = 0; start < pieces.length; start += 3) {
    newPage();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...ink); doc.text(drop.name, M, M + 4);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...muted);
    doc.text(`${start + 1}–${Math.min(start + 3, pieces.length)} of ${pieces.length}`, W - M, M + 4, { align: 'right' });
    pieces.slice(start, start + 3).forEach((r, k) => {
      const x = M + k * (colW + 10), y = M + 10, th = 108;
      const facts = pieceFacts(r.project);
      doc.setFillColor(...tiles[(start + k) % 3]!); doc.roundedRect(x, y, colW, th, 3, 3, 'F');
      const img = pictures.get(r.project.id); if (img) fitIn(img, x + colW * 0.1, y + th * 0.08, colW * 0.8, th * 0.84);
      let ty = y + th + 8;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...muted); doc.text(styleCode(drop, r.index), x, ty);
      ty += 5.5;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...ink);
      const nameLines = doc.splitTextToSize(r.project.name, colW) as string[]; doc.text(nameLines.slice(0, 2), x, ty); ty += nameLines.slice(0, 2).length * 5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...muted);
      const spec = doc.splitTextToSize([facts.type, facts.fabric].filter(Boolean).join(' · '), colW) as string[];
      doc.text(spec.slice(0, 2), x, ty + 1); ty += spec.slice(0, 2).length * 4 + 4;
      if (facts.colourways.length) {
        let cx = x;
        for (const c of facts.colourways.slice(0, 4)) {
          swatch(c.hex, cx + 2.2, ty - 1);
          doc.setTextColor(...ink); doc.setFontSize(8); doc.text(c.name, cx + 6, ty);
          cx += 9 + doc.getTextWidth(c.name);
          if (cx > x + colW - 20) break;
        }
        ty += 6;
      }
      if (facts.sizes) { doc.setTextColor(...muted); doc.setFontSize(8.5); doc.text(`Sizes ${facts.sizes}`, x, ty); ty += 6; }
      if (r.piece.note) { doc.setTextColor(...muted); doc.setFontSize(8); const n = doc.splitTextToSize(r.piece.note, colW) as string[]; doc.text(n.slice(0, 2), x, ty); ty += n.slice(0, 2).length * 4 + 2; }
      doc.setDrawColor(...faint); doc.setLineWidth(0.2); doc.line(x, ty, x + colW, ty); ty += 6;
      doc.setFontSize(8); doc.setTextColor(...muted); doc.text('Wholesale', x, ty); doc.text('RRP', x + colW / 2, ty);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ink);
      doc.text(money(r.piece.wholesaleCents, drop.currency) || '—', x, ty + 6); doc.text(money(r.piece.retailCents, drop.currency) || '—', x + colW / 2, ty + 6);
    });
  }

  // Order form
  newPage();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...ink); doc.text('Order form', M, M + 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...muted);
  doc.text('Write quantities per size. One row per style and colourway.', M, M + 10);
  const cols: [string, number][] = [['Style', 22], ['Name', 58], ['Colourway', 40], ...SIZES.map((s) => [s, 13] as [string, number]), ['Total', 16], ['Wholesale', 24], ['RRP', 24]];
  const tableW = cols.reduce((a, [, w]) => a + w, 0), scale = (W - 2 * M) / tableW;
  let y = M + 20;
  const header = () => {
    let x = M; doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...muted);
    for (const [label, w] of cols) { doc.text(label.toUpperCase(), x + 1.5, y); x += w * scale; }
    y += 3; doc.setDrawColor(...ink); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 1;
  };
  header();
  for (const r of pieces) {
    const facts = pieceFacts(r.project);
    for (const c of facts.colourways.length ? facts.colourways : [{ name: '—', hex: '' }]) {
      if (y + 9 > H - 40) { newPage(); y = M + 8; header(); }
      let x = M; const mid = y + 5.5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...ink);
      const cells = [styleCode(drop, r.index), r.project.name, c.name];
      cols.forEach(([label, w], i) => {
        const cw = w * scale;
        if (i < 3) {
          if (i === 2 && c.hex) { swatch(c.hex, x + 3.5, mid - 1, 1.8); doc.text((doc.splitTextToSize(cells[i]!, cw - 8) as string[])[0]!, x + 7, mid); }
          else doc.text((doc.splitTextToSize(cells[i]!, cw - 3) as string[])[0]!, x + 1.5, mid);
        } else if (label === 'Wholesale') doc.text(money(r.piece.wholesaleCents, drop.currency) || '—', x + 1.5, mid);
        else if (label === 'RRP') doc.text(money(r.piece.retailCents, drop.currency) || '—', x + 1.5, mid);
        else { doc.setDrawColor(...faint); doc.setLineWidth(0.2); doc.roundedRect(x + 1.5, y + 1.8, cw - 3, 5.6, 1, 1, 'S'); }
        x += cw;
      });
      y += 9; doc.setDrawColor(...faint); doc.setLineWidth(0.15); doc.line(M, y, W - M, y);
    }
  }
  y += 10;
  doc.setFontSize(8.5); doc.setTextColor(...muted);
  if (drop.terms) { const t = doc.splitTextToSize(drop.terms, W - 2 * M) as string[]; doc.setTextColor(...ink); doc.text(t, M, y); y += t.length * 4.5 + 6; doc.setTextColor(...muted); }
  ['Store', 'Contact', 'Email', 'Delivery address'].forEach((label, i) => {
    const x = M + (i % 2) * ((W - 2 * M) / 2 + 4), ly = y + Math.floor(i / 2) * 11;
    if (ly > H - 16) return;
    doc.text(label, x, ly); doc.setDrawColor(...faint); doc.line(x + 26, ly + 0.5, x + (W - 2 * M) / 2 - 6, ly + 0.5);
  });

  doc.save(`${drop.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'collection'}-line-sheet.pdf`);
}
