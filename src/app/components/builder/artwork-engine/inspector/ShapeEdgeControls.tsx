import { Dices } from 'lucide-react';
import type { DesignElement } from '../../PrintStudioEditor';
import { distortPath, SHAPE_DISTORTS } from '../../../../lib/shapeDistort';
import { shapePathData } from '../../../../lib/shapeGeometry';
import { StudioFold, StudioRange } from '../../shell/StudioControls';

const TILE = { closed: true, nodes: [{ x: 15, y: 15 }, { x: 85, y: 15 }, { x: 85, y: 85 }, { x: 15, y: 85 }] };
const ICONS = Object.fromEntries(SHAPE_DISTORTS.map(({ id }) => [id, shapePathData(distortPath(TILE, { style: id, amount: 60, detail: 10, seed: 3 }, 24, 24))]));

/** Rough, wavy or twisted outlines that stay live: change or remove them at any time. */
export function ShapeEdgeControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const now = element.shapeDistort, patch = (change: Partial<NonNullable<typeof now>>) => now && update({ shapeDistort: { ...now, ...change } });
  return <StudioFold title="Edges" hint="Rough, wavy, zigzag or twisted" open={Boolean(now)}>
    <div className="cx-corner-styles" role="group" aria-label="Edge style">{SHAPE_DISTORTS.map(style => <button key={style.id} type="button" aria-pressed={now?.style === style.id}
      onClick={() => update({ shapeDistort: now?.style === style.id ? undefined : { style: style.id, amount: now?.amount ?? style.amount, detail: style.detail, seed: now?.seed ?? 1 } })}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><path d={ICONS[style.id]} strokeWidth="6" /></svg><span>{style.label}</span></button>)}</div>
    {now && <><StudioRange label="Amount" value={now.amount} min={1} onChange={amount => patch({ amount })} />
      {now.detail !== undefined && <StudioRange label="Detail" value={now.detail} min={1} onChange={detail => patch({ detail })} />}
      {now.style === 'rough' && <button type="button" className="studio-outline-action" onClick={() => patch({ seed: (now.seed ?? 1) + 1 })}><Dices size={15} />Shuffle</button>}</>}
  </StudioFold>;
}
