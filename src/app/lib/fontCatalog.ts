import { STUDIO_FONTS, ensureStudioFont } from './studioFontCatalog';
import { CLOTHING_FONTS } from './displayFonts';
import { workspaceFonts } from './workspaceFonts';

/**
 * One font list for the Brand Kit and the Builder font pickers: the clothing display fonts, the studio catalogue
 * and the account's uploaded fonts. Weights come from each font's real files, never assumed.
 */
export type CatalogFont = {
  family: string;
  label: string;
  category: string;
  weights: number[];
  italic: boolean;
  source: 'display' | 'studio' | 'uploaded';
  licence: string;
  licenceUrl?: string;
};

const CATEGORY: Record<string, string> = { Sans: 'Sans serif', Serif: 'Serif', Display: 'Display', Script: 'Script', Mono: 'Mono' };

export function fontCatalog(): CatalogFont[] {
  const out = new Map<string, CatalogFont>();
  for (const f of workspaceFonts()) {
    const prev = out.get(f.family);
    out.set(f.family, {
      family: f.family, label: f.displayFamily || f.family, category: 'Uploaded', source: 'uploaded', italic: Boolean(prev?.italic || f.italic),
      weights: [...new Set([...(prev?.weights ?? []), f.weight || 400])].sort((a, b) => a - b),
      licence: 'Uploaded by your team. You confirmed you have the rights to use it.',
    });
  }
  for (const f of CLOTHING_FONTS) {
    if (out.has(f.family)) continue;
    out.set(f.family, {
      family: f.family, label: f.family, category: String(f.category), source: 'display', italic: false, weights: [Number(f.weight) || 400],
      licence: `${String(f.license)} · free for commercial use, including on garments`, licenceUrl: (f as { licenseUrl?: string }).licenseUrl,
    });
  }
  for (const f of STUDIO_FONTS) {
    if (out.has(f.family)) continue;
    out.set(f.family, {
      family: f.family, label: f.family, category: CATEGORY[f.category] ?? f.category, source: 'studio', italic: f.styles.includes('italic'),
      weights: [...f.weights].sort((a, b) => a - b),
      licence: 'Open font licence (Google Fonts) · free for commercial use, including on garments',
    });
  }
  return [...out.values()];
}

export const fontInfo = (family?: string) => (family ? fontCatalog().find((f) => f.family === family) : undefined);

export const weightName = (w: number) => ({ 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' } as Record<number, string>)[w] ?? String(w);

const loaded = new Map<string, Promise<void>>();

/** Load one weight of a catalogue font so specimens show the real face. Uploaded and display fonts load themselves. */
export function loadFontWeight(family: string, weight = 400): Promise<void> {
  const font = STUDIO_FONTS.find((f) => f.family === family);
  if (!font || typeof FontFace === 'undefined') return ensureStudioFont(family)?.then(() => {}) ?? Promise.resolve();
  const w = font.weights.includes(weight) ? weight : 400;
  if (w === 400) return ensureStudioFont(family)?.then(() => {}) ?? Promise.resolve();
  const key = `${family}:${w}`;
  let pending = loaded.get(key);
  if (!pending) {
    const face = new FontFace(family, `url(https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@latest/latin-${w}-normal.woff2)`, { weight: String(w), style: 'normal' });
    pending = face.load().then((f) => { document.fonts.add(f); }).catch(() => { loaded.delete(key); });
    loaded.set(key, pending);
  }
  return pending;
}
