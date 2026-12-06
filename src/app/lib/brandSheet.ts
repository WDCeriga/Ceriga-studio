import type { BrandItem, BrandKit } from './brandKit';
import { confirmedReference, itemsOf } from './brandKit';
import { hexToRgb, isHex, readableOn } from './colourMath';
import { loadFontWeight, weightName } from './fontCatalog';

/**
 * The Brand sheet: a downloadable A4 PDF of the identity, built from the kit itself.
 * Type specimens are drawn with the real fonts (as images, so the PDF needs no font embedding).
 */
export type SheetSection = 'logos' | 'colours' | 'type' | 'artwork' | 'labels' | 'packaging' | 'company';
export const SHEET_SECTIONS: [SheetSection, string][] = [
  ['logos', 'Logos'], ['colours', 'Colours'], ['type', 'Typography'], ['artwork', 'Artwork'], ['labels', 'Labels'], ['packaging', 'Packaging'], ['company', 'Company details'],
];

export type SheetInput = {
  kit: BrandKit;
  sections: SheetSection[];
  /** Asset id → preview image URL. */
  previews: Map<string, string>;
  /** Label / packaging project id → lines describing it. */
  projectLines: Map<string, string[]>;
};

type Img = { data: string; w: number; h: number };

async function toPng(src: string, max = 900): Promise<Img | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const iw = img.naturalWidth || 600, ih = img.naturalHeight || 600;
    const s = Math.min(1, max / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.round(iw * s); c.height = Math.round(ih * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/png'), w: c.width, h: c.height };
  } catch { return null; }
}

async function textImage(text: string, family: string, weight: number, px: number, upper?: boolean, tracking = 0): Promise<Img> {
  await loadFontWeight(family, weight);
  await document.fonts.load(`${weight} ${px}px '${family}'`).catch(() => {});
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `${weight} ${px * 3}px '${family}', Inter, sans-serif`;
  ctx.font = font;
  const t = upper ? text.toUpperCase() : text;
  const spacing = (tracking / 1000) * px * 3;
  const w = Math.ceil(ctx.measureText(t).width + spacing * t.length) + 8;
  c.width = Math.min(w, 4000); c.height = Math.ceil(px * 3 * 1.3);
  ctx.font = font; ctx.fillStyle = '#1f1f1d'; ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
  ctx.fillText(t, 2, c.height / 2);
  return { data: c.toDataURL('image/png'), w: c.width, h: c.height };
}

const fit = (img: Img, bw: number, bh: number) => { const s = Math.min(bw / img.w, bh / img.h); return { w: img.w * s, h: img.h * s }; };

export async function downloadBrandSheet({ kit, sections, previews, projectLines }: SheetInput) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 16;
  const ink: [number, number, number] = [31, 31, 29], muted: [number, number, number] = [111, 110, 105];
  const colours = itemsOf(kit, 'colour');
  const primary = colours.find((c) => c.role === 'primary')?.data.hex ?? '#1F1F1D';
  const logos = itemsOf(kit, 'logo').sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0));
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  let page = 1;

  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...muted);
    doc.text(`${kit.name} · Brand sheet · ${date}`, M, H - 9);
    doc.text(String(page), W - M, H - 9, { align: 'right' });
  };
  const newPage = (title: string, sub?: string) => {
    doc.addPage(); page += 1; footer();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(...ink); doc.text(title, M, M + 8);
    if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted); doc.text(sub, M, M + 15, { maxWidth: W - 2 * M }); }
    return M + 26;
  };
  const fill = (hex: string) => { const [r, g, b] = hexToRgb(isHex(hex) ? hex : '#FFFFFF'); doc.setFillColor(r, g, b); };
  const image = async (assetId: string | undefined, x: number, y: number, bw: number, bh: number) => {
    const src = assetId ? previews.get(assetId) : undefined;
    const img = src ? await toPng(src) : null;
    if (!img) return;
    const s = fit(img, bw, bh);
    doc.addImage(img.data, 'PNG', x + (bw - s.w) / 2, y + (bh - s.h) / 2, s.w, s.h);
  };

  // Cover
  fill(primary); doc.rect(0, 0, W, H, 'F');
  const onInk = readableOn(primary) === '#FFFFFF';
  const main = logos[0];
  if (main) { doc.setFillColor(255, 255, 255); doc.roundedRect(W / 2 - 50, 70, 100, 100, 6, 6, 'F'); await image(main.assetId, W / 2 - 38, 82, 76, 76); }
  doc.setTextColor(...(onInk ? [255, 255, 255] as [number, number, number] : ink));
  doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.text(kit.name, W / 2, 200, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
  if (kit.profile.description) doc.text(kit.profile.description, W / 2, 210, { align: 'center', maxWidth: 150 });
  doc.setFontSize(8.5); doc.text(`Brand identity sheet · ${date}`, W / 2, H - 20, { align: 'center' });

  if (sections.includes('logos') && logos.length) {
    let y = newPage('Logos', 'Use the primary logo wherever possible. Keep clear space around it equal to the height of its first letter.');
    const cell = (W - 2 * M - 8) / 2;
    for (const [i, logo] of logos.entries()) {
      const x = M + (i % 2) * (cell + 8);
      if (i % 2 === 0 && i > 0) y += 70;
      if (y + 62 > H - 20) { y = newPage('Logos (continued)'); }
      doc.setFillColor(244, 243, 240); doc.roundedRect(x, y, cell / 2 - 2, 48, 3, 3, 'F');
      fill(logo.data.ground === 'dark' ? '#1B1C1E' : primary); doc.roundedRect(x + cell / 2 + 2, y, cell / 2 - 2, 48, 3, 3, 'F');
      await image(logo.assetId, x + 6, y + 6, cell / 2 - 14, 36);
      await image(logo.data.reversedAssetId ?? logo.assetId, x + cell / 2 + 8, y + 6, cell / 2 - 14, 36);
      doc.setFontSize(9); doc.setTextColor(...ink); doc.setFont('helvetica', 'bold');
      doc.text(logo.name || 'Logo', x, y + 55);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...muted);
      doc.text((logo.role ?? '').replace(/^./, (c) => c.toUpperCase()), x, y + 60);
    }
  }

  if (sections.includes('colours') && colours.length) {
    let y = newPage('Colours', 'Screen values (HEX, RGB). Production references are listed only where confirmed against a physical swatch.');
    for (const c of colours) {
      if (y + 30 > H - 20) y = newPage('Colours (continued)');
      const hex = c.data.hex ?? '#FFFFFF';
      fill(hex); doc.roundedRect(M, y, 40, 24, 2.5, 2.5, 'F');
      doc.setDrawColor(225, 224, 220); doc.roundedRect(M, y, 40, 24, 2.5, 2.5, 'S');
      doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
      doc.text(c.name || hex, M + 48, y + 7);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...muted);
      doc.text(`${(c.role ?? 'colour').replace(/^./, (x) => x.toUpperCase())}`, M + 48, y + 12.5);
      doc.setTextColor(...ink);
      doc.text(`HEX ${hex}    RGB ${hexToRgb(hex).join(' ')}`, M + 48, y + 18);
      const ref = confirmedReference(c);
      doc.setTextColor(...(ref ? [47, 107, 74] as [number, number, number] : muted));
      doc.text(ref ? `Production reference: ${ref} (confirmed)` : c.data.reference ? `Reference ${c.data.reference}: not yet confirmed against a swatch` : 'No production reference yet. Screen colour only', M + 48, y + 23);
      y += 32;
    }
  }

  const fonts = itemsOf(kit, 'font');
  if (sections.includes('type') && fonts.length) {
    let y = newPage('Typography');
    for (const f of fonts) {
      if (!f.data.family) continue;
      if (y + 50 > H - 20) y = newPage('Typography (continued)');
      const w = f.data.weight ?? 400;
      const sample = f.role === 'display' ? kit.name : f.role === 'label' ? '100% organic cotton' : 'The quick brown fox jumps over the lazy dog';
      const img = await textImage(sample, f.data.family, w, f.role === 'display' ? 40 : 18, f.data.upper, f.data.tracking ?? 0);
      const s = fit(img, W - 2 * M, f.role === 'display' ? 22 : 12);
      doc.setFontSize(8); doc.setTextColor(...muted); doc.setFont('helvetica', 'bold');
      doc.text((f.role ?? 'type').toUpperCase(), M, y);
      doc.addImage(img.data, 'PNG', M, y + 3, s.w, s.h);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...ink);
      doc.text(`${f.data.family} · ${weightName(w)} ${w}${f.data.size ? ` · ${f.data.size}px` : ''}${f.data.tracking ? ` · tracking ${f.data.tracking}` : ''}${f.data.upper ? ' · uppercase' : ''}`, M, y + s.h + 9);
      y += s.h + 20;
    }
  }

  const art = [...itemsOf(kit, 'graphic'), ...itemsOf(kit, 'pattern')];
  if (sections.includes('artwork') && art.length) {
    let y = newPage('Artwork');
    const cell = (W - 2 * M - 16) / 3;
    for (const [i, a] of art.entries()) {
      if (i % 3 === 0 && i > 0) y += cell + 14;
      if (y + cell + 10 > H - 20) y = newPage('Artwork (continued)');
      const x = M + (i % 3) * (cell + 8);
      doc.setFillColor(244, 243, 240); doc.roundedRect(x, y, cell, cell, 3, 3, 'F');
      await image(a.assetId, x + 5, y + 5, cell - 10, cell - 10);
      doc.setFontSize(8.5); doc.setTextColor(...ink); doc.text(`${a.name || 'Artwork'} · ${a.kind}`, x, y + cell + 6, { maxWidth: cell });
    }
  }

  const projectPage = (title: string, list: BrandItem[]) => {
    let y = newPage(title);
    for (const item of list) {
      if (y + 20 > H - 20) y = newPage(`${title} (continued)`);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...ink); doc.text(item.name || title, M, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted);
      const lines = (item.data.projectId && projectLines.get(item.data.projectId)) || [item.data.summary ?? ''];
      lines.filter(Boolean).forEach((l, n) => doc.text(l, M, y + 6 + n * 5));
      y += 12 + Math.max(1, lines.length) * 5;
    }
  };
  if (sections.includes('labels') && itemsOf(kit, 'label').length) projectPage('Labels', itemsOf(kit, 'label'));
  if (sections.includes('packaging') && itemsOf(kit, 'packaging').length) projectPage('Packaging', itemsOf(kit, 'packaging'));

  const p = kit.profile;
  const rows = [['Legal name', p.company], ['Registered address', p.address], ['Website', p.website], ['RN number', p.rn], ['CA number', p.ca]].filter(([, v]) => v) as [string, string][];
  if (sections.includes('company') && rows.length) {
    let y = newPage('Company details', 'Shared on every label. Country of manufacture, fibre content and care are set per product, not here.');
    for (const [k, v] of rows) {
      doc.setFontSize(8); doc.setTextColor(...muted); doc.text(k.toUpperCase(), M, y);
      doc.setFontSize(10.5); doc.setTextColor(...ink); const lines = doc.splitTextToSize(v, W - 2 * M); doc.text(lines, M, y + 5.5);
      y += 10 + lines.length * 5;
    }
  }

  doc.save(`${kit.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'brand'}-brand-sheet.pdf`);
}
