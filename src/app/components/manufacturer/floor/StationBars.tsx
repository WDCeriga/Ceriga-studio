import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { floorColumn, pieces, type FloorColumn } from '../../../lib/factoryFloor';
import type { BoardOrder } from '../../../lib/ordersBoard';
import { floorText as f } from './floorText';
import './station-bars.css';

/** The stations work passes through, left to right. Quotes sit in the office before the first machine. */
export const STATIONS = [
  { key: 'office', view: 'quotes', holds: ['request', 'waiting'] }, { key: 'preparation', view: 'production', holds: ['preparation'] }, { key: 'cutting_sewing', view: 'production', holds: ['cutting_sewing'] },
  { key: 'finishing', view: 'production', holds: ['finishing'] }, { key: 'qc', view: 'quality', holds: ['qc'] }, { key: 'shipping', view: 'shipping', holds: ['shipping'] },
] as const satisfies readonly { key: string; view: string; holds: readonly FloorColumn[] }[];
export type Station = typeof STATIONS[number]['key'];
export const stationOf = (order: BoardOrder) => { const column = floorColumn(order); return STATIONS.findIndex(station => (station.holds as readonly FloorColumn[]).includes(column!)); };

/** How many pieces are at each station right now, the busiest one filled in. Stations either filter the page or open it. */
export function StationBars({ orders, picked, onPick }: { orders: BoardOrder[]; picked?: Station | null; onPick?: (station: Station) => void }) {
  useCerigaTranslation();
  const loads = STATIONS.map((station, index) => { const here = orders.filter(order => stationOf(order) === index); return { ...station, count: here.length, pieces: pieces(here), late: here.filter(order => order.health === 'late').length }; });
  const most = Math.max(1, ...loads.map(load => load.pieces)), busiest = Math.max(1, ...loads.slice(1).map(load => load.pieces));
  return <div className="sf" role="group" aria-label={f('stations')} data-picked={picked ? '' : undefined}>
    {loads.map(load => { const body = <><b>{load.pieces ? load.pieces.toLocaleString() : load.count}</b><i aria-hidden style={{ '--load': load.pieces / most } as CSSProperties} data-most={(load.key !== 'office' && load.pieces === busiest) || undefined} /><strong>{f('station_' + load.key)}</strong><em data-late={load.late > 0 || undefined}>{load.late > 0 ? f('lateJobs', { count: load.late }) : f('jobs', { count: load.count })}</em></>;
      return onPick ? <button key={load.key} type="button" aria-pressed={picked === load.key} disabled={!load.count} onClick={() => onPick(load.key)}>{body}</button> : <Link key={load.key} to={'/manufacturer/orders?view=' + load.view} data-empty={!load.count || undefined}>{body}</Link>; })}
  </div>;
}
