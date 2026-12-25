import { useId, useMemo, type ReactNode } from 'react';
import type { GarmentLabel } from '../../data/garmentLabels';
import { packagingTemplate, type PackagingDesign } from '../../data/packaging';
import { labelOutlinePath } from '../../lib/labelSurfaceRules';
import { patchTexture, type PatchTexture } from '../../lib/patchTextures';
import { shapePathData } from '../../lib/shapeGeometry';
import { contrast } from '../../lib/surfaceAreas';

/**
 * The look of the real item: weave, card grain, soft folds and light. It is painted over the artwork for viewing only,
 * so it never becomes part of the design, the saved file or a print file.
 */
function tile(name: PatchTexture) { try { return typeof document === 'undefined' ? undefined : patchTexture(name).href; } catch { return undefined; } }
export function MaterialPattern({ id, name, size }: { id: string; name: PatchTexture; /** How wide one tile is on the item, in mm. */ size: number }) {
  const href = tile(name);
  return href ? <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse"><image href={href} width={size} height={size} preserveAspectRatio="none" /></pattern> : null;
}
const useIds = () => useId().replace(/[^a-z0-9_-]/gi, '');
const cutPath = (label: GarmentLabel) => shapePathData({ ...labelOutlinePath(label), closed: true });

export function LabelMaterial({ label }: { label: GarmentLabel }) {
  const id = `item-${useIds()}`; if (label.construction !== 'physical') return null;
  const w = label.widthMm, h = label.heightMm, cut = cutPath(label), card = label.category === 'hand' || label.method === 'card', woven = !card && label.method === 'woven', square = !label.customOutline && !['circle', 'oval'].includes(label.shape), fold = square ? label.fold : 'straight', f = Math.min(Math.max(1, label.foldMm), w / 4, h / 3), roll = Math.min(1.1, h * .07);
  return <g data-label-material data-label-fold-finish={fold} pointerEvents="none">
    <defs>
      <clipPath id={`${id}-cut`}><path d={cut} /></clipPath>
      <MaterialPattern id={`${id}-weave`} name={card ? 'paper' : woven ? 'woven' : 'satin'} size={card ? 34 : woven ? 5.2 : 6} />
      <linearGradient id={`${id}-light`} x1="0" y1="0" x2=".5" y2="1"><stop stopColor="#fff" stopOpacity={card ? .12 : .16} /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity={card ? .035 : .06} /></linearGradient>
      {/* A folded end is thicker, so it rolls away at the very edge and leaves a faint ridge where it stops. */}
      <linearGradient id={`${id}-ends`}><stop stopColor="#000" stopOpacity=".2" /><stop offset={Math.min(.05, .5 / w)} stopColor="#fff" stopOpacity=".1" /><stop offset={Math.min(.1, 1.6 / w)} stopColor="#fff" stopOpacity="0" /><stop offset={1 - Math.min(.1, 1.8 / w)} stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".24" /></linearGradient>
      <linearGradient id={`${id}-foot`} x1="0" y1={h - roll * 1.6} x2="0" y2={h} gradientUnits="userSpaceOnUse"><stop stopColor="#000" stopOpacity="0" /><stop offset=".55" stopColor="#fff" stopOpacity=".09" /><stop offset="1" stopColor="#000" stopOpacity=".24" /></linearGradient>
      <linearGradient id={`${id}-head`} x1="0" y1="0" x2="0" y2={roll * 1.6} gradientUnits="userSpaceOnUse"><stop stopColor="#fff" stopOpacity=".16" /><stop offset=".5" stopColor="#fff" stopOpacity=".1" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
      <linearGradient id={`${id}-ridge`}><stop stopColor="#000" stopOpacity="0" /><stop offset=".45" stopColor="#000" stopOpacity=".12" /><stop offset=".6" stopColor="#fff" stopOpacity=".1" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <linearGradient id={`${id}-ridge-across`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#000" stopOpacity="0" /><stop offset=".45" stopColor="#000" stopOpacity=".14" /><stop offset=".6" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
    </defs>
    <g clipPath={`url(#${id}-cut)`}>
      <rect width={w} height={h} fill={`url(#${id}-weave)`} opacity={card ? .22 : woven ? .5 : .32} />
      <rect width={w} height={h} fill={`url(#${id}-light)`} />
      {!card && fold !== 'straight' && ['end', 'mitre', 'manhattan'].includes(fold) && <rect width={w} height={h} fill={`url(#${id}-ends)`} opacity={fold === 'manhattan' ? .35 : 1} />}
      {!card && ['end', 'mitre'].includes(fold) && [f, w - f].map((x, i) => <rect key={x} x={x - .55} width="1.1" height={h} fill={`url(#${id}-ridge)`} transform={i ? `rotate(180 ${x} ${h / 2})` : undefined} />)}
      {fold === 'mitre' && <path d={`M0 0H${f}L0 ${f}ZM${w} 0H${w - f}L${w} ${f}Z`} fill="#000" opacity=".1" />}
      {!card && ['centre', 'loop', 'manhattan'].includes(fold) && <rect y={h - roll * 1.6} width={w} height={roll * 1.6} fill={`url(#${id}-foot)`} />}
      {!card && ['centre', 'loop'].includes(fold) && <rect width={w} height={roll} y="0" fill="#000" opacity=".05" />}
      {fold === 'manhattan' && <><rect width={w} height={roll * 1.6} fill={`url(#${id}-head)`} /><rect y={f - .55} width={w} height="1.1" fill={`url(#${id}-ridge-across)`} /></>}
      <path d={cut} fill="none" stroke="#fff" strokeOpacity={card ? .6 : .14} strokeWidth={card ? .36 : .3} transform={`translate(${card ? .16 : .1} ${card ? .16 : .1})`} />
      <path d={cut} fill="none" stroke="#000" strokeOpacity={card ? .14 : .22} strokeWidth={card ? .2 : .18} />
    </g>
    {card && <g><circle cx={w / 2} cy="3.5" r="1.2" fill="#d9d7d2" /><path d={`M${w / 2 - 1.2} 3.5A1.2 1.2 0 0 1 ${w / 2 + 1.2} 3.5A1.2 .8 0 0 0 ${w / 2 - 1.2} 3.5Z`} fill="#000" opacity=".34" /><circle cx={w / 2} cy="3.5" r="1.3" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth=".16" /></g>}
  </g>;
}
/** Soft light on the table under a label, with the cord of a swing tag. */
export function LabelShadow({ label }: { label: GarmentLabel }) {
  const id = `lift-${useIds()}`; if (label.construction !== 'physical') return null;
  const w = label.widthMm, h = label.heightMm, cut = cutPath(label), soft = Math.max(.5, Math.min(w, h) * .025);
  // Only the light around the label: the label itself is drawn by its own artwork.
  return <g data-label-shadow pointerEvents="none"><defs><filter id={id} x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation={soft} /></filter><mask id={`${id}-around`} maskUnits="userSpaceOnUse" x={-w} y={-h} width={w * 3} height={h * 3}><rect x={-w} y={-h} width={w * 3} height={h * 3} fill="#fff" /><path d={cut} fill="#000" /></mask></defs>
    <g mask={`url(#${id}-around)`}><path d={cut} fill="#000" opacity=".26" filter={`url(#${id})`} transform={`translate(0 ${soft * .9})`} /></g></g>;
}
export function HangCord({ label }: { label: GarmentLabel }) {
  if (label.category !== 'hand') return null; const x = label.widthMm / 2;
  return <g data-label-cord fill="none" strokeLinecap="round" pointerEvents="none">{[['#000', .12, .62, .22], ['#8d857a', 1, .46, 0], ['#e9e2d5', .8, .2, 0]].map(([stroke, opacity, width, drop], i) => <path key={i} transform={`translate(${Number(drop)} ${Number(drop)})`} stroke={String(stroke)} strokeOpacity={Number(opacity)} strokeWidth={Number(width)} strokeDasharray={i === 2 ? '.5 .42' : undefined} d={`M${x - .35} 3.2C${x - 2.2} -1 ${x - 3.4} -5.4 ${x - .6} -8.6C${x + .8} -10 ${x + 3.4} -9 ${x + 2.8} -6.2C${x + 2.2} -3 ${x + .7} 0 ${x + .35} 3.2`} />)}</g>;
}

export type PackSurface = 'kraft' | 'paper' | 'film' | 'coated';
export function packSurface(design: PackagingDesign): PackSurface {
  const template = packagingTemplate(design.templateId), material = `${design.material} ${template.material}`.toLowerCase();
  if (template.transparency || /poly|plastic|film|ldpe|pla\b/.test(material)) return 'film';
  if (/kraft|corrugat|recycled/.test(material) && design.category !== 'none' || design.category === 'none') return 'kraft';
  return design.category === 'box' && /rigid|laminat|coated/.test(material) ? 'coated' : 'paper';
}
const PACK_TILE: Record<PackSurface, [PatchTexture, number, number]> = { kraft: ['kraft', 74, .85], paper: ['paper', 80, .6], coated: ['paper', 60, .28], film: ['paper', 120, .06] };
export function PackPattern({ id, kind }: { id: string; kind: PackSurface }) { return <MaterialPattern id={id} name={PACK_TILE[kind][0]} size={PACK_TILE[kind][1]} />; }
export const packTextureStrength = (kind: PackSurface) => PACK_TILE[kind][2];
/** Thin plastic: pull lines from the seals and long soft creases, each a narrow lit sliver with its own shade. */
export function FilmFolds({ width, height, colour, clear }: { width: number; height: number; colour: string; clear: boolean }) {
  const id = `film-${useIds()}`, folds = useMemo(() => {
    let seed = 41; const next = () => (seed = seed * 16807 % 2147483647) / 2147483647, span = (from: number, to: number) => from + next() * (to - from);
    const fold = (x: number, y: number, tx: number, ty: number, thick: number) => { const dx = tx - x, dy = ty - y, long = Math.hypot(dx, dy) || 1, nx = -dy / long, ny = dx / long, bend = span(-.07, .07) * long, mx = (x + tx) / 2 + nx * bend, my = (y + ty) / 2 + ny * bend, r = (value: number) => Number(value.toFixed(2)); return `M${r(x)} ${r(y)}Q${r(mx + nx * thick)} ${r(my + ny * thick)} ${r(tx)} ${r(ty)}Q${r(mx - nx * thick)} ${r(my - ny * thick)} ${r(x)} ${r(y)}Z`; };
    const w = width, h = height, thin = Math.min(w, h) * .009;
    return [
      ...Array.from({ length: 8 }, (_, i) => { const x = w * ((i + .5) / 8 + span(-.05, .05)); return [fold(x, h * .035, x + w * span(-.05, .05), h * span(.13, .34), thin * span(.7, 1.5)), span(.5, 1)] as const; }),
      ...Array.from({ length: 6 }, (_, i) => { const x = w * ((i + .5) / 6 + span(-.06, .06)); return [fold(x, h * .985, x + w * span(-.07, .07), h * span(.7, .88), thin * span(.7, 1.4)), span(.4, .9)] as const; }),
      ...[0, 1, 2].map(i => [fold(w * .015, h * (.97 - i * .035), w * span(.2, .42), h * span(.6, .8), thin * span(1, 1.9)), span(.6, 1)] as const),
      ...[0, 1, 2].map(i => [fold(w * .985, h * (.97 - i * .035), w * span(.62, .84), h * span(.58, .8), thin * span(1, 1.9)), span(.6, 1)] as const),
      ...Array.from({ length: 5 }, () => { const x = w * span(.12, .8), y = h * span(.25, .6); return [fold(x, y, x + w * span(.05, .2), y + h * span(.12, .3), thin * span(1.6, 3.2)), span(.25, .5)] as const; }),
    ];
  }, [width, height]);
  const dark = contrast(colour, '#000000') < 4, shine = dark ? .2 : clear ? .75 : .9, shade = dark ? .5 : clear ? .13 : .1, soft = Math.min(width, height) * .0032;
  return <g data-film-folds pointerEvents="none"><defs><filter id={id} x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation={soft} /></filter><linearGradient id={`${id}-sheen`}><stop stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity={dark ? .07 : .22} /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
    <path d={`M${width * .1} 0H${width * .34}L${width * .2} ${height}H${-width * .04}Z`} fill={`url(#${id}-sheen)`} /><path d={`M${width * .7} 0H${width * .8}L${width * .66} ${height}H${width * .56}Z`} fill={`url(#${id}-sheen)`} />
    <g filter={`url(#${id})`}>{folds.map(([d, strength], i) => <g key={i} opacity={strength}><path d={d} fill="#000" opacity={shade} transform={`translate(${soft * 1.5} ${soft * 1.5})`} /><path d={d} fill="#fff" opacity={shine} /></g>)}</g></g>;
}
/** One flat side with the grain and light of its material. */
export function PackPanelMaterial({ design, width, height, inside = false }: { design: PackagingDesign; width: number; height: number; inside?: boolean }) {
  const id = `side-${useIds()}`, kind = packSurface(design);
  return <g data-pack-material={kind} pointerEvents="none"><defs><PackPattern id={`${id}-grain`} kind={kind} /><linearGradient id={`${id}-light`} x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#fff" stopOpacity={kind === 'film' ? .3 : .14} /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity={inside ? .1 : .05} /></linearGradient></defs>
    <rect width={width} height={height} fill={`url(#${id}-grain)`} opacity={packTextureStrength(kind)} /><rect width={width} height={height} fill={`url(#${id}-light)`} />{kind === 'film' && <g opacity={.6}><FilmFolds width={width} height={height} colour={design.exterior} clear={Boolean(packagingTemplate(design.templateId).transparency)} /></g>}</g>;
}
/** A line in the material's own colour, only darker: real edges are never drawn in black. */
export function edgeTone(hex: string, by = .42) {
  const raw = /^#[0-9a-f]{6}/i.test(hex) ? hex.slice(1, 7) : 'ffffff', parts = raw.match(/../g)!.map(part => parseInt(part, 16)), dark = parts.reduce((sum, value) => sum + value, 0) < 190;
  return `#${parts.map(value => Math.round(dark ? value + (255 - value) * by * .7 : value * (1 - by)).toString(16).padStart(2, '0')).join('')}`;
}
export const MaterialLayer = ({ width, height, children }: { width: number; height: number; children: ReactNode }) => <svg data-editor-chrome aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">{children}</svg>;
