import './part-outline.css';
import { useMemo, type CSSProperties } from 'react';
import { renderTexturedFabricSvg } from '../../lib/fabricRendering';
import { partOutlinePath } from '../../lib/partOutlinePath';

/**
 * The one way a part of a garment shows that it is pointed at or picked: a blue line with a white edge,
 * so it reads on black, white and busy prints alike. Pointing adds a light tint. A picked part keeps only
 * the line, so the colour being chosen for it is never changed by the highlight.
 */
export function PartOutline({ d, selected = false, open = false }: { d: string; selected?: boolean; /** A line, such as a seam, instead of an area. */ open?: boolean }) {
  const edge = useMemo(() => open ? d : partOutlinePath(d), [d, open]);
  return <g className={`part-outline${open ? ' part-outline--line' : ''}`} data-part-outline={selected ? 'selected' : 'hover'} aria-hidden="true">
    {!open && !selected && <path d={d} fillRule="evenodd" className="part-outline__tint" />}
    <path d={edge} className="part-outline__edge" /><path d={edge} className="part-outline__line" />
  </g>;
}

/** The same outline for a garment layer that is a drawing of its own. */
export function LayerOutline({ raw, selected = false, style }: { raw: string; selected?: boolean; style?: CSSProperties }) {
  const [area, edge] = useMemo(() => {
    const markup = renderTexturedFabricSvg(raw, '#2f6fed', undefined, 'part-outline');
    return [markup, markup.replace(/(<path\b[^>]*?\sd=)("|')(.*?)\2/gs, (_, start, quote, d) => start + quote + partOutlinePath(d) + quote)];
  }, [raw]);
  return <div className="part-outline part-outline--layer" data-part-outline={selected ? 'selected' : 'hover'} aria-hidden="true" style={style}>
    {(selected ? ['edge', 'line'] : ['tint', 'edge', 'line']).map(kind => <div key={kind} className={`part-outline__${kind}`} dangerouslySetInnerHTML={{ __html: kind === 'tint' ? area : edge }} />)}
  </div>;
}
