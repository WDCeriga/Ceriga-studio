import type { CSSProperties } from 'react';
import type { Holding } from '../../lib/materials';
import './stock-shelf.css';

/** A material as it lies on the shelf. Fabric is a roll that gets thinner as stock is held or used; trims and packaging are a box with a label that empties. */
export function StockArt({ holding }: { holding: Holding }) {
  const { material, free } = holding, left = material.quantity > 0 ? Math.max(0, Math.min(1, free / material.quantity)) : 0;
  const style = { '--cloth': material.hex || '#cfcbc3', '--size': 46 + Math.round(left * 58) + 'px', '--left': Math.round(left * 100) + '%' } as CSSProperties;
  return <div className="mx-view" aria-hidden>{material.kind === 'fabric' ? <div className="mx-roll" style={style} /> : <div className="mx-box" style={style}><i /></div>}</div>;
}
