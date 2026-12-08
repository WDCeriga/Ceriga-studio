import { useEffect, useState, type CSSProperties } from 'react';
import { FABRIC_LIBRARY } from '../../data/garmentFabrics';
import { fabricScanSurface, preloadFabricScanSurfaces } from '../../lib/fabricTextureScans';
import { loadFontWeight } from '../../lib/fontCatalog';
import type { ChoiceOption } from './useAssistant';

/** True when an option has something to show, so the choices render as tiles instead of rows. */
export const hasVisual = (option: ChoiceOption) => Boolean(fabricOf(option) || option.swatch || option.font || option.palette?.length);
const fabricOf = (option: ChoiceOption) => option.fabric ? FABRIC_LIBRARY.find(fabric => fabric.id === option.fabric || fabric.name.toLowerCase() === option.fabric!.toLowerCase()) : undefined;

/** The tile picture: the Fabric page's own fabric scan, a colour, or the words set in the font. */
export function ChoiceVisual({ option }: { option: ChoiceOption }) {
  const fabric = fabricOf(option);
  const [, setReady] = useState(0);
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    if (!fabric) return;
    let live = true;
    preloadFabricScanSurfaces([{ fabric }]).then(() => { if (live) setReady(n => n + 1); }).catch(() => {});
    return () => { live = false; };
  }, [fabric]);
  useEffect(() => {
    if (!option.font) return;
    let live = true;
    Promise.all([loadFontWeight(option.font, 400), loadFontWeight(option.font, 700)]).finally(() => { if (live) setFontReady(true); });
    return () => { live = false; };
  }, [option.font]);

  if (fabric) {
    const surface = fabricScanSurface(fabric);
    return <span className="cai-visual cai-visual-fabric" style={{ backgroundImage: surface ? `url(${surface.image})` : undefined, backgroundColor: option.swatch }} aria-hidden="true" />;
  }
  if (option.font) {
    const style = { fontFamily: `"${option.font}", Inter, sans-serif`, background: option.swatch, color: option.swatch && isDark(option.swatch) ? '#f4f4f2' : undefined } as CSSProperties;
    return <span className="cai-visual cai-visual-font" data-ready={fontReady || undefined} style={style} aria-hidden="true">{(option.sample || option.label).slice(0, 24)}</span>;
  }
  if (option.palette?.length) {
    // A colourway: each colour in proportion to how much of the garment it covers, named underneath.
    const weights = option.palette.map((item, index) => item.share ?? [5, 3, 1.5, 1, 1, 1][index]);
    return <span className="cai-visual cai-visual-palette" aria-hidden="true">
      <span className="cai-palette-strip">{option.palette.map((item, index) => <i key={index} style={{ background: item.hex, flexGrow: weights[index] }} />)}</span>
      <span className="cai-palette-roles">{option.palette.map((item, index) => <small key={index}><i style={{ background: item.hex }} />{item.role}</small>)}</span>
    </span>;
  }
  return <span className="cai-visual cai-visual-colour" style={{ background: option.swatch }} aria-hidden="true" />;
}

function isDark(hex: string) {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!value) return false;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}
