import { getFontEmbedCSS } from 'html-to-image';

const prepared = new Map<string, Promise<string>>();

const plain = (name: string) => name.trim().replace(/["']/g, '').toLowerCase();

/** The font rules a snapshot of this node needs. Reading them scans every stylesheet, so each typeface is prepared once and shared. */
export function fontEmbedding(node: HTMLElement): Promise<string> {
  const families = new Set<string>();
  for (const item of [node, ...Array.from(node.querySelectorAll('*'))]) families.add(getComputedStyle(item).fontFamily);
  // A typeface still on its way is read again once it is here; the ones already prepared are left alone.
  const ready = new Set([...document.fonts].map(face => plain(face.family)));
  const key = JSON.stringify([...families].sort().map(list => [list, list.split(',').filter(name => ready.has(plain(name))).length]));
  let css = prepared.get(key);
  if (!css) {
    css = getFontEmbedCSS(node, { preferredFontFormat: 'woff2' });
    prepared.set(key, css);
    css.catch(() => prepared.delete(key));
    if (prepared.size > 24) prepared.delete(prepared.keys().next().value!);
  }
  return css;
}
